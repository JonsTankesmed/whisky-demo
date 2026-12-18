// Whiskysite: Lightspeed eCom -> Supabase, ALLEEN LEZEN (alleen GET naar Lightspeed).
// Toegang: ingelogde gebruiker met ws_heeft_toegang(). Secrets alleen server-side (WS_LIGHTSPEED_*).
// v6 (05-10-2026): hervatbaar in porties. Een aanroep werkt max. ~100 s en geeft dan
// {status:"verder", log_id, fase, pagina} terug; de beheerpagina roept daarmee opnieuw aan.
// Fasen: merken -> producten -> varianten. Eén logregel per sync, tellers lopen op.
// v7 (05-10-2026): onderdeel "orders" (laatste 90 dagen). Alleen orderkenmerken, GEEN
// namen/adressen/e-mail/telefoon/IP/inkoopprijs. Oudere orders worden opgeruimd.
// v8 (12-10-2026): varianten bewaren ook de oude prijs (doorgestreept) en schrijven een
// prijshistorie per dag (bewijs voor de 30-dagenregel). Nieuw onderdeel "acties": categorieën,
// productkoppelingen van actiecategorieën (aanbieding/restant/actie/sale/korting) en kortingsregels.
// Kortingsregels zonder leesrecht (HTTP 403) laten de sync niet mislukken; dat komt in de melding.
// v9 (03-12-2026): onderdeel "prijzen": elke nacht alle varianten (prijs, oude prijs, voorraad) en
// dus een volledige prijshistorie per dag, voor de 30-dagenregel. Wordt aangeroepen door de geplande
// taak ws-prijssync (pg_cron) met de kop x-ws-cron; die sleutel staat alleen in de Vault van de
// database en wordt via ws_cron_ok() gecontroleerd. De geplande taak mag alleen "prijzen" draaien.
// Waar een vervolgportie moet beginnen, staat in de logregel (kolom vervolg).
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const HOSTS: Record<string, string> = { eu1: "https://api.webshopapp.com", us1: "https://api.shoplightspeed.com" };
const BUDGET_MS = 100_000;           // ruim onder de wandkloklimiet van de Edge Function
const PER_PAGINA = 250;
const FASEN_CAT = ["merken", "producten", "varianten"] as const;
const FASEN_ORD = ["orders"] as const;
const FASEN_ACT = ["categorieen", "koppelingen", "kortingen"] as const;
const FASEN_PRIJS = ["varianten"] as const;
type Fase = "merken" | "producten" | "varianten" | "orders" | "categorieen" | "koppelingen" | "kortingen";
const ORDER_DAGEN = 90;
const ACTIE_RE = /aanbied|restant|actie|sale|korting|deal|outlet|op=op|black ?friday|uitverkoop/i;
// v10 (15-12-2026): de koppelingen worden ook bewaard voor de categorieën die de kennisbank
// (pijplijn 11 en 17) nodig heeft: wat whisky is, de streek, onafhankelijke botteling, sample en
// nieuw binnen. Vaste Lightspeed-id's, zodat een hernoemde categorie niet stil wegvalt.
const FACET_CATEGORIEEN = [
  1037697, 1037923, 1037925, 1036277, 1050138, 1037926, 1050382, 1050383, // whisky (scope)
  1049935, 1038788, 1049892, 1037698, 1049864, 1038666, 1083750,         // streek
  1038088, 11040918,                                                      // onafh. botteling, nieuw toegevoegd
  // v11 (18-12-2026): rum en gin, voor de drankomgevingen in de demo (ws-dranken leest alleen
  // naam, merk, prijs, foto en url van deze flessen; besluit John 18-12-2026).
  1038383, 1038389,                                                       // rum, gin
];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const env = (n: string) => (Deno.env.get("WS_" + n) ?? Deno.env.get(n) ?? "").trim();

function config() {
  const key = env("LIGHTSPEED_KEY"), secret = env("LIGHTSPEED_SECRET");
  const cluster = (env("LIGHTSPEED_CLUSTER") || "eu1").toLowerCase();
  const lang = (env("LIGHTSPEED_LANG") || "nl").toLowerCase();
  const mist: string[] = [];
  if (!key) mist.push("WS_LIGHTSPEED_KEY");
  if (!secret) mist.push("WS_LIGHTSPEED_SECRET");
  if (!HOSTS[cluster]) mist.push("WS_LIGHTSPEED_CLUSTER (moet eu1 of us1 zijn)");
  if (mist.length) throw new Error("Instelling ontbreekt of is ongeldig: " + mist.join(", "));
  return { key, secret, host: HOSTS[cluster], lang };
}

