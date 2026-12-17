/* Video I — "Vindbaarheid" (intern, voor Jack). Gebruik: node tools/video/opname-i.js
   Alle teksten, verwijzingen en de GTM-code zijn verzonnen voorbeelden (label in beeld); het marketingbureau heeft
   nog niets ingevuld. Akkoord en Afwijzen zijn nagebootst: er gaat niets naar Supabase en niets naar Google. */
const neemOp = require("./basis.js"), fs = require("fs"), path = require("path");
const CAT = new Function(fs.readFileSync(path.resolve(__dirname, "../../catalogus-lokaal.js"), "utf8") + ";return CATALOGUS_LOKAAL")();
const GOED = "product:6636575", FOUT = "product:100224426"; /* Glengoyne 12 en Arran Quarter Cask */
const NU = new Date().setHours(10, 20, 0, 0), iso = ms => new Date(ms).toISOString();
const seo = (sleutel, titel, omschrijving, extra = {}) => ({ sleutel, soort: sleutel.split(":")[0], titel, omschrijving, status: "concept", herkomst: "handmatig", opnieuw: false, gewijzigd_op: iso(NU - 864e5), ...extra });
const SEO = [
  seo("pagina:collectie", "Whisky kopen: de hele collectie | Whiskysite.nl",
    "Meer dan 10.000 flessen whisky op voorraad, van Schotse single malt tot Japanse blends. Zoek op smaak, streek of prijs en bestel bij Whiskysite.nl."),
  seo("gids:streek/islay", "Whisky van Islay: stokerijen en smaak | Whiskysite.nl",
    "Alles over whisky van Islay: de stokerijen, de rokerige stijl en waar die vandaan komt. Met flessen uit onze collectie om te ontdekken."),
  seo(GOED, "Glengoyne 12 Years Old 70 cl 43% | Whiskysite.nl",
    "Glengoyne 12 kopen: een ongeturfde Highland single malt van 43%. Bekijk het smaakprofiel, proef eerst een sample en bestel bij Whiskysite.nl."),
  seo(FOUT, "Arran Quarter Cask | Goedkoopste van Nederland",
    "Arran Quarter Cask 56,2% met gratis verzending. Altijd de laagste prijs van Nederland. Voor 16 uur besteld, morgen in huis."),
  /* Automatisch geschreven en al goedgekeurd bij Nieuwe flessen: alleen voor de tellers in het blok. */
  ...CAT.slice(0, 12).map(p => seo("product:" + p.id, p.name, "", { herkomst: "automatisch", status: "akkoord_profiel" }))
];
const RED = [
  { id: 1, oud_pad: "/blog/whisky-van-islay/", nieuw_pad: "/gids/streek/islay", opmerking: "oud blogartikel", status: "concept" },
  { id: 2, oud_pad: "/ierse-whiskey/", nieuw_pad: "/gids/land/ierland", opmerking: "", status: "concept" },
  { id: 3, oud_pad: "/japanse-whisky/", nieuw_pad: "/gids/land/japan", opmerking: "", status: "akkoord" }
].map(x => ({ ...x, gemaakt_op: iso(NU - 2 * 864e5) }));
const INST = [{ sleutel: "gtm_id", voorstel: "GTM-AB12CD3", actief: null }, { sleutel: "utm_standaard", voorstel: "utm_source=<bron>&utm_medium=<soort>&utm_campaign=<naam>", actief: null }];

