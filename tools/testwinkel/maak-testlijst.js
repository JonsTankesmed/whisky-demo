// Maakt testflessen.js: de nummers van de flessen die in de testwinkel staan, voor de pagina
// "Te bestellen in de test". Leest de import-CSV (staat niet in de repo) en neemt alleen het openbare
// productnummer uit Data_03 over: geen prijs, voorraad of andere gegevens.
//   node tools/testwinkel/maak-testlijst.js [csv] [aantal]
// Aantal is standaard 250: meer producten neemt de testwinkel niet aan, dus de rest is niet geïmporteerd.
const fs = require("fs"), path = require("path");
const csv = process.argv[2] || path.join(__dirname, "uit", "import-proef-300.csv"), max = Number(process.argv[3]) || 250;
const rijen = fs.readFileSync(csv, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean)
  .map((r) => [...r.matchAll(/"((?:[^"]|"")*)"(?:;|$)/g)].map((m) => m[1].replace(/""/g, '"')));
const k = rijen[0].indexOf("Data_03"), z = rijen[0].indexOf("Visible");
if (k < 0) throw new Error("kolom Data_03 ontbreekt");
const ids = rijen.slice(1, max + 1).filter((r) => z < 0 || r[z] === "Y").map((r) => r[k]);
if (ids.some((i) => !/^\d+$/.test(i)) || new Set(ids).size !== ids.length) throw new Error("nummer ontbreekt of is dubbel");
fs.writeFileSync(path.join(__dirname, "..", "..", "testflessen.js"),
  "/* Gegenereerd door tools/testwinkel/maak-testlijst.js; niet met de hand bewerken.\n   Openbare productnummers van de flessen die in de Lightspeed-testwinkel staan. */\n" +
  'var TESTFLESSEN="' + ids.join(" ") + '".split(" ");\n');
console.log(ids.length + " flessen in testflessen.js");
