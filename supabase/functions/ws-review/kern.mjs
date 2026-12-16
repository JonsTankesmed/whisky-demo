// Kern van ws-review: zoeken, artikel ophalen, zinnen kiezen en het besluit. Zonder Deno of
// Supabase, zodat tools/reviewtoets dezelfde code draait als de server.
//
// Uitgangspunten:
// - Alleen twee sites en hun eigen schrijver. De link wordt streng gelezen; een doorverwijzing naar
//   een andere host wordt geweigerd.
// - De browser stuurt nooit tekst van een review mee, alleen zinsnummers. De server haalt het artikel
//   opnieuw op en knipt zelf. Zo staat er nooit iets onder iemands naam dat die niet schreef.
// - Alles wat terugkomt is platte tekst. De site moet die nog wel ontsnappen bij het tonen.
// - Er wordt niets omzeild: weigert een site een pagina, dan is dat de melding.

export const MAX_FRAGMENT = 600, MAX_KANDIDATEN = 5;
const MAX_BYTES = 2_000_000, TIJD_MS = 8000, MAX_ZINNEN = 400;

const SITES = {
  "wordsofwhisky.com": {
    site: "Words of Whisky", schrijver: "Thijs Klaverstijn", namen: ["thijs klaverstijn"],
    basis: "https://wordsofwhisky.com", pad: /^\/[A-Za-z0-9_-]+\/$/,
  },
  "whiskynotes.be": {
    site: "WhiskyNotes", schrijver: "Ruben Luyten", namen: ["ruben", "ruben luyten"],
    basis: "https://www.whiskynotes.be", pad: /^\/[0-9]{4}\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/$/,
  },
};

/** Een fout met een tekst die Jack mag zien. */
export class Melding extends Error {
  constructor(status, tekst) { super(tekst); this.status = status; }
}

const siteVan = (host) => SITES[String(host).toLowerCase().replace(/^www\./, "")] ?? null;

/** Leest een link en geeft { site, link } terug, of gooit een Melding. */
export function leesLink(ruw) {
  let u;
  try { u = new URL(String(ruw ?? "").trim()); } catch { throw new Melding(400, "Dit is geen geldige link."); }
  const s = siteVan(u.hostname);
  if (!s || u.protocol !== "https:" || u.port || u.username || u.password) {
    throw new Melding(400, "Alleen een link van wordsofwhisky.com of whiskynotes.be (met https) kan.");
  }
  const pad = u.pathname.endsWith("/") ? u.pathname : u.pathname + "/";
  if (!s.pad.test(pad)) throw new Melding(400, "Dit is geen link naar één artikel op " + s.site + ".");
  return { site: s, link: s.basis + pad };
}

/** Haalt een adres op: tijdslimiet, maximale omvang, en alleen binnen dezelfde site. */
async function haalOp(adres, haal) {
  const start = siteVan(new URL(adres).hostname);
  const stop = AbortSignal.timeout(TIJD_MS);
  let nu = adres;
  try {
    for (let stap = 0; stap < 4; stap++) {
      const r = await haal(nu, { redirect: "manual", signal: stop, headers: { Accept: "text/html,application/json" } });
      if (r.status >= 300 && r.status < 400) {
        const naar = new URL(r.headers.get("location") ?? "", nu);
        if (naar.protocol !== "https:" || naar.port || siteVan(naar.hostname) !== start) {
          throw new Melding(502, "De link verwijst door naar een andere site. Dat is geweigerd.");
        }
        nu = naar.href;
        continue;
      }
      if (r.status === 404) throw new Melding(404, "Dit artikel bestaat niet (meer) op " + start.site + ".");
      if (r.status !== 200) throw new Melding(502, start.site + " geeft deze pagina niet (code " + r.status + ").");
      const delen = []; let bytes = 0;
      for await (const deel of r.body) {
        bytes += deel.length;
        if (bytes > MAX_BYTES) throw new Melding(502, "Deze pagina is te groot om te lezen.");
        delen.push(deel);
      }
      const alles = new Uint8Array(bytes); let plek = 0;
      for (const d of delen) { alles.set(d, plek); plek += d.length; }
      return new TextDecoder().decode(alles);
    }
    throw new Melding(502, "De link verwijst te vaak door.");
  } catch (e) {
    if (e instanceof Melding) throw e;
    throw new Melding(502, start.site + " antwoordt niet. Probeer het later opnieuw.");
  }
}

const NAMEN = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", eacute: "é", egrave: "è", agrave: "à", ccedil: "ç", uuml: "ü",
  ouml: "ö", auml: "ä", euml: "ë", iuml: "ï", ecirc: "ê", ocirc: "ô", acirc: "â", ntilde: "ñ", deg: "°", pound: "£", euro: "€" };