neemOp({ letter: "i", start: "/#/admin/start",
  voor: async (ctx, { json }) => {
    await ctx.route("**/rest/v1/ws_toegang**", r => json(r, { naam: "Jack", rol: "beheer" }));
    /* Zoals PostgREST: lijst bij GET, bij PATCH de gewijzigde rij (één object als de site .single() vraagt). */
    const tabel = (rijen, sleutel) => r => {
      const q = r.request(), u = new URL(q.url()), eq = decodeURIComponent((u.searchParams.get(sleutel) || "").replace(/^eq\./, ""));
      if (q.method() === "GET") return json(r, rijen);
      const rij = rijen.find(x => String(x[sleutel]) === eq); if (!rij) return json(r, [], 404);
      Object.assign(rij, JSON.parse(q.postData()));
      return json(r, /object/.test(q.headers().accept || "") ? rij : [rij]);
    };
    await ctx.route("**/rest/v1/ws_seo?**", tabel(SEO, "sleutel"));
    await ctx.route("**/rest/v1/ws_redirects**", tabel(RED, "id"));
    await ctx.route("**/rest/v1/ws_instellingen**", tabel(INST, "sleutel"));
    await ctx.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const d = document.createElement("div"); d.textContent = "Voorbeeldteksten, verzonnen";
      d.style.cssText = "position:fixed;right:28px;bottom:24px;z-index:2147483600;background:#2b1d16;color:#fff;font:600 20px system-ui,sans-serif;padding:12px 20px;border-radius:10px;pointer-events:none"; document.body.appendChild(d); }));
  },
  klaar: async ({ page }) => { await page.waitForFunction(() => WS.geladen, null, { timeout: 20000 }); },
  scenes: async ({ page, wacht, klik, wijs, kaart, scene, menu, boven, scrolNaar }) => {
    const kaartVan = k => page.locator(".adm-main .sync-box").filter({ has: page.locator(`button[onclick*="'${k}'"]`) }).first();
    const knopIn = (loc, t) => loc.locator("button").filter({ hasText: new RegExp("^" + t + "$") }).first();
    const tabel = page.locator(".adm-main table.atable");

    await kaart("I0", `<div><h1>Vindbaarheid</h1><p>Alles voor Google: wat het marketingbureau voorbereidt,<br>en wat jij goedkeurt.</p></div>`,
      "In deze video zie je hoe Vindbaarheid werkt: alles voor Google. Het marketingbureau bereidt het voor, en jij keurt het goed.");
    await scene("I1", "Op het overzicht staat Vindbaarheid bij wat op jou wacht. Klik erop, en je ziet meteen wat het bureau heeft voorgesteld.", async () => {
      const tegel = page.locator(".ov-taak a").filter({ hasText: "Vindbaarheid" }).first();
      await scrolNaar(tegel, "center", 900); await wijs(tegel.locator(".."), 2400); await klik(tegel, 900);
      await page.waitForFunction(() => VB.seo && VB.red, null, { timeout: 10000 }); await boven(400);
    });
    await scene("I2", "Vindbaarheid heeft vier bladen. Het bureau krijgt straks een eigen inlog, en ziet dan alleen dit deel. Je omzet, je orders en je beoordelingen ziet het niet.", async () => {
      await wijs(page.locator(".adm-side .agrp").filter({ hasText: "Vindbaarheid" }), 1500);
      for (const t of ["SEO-teksten", "Verwijzingen", "Meten", "Downloads"]) await wijs(menu(t), 900);
    });
    await scene("I3", "De gouden balk betekent: voorbereiding. In Google werkt dit pas als de nieuwe site live staat, met een eigen adres voor elke pagina.", async () => {
      await wijs(page.locator(".adm-main .bouwband").first(), 5200);
    });
    await scene("I4", "Per pagina staat er een titel en een korte omschrijving, zoals Google ze laat zien. Met dit vinkje zie je alleen wat op je akkoord wacht.", async () => {
      await wijs(page.locator(".adm-main label").filter({ hasText: "Alleen wachtend op akkoord" }), 2200); await wijs(kaartVan("pagina:collectie"), 3400);
    });
    await scene("I5", "Lees de tekst na. Klopt hij, klik dan op Akkoord. Hij verdwijnt uit deze lijst.", async () => {
      const k = kaartVan(GOED); await scrolNaar(k, "center", 700); await wijs(k, 1600); await klik(knopIn(k, "Akkoord"), 1400);
    });
    await scene("I6", "Belooft een tekst iets wat niet klopt, zoals gratis verzending of de laagste prijs? Klik dan op Afwijzen. Het bureau ziet dat, en past hem aan.", async () => {
      const k = kaartVan(FOUT); await scrolNaar(k, "center", 900); await wijs(k, 3600); await klik(knopIn(k, "Afwijzen"), 1400);
    });
    await scene("I7", "Teksten voor nieuwe flessen schrijft het beheer zelf. Die keur je goed bij Nieuwe flessen, samen met de rest van de fles.", async () => {
      await boven(500); await wijs(page.locator(".adm-main .sync-box").filter({ hasText: "Automatische teksten voor nieuwe flessen" }), 3800);
    });
    await scene("I8", "Bij Verwijzingen staan oude adressen van je huidige site, met het nieuwe adres waar ze naartoe gaan. Zo houd je je plek in Google. De adressen van je producten blijven gelijk.", async () => {
      await klik(menu("Verwijzingen"), 900); await tabel.waitFor({ timeout: 8000 }); await boven(300);
      await wijs(tabel.locator("tr").nth(1), 1800); await klik(knopIn(tabel.locator("tr").nth(1), "Akkoord"), 800); await wijs(tabel.locator("tr").nth(2), 1000);
    });
    await scene("I9", "Bij Meten komt de code van Google Tag Manager. Die gaat pas aan als jij hem actief zet. En er wordt pas gemeten als de bezoeker toestemming geeft in de cookiebanner.", async () => {
      await klik(menu("Meten"), 900); await boven(300); const box = page.locator(".adm-main .sync-box").filter({ hasText: "GTM-container" });
      await wijs(box, 1800); await wijs(knopIn(box, "Zet actief"), 1500); await wijs(page.locator(".adm-main p").filter({ hasText: "Consent Mode" }), 1500);
    });
    await scene("I10", "Bij Downloads haalt het bureau werkbestanden op, zoals een sitemap en een productfeed. Het zijn concepten. Er gaat nog niets naar Google.", async () => {
      await klik(menu("Downloads"), 900); await boven(300);
      for (const t of ["Adreslijst", "Concept-sitemap", "Concept-productfeed"]) await wijs(page.locator(".adm-main .ov-taak").filter({ hasText: t }), 900);
    });
    await kaart("I11", `<div><h1>Kort gezegd</h1><p>Het bureau stelt voor, jij keurt goed.<br>Naar Google gaat het pas na de livegang.</p></div>`,
      "Kort gezegd: het bureau stelt voor, en jij keurt goed. Naar Google gaat het pas na de livegang.");
  } }).catch(e => { console.error(e); process.exit(1); });
