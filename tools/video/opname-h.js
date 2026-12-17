/* Video H — "Je winkelcijfers lezen" (intern, voor Jack). Gebruik: node tools/video/opname-h.js
   ALLE omzet, orders, aantallen en synctijden zijn verzonnen (label in beeld). Productnamen en prijzen komen uit de
   openbare catalogus. Het ophalen is nagebootst: ws-ls-sync wordt niet aangeroepen. */
const neemOp = require("./basis.js"), W = require("./nep-winkel.js");
/* Vast op 10.20 uur vandaag, zodat de tijden in beeld kloppen, ook bij een opname in de nacht. */
const NU = new Date().setHours(10, 20, 0, 0), UUR = 36e5, DAG = 864e5, iso = ms => new Date(ms).toISOString();
let bij = false; /* bij: orders zijn opgehaald */
const VROEG = NU - 2 * DAG;
const ORDERS = Array.from({ length: 60 }, (_, i) => {
  const a = NU - 25 * 6e4 - i * 2.6 * UUR, s = W.schud(i + 7), weg = i === 11, open = i === 3 || i === 9, vers = i < 8 || i === 12;
  return { ls_id: 900000 - i, nummer: "VOORBEELD-" + (1060 - i), aangemaakt: iso(a), bedrag_incl: Math.round(25 + s * 170) + .95, land: ["nl", "nl", "nl", "be", "de"][Math.floor(W.schud(i + 90) * 5)],
    status: weg ? "cancelled" : open ? "processing_awaiting_payment" : vers ? "processing_awaiting_shipment" : "completed_shipped",
    betaalstatus: weg || open ? "not_paid" : "paid", verzendstatus: weg || open || vers ? "not_shipped" : "shipped" }; });
const zicht = () => ORDERS.filter(o => bij || Date.parse(o.aangemaakt) < VROEG), telt = o => !/cancel/.test(o.status);
const verz = o => o.verzendstatus !== "shipped" && telt(o), onbet = o => o.betaalstatus !== "paid" && telt(o);
const som = l => ({ omzet: l.reduce((s, o) => s + o.bedrag_incl, 0), orders: l.length });
const begin = new Date(new Date().setHours(0, 0, 0, 0)).getTime();
/* Dertig dagen: de laatste dagen volgen uit de orders hierboven, de dagen ervoor zijn los verzonnen. */
const perDag = () => Array.from({ length: 30 }, (_, i) => { const d = begin - (29 - i) * DAG, l = zicht().filter(o => telt(o) && Date.parse(o.aangemaakt) >= d && Date.parse(o.aangemaakt) < d + DAG);
  const r = i > 23 ? som(l) : { orders: 5 + Math.floor(W.schud(i + 40) * 7), omzet: 0 }; if (i <= 23) r.omzet = Math.round(r.orders * (85 + W.schud(i + 60) * 45)); return { d: iso(d + 12 * UUR).slice(0, 10), ...r }; });
const tot = l => ({ omzet: l.reduce((s, x) => s + x.omzet, 0), orders: l.reduce((s, x) => s + x.orders, 0) });
function dashboard() {
  const p = perDag(), m = tot(p); return { vandaag: p[29], gisteren: p[28], d7: tot(p.slice(-7)), d30: { ...m, gem: m.omzet / m.orders }, per_dag: p, orders_totaal: 214,
    te_verzenden: zicht().filter(verz).length, niet_betaald: zicht().filter(onbet).length,
    catalogus: { producten: W.producten.length, zichtbaar: W.producten.length - 310, uitverkocht: W.producten.filter(x => !x.ws_ls_varianten[0].voorraad).length },
    sync: { catalogus: iso(begin + 2.1 * UUR), orders: iso(bij ? NU : VROEG) } };
}
const regel = (ms, onderdeel, soort, p, v, status = "ok", melding = "") => ({ gestart_op: iso(ms), klaar_op: iso(ms + 12e4), onderdeel, soort, status, melding, producten_bijgewerkt: p, varianten_bijgewerkt: v });
const LOG = [regel(begin + 2 * UUR, "prijzen", "volledig", 0, 7012), regel(VROEG, "orders", "incrementeel", 14, 0), regel(begin - 22 * UUR, "prijzen", "volledig", 0, 7012),
  regel(begin - 33 * UUR, "catalogus", "incrementeel", 0, 0, "fout", "verbinding verbroken"), regel(begin - 33.5 * UUR, "catalogus", "incrementeel", 9, 9)].sort((a, b) => b.gestart_op.localeCompare(a.gestart_op));