export function ontcijfer(t) {
  return String(t ?? "").replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (heel, n) => {
    if (n[0] !== "#") return NAMEN[n.toLowerCase()] ?? heel;
    const c = /^#x/i.test(n) ? parseInt(n.slice(2), 16) : parseInt(n.slice(1), 10);
    return c > 31 && c <= 0x10ffff && !(c >= 0xd800 && c <= 0xdfff) ? String.fromCodePoint(c) : " ";
  });
}
const net = (t) => t.replace(/\s+/g, " ").trim();
const plat = (html) => net(ontcijfer(String(html ?? "").replace(/<[^>]*>/g, " ")));

const TAG = /<!--[\s\S]*?-->|<(script|style|noscript|svg|form|button|figure)\b[\s\S]*?<\/\1\s*>|<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/gi;
const BLOK = /^(p|div|h[1-6]|li|ul|ol|br|hr|blockquote|section|article|table|tr|td)$/;
const zinnenIn = new Intl.Segmenter("en", { granularity: "sentence" });

/**
 * Maakt van de HTML van een artikel een lijst regels: { t, deel, kop } (zin of tussenkop) en per deel de
 * gevonden scores. Een tussenkop begint een nieuw deel; een artikel over twee flessen heeft er dus twee.
 */
export function ontleed(html) {
  const regels = [], scores = {};
  let deel = 0, tekst = "", kop = false, scoreblok = false, klaar = false;
  const score = (s) => { (scores[deel] = scores[deel] ?? []).includes(s) || scores[deel].push(s); };
  const spoel = () => {
    const t = net(ontcijfer(tekst)); tekst = "";
    if (!t || klaar) return;
    if (scoreblok) { if (/^\d{1,2}([.,]\d)?$/.test(t) && parseFloat(t.replace(",", ".")) <= 10) score(t.replace(",", ".") + "/10"); return; }
    if (kop) {
      if (/^(related posts|comments|leave a reply)/i.test(t)) { klaar = true; return; }
      deel++; regels.push({ t, deel, kop: true }); return;
    }
    if (/^(conclusion|summary)$/i.test(t)) return;
    for (const m of t.matchAll(/\b(\d{2,3})\s*\/\s*100\b/g)) if (+m[1] <= 100) score(m[1] + "/100");
    for (const z of zinnenIn.segment(t)) {
      const zin = z.segment.trim();
      if (zin && regels.length < MAX_ZINNEN) regels.push({ t: zin, deel, kop: false });
    }
  };
  let vorig = 0;
  for (const m of html.matchAll(TAG)) {
    tekst += html.slice(vorig, m.index); vorig = m.index + m[0].length;
    const naam = (m[3] ?? "").toLowerCase();
    if (!naam) { tekst += " "; continue; }
    if (!BLOK.test(naam)) continue;
    spoel();
    if (/^h[1-6]$/.test(naam)) kop = !m[2];
    if (naam === "div") scoreblok = !m[2] && /class=["'](?:[^"']*\s)?score(?:\s[^"']*)?["']/i.test(m[4] ?? "");
  }
  tekst += html.slice(vorig); spoel();
  return { regels, scores };
}

/** Het blok met class "entry-content", tot en met de bijbehorende sluitende div. */
function inhoudsblok(html) {
  const begin = /<div\b[^>]*class="[^"]*\bentry-content\b(?!-)[^"]*"[^>]*>/i.exec(html);
  if (!begin) return "";
  const van = begin.index + begin[0].length, re = /<(\/?)div\b[^>]*>/gi; re.lastIndex = van;
  let diep = 1, m;
  while ((m = re.exec(html))) { diep += m[1] ? -1 : 1; if (!diep) return html.slice(van, m.index); }
  return "";
}
const meta = (html, naam) => {
  const tag = (html.match(/<meta\b[^>]*>/gi) ?? []).find((t) => new RegExp(`(name|property)=["']${naam}["']`, "i").test(t));
  return tag ? ontcijfer(/content="([^"]*)"/i.exec(tag)?.[1] ?? "") : "";
};

async function vingerafdruk(regels) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(regels)));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

