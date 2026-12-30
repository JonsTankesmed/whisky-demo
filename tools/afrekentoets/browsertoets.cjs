// Browsertoets van het inlogscherm bij het afrekenen, met nagebootste Supabase. Niets gaat naar buiten.
//   node tools/afrekentoets/browsertoets.cjs     (vraagt Playwright; start zelf tools/testsite.js op een eigen poort)
const { chromium } = require("playwright"), { spawn } = require("child_process"), path = require("path"), assert = require("assert");
const PORT = 8799, BASIS = "http://localhost:" + PORT, FOTO = process.env.FOTO;
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const over = Math.floor(Date.now() / 1000) + 3600;
const ID = { "tester@toets.invalid": "00000000-0000-4000-8000-00000000000a", "vreemd@toets.invalid": "00000000-0000-4000-8000-00000000000c" };
const jwt = (id) => `${b64({ alg: "HS256" })}.${b64({ sub: id, exp: over })}.${b64("x")}`;
const kop = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" };
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, "..", "testsite.js")], { env: { ...process.env, PORT }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((r) => srv.stdout.once("data", r));
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1200, height: 900 } });
  const naar = [], fouten = []; let verlopen = false;
  pg.setDefaultTimeout(6000); pg.on("pageerror", (e) => fouten.push(e.message));
  try {
    await pg.route((u) => u.origin !== BASIS, async (rt) => {
      const q = rt.request(), u = new URL(q.url()), js = (x, status = 200) => rt.fulfill({ status, headers: kop, contentType: "application/json", body: JSON.stringify(x) });
      if (!u.hostname.endsWith("supabase.co")) return rt.abort();
      if (q.method() === "OPTIONS") return rt.fulfill({ status: 200, headers: kop });
      if (u.pathname === "/auth/v1/token") { const d = q.postDataJSON(), id = ID[d.email];
        if (!id || d.password !== "goed") return js({ error_code: "invalid_credentials", msg: "x" }, 400);
        return js({ access_token: jwt(id), token_type: "bearer", expires_in: 3600, expires_at: over, refresh_token: "r", user: { id, email: d.email, aud: "authenticated" } }); }
      if (u.pathname === "/auth/v1/logout") return rt.fulfill({ status: 204, headers: kop });
      if (u.pathname === "/functions/v1/ws-mand") return js({ producten: { 1: { variant: 5, prijs: 10, te_koop: true } } });
      if (u.pathname === "/functions/v1/ws-afrekenen") { const a = q.headers().authorization || ""; naar.push(a);
        if (verlopen) return js({ fout: "Log in om te bestellen.", code: "login" }, 401);
        if (a === "Bearer " + jwt(ID["vreemd@toets.invalid"])) return js({ fout: "Dit account mag niet.", code: "geen_tester" }, 403);
        return js({ checkout: 1, token: "t", verzend: [{ id: "v", titel: "Testbezorging", omschrijving: "", prijs: 0 }], betaal: [], bedragen: {} }); }
      return js([]);
    });
    const ga = async () => { await pg.goto(BASIS + "/index.html#/afrekenen"); };
    const tekst = () => pg.locator("body").innerText();
    const log = async (m, w) => { await pg.fill("#afmail", m); await pg.fill("#afww", w); await pg.click('form button:has-text("Inloggen")'); };
    await ga();
    // De demo-poort en de leeftijdspoort horen niet bij deze toets en liggen eroverheen.
    await pg.addStyleTag({ content: ".gate{display:none!important}" });
    await pg.evaluate(() => { WM.items = [{ id: "1", n: 1, titel: "Toetsfles", naam: "Toetsfles", prijs: 10, img: "" }]; WM.live = { 1: { variant: 5, prijs: 10, voorraad: 9 } }; wmBewaar(); render(); });
    await pg.waitForSelector("#afmail"); assert.match(await tekst(), /Log in om te bestellen/); assert.ok(!/Verder naar bezorging/i.test(await tekst()));
    if (FOTO) await pg.screenshot({ path: FOTO + "/login.png" });
    console.log("goed  zonder login: inlogscherm, geen formulier");
    await pg.fill("#afww", "half"); await pg.evaluate(() => render()); await pg.waitForFunction(() => document.getElementById("afww").value === "half");
    console.log("goed  opnieuw tekenen tijdens het typen wist het wachtwoord niet");
    await log("tester@toets.invalid", "fout"); await pg.waitForSelector('[role=alert]:has-text("Inloggen mislukt")');
    assert.equal(await pg.inputValue("#afmail"), "tester@toets.invalid"); console.log("goed  verkeerd wachtwoord: melding, adres blijft staan");
    await log("tester@toets.invalid", "goed"); await pg.waitForSelector("text=Ingelogd als tester@toets.invalid");
    if (FOTO) await pg.screenshot({ path: FOTO + "/in.png" });
    const vul = () => pg.evaluate(() => { WM.live = { 1: { variant: 5, prijs: 10, voorraad: 9 } }; Object.assign(AF.g, { voornaam: "Test", achternaam: "Klant", mail: "testklant@example.com", tel: "071-5236054", straat: "Rosmolen", huisnummer: "32", nr: "32", postcode: "2317 SK", plaats: "Leiden", land: "NL" }); AF.leeftijd = true; afNaar(2); });
    await vul(); await pg.waitForSelector("text=Testbezorging");
    assert.equal(naar.at(-1), "Bearer " + jwt(ID["tester@toets.invalid"])); console.log("goed  ingelogd: verzoek draagt het login-token, bezorgopties komen");
    verlopen = true; await pg.evaluate(() => { AF.bez = "v"; afNaar(3); }); await pg.waitForSelector("text=Je login is verlopen"); verlopen = false;
    console.log("goed  verlopen login: opnieuw inloggen");
    await log("vreemd@toets.invalid", "goed"); await pg.waitForSelector("text=Ingelogd als vreemd@toets.invalid");
    assert.equal(await pg.evaluate(() => AF.g.voornaam || ""), ""); console.log("goed  ander account ziet de gegevens van het vorige niet");
    await vul(); await pg.waitForSelector("text=Dit account kan niet bestellen"); console.log("goed  account zonder testrecht: duidelijke melding");
    await pg.click("text=Uitloggen"); await pg.waitForSelector("#afmail"); assert.equal(await pg.evaluate(() => WM.items.length), 1); console.log("goed  uitloggen: inlogscherm, mandje blijft");
    const n = naar.length; await pg.evaluate(() => afApi("start", {}).catch(() => {})); assert.equal(naar.length, n); console.log("goed  zonder login gaat er geen verzoek weg");
    // De demo zelf: geen inlog, blijft een voorbeeld.
    await pg.evaluate(() => { AF_LIVE = false; render(); }); assert.match(await tekst(), /Voorbeeld\./); assert.equal(await pg.locator("#afmail").count(), 0); console.log("goed  demo blijft een voorbeeld zonder inlog");
    assert.deepEqual(fouten, []); console.log("ALLE TOETSEN GOED");
  } catch (e) { console.log("FOUT", e.message, fouten, (await pg.locator("body").innerText()).slice(0, 900)); process.exitCode = 1; }
  await br.close(); srv.kill();
})();