neemOp({ letter: "h", start: "/#/admin/start",
  voor: async (ctx, { json }) => {
    await ctx.route("**/rest/v1/ws_toegang**", r => json(r, { naam: "Jack", rol: "beheer" }));
    await ctx.route("**/rest/v1/ws_ls_producten**", r => /ls_aangemaakt/.test(r.request().url()) ? json(r, []) : W.productenRoute(r));
    await ctx.route("**/rest/v1/rpc/ws_ls_dashboard**", r => json(r, dashboard()));
    await ctx.route("**/rest/v1/rpc/ws_koppeling_zet**", r => json(r, 0));
    await ctx.route("**/rest/v1/ws_ls_sync_log**", r => json(r, LOG));
    await ctx.route("**/rest/v1/ws_ls_orders**", r => { const u = decodeURIComponent(r.request().url()); return W.blad(r, zicht().filter(/verzendstatus\.neq/.test(u) ? verz : /betaalstatus\.neq/.test(u) ? onbet : () => true)); });
    await ctx.route("**/functions/v1/ws-ls-sync**", async r => {
      const b = JSON.parse(r.request().postData()); await new Promise(s => setTimeout(s, 1300));
      if (b.onderdeel === "orders") {
        if (!b.log_id) return json(r, { status: "verder", soort: b.soort, onderdeel: "orders", log_id: 1, fase: "orders", pagina: 1, producten: 0, varianten: 0 });
        const n = ORDERS.length - zicht().length; bij = true; LOG.unshift(regel(NU, "orders", b.soort, n, 0)); return json(r, { status: "ok", onderdeel: "orders", orders: n });
      }
      LOG.unshift(regel(NU + 3 * 6e4, "catalogus", b.soort, 3, 3)); return json(r, { status: "ok", onderdeel: "catalogus", producten: 3, varianten: 3 });
    });
    await ctx.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { const d = document.createElement("div"); d.textContent = "Voorbeeldcijfers, geen echte omzet";
      d.style.cssText = "position:fixed;right:28px;bottom:24px;z-index:2147483600;background:#2b1d16;color:#fff;font:600 20px system-ui,sans-serif;padding:12px 20px;border-radius:10px;pointer-events:none"; document.body.appendChild(d); }));
  },
  klaar: async ({ page }) => { await page.waitForFunction(() => WS.geladen, null, { timeout: 20000 }); },
  scenes: async ({ page, wacht, klik, wijs, typ, kaart, scene, menu, boven, scrolNaar }) => {
    const kpis = page.locator(".adm-main .kpis"), kpi = t => page.locator(".adm-main .kpi").filter({ hasText: t }).first(), knop = t => page.locator(".adm-main button").filter({ hasText: t }).first(), tabel = page.locator(".adm-main table.atable").first();
    await kaart("H0", `<div><h1>Je winkelcijfers lezen</h1><p>Dashboard, orders, producten en sync.<br>Alle cijfers in deze video zijn verzonnen.</p></div>`,
      "In deze video lees je je winkelcijfers in het beheer. Alle bedragen en orders die je ziet, zijn verzonnen.");
    await scene("H1", "Ga onder Winkel naar Winkeldashboard. Bovenaan staat je omzet van vandaag, van zeven dagen en van dertig dagen, met het aantal orders erbij. De omzet is inclusief btw, en zonder geannuleerde orders.", async () => {
      await klik(menu("Winkeldashboard"), 600); await kpis.first().waitFor({ timeout: 8000 }); await boven(400);
      await wijs(kpi("Omzet vandaag"), 1900); await wijs(kpi("Omzet 7 dagen"), 1700); await wijs(kpi("Omzet 30 dagen"), 1900);
    });
    await scene("H2", "Kijk altijd eerst naar deze regel. Daar staat tot wanneer de cijfers zijn bijgewerkt. Hier zijn de orders twee dagen oud, dus de omzet van vandaag staat op nul. Orders komen niet vanzelf binnen. Die haal je zelf op.", async () => {
      await wijs(page.locator(".adm-main p").filter({ hasText: "Bijgewerkt tot de laatste sync" }), 5200); await wijs(kpi("Omzet vandaag"), 3000);
    });
    await scene("H3", "Dat doe je bij Orders. Klik op Alleen nieuwe en gewijzigde, en laat dit tabblad open tot je de melding ziet dat de orders zijn opgehaald.", async () => {
      await klik(menu("Orders"), 900); await tabel.waitFor({ timeout: 8000 }); await boven(300); await klik(knop("Alleen nieuwe en gewijzigde"), 300);
      await page.waitForFunction(() => !LS.bezig && LO.rij, null, { timeout: 12000 }); await wacht(1500);
    });
    await scene("H4", "Per order zie je het bedrag, en of hij is betaald en verzonden. Namen en adressen staan er niet bij, die blijven in Lightspeed. Na negentig dagen verdwijnt een order uit dit overzicht.", async () => {
      const r = tabel.locator("tr").nth(1); await wijs(r.locator("td").nth(2), 1700); await wijs(r.locator("td").nth(3), 1400); await wijs(r.locator("td").nth(4), 1600);
    });
    await scene("H5", "Met Nog te verzenden en Niet betaald zie je meteen wat aandacht vraagt. Afhandelen doe je in Lightspeed.", async () => {
      await klik(page.locator(".bfil").filter({ hasText: "Nog te verzenden" }), 2200); await klik(page.locator(".bfil").filter({ hasText: "Niet betaald" }), 1500);
    });
    await scene("H6", "Terug op het dashboard zijn de cijfers bijgewerkt. In de grafiek is elke staaf één dag, en vandaag staat rechts. Daaronder zie je hoeveel orders je nog moet verzenden, en hoeveel er niet zijn betaald.", async () => {
      await klik(menu("Winkeldashboard"), 900); await kpis.first().waitFor({ timeout: 8000 }); await boven(300); await wijs(kpi("Omzet vandaag"), 1600);
      await wijs(page.locator(".adm-main .sync-box svg"), 3600); await wijs(kpis.nth(1), 2400);
    });
    await scene("H7", "Bij Producten zoek je een fles op naam. Je ziet de prijs, de voorraad, en of hij zichtbaar is in de winkel.", async () => {
      await klik(menu("Producten"), 700); await tabel.waitFor({ timeout: 8000 }); await boven(300); await typ(page.locator('input[placeholder="Zoek op naam…"]').first(), "glengoyne 12");
      await page.waitForFunction(() => LS.zoek === "glengoyne 12" && LS.prod && !LS.laden, null, { timeout: 8000 }); await wacht(500); await wijs(tabel.locator("tr").nth(1), 1300);
    });
    await scene("H8", "Prijzen en voorraad worden elke nacht vanzelf gelezen. Heb je overdag een nieuwe fles in Lightspeed gezet, en wil je die meteen zien? Ga dan naar Lightspeed-sync, en klik op Alleen wijzigingen.", async () => {
      await klik(menu("Lightspeed-sync"), 900); await tabel.waitFor({ timeout: 8000 }); await boven(300);
      await wijs(tabel.locator("tr").filter({ hasText: "nachtelijk" }).first(), 3200); await klik(knop("Alleen wijzigingen"), 300); await page.waitForFunction(() => !LS.bezig && LS.log, null, { timeout: 12000 }); await wacht(1200);
    });
    await scene("H9", "In deze lijst zie je of het ophalen is gelukt. Staat er Fout, probeer het dan nog een keer. Lukt het dan weer niet, geef het door.", async () => {
      await wijs(tabel.locator("tr").nth(1), 2600); await wijs(tabel.locator("tr").filter({ hasText: "Fout" }).first(), 2600);
    });
    await kaart("H10", `<div><h1>Kort gezegd</h1><p>Eerst kijken tot wanneer het is bijgewerkt,<br>zo nodig orders ophalen, dan pas lezen.<br>Wijzigen doe je in Lightspeed.</p></div>`,
      "Kijk eerst tot wanneer het is bijgewerkt, en haal zo nodig de orders op. Wijzigen kan hier niet, dat doe je in Lightspeed. Je kunt dus niets stukmaken.");
  } }).catch(e => { console.error(e); process.exit(1); });
