// Whiskysite: actieprijzen in Lightspeed zetten en na afloop terugzetten (9-12-2026).
// SCHRIJFT IN LIGHTSPEED (prijs en oude prijs van varianten). Daarom:
// - werkt alleen als het geheim WS_ACTIES = "aan" staat. Alleen in whiskysite-test (testwinkel);
//   voor de echte winkel pas na apart akkoord van John en Jack.
// - sleutel met productrechten: WS_LS_ACTIE_KEY en WS_LS_ACTIE_SECRET; zolang die er niet zijn de
//   schrijfsleutel van het afrekenen (WS_LS_CHECKOUT_*). De sleutel van de sync blijft alleen-lezen.
// - alleen flessen die Jack in een actie met "prijsactie" heeft gezet (vaste lijst, max. 100 flessen).
//   Opslaan van de actie in het beheer is het akkoord per regel; het beheer toont vooraf per fles de prijs.
// - de prijs wordt gezet als: priceIncl = actieprijs, oldPriceIncl = van-prijs (laagste prijs van de
//   30 dagen vóór de begindatum, uit ws_ls_prijshistorie, en nooit hoger dan de prijs vóór de actie).
// - terugzetten (na afloop, bij intrekken, bij een fles uit de lijst): alleen als de prijs in Lightspeed
//   nog de actieprijs is. Heeft iemand hem intussen veranderd, dan blijft die staan (status 'afwijking').
// - max. 25% korting ten opzichte van de van-prijs (Alcoholwet art. 2a); anders wordt de fles overgeslagen.
// - elk antwoord van Lightspeed komt (ingekort) in ws_actie_prijs_log.
// - tijdelijke tag (11-12-2026): per actie één verborgen tag "Actie t/m DD-MM: naam" aan elke fles met een
//   actieprijs, zodat Jack in Lightspeed ziet waarom de prijs anders is. Bij terugzetten gaat de koppeling
//   eraf; is de actie klaar, dan ook de tag. Lukt de tag niet, dan gaat de prijs gewoon door (melding in uit.tag).
// Aanroepen:
//   POST {actie: <uuid>}                    beheer: deze actie nu bijwerken (aanzetten of terugzetten)
//   POST {voorbeeld: {van, pct, flessen:[{id, prijs?}]}}  beheer: alleen uitrekenen, niets schrijven
//   POST {ronde: true} met kop x-ws-cron    geplande taak: alle acties bijwerken
import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

const env = (n: string) => (Deno.env.get(n) ?? "").trim();
const HOSTS: Record<string, string> = { eu1: "https://api.webshopapp.com", us1: "https://api.shoplightspeed.com" };
const MAX_KORTING = 25, MAX_FLESSEN = 100, BUDGET_MS = 100_000;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const vandaagNL = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Amsterdam" }).format(new Date());
const dagMin = (d: string, n: number) => new Date(new Date(d + "T12:00:00Z").getTime() - n * 86400_000).toISOString().slice(0, 10);
const cent = (x: number) => Math.round(x * 100) / 100;
const gelijk = (a: unknown, b: unknown) => a != null && b != null && Math.abs(Number(a) - Number(b)) < 0.005;
// Percentage: naar boven afronden op hele centen, zodat de korting nooit groter is dan Jack invulde.
const metPct = (basis: number, pct: number) => Math.ceil(basis * (1 - pct / 100) * 100 - 1e-6) / 100;

class Melding extends Error {}

function dienstSleutel() {
  try {
    const j = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}");
    const k = j.default ?? Object.values(j)[0];
    if (typeof k === "string" && k) return k;
  } catch { /* oude vorm */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}

function config() {
  if (env("WS_ACTIES") !== "aan") throw new Melding("Actieprijzen in Lightspeed zetten staat uit in deze omgeving.");
  const eigen = !!env("WS_LS_ACTIE_KEY");
  const key = eigen ? env("WS_LS_ACTIE_KEY") : env("WS_LS_CHECKOUT_KEY");
  const secret = eigen ? env("WS_LS_ACTIE_SECRET") : env("WS_LS_CHECKOUT_SECRET");
  const host = HOSTS[(env("WS_LIGHTSPEED_CLUSTER") || "eu1").toLowerCase()];
  const lang = (env("WS_LIGHTSPEED_LANG") || "nl").toLowerCase();
  if (!key || !secret || !host) throw new Melding("Actieprijzen zijn nog niet ingesteld (sleutel ontbreekt).");
  return { key, secret, host, lang };
}

