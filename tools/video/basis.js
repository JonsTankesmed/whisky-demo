/* Gedeelde opnamebasis voor handleidingvideo D en verder (A, B en C hebben nog hun eigen script).
   Draait op de proefsite (tools/reviewtoets/proefsite.mjs): de echte demosite met een nagebootste
   Supabase op deze computer. Inloggen met een echt account is niet nodig en er gaat niets naar een
   database. Elk verzoek dat geen GET is en deze computer wil verlaten, wordt geweigerd en geteld.

   Het reviewblok staat uit (inrichting: false), net als op de site.

   Uitvoer in opnames/ (buiten git): video-x.mp4 (stil), video-x-stem.mp4 (met stem en ondertitelspoor,
   als opnames/stem-x/<scene>.mp3 er voor elke scène is), .srt, -tijden.json en video-x-schermen/. */
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path"), { pathToFileURL } = require("url"), { execFileSync, spawnSync } = require("child_process");
const UIT = path.resolve(__dirname, "../../opnames"), B = 1920, H = 1080;

function chromePad() {
  const map = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
  try {
    if (fs.existsSync(chromium.executablePath())) return undefined;
    const d = fs.readdirSync(map).filter(n => /^chromium-\d+$/.test(n)).sort((a, b) => +b.split("-")[1] - +a.split("-")[1]);
    for (const n of d) { const p = path.join(map, n, "chrome-win64", "chrome.exe"); if (fs.existsSync(p)) return p; }
  } catch (e) {}
  return undefined;
}

const OVERLAY = verberg => `(() => {
  const css = \`${verberg}{display:none!important}
  #vc{position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
      background:rgba(162,70,58,.35);border:2px solid #a2463a;z-index:2147483647;pointer-events:none;transition:transform .12s}
  #vc.klik{transform:scale(.7);background:rgba(162,70,58,.7)}
  #vt{position:fixed;inset:0;background:#f6f1e8;z-index:2147483645;display:none;align-items:center;justify-content:center;
      font-family:Georgia,serif;color:#2b1d16;text-align:center}
  #vt h1{font-size:64px;margin:0 0 18px} #vt p{font:400 28px/1.5 system-ui,sans-serif;color:#6b5a4e;margin:0}
  #vt .adres{display:inline-block;margin:26px 0 22px;padding:18px 34px;border-radius:14px;background:#fff;border:2px solid #d8c6ad;
      font:500 34px ui-monospace,Consolas,monospace;color:#2b1d16} #vt .adres b{color:#a2463a}
  #vw{position:fixed;border:3px solid #c9963f;border-radius:10px;box-shadow:0 0 0 4px rgba(201,150,63,.25);z-index:2147483644;
      pointer-events:none;display:none;transition:all .35s}\`;
  const zet = () => {
    if (document.getElementById("vc")) return;
    const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s);
    for (const id of ["vc", "vt", "vw"]) { const d = document.createElement("div"); d.id = id; document.body.appendChild(d); }
    const c = document.getElementById("vc");
    document.addEventListener("mousemove", e => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
    document.addEventListener("mousedown", () => c.classList.add("klik"), true);
    document.addEventListener("mouseup", () => c.classList.remove("klik"), true);
  };
  window.__kaart = html => { zet(); const k = document.getElementById("vt"); k.innerHTML = html || ""; k.style.display = html ? "flex" : "none"; };
  window.__wijs = r => { zet(); const w = document.getElementById("vw"); if (!r) { w.style.display = "none"; return; }
    Object.assign(w.style, { display: "block", left: (r.x - 6) + "px", top: (r.y - 6) + "px", width: (r.width + 12) + "px", height: (r.height + 12) + "px" }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", zet); else zet();
})();`;

/* opties: letter, start (pad met hash), verberg (css-selectors), rol, voor(ctx, hulp) om antwoorden
   na te bootsen, klaar(page) vóór de eerste scène, scenes(hulp) */
