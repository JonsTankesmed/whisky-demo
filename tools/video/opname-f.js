/* Video F — "Een productfoto opmaken" (Beeldtool; intern, voor Jack en medewerkers). Gebruik: node tools/video/opname-f.js
   De beeldtool en de foto's zijn echt (de winkelfoto's komen van de CDN van de winkel). Alleen het opslaan is
   nagebootst: de opgemaakte foto blijft op deze computer en is weg na de opname. */
const neemOp = require("./basis.js");
const WIT = "163568166", DOOS = "16352544"; /* Caol Ila Little Brown Dog (egaal wit) en Glen Scotia Double Cask PX (witte doos) */
let bewaard = null;

neemOp({ letter: "f", start: "/#/admin/start",
  voor: async (ctx, { json }) => {
    await ctx.route("**/rest/v1/ws_toegang**", r => json(r, { naam: "Jack", rol: "beheer" }));
    await ctx.route("**/storage/v1/object/**", r => r.request().method() === "GET"
      ? (bewaard ? r.fulfill({ status: 200, contentType: "image/webp", body: bewaard }) : r.fulfill({ status: 404, body: "" }))
      : json(r, { Key: "ws-beelden/" + DOOS + ".webp", Id: "proef" }));
    await ctx.route("**/rest/v1/ws_beelden**", r => r.request().method() === "GET" ? json(r, []) : json(r, { versie: new Date().toISOString() }));
  },
  klaar: async ({ page }) => { await page.waitForFunction(() => WS.geladen, null, { timeout: 20000 }); },
  scenes: async ({ page, wacht, klik, wijs, typ, beweeg, kaart, scene, menu, boven, scrolNaar }) => {
    const nu = page.locator("#btVoor"), na = page.locator("#btNa"), diag = page.locator("#btDiag"), hit = id => page.locator(`#btHits .bt-hit[data-id="${id}"]`);
    const klaarMet = id => page.waitForFunction(i => __beeldtool.st.pid === i && __beeldtool.st.uit, id, { timeout: 15000 });
    await kaart("F0", `<div><h1>Een productfoto opmaken</h1><p>Achtergrond weg, fles op maat,<br>en meteen op de site.</p></div>`,
      "In deze video maak je een productfoto op en zet je hem meteen op de site.");
    await scene("F1", "Ga in het beheer naar de Beeldtool. Hier krijgt elke foto dezelfde opmaak: de achtergrond gaat weg, en de fles staat in het midden, altijd even groot.", async () => {
      await klik(menu("Beeldtool"), 900); await boven(500);
      await wijs(page.locator(".bt-paar"), 3000);
    });
    await scene("F2", "Zoek de fles op naam en klik hem aan. De tool haalt de foto uit je webwinkel en maakt hem vanzelf op.", async () => {
      await typ(page.locator("#btZoek"), "caol ila 12 years old 2013");
      await hit(WIT).waitFor({ timeout: 5000 }); await klik(hit(WIT), 400); await klaarMet(WIT);
    });
    await scene("F3", "Links zie je de foto zoals hij nu is, rechts het resultaat. Eronder staat wat de tool heeft gedaan. Hier was de achtergrond egaal wit, dus dat ging in één keer goed.", async () => {
      await wijs(nu, 1700); await wijs(na, 1900); await wijs(diag, 2800);
    });
    await scene("F4", "Controleer het resultaat op een paar achtergronden. Op donker zie je het snelst of er nog een wit randje zit.", async () => {
      const t = k => page.locator(`[data-tegel="${k}"]`);
      await klik(t("creme"), 900); await klik(t("donker"), 900); await wijs(na, 1800);
    });
    await scene("F5", "Sommige foto's lukken niet vanzelf. Die staan links, onder Aandacht nodig. Op de site staat dan nog de gewone winkelfoto.", async () => {
      await wijs(page.locator(".bt-akop"), 2200); await wijs(page.locator("#btAandacht .bt-hit").nth(1), 1800);
    });
    await scene("F6", "Neem deze Glen Scotia. De achtergrond is niet egaal, dus de tool vraagt het eerst aan jou. Klik op Toch uitknippen. De fles is goed, maar van de witte doos is een stuk verdwenen.", async () => {
      await page.locator("#btZoek").fill(""); await typ(page.locator("#btZoek"), "glen scotia double cask px");
      await hit(DOOS).waitFor({ timeout: 5000 }); await klik(hit(DOOS), 400); await klaarMet(DOOS);
      await wijs(diag, 1600);
      await klik(page.locator("#btForceer"), 900); await wijs(na, 2600);
    });
    await scene("F7", "Dat los je op met een beschermd vak. Kies Vrije vorm, en klik in de linkerfoto de hoeken van de doos aan. Eindig op het eerste punt. Binnen dat vak haalt de tool niets weg, en de doos is weer heel.", async () => {
      await klik(page.locator('input[name="btVorm"][value="veel"]'), 500);
      await scrolNaar(nu, "center", 900);
      const b = await nu.boundingBox(), m = await nu.evaluate(c => [c.width, c.height]), s = Math.min(b.width / m[0], b.height / m[1]);
      const ox = b.x + (b.width - m[0] * s) / 2, oy = b.y + (b.height - m[1] * s) / 2;
      const P = [[.372, .030], [.757, .012], [.965, .042], [.965, .955], [.757, .985], [.40, .968], [.372, .030]];
      for (const [x, y] of P) { await beweeg(ox + x * m[0] * s, oy + y * m[1] * s, 16); await wacht(160); await page.mouse.down(); await wacht(70); await page.mouse.up(); await wacht(330); }
      await wacht(500); await wijs(na, 2600);
    });
    await scene("F8", "Tevreden? Klik op Opslaan op de site. De foto staat meteen op de productpagina, voor iedere bezoeker. Aan de foto in Lightspeed verandert niets.", async () => {
      bewaard = Buffer.from(await page.evaluate(() => new Promise(k => __beeldtool.st.uit.toBlob(b => { const r = new FileReader(); r.onload = () => k(r.result.split(",")[1]); r.readAsDataURL(b); }, "image/webp", 0.9))), "base64");
      await klik(page.locator("#btWebp"), 900);
      await page.waitForFunction(() => /^Opgeslagen/.test(document.getElementById("btDiag").textContent), null, { timeout: 6000 });
      await wijs(diag, 2600);
    });
    await scene("F9", "Zo ziet de bezoeker hem: netjes los van de achtergrond, met de hele doos erbij.", async () => {
      await page.evaluate(id => { location.hash = "#/product/" + id; }, DOOS);
      await page.addStyleTag({ content: ".abeheer{display:none!important}" }); /* dit ziet een bezoeker niet */ await wacht(1200); await boven(300);
      await beweeg(960, 420); await wacht(1500);
    });
    await scene("F10", "Heb je zelf een betere foto? Zoek eerst de fles, en sleep daarna je foto naar het vak linksboven. Je ziet bij welke fles hij wordt opgeslagen. Gebruik alleen foto's die je zelf hebt gemaakt, of waarvoor je toestemming hebt.", async () => {
      await page.evaluate(() => { location.hash = "#/admin/beeldtool"; }); await wacht(1000); await boven(300);
      await typ(page.locator("#btZoek"), "caol ila 12 years old 2013");
      await hit(WIT).waitFor({ timeout: 5000 }); await klik(hit(WIT), 700);
      await wijs(page.locator("#btDrop"), 2600); await wijs(page.locator("#btBij"), 2600);
    });
    await kaart("F11", `<div><h1>Kort gezegd</h1><p>Fles zoeken, resultaat bekijken op donker,<br>zo nodig de doos beschermen, opslaan.</p></div>`,
      "Fles zoeken, resultaat bekijken op donker, zo nodig de doos beschermen, en opslaan. Klaar.");
  } }).catch(e => { console.error(e); process.exit(1); });