type Stap = { stap: string; status: number; antwoord: unknown };
async function ls(stappen: Stap[], method: string, pad: string, body?: unknown) {
  const c = config();
  for (let poging = 0; poging < 3; poging++) {
    const r = await fetch(`${c.host}/${c.lang}/${pad}.json`, {
      method,
      headers: { Authorization: "Basic " + btoa(`${c.key}:${c.secret}`), "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const tekst = await r.text();
    let data: any = null;
    try { data = tekst ? JSON.parse(tekst) : null; } catch { data = null; }
    if (r.status === 429 && poging < 2) { await sleep(5000 * (poging + 1)); continue; }
    const v = data?.variant;
    stappen.push({ stap: `${method} ${pad}`, status: r.status,
      antwoord: v ? { id: v.id, priceIncl: v.priceIncl, oldPriceIncl: v.oldPriceIncl }
        : data?.tag ? { tag: data.tag.id, title: data.tag.title }
        : data?.tagsProduct ? { tagsProduct: data.tagsProduct.id }
        : data?.error ? { error: data.error } : null });
    if (r.status === 401 || r.status === 403) throw new Melding(`Lightspeed weigert de sleutel (HTTP ${r.status}). Geef de sleutel schrijfrecht op producten.`);
    if (r.status === 429) throw new Melding("Het is even druk bij Lightspeed. Probeer het over een minuut opnieuw.");
    if (r.status === 404) return null;
    if (!r.ok) {
      const m = data?.error?.message ?? data?.message ?? "";
      throw new Melding(m ? `Lightspeed: ${m}` : `Lightspeed gaf een fout (HTTP ${r.status}).`);
    }
    await sleep(400);                                   // Lightspeed rate limit
    return data;
  }
  throw new Melding("Lightspeed: rate limit");
}

// Nummer op de site -> varianten in deze winkel. Eerst op nummer, anders via ws_koppeling (alleen 'zeker').
async function varianten(db: SupabaseClient, ids: string[]) {
  const uit = new Map<string, { variant: number; product: number; prijs: number | null; oud: number | null }[]>();
  if (!ids.length) return uit;
  const kol = "ls_id,product_ls_id,prijs_incl,prijs_oud_incl";
  const zet = (rijen: any[] | null, sleutel: (r: any) => string | undefined) => {
    for (const r of rijen ?? []) {
      const k = sleutel(r); if (!k) continue;
      (uit.get(k) ?? uit.set(k, []).get(k)!).push({ variant: Number(r.ls_id), product: Number(r.product_ls_id), prijs: r.prijs_incl, oud: r.prijs_oud_incl });
    }
  };
  const { data } = await db.from("ws_ls_varianten").select(kol).in("product_ls_id", ids.map(Number));
  zet(data, (r) => String(r.product_ls_id));
  const mist = ids.filter((i) => !uit.has(i));
  if (mist.length) {
    const { data: kop } = await db.from("ws_koppeling").select("ls_id,kennis_id").in("kennis_id", mist).eq("zekerheid", "zeker");
    if (kop?.length) {
      const naar = new Map(kop.map((k: any) => [Number(k.ls_id), String(k.kennis_id)]));
      const { data: v2 } = await db.from("ws_ls_varianten").select(kol).in("product_ls_id", [...naar.keys()]);
      zet(v2, (r) => naar.get(Number(r.product_ls_id)));
    }
  }
  return uit;
}

// Laagste prijs in de 30 dagen vóór de begindatum (prijshistorie), per variant.
async function laagste(db: SupabaseClient, vids: number[], van: string) {
  const min = new Map<number, number>(), eerste = new Map<number, string>();
  if (!vids.length) return { min, eerste };
  const { data } = await db.from("ws_ls_prijshistorie").select("variant_ls_id,datum,prijs_incl")
    .in("variant_ls_id", vids).gte("datum", dagMin(van, 30)).lt("datum", van).limit(20000);
  for (const h of data ?? []) {
    const p = Number(h.prijs_incl); if (!(p > 0)) continue;
    const v = Number(h.variant_ls_id);
    if (!min.has(v) || p < min.get(v)!) min.set(v, p);
    if (!eerste.has(v) || h.datum < eerste.get(v)!) eerste.set(v, h.datum);
  }
  return { min, eerste };
}

type Regel = { id: string; variant: number; product: number; nu: number | null; oud: number | null;
  van_prijs: number | null; actieprijs: number | null; pct: number | null; bron: string; fout: string; let: string };

// Rekent per fles uit wat de actieprijs en de van-prijs worden. Schrijft niets.
// `voor`: prijs vóór de actie die al is vastgelegd (bij een actie die al loopt), anders de prijs nu.
async function reken(db: SupabaseClient, van: string, pct: number | null, flessen: { id: string; prijs: number | null }[],
  voor = new Map<number, { prijs: number | null; oud: number | null }>()) {
  const vs = await varianten(db, flessen.map((f) => f.id));
  const alle = [...vs.values()].flat().map((v) => v.variant);
  const { min, eerste } = await laagste(db, alle, van);
  const regels: Regel[] = [];
  for (const f of flessen) {
    const lijst = vs.get(f.id) ?? [];
    if (!lijst.length) { regels.push({ id: f.id, variant: 0, product: 0, nu: null, oud: null, van_prijs: null, actieprijs: null, pct: null, bron: "", fout: "staat niet in deze winkel", let: "" }); continue; }
    for (const v of lijst) {
      const vr = voor.get(v.variant);
      const basis = vr ? vr.prijs : v.prijs;
      const r: Regel = { id: f.id, variant: v.variant, product: v.product, nu: v.prijs, oud: v.oud, van_prijs: null, actieprijs: null, pct: null, bron: "", fout: "", let: "" };
      if (basis == null || !(basis > 0)) { r.fout = "geen prijs in de winkel"; regels.push(r); continue; }
      const h = min.get(v.variant);
      r.van_prijs = cent(h != null ? Math.min(h, basis) : basis);
      r.bron = h != null && h < basis - 0.004 ? "laagste prijs 30 dagen" : "prijs vóór de actie";
      if (h == null) r.let = "geen prijshistorie vóór de begindatum; van-prijs = huidige prijs";
      else if ((eerste.get(v.variant) ?? van) > dagMin(van, 30)) r.let = "prijshistorie korter dan 30 dagen (sinds " + eerste.get(v.variant) + ")";
      if (f.prijs != null) r.actieprijs = cent(f.prijs);
      else if (pct != null && pct > 0) r.actieprijs = metPct(r.van_prijs, pct);
      if (r.actieprijs == null) { r.fout = "geen percentage en geen vaste prijs"; regels.push(r); continue; }
      r.pct = Math.round((1 - r.actieprijs / r.van_prijs) * 1000) / 10;
      if (r.actieprijs >= r.van_prijs) r.fout = "actieprijs is niet lager dan de van-prijs " + r.van_prijs.toFixed(2);
      else if (r.pct > MAX_KORTING + 0.001) r.fout = r.pct.toFixed(1) + "% korting; maximaal 25% (Alcoholwet art. 2a)";
      regels.push(r);
    }
  }
  return regels;
}

// Tijdelijke tag in Lightspeed: titel met einddatum, zodat Jack ziet waarom de prijs afwijkt.
const tagTitel = (a: any) => `Actie t/m ${String(a.tot).slice(8, 10)}-${String(a.tot).slice(5, 7)}: ${a.titel}`.slice(0, 80);
const tagFout = (e: unknown) => e instanceof Error ? e.message : String(e);

async function tagZorg(db: SupabaseClient, a: any, stappen: Stap[]): Promise<number | null> {
  const titel = tagTitel(a);
  if (a.ls_tag_id) {
    if (a.ls_tag_titel !== titel) {                     // naam of einddatum veranderd
      const r = await ls(stappen, "PUT", `tags/${a.ls_tag_id}`, { tag: { title: titel } });
      if (r === null) { a.ls_tag_id = null; }          // tag bestaat niet meer: opnieuw maken
      else { await db.from("ws_acties").update({ ls_tag_titel: titel }).eq("id", a.id); a.ls_tag_titel = titel; }
    }
    if (a.ls_tag_id) return Number(a.ls_tag_id);
  }
  const r = await ls(stappen, "POST", "tags", { tag: { title: titel, isVisible: false } });
  const id = Number(r?.tag?.id);
  if (!id) throw new Error("Lightspeed gaf geen tag terug");
  const { error } = await db.from("ws_acties").update({ ls_tag_id: id, ls_tag_titel: titel }).eq("id", a.id);
  if (error) {                                          // kan de tag niet bewaren: niet laten slingeren
    await ls(stappen, "DELETE", `tags/${id}`).catch(() => {});
    throw new Error("tag kon niet worden bewaard (" + error.message + ")");
  }
  a.ls_tag_id = id; a.ls_tag_titel = titel;
  return id;
}

// Eén actie bijwerken: wat hoort in Lightspeed te staan, zetten; wat niet meer hoort, terugzetten.
async function bijwerken(db: SupabaseClient, actieId: string, stappen: Stap[], start: number) {
  const { data: a } = await db.from("ws_acties").select("*").eq("id", actieId).maybeSingle();
  if (!a) throw new Melding("Actie niet gevonden.");
  const d = vandaagNL(), loopt = !a.ingetrokken && a.van <= d && d <= a.tot;
  const { data: rijen } = await db.from("ws_actie_producten").select("product_id,actieprijs").eq("actie_id", actieId);
  const { data: staat } = await db.from("ws_actie_prijzen").select("*").eq("actie_id", actieId);
  const gezet = new Map<number, any>((staat ?? []).filter((s: any) => s.status === "gezet").map((s: any) => [Number(s.variant_ls_id), s]));
  const uit = { actie: a.titel, gezet: 0, bijgewerkt: 0, terug: 0, afwijking: 0, overgeslagen: [] as string[], klaar: true,
    tag: "" as string };

  let doel: Regel[] = [];
  const liveCache = new Map<number, { prijs: number; oud: number | null }>();
  if (loopt && a.prijsactie && a.selectie === "lijst") {
    const fl = (rijen ?? []).slice(0, MAX_FLESSEN).map((r: any) => ({ id: String(r.product_id), prijs: r.actieprijs == null ? null : Number(r.actieprijs) }));
    if ((rijen ?? []).length > MAX_FLESSEN) uit.overgeslagen.push(`meer dan ${MAX_FLESSEN} flessen; alleen de eerste ${MAX_FLESSEN}`);
    const voor = new Map([...gezet.values()].map((s: any) => [Number(s.variant_ls_id), { prijs: s.prijs_voor == null ? null : Number(s.prijs_voor), oud: s.oud_voor }]));
    const pct = a.prijs_pct == null ? null : Number(a.prijs_pct);
    let eerst = await reken(db, a.van, pct, fl, voor);
    // Nieuwe flessen: de prijs in Lightspeed zelf is de basis, niet de spiegel (die kan een dag oud zijn).
    let anders = false;
    for (const r of eerst) {
      if (!r.variant || voor.has(r.variant)) continue;
      if (Date.now() - start > BUDGET_MS) { uit.klaar = false; break; }
      const live = await ls(stappen, "GET", `variants/${r.variant}`);
      if (!live?.variant) continue;
      const lp = Number(live.variant.priceIncl), lo = live.variant.oldPriceIncl == null ? null : Number(live.variant.oldPriceIncl);
      liveCache.set(r.variant, { prijs: lp, oud: lo });
      if (!gelijk(lp, r.nu)) { voor.set(r.variant, { prijs: lp, oud: lo }); anders = true; }
    }
    if (anders) eerst = await reken(db, a.van, pct, fl, voor);
    doel = eerst.filter((r) => {
      if (r.fout) uit.overgeslagen.push(`${r.id}: ${r.fout}`);
      return !r.fout;
    });
    // Een fles in twee prijsacties tegelijk: de eerste houdt hem.
    const vids = doel.map((r) => r.variant);
    const { data: ander } = vids.length ? await db.from("ws_actie_prijzen").select("variant_ls_id,actie_id")
      .in("variant_ls_id", vids).eq("status", "gezet").neq("actie_id", actieId) : { data: [] };
    const bezet = new Set((ander ?? []).map((x: any) => Number(x.variant_ls_id)));
    doel = doel.filter((r) => { if (bezet.has(r.variant)) { uit.overgeslagen.push(`${r.id}: staat al in een andere prijsactie`); return false; } return true; });
  }
  const doelMap = new Map(doel.map((r) => [r.variant, r]));
  const nu = () => new Date().toISOString();
  const spiegel = (v: number, prijs: number | null, oud: number | null) =>
    db.from("ws_ls_varianten").update({ prijs_incl: prijs, prijs_oud_incl: oud }).eq("ls_id", v);

  // Zetten of bijwerken.
  for (const r of doel) {
    if (Date.now() - start > BUDGET_MS) { uit.klaar = false; break; }
    const s = gezet.get(r.variant);
    if (s && gelijk(s.actieprijs, r.actieprijs) && gelijk(s.van_prijs, r.van_prijs)) continue;   // staat al goed
    let c = liveCache.get(r.variant);
    if (!c) {
      const live = await ls(stappen, "GET", `variants/${r.variant}`);
      if (!live?.variant) { uit.overgeslagen.push(`${r.id}: variant bestaat niet meer`); continue; }
      c = { prijs: Number(live.variant.priceIncl), oud: live.variant.oldPriceIncl == null ? null : Number(live.variant.oldPriceIncl) };
    }
    const lp = c.prijs, lo = c.oud;
    if (s && !gelijk(lp, s.actieprijs)) {
      // Iemand heeft de prijs intussen in Lightspeed veranderd: niet overschrijven.
      await db.from("ws_actie_prijzen").update({ status: "afwijking", melding: `prijs in Lightspeed is ${lp.toFixed(2)}, niet de actieprijs; niets gewijzigd`, bijgewerkt_op: nu() })
        .eq("actie_id", actieId).eq("variant_ls_id", r.variant);
      uit.afwijking++; continue;
    }
    await ls(stappen, "PUT", `variants/${r.variant}`, { variant: { priceIncl: r.actieprijs, oldPriceIncl: r.van_prijs } });
    await spiegel(r.variant, r.actieprijs, r.van_prijs);
    await db.from("ws_actie_prijzen").upsert({
      actie_id: actieId, variant_ls_id: r.variant, product_id: r.id, product_ls_id: r.product,
      prijs_voor: s ? s.prijs_voor : lp, oud_voor: s ? s.oud_voor : lo, van_prijs: r.van_prijs, actieprijs: r.actieprijs,
      korting_pct: r.pct, status: "gezet", melding: r.let || null, gezet_op: s ? s.gezet_op : nu(), terug_op: null, bijgewerkt_op: nu(),
    }, { onConflict: "actie_id,variant_ls_id" });
    if (s) uit.bijgewerkt++; else uit.gezet++;
  }

  // Tag koppelen aan elke fles die nu een actieprijs heeft en nog geen tag heeft.
  if (doel.length) {
    try {
      const { data: nuGezet } = await db.from("ws_actie_prijzen").select("variant_ls_id,product_ls_id,ls_tag_link")
        .eq("actie_id", actieId).eq("status", "gezet");
      const zonder = (nuGezet ?? []).filter((x: any) => !x.ls_tag_link && doelMap.has(Number(x.variant_ls_id)));
      // Eén product kan meer varianten hebben: één koppeling per product.
      const perProduct = new Map<number, number[]>();
      for (const x of zonder) (perProduct.get(Number(x.product_ls_id)) ?? perProduct.set(Number(x.product_ls_id), []).get(Number(x.product_ls_id))!).push(Number(x.variant_ls_id));
      const bestaand = new Map<number, number>((nuGezet ?? []).filter((x: any) => x.ls_tag_link).map((x: any) => [Number(x.product_ls_id), Number(x.ls_tag_link)]));
      if (perProduct.size) {
        const tagId = await tagZorg(db, a, stappen);
        for (const [prod, vs] of perProduct) {
          if (Date.now() - start > BUDGET_MS) { uit.klaar = false; break; }
          let link = bestaand.get(prod);
          if (!link) {
            const r = await ls(stappen, "POST", "tags/products", { tagsProduct: { tag: tagId, product: prod } });
            link = Number(r?.tagsProduct?.id) || undefined;
            if (!link) throw new Error("Lightspeed gaf geen koppeling terug");
          }
          const { error } = await db.from("ws_actie_prijzen").update({ ls_tag_link: link }).eq("actie_id", actieId).in("variant_ls_id", vs);
          if (error) throw new Error("koppeling kon niet worden bewaard (" + error.message + ")");
        }
      }
    } catch (e) { uit.tag = "tag niet gezet: " + tagFout(e); }
  }

  // Terugzetten wat niet (meer) in de actie hoort.
  const losgemaakt = new Set<number>();
  const tagLos = async (s: any) => {
    if (!s.ls_tag_link) return;
    try {
      const link = Number(s.ls_tag_link);
      if (!losgemaakt.has(link)) {
        // Andere varianten van hetzelfde product die nog in de actie blijven, houden de koppeling.
        const blijft = doel.some((r) => r.product === Number(s.product_ls_id));
        if (blijft) return;
        await ls(stappen, "DELETE", `tags/products/${link}`);
        losgemaakt.add(link);
      }
      await db.from("ws_actie_prijzen").update({ ls_tag_link: null }).eq("actie_id", actieId).eq("variant_ls_id", Number(s.variant_ls_id));
    } catch (e) { uit.tag = "tag niet losgemaakt: " + tagFout(e); }
  };
  for (const [v, s] of gezet) {
    if (doelMap.has(v)) continue;
    if (Date.now() - start > BUDGET_MS) { uit.klaar = false; break; }
    await tagLos(s);
    const live = await ls(stappen, "GET", `variants/${v}`);
    if (!live?.variant) {
      await db.from("ws_actie_prijzen").update({ status: "terug", melding: "variant bestaat niet meer", terug_op: nu(), bijgewerkt_op: nu() }).eq("actie_id", actieId).eq("variant_ls_id", v);
      continue;
    }
    if (!gelijk(live.variant.priceIncl, s.actieprijs)) {
      await db.from("ws_actie_prijzen").update({ status: "afwijking", melding: `prijs in Lightspeed is ${Number(live.variant.priceIncl).toFixed(2)}, niet de actieprijs; niet teruggezet`, bijgewerkt_op: nu() })
        .eq("actie_id", actieId).eq("variant_ls_id", v);
      uit.afwijking++; continue;
    }
    const oud = s.oud_voor == null ? 0 : Number(s.oud_voor);
    await ls(stappen, "PUT", `variants/${v}`, { variant: { priceIncl: Number(s.prijs_voor), oldPriceIncl: oud } });
    await spiegel(v, Number(s.prijs_voor), s.oud_voor == null ? null : Number(s.oud_voor));
    await db.from("ws_actie_prijzen").update({ status: "terug", melding: null, terug_op: nu(), bijgewerkt_op: nu() }).eq("actie_id", actieId).eq("variant_ls_id", v);
    uit.terug++;
  }

  // Actie klaar (niets meer gezet en geen koppelingen meer): de tag zelf opruimen.
  if (a.ls_tag_id && !doel.length && uit.klaar) {
    try {
      const { data: rest } = await db.from("ws_actie_prijzen").select("variant_ls_id").eq("actie_id", actieId)
        .or("status.eq.gezet,ls_tag_link.not.is.null");
      if (!(rest ?? []).length) {
        await ls(stappen, "DELETE", `tags/${a.ls_tag_id}`);
        await db.from("ws_acties").update({ ls_tag_id: null, ls_tag_titel: null }).eq("id", actieId);
      }
    } catch (e) { uit.tag = "tag niet verwijderd: " + tagFout(e); }
  }
  return uit;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ fout: "alleen POST" }, 405);
  const start = Date.now();
  const url = env("SUPABASE_URL");
  const db = createClient(url, dienstSleutel());
  let body: any = {};
  try { body = await req.json(); } catch { /* leeg */ }

  // Wie roept aan: de geplande taak (x-ws-cron) of een ingelogde beheerder.
  let door: string | null = null, doorNaam: string | null = null, aanleiding = "beheer";
  const cron = req.headers.get("x-ws-cron");
  if (cron) {
    const { data: ok } = await db.rpc("ws_cron_ok", { sleutel: cron });
    if (ok !== true) return json({ fout: "geen toegang" }, 403);
    aanleiding = "cron";
  } else {
    const userDb = createClient(url, env("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } } });
    const { data: mag } = await userDb.rpc("ws_heeft_toegang");
    if (mag !== true) return json({ fout: "geen toegang" }, 403);
    const { data: wie } = await userDb.auth.getUser();
    door = wie?.user?.id ?? null;
    if (door) { const { data: t } = await db.from("ws_toegang").select("naam").eq("user_id", door).maybeSingle(); doorNaam = t?.naam ?? null; }
  }

  // Voorbeeld: alleen rekenen, geen sleutel en geen Lightspeed nodig.
  if (body?.voorbeeld && !cron) {
    const vb = body.voorbeeld;
    const van = /^\d{4}-\d{2}-\d{2}$/.test(vb?.van ?? "") ? vb.van : vandaagNL();
    const pct = vb?.pct == null || vb.pct === "" ? null : Number(vb.pct);
    const fl = (Array.isArray(vb?.flessen) ? vb.flessen : []).slice(0, MAX_FLESSEN)
      .filter((f: any) => /^\d{1,15}$/.test(String(f?.id)))
      .map((f: any) => ({ id: String(f.id), prijs: f.prijs == null || f.prijs === "" ? null : Number(f.prijs) }));
    // Bij een bestaande actie die al loopt: de vastgelegde prijs vóór de actie gebruiken.
    const voor = new Map<number, { prijs: number | null; oud: number | null }>();
    if (typeof vb?.actie === "string") {
      const { data: st } = await db.from("ws_actie_prijzen").select("variant_ls_id,prijs_voor,oud_voor").eq("actie_id", vb.actie).eq("status", "gezet");
      for (const s of st ?? []) voor.set(Number(s.variant_ls_id), { prijs: s.prijs_voor == null ? null : Number(s.prijs_voor), oud: s.oud_voor });
    }
    const regels = await reken(db, van, pct, fl, voor);
    return json({ status: "ok", regels, aan: env("WS_ACTIES") === "aan" });
  }

  const stappen: Stap[] = [];
  const log = (actie: string | null, uitkomst: unknown) =>
    db.from("ws_actie_prijs_log").insert({ actie_id: actie, door, door_naam: doorNaam, aanleiding, uitkomst, ls_antwoord: stappen.slice(0, 400) });
  try {
    config();
    let ids: string[] = [];
    if (body?.ronde && cron) {
      const { data: a1 } = await db.from("ws_acties").select("id").eq("prijsactie", true).eq("ingetrokken", false).gte("tot", dagMin(vandaagNL(), 1));
      const { data: a2 } = await db.from("ws_actie_prijzen").select("actie_id").eq("status", "gezet");
      ids = [...new Set([...(a1 ?? []).map((x: any) => x.id), ...(a2 ?? []).map((x: any) => x.actie_id)])];
    } else if (typeof body?.actie === "string" && /^[0-9a-f-]{36}$/.test(body.actie)) ids = [body.actie];
    else return json({ fout: "geen actie" }, 400);

    const uitkomst: unknown[] = [];
    for (const id of ids) {
      if (Date.now() - start > BUDGET_MS) break;
      const n = stappen.length;
      const u = await bijwerken(db, id, stappen, start);
      uitkomst.push(u);
      if (stappen.length > n || u.overgeslagen.length || aanleiding === "beheer") await log(id, u);
    }
    return json({ status: "ok", uitkomst, stappen });
  } catch (e) {
    const bekend = e instanceof Melding;
    const m = bekend ? e.message : "Er ging iets mis. Probeer het later opnieuw.";
    if (!bekend) console.error("ws-acties", e instanceof Error ? e.message : String(e));
    await log(typeof body?.actie === "string" ? body.actie : null, { fout: m }).catch(() => {});
    return json({ status: "fout", melding: m, stappen }, bekend ? 422 : 500);
  }
});
