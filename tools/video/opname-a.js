/* Opnamescript video A — "Een actie maken" (intern, voor Jack).
   Draaiboek: Draaiboek handleidingvideo's.md, video A en "Opnamewijze A en B".

   Vooraf (eenmalig): node tools/testsite.js  en  node tools/video/inlog-ab.js  (John logt zelf in).
   Gebruik:  node tools/video/opname-a.js [--ingebrand]

   Werkt op de lokale testsite (http://localhost:8768, Supabase whiskysite-test) met de sessie uit
   opnames/profiel-ab. Er wordt NIETS weggeschreven:
   - de lijst met acties is nagebootst (drie nette voorbeeldacties i.p.v. de testacties);
   - opslaan krijgt een nagebootst antwoord en de nieuwe actie komt alleen in die nagebootste lijst;
   - ws-acties (prijsactie) is nagebootst: het voorbeeld rekent met de catalogusprijzen volgens dezelfde
     regel als de functie (het testproject heeft alleen 20 testflessen met nepprijzen), en "in Lightspeed
     zetten" schrijft niets: het antwoord en de prijsrijen bestaan alleen in deze opname;
   - elk ander verzoek dat geen GET is, wordt beantwoord zonder door te gaan (behalve het verversen
     van de inlog bij het testproject); een verzoek naar het productieproject breekt de opname af.
   Aan het eind meldt het script hoeveel schrijfverzoeken zijn doorgelaten: dat moet 0 zijn.

   Uitvoer in opnames/ (buiten git): video-a.webm/.mp4, video-a.srt, video-a-tijden.json, video-a-schermen/.
   Stem: opnames/stem-a/<scene>.mp3; is die er, dan duurt de scène even lang als de stem. */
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
const SCHERM = path.join(UIT, "video-a-schermen");
const STEM = path.join(UIT, "stem-a");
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

/* Datums in Nederlandse tijd, gerekend vanaf de opnamedag. */
const dag = n => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date(Date.now() + n * 86400000));
const VAN = dag(0), TOT = dag(20);
/* Zes leverbare Ardnahoes van 70 cl, geplakt als (deel van de) productnaam. */
const PLAK = ["Ardnahoe Bholsa 0,70 ltr", "Ardnahoe Infinite Loch 0,70 ltr", "Ardnahoe 5 Years Old Inaugural Release",
  "Ardnahoe 5 Years Old Cask Strength 0,70", "Ardnahoe 5 Years Old Cask Strength Batch 2 0,70", "Ardnahoe Caraid Ileach PX Quarter Cask 0,70"];

/* Nagebootste acties: drie lopende voorbeeldacties, geen overlap met Ardnahoe, geen codes. */
const rij = (slug, titel, regel, knop, filter, plekken, van, tot) => ({ id: crypto.randomUUID(), slug, titel, regel, knop,
  code: null, code_pct: null, code_niet_op_aanbiedingen: true, voorwaarden: null, van, tot, plekken, selectie: "regel",
  regel_filter: filter, beeld_url: null, beeld_bron: null, beeld_rechten: null, markt: "ALLE", ingetrokken: false });
