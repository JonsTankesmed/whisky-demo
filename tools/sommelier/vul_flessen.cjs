#!/usr/bin/env node
/* Vult ws_fles_profiel en ws_alias voor de sommelier.
   Bron: catalogus-lokaal.js (catalogus + profielen), winkelteksten.js (proefnotities),
   oordelen-jack.js (Jacks correcties gaan vóór de berekende waarden) en tools/sommelier/aliassen.json.
   Uitvoer: SQL-bestanden (upsert in porties) in de opgegeven map, standaard tools/sommelier/uit/.
   Er gaan geen handelscijfers mee: alleen de publieke verkoopprijs als terugval.

   Gebruik:  node tools/sommelier/vul_flessen.cjs [uitmap]
   Daarna de bestanden in volgorde uitvoeren op de database (na akkoord van John). */
"use strict";
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..", "..");
const UIT = path.resolve(process.argv[2] || path.join(__dirname, "uit"));
const PORTIE = 700;

function laad(bestand) {
  const ctx = {};
  new Function("ctx", fs.readFileSync(path.join(ROOT, bestand), "utf8").replace(/^var (\w+)\s*=/mg, "ctx.$1=") )(ctx);
  return ctx;
}
const { CATALOGUS_LOKAAL: CAT } = laad("catalogus-lokaal.js");
const { WINKELTEKST } = laad("winkelteksten.js");
const { OORDELEN } = laad("oordelen-jack.js");
const { BEOORDELING } = laad("beoordeling.js");
// Flessen waarvan de rookscore niet uit eigen tekst komt maar van zusterflessen. Jack zette die bijna altijd op 0.
const ROOK_GEERFD = new Set(BEOORDELING.items.filter((i) => i.k === "product" && (i.herk || [])[0] === "zuster").map((i) => String(i.pid)));

const turfVan = (r) => (r == null ? null : r >= 4 ? 3 : r >= 3 ? 2 : r >= 2 ? 1 : 0);
const TG = { "Licht turfig": [1, 2], "Licht": [1, 2], "Middel": [2, 3], "Zwaar": [3, 4], "Toch uitgesproken": [3, 4], "Ongeturfd": [0, 0] };

function soortVan(p) {
  const j = (OORDELEN.soort || {})[p.id];
  return j ? j.toLowerCase() : soortUitNaam(p);
}
function soortUitNaam(p) {
  const n = (p.name || "").toLowerCase();
  if (/single malt/.test(n)) return "single malt";
  if (/blended malt|vatted/.test(n)) return "blended malt";
  if (/single grain|grain whisk/.test(n)) return "grain";
  if (/bourbon/.test(n)) return "bourbon";
  if (/\brye\b/.test(n)) return "rye";
  if (/blend/.test(n)) return "blend";
  if (/pot still/.test(n)) return "single pot still";
  return null;
}
function notitieVan(id) {
  const w = WINKELTEKST[id];
  if (!Array.isArray(w)) return null;
  const s = w.filter((b) => b.t).map((b) => (b.k ? b.k + ": " : "") + b.t).join(" ").replace(/\s+/g, " ").trim();
  return s ? s.slice(0, 3000) : null;
}
const getal = (s) => { const m = /([\d.,]+)/.exec(s || ""); return m ? parseFloat(m[1].replace(",", ".")) : null; };

const rijen = [];
for (const p of CAT) {
  if (!/^\d+$/.test(String(p.id))) continue;
  let assen = Array.isArray(p.t) ? p.t.slice(0, 4) : null;
  const basisAssen = assen && assen.some((v) => v != null) ? assen.slice() : null;
  let bron = assen ? "gelezen" : null;
  let turf = null, turfgraad = assen ? turfVan(assen[0]) : null;
  const id = String(p.id);
  if ((OORDELEN.turfNee || []).includes(id)) { if (assen) assen[0] = null; turf = false; turfgraad = null; }
  if ((OORDELEN.turfJa || []).includes(id)) turf = true;
  if ((OORDELEN.profiel || {})[id]) { assen = OORDELEN.profiel[id].slice(0, 4); bron = "jack"; turfgraad = turfVan(assen[0]); }
  const g = TG[(OORDELEN.turfGraad || {})[id]];
  if (g) { turfgraad = g[0]; turf = g[0] > 0; if (assen) assen[0] = g[1]; }
  if (assen && assen.every((v) => v == null)) { assen = null; bron = null; }
  let sum = p.sum || null;
  if ((OORDELEN.omsNee || []).includes(id)) sum = null;
  if ((OORDELEN.omsTekst || {})[id]) sum = OORDELEN.omsTekst[id];
  const onbekend = (s) => (!s || s === "Onbekend" ? null : s);
  rijen.push({
    id: +id,
    naam: p.name,
    stokerij: onbekend(p.dist),
    streek: onbekend(p.region),
    land: onbekend(p.country),
    leeftijd: p.age || null,
    abv: getal(p.abv),
    vat: p.cask || null,
    soort: soortVan(p),
    tags: (p.tags || []).filter((t) => t !== "sample"),
    sherry: !!p.sherry, /* zelfde vlag als de site, anders lopen 'lijkt op' van site en sommelier uiteen */
    turf,
    assen,
    profielbron: bron,
    zilt: p._z == null ? null : p._z,
    turfgraad,
    notitie: notitieVan(id),
    samenvatting: sum,
    is_sample: !!p._sample,
    ouder_id: p._ouder ? +p._ouder : null,
    url: p.url || null,
    img: p.img || null,
    zeldzaam: !!p.rare,
    uit_ls: !!p._uitLS,
    catalogusprijs: typeof p.price === "number" ? p.price : null,
    bron: "catalogus",
    /* Waarden vóór Jacks oordelen. De database legt zijn oordelen er opnieuw overheen (ws_sommelier_oordelen),
       ook meteen bij elk nieuw oordeel in het beheer; daarom hoeft dit bestand daar niet op te wachten. */
    basis: { assen: basisAssen, bron: basisAssen ? "gelezen" : null, sum: p.sum || null, soort: soortUitNaam(p), ...(ROOK_GEERFD.has(id) ? { rook_geerfd: true } : {}) },
  });
}
// Sample koppelen aan de hoofdfles.
const perId = new Map(rijen.map((r) => [r.id, r]));
for (const r of rijen) if (r.is_sample && r.ouder_id && perId.has(r.ouder_id) && !perId.get(r.ouder_id).sample_id) perId.get(r.ouder_id).sample_id = r.id;

