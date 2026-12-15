/* Opnamescript video C — "Hoe de site werkt voor de bezoeker" (intern, voor Jack).
   Draaiboek: Draaiboek handleidingvideo's.md, video C.

   Gebruik:  node tools/video/opname-c.js [basisadres] [--ingebrand]
     basisadres  standaard http://localhost:8137 (preview "demo" uit .claude/launch.json)
     --ingebrand ondertitels in beeld branden (anders alleen een los .srt-bestand)

   Uitvoer in opnames/ (staat in .git/info/exclude, komt niet in de repo):
     video-c.webm / video-c.mp4   de opname, 1920x1080
     video-c.srt                  ondertitels met de stemtekst per scène
     video-c-tijden.json          begin en eind per scène, voor het inspreken
     video-c-schermen/            één schermafdruk per scène, om na te kijken

   Er wordt niet ingelogd en niets opgeslagen of besteld. C9 (afrekenen) en C10 (ingelogd)
   staan als kaart in beeld tot de afrekenroute vaststaat en de testomgeving klaar is. */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const BASIS = (process.argv.slice(2).find(a => !a.startsWith("--")) || "http://localhost:8137").replace(/\/$/, "");
const INGEBRAND = process.argv.includes("--ingebrand");
const UIT = path.resolve(__dirname, "../../opnames");
const SCHERM = path.join(UIT, "video-c-schermen");
const B = 1920, H = 1080;

/* Playwright zoekt zijn eigen Chromium-versie; neem anders de nieuwste die er staat. */
function chromePad() {
  const map = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
  try {
    const eigen = chromium.executablePath();
    if (fs.existsSync(eigen)) return undefined;
    const d = fs.readdirSync(map).filter(n => /^chromium-\d+$/.test(n)).sort((a, b) => +b.split("-")[1] - +a.split("-")[1]);
    for (const n of d) { const p = path.join(map, n, "chrome-win64", "chrome.exe"); if (fs.existsSync(p)) return p; }
  } catch (e) {}
  return undefined;
}

/* Muisaanwijzer, ondertitel en titelkaart: een headless opname toont geen cursor. */
const OVERLAY = `(() => {
  try { localStorage.setItem("wsdemo", "1"); } catch (e) {}
  const css = \`#gate,#pass,.demo-banner,.fab{display:none!important}
  #vc{position:fixed;left:0;top:0;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;
      background:rgba(162,70,58,.35);border:2px solid #a2463a;z-index:2147483647;pointer-events:none;transition:transform .12s}
  #vc.klik{transform:scale(.7);background:rgba(162,70,58,.7)}
  #vo{position:fixed;left:50%;bottom:48px;transform:translateX(-50%);max-width:1400px;padding:14px 26px;border-radius:12px;
      background:rgba(28,20,16,.86);color:#fff;font:500 27px/1.4 system-ui,sans-serif;text-align:center;z-index:2147483646;
      pointer-events:none;display:none}
  #vs{position:fixed;left:24px;top:20px;padding:6px 12px;border-radius:8px;background:rgba(28,20,16,.75);color:#f2d9a8;
      font:600 15px system-ui,sans-serif;z-index:2147483646;pointer-events:none;display:none}
  #vt{position:fixed;inset:0;background:#f6f1e8;z-index:2147483645;display:none;align-items:center;justify-content:center;
      font-family:Georgia,serif;color:#2b1d16;text-align:center}
  #vt h1{font-size:64px;margin:0 0 18px} #vt p{font:400 28px/1.5 system-ui,sans-serif;color:#6b5a4e;margin:0}
  #vt .schema{display:flex;gap:28px;justify-content:center;margin:40px 0 30px}
  #vt .schema div{width:380px;padding:26px;border-radius:16px;background:#fff;border:2px solid #d8c6ad;font:400 24px/1.5 system-ui,sans-serif}
  #vt .schema b{display:block;font:700 30px Georgia,serif;color:#a2463a;margin-bottom:10px}
  #vt .is{font:700 40px Georgia,serif;color:#2b1d16}\`;
  const zet = () => {
    if (document.getElementById("vc")) return;
    const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s);
    for (const id of ["vc", "vo", "vs", "vt"]) { const d = document.createElement("div"); d.id = id; document.body.appendChild(d); }
    const c = document.getElementById("vc");
    document.addEventListener("mousemove", e => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
    document.addEventListener("mousedown", () => c.classList.add("klik"), true);
    document.addEventListener("mouseup", () => c.classList.remove("klik"), true);
  };
  window.__onder = (t, scene) => { zet(); const o = document.getElementById("vo"), s = document.getElementById("vs");
    o.textContent = t || ""; o.style.display = (t && window.__ingebrand) ? "block" : "none";
    s.textContent = scene || ""; s.style.display = scene ? "block" : "none"; };
  window.__kaart = html => { zet(); const k = document.getElementById("vt"); k.innerHTML = html || ""; k.style.display = html ? "flex" : "none"; };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", zet); else zet();
})();`;

