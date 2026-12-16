/* Video E — "De AI-sommelier" (intern, voor Jack en medewerkers). Gebruik: node tools/video/opname-e.js
   De sommelier wordt in deze opname niet aangeroepen (geen kosten, geen regels in het logboek). De antwoorden
   in beeld zijn wel echt: letterlijk uit de meting van de sommelier (antwoorden-e.json, vragen goud-4, k07 en k02).
   Prijs, voorraad en samples op de kaartjes komen uit de catalogus van de site. De cijfers en gesprekken in het
   beheer zijn nagebootst; er staat geen gesprek van een echte klant in. */
const neemOp = require("./basis.js"), A = require("./antwoorden-e.json");
const dag = n => new Date(Date.now() - n * 864e5), d10 = n => dag(n).toISOString().slice(0, 10);
/* Verzonnen rond bedrag: de echte kosten per vraag horen niet in deze openbare repo. */
const PER_VRAAG = .05;
const rij = (id, uur, k, duim, extra = {}) => ({ id, gemaakt: new Date(Date.now() - uur * 36e5).toISOString(), sessie: "voorbeeld-" + id, beurt: 1, vraag: A[k].vraag, antwoord: A[k].tekst,
  flessen: [], stukken: [], model: A[k].model, kosten_eur: PER_VRAAG, eerste_ms: A[k].eerste_ms, duur_ms: A[k].duur_ms, verwijderd: 0, duim, terugval: false, fout: null, ...extra });
const STAND = { id: 1, aan: true, dagplafond_eur: 5, maandplafond_eur: 50, max_vragen_uur: 20, max_vragen_dag: 60 };
const DAGEN = [[0, 9, 3, 0], [1, 14, 4, 1], [2, 11, 2, 0]].map(([n, v, o, m]) => ({ dag: d10(n), vragen: v, kosten_eur: v * PER_VRAAG, duim_op: o, duim_neer: m, terugval: 0, eerste_ms_mediaan: 3100 }));
const LOG = [rij(3, 1, "goud-4", 1), rij(2, 3, "k07", null), rij(1, 26, "k02", -1)];
const BRON = [["lightspeed", .3], ["oordelen", .1], ["catalogus", 2], ["kennisbank", 1]].map(([o, n]) => ({ onderdeel: o, bijgewerkt: dag(n).toISOString(), aantal: null, toelichting: "" }));

