// Toets de kern van de sommelier (supabase/functions/ws-sommelier/kern.mjs) zonder netwerk.
// Gebruik: node tools/sommelier/kerntoets.mjs
import { MarkerFilter, RondeFilter, schoonInvoer, kostenEur, TOOLS, SYSTEEM } from "../../supabase/functions/ws-sommelier/kern.mjs";

let fouten = 0;
const is = (naam, ok, extra = "") => { if (!ok) { fouten++; console.log("FOUT  " + naam + " " + extra); } else console.log("ok    " + naam); };

function draai(stukjes, flessen, bronnen) {
  const f = new MarkerFilter((id) => flessen.includes(id), (r) => bronnen[r]);
  const ev = [];
  for (const s of stukjes) ev.push(...f.push(s));
  ev.push(...f.einde());
  const tekst = ev.map((e) => (e.t === "tekst" ? e.d : e.t === "fles" ? "<F" + e.id + ">" : "<B" + e.id + ">")).join("");
  return { f, tekst };
}

// 1. toegestane fles en bron, in één stuk
let r = draai(["Probeer [[fles:123]] uit Islay [[bron:k1]]."], ["123"], { k1: "04/Ardbeg.md#2" });
is("fles en bron door", r.tekst === "Probeer <F123> uit Islay <B04/Ardbeg.md#2>.", r.tekst);
// 2. verzonnen fles verdwijnt en wordt geteld
r = draai(["Of [[fles:999]] en [[bron:k9]]."], ["123"], { k1: "x" });
is("verzonnen weg", r.tekst === "Of  en ." && r.f.verwijderd === 2, r.tekst + " / " + r.f.verwijderd);
// 3. marker over stukjes verdeeld
r = draai(["Neem [", "[fl", "es:1", "23", "]", "] of niet"], ["123"], {});
is("gesplitste marker", r.tekst === "Neem <F123> of niet", r.tekst);
// 4. gewone haken blijven staan
r = draai(["Een [opmerking] en [[iets]] en [x"], [], {});
is("gewone haken", r.tekst === "Een [opmerking] en [[iets]] en [x", r.tekst);
// 5. half marker aan het eind wordt tekst
r = draai(["Klaar [[fles:12"], ["12"], {});
is("open eind", r.tekst === "Klaar [[fles:12", r.tekst);
// 6. tekst in log bevat alleen toegestane markers
r = draai(["A [[fles:1]] B [[fles:2]]"], ["1"], {});
is("logtekst", r.f.tekst === "A [[fles:1]] B " && r.f.flessen.join() === "1", r.f.tekst);

// 7. tussennotitie voor een zoekactie komt niet bij de klant
let q = new RondeFilter((id) => id === "1", () => null);
let ev = [...q.push("No profile; search sherry."), ...q.verwerp(), ...q.push("Neem [[fles:1]]."), ...q.einde()];
is("korte notitie weg", JSON.stringify(ev) === JSON.stringify([{ t: "tekst", d: "Neem " }, { t: "fles", id: "1" }, { t: "tekst", d: "." }]) && q.tekst === "Neem [[fles:1]]." && q.verworpen.length === 1, JSON.stringify(ev));
// 8. was er al iets getoond, dan krijgt de site 'wis', en tellen de flessen uit die ronde niet mee
q = new RondeFilter(() => true, () => null);
ev = [...q.push("Lang [[fles:2]] " + "x".repeat(200)), ...q.verwerp(), ...q.push("Goed."), ...q.einde()];
is("lange notitie gewist", ev.some((e) => e.t === "wis") && q.tekst === "Goed." && !q.flessen.length, JSON.stringify(ev).slice(0, 200));
// 9. een lang antwoord stroomt door zodra de wachtgrens voorbij is
q = new RondeFilter(() => true, () => null);
is("stroomt door", q.push("a".repeat(100)).length === 0 && q.push("b".repeat(100)).length === 1 && q.push("c").length === 1);

// schoonInvoer
const s = schoonInvoer("zoek_flessen", { tekst: "  rokerig ", prijs_max: "60", rook_min: 9, op_voorraad: true, onzin: 1 });
is("invoer zoek_flessen", s.tekst === "rokerig" && s.prijs_max === undefined && s.rook_min === 5 && s.op_voorraad === true && !("onzin" in s), JSON.stringify(s));
const s2 = schoonInvoer("zoek_flessen", { aanbieding: true, nieuw_dagen: 900 });
is("invoer aanbieding/nieuw", s2.aanbieding === true && s2.nieuw_dagen === 365, JSON.stringify(s2));
is("tool kent aanbieding en nieuw", !!TOOLS[0].input_schema.properties.aanbieding && !!TOOLS[0].input_schema.properties.nieuw_dagen);
is("prompt over acties", SYSTEEM.includes("Lopende acties") && SYSTEEM.includes("uit_assortiment"));
is("invoer lees_kennis", schoonInvoer("lees_kennis", { ref: "k12" }).ref === "k12" && schoonInvoer("lees_kennis", { ref: "../x" }).ref === undefined);

// kosten: 10k in, 1k uit op Opus = (10000*4 + 1000*20)/1e6 USD
is("kosten", Math.abs(kostenEur("claude-opus-5-5", { input_tokens: 10000, output_tokens: 1000 }, 1) - 0.06) < 1e-9);

// systeemprompt en tools
is("tools", TOOLS.length === 5 && TOOLS.every((t) => t.input_schema && t.description));
for (const w of ["[[fles:ID]]", "[[bron:REF]]", "jonger dan 18", "beleggingsadvies", "parafraseren"]) is("prompt bevat " + w, SYSTEEM.includes(w));

console.log(fouten ? fouten + " fout(en)" : "alles goed");
process.exit(fouten ? 1 : 0);