// ---------- SQL
const q = (v) => {
  if (v === null || v === undefined) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return isFinite(v) ? String(v) : "null";
  if (typeof v === "object" && !Array.isArray(v)) return q(JSON.stringify(v)) + "::jsonb";
  if (Array.isArray(v)) return v.every((x) => x === null || typeof x === "number")
    ? "array[" + v.map((x) => (x === null ? "null" : x)).join(",") + "]::smallint[]"
    : "array[" + v.map(q).join(",") + "]::text[]";
  return "'" + String(v).replace(/'/g, "''") + "'";
};
const KOL = ["id", "naam", "stokerij", "streek", "land", "leeftijd", "abv", "vat", "soort", "tags", "sherry", "turf", "assen",
  "profielbron", "zilt", "turfgraad", "notitie", "samenvatting", "is_sample", "sample_id", "ouder_id", "url", "img", "zeldzaam",
  "uit_ls", "catalogusprijs", "bron", "basis"];
fs.mkdirSync(UIT, { recursive: true });
for (const f of fs.readdirSync(UIT)) if (/^flessen-\d+\.sql$|^alias\.sql$/.test(f)) fs.unlinkSync(path.join(UIT, f));
let n = 0;
for (let i = 0; i < rijen.length; i += PORTIE) {
  const deel = rijen.slice(i, i + PORTIE);
  const sql = "insert into public.ws_fles_profiel (" + KOL.join(",") + ") values\n" +
    deel.map((r) => "(" + KOL.map((k) => (k === "tags" ? (r.tags.length ? q(r.tags) : "'{}'::text[]") : q(r[k]))).join(",") + ")").join(",\n") +
    "\non conflict (id) do update set " + KOL.filter((k) => k !== "id").map((k) => k + "=excluded." + k).join(",") + ", geladen_op=now();\n";
  fs.writeFileSync(path.join(UIT, "flessen-" + String(++n).padStart(2, "0") + ".sql"), sql);
}
// Afsluiting: Jacks oordelen uit het beheer erover, Lightspeed-aanvulling, en de stand vastleggen.
const catDatum = fs.statSync(path.join(ROOT, "catalogus-lokaal.js")).mtime.toISOString().slice(0, 10);
fs.writeFileSync(path.join(UIT, "flessen-99.sql"),
  "select public.ws_sommelier_oordelen();\nselect public.ws_sommelier_bij();\n" +
  "select public.ws_sommelier_bron_zet('catalogus', " + rijen.length + ", " + q("catalogus-lokaal.js van " + catDatum) + ");\n");

// ---------- aliassen: handmatige lijst + spelvarianten van stokerij-, streek- en landnamen
const alias = new Map();
const zet = (term, doel) => { term = term.toLowerCase().trim(); doel = doel.toLowerCase().trim(); if (term && doel && term !== doel && !alias.has(term)) alias.set(term, doel); };
const hand = JSON.parse(fs.readFileSync(path.join(__dirname, "aliassen.json"), "utf8"));
for (const [doel, termen] of Object.entries(hand)) for (const t of termen) zet(t, doel);
const namen = new Set();
for (const r of rijen) for (const k of ["stokerij", "streek", "land"]) if (r[k]) namen.add(r[k]);
for (const nm of namen) {
  const l = nm.toLowerCase();
  zet(l.replace(/['’`\s-]/g, ""), l);          // "allt a bhainne" / "alltabhainne"
  zet(l.replace(/['’`]/g, ""), l);
  zet(l.normalize("NFD").replace(/[̀-ͯ]/g, ""), l);
}
// Een alias moet één zoekwoord zijn (ws_alias_uitbreid splitst op niet-alfanumerieke tekens).
const aliasRijen = [...alias].filter(([t]) => /^[\p{L}\p{N}']+$/u.test(t));
fs.writeFileSync(path.join(UIT, "alias.sql"),
  "insert into public.ws_alias (term, doel) values\n" + aliasRijen.map(([t, d]) => "(" + q(t) + "," + q(d) + ")").join(",\n") +
  "\non conflict (term) do update set doel=excluded.doel;\n");

const metProfiel = rijen.filter((r) => r.assen).length, metNotitie = rijen.filter((r) => r.notitie).length;
// Alleen de markering bijwerken, zonder de hele catalogus opnieuw te laden.
fs.writeFileSync(path.join(UIT, "rook-geerfd.sql"), "update public.ws_fles_profiel set basis = basis - 'rook_geerfd' || case when id in (" + [...ROOK_GEERFD].filter((i) => /^\d+$/.test(i)).join(",") + ") then '{\"rook_geerfd\":true}'::jsonb else '{}'::jsonb end where basis is not null;\nselect public.ws_sommelier_oordelen();\nselect public.ws_sommelier_afleiden();\n");
console.log(JSON.stringify({ flessen: rijen.length, met_profiel: metProfiel, met_notitie: metNotitie,
  samples: rijen.filter((r) => r.is_sample).length, aliassen: aliasRijen.length, porties: n, map: UIT }));
