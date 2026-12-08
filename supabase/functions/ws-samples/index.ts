// Whiskysite: sample van een fles in Lightspeed zetten (9-12-2026).
// SCHRIJFT IN LIGHTSPEED (producten en varianten). Daarom:
// - werkt alleen als het geheim WS_SAMPLES = "aan" staat. Alleen in whiskysite-test (testwinkel);
//   voor de echte winkel pas na apart akkoord van John en Jack.
// - API-sleutel met productrechten: WS_LS_SAMPLE_KEY en WS_LS_SAMPLE_SECRET; zolang die er niet
//   zijn, de schrijfsleutel van het afrekenen (WS_LS_CHECKOUT_*). De sleutel van de sync (WS_LIGHTSPEED_*) blijft alleen-lezen en wordt hier niet gebruikt.
// - één fles per aanroep, en alleen als Jack hem in het beheer heeft aangevinkt (ws_samples.aan)
//   met een prijs. Jacks vinkje plus de knop per regel is het akkoord per regel.
// - de titel maakt de functie zelf uit de titel van de fles; de browser stuurt alleen het fles-id.
// - nieuw sampleproduct: eigen product (zoals de bestaande samples), verborgen, voorraad 0.
//   Jack zet het zelf zichtbaar in Lightspeed zodra de flesjes klaarstaan.
// - bestaat de sample al (eerder via deze functie gezet), dan alleen de prijs bijwerken.
// - elk antwoord van Lightspeed komt (ingekort) in ws_samples_log.
// Aanroep: POST {fles: <ls_id van de fles>} met de JWT van een ingelogde beheerder.
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (n: string) => (Deno.env.get(n) ?? "").trim();
const HOSTS: Record<string, string> = { eu1: "https://api.webshopapp.com", us1: "https://api.shoplightspeed.com" };
// Jacks eigen sample-foto's uit de winkel (dezelfde als bij de bestaande samples).
const FOTO: Record<number, string> = {
  6: "https://cdn.webshopapp.com/shops/39103/files/500428095/6-cl.jpg",
  3: "https://cdn.webshopapp.com/shops/39103/files/458900699/3-cl.jpg",
};

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

class Melding extends Error {}

// Nieuwe projecten (zoals whiskysite-test) hebben de oude service-role-sleutel soms uit staan;
// dan geldt de nieuwe geheime sleutel uit SUPABASE_SECRET_KEYS.
function dienstSleutel() {
  try {
    const j = JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}");
    const k = j.default ?? Object.values(j)[0];
    if (typeof k === "string" && k) return k;
  } catch { /* oude vorm */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}

function config() {
  if (env("WS_SAMPLES") !== "aan") throw new Melding("Samples in Lightspeed zetten staat uit in deze omgeving.");
  // Eigen samplesleutel als die er is; anders de schrijfsleutel van het afrekenen (WS_LS_CHECKOUT_*),
  // op aanwijzing van John (9-12-2026, testwinkel). Die sleutel heeft dan ook productrechten nodig.
  const eigen = !!env("WS_LS_SAMPLE_KEY");
  const key = eigen ? env("WS_LS_SAMPLE_KEY") : env("WS_LS_CHECKOUT_KEY");
  const secret = eigen ? env("WS_LS_SAMPLE_SECRET") : env("WS_LS_CHECKOUT_SECRET");
  const host = HOSTS[(env("WS_LIGHTSPEED_CLUSTER") || "eu1").toLowerCase()];
  const lang = (env("WS_LIGHTSPEED_LANG") || "nl").toLowerCase();
  if (!key || !secret || !host) throw new Melding("Samples zijn nog niet ingesteld (sleutel ontbreekt).");
  return { key, secret, host, lang };
}

