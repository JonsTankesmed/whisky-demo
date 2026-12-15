/* Opnamescript video B — "Een nieuwe fles klaarzetten" (intern, voor Jack).
   Draaiboek: Draaiboek handleidingvideo's.md, video B en "Opnamewijze A en B".

   Vooraf (eenmalig): node tools/testsite.js  en  node tools/video/inlog-ab.js  (John logt zelf in).
   Gebruik:  node tools/video/opname-b.js [--ingebrand]

   Werkt op de lokale testsite (http://localhost:8768, Supabase whiskysite-test) met de sessie uit
   opnames/profiel-ab. Er wordt NIETS weggeschreven:
   - de testwinkel heeft geen nieuwe fles met een smaakprofiel. Daarom spelen twee bestaande flessen
     de nieuwe flessen (Balcones Texas Rye Eclipse en Amrut Fusion): ze staan in deze opname bij Nieuw
     binnen en in Beheer › Nieuwe flessen (de lijst van ws_ls_producten na de peildatum is nagebootst);
   - het schrijven van de tekst voor Google (ws-seo-schrijf, start vanzelf) is nagebootst. De teksten
     in beeld, ook de herschreven tekst na het bijgestelde profiel, zijn vooraf getoetst met
     supabase/functions/ws-seo-schrijf/controle.mjs en komen daar zonder fouten door;
   - het opslaan van een oordeel (ws_antwoorden) krijgt een nagebootst antwoord, en de status van de
     tekst voor Google volgt de regel van de trigger ws_seo_bij_profiel (versie 14-12: alleen seo:"ja"
     keurt goed), alleen in deze opname;
   - elk ander verzoek dat geen GET is, wordt beantwoord zonder door te gaan (behalve het verversen
     van de inlog bij het testproject); een verzoek naar het productieproject breekt de opname af.
   - aan het eind worden de oordelen uit deze opname weer uit de browseropslag van het profiel gehaald.
   Aan het eind meldt het script hoeveel schrijfverzoeken zijn doorgelaten: dat moet 0 zijn.

   Uitvoer in opnames/ (buiten git): video-b.webm/.mp4, video-b.srt, video-b-tijden.json, video-b-schermen/.
   Stem: opnames/stem-b/<scene>.mp3; is die er, dan duurt de scène even lang als de stem. */
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const BASIS = "http://localhost:8768";
const TEST = "xcudokrmlhumgwfrqrqe.supabase.co", PROD = "fbtsezpjutzhvjodexpa.supabase.co";
const INGEBRAND = process.argv.includes("--ingebrand");
const UIT = path.resolve(__dirname, "../../opnames");
const PROFIEL = path.join(UIT, "profiel-ab");
const SCHERM = path.join(UIT, "video-b-schermen");
const STEM = path.join(UIT, "stem-b");
const B = 1920, H = 1080;
function chromePad() {
  const map = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
  try {
    if (fs.existsSync(chromium.executablePath())) return undefined;
    const d = fs.readdirSync(map).filter(n => /^chromium-\d+$/.test(n)).sort((a, b) => +b.split("-")[1] - +a.split("-")[1]);
    for (const n of d) { const p = path.join(map, n, "chrome-win64", "chrome.exe"); if (fs.existsSync(p)) return p; }
  } catch (e) {}
  return undefined;
}

