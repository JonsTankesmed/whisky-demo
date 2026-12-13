// Lokale testsite (node tools/testsite.js, poort 8768) die aan het Supabase-project whiskysite-test hangt (testwinkel Lightspeed).
// Serveert C:\Dev\whisky-demo ongewijzigd, behalve dat in elk .js-bestand het projectadres en de
// publieke sleutel van TankeSmed-Web worden vervangen door die van whiskysite-test,
// en de winkelmand rekent af in de testwinkel (test-whiskysite.webshopapp.com). Niets in de repo.
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), PORT = Number(process.env.PORT) || 8768;
const VAN_URL = "https://fbtsezpjutzhvjodexpa.supabase.co", NAAR_URL = "https://xcudokrmlhumgwfrqrqe.supabase.co";
const VAN_KEY = "sb_publishable_RFNsxnzhA7Pi4f1uo7LigQ_xf1z8sri", NAAR_KEY = "sb_publishable_MLttG-sXlh4KhwjluLtozA_n4MqT2pC";
const VAN_SHOP = "https://www.whiskysite.nl/nl/", NAAR_SHOP = "https://test-whiskysite.webshopapp.com/nl/";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css",
  ".json": "application/json", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml" };
// Herkenning: alleen op deze lokale testsite. Eerst een grote banner die invliegt,
// na 6 seconden blijft een klein label rechtsonder staan. De site voor Jack krijgt dit niet.
const BANNER = `<style>
#ws-testbanner{position:fixed;left:50%;top:24px;transform:translate(-50%,-160%);z-index:2147483647;
 background:#A8431A;color:#fff;font:600 20px/1.35 system-ui,sans-serif;padding:18px 28px;border-radius:12px;
 box-shadow:0 12px 40px rgba(0,0,0,.35);text-align:center;max-width:min(92vw,720px);
 transition:transform .6s cubic-bezier(.2,.9,.3,1.2),opacity .5s}
#ws-testbanner.in{transform:translate(-50%,0)}
#ws-testbanner.uit{transform:translate(-50%,-160%);opacity:0}
#ws-testbanner small{display:block;font-weight:400;font-size:14px;opacity:.9;margin-top:4px}
#ws-testlabel{position:fixed;right:12px;bottom:12px;z-index:2147483647;background:#A8431A;color:#fff;
 font:600 12px/1 system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;padding:8px 12px;
 border-radius:999px;box-shadow:0 4px 14px rgba(0,0,0,.3);cursor:pointer;opacity:0;transition:opacity .4s}
#ws-testlabel.zicht{opacity:1}
</style>
<div id="ws-testbanner" role="status">Testsite (lokaal) · gekoppeld aan de Lightspeed-testwinkel
<small>Supabase whiskysite-test · afrekenen in test-whiskysite.webshopapp.com · de site voor Jack is ongewijzigd</small></div>
<div id="ws-testlabel" title="Klik om de melding opnieuw te tonen">Testsite · testwinkel</div>
<script>(function(){var b=document.getElementById("ws-testbanner"),l=document.getElementById("ws-testlabel");
function toon(){b.classList.remove("uit");l.classList.remove("zicht");requestAnimationFrame(function(){b.classList.add("in")});
clearTimeout(toon.t);toon.t=setTimeout(function(){b.classList.add("uit");b.classList.remove("in");l.classList.add("zicht")},6000)}
l.onclick=toon;b.onclick=function(){clearTimeout(toon.t);b.classList.add("uit");b.classList.remove("in");l.classList.add("zicht")};
setTimeout(toon,300);document.title="[TEST] "+document.title;})();</script>
<script src="tools/testwinkel/nieuwe-flessen-test.js"></script>`;
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const f = path.normalize(path.join(ROOT, p));
  if (!f.startsWith(path.normalize(ROOT)) || f.includes(path.sep + ".git")) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (err, buf) => {
    if (err) { res.writeHead(404); return res.end("niet gevonden"); }
    if (f.endsWith(".js")) buf = Buffer.from(buf.toString("utf8").split(VAN_URL).join(NAAR_URL).split(VAN_KEY).join(NAAR_KEY).split('WM_SHOP="' + VAN_SHOP).join('WM_SHOP="' + NAAR_SHOP));
    if (f.endsWith(".html")) { const t = buf.toString("utf8"); const i = t.lastIndexOf("</body>");
      buf = Buffer.from(i < 0 ? t + BANNER : t.slice(0, i) + BANNER + t.slice(i)); }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" });
    res.end(buf);
  });
}).listen(PORT, "127.0.0.1", () => console.log("demo-test op http://localhost:" + PORT));
