// Toets van de harde controles op automatische SEO-teksten (supabase/functions/ws-seo-schrijf/controle.mjs).
// Leest alleen lokale bestanden; roept geen taalmodel aan.
//   node tools/seotoets.js                      vaste voorbeelden: goede teksten slagen, foute zakken op de juiste regel
//   node tools/seotoets.js --bestand teksten.json   telt per regel hoeveel gegenereerde teksten zakken
// teksten.json = [{ fles:{titel,merk,streek,land,assen}, tekst:{titel,omschrijving} }, ...]
// (de edge function geeft dit terug in proefmodus; zie supabase/functions/ws-seo-schrijf/index.ts)
const fs = require("fs"), path = require("path"), url = require("url");

(async () => {
  const C = await import(url.pathToFileURL(path.join(__dirname, "..", "supabase", "functions", "ws-seo-schrijf", "controle.mjs")).href);
  const i = process.argv.indexOf("--bestand");
  if (i > 0) {
    const rijen = JSON.parse(fs.readFileSync(process.argv[i + 1], "utf8"));
    const perRegel = {}; let gezakt = 0;
    rijen.forEach((r) => {
      const f = C.controleer(r.fles, r.tekst);
      if (f.length) { gezakt++; console.log("  ZAKT", r.fles.titel, "·", f.map((x) => x.regel + " (" + x.detail + ")").join("; ")); }
      [...new Set(f.map((x) => x.regel))].forEach((k) => { perRegel[k] = (perRegel[k] || 0) + 1; });
    });
    console.log("\nTeksten:", rijen.length, "· geslaagd:", rijen.length - gezakt, "· gezakt:", gezakt);
    console.log("Gezakt per regel:", perRegel);
    process.exit(0);
  }

  const ardbeg = { titel: "Ardbeg 10 Years Old 0,70 ltr 46%", merk: "Ardbeg", streek: "Islay", land: "Scotland", assen: [5, 2, 2, 3] };
  const glen = { titel: "Glenallachie 15 Years Old 0,70 ltr 46%", merk: "Glenallachie", streek: "Speyside", land: "Scotland", assen: [0, 4, 4, 3] };
  const sing = { titel: "Singleton Radiant Spring Garden 1,00 ltr 40%", merk: "Singleton Of Dufftown", streek: "Speyside", land: "Scotland", assen: [0, 4, 3, 1] };
  const sample = { titel: "Kavalan Solist Fino 58,6% 6 CL Sample", merk: "Kavalan", streek: "", land: "Taiwan", assen: [0, 4, 4, 3] };
  const goed = (fles, titel, omschrijving) => [fles, { titel, omschrijving }, null];
  const fout = (regel, fles, titel, omschrijving) => [fles, { titel, omschrijving }, regel];
  const basis = "Ardbeg 10 Years Old van Islay: rokerige whisky van 46% met een kruidige afdronk. Bekijk het smaakprofiel bij Whiskysite.";
  const gevallen = [
    goed(ardbeg, "Ardbeg 10 Years Old 46% | Whiskysite.nl", basis),
    goed(glen, "Glenallachie 15 Years Old kopen | Whiskysite.nl", "Glenallachie 15 Years Old uit Speyside: zoete, fruitige whisky van 46%. Bekijk het smaakprofiel en de proefnotities."),
    goed(sing, "Singleton Radiant Spring Garden 1,00 ltr", "Singleton Radiant Spring Garden, 1,00 ltr van 40%: zoete en fruitige whisky uit Speyside. Bekijk het smaakprofiel."),
    goed(sample, "Kavalan Solist Fino sample 6 CL | Whiskysite", "Proef Kavalan Solist Fino uit Taiwan als sample van 6 CL op 58,6%: zoet, fruitig en kruidig. Bekijk het smaakprofiel."),
    fout("lengte-titel", ardbeg, "Ardbeg 10 Years Old 0,70 ltr 46% online kopen bij Whiskysite.nl in Leiden", basis),
    fout("lengte-omschrijving", ardbeg, "Ardbeg 10 Years Old 46%", "Rokerige whisky van Islay."),
    fout("getal", ardbeg, "Ardbeg 12 Years Old 46%", basis),
    fout("getal", ardbeg, "Ardbeg 10 Years Old 46%", "Ardbeg 10 Years Old van Islay: rokerige whisky van 46%, gebotteld in 2019. Bekijk het smaakprofiel bij Whiskysite."),
    fout("getal", ardbeg, "Ardbeg 10 Years Old 70 cl", basis),
    fout("naam", ardbeg, "Rokerige Islay whisky 10 Years Old", basis),
    fout("herkomst-vat", ardbeg, "Ardbeg 10 Years Old 46%", "Ardbeg 10 Years Old van Islay: rokerige whisky van 46%, gerijpt op sherryvaten. Bekijk het smaakprofiel bij Whiskysite."),
    fout("herkomst-vat", ardbeg, "Ardbeg 10 Years Old 46%", "Ardbeg 10 Years Old: rokerige single malt whisky van Islay op 46%. Bekijk het smaakprofiel en de proefnotities hier."),
    fout("herkomst-vat", glen, "Glenallachie 15 Years Old 46%", "Glenallachie 15 Years Old uit de Highlands: zoete, fruitige whisky van 46%. Bekijk het smaakprofiel en de proefnotities."),
    fout("smaak", glen, "Glenallachie 15 Years Old 46%", "Glenallachie 15 Years Old uit Speyside: rokerige, zoete whisky van 46%. Bekijk het smaakprofiel en de proefnotities."),
    fout("verboden-gezondheid", ardbeg, "Ardbeg 10 Years Old 46%", "Ardbeg 10 Years Old van Islay: rokerige whisky van 46% die goed voor je is na het eten. Bekijk het smaakprofiel."),
    fout("verboden-ontspanning", ardbeg, "Ardbeg 10 Years Old 46%", "Ardbeg 10 Years Old van Islay: rokerige whisky van 46% om na een dag vol stress bij te komen. Bekijk het smaakprofiel."),
    fout("verboden-aansporing", ardbeg, "Ardbeg 10 Years Old 46%", "Ardbeg 10 Years Old van Islay: rokerige whisky van 46%. Sla flink in en bekijk het smaakprofiel bij Whiskysite."),
    fout("verboden-superlatief", ardbeg, "Ardbeg 10 Years Old 46%", "Ardbeg 10 Years Old van Islay: de beste rokerige whisky van 46%. Bekijk het smaakprofiel bij Whiskysite."),
    fout("verboden-prijs", ardbeg, "Ardbeg 10 Years Old 46%", "Ardbeg 10 Years Old van Islay: rokerige whisky van 46%, nu met korting. Bekijk het smaakprofiel bij Whiskysite."),
    fout("verboden-levering", ardbeg, "Ardbeg 10 Years Old 46%", "Ardbeg 10 Years Old van Islay: rokerige whisky van 46%. Morgen in huis; bekijk het smaakprofiel bij Whiskysite."),
    fout("verboden-bekroning", ardbeg, "Ardbeg 10 Years Old 46%", "Ardbeg 10 Years Old van Islay: bekroonde rokerige whisky van 46%. Bekijk het smaakprofiel bij Whiskysite.nl."),
    fout("vorm", ardbeg, "Ardbeg 10 Years Old 46%", "Ardbeg 10 Years Old van Islay: rokerige whisky van 46%, een echte klassieker! Bekijk het smaakprofiel bij Whiskysite."),
    fout("vorm", ardbeg, "Ardbeg 10 Years Old 46%", "Ardbeg 10 Years Old van Islay: ROKERIGE whisky van 46% met een kruidige afdronk. Bekijk het smaakprofiel bij Whiskysite."),
  ];
  let mis = 0;
  gevallen.forEach(([fles, tekst, verwacht], n) => {
    const f = C.controleer(fles, tekst), regels = f.map((x) => x.regel);
    const ok = verwacht === null ? f.length === 0 : regels.indexOf(verwacht) >= 0;
    if (!ok) mis++;
    console.log((ok ? "  goed" : "  FOUT"), String(n + 1).padStart(2), verwacht === null ? "moet slagen" : "moet zakken op " + verwacht,
      ok ? "" : "· kreeg: " + (f.map((x) => x.regel + " (" + x.detail + ")").join("; ") || "geslaagd"));
  });
  console.log("\n" + (mis ? "NIET GOED: " + mis + " van " + gevallen.length : "Alles goed: " + gevallen.length + " gevallen."));
  process.exit(mis ? 1 : 0);
})();