neemOp({ letter: "e", start: "/#/", verberg: "#gate,#pass,.demo-banner",
  voor: async (ctx, { json }) => {
    await ctx.route("**/rest/v1/ws_toegang**", r => json(r, { naam: "Jack", rol: "beheer" }));
    await ctx.route("**/rest/v1/ws_sommelier_stand**", r => json(r, STAND));
    await ctx.route("**/rest/v1/ws_sommelier_kosten_dag**", r => json(r, DAGEN));
    await ctx.route("**/rest/v1/ws_sommelier_log**", r => json(r, LOG));
    await ctx.route("**/rest/v1/ws_sommelier_bron**", r => json(r, BRON));
    await ctx.route("**/rest/v1/ws_sommelier_goud**", r => r.request().method() === "GET" ? json(r, []) : json(r, [].concat(JSON.parse(r.request().postData())), 201));
    /* De stroom van ws-sommelier, in hetzelfde formaat: status, tekst, fles, bron, klaar. */
    await ctx.addInitScript(A => {
      const echt = window.fetch.bind(window), slaap = ms => new Promise(k => setTimeout(k, ms));
      window.fetch = async (url, opt) => {
        if (!/\/functions\/v1\/ws-sommelier/.test(String(url && url.url || url))) return echt(url, opt);
        const vraag = JSON.parse(opt.body); if (vraag.duim) return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
        const q = vraag.gesprek[vraag.gesprek.length - 1].tekst, a = Object.values(A).find(x => x.vraag === q);
        if (!a) return new Response("{}", { status: 503, headers: { "Content-Type": "application/json" } });
        const enc = new TextEncoder(), flessen = [], refs = [];
        const stroom = new ReadableStream({ async start(c) {
          const st = e => c.enqueue(enc.encode(JSON.stringify(e) + "\n"));
          /* Het tweede antwoord komt sneller in beeld, anders valt er een lange stilte. */
          const vlot = vraag.gesprek.length > 1; let n = 0;
          await slaap(vlot ? 300 : 700); st({ t: "status", s: a.status }); await slaap(vlot ? 500 : 1300);
          for (const deel of a.tekst.split(/(\[\[(?:fles|bron):[^\]]+\]\])/)) {
            const m = /^\[\[(fles|bron):([^\]]+)\]\]$/.exec(deel);
            if (m) { const l = m[1] === "fles" ? flessen : refs; if (!l.includes(m[2])) l.push(m[2]); st({ t: m[1], id: m[2] }); }
            else for (const w of deel.match(/\s*\S+\s*/g) || [deel]) { st({ t: "tekst", d: w }); if (!vlot || ++n % 3 === 0) await slaap(17); }
          }
          const kaarten = flessen.map(id => { const p = CAT.find(x => String(x.id) === id), s = CAT.find(x => x._sample && String(x._ouder) === id && x._voorraad !== false);
            return { id, naam: p.name, stokerij: p.dist, streek: p.region, land: p.country, prijs: p.price, voorraad: p._voorraad !== false, sample_id: s ? String(s.id) : null, sample_prijs: s ? s.price : null, nieuw: false, bijgewerkt: new Date(Date.now() - 36e5).toISOString() }; });
          st({ t: "klaar", log_id: 3, kaarten, bronnen: refs.map(r => ({ id: r, ...a.bronnen[r] })) }); c.close();
        } });
        return new Response(stroom, { status: 200, headers: { "Content-Type": "application/x-ndjson" } });
      };
    }, A);
  },
  klaar: async ({ page }) => { await page.waitForFunction(() => WS.geladen && document.querySelector(".hero"), null, { timeout: 20000 }); },
  scenes: async ({ page, wacht, klik, wijs, typ, beweeg, kaart, scene, menu, boven, scrolNaar, naar }) => {
    const klaar = () => page.waitForFunction(() => !SOM.bezig, null, { timeout: 60000 });
    const laatste = () => page.locator("#somB .msg.ai").last();
    const inSom = async (loc, blok = "center") => { await loc.evaluate((e, b) => e.scrollIntoView({ behavior: "smooth", block: b }), blok); await wacht(800); };
    const kop = t => page.locator(".sombh").filter({ hasText: t }).first();
    await kaart("E0", `<div><h1>De AI-sommelier</h1><p>Wat je klant ermee kan,<br>en hoe jij meekijkt in het beheer.</p></div>`,
      "In deze video zie je wat de sommelier voor je klanten doet, en hoe je hem in het beheer in de gaten houdt.");
    await scene("E1", "Rechtsonder op elke pagina staat de knop AI Sommelier. Een klant klikt erop en stelt zijn vraag in gewone taal. Bijvoorbeeld: een rokerige whisky die niet te medicinaal is, rond de vijftig euro.", async () => {
      await wijs(page.locator(".fab"), 1600); await klik(page.locator(".fab"), 900);
      await typ(page.locator("#somQ"), A["goud-4"].vraag, 50); await wacht(400);
    });
    await scene("E2", "De sommelier zoekt in je hele catalogus en vergelijkt de smaakprofielen. Het antwoord verschijnt terwijl hij het schrijft. Hij legt bij elke fles uit waarom die past.", async () => {
      await klik(page.locator("#somBr"), 500);
      await klik(page.locator(".som-i button").first(), 300); await klaar(); await wacht(300);
    });
    await scene("E3", "Onder het antwoord staan de flessen, met de prijs en voorraad uit Lightspeed. De klant legt een fles meteen in het mandje, of probeert eerst een sample.", async () => {
      const k = laatste().locator(".somkaart"); await inSom(k.first(), "start");
      await wijs(k.nth(0), 1900); await wijs(k.nth(0).locator("button").filter({ hasText: "In mandje" }), 1700); await wijs(k.nth(0).locator("button").filter({ hasText: "Sample" }), 1700);
    });
    await scene("E4", "Hij beantwoordt ook vragen over whisky zelf. Dat doet hij uit jullie eigen kennisbank, en hij zet de bronnen eronder.", async () => {
      await typ(page.locator("#somQ"), A.k07.vraag, 12); await klik(page.locator(".som-i button").first(), 300); await klaar(); await wacht(300);
      await inSom(laatste().locator(".sombronnen")); await wijs(laatste().locator(".sombronnen"), 2200);
    });
    await scene("E5", "Met een duim laat de klant weten of het antwoord nuttig was. Dat zie jij straks terug. Bij Privacy leest hij wat er met zijn vraag gebeurt.", async () => {
      await inSom(laatste().locator(".somduim")); await klik(laatste().locator(".somduim button").first(), 1300);
      await klik(page.locator("#somPk"), 500); await wacht(2600); await klik(page.locator("#somPk"), 500);
    });
    await scene("E6", "Nu het beheer. Ga naar Sommelier. Bovenaan zie je of hij aanstaat, en wat hij vandaag en deze maand heeft gekost. Er geldt een plafond per dag en per maand. Is dat bereikt, dan krijgt de klant eenvoudig advies, zonder kosten.", async () => {
      await page.evaluate(() => somToggle()); await naar("#/admin/start", 900); await boven(300);
      await klik(menu("Sommelier"), 900); await page.locator(".sombst").waitFor({ timeout: 8000 }); await boven(300);
      const b = page.locator(".sombst > div"); await wijs(b.nth(0), 2300); await wijs(b.nth(1), 2300); await wijs(b.nth(2), 2600);
    });
    await scene("E7", "Daaronder staat hoe actueel zijn kennis is. Prijs en voorraad komen live uit Lightspeed. Jouw oordelen over smaak neemt hij direct over.", async () => {
      const t = page.locator(".sombt").first(); await wijs(t, 2600);
      await wijs(t.locator("tr").nth(1), 2200); await wijs(t.locator("tr").nth(2), 2400);
    });
    await scene("E8", "Bij Gesprekken lees je wat klanten vragen en wat de sommelier antwoordt. Klik op een vraag om het hele antwoord te zien. We bewaren geen naam en geen IP-adres, en na negentig dagen worden gesprekken gewist.", async () => {
      await scrolNaar(kop("Gesprekken"), "start", 900); await page.evaluate(() => window.scrollBy({ top: -150, behavior: "smooth" })); await wacht(600);
      await klik(page.locator(".sombv").first(), 900); await wijs(page.locator(".somba").first(), 3600);
    });
    await scene("E9", "Kijk af en toe bij Duim omlaag. Daar staan de antwoorden waar een klant niets aan had. Klopt er iets niet, geef het dan door, dan passen we de sommelier aan.", async () => {
      await klik(page.locator(".bfil").filter({ hasText: "Duim omlaag" }), 900); await wijs(page.locator(".somblog").first(), 2600);
    });
    await scene("E10", "Onderaan help jij de sommelier beter te worden. Er staan twintig klantvragen. Vul bij elke vraag de drie flessen in die jij zelf zou aanraden, en klik op Bewaar. Daar leggen we zijn advies naast.", async () => {
      const g = page.locator("#sg-goud-4"); await scrolNaar(g, "center", 900);
      const naam = await page.evaluate(ids => ids.map(id => CAT.find(p => String(p.id) === id).name + " #" + id), ["158834657", "6635244", "27240744"]);
      for (let i = 0; i < 3; i++) { const v = g.locator("input").nth(i); await klik(v, 100); await v.fill(naam[i]); await wacht(500); }
      await page.keyboard.press("Escape"); await klik(g.locator("button"), 900); await wijs(g, 1800);
    });
    await kaart("E11", `<div><h1>Kort gezegd</h1><p>De klant vraagt, de sommelier adviseert uit jouw winkel.<br>Jij leest mee en stuurt bij.</p></div>`,
      "De klant vraagt, de sommelier adviseert uit jouw winkel. Jij leest mee en stuurt bij.");
  } }).catch(e => { console.error(e); process.exit(1); });
