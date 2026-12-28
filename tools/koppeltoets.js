// Toets van koppeling.js (winkel ↔ kennisbank op titel en merk). Leest alleen lokale bestanden.
//   node tools/koppeltoets.js
// 1. De 20 testflessen: vindt de koppeling het nummer dat in Data_03 staat?
// 2. De hele kennisbank: vindt elke fles zichzelf terug als het nummer wegvalt?
// 3. Dezelfde fles anders geschreven (hoofdletters, "YO", "70cl", punt in plaats van komma).
// 4. Onbekende fles: krijgt een fles die NIET in de kennisbank staat stilzwijgend een andere?
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
const WK = require(path.join(ROOT, "koppeling.js"));
const KENNIS = new Function(fs.readFileSync(path.join(ROOT, "catalogus-lokaal.js"), "utf8") + ";return CATALOGUS_LOKAAL;")();
const ix = WK.index(KENNIS);
let fout = 0;
const kop = (t) => console.log("\n" + t);

function csv(tekst) {
  const rijen = []; let rij = [], veld = "", q = false;
  for (let i = 0; i < tekst.length; i++) {
    const c = tekst[i];
    if (q) { if (c === '"') { if (tekst[i + 1] === '"') { veld += '"'; i++; } else q = false; } else veld += c; }
    else if (c === '"') q = true;
    else if (c === ",") { rij.push(veld); veld = ""; }
    else if (c === "\n") { rij.push(veld); rijen.push(rij); rij = []; veld = ""; }
    else if (c !== "\r") veld += c;
  }
  if (veld || rij.length) { rij.push(veld); rijen.push(rij); }
  const k = rijen.shift();
  return rijen.map((r) => Object.fromEntries(k.map((n, i) => [n, r[i]])));
}

// 1. Testflessen: winkelnummer is nieuw (hier 900000+n), Data_03 is alleen de controle.
kop("1. De 20 testflessen (controle: Data_03)");
const fles = csv(fs.readFileSync(path.join(ROOT, "tools/testwinkel/testflessen.csv"), "utf8"))
  .map((r, i) => ({ ls_id: 900000 + i, titel: r.NL_Title_Short, merk: r.Brand, controle: r.Data_03 }));
const r1 = WK.koppel(ix, fles, { zonderControle: true });
r1.forEach((r) => {
  const goed = r.zekerheid === "zeker" && r.kennis_id === r.controle;
  if (!goed) { fout++; console.log("  FOUT", r.titel, "->", r.zekerheid, r.kennis_id, "verwacht", r.controle, "·", r.reden); }
});
console.log("  goed gekoppeld:", r1.filter((r) => r.zekerheid === "zeker" && r.kennis_id === r.controle).length, "van", r1.length);

// 2. Hele kennisbank zonder nummer.
kop("2. Hele kennisbank: elke fles zoekt zichzelf terug op titel en merk");
const dubbel = {}; KENNIS.forEach((k) => { const s = WK.lees(k.name); const key = s.sleutel + "|" + s.abv + "|" + s.vol; (dubbel[key] = dubbel[key] || []).push(String(k.id)); });
const tel = { zeker_goed: 0, zeker_tweeling: 0, zeker_fout: 0, twijfel: 0, geen: 0 }, vb = { zeker_fout: [], twijfel: [], geen: [] };
KENNIS.forEach((k) => {
  const r = WK.zoek(ix, { ls_id: null, titel: k.name, merk: k.dist });
  const s = WK.lees(k.name), tweeling = dubbel[s.sleutel + "|" + s.abv + "|" + s.vol];
  let uit = r.zekerheid === "zeker" ? (r.kennis_id === String(k.id) ? "zeker_goed" : tweeling.includes(r.kennis_id) ? "zeker_tweeling" : "zeker_fout") : r.zekerheid;
  tel[uit]++; if (vb[uit] && vb[uit].length < 6) vb[uit].push(k.name + "  [" + r.reden + "]");
});
console.log(" ", tel);
console.log("  (tweeling = dezelfde titel, inhoud en alcohol staat twee keer in de kennisbank)");
["zeker_fout", "twijfel", "geen"].forEach((s) => vb[s].forEach((v) => console.log("   ", s + ":", v)));
if (tel.zeker_fout) fout += tel.zeker_fout;

// 3. Anders geschreven.
kop("3. Dezelfde fles anders geschreven");
const anders = [
  ["hoofdletters", (t) => t.toUpperCase()],
  ["Years Old -> YO", (t) => t.replace(/Years Old/g, "YO")],
  ["komma -> punt", (t) => t.replace(/(\d),(\d)/g, "$1.$2")],
  ["0,70 ltr -> 70cl", (t) => t.replace(/0,70 ltr/, "70cl").replace(/6 CL/, "6cl")],
  ["alcohol voor inhoud", (t) => t.replace(/(\d,\d\d ltr) (\d+(?:,\d+)?%)/, "$2 $1")],
];
anders.forEach(([naam, f]) => {
  let goed = 0, mis = 0, n = 0;
  KENNIS.forEach((k, i) => {
    if (i % 7) return; n++;
    const r = WK.zoek(ix, { titel: f(k.name), merk: k.dist });
    const s = WK.lees(k.name), tw = dubbel[s.sleutel + "|" + s.abv + "|" + s.vol];
    if (r.zekerheid === "zeker" && tw.includes(r.kennis_id)) goed++;
    else if (r.zekerheid === "zeker") mis++;
  });
  if (mis) fout += mis;
  console.log("  " + naam.padEnd(20), "zeker en goed:", goed, "van", n, "· zeker maar fout:", mis);
});

