// Browsertoets van de schakelaar AF_SCHAKELAAR op de demo zelf (niet de testsite). Nagebootste servers, niets gaat naar buiten.
//   node tools/afrekentoets/demotoets.cjs     (vraagt Playwright)
const { chromium } = require("playwright"), http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert");
const ROOT = path.resolve(__dirname, "../.."), PORT = 8798, BASIS = `http://localhost:${PORT}`, FOTO = process.env.FOTO;
const TEST = "xcudokrmlhumgwfrqrqe.supabase.co", DEMO = "fbtsezpjutzhvjodexpa.supabase.co";
const T = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css" };
let stand = "uit";
const srv = http.createServer((q, r) => { let p = decodeURIComponent(new URL(q.url, BASIS).pathname); if (p.endsWith("/")) p += "index.html";
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(f); if (p === "/afrekenen.js") { const t = b.toString("utf8"); const re = /var AF_SCHAKELAAR="(uit|proef|aan)";/; assert.match(t, re);
    b = t.replace(re, `var AF_SCHAKELAAR="${stand}";`); }
  r.writeHead(200, { "Content-Type": T[path.extname(f)] || "application/octet-stream", "Cache-Control": "no-store" }); r.end(b); });
const kop = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" };
const over = Math.floor(Date.now() / 1000) + 3600, b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const JWT = `${b64({ alg: "HS256" })}.${b64({ sub: "00000000-0000-4000-8000-00000000000a", exp: over })}.${b64("x")}`;
(async () => {
  await new Promise((r) => srv.listen(PORT, "127.0.0.1", r));
  const br = await chromium.launch(); let log = [], fouten = [], start = null, naarWinkel = [], uit = "";
  const open = async (s, zoek = "", ctx) => { stand = s; log = [];
    ctx = ctx || await br.newContext({ viewport: { width: 1200, height: 900 } }); const pg = await ctx.newPage(); pg.setDefaultTimeout(6000); pg.on("pageerror", (e) => fouten.push(e.message));
    await pg.route((u) => u.origin !== BASIS, (rt) => { const q = rt.request(), u = new URL(q.url()), js = (x, st = 200) => rt.fulfill({ status: st, headers: kop, contentType: "application/json", body: JSON.stringify(x) });
      if (/whiskysite/.test(u.hostname)) { naarWinkel.push(u.href); return rt.fulfill({ status: 200, contentType: "text/html", body: "winkel" }); }
      if (!u.hostname.endsWith("supabase.co")) return rt.abort();
      if (q.method() === "OPTIONS") return rt.fulfill({ status: 200, headers: kop });
      log.push(u.hostname + u.pathname + u.search);
      if (u.pathname === "/auth/v1/token") return js({ access_token: JWT, token_type: "bearer", expires_in: 3600, expires_at: over, refresh_token: "r", user: { id: "00000000-0000-4000-8000-00000000000a", email: "tester@toets.invalid", aud: "authenticated" } });
      if (u.pathname === "/auth/v1/logout") { uit = u.search; return rt.fulfill({ status: 204, headers: kop }); }
      if (u.pathname === "/functions/v1/ws-mand") return u.hostname === TEST ? js({ producten: { 1: { variant: 501, prijs: 12, te_koop: true }, 3: { variant: 503, prijs: 9, te_koop: false } } })
        : js({ producten: { 1: { variant: 901, prijs: 10, te_koop: true }, 2: { variant: 902, prijs: 20, te_koop: true }, 3: { variant: 903, prijs: 9, te_koop: true } } });
      if (u.pathname === "/functions/v1/ws-afrekenen") { const b = q.postDataJSON(); if (b.actie === "start") start = b;
        return js(b.actie === "start" ? { checkout: 1, token: "t", verzend: [{ id: "v", titel: "Testbezorging", omschrijving: "", prijs: 0 }], bedragen: { producten: 12, totaal: 12 } }
          : b.actie === "verzend" ? { betaal: [{ id: "p|m", titel: "Testbank", omschrijving: "", prijs: 0 }], bedragen: { producten: 12, totaal: 12 } } : b.actie === "betaal" ? { bedragen: { producten: 12, totaal: 12 } }
          : { order_id: 77, payment_url: "https://test-whiskysite.webshopapp.com/nl/payment/start/77/" }); }
      return js([]); });
    await pg.goto(`${BASIS}/index.html${zoek}#/winkelwagen`); await pg.addStyleTag({ content: ".gate{display:none!important}" });
    await pg.evaluate(() => { WM.items = [1, 2, 3].map((i) => ({ id: String(i), n: 1, naam: "Fles" + i, prijs: 10, img: "" })); wmBewaar(); render(); });
    return { pg, ctx, tekst: () => pg.locator("body").innerText() }; };
  const toets = async (naam, f) => { try { await f(); console.log("goed  " + naam); } catch (e) { console.log("FOUT  " + naam + "\n", e.message); process.exitCode = 1; } };
  const testlog = () => log.filter((x) => x.startsWith(TEST));
  await toets("uit: voorbeeld zoals altijd, geen contact met de testwinkel", async () => {
    for (const z of ["", "?testwinkel=1"]) { const { pg, ctx, tekst } = await open("uit", z); await pg.waitForSelector("text=of afrekenen in de winkelwagen van Whiskysite.nl");
      await pg.evaluate(() => { location.hash = "#/afrekenen"; }); await pg.waitForSelector("text=Zo ziet afrekenen op de eigen site eruit"); assert.match(await tekst(), /Je gegevens/);
      assert.equal(await pg.evaluate(() => AF_LIVE), false); assert.deepEqual(testlog(), []); await ctx.close(); }
  });
  await toets("proef: alleen in de browser met ?testwinkel=1, en weer uit te zetten", async () => {
    const a = await open("proef"); assert.equal(await a.pg.evaluate(() => AF_LIVE), false); assert.deepEqual(testlog(), []); await a.ctx.close();
    const b = await open("proef", "?testwinkel=1"); assert.equal(await b.pg.evaluate(() => AF_DEMO), true);
    const c = await open("proef", "", b.ctx); assert.equal(await c.pg.evaluate(() => AF_DEMO), true);
    const d = await open("proef", "?testwinkel=0", b.ctx); assert.equal(await d.pg.evaluate(() => AF_DEMO), false); await b.ctx.close();
  });
  await toets("aan: hele bestelling gaat naar de testwinkel, nooit naar de echte", async () => {
    naarWinkel = []; const { pg, ctx, tekst } = await open("aan"); await pg.waitForSelector("text=niet in de testwinkel"); await pg.waitForSelector("text=uitverkocht in de testwinkel");
    assert.ok(!/winkelwagen van Whiskysite\.nl|zelf toevoegen/.test(await tekst())); await pg.evaluate(() => wmAfrekenen()); assert.equal(await pg.evaluate(() => WM.bezig), false);
    if (FOTO) await pg.screenshot({ path: FOTO + "/mand.png" });
    await pg.click("text=Afrekenen →"); await pg.waitForSelector("#afmail"); await pg.fill("#afmail", "tester@toets.invalid"); await pg.fill("#afww", "x"); await pg.click('form button:has-text("Inloggen")');
    await pg.waitForSelector("text=Niet alles is te bestellen"); if (FOTO) await pg.screenshot({ path: FOTO + "/niet.png" });
    await pg.click("text=Haal ze eruit en ga verder"); await pg.click("text=Vul een testpersoon in"); if (FOTO) await pg.screenshot({ path: FOTO + "/gegevens.png" });
    assert.match(await tekst(), /andere prijs dan de demo/);
    await pg.click("text=Verder naar bezorging"); await pg.waitForSelector("text=Je moet 18 jaar"); assert.equal(start, null);
    await pg.click("text=Ik ben 18 jaar of ouder. >> nth=-1"); await pg.click("text=Verder naar bezorging"); await pg.click("text=Testbezorging");
    assert.deepEqual(start.regels, [{ variant: 501, aantal: 1 }]); assert.equal(start.adres.straat, "Rosmolen");
    await pg.click("text=Verder naar betalen"); await pg.click("text=Testbank"); await pg.click("text=Naar het overzicht"); await pg.click("text=Ik ga akkoord"); await pg.click("text=Bestellen en betalen");
    await pg.waitForURL(/test-whiskysite/); assert.ok(naarWinkel.length && naarWinkel.every((u) => u.startsWith("https://test-whiskysite.webshopapp.com/nl/?ws_terug=")), naarWinkel.join());
    assert.equal(new URL(naarWinkel[0]).searchParams.get("ws_terug"), BASIS + "/");
    assert.ok(log.filter((x) => /ws-afrekenen|auth/.test(x)).every((x) => x.startsWith(TEST)), log.join("\n")); assert.ok(!log.some((x) => x.startsWith(DEMO) && /ws-afrekenen/.test(x)));
    await pg.goto(BASIS + "/#/bedankt?order=77&status=success"); await pg.addStyleTag({ content: ".gate{display:none!important}" }); const t = await tekst(); assert.match(t, /geen bevestiging per e-mail/); assert.match(t, /Testwinkel\./);
    assert.ok(await pg.evaluate(() => !!localStorage.getItem("ws-testwinkel") && !localStorage.getItem("ws-vragenlijst"))); // los van de login van het beheer
    await pg.evaluate(() => afUit()); await pg.waitForFunction(() => !localStorage.getItem("ws-testwinkel")); assert.match(uit, /scope=local/); await ctx.close();
  });
  await toets("beheer: uitleg testbestelling zet de test aan en uit; telefoonnummer verplicht, afhalen heet afhalen", async () => {
    const u = await open("uit"); await u.pg.evaluate(() => { location.hash = "#/admin/testbestelling"; }); await u.pg.waitForSelector("text=Bestellen in de test staat nu uit");
    assert.equal(await u.pg.locator("text=Testbestelling doen →").count(), 0); await u.ctx.close();
    const { pg, ctx, tekst } = await open("proef"); await pg.evaluate(() => { location.hash = "#/admin/start"; }); await pg.click("text=Testbestelling doen →");
    await pg.waitForSelector("text=De test staat nog uit in deze browser"); if (FOTO) await pg.screenshot({ path: FOTO + "/beheer.png" });
    if (FOTO) { await pg.setViewportSize({ width: 390, height: 844 }); await pg.locator("text=Zo gaat het").scrollIntoViewIfNeeded(); await pg.screenshot({ path: FOTO + "/beheer-tel.png", fullPage: false }); await pg.setViewportSize({ width: 1200, height: 900 }); }
    await pg.click("text=Testbestelling doen →"); await pg.waitForSelector("text=Te bestellen in de test"); assert.equal(await pg.evaluate(() => AF_DEMO), true);
    await pg.addStyleTag({ content: ".gate{display:none!important}" }); /* pagina is opnieuw geladen */
    await pg.evaluate(() => { WM.items = [{ id: "1", n: 1, naam: "Fles1", prijs: 10, img: "" }]; AF.wie = { id: "x", mail: "t@toets.invalid" }; AF.volgt = true; AF.g = { land: "NL", voornaam: "Test", achternaam: "Klant", mail: "t@example.com", tel: "", straat: "Rosmolen", huisnummer: "32", postcode: "2317 SK", plaats: "Leiden" }; AF.leeftijd = true; location.hash = "#/afrekenen"; });
    await pg.waitForSelector("text=Verder naar bezorging"); start = null; await pg.evaluate(() => afNaar(2)); await pg.waitForSelector("text=Vul een telefoonnummer in."); assert.equal(start, null);
    await pg.evaluate(() => { AF.fout = ""; AF.stap = 4; AF.live = { verzend: [{ id: "a", titel: "Afhalen", prijs: 0, afhalen: true }], betaal: [{ id: "pickup|pin", titel: "Pinnen", omschrijving: "Pay at pickup", prijs: 0 }], bedragen: {} }; AF.bez = "a"; AF.bet = "pickup|pin"; render(); });
    assert.match(await tekst(), /Op naam van[\s\S]*Afhalen en betalen/); assert.ok(!/Bezorgen bij/.test(await tekst()));
    await pg.evaluate(() => { AF.stap = 3; render(); }); assert.match(await tekst(), /Je betaalt bij het afhalen/); assert.ok(!/Pay at pickup/.test(await tekst()));
    await pg.evaluate(() => { location.hash = "#/admin/testbestelling"; }); await pg.click("text=Test uitzetten"); await pg.waitForSelector("text=De test staat nog uit in deze browser"); await ctx.close();
  });
  await toets("aan: testwinkel onbereikbaar geeft een melding, geen bestelling met een fles te weinig", async () => {
    start = null; const { pg, ctx } = await open("aan"); await pg.waitForSelector("text=niet in de testwinkel"); await pg.route("**/functions/v1/ws-mand", (rt) => rt.fulfill({ status: 500, headers: kop, body: "{}" }));
    await pg.evaluate(() => { AF.mand = {}; AF.wie = { id: "x", mail: "x" }; AF.volgt = true; location.hash = "#/afrekenen"; }); await pg.waitForSelector("text=Vul een testpersoon in"); await pg.evaluate(() => { afTestpersoon(); AF.leeftijd = true; afNaar(2); });
    await pg.waitForSelector("text=De testwinkel antwoordt niet"); assert.equal(start, null); await ctx.close();
  });
  await toets("te bestellen in de test: uit geeft geen pagina, aan geeft alleen flessen die mee kunnen", async () => {
    const u = await open("uit"); await u.pg.evaluate(() => { location.hash = "#/testflessen"; }); await u.pg.waitForTimeout(200); assert.ok(!/Te bestellen in de test/.test(await u.tekst())); assert.deepEqual(testlog(), []); await u.ctx.close();
    const { pg, ctx, tekst } = await open("aan"); await pg.waitForSelector("text=niet in de testwinkel"); const vragen = []; let stuk = true;
    await pg.route("**/functions/v1/ws-mand", (rt) => { const q = rt.request(); if (q.method() === "OPTIONS") return rt.fulfill({ status: 200, headers: kop }); if (stuk) return rt.fulfill({ status: 500, headers: kop, body: "{}" });
      const ids = q.postDataJSON().ids; if (new URL(q.url()).hostname === TEST) vragen.push(ids.length); const producten = {}; ids.forEach((id) => { const k = TF.indexOf(id); producten[id] = { variant: 1000 + k, prijs: 12.5, te_koop: k % 5 !== 0 }; }); return rt.fulfill({ status: 200, headers: kop, contentType: "application/json", body: JSON.stringify({ producten }) }); });
    const TF = await pg.evaluate(() => TESTFLESSEN), info = await pg.evaluate(() => ({ n: TESTFLESSEN.length, mist: TESTFLESSEN.filter((i) => !wmProd(i)).length, rare: TESTFLESSEN.filter((i) => (wmProd(i) || {}).rare).length })); console.log("      ", JSON.stringify(info));
    await pg.click("text=Te bestellen in de test"); await pg.waitForSelector("text=De testwinkel antwoordt niet"); stuk = false; await pg.click("text=Opnieuw proberen"); await pg.waitForSelector("#aftf button");
    assert.ok(vragen.every((x) => x <= 40) && vragen.reduce((a, b) => a + b, 0) === TF.length, vragen.join());
    const mag = await pg.evaluate(() => TESTFLESSEN.filter((i, k) => k % 5 !== 0 && wmProd(i) && !wmProd(i).rare).length); assert.equal(await pg.locator("#aftf button").count(), mag);
    if (FOTO) await pg.screenshot({ path: FOTO + "/tf.png" });
    await pg.fill('[aria-label="Zoek op naam"]', "glenallachie sample"); const k = await pg.locator("#aftf button").count(); assert.ok(k > 0 && k < mag, String(k));
    await pg.evaluate(() => { WM.items = []; }); await pg.locator("#aftf button").first().click(); assert.equal(await pg.evaluate(() => WM.items.length === 1 && !afReden(WM.items[0])), true);
    await pg.fill('[aria-label="Zoek op naam"]', '"><img src=x onerror=alert(1)>'); await pg.evaluate(() => render()); assert.equal(await pg.locator("#app img[src=x]").count(), 0); await ctx.close();
  });
  await toets("geen scriptfouten", async () => assert.deepEqual(fouten, []));
  console.log(process.exitCode ? "NIET GOED" : "ALLE TOETSEN GOED"); await br.close(); srv.close();
})();