/* De twee flessen die in deze opname "nieuw" zijn. TEKST2: de tekst na het bijgestelde profiel (kruidig 2 → 3). */
const NIEUW = "141064178", TWEEDE = "6635617";
const PEIL = "2026-12-06";
const AANGEMAAKT = { [NIEUW]: "2026-12-12T10:14:00+00:00", [TWEEDE]: "2026-12-11T15:40:00+00:00" };
const TEKST = {
  [NIEUW]: { titel: "Balcones Texas Rye Eclipse 64% | Kruidige rye uit Texas",
    omschrijving: "Balcones Texas Rye Eclipse op 64%: een uitgesproken kruidige rye uit Texas, met peper en kaneel voorop. Een fles voor wie van pit houdt." },
  [TWEEDE]: { titel: "Amrut Fusion 50% | Zoete whisky uit India",
    omschrijving: "Amrut Fusion op 50%: zoet met vanille en karamel, daarna fruit met sinaasappel en pruim. Een volle, ronde whisky uit India." },
};
const TEKST2 = {
  [TWEEDE]: { titel: "Amrut Fusion 50% | Zoet en kruidig uit India",
    omschrijving: "Amrut Fusion op 50%: zoet met vanille en karamel, met een kruidige gloed van peper. Daarna fruit met sinaasappel. Een volle whisky uit India." },
};

const OVERLAY = `(() => {
  try { localStorage.setItem("wsdemo", "1"); localStorage.setItem("wsadmin", "1"); } catch (e) {}
  const css = \`#gate,#pass,.demo-banner,.fab,#ws-testbanner,#ws-testlabel{display:none!important}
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
  #vw{position:fixed;border:3px solid #c9963f;border-radius:10px;box-shadow:0 0 0 4px rgba(201,150,63,.25);z-index:2147483644;
      pointer-events:none;display:none;transition:all .35s}\`;
  const zet = () => {
    if (document.getElementById("vc")) return;
    const s = document.createElement("style"); s.textContent = css; document.head.appendChild(s);
    for (const id of ["vc", "vo", "vs", "vt", "vw"]) { const d = document.createElement("div"); d.id = id; document.body.appendChild(d); }
    const c = document.getElementById("vc");
    document.addEventListener("mousemove", e => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; }, true);
    document.addEventListener("mousedown", () => c.classList.add("klik"), true);
    document.addEventListener("mouseup", () => c.classList.remove("klik"), true);
  };
  window.__onder = (t, scene) => { zet(); const o = document.getElementById("vo"), s = document.getElementById("vs");
    o.textContent = t || ""; o.style.display = (t && window.__ingebrand) ? "block" : "none";
    s.textContent = scene || ""; s.style.display = scene ? "block" : "none"; };
  window.__kaart = html => { zet(); const k = document.getElementById("vt"); k.innerHTML = html || ""; k.style.display = html ? "flex" : "none"; };
  window.__wijs = r => { zet(); const w = document.getElementById("vw"); if (!r) { w.style.display = "none"; return; }
    Object.assign(w.style, { display: "block", left: (r.x - 6) + "px", top: (r.y - 6) + "px", width: (r.width + 12) + "px", height: (r.height + 12) + "px" }); };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", zet); else zet();
})();`;

