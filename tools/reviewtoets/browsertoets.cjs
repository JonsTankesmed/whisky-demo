// Doorloopt het reviewblok in een echte browser op de proefsite (Playwright uit tools/video).
//   node tools/reviewtoets/browsertoets.cjs [map voor schermbeelden]
const { chromium } = require("../video/node_modules/playwright");
const assert = require("node:assert/strict"), fs = require("fs"), path = require("path");
const BAL = "141064178", AMR = "6635617";
const UIT = process.argv[2];
function chromePad() {
  if (fs.existsSync(chromium.executablePath())) return undefined;
  const map = path.join(process.env.LOCALAPPDATA || "", "ms-playwright");
  for (const n of fs.existsSync(map) ? fs.readdirSync(map).filter((x) => /^chromium-\d+$/.test(x)).reverse() : []) { const p = path.join(map, n, "chrome-win64", "chrome.exe"); if (fs.existsSync(p)) return p; }
}
(async () => {
  const { start } = await import("./proefsite.mjs"), { nepHaal } = await import("./nep.mjs");
  const { stand, stop, poort } = await start({ poort: 0 }), SITE = "http://localhost:" + poort;
  const br = await chromium.launch({ executablePath: chromePad() });
  const fouten = [], buiten = []; let n = 0;
  const pagina = async (hash, q = "", opties = {}) => {
    const c = await br.newContext({ viewport: { width: 1200, height: 1000 }, ...opties }), p = await c.newPage(); p.setDefaultTimeout(6000);
    p.on("pageerror", (e) => fouten.push(e.message)); p.on("dialog", (d) => d.accept());
    // Niets mag naar een echte database; beelden en lettertypen van elders zijn hier niet nodig.
    await p.route((u) => u.host !== "localhost:" + poort, (r) => { if (/supabase|whiskynotes|wordsofwhisky/.test(r.request().url())) buiten.push(r.request().url()); return r.abort(); });
    await p.goto(SITE + "/" + q + hash); await p.waitForFunction(() => typeof render === "function"); return p; };
  const toets = async (naam, f) => { try { await f(); n++; console.log("goed  " + naam); } catch (e) { process.exitCode = 1; console.error("FOUT  " + naam + "\n" + e.message.split("\n").slice(0, 8).join("\n")); } };
  const beeld = async (p, naam, sel) => { if (UIT) { fs.mkdirSync(UIT, { recursive: true }); await (sel ? p.locator(sel) : p).screenshot({ path: path.join(UIT, naam + ".png") }); } };
  const K = (p, f) => p.locator(`.nfkaart:has(.rvblok[data-fles="${f}"])`), R = (p, f) => p.locator(`.rvblok[data-fles="${f}"]`);
  const knop = (l, t) => l.getByRole("button", { name: t, exact: true });
  const klaar = (p, f) => p.evaluate((f) => nfKlaar({ x: nfItem(f) }), f);

  let p = await pagina("#/admin/nieuw");
  await toets("zoekt vanzelf, per fles één keer, kandidaten zichtbaar", async () => {
    await R(p, BAL).getByText("Balcones Eclipse Texas Rye").waitFor(); await R(p, AMR).getByText("Amrut Fusion (2022)").waitFor();
    await R(p, stand.kaal).getByText("Amrut Fusion (2022)").waitFor(); await p.waitForTimeout(300);
    assert.equal(stand.aanroepen.length, 3); assert.equal(await R(p, AMR).getByText("Indri").count(), 0); await beeld(p, "1-kandidaten"); });
  await toets("fles zonder profiel: omschrijving akkoord is niet genoeg zolang de review wacht", async () => {
    const k = K(p, stand.kaal); await knop(k, "Aanpassen…").first().waitFor();
    await p.evaluate((f) => bOms("product:" + f, "Testomschrijving"), stand.kaal);
    assert.equal(await klaar(p, stand.kaal), false); await k.getByText("Wacht op: review").waitFor();
    await knop(R(p, stand.kaal), "Niet plaatsen").click(); await p.waitForFunction((f) => nfKlaar({ x: nfItem(f) }), stand.kaal); });
  await toets("Alles klopt wacht op de review en plaatst hem niet", async () => {
    await knop(K(p, BAL), "Alles klopt").click(); assert.equal(await klaar(p, BAL), false); assert.equal(stand.db.rijen[BAL].status, null); });
  await toets("fragment kiezen binnen het deel over deze fles", async () => {
    const r = R(p, BAL); await knop(r, "Fragment kiezen").click(); await r.locator(".rvzin").first().waitFor();
    assert.ok(await knop(r, "Bewaar als voorstel").isDisabled());
    await r.getByText("Nose: Test spice & rye bread.").click(); await r.getByText("Taste: Test pepper, healthy amounts of it.").click();
    assert.equal(await r.locator(".rvzin.aan").count(), 3); assert.equal(await r.locator("input[maxlength]").inputValue(), "Balcones Eclipse Texas Rye (64%, Batch ECLIPSE22-1)");
    assert.deepEqual(await r.locator("select option").allTextContents(), ["niet tonen", "8.6/10"]); await r.locator("select").selectOption("8.6/10"); await beeld(p, "2-fragment-kiezen", `.rvblok[data-fles="${BAL}"]`);
    await knop(r, "Bewaar als voorstel").click(); await r.getByText("Controleer vóór Plaatsen").waitFor(); await r.getByText("Let op deze woorden: healthy").waitFor();
    assert.equal(stand.db.rijen[BAL].status, "voorstel"); assert.equal(await klaar(p, BAL), false); await beeld(p, "3-voorstel", `.rvblok[data-fles="${BAL}"]`); });
  await toets("bezoeker ziet het voorstel niet", async () => { const b = await pagina("#/product/" + BAL, "?bezoeker"); await b.waitForFunction(() => RV.aan); await b.waitForTimeout(200);
    assert.equal(await b.getByText("Test spice").count(), 0); await b.context().close(); });
  await toets("plaatsen, daarna Alles klopt, dan Klaar", async () => {
    await knop(R(p, BAL), "Plaatsen").click(); await R(p, BAL).getByText("geplaatst, staat op de productpagina").waitFor();
    await knop(K(p, BAL), "Alles klopt").click(); await p.waitForFunction((f) => nfKlaar({ x: nfItem(f) }), BAL); });
  await toets("bezoeker ziet fragment, schrijver, fles, score en link", async () => {
    const b = await pagina("#/product/" + BAL, "?bezoeker"), r = b.locator(".revbox"); await r.waitFor(); const t = await r.innerText();
    for (const x of ["Test spice & rye bread.", "Thijs Klaverstijn", "Words of Whisky", "Batch ECLIPSE22-1", "8.6/10", "28 augustus 2023"]) assert.ok(t.includes(x), x);
    assert.equal(await r.locator("a").getAttribute("href"), "https://wordsofwhisky.com/balcones-eclipse-texas-rye-single-malt-archives/"); assert.equal(await b.locator(".rvblok").count(), 0);
    await b.waitForTimeout(500); await b.evaluate(() => document.querySelector(".revbox").scrollIntoView({ block: "nearest" })); await beeld(b, "4-productpagina"); await b.context().close(); });
  await toets("link plakken: andere uitgave duidelijk op de productpagina", async () => {
    const r = R(p, AMR); await knop(r, "Link plakken…").click(); await r.locator("input").fill("https://kwaad.example/x/"); await knop(r, "Ophalen").click(); await r.getByText("Alleen een link van").waitFor();
    await r.locator("input").fill("https://www.whiskynotes.be/2024/amrut/amrut-fusion/"); await knop(r, "Ophalen").click(); await r.getByText("Test smoke.").click();
    await r.locator("input[type=checkbox]").check(); await knop(r, "Bewaar als voorstel").click(); await knop(r, "Plaatsen").click(); await knop(r, "Van de site halen").waitFor();
    const b = await pagina("#/product/" + AMR, "?bezoeker"); await b.getByText("deze review gaat over een andere uitgave").waitFor(); assert.ok((await b.locator(".revbox").innerText()).includes("Ruben Luyten")); await b.context().close(); });
  await toets("van de site halen werkt, ook direct vanaf de productpagina", async () => {
    const b = await pagina("#/product/" + AMR); await b.evaluate(() => bModus(true)); await knop(R(b, AMR), "Van de site halen").click(); await knop(R(b, AMR), "Opnieuw bekijken").waitFor();
    await b.waitForFunction(() => !document.querySelector(".revbox")); await knop(R(b, AMR), "Opnieuw bekijken").click(); await knop(R(b, AMR), "Plaatsen").waitFor(); await b.context().close(); });
  await toets("intussen gewijzigd: melding en nieuwe stand, niets geplaatst", async () => {
    const b = await pagina("#/product/" + AMR); await b.evaluate(() => bModus(true)); await knop(R(b, AMR), "Plaatsen").waitFor(); await stand.db.zet(AMR, { fragment: "Anders." }, stand.db.rijen[AMR].versie);
    await knop(R(b, AMR), "Plaatsen").click(); await R(b, AMR).getByText("intussen gewijzigd").waitFor(); await R(b, AMR).getByText("Anders.").waitFor(); assert.equal(stand.db.rijen[AMR].status, "voorstel"); await b.context().close(); });
  await toets("akkoord intrekken kan terwijl een review wacht, en raakt die niet", async () => {
    await p.reload(); await p.evaluate(() => { nfGroep("binnen"); nfFilter("alles"); }); await knop(R(p, AMR), "Niet plaatsen").click(); await knop(R(p, AMR), "Opnieuw bekijken").waitFor(); await knop(K(p, AMR), "Alles klopt").click();
    await knop(R(p, AMR), "Opnieuw bekijken").click(); await knop(R(p, AMR), "Plaatsen").waitFor(); assert.equal(await klaar(p, AMR), false);
    await knop(K(p, AMR), "Alles klopt ✓").click(); await knop(K(p, AMR), "Alles klopt").waitFor(); assert.equal(stand.db.rijen[AMR].status, "voorstel"); });
  await toets("typen blijft staan als er intussen iets binnenkomt", async () => {
    const r = R(p, AMR); await knop(r, "Link plakken…").click(); await r.locator("input").pressSequentially("https://half"); await p.evaluate(() => rvTeken()); assert.equal(await r.locator("input").inputValue(), "https://half"); await p.keyboard.type("-af"); assert.equal(await r.locator("input").inputValue(), "https://half-af"); });
  await toets("HTML en aanhalingstekens uit een artikel zijn onschadelijk", async () => {
    for (const f of Object.keys(stand.db.rijen)) delete stand.db.rijen[f]; const b = await pagina("#/product/" + BAL); await b.evaluate(() => { window.alert = () => { window.__raak = 1; }; bModus(true); });
    const r = R(b, BAL); await knop(r, "Link plakken…").click(); await r.locator("input").fill("https://wordsofwhisky.com/raar/"); await knop(r, "Ophalen").click(); await r.locator(".rvzin").first().click();
    await knop(r, "Bewaar als voorstel").click(); await knop(r, "Plaatsen").click(); await knop(r, "Van de site halen").waitFor(); assert.equal(await b.locator(".revbox script, .revbox img").count(), 0); assert.equal(await b.evaluate(() => window.__raak), undefined); await b.context().close(); });
  await toets("geen resultaat of storing houdt Klaar niet tegen", async () => {
    for (const f of Object.keys(stand.db.rijen)) delete stand.db.rijen[f];
    stand.haal = async (a) => { if (a.includes("Balcones")) throw new Error("weg"); return new Response("[]"); };
    const b = await pagina("#/admin/nieuw"); await b.evaluate(() => nfFilter("alles")); await R(b, BAL).getByText("antwoordt niet").waitFor(); await R(b, AMR).getByText("niets gevonden, hoeft niet").waitFor();
    for (const f of [BAL, AMR]) { if (!(await klaar(b, f))) await knop(K(b, f), "Alles klopt").click(); assert.equal(await klaar(b, f), true); } stand.haal = nepHaal; await b.context().close(); });
  await toets("oude fles krijgt geen blok", async () => { const b = await pagina("#/admin"); const oud = await b.evaluate((n) => BEOORDELING.items.find((x) => x.k === "product" && byId(x.pid) && !n.includes(x.pid)).pid, [BAL, AMR, stand.kaal]);
    await b.evaluate((o) => { bModus(true); location.hash = "#/product/" + o; }, oud); await b.waitForFunction((o) => RV.per[o], oud); await b.waitForTimeout(100); assert.equal(await b.locator(".rvblok").count(), 0); assert.ok(await b.locator(".bpaneel").count()); await b.context().close(); });
  await toets("marketing ziet geen blok", async () => { stand.rol = "marketing"; const b = await pagina("#/product/" + BAL); await b.evaluate(() => bModus(true)); await b.waitForFunction(() => RV.aan && WS.rol); await b.waitForTimeout(150); assert.equal(await b.locator(".rvblok").count(), 0); stand.rol = "beoordelaar"; await b.context().close(); });
  await toets("zonder inrichting is er niets te zien en werkt de rest", async () => { stand.inrichting = false; const voor = stand.aanroepen.length, b = await pagina("#/admin/nieuw"); await b.evaluate(() => nfFilter("alles")); await b.locator(".nfkaart").first().waitFor(); await b.waitForTimeout(300);
    assert.equal(await b.locator(".rvblok").count(), 0); assert.equal(stand.aanroepen.length, voor); assert.equal(await klaar(b, BAL), true); stand.inrichting = true; await b.context().close(); });
  await toets("telefoon: fragment kiezen past in beeld", async () => { for (const f of Object.keys(stand.db.rijen)) delete stand.db.rijen[f]; const b = await pagina("#/admin/nieuw", "", { viewport: { width: 375, height: 812 } }); await b.evaluate(() => nfFilter("alles")); const r = R(b, BAL); await knop(r, "Fragment kiezen").click(); await r.locator(".rvzin").first().waitFor(); await beeld(b, "5-telefoon", `.rvblok[data-fles="${BAL}"]`);
    const d = await r.boundingBox(); assert.ok(d.x >= 0 && d.x + d.width <= 375, JSON.stringify(d)); await b.context().close(); });
  await toets("geen scriptfouten en geen verzoek naar buiten", async () => { assert.deepEqual(fouten, []); assert.deepEqual(buiten, []); });
  await br.close(); await stop(); console.log(process.exitCode ? "\nER ZIJN FOUTEN" : "\nALLE " + n + " TOETSEN GOED");
})().catch((e) => { console.error(e); process.exit(1); });