module.exports = async function neemOp({ letter, start, verberg = "#gate,#pass,.demo-banner,.fab", rol = "beheer", voor, klaar, scenes }) {
  const naam = "video-" + letter, SCHERM = path.join(UIT, naam + "-schermen"), STEM = path.join(UIT, "stem-" + letter);
  fs.mkdirSync(SCHERM, { recursive: true });
  const { start: startSite } = await import(pathToFileURL(path.resolve(__dirname, "../reviewtoets/proefsite.mjs")).href);
  const site = await startSite({ poort: 0, rol, inrichting: false }), BASIS = "http://localhost:" + site.poort;
  const browser = await chromium.launch({ executablePath: chromePad() });
  const ctx = await browser.newContext({ viewport: { width: B, height: H }, deviceScaleFactor: 1, locale: "nl-NL", recordVideo: { dir: UIT, size: { width: B, height: H } } });
  const log = { geweigerd: [], fouten: [], mis: [] };
  await ctx.route(u => !/^(localhost|127\.0\.0\.1)$/.test(u.hostname), route => {
    const r = route.request(); if (r.method() === "GET") return route.continue();
    log.geweigerd.push(r.method() + " " + r.url()); return route.abort(); });
  const json = (route, body, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  await ctx.addInitScript(OVERLAY(verberg));
  if (voor) await voor(ctx, { json, BASIS });
  const page = await ctx.newPage();
  page.on("pageerror", e => log.fouten.push(e.message));
  const t0 = Date.now(), tijden = [];
  const h = { page, ctx, json, BASIS };
  h.wacht = ms => page.waitForTimeout(ms);
  h.naar = async (hash, na = 1400) => { await page.evaluate(x => { location.hash = x; }, hash); await h.wacht(na); };
  h.beweeg = (x, y, stappen = 28) => page.mouse.move(x, y, { steps: stappen });
  h.midden = async loc => {
    await loc.waitFor({ state: "visible", timeout: 8000 });
    let b = await loc.boundingBox();
    if (b && (b.y < 130 || b.y + Math.min(b.height, 700) > H - 60)) { await loc.evaluate(e => e.scrollIntoView({ behavior: "smooth", block: "center" })); await h.wacht(750); b = await loc.boundingBox(); }
    if (!b) { await h.wacht(400); b = await loc.boundingBox(); } /* het beheer tekende net opnieuw */
    return { x: b.x + b.width / 2, y: Math.min(H - 80, b.y + b.height / 2), b };
  };
  h.klik = async (loc, na = 1000) => { const m = await h.midden(loc); await h.beweeg(m.x, m.y); await h.wacht(250); await page.mouse.down(); await h.wacht(90); await page.mouse.up(); await h.wacht(na); };
  h.wijs = async (loc, ms = 1600) => { const m = await h.midden(loc); await h.beweeg(m.x, m.y, 22); await page.evaluate(r => window.__wijs(r), m.b); await h.wacht(ms); await page.evaluate(() => window.__wijs(null)); };
  h.typ = async (loc, t, snel = 45) => { await h.klik(loc, 150); await page.keyboard.type(t, { delay: snel }); await h.wacht(350); };
  h.scrolBy = async (dy, na = 1200) => { await page.evaluate(d => window.scrollBy({ top: d, behavior: "smooth" }), dy); await h.wacht(na); };
  h.scrolNaar = async (loc, blok = "center", na = 1200) => { await loc.evaluate((e, b) => e.scrollIntoView({ behavior: "smooth", block: b }), blok); await h.wacht(na); };
  h.boven = async (na = 800) => { await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" })); await h.wacht(na); };
  h.menu = t => page.locator(".adm-side a").filter({ hasText: new RegExp("^" + t + "$") }).first();

  const stemMs = id => { try { return Math.round(parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(STEM, id + ".mp3")], { stdio: ["ignore", "pipe", "ignore"] }).toString()) * 1000); } catch (e) { return 0; } };
  h.scene = async (id, stem, fn) => {
    const begin = Date.now() - t0, sm = stemMs(id);
    if (!fn.kaart) await page.evaluate(() => window.__kaart(""));
    const minimaal = sm ? sm + 1100 : Math.max(3500, stem.split(/\s+/).length / 2.4 * 1000 + 800);
    try { await fn(); } catch (e) { log.mis.push(`${id}: ${e.message.split("\n")[0]}`); }
    const bezig = Date.now() - t0 - begin, rest = minimaal - bezig;
    if (rest > 0) await h.wacht(rest);
    await page.screenshot({ path: path.join(SCHERM, id + ".png") });
    tijden.push({ id, start: begin, eind: Date.now() - t0, stem });
    console.log(`${id}  duur ${((Date.now() - t0 - begin) / 1000).toFixed(1)} s, handeling ${(bezig / 1000).toFixed(1)} s, stem ${(sm / 1000).toFixed(1)} s`);
  };
  h.kaart = (id, html, stem) => { const fn = async () => { await page.evaluate(x => window.__kaart(x), html); await h.wacht(1200); }; fn.kaart = true; return h.scene(id, stem, fn); };

  await page.goto(BASIS + start, { waitUntil: "load" });
  await page.waitForFunction(() => typeof CAT !== "undefined" && CAT.length > 0 && window.WS && WS.sb, null, { timeout: 60000 });
  if (klaar) await klaar(h);
  /* De laadtijd hoort niet in de video: alles vóór de eerste scène wordt eraf geknipt. */
  await h.wacht(800);
  await scenes(h);
  const video = page.video(), t1 = Date.now() - t0;
  await ctx.close(); await browser.close(); await site.stop();

  const webm = path.join(UIT, naam + ".webm"), mp4 = path.join(UIT, naam + ".mp4"), srtPad = path.join(UIT, naam + ".srt");
  if (fs.existsSync(webm)) fs.unlinkSync(webm);
  fs.renameSync(await video.path(), webm);
  const duur = parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", webm]).toString()) * 1000;
  /* Waar begint de eerste scène in de opname? Meten aan de slotkaart (een harde beeldwissel), want de lengte
     van het webm-bestand is niet precies genoeg: daarmee liep het beeld ruim een seconde voor op de stem. */
  const nul = tijden[0].start, slot = tijden[tijden.length - 1].start - nul, schat = Math.max(0, nul + (duur - t1) + 150);
  const wissels = (spawnSync("ffmpeg", ["-hide_banner", "-i", webm, "-vf", "scale=480:-1,select='gt(scene,0.12)',showinfo", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1e8 })
    .stderr.match(/pts_time:[\d.]+/g) || []).map(x => parseFloat(x.slice(9)) * 1000);
  const kaartOp = wissels.filter(x => Math.abs(x - slot - schat) < 2500).pop();
  if (kaartOp === undefined) log.mis.push("slotkaart niet gevonden; beeld en stem kunnen ongelijk lopen");
  const knip = Math.max(0, kaartOp === undefined ? schat : kaartOp - slot - 80);
  console.log("knip op " + (knip / 1000).toFixed(2) + " s (schatting " + (schat / 1000).toFixed(2) + " s)");
  tijden.forEach(t => { t.start -= nul; t.eind -= nul; });
  /* Omzetten en daarna helemaal afspelen. Soms staat er een blok nullen (256 kB of een veelvoud) in het
     geschreven bestand; oorzaak onbekend. Daarom elke poging onder een nieuwe naam, en pas een gaaf bestand krijgt de echte naam. */
  const ffmpegGaaf = (args, uit) => {
    for (let k = 1; k <= 6; k++) {
      const proef = uit.replace(/\.mp4$/, `.poging${k}.mp4`);
      const a = spawnSync("ffmpeg", [...args, proef], { encoding: "utf8" });
      const b = a.status === 0 && spawnSync("ffmpeg", ["-v", "error", "-i", proef, "-map", "0:v", "-map", "0:a?", "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1e8 });
      if (b && b.status === 0 && !b.stderr.trim()) { fs.renameSync(proef, uit); return; }
      console.log("omzetting beschadigd, opnieuw: " + path.basename(uit) + " — " + String((a.error && a.error.message) || (a.status !== 0 && (a.status + " " + a.stderr)) || b.stderr).trim().split("\n")[0].slice(0, 160));
      fs.rmSync(proef, { force: true });
    }
    throw new Error("geen gaaf bestand: " + uit);
  };
  ffmpegGaaf(["-y", "-loglevel", "error", "-i", webm, "-ss", (knip / 1000).toFixed(3), "-r", "25", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart"], mp4);
  const tc = ms => new Date(Math.max(0, Math.round(ms))).toISOString().slice(11, 23).replace(".", ",");
  let n = 0, srt = "";
  for (const t of tijden) {
    const zinnen = t.stem.match(/[^.!?]+[.!?]*/g).map(z => z.trim()).filter(Boolean), tekens = zinnen.reduce((s, z) => s + z.length, 0);
    const sm = stemMs(t.id), van = t.start + (sm ? 400 : 0), lang = sm || t.eind - t.start; let a = van;
    for (const z of zinnen) { const e = a + lang * z.length / tekens; srt += `${++n}\n${tc(a)} --> ${tc(e)}\n${z}\n\n`; a = e; }
  }
  fs.writeFileSync(srtPad, srt);
  fs.writeFileSync(path.join(UIT, naam + "-tijden.json"), JSON.stringify(tijden, null, 1));

  if (tijden.every(t => stemMs(t.id))) {
    const inp = [], f = [];
    tijden.forEach((t, i) => { inp.push("-i", path.join(STEM, t.id + ".mp3")); f.push(`[${i + 1}:a]adelay=${t.start + 400}|${t.start + 400},aresample=44100[a${i}]`); });
    f.push(`${tijden.map((_, i) => `[a${i}]`).join("")}amix=inputs=${tijden.length}:normalize=0,loudnorm=I=-16:TP=-1.5[a]`);
    ffmpegGaaf(["-y", "-loglevel", "error", "-i", mp4, ...inp, "-i", srtPad, "-filter_complex", f.join(";"), "-map", "0:v", "-map", "[a]", "-map", `${tijden.length + 1}:s`,
      "-c:v", "copy", "-c:a", "aac", "-ar", "44100", "-b:a", "160k", "-c:s", "mov_text", "-metadata:s:s:0", "language=nld", "-movflags", "+faststart"], path.join(UIT, naam + "-stem.mp4"));
    console.log("met stem: " + naam + "-stem.mp4");
  } else console.log("stil: nog geen stem voor " + tijden.filter(t => !stemMs(t.id)).map(t => t.id).join(", "));
  console.log("scènes met een probleem:", log.mis.length ? log.mis.join(" | ") : "geen");
  console.log("scriptfouten op de pagina:", log.fouten.length ? [...new Set(log.fouten)].join(" | ") : "geen");
  console.log("geweigerde schrijfverzoeken naar buiten:", log.geweigerd.length ? log.geweigerd.join(" | ") : "geen");
  if (log.mis.length) process.exitCode = 1;
};
