// Vergelijkt de afstandsformule van de sommelier (kern.mjs) met die van de site (fijnAfstand in index.html)
// op 500 willekeurige flesparen uit de echte catalogus, na dezelfde bewerking door Jacks oordelen.
// Gebruik: node tools/sommelier/afstandtoets.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fijnAfstand } from "../../supabase/functions/ws-sommelier/kern.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
// De functies van de site letterlijk overnemen.
const siteCode = ["var MIN_ASSEN=3;", "function asAfstand(a,b){" + html.split("function asAfstand(a,b){")[1].split("return k<MIN_ASSEN?null:Math.sqrt(s*4/k);}")[0] + "return k<MIN_ASSEN?null:Math.sqrt(s*4/k);}",
  html.match(/function _jaar\(p\)\{[^\n]*\}/)[0], html.match(/function _abv\(p\)\{[^\n]*\}/)[0],
  "function fijnAfstand(p,q){" + html.split("function fijnAfstand(p,q){")[1].split("return d;}")[0] + "return d;}"].join("\n");
const site = new Function(siteCode + "\nreturn fijnAfstand;")();

const ctx = {};
new Function("ctx", fs.readFileSync(path.join(ROOT, "catalogus-lokaal.js"), "utf8").replace(/^var (\w+)\s*=/mg, "ctx.$1="))(ctx);
// Profielen zoals vul_flessen.cjs ze opbouwt: catalogus plus dezelfde oordelen van Jack als op de site.
const oord = {}; new Function("ctx", fs.readFileSync(path.join(ROOT, "oordelen-jack.js"), "utf8").replace(/^var (\w+)\s*=/mg, "ctx.$1="))(oord);
const O = oord.OORDELEN;
const TG = { "Licht turfig": [1, 2], "Licht": [1, 2], "Middel": [2, 3], "Zwaar": [3, 4], "Toch uitgesproken": [3, 4], "Ongeturfd": [0, 0] };
const flessen = ctx.CATALOGUS_LOKAAL.filter((p) => p.t).map((p) => {
  const t = p.t.slice(); const id = String(p.id);
  if ((O.turfNee || []).includes(id)) t[0] = null;
  const prof = (O.profiel || {})[id]; const tt = prof ? prof.slice() : t;
  const g = TG[(O.turfGraad || {})[id]]; if (g) tt[0] = g[1];
  return { site: { ...p, t: tt }, som: { assen: tt, zilt: p._z ?? null, leeftijd: p.age, abv: p.abv, sherry: !!p.sherry, stokerij: p.dist } };
});
let slecht = 0, n = 0, seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 500; i++) {
  const a = flessen[Math.floor(rnd() * flessen.length)], b = flessen[Math.floor(rnd() * flessen.length)];
  const x = site(a.site, b.site), y = fijnAfstand(a.som, b.som); n++;
  if (!(x === y || Math.abs(x - y) < 1e-9)) { slecht++; if (slecht < 5) console.log("verschil", a.site.id, b.site.id, x, y); }
}
console.log(n + " paren, " + slecht + " verschillen");
process.exit(slecht ? 1 : 0);