const ACTIES = [
  rij("bunnahabhain-dagen", "Bunnahabhain-dagen", "De ongeturfde kant van Islay, nu extra in de schijnwerpers.", "Bekijk de Bunnahabhains", "dist=Bunnahabhain", ["hoofd", "balk"], dag(-3), dag(11)),
  rij("glenfarclas-maand", "Glenfarclas-maand", "Familiebedrijf, sherryvaten, alle leeftijden.", "Bekijk", "dist=Glenfarclas", ["tegel"], dag(-6), dag(24)),
  rij("kilchoman-op-islay", "Kilchoman op Islay", "Boerderijdistilleerderij met eigen gerst.", "Bekijk", "dist=Kilchoman", ["tegel"], dag(-1), dag(40)),
];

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
  const lijst = ACTIES.slice();
  const log = { nagebootst: [], doorgelaten: [] };
  const producten = [], prijzen = [], PRIJS = {};
  let laatsteVb = [];
  /* Zelfde rekenregel als ws-acties: percentage op de van-prijs, naar boven afgerond op centen. */
  const reken = vb => (vb.flessen || []).map(f => {
    const nu = PRIJS[f.id]; const r = { id: f.id, variant: 0, product: 0, nu, oud: null, van_prijs: nu, actieprijs: null, pct: null, bron: "laagste prijs 30 dagen", fout: "", let: "" };
    if (!(nu > 0)) { r.fout = "geen prijs in de winkel"; return r; }
    if (f.prijs != null) r.actieprijs = Math.round(f.prijs * 100) / 100;
    else if (vb.pct != null && vb.pct > 0) r.actieprijs = Math.ceil(nu * (1 - vb.pct / 100) * 100 - 1e-6) / 100;
    if (r.actieprijs == null) { r.fout = "geen percentage en geen vaste prijs"; return r; }
    r.pct = Math.round((1 - r.actieprijs / nu) * 1000) / 10;
    if (r.actieprijs >= nu) r.fout = "actieprijs is niet lager dan de van-prijs " + nu.toFixed(2);
    else if (r.pct > 25.001) r.fout = r.pct.toFixed(1) + "% korting; maximaal 25% (Alcoholwet art. 2a)";
    return r; });
  let afbreken = "";
  await ctx.route(/supabase\.co/, async route => {
    const r = route.request(), u = new URL(r.url()), m = r.method();
    if (u.host === PROD) { afbreken = `verzoek naar het productieproject: ${m} ${u.pathname}`; return route.abort(); }
    const json = (status, body, headers = {}) => route.fulfill({ status, contentType: "application/json", headers, body: JSON.stringify(body) });
    if (/\/rest\/v1\/ws_acties/.test(u.pathname)) {
      if (m === "GET") return json(200, lijst.slice().sort((a, b) => (a.van < b.van ? 1 : -1)));
      if (m === "POST") {
        const nieuw = Object.assign({ id: crypto.randomUUID() }, JSON.parse(r.postData() || "{}"));
        lijst.push(nieuw); log.nagebootst.push(`insert ws_acties “${nieuw.titel}”`);
        return json(201, { id: nieuw.id });
      }
    }
    if (/\/rest\/v1\/ws_actie_producten/.test(u.pathname)) {
      if (m === "GET") return json(200, producten);
      if (m === "POST") { const b = [].concat(JSON.parse(r.postData() || "[]")); producten.push(...b); log.nagebootst.push(`insert ws_actie_producten (${b.length})`); return json(201, []); }
    }
    if (/\/rest\/v1\/ws_actie_prijzen/.test(u.pathname) && m === "GET") return json(200, prijzen);
    if (/\/functions\/v1\/ws-acties/.test(u.pathname) && m === "POST") {
      const body = JSON.parse(r.postData() || "{}");
      if (body.voorbeeld) { laatsteVb = reken(body.voorbeeld); log.nagebootst.push("ws-acties voorbeeld"); return json(200, { status: "ok", regels: laatsteVb, aan: true }); }
      if (body.actie) {
        const goed = laatsteVb.filter(x => !x.fout);
        for (const x of goed) prijzen.push({ actie_id: body.actie, product_id: x.id, variant_ls_id: 0, van_prijs: x.van_prijs, actieprijs: x.actieprijs, korting_pct: x.pct, status: "gezet", prijs_voor: x.nu, oud_voor: null });
        log.nagebootst.push(`ws-acties zetten (${goed.length} prijzen, alleen in de opname)`);
        return json(200, { status: "ok", uitkomst: [{ gezet: goed.length, bijgewerkt: 0, terug: 0, afwijking: 0, overgeslagen: [], tag: "" }], stappen: [] });
      }
    }
    if (m === "GET" || m === "HEAD" || m === "OPTIONS") return route.continue();
    if (u.host === TEST && /\/auth\/v1\/(token|user)/.test(u.pathname)) { log.auth = (log.auth || 0) + 1; return route.continue(); } /* inlog verversen, geen gegevens */
    log.nagebootst.push(`${m} ${u.pathname}`);
    return json(200, []);
  });
  /* Wat de route niet heeft afgevangen en toch schrijft (bv. een andere host), telt als doorgelaten. */
  ctx.on("request", r => { const m = r.method(), u = r.url();
    if (["GET", "HEAD", "OPTIONS"].includes(m) || /supabase\.co/.test(u) || u.startsWith(BASIS)) return;
    log.doorgelaten.push(m + " " + u); });

  await ctx.addInitScript(OVERLAY);
  await ctx.addInitScript(`window.__ingebrand=${INGEBRAND};`);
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
    && typeof AC !== "undefined" && AC.geladen && document.querySelector(".hero"), null, { timeout: 60000 });
  await page.evaluate(() => typeof render === "function" && render());
  await wacht(1500);

  /* Catalogusprijzen van de geplakte flessen, voor het nagebootste voorbeeld. */
  Object.assign(PRIJS, await page.evaluate(namen => { const o = {};
    namen.forEach(n => { const q = n.toLowerCase(); const p = CAT.find(x => x.name.toLowerCase().indexOf(q) >= 0); if (p) o[String(p.id)] = +p.price; });
    return o; }, PLAK));
  if (Object.keys(PRIJS).length !== PLAK.length) console.warn("! niet alle flessen gevonden:", PRIJS);

  await kaartScene("A0", `<div><h1>Een actie maken</h1><p>Flessen, plek, tekst, foto en prijs kiezen,<br>en zien wat de controle doet.</p></div>`,
    "In deze video zet je zelf een actie klaar, met een actieprijs die de site in Lightspeed zet. En je ziet wat de controle doet voordat hij live gaat.");

  await scene("A1", "Acties zie je op drie plekken: de balk bovenaan, de grote hoofdactie en de tegels.", async () => {
    await beweeg(B / 2, 300);
    const balk = page.locator(".abalk").first();
    if (await balk.count()) await wijs(balk, 1500);
    await scrolNaar(page.locator("h2").filter({ hasText: "Nu in actie" }).first(), "start", 1300);
    await wijs(page.locator(".ahoofd").first(), 1500);
    await wijs(page.locator(".atiles").first(), 1500);
  });

  await scene("A2", "Hier, in het beheer onder Acties en banners, staan alle acties. Op de tijdlijn zie je wat de komende negentig dagen loopt. Een actie gaat op zijn datum vanzelf aan en uit.", async () => {
    await naar("#/admin/acties", 1300); await boven(300);
    await wijs(page.locator(".atijd").first(), 2200);
    await wijs(page.locator(".atable").first(), 1800);
  });

  await scene("A3", "Klik op Nieuwe actie.", async () => {
    await klik(knop("+ Nieuwe actie"), 1000);
  });

  await scene("A4", "Geef de actie een naam. Die staat zo op de site. Daaronder een korte zin, en de tekst op de knop.", async () => {
    await typ(veld("bv. Lagavulin-weken"), "Ardnahoe-weken");
    await typ(veld("korte zin, max. 200 tekens"), "De jongste distilleerderij van Islay, alle flessen bij elkaar.");
    await typ(veld("bv. Bekijk de Lagavulins"), "Bekijk de Ardnahoes", true);
  });

  await scene("A5", "Kies de looptijd. Deze actie begint vandaag. Ligt de begindatum later, dan wordt hij ingepland, en gaan de prijzen pas op die dag in Lightspeed.", async () => {
    for (const [i, d] of [[0, VAN], [1, TOT]]) {
      const inp = page.locator('.aform input[type="date"]').nth(i);
      await klik(inp, 200); await inp.fill(d); await wacht(700);
    }
  });

  await scene("A6", "Kies waar de actie komt. Voor een hoofdactie of tegel heb je minstens drie leverbare flessen nodig.", async () => {
    await klik(page.locator(".aslots label").filter({ hasText: "Hoofdactie" }).first(), 900);
    await wijs(page.locator(".aslots").first(), 1200);
  });

  await scene("A7", "Kies de flessen. Voor een actieprijs gebruik je een vaste lijst. Plak productnamen of Lightspeed-nummers, of voeg flessen toe vanuit de collectie. Een regel, zoals alle Ardnahoe, groeit vanzelf mee, maar kan geen actieprijs krijgen.", async () => {
    const plak = page.locator("#acPlakVeld");
    await klik(plak, 300); await plak.fill(PLAK.join("\n")); await wacht(900);
    await klik(page.locator(".aform button").filter({ hasText: "Toevoegen" }).first(), 1000);
    await wijs(page.locator(".aplijst").first(), 2000);
  });

  await scene("A8", "Vink Prijsactie aan en vul het percentage in. Op de begindatum zet de site de actieprijs in Lightspeed, met de oude prijs doorgestreept. Na de einddatum zet hij de prijs vanzelf terug.", async () => {
    const blok = () => page.locator(".aveld").filter({ hasText: "Prijs in Lightspeed" }).first();
    await klik(blok().locator('input[type="checkbox"]').first(), 900);
    await typ(blok().locator('input[placeholder="%"]').first(), "15");
    await page.waitForFunction(() => AC.edit && AC.edit.prijsactie && AC.edit.prijs_pct === 15, null, { timeout: 5000 });
    await wijs(blok(), 2200);
  });

  await scene("A9", "Wil je voor één fles een andere prijs, vul die dan bij die fles in. Die gaat voor het percentage.", async () => {
    const r = page.locator(".aplijst > div").filter({ hasText: "Caraid Ileach PX" }).first();
    await r.evaluate(e => { e.parentElement.scrollTop = e.parentElement.scrollHeight; }); await wacht(300);
    await r.evaluate(e => e.scrollIntoView({ block: "center" })); await wacht(500);
    await typ(r.locator('input[placeholder="vaste prijs"]').first(), "99");
    await page.waitForFunction(() => AC.edit && AC.edit.prijsactie && Object.values(AC.edit._prijs).includes(99), null, { timeout: 5000 });
    await wijs(r, 1500);
  });

  await scene("A10", "Een kortingscode kun je hier tonen, met het percentage. Die code maak je nog zelf in Lightspeed. Dat gaat niet vanzelf.", async () => {
    await wijs(page.locator(".aveld").filter({ hasText: "Kortingscode" }).first(), 2200);
  });

  await scene("A11", "Kies een foto. Standaard is dat een productfoto uit de actie. Je kunt ook een gidsfoto kiezen, of een eigen foto met bron en rechten erbij.", async () => {
    const sel = page.locator(".aveld").filter({ hasText: /^Foto/ }).locator("select").first();
    await klik(sel, 300);
    const waarde = await sel.locator("option").filter({ hasText: "Islay" }).first().getAttribute("value");
    await sel.selectOption(waarde); await wacht(1200);
    if (!(await page.evaluate(() => AC.edit && AC.edit.prijsactie))) throw new Error("prijsactie staat uit");
  });

  await scene("A12", "Rechts zie je meteen hoe de bezoeker het ziet.", async () => {
    await wijs(page.locator(".avoorbeeld").first(), 2400);
  });

  await scene("A13", "Klik op Controleren. Per fles zie je nu de prijs van nu, de van-prijs en de actieprijs. De van-prijs is de laagste prijs van de afgelopen dertig dagen. De site kijkt ook of geen fles boven de vijfentwintig procent korting uitkomt, zoals de Alcoholwet vraagt.", async () => {
    await klik(knop("Controleren"), 400);
    await page.waitForFunction(() => AC.ctrl && !AC.ctrlBezig, null, { timeout: 30000 });
    await wacht(600);
    await wijs(page.locator(".aplijst").first(), 3200);
    await wijs(page.locator(".awaar").last(), 2200);
  });

  await scene("A14", "Rood blokkeert het opslaan tot je het hebt opgelost. Hier komt dat door dertig procent korting: meer dan de Alcoholwet toestaat. Een gele melding is alleen een waarschuwing. Dan mag je wel door.", async () => {
    const pct = page.locator(".aveld").filter({ hasText: "Prijs in Lightspeed" }).locator('input[placeholder="%"]').first();
    await typ(pct, "30", true);
    await klik(knop("Controleren"), 400);
    await page.waitForFunction(() => AC.ctrl && !AC.ctrlBezig, null, { timeout: 30000 });
    await wacht(500);
    await wijs(page.locator(".awaar.rood").first(), 2200);
  });

  await scene("A15", "Zet het percentage terug op vijftien, controleer opnieuw, en klik op Opslaan en live zetten. De site zet de prijzen meteen in Lightspeed.", async () => {
    const pct = page.locator(".aveld").filter({ hasText: "Prijs in Lightspeed" }).locator('input[placeholder="%"]').first();
    await typ(pct, "15", true);
    await klik(knop("Controleren"), 400);
    await page.waitForFunction(() => AC.ctrl && !AC.ctrlBezig && !AC.ctrl.blok.length, null, { timeout: 30000 });
    await wacht(500);
    await klik(knop("Opslaan en live zetten"), 2200);
  });

  await scene("A16", "In het overzicht zie je hoeveel prijzen in Lightspeed staan. In Lightspeed krijgen de flessen een tijdelijke tag met de naam en de einddatum, zodat je daar ziet waarom de prijs anders is. Met Prijzen bijwerken zet je alles opnieuw gelijk. Intrekken zet de prijzen meteen terug.", async () => {
    await page.waitForFunction(() => !AC.edit && AC.lijst.some(a => a.slug === "ardnahoe-weken" && acPrijsStaat(a.id).gezet > 0), null, { timeout: 15000 });
    await wacht(600);
    const r = page.locator(".atable tr").filter({ hasText: "Ardnahoe-weken" }).first();
    await wijs(r, 2400);
    for (const t of ["Prijzen bijwerken", "Intrekken"]) { const m = await midden(r.locator("button").filter({ hasText: t }).first()); if (m) { await beweeg(m.x, m.y, 16); await wacht(900); } }
  });

  await scene("A17", "Op de actiepagina en bij elke fles ziet de bezoeker de actieprijs, met de van-prijs doorgestreept.", async () => {
    await naar("#/actie/ardnahoe-weken", 1600);
    await scrolBy(520, 1500); await scrolBy(420, 1300); await boven(700);
  });

  await kaartScene("A18", `<div><h1>Kort gezegd</h1><p>Prijsactie aan: de site zet de prijs in Lightspeed, en na afloop weer terug.<br>Een kortingscode maak je nog zelf in Lightspeed.</p></div>`,
    "Prijsactie aan: de site zet de prijs in Lightspeed, en na afloop weer terug. Een kortingscode maak je nog zelf in Lightspeed.", 1500);

  const video = page.video();
  await ctx.close();
  if (afbreken) { console.error("AFGEBROKEN: " + afbreken); process.exit(2); }

  const webm = path.join(UIT, "video-a.webm");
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
  fs.writeFileSync(path.join(UIT, "video-a.srt"), srt);
  fs.writeFileSync(path.join(UIT, "video-a-tijden.json"), JSON.stringify(tijden, null, 1));
  try {
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", webm, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", path.join(UIT, "video-a.mp4")]);
    console.log("mp4 gemaakt");
  } catch (e) { console.log("geen ffmpeg: alleen webm"); }
  console.log("nagebootst:", log.nagebootst.length ? log.nagebootst.join(" | ") : "geen");
  console.log(`inlog ververst bij het testproject: ${log.auth || 0} keer`);
  console.log(`doorgelaten schrijfverzoeken: ${log.doorgelaten.length}${log.doorgelaten.length ? " → " + log.doorgelaten.join(" | ") : ""}`);
  console.log(`klaar: ${((Date.now() - t0) / 1000).toFixed(0)} s → ${UIT}`);
})().catch(e => { console.error(e); process.exit(1); });