/** Haalt één artikel op en controleert de schrijver. */
export async function leesArtikel(ruweLink, haal) {
  const { site, link } = leesLink(ruweLink);
  let titel, datum, auteur, html;
  if (site === SITES["wordsofwhisky.com"]) {
    const slug = link.slice(site.basis.length + 1, -1);
    let lijst;
    const ruw = await haalOp(site.basis + "/wp-json/wp/v2/posts?slug=" + encodeURIComponent(slug) + "&_embed=author", haal);
    try { lijst = JSON.parse(ruw); } catch { throw new Melding(502, site.site + " geeft een onleesbaar antwoord."); }
    const a = Array.isArray(lijst) ? lijst[0] : null;
    if (!a) throw new Melding(404, "Dit artikel bestaat niet (meer) op " + site.site + ".");
    titel = plat(a.title?.rendered); datum = String(a.date ?? "").slice(0, 10);
    auteur = plat(a._embedded?.author?.[0]?.name); html = String(a.content?.rendered ?? "");
  } else {
    const pagina = await haalOp(link, haal);
    titel = plat(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(pagina)?.[1]);
    datum = meta(pagina, "article:published_time").slice(0, 10);
    auteur = net(meta(pagina, "author")); html = inhoudsblok(pagina);
  }
  if (!site.namen.includes(auteur.toLowerCase())) {
    throw new Melding(422, "Dit artikel is niet van " + site.schrijver + (auteur ? " maar van " + auteur.slice(0, 80) : "; de schrijver is niet te vinden") + ". Alleen eigen reviews van " + site.schrijver + " kunnen.");
  }
  const { regels, scores } = ontleed(html);
  if (!titel || !regels.some((r) => !r.kop)) throw new Melding(422, "In dit artikel is geen leesbare tekst gevonden.");
  return { site: site.site, schrijver: site.schrijver, link, titel: titel.slice(0, 300),
    datum: /^\d{4}-\d\d-\d\d$/.test(datum) ? datum : null, regels, scores, vingerafdruk: await vingerafdruk(regels) };
}