type Stap = { stap: string; status: number; antwoord: unknown };
async function ls(stappen: Stap[], method: string, pad: string, body?: unknown) {
  const c = config();
  const r = await fetch(`${c.host}/${c.lang}/${pad}.json`, {
    method,
    headers: { Authorization: "Basic " + btoa(`${c.key}:${c.secret}`), "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const tekst = await r.text();
  let data: any = null;
  try { data = tekst ? JSON.parse(tekst) : null; } catch { data = null; }
  stappen.push({ stap: `${method} ${pad.replace(/\d{4,}/g, "#")}`, status: r.status, antwoord: kort(data) });
  if (r.status === 401 || r.status === 403) throw new Melding(`Lightspeed weigert de sleutel voor ${pad.split("/")[0]} (HTTP ${r.status}). Geef de sleutel in Lightspeed schrijfrecht op producten.`);
  if (r.status === 429) throw new Melding("Het is even druk bij Lightspeed. Probeer het over een minuut opnieuw.");
  if (!r.ok) {
    const m = data?.error?.message ?? data?.message ?? "";
    throw new Melding(m ? `Lightspeed: ${m}` : `Lightspeed gaf een fout (HTTP ${r.status}).`);
  }
  return data;
}
// Alleen de velden die ertoe doen, zodat het logboek klein en leesbaar blijft.
function kort(d: any): unknown {
  const p = d?.product, v = d?.variant, vs = d?.variants, im = d?.productImage;
  if (p) return { product: { id: p.id, title: p.title, visibility: p.visibility, url: p.url } };
  if (v) return { variant: { id: v.id, priceIncl: v.priceIncl, stockLevel: v.stockLevel, stockTracking: v.stockTracking } };
  if (Array.isArray(vs)) return { variants: vs.map((x: any) => ({ id: x.id, isDefault: x.isDefault, priceIncl: x.priceIncl })) };
  if (im) return { productImage: { id: im.id, src: im.src } };
  if (d?.error) return { error: d.error };
  return d == null ? null : "ok";
}

// "Laphroaig Select Oak 0,70 ltr 40%" -> "Laphroaig Select Oak 40% 6 CL Sample"
function sampleTitel(fles: string, maat: number) {
  let t = fles.replace(/\s+/g, " ").trim();
  const abv = t.match(/(\d{2}(?:[.,]\d{1,2})?)\s*%/);
  t = t.replace(/\s*\d{2}(?:[.,]\d{1,2})?\s*%/, "");
  t = t.replace(/\s*\d+(?:[.,]\d+)?\s*(?:ltr|liter|l|cl)\b\.?/i, "").replace(/\s*\b[01][,.]\d{2}\b/, "").replace(/\s+/g, " ").trim();
  if (!t) throw new Melding("De titel van de fles is leeg.");
  return `${t}${abv ? " " + abv[1] + "%" : ""} ${maat} CL Sample`.slice(0, 200);
}

// Naam zonder maat, alcohol en "sample", om fles en sample te herkennen (zelfde regel als samples.js).
function naam(t: string) {
  return String(t || "").toLowerCase()
    .replace(/\d{2}(?:[.,]\d{1,2})?\s*%/g, " ")
    .replace(/\d+(?:[.,]\d+)?\s*(?:ltr|liter|l|cl)\b\.?/g, " ")
    .replace(/\b[01][,.]\d{2}\b/g, " ")            // "1,00" zonder eenheid = liter
    .replace(/\bsample\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
}

async function fotoBase64(url: string) {
  const r = await fetch(url);
  if (!r.ok) return null;
  const b = new Uint8Array(await r.arrayBuffer());
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ fout: "alleen POST" }, 405);

  const url = env("SUPABASE_URL");
  const userDb = createClient(url, env("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: mag } = await userDb.rpc("ws_heeft_toegang");
  if (mag !== true) return json({ fout: "geen toegang" }, 403);
  const { data: wie } = await userDb.auth.getUser();
  const db = createClient(url, dienstSleutel());

  let body: any = {};
  try { body = await req.json(); } catch { /* leeg */ }
  const flesId = Number(body?.fles);
  if (!Number.isInteger(flesId) || flesId <= 0) return json({ fout: "geen geldige fles" }, 400);

  const stappen: Stap[] = [];
  const log = async (extra: Record<string, unknown>) => {
    const { data: t } = wie?.user ? await db.from("ws_toegang").select("naam").eq("user_id", wie.user.id).maybeSingle() : { data: null };
    await db.from("ws_samples_log").insert({ fles_ls_id: flesId, actie: "lightspeed", door: wie?.user?.id ?? null,
      door_naam: t?.naam ?? null, ls_antwoord: stappen, ...extra });
  };

  try {
    config();
    const { data: keuze, error: kFout } = await db.from("ws_samples").select("*").eq("fles_ls_id", flesId).maybeSingle();
    if (kFout) throw new Error("ws_samples lezen: " + kFout.message);
    if (!keuze || !keuze.aan) throw new Melding("Deze fles is niet aangevinkt voor een sample.");
    const prijs = Number(keuze.prijs);
    if (!Number.isFinite(prijs) || prijs < 0.5 || prijs > 999) throw new Melding("Vul eerst een geldige prijs in.");
    const maat = keuze.maat_cl === 3 ? 3 : 6;

    let productId = Number(keuze.sample_ls_id) || 0, variantId = Number(keuze.sample_variant_id) || 0, nieuw = false;
    let titel = "";
    if (productId) {
      // Bestaat het product nog? Zo niet, dan opnieuw aanmaken.
      const c = config();
      const r = await fetch(`${c.host}/${c.lang}/products/${productId}.json`, { headers: { Authorization: "Basic " + btoa(`${c.key}:${c.secret}`) } });
      stappen.push({ stap: "GET products/#", status: r.status, antwoord: r.ok ? kort(await r.json()) : null });
      if (r.status === 404) { productId = 0; variantId = 0; }
      else if (!r.ok) throw new Melding(`Lightspeed gaf een fout bij het controleren (HTTP ${r.status}).`);
    }
    // Staat er al een sample in de winkel (van vóór deze functie)? Dan die koppelen en alleen de prijs
    // bijwerken. Het beheer stuurt dan het id mee; de functie controleert of het echt de sample van
    // deze fles is (titel met "sample" en dezelfde naam zonder maat en alcohol).
    const bestaand = Number(body?.sample);
    if (!productId && Number.isInteger(bestaand) && bestaand > 0) {
      const { data: rij } = await db.from("ws_ls_producten").select("ls_id,titel").in("ls_id", [flesId, bestaand]);
      const f = rij?.find((x: any) => x.ls_id === flesId), s = rij?.find((x: any) => x.ls_id === bestaand);
      if (!f || !s || !/sample/i.test(s.titel ?? "") || naam(f.titel) !== naam(s.titel)) {
        throw new Melding("Die sample hoort niet bij deze fles.");
      }
      const { data: v } = await db.from("ws_ls_varianten").select("ls_id").eq("product_ls_id", bestaand).limit(1);
      productId = bestaand;
      variantId = Number(v?.[0]?.ls_id) || 0;
    }
    if (!productId) {
      const { data: fles } = await db.from("ws_ls_producten").select("ls_id,titel,merk_id").eq("ls_id", flesId).maybeSingle();
      if (!fles?.titel) throw new Melding("Deze fles staat niet (meer) in de gesynchroniseerde catalogus. Draai eerst een sync.");
      if (/sample/i.test(fles.titel)) throw new Melding("Dit is zelf al een sample.");
      titel = sampleTitel(fles.titel, maat);
      const product: Record<string, unknown> = { visibility: "hidden", title: titel, fulltitle: titel };
      if (fles.merk_id) product.brand = fles.merk_id;
      const p = await ls(stappen, "POST", "products", { product });
      productId = Number(p?.product?.id);
      if (!productId) throw new Melding("Lightspeed gaf geen product-id terug.");
      nieuw = true;
      // Meteen vastleggen, zodat een tweede klik geen tweede product maakt.
      await db.from("ws_samples").update({ sample_ls_id: productId, status: "fout", melding: "aangemaakt, prijs nog niet gezet" }).eq("fles_ls_id", flesId);
    }
    if (!variantId) {
      // Lightspeed maakt bij een nieuw product zelf een standaardvariant aan.
      const c = config();
      const r = await fetch(`${c.host}/${c.lang}/variants.json?product=${productId}`, { headers: { Authorization: "Basic " + btoa(`${c.key}:${c.secret}`) } });
      const d = await r.json().catch(() => null);
      stappen.push({ stap: "GET variants?product=#", status: r.status, antwoord: kort(d) });
      const lijst = Array.isArray(d?.variants) ? d.variants : [];
      const v = lijst.find((x: any) => x.isDefault) ?? lijst[0];
      if (v?.id) variantId = Number(v.id);
    }
    const variant: Record<string, unknown> = { priceIncl: prijs };
    if (nieuw) Object.assign(variant, { stockTracking: "enabled", stockLevel: 0, title: `${maat} cl` });
    if (variantId) await ls(stappen, "PUT", `variants/${variantId}`, { variant });
    else {
      const v = await ls(stappen, "POST", "variants", { variant: { ...variant, product: productId, isDefault: true } });
      variantId = Number(v?.variant?.id) || 0;
    }
    let fotoMelding = "";
    if (nieuw) {
      try {
        const b64 = await fotoBase64(FOTO[maat]);
        if (b64) await ls(stappen, "POST", `products/${productId}/images`, { productImage: { attachment: b64, filename: `sample-${maat}cl.jpg` } });
      } catch (e) { fotoMelding = " (foto niet gezet: " + (e instanceof Error ? e.message : "fout") + ")"; }
    }

    const melding = (nieuw ? `Sample aangemaakt in Lightspeed (verborgen, voorraad 0), prijs ${prijs.toFixed(2)}` : `Prijs bijgewerkt naar ${prijs.toFixed(2)}`) + fotoMelding;
    await db.from("ws_samples").update({ sample_ls_id: productId, sample_variant_id: variantId || null, ls_prijs: prijs,
      status: "in_lightspeed", melding, lightspeed_op: new Date().toISOString() }).eq("fles_ls_id", flesId);
    await log({ aan: true, prijs, maat_cl: maat, ls_status: 200 });
    return json({ status: "ok", nieuw, product: productId, variant: variantId, titel: titel || null, prijs, melding, stappen });
  } catch (e) {
    const bekend = e instanceof Melding;
    const m = bekend ? e.message : "Er ging iets mis. Probeer het later opnieuw.";
    if (!bekend) console.error("ws-samples", e instanceof Error ? e.message : String(e));
    await db.from("ws_samples").update({ melding: m }).eq("fles_ls_id", flesId);
    await log({ ls_status: stappen.length ? stappen[stappen.length - 1].status : null }).catch(() => {});
    return json({ status: "fout", melding: m, stappen }, bekend ? 422 : 500);
  }
});
