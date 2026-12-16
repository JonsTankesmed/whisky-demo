/* Video D — "Inloggen en je weg vinden" (intern, voor Jack en medewerkers). Gebruik: node tools/video/opname-d.js
   Alles nagebootst op de proefsite: het adres en wachtwoord in beeld bestaan niet. Omzet en orders worden
   alleen in het menu aangewezen, nooit geopend. */
const neemOp = require("./basis.js");
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url"), EIND = 4102444800;
const GEBRUIKER = { id: "00000000-0000-0000-0000-00000000000a", aud: "authenticated", role: "authenticated", email: "naam@voorbeeld.nl", app_metadata: {}, user_metadata: {} };
const SESSIE = { access_token: b64({ alg: "HS256", typ: "JWT" }) + "." + b64({ sub: GEBRUIKER.id, exp: EIND }) + ".proef", refresh_token: "proef", token_type: "bearer", expires_in: 999999, expires_at: EIND, user: GEBRUIKER };

neemOp({ letter: "d", start: "/?bezoeker#/admin/start",
  voor: async (ctx, { json }) => {
    await ctx.route("**/auth/v1/token**", async r => { await new Promise(k => setTimeout(k, 500)); return json(r, SESSIE); });
    await ctx.route("**/auth/v1/user", r => json(r, GEBRUIKER));
    await ctx.route("**/rest/v1/ws_toegang**", r => json(r, { naam: "Jack", rol: "beheer" }));
  },
  scenes: async ({ page, wacht, klik, wijs, typ, kaart, scene, menu, boven, scrolNaar }) => {
    await kaart("D0", `<div><h1>Inloggen en je weg vinden</h1><p>Zo kom je in het beheer, en zo is het ingedeeld.</p></div>`,
      "In deze video zie je hoe je in het beheer komt, en waar je wat vindt.");
    await kaart("D1", `<div><h1>Het adres</h1><div class="adres">adres van je site<b>/#/admin</b></div><p>Maak er een bladwijzer van.</p></div>`,
      "Het beheer zit in je eigen site. Zet achter het adres: schuine streep, hekje, schuine streep, admin. Maak er meteen een bladwijzer van, dan hoef je het niet te onthouden.");
    await scene("D2", "Je komt binnen op het Overzicht. Hier staat wat er op je wacht. Zonder inloggen kun je rondkijken, maar niets opslaan.", async () => {
      await wacht(800); await wijs(page.locator(".ov-card h4").first(), 2200);
    });
    await scene("D3", "Open een onderdeel, bijvoorbeeld Nieuwe flessen. Daar staat het inlogvak. Heb je nog geen wachtwoord, of ben je het kwijt? Vul je e-mailadres in en klik op de link eronder. Je krijgt een mail waarmee je zelf een wachtwoord kiest.", async () => {
      await klik(menu("Nieuwe flessen"), 1000);
      await wijs(page.locator(".wslogin").first(), 1500);
      await typ(page.locator("#wsmail"), "naam@voorbeeld.nl");
      await klik(page.locator(".wslogin a").filter({ hasText: "Wachtwoord vergeten" }).first(), 900);
      await wijs(page.locator(".wsmelding").first(), 2600);
    });
    await scene("D4", "Heb je een wachtwoord? Vul dan beide velden in en klik op Inloggen. Op dit apparaat blijf je daarna ingelogd.", async () => {
      await typ(page.locator("#wsmail"), "naam@voorbeeld.nl", 35);
      await typ(page.locator("#wsww"), "een zin van vijf woorden", 35);
      await klik(page.locator(".wslogin button").filter({ hasText: "Inloggen" }).first(), 300);
      await page.waitForFunction(() => WS.gebruiker && WS.geladen && document.querySelector(".wsstatus"), null, { timeout: 8000 });
      await page.evaluate(() => { WS.melding = ""; });
      await wacht(600); await wijs(page.locator(".wsstatus").first(), 1800);
    });
    await scene("D5", "In deze regel zie je dat je bent ingelogd. Hier wijzig je ook je wachtwoord. Kies er een van minstens tien tekens. Een korte zin is sterk en goed te onthouden.", async () => {
      await klik(page.locator(".wsstatus a").filter({ hasText: "wachtwoord wijzigen" }).first(), 900);
      await wijs(page.locator(".wswwvak"), 4200);
      await klik(page.locator(".wswwvak button").filter({ hasText: "Annuleren" }), 600);
    });
    await scene("D6", "Links staat het menu. Onder Werkt al doe je je dagelijkse werk. Bij Nieuwe flessen keur je een nieuwe fles goed. Bij Acties en banners zet je een aanbieding op de site. En met de Beeldtool maak je een productfoto op.", async () => {
      await klik(menu("Overzicht"), 500); await boven(400);
      await wijs(page.locator(".agrp").filter({ hasText: "Werkt al" }), 1800);
      await wijs(menu("Nieuwe flessen"), 2300); await wijs(menu("Acties en banners"), 2700); await wijs(menu("Beeldtool"), 1900);
    });
    await scene("D7", "Onder Winkel staan je gegevens uit Lightspeed, zoals orders, producten en samples. Die zie je alleen als je bent ingelogd. Je omzet en orders openen we in deze video niet.", async () => {
      await wijs(page.locator(".agrp").filter({ hasText: "Winkel" }), 1500);
      await wijs(menu("Producten"), 1700); await wijs(menu("Samples"), 1900);
    });
    await scene("D8", "Onder Vindbaarheid staat alles voor Google. Een marketingbureau krijgt een eigen inlog en ziet dan alleen dit deel.", async () => {
      await wijs(page.locator(".agrp").filter({ hasText: "Vindbaarheid" }), 1800);
      await wijs(menu("SEO-teksten"), 1800);
    });
    await scene("D9", "Bovenaan een onderdeel staat een gekleurde balk. Groen betekent: dit werkt, met echte gegevens. Goud betekent: dit is nog in voorbereiding.", async () => {
      await klik(menu("Acties en banners"), 700); await boven(500);
      await wijs(page.locator(".echtband").first(), 2400);
      await klik(menu("Verwijzingen"), 700); await boven(500);
      await wijs(page.locator(".bouwband").first(), 2400);
    });
    await scene("D10", "Werk je op een computer die je met anderen deelt? Klik dan op uitloggen als je klaar bent.", async () => {
      await klik(menu("Nieuwe flessen"), 700); await boven(400);
      await klik(page.locator(".wsstatus a").filter({ hasText: "uitloggen" }).first(), 900);
      await page.waitForFunction(() => !WS.gebruiker && document.getElementById("wsmail"), null, { timeout: 6000 });
    });
    await kaart("D11", `<div><h1>Kort gezegd</h1><p>Bladwijzer maken, één keer inloggen,<br>en links het onderdeel kiezen.</p></div>`,
      "Bladwijzer maken, één keer inloggen, en links kies je het onderdeel. Voor acties, nieuwe flessen, de sommelier en de beeldtool is er een eigen video.");
  } }).catch(e => { console.error(e); process.exit(1); });
