/* Eenmalig inloggen voor de opnames van video A en B. John draait dit zelf.
   Opent een zichtbaar venster op de lokale testsite (http://localhost:8768, Supabase whiskysite-test).
   Log daar in het beheer in; het venster sluit vanzelf zodra de sessie er is.
   De sessie blijft in opnames/profiel-ab/ (staat in .git/info/exclude) en de opnamescripts
   gebruiken dat profiel. Er gaat geen wachtwoord door dit script.

   Eerst de testsite starten:  node tools/testsite.js
   Dan:                        node tools/video/inlog-ab.js */
const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");

const BASIS = "http://localhost:8768";
const PROFIEL = path.resolve(__dirname, "../../opnames/profiel-ab");

function chromePad() {
  const map = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
  try {
    if (fs.existsSync(chromium.executablePath())) return undefined;
    const d = fs.readdirSync(map).filter(n => /^chromium-\d+$/.test(n)).sort((a, b) => +b.split("-")[1] - +a.split("-")[1]);
    for (const n of d) { const p = path.join(map, n, "chrome-win64", "chrome.exe"); if (fs.existsSync(p)) return p; }
  } catch (e) {}
  return undefined;
}

(async () => {
  fs.mkdirSync(PROFIEL, { recursive: true });
  const ctx = await chromium.launchPersistentContext(PROFIEL, { headless: false, executablePath: chromePad(),
    viewport: { width: 1400, height: 900 }, locale: "nl-NL" });
  await ctx.addInitScript(() => { try { localStorage.setItem("wsdemo", "1"); localStorage.setItem("wsadmin", "1"); } catch (e) {} });
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto(BASIS + "/#/admin", { waitUntil: "load" });
  console.log("Log in het venster in met je beheeraccount. Ik wacht maximaal 10 minuten.");
  await page.waitForFunction(() => window.WS && WS.gebruiker && WS.geladen && WS.rol, null, { timeout: 600000, polling: 1000 });
  const rol = await page.evaluate(() => WS.rol);
  console.log(`Ingelogd met rol "${rol}". Sessie bewaard in ${PROFIEL}`);
  if (rol !== "beheer") console.log("Let op: voor video A en B is de rol 'beheer' nodig.");
  await page.waitForTimeout(1500);
  await ctx.close();
})().catch(e => { console.error(e.message); process.exit(1); });