// 4. Onbekende fles: de fles zelf uit de kennisbank halen en dan zoeken.
kop("4. Fles die niet in de kennisbank staat (mag nooit 'zeker' een andere fles krijgen)");
const t4 = { zeker: 0, zeker_tweeling: 0, twijfel: 0, geen: 0 }, vb4 = [];
KENNIS.forEach((k) => {
  const r = WK.zoek(ix, { titel: k.name, merk: k.dist }, { zonder: String(k.id) });
  const s = WK.lees(k.name), tw = dubbel[s.sleutel + "|" + s.abv + "|" + s.vol];
  if (r.zekerheid === "zeker") { if (tw.includes(r.kennis_id)) t4.zeker_tweeling++; else { t4.zeker++; if (vb4.length < 8) vb4.push(k.name + "  ->  " + ix.opId[r.kennis_id].naam); } }
  else t4[r.zekerheid]++;
});
console.log(" ", t4);
vb4.forEach((v) => console.log("    zeker maar andere fles:", v));
if (t4.zeker) fout += t4.zeker;

// 5. Ander merk: zelfde bottelaar en reeks, andere distilleerderij. Mag geen voorstel opleveren.
kop("5. Ander merk met andere titel moet 'geen' zijn; gelijke titel met ander merk blijft 'twijfel'");
const bow = KENNIS.find((k) => /^Bowmore 10 Years Old 2015 Cadenhead Original Collection .*Sample/.test(k.name));
const sing = KENNIS.find((k) => /^Singleton Radiant Spring Garden/.test(k.name));
[
  [bow && { titel: bow.name.replace(/^Bowmore/, "Laphroaig"), merk: "Laphroaig" }, "geen"],
  [sing && { titel: sing.name, merk: "Singleton Of Dufftown" }, "twijfel"],
].forEach(([p, verwacht]) => {
  if (!p) { fout++; console.log("  FOUT: voorbeeldfles staat niet meer in de kennisbank"); return; }
  const r = WK.zoek(ix, p);
  if (r.zekerheid !== verwacht) fout++;
  console.log("  " + (r.zekerheid === verwacht ? "goed" : "FOUT"), "·", p.titel, "->", r.zekerheid, "·", r.reden);
});

// 6. Eigen import in de testwinkel: nieuw winkelnummer, het echte nummer staat in Data_03.
kop("6. Koppelen op Data_03 (eigen import): hele kennisbank met een nieuw winkelnummer");
const import6 = KENNIS.filter((k) => !k._uitLS).map((k, i) => ({ ls_id: 800000000 + i, titel: k.name, merk: "", controle: String(k.id) }));
const r6 = WK.koppel(ix, import6), goed6 = r6.filter((r) => r.zekerheid === "zeker" && r.kennis_id === r.controle).length;
const r6t = WK.koppel(ix, import6, { zonderControle: true }), goed6t = r6t.filter((r) => r.zekerheid === "zeker" && r.kennis_id === r.controle).length;
console.log("  op Data_03 zeker en goed:", goed6, "van", r6.length, "· alleen op titel (ter vergelijking):", goed6t);
if (goed6 !== r6.length) { fout += r6.length - goed6; r6.filter((r) => !(r.zekerheid === "zeker" && r.kennis_id === r.controle)).slice(0, 6).forEach((r) => console.log("    FOUT", r.titel, "->", r.zekerheid, "·", r.reden)); }
// Verkeerd nummer in Data_03 (andere titel) mag nooit zeker worden; dubbele import evenmin.
const a6 = KENNIS[0], b6 = KENNIS.find((k) => WK.lees(k.name).sleutel !== WK.lees(a6.name).sleutel);
const fout6 = WK.zoek(ix, { ls_id: 1, titel: a6.name, merk: "", controle: String(b6.id) });
const dub6 = WK.koppel(ix, [{ ls_id: 1, titel: a6.name, controle: String(a6.id) }, { ls_id: 2, titel: a6.name, controle: String(a6.id) }]);
const ok6a = fout6.zekerheid === "twijfel", ok6b = dub6.every((r) => r.zekerheid === "twijfel");
if (!ok6a) fout++; if (!ok6b) fout++;
console.log("  " + (ok6a ? "goed" : "FOUT"), "· verkeerd nummer in Data_03 ->", fout6.zekerheid, "·", fout6.reden);
console.log("  " + (ok6b ? "goed" : "FOUT"), "· twee keer dezelfde fles geïmporteerd ->", dub6.map((r) => r.zekerheid).join(", "), "·", dub6[0].reden);

console.log("\n" + (fout ? "NIET GOED: " + fout + " fout(en)" : "Alles goed."));
process.exit(fout ? 1 : 0);
