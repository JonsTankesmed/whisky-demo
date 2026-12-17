/* Video G — "Een sample verkopen" (intern, voor Jack en medewerkers). Gebruik: node tools/video/opname-g.js
   Er gaat niets naar Lightspeed: het bewaren en "Zet in Lightspeed" zijn nagebootst. Flessen, prijzen en bestaande
   samples komen uit de catalogus van de site; de voorraadaantallen zijn verzonnen. Het bevestigingsvenster van de
   browser komt niet in een opname terecht en is daarom nagetekend, met de echte tekst uit samples.js.
   De stem noemt de prijsregel niet, want die kan nog wijzigen. */
const neemOp = require("./basis.js"), W = require("./nep-winkel.js");
const NIEUW = 6635290, NIEUW_SAMPLE = 999000001, BESTAAND = 160657370, KEUZE = {}; /* Ardbeg 10 en Kilkerran Heavily Peated Batch 13 */

neemOp({ letter: "g", start: "/#/admin/start",
  voor: async (ctx, { json }) => {
    await ctx.route("**/rest/v1/ws_toegang**", r => json(r, { naam: "Jack", rol: "beheer" }));
    await ctx.route("**/rest/v1/ws_ls_producten**", r => W.productenRoute(r));
    await ctx.route("**/rest/v1/ws_samples**", r => {
      const q = r.request(), id = +(new URL(q.url()).searchParams.get("fles_ls_id") || "").replace("eq.", "");
      if (q.method() === "GET") return id ? json(r, KEUZE[id] || null) : json(r, Object.values(KEUZE));
      const d = JSON.parse(q.postData()), rij = Array.isArray(d) ? d[0] : d;
      if (q.method() === "PATCH") { if (!KEUZE[id]) return json(r, []); Object.assign(KEUZE[id], rij); return json(r, [KEUZE[id]]); }
      KEUZE[rij.fles_ls_id] = { status: "nieuw", sample_ls_id: null, ls_prijs: null, melding: null, lightspeed_op: null, ...rij };
      return json(r, [KEUZE[rij.fles_ls_id]], 201);
    });
    await ctx.route("**/functions/v1/ws-samples**", async r => {
      const b = JSON.parse(r.request().postData()), k = KEUZE[b.fles]; await new Promise(s => setTimeout(s, 900));
      const melding = b.sample ? `Prijs bijgewerkt naar ${k.prijs.toFixed(2)}` : `Sample aangemaakt in Lightspeed (verborgen, voorraad 0), prijs ${k.prijs.toFixed(2)}`;
      Object.assign(k, { status: "in_lightspeed", sample_ls_id: b.sample || NIEUW_SAMPLE, ls_prijs: k.prijs, melding, lightspeed_op: new Date(new Date().setHours(10, 20, 0, 0)).toISOString() });
      return json(r, { status: "ok", nieuw: !b.sample, melding });
    });
    await ctx.addInitScript(() => {
      window.__ja = false;
      window.confirm = t => { if (window.__ja) { window.__ja = false; return true; }
        const d = document.createElement("div"); d.id = "vbev";
        d.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:2147483640;display:flex;justify-content:center;align-items:flex-start;padding-top:150px";
        d.innerHTML = '<div id="vbevin" style="background:#fff;color:#222;border-radius:12px;padding:30px 34px 24px;width:620px;box-shadow:0 12px 50px rgba(0,0,0,.35);font:20px/1.5 system-ui,sans-serif"><div style="white-space:pre-line"></div><div style="display:flex;gap:12px;justify-content:flex-end;margin-top:24px"><button id="vok" style="font:600 18px system-ui;padding:10px 30px;border:0;border-radius:20px;background:#0b57d0;color:#fff">OK</button><button style="font:600 18px system-ui;padding:10px 22px;border:1px solid #a8c7fa;border-radius:20px;background:#fff;color:#0b57d0">Annuleren</button></div></div>';
        d.querySelector("#vbevin>div").textContent = t; document.body.appendChild(d); return false; };
    });
  },
  klaar: async ({ page }) => { await page.waitForFunction(() => WS.geladen, null, { timeout: 20000 }); },
  scenes: async ({ page, wacht, klik, wijs, typ, kaart, scene, menu, boven, scrolNaar }) => {
    const rij = id => page.locator("table.atable tr").filter({ has: page.locator(`input[onchange^="smVink(${id},"]`) });
    const vink = id => rij(id).locator('input[type="checkbox"]'), prijs = id => rij(id).locator('input[aria-label="Prijs sample"]'), knop = id => rij(id).locator("button"), cel = (id, n) => rij(id).locator("td").nth(n);
    const zoekveld = page.locator('input[placeholder="Zoek op naam…"]').first();
    const zoek = async (t, id) => { await klik(zoekveld, 150); await page.keyboard.press("Control+A"); await page.keyboard.type(t, { delay: 45 }); await page.waitForFunction(x => SM.zoek === x && SM.fles && !SM.laden, t, { timeout: 8000 }); await rij(id).waitFor({ timeout: 8000 }); await wacht(500); };
    const nieuwePrijs = async (id, p, na = 900) => { await klik(prijs(id), 150); await page.keyboard.press("Control+A"); await page.keyboard.type(p, { delay: 110 }); await wacht(300); await page.keyboard.press("Enter"); await wacht(na); };
    const ok = async id => { await page.evaluate(() => { window.__ja = true; }); await klik(page.locator("#vok"), 0); await page.evaluate(i => { document.getElementById("vbev").remove(); smZet(i); }, id); };

    await kaart("G0", `<div><h1>Een sample verkopen</h1><p>Van een vinkje in het beheer<br>tot een product in Lightspeed.</p></div>`,
      "In deze video verkoop je een sample van een fles: van een vinkje in het beheer, tot een product in Lightspeed.");
    await scene("G1", "Ga in het beheer naar Samples, onder Winkel. Hier staan je flessen uit Lightspeed, met de flesprijs en de voorraad. Bij Status zie je of er al een sample van is.", async () => {
      await klik(menu("Samples"), 600); await page.locator("table.atable").waitFor({ timeout: 10000 }); await boven(500);
      await wijs(page.locator("table.atable tr").first(), 2400); await wijs(page.locator("table.atable tr").nth(3).locator("td").nth(6), 2400);
    });
    await scene("G2", "Zoek de fles op naam, en zet een vinkje bij Sample. Je keuze wordt meteen bewaard. Er gaat nu nog niets naar Lightspeed.", async () => {
      await zoek("ardbeg 10 years old", NIEUW); await klik(vink(NIEUW), 1500);
    });
    await scene("G3", "Kies de maat: zes of drie centiliter. Er staat een voorgestelde prijs bij, maar dat is alleen een hulpje.", async () => {
      await wijs(cel(NIEUW, 4), 2600); await wijs(cel(NIEUW, 5), 2400);
    });
    await scene("G4", "Reken je anders? Typ dan je eigen prijs, en druk op Enter. Jouw prijs gaat altijd voor.", async () => {
      await nieuwePrijs(NIEUW, "5,99"); await wijs(cel(NIEUW, 5), 1600);
    });
    await scene("G5", "Klopt het? Klik dan op Zet in Lightspeed. Je krijgt eerst een vraag, met de fles, de maat en de prijs. Lees die goed na, want hierna komt de sample echt in je winkel.", async () => {
      await klik(knop(NIEUW), 1000); await wijs(page.locator("#vbevin"), 5200);
    });
    await scene("G6", "Er staat nu een nieuw product in Lightspeed, met de naam van de fles en jouw samplefoto. Klanten zien het nog niet. Het is verborgen, en de voorraad is nul.", async () => {
      await ok(NIEUW); await page.waitForFunction(i => SM.keuze[i].status === "in_lightspeed", NIEUW, { timeout: 8000 }); await wacht(500); await wijs(cel(NIEUW, 6), 3200);
    });
    await kaart("G7", `<div><h1>Daarna in Lightspeed</h1><p>1. Open het nieuwe sampleproduct<br>2. Vul de voorraad in<br>3. Zet het product op zichtbaar</p></div>`,
      "Staan de flesjes klaar? Open het product dan in Lightspeed. Vul de voorraad in, en zet het op zichtbaar. Dat doe je bewust zelf, zodat je nooit iets verkoopt dat er nog niet is.");
    await scene("G8", "Is er al een sample van een fles? Dan komt er geen tweede bij. Vink de fles aan, pas de prijs aan, en klik op Prijs bijwerken.", async () => {
      await zoek("peated batch 13", BESTAAND); await klik(vink(BESTAAND), 450);
      await nieuwePrijs(BESTAAND, "6,99", 400); await klik(knop(BESTAAND), 700); await ok(BESTAAND);
      await page.waitForFunction(i => SM.keuze[i].status === "in_lightspeed", BESTAAND, { timeout: 8000 }); await wacht(300);
    });
    await scene("G9", "Met Aangevinkt zie je alleen je eigen keuzes, en hoeveel daarvan in Lightspeed staan. Haal je een vinkje weg, dan blijft de sample gewoon in Lightspeed staan. Verbergen of verwijderen doe je daar.", async () => {
      await klik(zoekveld, 150); await page.keyboard.press("Control+A"); await page.keyboard.press("Delete"); await wacht(1100);
      await klik(page.locator("button").filter({ hasText: /^Aangevinkt/ }), 1100); await rij(NIEUW).waitFor(); await wijs(page.locator("span").filter({ hasText: /aangevinkt staan in Lightspeed$/ }).first(), 2600); await wijs(vink(NIEUW), 2000);
    });
    await scene("G10", "Op de site staat een sample bij de fles zelf, met de prijs erbij. Zo kan een klant eerst proeven, voordat hij de hele fles koopt.", async () => {
      await page.evaluate(id => { location.hash = "#/product/" + id; }, 100224426); /* Arran Quarter Cask: heeft al een sample */
      await page.addStyleTag({ content: ".abeheer{display:none!important}" }); await wacht(1300); await boven(300);
      await wijs(page.locator("#app :text-matches('sample','i'), main :text-matches('sample','i')").locator("visible=true").first(), 2600);
    });
    await kaart("G11", `<div><h1>Kort gezegd</h1><p>Aanvinken, prijs bepalen, in Lightspeed zetten.<br>Pas zichtbaar maken als de flesjes klaarstaan.</p></div>`,
      "Aanvinken, prijs bepalen, en in Lightspeed zetten. Pas zichtbaar maken als de flesjes klaarstaan.");
  } }).catch(e => { console.error(e); process.exit(1); });
