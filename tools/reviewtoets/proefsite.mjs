// Proefsite van het reviewblok: de echte demosite met een nagebootste Supabase op deze computer.
//   node tools/reviewtoets/proefsite.mjs           nagebootste artikelen, geen internet
//   node tools/reviewtoets/proefsite.mjs --echt    zoekt en leest echt op Words of Whisky en WhiskyNotes
// Daarna http://localhost:8775 openen. Je bent vanzelf ingelogd als nagebootste beoordelaar. Niets
// verlaat deze computer en alles is weg na het stoppen. Draait dezelfde kern.mjs als de server.
// Twee bestaande flessen spelen nieuw (Balcones en Amrut); een derde heeft geen smaakprofiel.
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
import { behandel, Melding } from "../../supabase/functions/ws-review/kern.mjs";
import { maakDb, nepHaal, FLESSEN } from "./nep.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PROD = "https://fbtsezpjutzhvjodexpa.supabase.co", JACK = "00000000-0000-0000-0000-00000000000a";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json",
  ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

/** Start de proefsite. opties: haal (fetch), rol, inrichting (false = databasefunctie bestaat nog niet). */
export function start({ poort = 8775, haal = nepHaal, rol = "beoordelaar", inrichting = true } = {}) {
  const stand = { rol, inrichting, haal, seo: {}, antwoorden: {}, aanroepen: [] };
  // Een fles uit de catalogus zonder proefnotities: Klaar met alleen de omschrijving (nfKlaar).
  const lees = (f, n) => new Function(fs.readFileSync(path.join(ROOT, f), "utf8") + ";return " + n)();
  const kaal = lees("beoordeling.js", "BEOORDELING").items.find((x) => x.k === "product" && !x.upd && !(x.assen && x.assen.some((v) => v != null)));
  stand.kaal = kaal.pid;
  const producten = { ...FLESSEN, [kaal.pid]: { titel: "Amrut Fusion 0,70 ltr 50% Giftbox", merk: "Amrut", ls_aangemaakt: "2026-12-10T10:00:00+00:00" } };
  const db = stand.db = maakDb(producten);
  for (const id of Object.keys(FLESSEN)) stand.seo["product:" + id] = { sleutel: "product:" + id, soort: "product", titel: FLESSEN[id].titel, omschrijving: "Nagebootste tekst voor Google.", status: "concept", herkomst: "automatisch", opnieuw: false };
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url"), eind = 4102444800;
  const gebruiker = { id: JACK, aud: "authenticated", role: "authenticated", email: "proef@example.test", app_metadata: {}, user_metadata: {} };
  const sessie = { access_token: b64({ alg: "HS256", typ: "JWT" }) + "." + b64({ sub: JACK, exp: eind }) + ".proef", refresh_token: "proef", token_type: "bearer", expires_in: 999999, expires_at: eind, user: gebruiker };
  const kopscript = (uit) => `<script>try{localStorage.setItem("wsdemo","1");localStorage.setItem("wsadmin","1");${uit ? 'localStorage.removeItem("ws-vragenlijst")' : `localStorage.setItem("ws-vragenlijst",${JSON.stringify(JSON.stringify(sessie))})`}}catch(e){}</script><style>#gate,#pass,.demo-banner{display:none!important}</style>`;

  async function nepSupabase(req, u, body) {
    const p = u.pathname, data = body ? JSON.parse(body) : null, ingelogd = String(req.headers.authorization ?? "").includes(sessie.access_token);
    if (p === "/auth/v1/user") return [200, gebruiker];
    if (p.startsWith("/auth/")) return [200, {}];
    const keurt = ingelogd && stand.rol !== "marketing";
    if (p === "/functions/v1/ws-review") {
      stand.aanroepen.push(data);
      if (!keurt) return [403, { fout: "geen toegang" }];
      try { return [200, await behandel(data, { db, haal: stand.haal, wie: JACK })]; }
      catch (e) { if (e instanceof Melding) return [e.status, { fout: e.message }]; console.error(e); return [500, { fout: "Er ging iets mis." }]; }
    }
    if (p.startsWith("/functions/")) return [503, { fout: "nagebootst: niet beschikbaar" }];
    if (p === "/rest/v1/rpc/ws_seo_peildatum") return [200, "2026-12-06"];
    if (p.startsWith("/rest/v1/rpc/ws_reviews_") && !stand.inrichting) return [404, { code: "PGRST202", message: "Could not find the function" }];
    if (p === "/rest/v1/rpc/ws_reviews_publiek") return [200, Object.values(db.rijen).filter((r) => r.status === "geplaatst")
      .map(({ fles, site, schrijver, link, artikel_datum, botteling, andere_uitgave, fragment, score }) => ({ fles, site, schrijver, link, artikel_datum, botteling, andere_uitgave, fragment, score }))];
    if (p === "/rest/v1/rpc/ws_reviews_beheer") return keurt ? [200, data.p_flessen.map((f) => {
      const r = db.rijen[f] ? { ...db.rijen[f] } : null; if (r) delete r.beoordeeld_door; return { fles: f, nieuw: !!producten[f], rij: r }; })] : [403, { code: "42501", message: "geen toegang" }];
    if (p === "/rest/v1/ws_toegang") return [200, { naam: "Proef", rol: stand.rol }];
    if (p === "/rest/v1/ws_ls_producten" && u.searchParams.has("ls_aangemaakt")) return [200, Object.entries(producten).map(([id, x]) => ({ ls_id: +id, afbeelding_url: "", ...x }))];
    if (p === "/rest/v1/ws_ls_categorie_producten") return [200, Object.keys(producten).map((id) => ({ product_ls_id: +id }))];
    if (p === "/rest/v1/ws_seo") return [200, Object.values(stand.seo)];
    if (p === "/rest/v1/ws_antwoorden" && req.method !== "GET") {
      for (const r of [].concat(data)) { stand.antwoorden[r.vraag_id] = { ...r, bijgewerkt_op: new Date().toISOString() };
        const s = stand.seo[r.vraag_id]; if (s) s.status = r.waarde?.w?.seo === "ja" || r.waarde?.w === "ja" ? "akkoord_profiel" : "concept"; }
      return [201, [].concat(data)];
    }
    if (p === "/rest/v1/ws_antwoorden") return [200, Object.values(stand.antwoorden)];
    return [200, []];
  }

  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    if (/^\/(auth|rest|functions|storage|realtime)\/v1\//.test(u.pathname)) {
      let body = ""; req.on("data", (d) => (body += d)).on("end", async () => {
        let uit; try { uit = await nepSupabase(req, u, body); } catch (e) { console.error(e); uit = [500, { message: "proefsite" }]; }
        res.writeHead(uit[0], { "Content-Type": "application/json" }); res.end(JSON.stringify(uit[1]));
      });
      return;
    }
    let p = decodeURIComponent(u.pathname); if (p.endsWith("/")) p += "index.html";
    const f = path.normalize(path.join(ROOT, p));
    if (!f.startsWith(ROOT + path.sep) || f.includes(path.sep + ".git")) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (fout, buf) => {
      if (fout) { res.writeHead(404); return res.end("niet gevonden"); }
      if (f.endsWith(".js")) buf = Buffer.from(buf.toString("utf8").split(PROD).join("http://localhost:" + poort));
      if (f.endsWith(".html")) buf = Buffer.from(buf.toString("utf8").replace(/<head>/i, "<head>" + kopscript(u.searchParams.has("bezoeker"))));
      res.writeHead(200, { "Content-Type": TYPES[path.extname(f)] ?? "application/octet-stream", "Cache-Control": "no-store" }); res.end(buf);
    });
  });
  return new Promise((ok, nee) => server.once("error", nee).listen(poort, "127.0.0.1", () => { poort = server.address().port; ok({ stand, poort, stop: () => { server.closeAllConnections(); return new Promise((k) => server.close(k)); } }); }));
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await start({ haal: process.argv.includes("--echt") ? fetch : nepHaal });
  console.log("proefsite op http://localhost:8775/#/admin/nieuw  (als bezoeker zonder inlog: http://localhost:8775/?bezoeker)");
}
