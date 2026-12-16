// Toets van supabase/functions/ws-review/kern.mjs met nagebootste opslag en artikelen.
//   node tools/reviewtoets/functietoets.mjs          vaste gevallen, geen internet
//   node tools/reviewtoets/functietoets.mjs --echt   leest daarnaast twee openbare artikelen; toont geen reviewtekst
import assert from "node:assert/strict";
import { behandel, leesLink, leesArtikel, zoektermVan, past, MAX_FRAGMENT } from "../../supabase/functions/ws-review/kern.mjs";
import { maakDb, nepHaal, FLESSEN } from "./nep.mjs";
const RYE = "141064178", AMRUT = "6635617", WIE = "00000000-0000-0000-0000-00000000000a";
const OUD = { "1": { titel: "Oud", merk: "Oud", ls_aangemaakt: "2026-11-01T00:00:00Z" } };
let n = 0;
const toets = async (naam, f) => { try { await f(); n++; console.log("goed  " + naam); } catch (e) { console.error("FOUT  " + naam + "\n", e); process.exitCode = 1; } };
const maak = (haal = nepHaal) => { const db = maakDb({ ...FLESSEN, ...OUD }); let keer = 0;
  const doe = (body) => behandel(body, { db, wie: WIE, haal: (...a) => { keer++; return haal(...a); } });
  return { db, doe, keer: () => keer }; };
const weigert = (belofte, status, re) => assert.rejects(belofte, (e) => { assert.equal(e.status, status, e.message); if (re) assert.match(e.message, re); return true; });
const WN = "https://www.whiskynotes.be/2024/amrut/";