(async () => {
  if (!fs.existsSync(PROFIEL)) throw new Error("Geen sessie: draai eerst node tools/video/inlog-ab.js");
  fs.mkdirSync(SCHERM, { recursive: true });
  const ctx = await chromium.launchPersistentContext(PROFIEL, { headless: true, executablePath: chromePad(),
    viewport: { width: B, height: H }, deviceScaleFactor: 1, locale: "nl-NL",
    recordVideo: { dir: UIT, size: { width: B, height: H } } });

  /* ---- niets wegschrijven ---- */
  const log = { nagebootst: [], doorgelaten: [] };
  const seo = {}; /* sleutel -> rij, alleen in deze opname */
  const vorigeA = {}; /* vraag_id -> laatst opgeslagen profiel (old.waarde->w->a in de trigger) */
  const TITEL = {}; /* ls_id -> naam van de fles, gevuld na het laden */
  let afbreken = "";
  await ctx.route(/supabase\.co/, async route => {
    const r = route.request(), u = new URL(r.url()), m = r.method();
    if (u.host === PROD) { afbreken = `verzoek naar het productieproject: ${m} ${u.pathname}`; return route.abort(); }
    const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    /* ws_seo lezen: de echte rijen, met de rijen uit deze opname eroverheen. */
    if (/\/rest\/v1\/ws_seo$/.test(u.pathname) && m === "GET") {
      const echt = await route.fetch(); let data = [];
      try { data = await echt.json(); } catch (e) {}
      const filter = u.searchParams.get("sleutel");
      const wil = filter && filter.startsWith("in.(") ? filter.slice(4, -1).split(",").map(s => s.replace(/^"|"$/g, "")) : null;
      const off = +(u.searchParams.get("offset") || 0);
      const map = {}; (Array.isArray(data) ? data : []).forEach(x => { map[x.sleutel] = x; });
      if (wil) wil.forEach(k => { if (seo[k]) map[k] = seo[k]; });
      else if (!off) Object.assign(map, seo);
      return json(200, Object.values(map));
    }
    if (/\/rest\/v1\/rpc\/ws_seo_peildatum/.test(u.pathname)) return json(200, PEIL);
    if (/\/rest\/v1\/ws_ls_producten/.test(u.pathname) && m === "GET" && u.searchParams.has("ls_aangemaakt"))
      return json(200, [NIEUW, TWEEDE].map(id => ({ ls_id: +id, titel: TITEL[id] || "", merk: "", ls_aangemaakt: AANGEMAAKT[id], afbeelding_url: "" })));
    if (/\/functions\/v1\/ws-seo-schrijf/.test(u.pathname) && m === "POST") {
      const body = JSON.parse(r.postData() || "{}"), ids = (body.flessen || []).map(f => String(f.id));
      await new Promise(z => setTimeout(z, 2600));
      const bewaard = ids.filter(id => TEKST[id]).map(id => {
        const k = "product:" + id, t = (seo[k] && seo[k].opnieuw && TEKST2[id]) || TEKST[id];
        seo[k] = { sleutel: k, soort: "product", titel: t.titel, omschrijving: t.omschrijving,
          status: "concept", herkomst: "automatisch", opnieuw: false, bron: null };
        return k; });
      log.nagebootst.push(`ws-seo-schrijf (${bewaard.length} teksten, alleen in de opname)`);
      return json(200, { bewaard, gezakt: [], overgeslagen: [] });
    }
    /* Een oordeel opslaan: nagebootst; de tekst voor Google volgt de regel van ws_seo_bij_profiel
       (supabase/ws_seo_auto.sql): ander profiel → opnieuw; seo:"ja" → goedgekeurd; anders terug naar concept. */
    if (/\/rest\/v1\/ws_antwoorden/.test(u.pathname) && m === "POST") {
      const rijen = [].concat(JSON.parse(r.postData() || "[]"));
      for (const x of rijen) {
        if (x.lijst !== "beoordelen" || !/^product:\d+$/.test(x.vraag_id || "")) continue;
        const w = x.waarde && x.waarde.w, obj = w && typeof w === "object";
        const nieuwA = obj && Array.isArray(w.a) ? JSON.stringify(w.a) : null;
        const oudA = vorigeA[x.vraag_id] !== undefined ? vorigeA[x.vraag_id] : (obj && w.was ? JSON.stringify(w.was) : null);
        if (nieuwA) vorigeA[x.vraag_id] = nieuwA;
        const s = seo[x.vraag_id]; if (!s || s.herkomst !== "automatisch") continue;
        const keurt = w === "ja" || (obj && w.seo === "ja");
        if (nieuwA && nieuwA !== oudA) { if (["concept", "akkoord_profiel"].includes(s.status)) Object.assign(s, { opnieuw: true, status: "concept" }); }
        else if (keurt) { if (s.status === "concept" && !s.opnieuw) s.status = "akkoord_profiel"; }
        else if (s.status === "akkoord_profiel") s.status = "concept";
      }
      log.nagebootst.push(`upsert ws_antwoorden (${rijen.length})`);
      return json(201, rijen);
    }
    if (m === "GET" || m === "HEAD" || m === "OPTIONS") return route.continue();
    if (u.host === TEST && /\/auth\/v1\/(token|user)/.test(u.pathname)) { log.auth = (log.auth || 0) + 1; return route.continue(); }
    log.nagebootst.push(`${m} ${u.pathname}`);
    return json(200, []);
  });
  ctx.on("request", r => { const m = r.method(), u = r.url();
    if (["GET", "HEAD", "OPTIONS"].includes(m) || /supabase\.co/.test(u) || u.startsWith(BASIS)) return;
    log.doorgelaten.push(m + " " + u); });

  await ctx.addInitScript(OVERLAY);
  await ctx.addInitScript(`window.__ingebrand=${INGEBRAND};`);
  /* Beoordelen begint uit; de echte browseropslag van het profiel wordt aan het eind teruggezet. */
  const page = ctx.pages()[0] || await ctx.newPage();
  const t0 = Date.now();
  const tijden = [];
  const wacht = ms => page.waitForTimeout(ms);
  const naar = async (hash, na = 1500) => { await page.evaluate(h => { location.hash = h; }, hash); await wacht(na); };
  const beweeg = async (x, y, stappen = 28) => { await page.mouse.move(x, y, { steps: stappen }); };
  /* Kop (±125 px) en voetbalk (±45 px) staan vast: houd het element tussen die twee, anders klik je erop. */
  const midden = async loc => {
    await loc.waitFor({ state: "attached", timeout: 8000 });
    let b = await loc.boundingBox();
    if (!b || b.y < 150 || b.y + b.height > H - 70) {
      await loc.evaluate(e => e.scrollIntoView({ behavior: "smooth", block: "center" })); await wacht(650);
      b = await loc.boundingBox();
    }
    return b && { x: b.x + b.width / 2, y: b.y + b.height / 2, b };
  };
  const klik = async (loc, na = 1000) => { const m = await midden(loc); if (!m) throw new Error("niet zichtbaar"); await beweeg(m.x, m.y); await wacht(250); await page.mouse.down(); await wacht(90); await page.mouse.up(); await wacht(na); };
  const wijs = async (loc, ms = 1600) => { const m = await midden(loc); if (!m) return; await beweeg(m.x, m.y, 22); await page.evaluate(r => window.__wijs(r), m.b); await wacht(ms); await page.evaluate(() => window.__wijs(null)); };
  const typ = async (loc, t, leeg = false) => { await klik(loc, 150); if (leeg) { await page.keyboard.press("Control+A"); await page.keyboard.press("Delete"); } await page.keyboard.type(t, { delay: 45 }); await wacht(350); };
  const scrolNaar = async (loc, blok = "start", na = 1300) => { await loc.evaluate((e, b) => e.scrollIntoView({ behavior: "smooth", block: b }), blok); await wacht(na); };
  const scrolBy = async (dy, na = 1200) => { await page.evaluate(d => window.scrollBy({ top: d, behavior: "smooth" }), dy); await wacht(na); };
  const boven = async (na = 800) => { await page.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" })); await wacht(na); };
  const veld = ph => page.locator(`.aform input[placeholder="${ph}"]`).first();
  const knop = t => page.locator("button").filter({ hasText: t }).first();

  const stemMs = id => { try { return Math.round(parseFloat(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(STEM, id + ".mp3")], { stdio: ["ignore", "pipe", "ignore"] }).toString()) * 1000); } catch (e) { return 0; } };
  async function scene(id, stem, fn) {
    if (afbreken) return;
    const start = Date.now() - t0;
    await page.evaluate(([t, s, k]) => { window.__onder && window.__onder(t, s); if (!k && window.__kaart) window.__kaart(""); }, [stem, id, !!fn.kaart]);
    const sm = stemMs(id);
    const minimaal = sm ? sm + 400 + 700 : Math.max(3500, stem.split(/\s+/).length / 2.4 * 1000 + 800);
    try { await fn(); } catch (e) { console.warn(`! ${id}: ${e.message.split("\n")[0]}`); }
    const rest = minimaal - (Date.now() - t0 - start);
    if (rest > 0) await wacht(rest);
    await page.screenshot({ path: path.join(SCHERM, `${id}.png`) });
    tijden.push({ id, start, eind: Date.now() - t0, stem });
    console.log(`✓ ${id}  ${((Date.now() - t0 - start) / 1000).toFixed(1)} s`);
  }
  const kaartScene = async (id, html, stem, ms = 1500) => {
    const fn = async () => { await page.evaluate(h => window.__kaart(h), html); await wacht(ms); };
    fn.kaart = true; return scene(id, stem, fn);
  };

  await page.goto(BASIS + "/#/", { waitUntil: "load" });
  await page.waitForFunction(() => typeof CAT !== "undefined" && CAT.length > 0 && window.WS && WS.geladen && WS.rol === "beheer"
    && typeof BEOORDELING !== "undefined" && document.querySelector(".hero"), null, { timeout: 60000 });
  const bewaard = await page.evaluate(() => ({ b: localStorage.getItem("wsbeoordeling"), m: localStorage.getItem("wsbeoordeelmodus"), s: localStorage.getItem("wsseoauto") }));
  /* De twee flessen spelen de nieuwe flessen: vooraan bij Nieuw binnen; ze mogen nog niet beoordeeld zijn. */
  const klaar = await page.evaluate(([a, b]) => {
    bModus(false); try { localStorage.removeItem("wsseoauto"); } catch (e) {}
    const p = byId(a); if (!p) return "fles ontbreekt";
    p.isNew = true; const i = P.indexOf(p); if (i >= 0) P.splice(i, 1);
    /* Niet bij Uitgelicht (de eerste vier leverbare), wel vooraan bij Nieuw binnen. */
    const uit = P.filter(x => !x.rare && x._voorraad !== false).slice(0, 4); P.splice(P.indexOf(uit[3]) + 1, 0, p);
    const it = BEOORDELING.items, voor = [a, b].map(id => it.find(x => x.k === "product" && x.pid === id));
    if (voor.some(x => !x || !x.assen)) return "niet in de beoordeelrij of zonder profiel";
    if (voor.some(x => BSLT[x.id])) return "al beoordeeld";
    render(); return "";
  }, [NIEUW, TWEEDE]);
  if (klaar) throw new Error("voorbereiding: " + klaar);
  Object.assign(TITEL, await page.evaluate(ids => Object.fromEntries(ids.map(id => [id, byId(id).name])), [NIEUW, TWEEDE]));
  await wacht(1500);
  const kaartVan = id => page.locator(".nfkaart").filter({ has: page.locator(`a[href="#/product/${id}"]`) }).first();
  const seoStaat = (id, k) => page.waitForFunction(([id, k]) => typeof vbSeoStaat === "function" && vbSeoStaat(id, "product:" + id).k === k, [id, k], { timeout: 15000 });

  await kaartScene("B0", `<div><h1>Een nieuwe fles klaarzetten</h1><p>Van Lightspeed naar de site:<br>de tekst wordt vanzelf geschreven, jij kijkt één keer na.</p></div>`,
    "In deze video zie je hoe een nieuwe fles op de site komt, en hoe je hem één keer nakijkt.");

  await kaartScene("B1", `<div><h1>Stap 1: Lightspeed</h1><p>Je zet de nieuwe fles in Lightspeed, zoals altijd.<br>De site leest hem daar vanzelf uit.</p></div>`,
    "Je zet een nieuwe fles zoals altijd in Lightspeed. De site leest hem daar vanzelf uit. Je hoeft niets over te typen.");

  await scene("B2", "Na de volgende sync staat de fles op de site, bij Nieuw binnen.", async () => {
    await beweeg(B / 2, 400);
    const kop = page.locator("h2").filter({ hasText: "Nieuw binnen" }).first();
    await scrolNaar(kop, "start", 1400);
    const kaart = page.locator("section").filter({ has: kop }).locator(".pcard").filter({ hasText: "Balcones Texas Rye Eclipse" }).first();
    await wijs(kaart, 2400);
  });

  await scene("B3", "Ga in het beheer naar Nieuwe flessen. Daar staat elke fles die sinds zes december in Lightspeed is aangemaakt. Zodra je de lijst opent, schrijft het beheer vanzelf een titel en een korte omschrijving voor Google. Elke tekst gaat eerst langs vaste controles.", async () => {
    await naar("#/admin/start", 900); await boven(300);
    await klik(page.locator("a, button").filter({ hasText: /^Nieuwe flessen$/ }).first(), 1200);
    await page.waitForFunction(() => location.hash === "#/admin/nieuw" && document.querySelector(".nfkaart"), null, { timeout: 15000 });
    await wijs(page.locator(".bfilters").first(), 1400);
    await page.waitForFunction(id => typeof vbSeoStaat === "function" && vbSeoStaat(id, "product:" + id).k === "wacht", NIEUW, { timeout: 20000 });
    await wacht(500);
    await wijs(kaartVan(NIEUW).locator(".pblok").filter({ hasText: "Tekst voor Google" }).first(), 2200);
  });

  await scene("B4", "Per fles staat alles op één kaart: de omschrijving, het smaakprofiel met de woorden uit de proefnotities, de tekst voor Google, en waar het vandaan komt.", async () => {
    const k = kaartVan(NIEUW);
    await scrolNaar(k, "start", 1200);
    for (const t of ["Omschrijving", "Smaakprofiel", "Tekst voor Google", "Waar dit vandaan komt"]) {
      const blok = k.locator(".pblok").filter({ hasText: t }).first();
      if (await blok.count()) await wijs(blok, 1500);
    }
  });

  await scene("B5", "Klopt alles? Klik dan op Alles klopt. Je akkoord wordt meteen opgeslagen, en de fles gaat naar Klaar.", async () => {
    const k = kaartVan(NIEUW);
    await klik(k.locator("button").filter({ hasText: /^Alles klopt/ }).first(), 1400);
    await seoStaat(NIEUW, "ok");
    await boven(700);
    await wijs(page.locator(".bfilters").first(), 2000);
  });

  await scene("B6", "Klopt iets niet, stel dan alleen dat blok bij. Bij deze fles is kruidig geschat. Proef je meer kruid, klik dan op het juiste bolletje. Omdat het profiel verandert, wordt de tekst voor Google vanzelf opnieuw geschreven.", async () => {
    const k = kaartVan(TWEEDE);
    const as = k.locator(".pas").nth(3);
    await wijs(as, 2200);
    await klik(as.locator(".pbol b").nth(3), 900);
    await seoStaat(TWEEDE, "opnieuw");
    await wacht(300);
    await wijs(k.locator(".pblok").filter({ hasText: "Tekst voor Google" }).first(), 2400);
  });

  await scene("B7", "De nieuwe tekst komt terug op de kaart. Lees hem na en klik op Alles klopt. Je bijgestelde profiel blijft staan.", async () => {
    await seoStaat(TWEEDE, "wacht");
    await wacht(400);
    const k = kaartVan(TWEEDE);
    await wijs(k.locator(".pblok").filter({ hasText: "Tekst voor Google" }).first(), 2600);
    await klik(k.locator("button").filter({ hasText: /^Alles klopt/ }).first(), 1400);
    await seoStaat(TWEEDE, "ok");
    await boven(700);
    await wijs(page.locator(".bfilters").first(), 1600);
  });

  await scene("B8", "Dezelfde kaart staat ook op de productpagina. Kies bij een fles Bekijk op de site, en je beoordeelt hem daar, met de pagina erbij.", async () => {
    await klik(page.locator(".bfilters button").filter({ hasText: "Klaar" }).first(), 1200);
    await klik(kaartVan(NIEUW).locator(`a[href="#/product/${NIEUW}"]`).first(), 1500);
    await page.waitForFunction(id => location.hash === "#/product/" + id && document.querySelector(".bpaneel .passen"), NIEUW, { timeout: 10000 });
    await wacht(400);
    await wijs(page.locator(".bpaneel").first(), 2600);
  });

  await scene("B9", "Zet Beoordelen uit, en je ziet de fles zoals de bezoeker hem ziet: met het smaakprofiel, en met flessen die erop lijken.", async () => {
    await klik(page.locator(".bpaneel button").filter({ hasText: "Uitzetten" }).first(), 900);
    await naar("#/product/" + NIEUW, 1400); await boven(400);
    await scrolNaar(page.locator("h3").filter({ hasText: "Smaakprofiel" }).first(), "center", 1800);
    await scrolNaar(page.locator("h2").filter({ hasText: /Vergelijkbare|Meer van/ }).first(), "start", 2000);
  });

  await scene("B10", "Komen er in één keer veel flessen bij, zoals bij de catalogusronde van december? Die vind je ook in Beoordelen, met het filter Nieuw of aangevuld in december. Ze hebben een groen label.", async () => {
    await naar("#/admin/beoordeel", 1200); await boven(300);
    const f = page.locator(".bfilters button").filter({ hasText: "Nieuw of aangevuld in december" }).first();
    await scrolNaar(page.locator(".bfilters").first(), "center", 1600);
    await klik(f, 1200);
    if (await page.evaluate(() => BFILTER !== "upd")) { await page.evaluate(() => bFilter("upd")); await wacht(800); }
    await wijs(page.locator(".bfilters").first(), 1200);
    await wijs(page.locator(".bupd").first(), 2400);
  });

  await kaartScene("B11", `<div><h1>Kort gezegd</h1><p>Nieuwe fles in Lightspeed. De tekst voor Google wordt vanzelf geschreven.<br>Jij kijkt alles na op één kaart. Klaar.</p></div>`,
    "Nieuwe fles in Lightspeed. De tekst voor Google wordt vanzelf geschreven. Jij kijkt alles na op één kaart. Klaar.", 1500);

  /* Browseropslag van het profiel terugzetten zoals hij was. */
  await page.evaluate(o => { const zet = (k, v) => v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v);
    zet("wsbeoordeling", o.b); zet("wsbeoordeelmodus", o.m); zet("wsseoauto", o.s); }, bewaard);
  const video = page.video();
  await ctx.close();
  if (afbreken) { console.error("AFGEBROKEN: " + afbreken); process.exit(2); }

  const webm = path.join(UIT, "video-b.webm");
  fs.renameSync(await video.path(), webm);
  const tc = ms => { const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, r = ms % 1000;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(r).padStart(3, "0")}`; };
  let n = 0, srt = "";
  for (const t of tijden) {
    const zinnen = t.stem.match(/[^.!?]+[.!?]*/g).map(z => z.trim()).filter(Boolean);
    const woorden = zinnen.reduce((s, z) => s + z.split(/\s+/).length, 0);
    let a = t.start;
    for (const z of zinnen) { const e = a + (t.eind - t.start) * z.split(/\s+/).length / woorden; srt += `${++n}\n${tc(Math.round(a))} --> ${tc(Math.round(e))}\n${z}\n\n`; a = e; }
  }
  fs.writeFileSync(path.join(UIT, "video-b.srt"), srt);
  fs.writeFileSync(path.join(UIT, "video-b-tijden.json"), JSON.stringify(tijden, null, 1));
  try {
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", webm, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", path.join(UIT, "video-b.mp4")]);
    console.log("mp4 gemaakt");
  } catch (e) { console.log("geen ffmpeg: alleen webm"); }
  console.log("nagebootst:", log.nagebootst.length ? log.nagebootst.join(" | ") : "geen");
  console.log(`inlog ververst bij het testproject: ${log.auth || 0} keer`);
  console.log(`doorgelaten schrijfverzoeken: ${log.doorgelaten.length}${log.doorgelaten.length ? " → " + log.doorgelaten.join(" | ") : ""}`);
  console.log(`klaar: ${((Date.now() - t0) / 1000).toFixed(0)} s → ${UIT}`);
})().catch(e => { console.error(e); process.exit(1); });