class GeenLeesrecht extends Error {}
async function lsGet(path: string, params: Record<string, string>) {
  const c = config();
  const url = new URL(`${c.host}/${c.lang}/${path}.json`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  for (let poging = 0; poging < 3; poging++) {
    const r = await fetch(url, { method: "GET", headers: { Authorization: "Basic " + btoa(`${c.key}:${c.secret}`) } });
    if (r.status === 429) { await sleep(5000 * (poging + 1)); continue; }
    if (r.status === 401) throw new Error(`Lightspeed ${path}: sleutel of secret niet geaccepteerd (HTTP 401)`);
    if (r.status === 403) throw new GeenLeesrecht(`Lightspeed ${path}: de API-sleutel heeft geen leesrecht hierop (HTTP 403) — zet het aan in Lightspeed`);
    if (!r.ok) throw new Error(`Lightspeed ${path}: HTTP ${r.status}`);
    return await r.json();
  }
  throw new Error(`Lightspeed ${path}: rate limit`);
}

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
const idOf = (x: any) => { const i = x?.resource?.id; return typeof i === "number" && i > 0 ? i : null; };
const nu = () => new Date().toISOString();
const vandaagNL = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Amsterdam" }).format(new Date());

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ fout: "alleen POST" }, 405);
  const start = Date.now();

  const url = Deno.env.get("SUPABASE_URL")!;
  const userDb = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const db = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const cronSleutel = req.headers.get("x-ws-cron");
  let doorCron = false;
  if (cronSleutel) {
    const { data: ok } = await db.rpc("ws_cron_ok", { sleutel: cronSleutel });
    if (ok !== true) return json({ fout: "geen toegang" }, 403);
    doorCron = true;
  } else {
    const { data: mag } = await userDb.rpc("ws_heeft_toegang");
    if (mag !== true) return json({ fout: "geen toegang" }, 403);
  }

  let body: { soort?: string; onderdeel?: string; log_id?: number; fase?: string; pagina?: number } = {};
  try { body = await req.json(); } catch { /* leeg */ }
  if (doorCron) { body.onderdeel = "prijzen"; body.soort = "volledig"; }
  const soort = ["volledig", "incrementeel", "test"].includes(body.soort ?? "") ? body.soort! : "test";
  const onderdeel = ["orders", "acties", "prijzen"].includes(body.onderdeel ?? "") ? body.onderdeel! : "catalogus";
  const FASEN: readonly Fase[] = onderdeel === "orders" ? FASEN_ORD : onderdeel === "acties" ? FASEN_ACT
    : onderdeel === "prijzen" ? FASEN_PRIJS : FASEN_CAT;

  // Vervolg of nieuw?
  let logId: number | null = null, fase: Fase = FASEN[0], pagina = 1, p = 0, v = 0, merkenTotaal = 0;
  if (body.log_id) {
    const { data: l } = await db.from("ws_ls_sync_log").select("*").eq("id", body.log_id).maybeSingle();
    if (!l || l.status !== "bezig" || l.soort !== soort) return json({ status: "fout", melding: "deze sync loopt niet meer" }, 409);
    logId = l.id; p = l.producten_bijgewerkt ?? 0; v = l.varianten_bijgewerkt ?? 0;
    fase = (FASEN as readonly string[]).includes(body.fase ?? "") ? body.fase as Fase : FASEN[0];
    pagina = Math.max(1, Math.floor(Number(body.pagina) || 1));
    merkenTotaal = Number(String(l.melding ?? "").match(/^(\d+) merken/)?.[1] ?? 0);
  } else {
    // Een achtergelaten sync (browser dicht) blokkeert niets: na 15 min als afgebroken markeren.
    await db.from("ws_ls_sync_log").update({ status: "fout", klaar_op: nu(), melding: "afgebroken (niet afgemaakt)" })
      .eq("status", "bezig").lt("gestart_op", new Date(Date.now() - 15 * 60_000).toISOString());
    const { data: lopend } = await db.from("ws_ls_sync_log").select("id").eq("status", "bezig").limit(1).maybeSingle();
    if (lopend) return json({ status: "fout", melding: "er loopt al een sync" }, 409);
    const nieuw: Record<string, unknown> = { soort, status: "bezig" };
    if (onderdeel !== "catalogus") nieuw.onderdeel = onderdeel;
    const { data: log, error: logFout } = await db.from("ws_ls_sync_log").insert(nieuw).select("id").single();
    if (logFout && onderdeel === "orders")
      return json({ status: "fout", melding: "orders nog niet ingericht: voer eerst ws_ls_orders_dashboard.sql uit in Supabase" }, 409);
    logId = log?.id ?? null;
  }
  if (!logId) return json({ status: "fout", melding: "logregel niet aangemaakt" }, 500);

  const opslaanTellers = (melding?: string) =>
    db.from("ws_ls_sync_log").update({ producten_bijgewerkt: p, varianten_bijgewerkt: v,
      ...(melding !== undefined ? { melding } : {}) }).eq("id", logId!);

  try {
    // Incrementeel: alleen wat sinds de laatste geslaagde niet-test-sync (min. 1 uur marge) is gewijzigd.
    const extra: Record<string, string> = {};
    if (soort === "incrementeel" && onderdeel !== "acties" && onderdeel !== "prijzen") {
      const basis = () => db.from("ws_ls_sync_log").select("gestart_op")
        .eq("status", "ok").neq("soort", "test").order("gestart_op", { ascending: false }).limit(1);
      let { data: laatst, error: kolomFout } = await basis().eq("onderdeel", onderdeel).maybeSingle();
      if (kolomFout && onderdeel === "catalogus") ({ data: laatst } = await basis().maybeSingle());
      if (laatst) extra.updated_at_min = new Date(new Date(laatst.gestart_op).getTime() - 3600_000).toISOString();
    }
    if (onderdeel === "orders" && !extra.updated_at_min)
      extra.created_at_min = new Date(Date.now() - ORDER_DAGEN * 86400_000).toISOString();
    let velden = "", kortingMelding = "";
    const maxPagina = soort === "test" ? 1 : 200;

    while (true) {
      // Tijdbudget op: terugmelden waar we verder moeten.
      if (Date.now() - start > BUDGET_MS) {
        await opslaanTellers(merkenTotaal ? merkenTotaal + " merken" : undefined);
        await db.from("ws_ls_sync_log").update({ vervolg: { fase, pagina } }).eq("id", logId);
        return json({ status: "verder", soort, onderdeel, log_id: logId, fase, pagina, producten: p, varianten: v });
      }
      const pad = fase;

      // ---------- acties: productkoppelingen, één categorie per stap (pagina = volgnummer) ----------
      // Actiecategorieën plus de vaste kennisbankcategorieën (FACET_CATEGORIEEN).
      if (pad === "koppelingen") {
        const { data: cats } = await db.from("ws_ls_categorieen").select("ls_id")
          .or("actiecategorie.eq.true,ls_id.in.(" + FACET_CATEGORIEEN.join(",") + ")").order("ls_id");
        const cat = (cats ?? [])[pagina - 1];
        if (!cat) { fase = "kortingen"; pagina = 1; continue; }
        // Een grote categorie (Single Malt, ~16 bladen) duurt tot ~40 s: alleen beginnen als dat nog past.
        if (Date.now() - start > BUDGET_MS - 45_000) {
          await opslaanTellers();
          await db.from("ws_ls_sync_log").update({ vervolg: { fase, pagina } }).eq("id", logId);
          return json({ status: "verder", soort, onderdeel, log_id: logId, fase, pagina, producten: p, varianten: v });
        }
        const rows: any[] = [];
        for (let blad = 1; blad <= 40; blad++) {
          const d = await lsGet("categories/products", { category: String(cat.ls_id), limit: String(PER_PAGINA), page: String(blad) });
          const items: any[] = d?.categoriesProducts ?? [];
          for (const x of items) {
            const pid = idOf(x.product);
            if (pid) rows.push({ categorie_ls_id: cat.ls_id, product_ls_id: pid, gesynchroniseerd_op: nu() });
          }
          if (items.length < PER_PAGINA) break;
          await sleep(1100);
        }
        await db.from("ws_ls_categorie_producten").delete().eq("categorie_ls_id", cat.ls_id);
        if (rows.length) {
          const { error } = await db.from("ws_ls_categorie_producten").upsert(rows, { onConflict: "categorie_ls_id,product_ls_id" });
          if (error) throw new Error("opslaan categoriekoppelingen mislukt");
        }
        v += rows.length; pagina++;
        await sleep(1100);
        continue;
      }

      // ---------- acties: kortingsregels (niet fataal bij geen leesrecht) ----------
      if (pad === "kortingen") {
        try {
          let n = 0;
          for (let blad = 1; blad <= 20; blad++) {
            const d = await lsGet("discounts", { limit: String(PER_PAGINA), page: String(blad) });
            const items: any[] = d?.discounts ?? [];
            const rows = items.map((x: any) => ({
              ls_id: x.id, code: x.code ?? null, titel: x.title ?? x.name ?? null,
              soort: x.type ?? x.discountType ?? null, waarde: num(x.discount ?? x.value ?? x.amount),
              actief: x.isActive ?? null, start_op: x.startDate ?? null, eind_op: x.endDate ?? null,
              gesynchroniseerd_op: nu(), ruwe_data: x,
            }));
            if (rows.length) {
              const { error } = await db.from("ws_ls_kortingen").upsert(rows, { onConflict: "ls_id" });
              if (error) throw new Error("opslaan kortingen mislukt");
            }
            n += rows.length;
            if (items.length < PER_PAGINA) break;
            await sleep(1100);
          }
          kortingMelding = n + " kortingsregels";
        } catch (e) {
          if (e instanceof GeenLeesrecht) kortingMelding = "kortingsregels: geen leesrecht (HTTP 403)";
          else throw e;
        }
        break;
      }

      const lsPad = { merken: "brands", producten: "products", varianten: "variants", orders: "orders", categorieen: "categories" }[fase as string]!;
      const d = await lsGet(lsPad, { limit: String(PER_PAGINA), page: String(pagina), ...(fase === "merken" || fase === "categorieen" ? {} : extra) });
      const items: any[] = d?.[lsPad] ?? [];

      if (items.length && pad === "categorieen") {
        const rows = items.map((c: any) => ({
          ls_id: c.id, titel: c.title ?? c.fulltitle ?? null, url: c.url ?? null,
          ouder_ls_id: idOf(c.parent), diepte: num(c.depth), zichtbaar: c.isVisible ?? null,
          actiecategorie: ACTIE_RE.test(String(c.title ?? "") + " " + String(c.url ?? "")),
          gesynchroniseerd_op: nu(), ruwe_data: c,
        }));
        const { error } = await db.from("ws_ls_categorieen").upsert(rows, { onConflict: "ls_id" });
        if (error) throw new Error("opslaan categorieën mislukt");
        p += rows.length;
      } else if (items.length && pad === "orders") {
        // Alleen veldnamen (geen waarden) vastleggen, om de koppeling te kunnen controleren.
        if (!velden) velden = Object.keys(items[0]).sort().join(",").slice(0, 900);
        const rows = items.map((x: any) => ({
          ls_id: x.id, nummer: x.number != null ? String(x.number) : null,
          aangemaakt: x.createdAt ?? null, bijgewerkt: x.updatedAt ?? null,
          status: x.status ?? null, betaalstatus: x.paymentStatus ?? null, verzendstatus: x.shipmentStatus ?? null,
          bedrag_incl: num(x.priceIncl), bedrag_excl: num(x.priceExcl), korting: num(x.discountAmount),
          kanaal: x.channel ?? null,
          land: x.addressShippingCountry?.code ?? x.addressBillingCountry?.code ?? null,
          klant_ls_id: idOf(x.customer), gesynchroniseerd_op: nu(),
        }));
        const { error } = await db.from("ws_ls_orders").upsert(rows, { onConflict: "ls_id" });
        if (error) throw new Error("opslaan orders mislukt (is ws_ls_orders_dashboard.sql uitgevoerd?)");
        p += rows.length;
      } else if (items.length && pad === "merken") {
        const rows = items.map((b: any) => ({ ls_id: b.id, titel: b.title ?? null, gesynchroniseerd_op: nu() }));
        const { error } = await db.from("ws_ls_merken").upsert(rows, { onConflict: "ls_id" });
        if (error) throw new Error("opslaan merken mislukt");
        merkenTotaal += rows.length;
      } else if (items.length && pad === "producten") {
        const mids = [...new Set(items.map((x: any) => idOf(x.brand)).filter(Boolean))] as number[];
        const { data: mk } = mids.length ? await db.from("ws_ls_merken").select("ls_id,titel").in("ls_id", mids) : { data: [] };
        const merk = new Map((mk ?? []).map((m: any) => [m.ls_id, m.titel]));
        const rows = items.map((x: any) => {
          const mid = idOf(x.brand);
          return {
            ls_id: x.id, titel: x.title ?? null, merk_id: mid, merk: mid ? merk.get(mid) ?? null : null,
            url: x.url ?? null, zichtbaar: x.isVisible ?? null, beschrijving_kort: x.description ?? null,
            afbeelding_url: x.image?.src ?? null, ls_aangemaakt: x.createdAt ?? null, ls_bijgewerkt: x.updatedAt ?? null,
            gesynchroniseerd_op: nu(), ruwe_data: x,
          };
        });
        const { error } = await db.from("ws_ls_producten").upsert(rows, { onConflict: "ls_id" });
        if (error) throw new Error("opslaan producten mislukt");
        p += rows.length;
      } else if (items.length && pad === "varianten") {
        const rows = items.map((x: any) => ({
          ls_id: x.id, product_ls_id: x.product?.resource?.id ?? null, titel: x.title ?? null,
          sku: x.sku ?? null, prijs_incl: num(x.priceIncl), prijs_oud_incl: num(x.oldPriceIncl), voorraad: num(x.stockLevel),
          voorraad_bijgehouden: x.stockTracking ? x.stockTracking !== "disabled" : null,
          ls_bijgewerkt: x.updatedAt ?? null, gesynchroniseerd_op: nu(),
        }));
        const ids = [...new Set(rows.map((r: any) => r.product_ls_id).filter(Boolean))];
        const { data: bekend } = ids.length ? await db.from("ws_ls_producten").select("ls_id").in("ls_id", ids) : { data: [] };
        const ok = new Set((bekend ?? []).map((b: any) => b.ls_id));
        const geldig = rows.filter((r: any) => ok.has(r.product_ls_id));
        if (geldig.length) {
          const { error } = await db.from("ws_ls_varianten").upsert(geldig, { onConflict: "ls_id" });
          if (error) throw new Error("opslaan varianten mislukt");
          // Prijshistorie: één regel per variant per dag (Nederlandse datum); laatste stand van die dag telt.
          const dag = vandaagNL();
          const hist = geldig.map((r: any) => ({ variant_ls_id: r.ls_id, datum: dag, prijs_incl: r.prijs_incl, prijs_oud_incl: r.prijs_oud_incl }));
          const { error: hFout } = await db.from("ws_ls_prijshistorie").upsert(hist, { onConflict: "variant_ls_id,datum" });
          if (hFout) throw new Error("opslaan prijshistorie mislukt");
        }
        v += geldig.length;
      }

      // Volgende pagina of volgende fase.
      const faseKlaar = items.length < PER_PAGINA || pagina >= (fase === "merken" || fase === "categorieen" ? 40 : maxPagina);
      if (faseKlaar) {
        const i = FASEN.indexOf(fase);
        if (i === FASEN.length - 1) break;
        fase = FASEN[i + 1]; pagina = 1;
      } else {
        pagina++;
      }
      await sleep(1100);                                  // Lightspeed rate limit
    }

    if (onderdeel === "prijzen") {
      await db.from("ws_ls_sync_log").update({ status: "ok", klaar_op: nu(), producten_bijgewerkt: 0, varianten_bijgewerkt: v,
        vervolg: null, melding: v + " varianten · prijshistorie " + vandaagNL() }).eq("id", logId);
      return json({ status: "ok", soort, onderdeel, log_id: logId, varianten: v });
    }
    if (onderdeel === "acties") {
      await db.from("ws_ls_sync_log").update({ status: "ok", klaar_op: nu(), producten_bijgewerkt: p, varianten_bijgewerkt: v,
        melding: p + " categorieën · " + v + " productkoppelingen (actie- en kennisbankcategorieën) · " + kortingMelding }).eq("id", logId);
      return json({ status: "ok", soort, onderdeel, log_id: logId, categorieen: p, koppelingen: v, kortingen: kortingMelding });
    }
    if (onderdeel === "orders") {
      // Bewaartermijn: alleen de laatste ORDER_DAGEN dagen.
      await db.from("ws_ls_orders").delete().lt("aangemaakt", new Date(Date.now() - ORDER_DAGEN * 86400_000).toISOString());
      await db.from("ws_ls_sync_log").update({ status: "ok", klaar_op: nu(), producten_bijgewerkt: p, varianten_bijgewerkt: 0,
        melding: p + " orders" + (soort === "test" && velden ? " · velden: " + velden : "") }).eq("id", logId);
      return json({ status: "ok", soort, onderdeel, log_id: logId, orders: p });
    }
    await db.from("ws_ls_sync_log").update({ status: "ok", klaar_op: nu(),
      producten_bijgewerkt: p, varianten_bijgewerkt: v, melding: merkenTotaal + " merken" }).eq("id", logId);
    return json({ status: "ok", soort, onderdeel, log_id: logId, producten: p, varianten: v, merken: merkenTotaal });
  } catch (e) {
    const melding = e instanceof Error ? e.message : "onbekende fout";
    await db.from("ws_ls_sync_log").update({ status: "fout", klaar_op: nu(),
      producten_bijgewerkt: p, varianten_bijgewerkt: v, melding }).eq("id", logId);
    return json({ status: "fout", melding }, 500);
  }
});
