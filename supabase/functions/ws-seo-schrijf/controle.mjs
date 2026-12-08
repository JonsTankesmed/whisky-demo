// Harde controles op een automatisch geschreven SEO-titel en meta-omschrijving.
// Eén bron voor de edge function (Deno) en voor tools/seotoets.js (Node). Geen taalmodel:
// alles hier is een vaste vergelijking met de gegevens van de fles.
//
// fles  = { titel, merk, streek?, land?, assen? }   assen = [rook, zoet, fruit, kruidig], 0-5 of null
// tekst = { titel, omschrijving }
// Uit: lijst van overtreden regels ({regel, detail}); leeg = goedgekeurd door de controles.

export const MAX_TITEL = 60, MIN_TITEL = 15, MAX_OMS = 155, MIN_OMS = 70;

export function plat(s) {
  return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/['’`´]/g, "").replace(/[^a-z0-9%.,€]+/g, " ").replace(/\s+/g, " ").trim();
}
function getallen(s) {
  const uit = [];
  String(s || "").replace(/\d+(?:[.,]\d+)?/g, (m) => { uit.push(String(parseFloat(m.replace(",", ".")))); return m; });
  return uit;
}
function heeft(tekst, woord) { return (" " + tekst + " ").indexOf(" " + woord + " ") >= 0; }
function heeftStam(tekst, stam) { return new RegExp("(^| )" + stam).test(tekst); }

// Herkomst, vat en soort: mag alleen in de tekst staan als het ook in de titel of de
// aangeleverde streek/land staat. Stammen, zodat verbuigingen meetellen.
// Elke groep is één herkomst in meerdere schrijfwijzen (Schotland / Scotland / Schotse).
const HERKOMST = [["islay"], ["speyside"], ["highland"], ["lowland"], ["campbeltown"], ["orkney"], ["skye"], ["jura"],
  ["arran"], ["mull"], ["schot", "scot"], ["ierland", "ierse", "iers", "irish", "ireland"], ["japan"],
  ["amerika", "usa", "america"], ["kentucky"], ["tennessee"], ["canad"], ["india"], ["taiwan"],
  ["nederland", "dutch", "holland"], ["engels", "engeland", "england", "english"], ["wales", "welsh"],
  ["frans", "frankrijk", "france", "french"], ["duits", "german"], ["zweed", "zweden", "swed"], ["austral"], ["israel"],
  ["belg"], ["itali"], ["deens", "denemarken", "danish"], ["zwits", "swiss"], ["spanj", "spaans"], ["mexic"],
  ["china", "chine"], ["zeeland"], ["afrika"], ["ijsland"], ["caribi", "jamaica", "barbados"]];
const VAT = ["bourbon", "sherry", "oloroso", "px", "pedro", "ximenez", "port", "madeira", "sauternes", "rum", "wijn",
  "wine", "cognac", "mizunara", "virgin", "first", "refill", "amarone", "marsala", "tokaji", "calvados", "bier", "ipa", "stout"];
const SOORT = ["single", "blended", "blend", "rye", "grain", "cask", "vatsterkte", "strength", "peated", "unpeated",
  "limited", "gelimiteerd", "edition", "editie", "vintage", "organic", "biologisch"];

// Smaakwoorden die alleen mogen als de bijbehorende as minstens 3 is (of het woord in de titel staat).
const SMAAK = [
  [0, ["roker", "rook", "gerook", "turf", "geturf", "peat", "smok"]],
  [1, ["zoet", "honing", "karamel", "caramel", "vanille", "toffee"]],
  [2, ["fruit"]],
  [3, ["kruid", "peper", "spicy"]],
];

// Reclamecode voor Alcoholhoudende dranken en het verbod op gezondheidsclaims boven 1,2%:
// geen gezondheid, prestatie, ontspanning of sociaal succes; geen aansporing tot (veel) drinken;
// geen jongeren. Daarnaast geen superlatieven en geen prijs- of actietaal.
const VERBODEN = [
  ["gezondheid", /gezond|gezondheid|genees|medicin|medisch|helend|heilzaam|vitamine|goed voor (je|u|het)|weerstand|immuun/],
  ["prestatie", /energie|presteer|prestatie|fitter|sterker|concentratie|focus|slimmer/],
  ["ontspanning", /ontspan|stress|zorgen vergeten|tot rust|kalmeer|slaap|opkikker|troost/],
  ["succes", /succes|aantrekkelijk|verleid|populair bij|indruk maken|status/],
  ["aansporing", /drink (meer|veel|door)|onbeperkt|sla (flink )?in|voorraad aanleggen|niet te stoppen|nooit genoeg|dorstlesser|dronken|beneveld|roes/],
  ["jongeren", /jongeren|tiener|student|scholier|kinder|18 min|feestbeest/],
  ["superlatief", /\bbeste\b|lekkerste|mooiste|nummer 1|nummer een|no\.? ?1|ultieme|perfecte?\b|ongeevenaard|onovertroffen|s werelds|wereldberoemd|legendarisch|onmisbaar|must have|uniek/],
  ["prijs", /€|\beuro\b|korting|aanbieding|goedkoop|voordelig|gratis|\bactie\b|laagste prijs|scherp geprijsd|sale\b|bespaar/],
  ["bekroning", /bekroond|award|medaille|goud(en)? medal|prijswinn|winnaar/],
  ["levering", /morgen in huis|gratis verzend|op voorraad|direct leverbaar|bestel nu|koop nu/],
];

export function controleer(fles, tekst) {
  const fout = [], zeg = (regel, detail) => fout.push({ regel, detail: String(detail || "") });
  const t = String(tekst && tekst.titel || ""), o = String(tekst && tekst.omschrijving || "");
  const bronTitel = plat(fles.titel), bronMerk = plat(fles.merk);
  const bronAlles = plat([fles.titel, fles.merk, fles.streek, fles.land].join(" "));
  const beide = plat(t + " " + o), pt = plat(t);

  // 1. Lengte en vorm
  if (t.length < MIN_TITEL || t.length > MAX_TITEL) zeg("lengte-titel", t.length + " tekens");
  if (o.length < MIN_OMS || o.length > MAX_OMS) zeg("lengte-omschrijving", o.length + " tekens");
  if (/[<>{}\[\]\\_*#]|\n|\r|\t|\s{2,}/.test(t + o)) zeg("vorm", "opmaak of vreemde tekens");
  if (/!/.test(t + o)) zeg("vorm", "uitroepteken");
  ((t + " " + o).match(/\b[A-Z]{5,}\b/g) || []).forEach((w) => { if (String(fles.titel).indexOf(w) < 0) zeg("vorm", "woord in hoofdletters: " + w); });

  // 2. Elk getal in de tekst staat in de titel van de fles
  const bronGetallen = getallen(fles.titel);
  getallen(t + " " + o).forEach((g) => { if (bronGetallen.indexOf(g) < 0) zeg("getal", g + " staat niet in de titel van de fles"); });

  // 3. Naam: het merk (of anders de eerste twee woorden van de titel) staat in de SEO-titel
  // (een merkveld kan afwijken van de titel, zoals "Singleton Of Dufftown"; dan telt de titel).
  const merkWoorden = bronMerk.split(" ").filter((w) => w.length > 2 && ["the", "distillery", "and", "van", "of"].indexOf(w) < 0 && heeft(bronTitel, w));
  const naamWoorden = (merkWoorden.length ? merkWoorden : bronTitel.split(" ").filter((w) => /^[a-z]{3,}$/.test(w) && w !== "the")).slice(0, 2);
  if (!naamWoorden.length || !naamWoorden.every((w) => heeft(pt, w))) zeg("naam", "merk of naam ontbreekt in de SEO-titel");

  // 4. Herkomst, vat en soort alleen uit de bron
  HERKOMST.concat(VAT.concat(SOORT).map((x) => [x])).forEach((groep) => {
    const inTekst = groep.filter((stam) => heeftStam(beide, stam));
    if (inTekst.length && !groep.some((stam) => heeftStam(bronAlles, stam)))
      zeg("herkomst-vat", "'" + inTekst[0] + "' staat niet in de gegevens van de fles");
  });

  // 5. Smaakwoorden kloppen met het profiel
  const assen = Array.isArray(fles.assen) ? fles.assen : [];
  SMAAK.forEach(([as, woorden]) => {
    woorden.forEach((w) => {
      if (heeftStam(beide, w) && !heeftStam(bronTitel, w) && !(Number(assen[as]) >= 3))
        zeg("smaak", "'" + w + "' past niet bij het smaakprofiel");
    });
  });

  // 6. Verboden bewoordingen
  VERBODEN.forEach(([naam, re]) => { const m = re.exec(beide); if (m && !re.test(bronTitel)) zeg("verboden-" + naam, m[0]); });

  return fout;
}
