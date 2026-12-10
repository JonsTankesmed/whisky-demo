// Whiskysite: afrekenen op de eigen site (route 2). Maakt via de checkout-API van Lightspeed een
// bestelling aan; de klant blijft op de site tot het betalen zelf.
// SCHRIJFT IN LIGHTSPEED (checkouts en orders). Daarom:
// - werkt alleen als het geheim WS_AFREKENEN = "aan" staat. Voor de testwinkel is dat goedgekeurd
//   (8 december 2026). Voor de echte winkel pas na Jacks akkoord.
// - eigen API-sleutel met alleen checkoutrechten: WS_LS_CHECKOUT_KEY en WS_LS_CHECKOUT_SECRET.
//   De sleutel van de sync (WS_LIGHTSPEED_*) blijft alleen-lezen en wordt hier niet gebruikt.
// - persoonsgegevens gaan alleen door naar Lightspeed; niets wordt in Supabase bewaard of gelogd.
// - een checkout is alleen te vervolgen met het token dat bij het starten is meegegeven (HMAC).
// - mails van Lightspeed aan de klant (orderbevestiging) alleen als WS_AFREKENEN_MAILS = "aan".
// Acties (POST JSON):
//   start   {klant, adres, regels:[{variant,aantal}], leeftijd:true} -> {checkout, token, verzend[], bedragen}
//   verzend {checkout, token, verzend_id}                         -> {betaal[], bedragen}
//   betaal  {checkout, token, betaal_id}                          -> {bedragen}
//   bestel  {checkout, token, akkoord:true}                       -> {order_id, payment_url}

const env = (n: string) => (Deno.env.get(n) ?? "").trim();
const HOSTS: Record<string, string> = { eu1: "https://api.webshopapp.com", us1: "https://api.shoplightspeed.com" };

const TOEGESTAAN = env("WS_TOEGESTAAN").split(",").map((s) => s.trim()).filter(Boolean)
  .concat(["https://jonstankesmed.github.io", "http://localhost:8765"]);
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && TOEGESTAAN.includes(origin) ? origin : TOEGESTAAN[0],
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});

class Melding extends Error {}
// Fouten van Lightspeed: in het logboek alleen de HTTP-status en een eigen foutcode, nooit tekst
// van Lightspeed (die kan gegevens van de koper bevatten). Codes: LS_SLEUTEL, LS_DRUK, LS_FOUT,
// LS_GEEN_ID, INTERN. Het pad gaat mee zonder nummers (checkouts/#/products).
class LsFout extends Error {
  code: string; status: number;
  constructor(code: string, status = 0) { super(code); this.code = code; this.status = status; }
}
const logFout = (code: string, status: number, pad = "") =>
  console.error("ws-afrekenen", code, status || "-", pad.replace(/\d+/g, "#"));

function config() {
  if (env("WS_AFREKENEN") !== "aan") throw new Melding("Afrekenen op de site staat uit.");
  const key = env("WS_LS_CHECKOUT_KEY"), secret = env("WS_LS_CHECKOUT_SECRET");
  const host = HOSTS[(env("WS_LIGHTSPEED_CLUSTER") || "eu1").toLowerCase()];
  const lang = (env("WS_LIGHTSPEED_LANG") || "nl").toLowerCase();
  if (!key || !secret || !host) throw new Melding("Afrekenen is nog niet ingesteld (sleutel ontbreekt).");
  return { key, secret, host, lang };
}