await toets("links: alleen twee sites, https, één artikel", () => {
  assert.equal(leesLink("https://whiskynotes.be/2024/amrut/amrut-fusion?x=1#y").link, WN + "amrut-fusion/");
  for (const l of ["", "javascript:alert(1)", "http://wordsofwhisky.com/a/", "https://wordsofwhisky.com.kwaad.example/a/", "https://kwaad.example/a/",
    "https://wordsofwhisky.com@kwaad.example/a/", "https://a:b@wordsofwhisky.com/a/", "https://wordsofwhisky.com:8443/a/", "https://wordsofwhisky.com/",
    "https://wordsofwhisky.com/wp-json/wp/v2/users/", "https://www.whiskynotes.be/search/x/", "https://wordsofwhisky.com/a%22b/"]) assert.throws(() => leesLink(l), { status: 400 }, l);
});
await toets("zoekterm zonder inhoud, percentage en Years Old", () => {
  assert.equal(zoektermVan(FLESSEN[RYE].titel, "Balcones"), "Balcones Texas Rye Eclipse");
  assert.equal(zoektermVan("Benriach 21 Years Old 0,70 ltr 46%", "Benriach"), "Benriach 21");
  assert.equal(zoektermVan("Solist Fino 58,6% 6 CL Sample", "Kavalan"), "Kavalan Solist Fino");
});
await toets("kandidaat moet bij merk én naam passen", () => {
  assert.ok(past("Amrut Fusion (2022)", "Amrut Fusion", "Amrut"));
  assert.equal(past("Indri Trini – The Three Wood (2022)", "Amrut Fusion", "Amrut"), 0);
  assert.equal(past("BenRiach 1997 23 Years (The Whisky Agency)", "Benriach 21", "Benriach"), 0);
});
await toets("zoeken: goede kandidaat, één keer per fles", async () => {
  const t = maak(); const r = await t.doe({ actie: "zoek", fles: RYE });
  assert.deepEqual(r.rij.kandidaten.map((k) => k.link), ["https://wordsofwhisky.com/balcones-eclipse-texas-rye-single-malt-archives/"]);
  assert.equal(r.rij.status, null); assert.ok(!("beoordeeld_door" in r.rij));
  await t.doe({ actie: "zoek", fles: RYE, opnieuw: true }); assert.equal(t.keer(), 1);
  assert.deepEqual((await t.doe({ actie: "zoek", fles: AMRUT })).rij.kandidaten.map((k) => k.titel), ["Amrut Fusion (2022)"]);
});
await toets("zoeken: niets gevonden wordt bewaard, opnieuw kan", async () => {
  const t = maak(async () => new Response("[]")); await t.doe({ actie: "zoek", fles: RYE }); await t.doe({ actie: "zoek", fles: RYE });
  assert.equal(t.keer(), 1); assert.ok(t.db.rijen[RYE].gezocht_op); await t.doe({ actie: "zoek", fles: RYE, opnieuw: true }); assert.equal(t.keer(), 2);
});
await toets("zoeken: storing wordt een melding, geen fout", async () => {
  const t = maak(async () => { throw new TypeError("netwerk"); });
  assert.match((await t.doe({ actie: "zoek", fles: RYE })).rij.zoekfout, /antwoordt niet/);
  const u = maak(async () => new Response("<html>")); assert.match((await u.doe({ actie: "zoek", fles: RYE })).rij.zoekfout, /onleesbaar/);
});
await toets("oude en onbekende fles geweigerd, bij elke actie", async () => {
  const t = maak();
  for (const actie of ["zoek", "haal", "bewaar", "besluit"]) { await weigert(t.doe({ actie, fles: "1" }), 403); await weigert(t.doe({ actie, fles: "999" }), 404); }
  await weigert(t.doe({ actie: "zoek", fles: "1;drop" }), 400); await weigert(t.doe({ actie: "x", fles: RYE }), 400); await weigert(t.doe(null), 400);
});
const RYELINK = "https://wordsofwhisky.com/balcones-eclipse-texas-rye-single-malt-archives/";
await toets("artikel met twee flessen: delen en scores gescheiden", async () => {
  const { artikel: a } = await maak().doe({ actie: "haal", fles: RYE, link: RYELINK });
  assert.equal(a.regels.filter((r) => r.kop).length, 2); assert.deepEqual(a.scores, { 1: ["8.8/10"], 2: ["8.6/10"] });
  const t = a.regels.map((r) => r.t).join("|"); assert.ok(!/geen tekst|Conclusion\||<|&amp;/.test(t), t);
  assert.ok(t.includes("Test introduction ‘one’.|Second test sentence."));
});
await toets("WhiskyNotes: alleen de tekst van de review, score op 100", async () => {
  const { artikel: a } = await maak().doe({ actie: "haal", fles: AMRUT, link: WN + "amrut-fusion/" });
  assert.equal(a.schrijver, "Ruben Luyten"); assert.equal(a.datum, "2024-02-01"); assert.deepEqual(a.scores, { 1: ["87/100"] });
  assert.ok(!a.regels.some((r) => /Niet meenemen|Related/.test(r.t)));
});
await toets("geweigerd: andere schrijver, host, kring, te groot, 403, 404", async () => {
  const t = maak(), h = (link) => t.doe({ actie: "haal", fles: AMRUT, link });
  await weigert(h("https://wordsofwhisky.com/gast/"), 422, /Iemand Anders/); await weigert(h(WN + "gast/"), 422);
  await weigert(h(WN + "weg/"), 502, /andere site/); await weigert(h(WN + "intern/"), 502, /andere site/);
  await weigert(h(WN + "kring/"), 502, /te vaak/); await weigert(h(WN + "groot/"), 502, /te groot/);
  await weigert(h(WN + "dicht/"), 502, /403/); await weigert(h(WN + "bestaat-niet/"), 404);
  assert.ok((await h(WN + "verhuisd/")).artikel);
});
await toets("HTML in titel en tekst blijft platte tekst", async () => {
  const { artikel: a } = await maak().doe({ actie: "haal", fles: RYE, link: "https://wordsofwhisky.com/raar/" });
  assert.equal(a.titel, `Balcones Rye <img src=x onerror=alert(1)> "quote" 'x'`); assert.equal(a.regels.length, 1); assert.ok(!a.regels[0].t.includes("alert(2)"));
});
await toets("bewaren: server knipt zelf, tekst van de browser telt niet", async () => {
  const t = maak(); const { artikel: a } = await t.doe({ actie: "haal", fles: RYE, link: RYELINK });
  const k = a.regels.findIndex((r) => r.kop && r.deel === 2), b = { actie: "bewaar", fles: RYE, link: RYELINK, vingerafdruk: a.vingerafdruk, van: k + 1, tot: k + 2, botteling: "Rye (64%)" };
  const { rij } = await t.doe({ ...b, fragment: "VERZONNEN", schrijver: "X", score: "8.6/10", andere_uitgave: true });
  assert.equal(rij.fragment, a.regels.slice(k + 1, k + 3).map((r) => r.t).join(" ")); assert.equal(rij.schrijver, "Thijs Klaverstijn");
  assert.equal(rij.status, "voorstel"); assert.equal(rij.andere_uitgave, true);
  await weigert(t.doe({ ...b, score: "8.8/10" }), 400, /score/i);
  await weigert(t.doe({ ...b, van: k - 1 }), 400, /achter elkaar/); await weigert(t.doe({ ...b, van: k, tot: k }), 400);
  await weigert(t.doe({ ...b, tot: 9999 }), 400); await weigert(t.doe({ ...b, van: -1 }), 400); await weigert(t.doe({ ...b, van: "1" }), 400);
  await weigert(t.doe({ ...b, vingerafdruk: "oud" }), 409); await weigert(t.doe({ ...b, botteling: " " }), 400);
});
await toets("fragment boven " + MAX_FRAGMENT + " tekens geweigerd", async () => {
  const lang = async () => new Response(JSON.stringify([{ title: { rendered: "T" }, date: "2024-01-01", _embedded: { author: [{ name: "Thijs Klaverstijn" }] }, content: { rendered: "<p>" + ("Word ".repeat(70) + "end. ").repeat(2) + "</p>" } }]));
  const t = maak(lang), link = "https://wordsofwhisky.com/lang/"; const { artikel: a } = await t.doe({ actie: "haal", fles: RYE, link });
  await weigert(t.doe({ actie: "bewaar", fles: RYE, link, vingerafdruk: a.vingerafdruk, van: 0, tot: 1, botteling: "x" }), 400, /te lang/);
});
await toets("besluit: alleen het voorstel dat je zag, en terug", async () => {
  const t = maak(); await weigert(t.doe({ actie: "besluit", fles: RYE, status: "geplaatst" }), 400);
  let { rij } = await t.doe({ actie: "zoek", fles: RYE });
  rij = (await t.doe({ actie: "besluit", fles: RYE, status: "niet", versie: rij.versie })).rij; assert.equal(rij.status, "niet");
  rij = (await t.doe({ actie: "besluit", fles: RYE, status: "voorstel", versie: rij.versie })).rij; assert.equal(rij.status, null); assert.equal(rij.kandidaten.length, 1);
  const { artikel: a } = await t.doe({ actie: "haal", fles: RYE, link: RYELINK });
  const v = (await t.doe({ actie: "bewaar", fles: RYE, link: RYELINK, vingerafdruk: a.vingerafdruk, van: 0, tot: 0, botteling: "x" })).rij;
  await weigert(t.doe({ actie: "besluit", fles: RYE, status: "geplaatst", versie: rij.versie }), 409);
  rij = (await t.doe({ actie: "besluit", fles: RYE, status: "geplaatst", versie: v.versie })).rij;
  assert.equal(rij.status, "geplaatst"); assert.equal(t.db.rijen[RYE].beoordeeld_door, WIE); assert.ok(!("beoordeeld_door" in rij));
  await t.doe({ actie: "zoek", fles: RYE, opnieuw: true }); assert.equal(t.db.rijen[RYE].status, "geplaatst");
});
if (process.argv.includes("--echt")) for (const l of [RYELINK, "https://wordsofwhisky.com/amrut-fusion-2022/", "https://www.whiskynotes.be/2023/port-ellen/port-ellen-1981-gordon-macphail-recollection-2/"])
  await toets("echt: " + l, async () => { const a = await leesArtikel(l, fetch);
    console.log("      ", a.titel, "|", a.schrijver, "|", a.datum, "| zinnen", a.regels.filter((r) => !r.kop).length, "| langste", Math.max(...a.regels.map((r) => r.t.length)), "| delen", JSON.stringify(a.regels.filter((r) => r.kop).map((r) => [r.deel, r.t, a.scores[r.deel]])));
    assert.ok(!a.regels.some((r) => /<[a-z]|&[a-z#0-9]+;/i.test(r.t))); });
if (process.argv.includes("--echt")) for (const f of [RYE, AMRUT]) await toets("echt zoeken: " + FLESSEN[f].titel, async () => {
  const r = await maak(fetch).doe({ actie: "zoek", fles: f }); console.log("      ", JSON.stringify(r.rij.kandidaten.map((k) => k.link)), r.rij.zoekfout ?? ""); assert.ok(r.rij.kandidaten.length); });
console.log(process.exitCode ? "\nER ZIJN FOUTEN" : "\nALLE " + n + " TOETSEN GOED");
