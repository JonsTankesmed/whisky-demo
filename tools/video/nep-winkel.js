/* Nagebootste winkeltabellen voor video G en H. Namen, prijzen en foto's komen uit catalogus-lokaal.js (openbaar
   op de site). Voorraadaantallen, omzet en orders zijn verzonnen; er gaat niets naar Supabase of Lightspeed. */
const fs = require("fs"), path = require("path");
const CAT = new Function(fs.readFileSync(path.resolve(__dirname, "../../catalogus-lokaal.js"), "utf8") + ";return CATALOGUS_LOKAAL")();
const isSample = t => /sample/i.test(t), schud = n => (Number(n) * 2654435761 % 4294967296) / 4294967296;

const producten = CAT.map(p => ({ ls_id: Number(p.id), titel: p.name.replace(/\s+/g, " ").trim(), merk: p.dist === "Onbekend" ? "" : p.dist, zichtbaar: true, url: p.url, afbeelding_url: p.img || "",
  controle: null, ws_ls_varianten: [{ prijs_incl: p.price, voorraad: p._voorraad === false ? 0 : 1 + Math.floor(schud(p.id) * 23), voorraad_bijgehouden: true }] }))
  .sort((a, b) => a.titel.localeCompare(b.titel, "en"));

/* Antwoordt zoals PostgREST: filters op titel en ls_id, offset, limit en het totaal in Content-Range. */
function blad(route, rijen) {
  const u = new URL(route.request().url()).searchParams, van = +(u.get("offset") || 0), n = +(u.get("limit") || 1000), deel = rijen.slice(van, van + n);
  return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(deel),
    headers: { "Content-Range": (deel.length ? van + "-" + (van + deel.length - 1) : "*") + "/" + rijen.length, "Access-Control-Expose-Headers": "Content-Range" } });
}
function productenRoute(route) {
  const u = new URL(route.request().url()).searchParams; let r = producten;
  for (const f of u.getAll("titel")) { const niet = f.startsWith("not."), z = f.replace(/^(not\.)?ilike\./, "").replace(/%/g, "").toLowerCase(); r = r.filter(p => p.titel.toLowerCase().includes(z) !== niet); }
  const ids = u.get("ls_id"); if (ids && ids.startsWith("in.")) { const s = new Set(ids.slice(4, -1).split(",").map(Number)); r = r.filter(p => s.has(p.ls_id)); }
  return blad(route, r);
}
module.exports = { producten, blad, productenRoute, isSample, schud };