/** Zoekterm uit de naam in Lightspeed: zonder inhoud, percentage en "Years Old". */
export function zoektermVan(titel, merk) {
  let t = " " + String(titel ?? "") + " ";
  t = t.replace(/\d+(?:[.,]\d+)?\s*(?:ltr|liter|cl|ml|%)(?![a-z])\.?/gi, " ").replace(/\b(?:years?|jaar)(?:\s+old)?\b/gi, " ")
    .replace(/\b(?:sample|giftbox|gift box|geschenkverpakking)\b/gi, " ").replace(/[()[\]"“”|&+,]/g, " ");
  t = net(t);
  const m = net(String(merk ?? ""));
  return (m && !t.toLowerCase().includes(m.toLowerCase()) ? net(m + " " + t) : t).slice(0, 200);
}
const woorden = (t) => ontcijfer(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().match(/[a-z0-9]+/g) ?? [];
const LEEG = new Set(["the", "of", "and", "de", "year", "years", "old", "single", "malt", "whisky", "whiskey", "scotch", "edition", "release"]);

/**
 * Past een gevonden artikel bij de fles? Het merk moet in de titel staan, en van de rest van de naam
 * minstens één woord. Liever niets voorstellen dan een artikel over een andere fles: Jack kan altijd
 * zelf een link plakken. Geeft het aantal overeenkomende woorden (0 = past niet).
 */
export function past(artikelTitel, zoekterm, merk) {
  const inTitel = new Set(woorden(artikelTitel));
  const merkW = woorden(merk || "").filter((w) => !LEEG.has(w));
  const eerste = merkW[0] ?? woorden(zoekterm).find((w) => !LEEG.has(w));
  if (!eerste || !inTitel.has(eerste)) return 0;
  const rest = [...new Set(woorden(zoekterm))].filter((w) => w !== eerste && !merkW.includes(w) && !LEEG.has(w));
  const raak = rest.filter((w) => inTitel.has(w)).length;
  return rest.length && !raak ? 0 : 1 + raak;
}

const RIJ_LEEG = { site: null, schrijver: null, artikel_titel: null, link: null, artikel_datum: null, botteling: null,
  andere_uitgave: false, fragment: null, score: null, beoordeeld_door: null, beoordeeld_op: null };
const uitvoer = (rij) => { if (!rij) return null; const { beoordeeld_door: _weg, ...r } = rij; return r; };

/**
 * Eén aanroep afhandelen. db = { product(fles) -> {titel, merk, ls_aangemaakt}|null, peildatum(),
 * rij(fles), zet(fles, velden, versie) -> rij|null }. zet met een versienummer schrijft alleen als dat
 * nog klopt, en geeft anders null. wie = user-id van de ingelogde beheerder of beoordelaar.
 */
export async function behandel(body, { db, haal, wie, nu = () => new Date().toISOString() }) {
  const fles = String(body?.fles ?? "");
  if (!/^[0-9]{1,12}$/.test(fles)) throw new Melding(400, "Geen geldige fles.");
  const product = await db.product(fles);
  if (!product) throw new Melding(404, "Deze fles staat niet in de winkel.");
  if (!product.ls_aangemaakt || String(product.ls_aangemaakt).slice(0, 10) < String(await db.peildatum())) {
    throw new Melding(403, "Reviews zijn er alleen voor nieuwe flessen.");
  }
  const rij = await db.rij(fles);
  const bewaar = async (velden) => {
    const r = await db.zet(fles, velden, rij ? rij.versie : null);
    if (!r) throw new Melding(409, "Deze review is intussen gewijzigd. Bekijk hem opnieuw.");
    return { rij: uitvoer(r) };
  };

  if (body.actie === "zoek") {
    // Eén keer per fles. Opnieuw alleen op verzoek, en nooit als er al iets te kiezen of besloten is.
    if (rij && (rij.status || rij.kandidaten?.length || (rij.gezocht_op && body.opnieuw !== true))) return { rij: uitvoer(rij) };
    const site = SITES["wordsofwhisky.com"], zoekterm = zoektermVan(product.titel, product.merk);
    let kandidaten = [], zoekfout = null;
    try {
      const ruw = await haalOp(site.basis + "/wp-json/wp/v2/posts?per_page=20&_fields=link,title,date&search=" + encodeURIComponent(zoekterm), haal);
      const gevonden = JSON.parse(ruw);
      if (!Array.isArray(gevonden)) throw new Error("geen lijst");
      kandidaten = gevonden.flatMap((a) => {
        const titel = plat(a?.title?.rendered).slice(0, 200), punten = past(titel, zoekterm, product.merk);
        if (!punten) return [];
        try { return [{ titel, link: leesLink(a.link).link, datum: String(a.date ?? "").slice(0, 10), punten }]; } catch { return []; }
      }).sort((a, b) => b.punten - a.punten || (a.datum < b.datum ? 1 : -1)).slice(0, MAX_KANDIDATEN)
        .map(({ titel, link, datum }) => ({ titel, link, datum }));
    } catch (e) {
      zoekfout = e instanceof Melding ? e.message : site.site + " geeft een onleesbaar antwoord.";
    }
    return await bewaar({ gezocht_op: nu(), zoekterm, kandidaten, zoekfout });
  }

  if (body.actie === "haal") return { artikel: await leesArtikel(body.link, haal) };

  if (body.actie === "bewaar") {
    const van = body.van, tot = body.tot;
    if (!Number.isInteger(van) || !Number.isInteger(tot) || van < 0 || tot < van) throw new Melding(400, "Kies eerst een of meer zinnen.");
    const botteling = net(String(body.botteling ?? "").replace(/[\u0000-\u001f<>]/g, " "));
    if (!botteling || botteling.length > 160) throw new Melding(400, "Vul in welke fles is besproken (hooguit 160 tekens).");
    const a = await leesArtikel(body.link, haal);
    if (a.vingerafdruk !== body.vingerafdruk) throw new Melding(409, "Het artikel is intussen gewijzigd. Kies de zinnen opnieuw.");
    const keuze = a.regels.slice(van, tot + 1);
    if (tot >= a.regels.length || keuze.some((r) => r.kop || r.deel !== keuze[0].deel)) {
      throw new Melding(400, "Kies zinnen die achter elkaar staan, binnen één deel van het artikel.");
    }
    const fragment = keuze.map((r) => r.t).join(" ");
    if (fragment.length > MAX_FRAGMENT) throw new Melding(400, "Het fragment is te lang (" + fragment.length + " tekens, hooguit " + MAX_FRAGMENT + ").");
    const score = body.score ? String(body.score) : null;
    if (score && !(a.scores[keuze[0].deel] ?? []).includes(score)) throw new Melding(400, "Deze score staat niet bij dit deel van het artikel.");
    return await bewaar({ ...RIJ_LEEG, site: a.site, schrijver: a.schrijver, artikel_titel: a.titel, link: a.link,
      artikel_datum: a.datum, botteling, andere_uitgave: body.andere_uitgave === true, fragment, score, status: "voorstel" });
  }

  if (body.actie === "besluit") {
    if (!["geplaatst", "niet", "voorstel"].includes(body.status)) throw new Melding(400, "Onbekend besluit.");
    if (rij && body.versie !== rij.versie) throw new Melding(409, "Deze review is intussen gewijzigd. Bekijk hem opnieuw.");
    if (body.status === "geplaatst" && rij?.status !== "voorstel") throw new Melding(400, "Er is geen voorstel om te plaatsen.");
    // Terug naar voorstel: zonder fragment betekent dat weer kiezen uit de kandidaten.
    if (body.status === "voorstel") return await bewaar({ status: rij?.fragment ? "voorstel" : null, beoordeeld_door: null, beoordeeld_op: null });
    return await bewaar({ status: body.status, beoordeeld_door: wie, beoordeeld_op: nu() });
  }
  throw new Melding(400, "Onbekende actie.");
}