(async () => {
  fs.mkdirSync(SCHERM, { recursive: true });
  const browser = await chromium.launch({ executablePath: chromePad() });
  const ctx = await browser.newContext({ viewport: { width: B, height: H }, deviceScaleFactor: 1, locale: "nl-NL",
    recordVideo: { dir: UIT, size: { width: B, height: H } } });
  await ctx.addInitScript(OVERLAY);
  await ctx.addInitScript(`window.__ingebrand=${INGEBRAND};`);
  const page = await ctx.newPage();
  const t0 = Date.now();
  const tijden = [];
  let muis = { x: B / 2, y: H / 2 };

  const wacht = ms => page.waitForTimeout(ms);
  const naar = async hash => { await page.evaluate(h => { location.hash = h; }, hash); await wacht(1500); };
  const beweeg = async (x, y, stappen = 28) => { await page.mouse.move(x, y, { steps: stappen }); muis = { x, y }; };
  const midden = async loc => { await loc.scrollIntoViewIfNeeded(); const b = await loc.boundingBox(); return b && { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
  const klik = async (loc, na = 1200) => { const m = await midden(loc); if (!m) throw new Error("niet zichtbaar"); await beweeg(m.x, m.y); await wacht(300); await page.mouse.down(); await wacht(90); await page.mouse.up(); await wacht(na); };
  const scrolNaar = async (loc, blok = "start", na = 1400) => { await loc.evaluate((e, b) => e.scrollIntoView({ behavior: "smooth", block: b }), blok); await wacht(na); };
  const scrolBy = async (dy, na = 1300) => { await page.evaluate(d => window.scrollBy({ top: d, behavior: "smooth" }), dy); await wacht(na); };
  const boven = async () => { await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" })); await wacht(900); };
  const tekst = (t, sel = "h1,h2,h3,b,a,button,span,div.kicker") => page.locator(sel).filter({ hasText: t }).first();

  /* Een scène duurt minstens zo lang als de stem: de opname uit opnames/stem/<scene>.mp3 als die er is
     (plus voorloop en een korte adempauze), anders een schatting van 2,4 woorden per seconde. */
  const stemMs = id => { try { return Math.round(parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(UIT, "stem", id + ".mp3")]).toString()) * 1000); } catch (e) { return 0; } };
  async function scene(id, stem, fn) {
    const start = Date.now() - t0;
    await page.evaluate(([t, s, k]) => { window.__onder && window.__onder(t, s); if (!k && window.__kaart) window.__kaart(""); }, [stem, id, !!fn.kaart]);
    const sm = stemMs(id);
    const minimaal = sm ? sm + 400 + 700 : Math.max(4000, stem.split(/\s+/).length / 2.4 * 1000 + 800);
    try { await fn(); } catch (e) { console.warn(`! ${id}: ${e.message.split("\n")[0]}`); }
    const rest = minimaal - (Date.now() - t0 - start);
    if (rest > 0) await wacht(rest);
    await page.screenshot({ path: path.join(SCHERM, `${id}.png`) });
    tijden.push({ id, start, eind: Date.now() - t0, stem });
    console.log(`✓ ${id}  ${((Date.now() - t0 - start) / 1000).toFixed(1)} s`);
  }
  /* Een titelkaart blijft staan tot de volgende scène begint, ook als de stemtekst langer duurt. */
  const kaartScene = async (id, html, stem, ms = 1500) => {
    const fn = async () => { await page.evaluate(h => window.__kaart(h), html); await wacht(ms); };
    fn.kaart = true; return scene(id, stem, fn);
  };

  await page.goto(BASIS + "/#/", { waitUntil: "load" });
  await page.waitForFunction(() => typeof CAT !== "undefined" && CAT.length > 0 && document.querySelector(".hero"), null, { timeout: 60000 });
  await wacht(1500);

  await kaartScene("C0", `<div><h1>Hoe de site werkt</h1><p>Wat de bezoeker ziet, en waar het vandaan komt.</p></div>`,
    "In deze video zie je wat een bezoeker op de site kan, en waar elk onderdeel zijn gegevens vandaan haalt.");

  await scene("C1", "Dit ziet de bezoeker als eerste. Bijna alles hier vult zich vanzelf: acties uit het beheer, en Uitgelicht en Nieuw binnen uit Lightspeed.", async () => {
    await beweeg(B / 2, H / 2);
    await scrolNaar(tekst("Nu in actie", "h2"), "start", 1600);
    await scrolNaar(tekst("Waar ben je naar op zoek?", "h2"), "start", 1600);
    await scrolNaar(tekst("Uitgelicht", "h2"), "start", 1600);
    await scrolNaar(tekst("Nieuw binnen", "h2"), "start", 1600);
    await boven();
  });

  await scene("C2", "Een bezoeker zoekt op smaak: rokerig, zoet, fruitig, kruidig. De site zoekt live de flessen die het best passen, op basis van de smaakprofielen uit de proefnotities.", async () => {
    await klik(page.locator('a.btn[href="#/ontdek"]').first(), 1200);
    const r = page.locator('.sliders input[type="range"]');
    const doel = [4, 1, 2, 3];
    for (let i = 0; i < Math.min(4, await r.count()); i++) {
      const b = await r.nth(i).boundingBox(); if (!b) continue;
      const v = +(await r.nth(i).inputValue());
      const x = v2 => b.x + 8 + (b.width - 16) * v2 / 5;
      await beweeg(x(v), b.y + b.height / 2, 12); await page.mouse.down();
      await beweeg(x(doel[i]), b.y + b.height / 2, 22); await page.mouse.up(); await wacht(450);
    }
    await beweeg(...Object.values(await midden(page.locator("#mlist"))).slice(0, 2)); await wacht(600);
  });

  await scene("C3", "Op elke fles staan het profiel, de proefnotitie met de bron, flessen die erop lijken en het sample als dat er is. Prijs, voorraad en sample komen uit Lightspeed, het profiel en de notities uit de kennisbank.", async () => {
    /* Een hele fles, geen sample: een sample toont alleen het sample-logo als beeld. */
    await klik(page.locator("#mlist .mcard").filter({ hasNotText: /sample/i }).first(), 1700);
    await scrolBy(350, 1100);
    await scrolNaar(tekst("Smaakprofiel", "h3"), "center", 2000);
    await scrolNaar(tekst("Vergelijkbare whisky", "h2"), "start", 2000);
    await boven();
  });

  await scene("C4", "Heeft een fles nog geen profiel, dan toont de site er geen. Er wordt niets verzonnen. Zo'n fles wacht op een proefnotitie of op jouw beoordeling.", async () => {
    const id = await page.evaluate(() => (CAT.find(p => p.geenprofiel && p._voorraad !== false && !p._sample && p.img) || {}).id);
    await naar("#/product/" + id);
    await scrolBy(300, 1800); await boven();
  });

  await scene("C5", "In de collectie filtert de bezoeker zelf, op turf, streek, vat, leeftijd en meer. De aantallen tellen mee met elke keuze. Nog niet bepaald betekent dat het gegeven ontbreekt.", async () => {
    await naar("#/collectie");
    await klik(page.locator("label.fopt").filter({ hasText: "Zwaar geturfd" }).first(), 1300);
    await klik(page.locator("label.fopt").filter({ hasText: /^\s*Islay/ }).first(), 1300);
    await scrolBy(420, 1300); await boven();
  });

  await scene("C6", "Voor streken, landen, bottelaars en Rare & Old is er een eigen pagina. Die stelt zichzelf samen uit de catalogus. De tekst bovenaan komt uit de gids.", async () => {
    await naar("#/selectie/streek/islay");
    await wacht(500);
    await scrolNaar(tekst("Waar je begint"), "start", 1700);
    await scrolNaar(tekst("Distilleerderijen in deze selectie"), "start", 1700);
  });

  await scene("C7", "Bij elke selectie hoort een gids met uitleg en bronnen. Een gids gaat pas live als hij is vrijgegeven, en foto's alleen met licentie, maker en bron.", async () => {
    await klik(page.locator("a").filter({ hasText: "Lees de gids" }).first(), 1600);
    await scrolBy(600, 1500); await scrolBy(700, 1300);
  });

  await scene("C8", "Op de kaart reist de bezoeker van land naar whiskygebied en distilleerderij. Bij elk gebied staan de distilleerderijen die we voeren, met hun aantal flessen. Een klik op de streekpagina brengt hem meteen bij die flessen.", async () => {
    await naar("#/kaart");
    await klik(page.locator('#km-paneel [data-act="land"][data-v="Schotland"]'), 1500);
    await klik(page.locator('#km-paneel [data-act="gebied"][data-v="Islay"]'), 1700);
    const d = page.locator('#km-paneel [data-act="dist"]').first();
    const m = await midden(d); if (m) { await beweeg(m.x, m.y); await wacht(700); }
    await klik(page.locator('#km-paneel a[href="#/selectie/streek/islay"]'), 1200);
  });

  await kaartScene("C9", `<div><h1>Bestellen</h1><p>Winkelmand en afrekenen.<br>Deze scène volgt zodra de afrekenroute vaststaat.</p></div>`,
    "Bestellen gaat via de winkelmand. De bestelling komt in Lightspeed, net als nu.");

  await kaartScene("C10", `<div><h1>Ingelogd</h1><p>Beheerknoppen op de site, zoals Beoordelen en Aan actie toevoegen.<br>Deze scène wordt opgenomen in de testomgeving.</p></div>`,
    "Ben je ingelogd, dan zie je op de site ook je beheerknoppen, zoals Beoordelen en Aan actie toevoegen. Een bezoeker ziet die niet.");

  await kaartScene("C11", `<div><div class="schema">
      <div><b>Lightspeed</b>prijs, voorraad,<br>bestellingen</div>
      <div><b>Kennisbank</b>smaakprofielen, gidsen,<br>teksten</div>
      <div><b>Beheer</b>acties, akkoorden,<br>foto's</div></div>
      <div class="is">= de site</div></div>`,
    "Wat je in Lightspeed doet, blijft zoals het was. De rest regel je in het beheer.", 1500);

  const video = page.video();
  await ctx.close(); await browser.close();

  /* Bestanden: video hernoemen, ondertitels en tijden schrijven, mp4 maken als ffmpeg er is. */
  const webm = path.join(UIT, "video-c.webm");
  fs.renameSync(await video.path(), webm);
  const tc = ms => { const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, r = ms % 1000;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(r).padStart(3, "0")}`; };
  let n = 0, srt = "";
  for (const t of tijden) {
    /* Stemtekst in stukjes van hooguit twee regels, naar verhouding over de scène verdeeld. */
    const zinnen = t.stem.match(/[^.!?]+[.!?]*/g).map(z => z.trim()).filter(Boolean);
    const woorden = zinnen.reduce((s, z) => s + z.split(/\s+/).length, 0);
    let a = t.start;
    for (const z of zinnen) { const e = a + (t.eind - t.start) * z.split(/\s+/).length / woorden; srt += `${++n}\n${tc(Math.round(a))} --> ${tc(Math.round(e))}\n${z}\n\n`; a = e; }
  }
  fs.writeFileSync(path.join(UIT, "video-c.srt"), srt);
  fs.writeFileSync(path.join(UIT, "video-c-tijden.json"), JSON.stringify(tijden, null, 1));
  try {
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", webm, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", path.join(UIT, "video-c.mp4")]);
    console.log("mp4 gemaakt");
  } catch (e) { console.log("geen ffmpeg: alleen webm"); }
  console.log(`klaar: ${((Date.now() - t0) / 1000).toFixed(0)} s → ${UIT}`);
})();
