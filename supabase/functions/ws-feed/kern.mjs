// Whiskysite proeffeed: van databaseregels naar TSV. Zonder netwerk, zodat het los te testen is.
export const KOPPEN = ["id", "item_group_id", "title", "description", "link", "image_link", "availability", "price",
  "brand", "condition", "google_product_category", "unit_pricing_measure", "unit_pricing_base_measure"];

const TEKENS = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
export const platteTekst = (html) => String(html ?? "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (heel, hex, dec, naam) => {
    if (naam) return TEKENS[naam.toLowerCase()] ?? heel;
    const n = hex ? parseInt(hex, 16) : Number(dec);
    return n > 31 && n <= 0x10ffff ? String.fromCodePoint(n) : " ";
  })
  .replace(/[\s\u0000-\u001f]+/g, " ").trim();

// Inhoud uit de titel, in ml. Geen of meer dan één maat in de titel: niet raden, leeg laten.
export function inhoudMl(titel) {
  const maten = [...String(titel ?? "").matchAll(/(?:(\d{1,3})\s?[x×]\s?)?(\d+(?:[.,]\d+)?)\s*(ltr|liter|ml|cl|l)\b/gi)];
  if (maten.length !== 1) return null;
  const [, aantal, getal, eenheid] = maten[0], e = eenheid.toLowerCase();
  const ml = Math.round(Number(aantal ?? 1) * Number(getal.replace(",", ".")) * (e === "ml" ? 1 : e === "cl" ? 10 : 1000));
  return ml >= 10 && ml <= 30000 ? ml : null;
}

const leverbaar = (r) => !(r.voorraad_bijgehouden && (r.voorraad ?? 0) <= 0);

// r: variant met product p. whisky: verzameling product-id's in de whiskycategorieën.
// Geeft null als het product niet in de feed hoort.
export function feedRegel(r, whisky) {
  const p = r.p;
  if (!p?.zichtbaar || !p.url || !(Number(r.prijs_incl) > 0)) return null;
  // De winkel verbergt uitverkochte producten met zichtbaarheid "auto"; hun pagina geeft dan een 404.
  if (p.zichtbaarheid === "auto" && !leverbaar(r)) return null;
  const variant = platteTekst(r.titel);
  const titel = platteTekst(p.titel) + (variant && variant.toLowerCase() !== "default" ? " – " + variant : "");
  const ml = inhoudMl(titel);
  return [r.ls_id, p.ls_id, titel.slice(0, 150), (platteTekst(p.inhoud) || titel).slice(0, 5000),
    "https://www.whiskysite.nl/nl/" + p.url + ".html", p.afbeelding_url ?? "",
    leverbaar(r) ? "in_stock" : "out_of_stock", Number(r.prijs_incl).toFixed(2) + " EUR",
    platteTekst(p.merk).slice(0, 70), "new", whisky.has(p.ls_id) ? "1926" : "",
    ml ? ml + "ml" : "", ml ? "1l" : ""].map((x) => String(x).replace(/[\t\r\n]+/g, " "));
}

export const naarTsv = (regels) => [KOPPEN, ...regels].map((r) => r.join("\t")).join("\n") + "\n";