async function ls(method: string, pad: string, body?: unknown) {
  const c = config();
  const r = await fetch(`${c.host}/${c.lang}/${pad}.json`, {
    method,
    headers: { Authorization: "Basic " + btoa(`${c.key}:${c.secret}`), "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const tekst = await r.text();
  let data: any = null;
  try { data = tekst ? JSON.parse(tekst) : null; } catch { data = null; }
  if (r.status === 401 || r.status === 403) { logFout("LS_SLEUTEL", r.status, `${method} ${pad}`); throw new LsFout("LS_SLEUTEL", r.status); }
  if (r.status === 429) { logFout("LS_DRUK", r.status, `${method} ${pad}`); throw new Melding("Het is even druk. Probeer het over een minuut opnieuw."); }
  if (!r.ok) {
    // De melding van Lightspeed gaat wel terug naar de koper zelf (die heeft zijn eigen gegevens
    // net ingevuld), maar niet naar het logboek.
    const m = data?.error?.message ?? data?.message ?? "";
    logFout("LS_FOUT", r.status, `${method} ${pad}`);
    throw new Melding(m ? `Lightspeed: ${String(m).replace(/[\u0000-\u001f]/g, " ").slice(0, 200)}` : `Lightspeed gaf een fout (HTTP ${r.status}).`);
  }
  return data;
}

// Token = HMAC(checkout-id) met het checkout-secret: alleen wie de checkout startte, kan verder.
async function token(id: number) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(config().secret + "|ws-afrekenen"),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(String(id))));
  return Array.from(s.slice(0, 16)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function checkToken(b: any) {
  const id = Number(b.checkout);
  if (!Number.isInteger(id) || id <= 0 || typeof b.token !== "string" || b.token !== await token(id)) {
    throw new Melding("Deze bestelling is verlopen. Begin opnieuw bij je gegevens.");
  }
  return id;
}

const tekst = (v: unknown, max = 120) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const bedrag = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.round(n * 100) / 100 : null; };
function bedragen(c: any) {
  // quote.price_incl is het totaal van de checkout, inclusief gekozen verzend- en betaalkosten
  // (getest 9 december 2026: 39,85 + 6,95 = 46,80).
  const totaal = bedrag(c?.quote?.price_incl);
  const verzending = bedrag(c?.shipment_method?.price_incl), betaalkosten = bedrag(c?.payment_method?.price_incl);
  const producten = totaal == null ? null : Math.round((totaal - (verzending ?? 0) - (betaalkosten ?? 0)) * 100) / 100;
  return { producten, verzending, betaalkosten, totaal };
}

const LANDEN = new Set(["NL","DE","AT","BG","CZ","DK","EE","ES","FR","GB","GR","HR","HU","IT","LT","LU","LV","NO","PL","PT","RO","SI","SK","CH"]);

async function start(b: any) {
  if (b.leeftijd !== true) throw new Melding("Je moet 18 jaar of ouder zijn om alcohol te bestellen.");
  const k = b.klant ?? {}, a = b.adres ?? {};
  const klant = { firstname: tekst(k.voornaam, 60), lastname: tekst(k.achternaam, 80), email: tekst(k.mail, 120), phone: tekst(k.tel, 30) };
  const land = tekst(a.land, 2).toUpperCase();
  const adres = {
    name: `${klant.firstname} ${klant.lastname}`.trim(),
    address1: tekst(a.straat, 100), number: tekst(a.huisnummer, 10), extension: tekst(a.toevoeging, 10),
    zipcode: tekst(a.postcode, 12), city: tekst(a.plaats, 60), country: land.toLowerCase(),
  };
  if (!klant.firstname || !klant.lastname || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(klant.email)) throw new Melding("Vul je naam en een geldig e-mailadres in.");
  if (!adres.address1 || !adres.number || !adres.zipcode || !adres.city) throw new Melding("Vul je adres volledig in.");
  if (!LANDEN.has(land)) throw new Melding("Naar dit land verzenden we niet.");
  const regels = Array.isArray(b.regels) ? b.regels.slice(0, 40).map((r: any) => ({ variant_id: Number(r?.variant), quantity: Number(r?.aantal) }))
    .filter((r: any) => Number.isInteger(r.variant_id) && r.variant_id > 0 && Number.isInteger(r.quantity) && r.quantity > 0 && r.quantity <= 60) : [];
  if (!regels.length) throw new Melding("Je mandje is leeg.");

  const c = await ls("POST", "checkouts", {
    mode: "guest", customer: { ...klant, type: "private" },
    billing_address: adres, shipping_address: adres,
    notifications: env("WS_AFREKENEN_MAILS") === "aan",
  });
  const id = Number(c?.id);
  if (!id) throw new LsFout("LS_GEEN_ID");
  for (const r of regels) await ls("POST", `checkouts/${id}/products`, r);
  const methodes = await ls("GET", `checkouts/${id}/shipment_methods`);
  const nu = await ls("GET", `checkouts/${id}`);
  const verzend = (Array.isArray(methodes) ? methodes : []).map((m: any) => ({
    id: String(m.id), titel: tekst(m.title, 120), omschrijving: tekst(m.description, 240),
    prijs: bedrag(m.price_incl), afhalen: !!m.is_pickup, punt: !!m.is_servicepoint,
  }));
  return { checkout: id, token: await token(id), verzend, bedragen: bedragen(nu) };
}

async function verzend(b: any) {
  const id = await checkToken(b);
  const vid = tekst(b.verzend_id, 200);
  if (!vid) throw new Melding("Kies hoe je je flessen wilt ontvangen.");
  const c = await ls("PUT", `checkouts/${id}`, { shipment_method: vid });
  const lijst = await ls("GET", `checkouts/${id}/payment_methods`);
  const betaal: any[] = [];
  for (const p of Array.isArray(lijst) ? lijst : []) {
    const ms = p?.methods && typeof p.methods === "object" ? Object.values(p.methods) : [];
    if (!ms.length) betaal.push({ id: `${p.id}|${p.id}`, titel: tekst(p.title), omschrijving: tekst(p.description, 200), prijs: bedrag(p.price_incl) });
    for (const m of ms as any[]) betaal.push({ id: `${p.id}|${m.id}`, titel: tekst(m.title), omschrijving: tekst(p.title), prijs: bedrag(m.price_incl ?? p.price_incl) });
  }
  return { betaal, bedragen: bedragen(c) };
}

async function betaal(b: any) {
  const id = await checkToken(b);
  const [prov, meth] = tekst(b.betaal_id, 120).split("|");
  if (!prov) throw new Melding("Kies een betaalmethode.");
  const c = await ls("PUT", `checkouts/${id}`, { payment_method: { id: prov, method: meth || prov } });
  return { bedragen: bedragen(c) };
}

async function bestel(b: any) {
  const id = await checkToken(b);
  if (b.akkoord !== true) throw new Melding("Ga akkoord met de algemene voorwaarden.");
  await ls("PUT", `checkouts/${id}`, { terms: true });
  const v = await ls("GET", `checkouts/${id}/validate`);
  if (!v?.validated) {
    const f = Array.isArray(v?.errors) ? v.errors.map((x: unknown) => tekst(x, 200)).join(" ") : "";
    throw new Melding(f || "De bestelling is nog niet compleet.");
  }
  const o = await ls("POST", `checkouts/${id}/order`, { comment: "" });
  return { order_id: o?.order_id ?? null, payment_url: typeof o?.payment_url === "string" ? o.payment_url : null };
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get("Origin"));
  const json = (x: unknown, s = 200) => new Response(JSON.stringify(x), { status: s, headers: { ...h, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { headers: h });
  if (req.method !== "POST") return json({ fout: "alleen POST" }, 405);
  let b: any;
  try { b = await req.json(); } catch { return json({ fout: "ongeldige invoer" }, 400); }
  try {
    const acties: Record<string, (b: any) => Promise<unknown>> = { start, verzend, betaal, bestel };
    const f = acties[String(b?.actie)];
    if (!f) return json({ fout: "onbekende actie" }, 400);
    return json(await f(b));
  } catch (e) {
    if (e instanceof Melding) return json({ fout: e.message }, 422);
    if (e instanceof LsFout) { if (e.code !== "LS_SLEUTEL") logFout(e.code, e.status); }
    else logFout("INTERN", 0); // geen foutmelding: die kan tekst van Lightspeed of van de koper bevatten
    return json({ fout: "Er ging iets mis bij het afrekenen. Probeer het opnieuw." }, 500);
  }
});
