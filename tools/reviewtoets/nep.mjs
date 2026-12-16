// Nagebootste opslag en nagebootste artikelen voor de toetsen en de proefsite van het reviewblok.
// De teksten zijn verzonnen testzinnen, geen citaten van de schrijvers.
export const FLESSEN = {
  "141064178": { titel: "Balcones Texas Rye Eclipse 0,70 ltr 64%", merk: "Balcones", ls_aangemaakt: "2026-12-12T10:14:00+00:00" },
  "6635617": { titel: "Amrut Fusion 0,70 ltr 50%", merk: "Amrut", ls_aangemaakt: "2026-12-11T15:40:00+00:00" },
};

export function maakDb(producten = FLESSEN, rijen = {}) {
  return {
    rijen,
    async product(f) { return producten[f] ?? null; },
    async peildatum() { return "2026-12-06"; },
    async rij(f) { return rijen[f] ? structuredClone(rijen[f]) : null; },
    async zet(f, velden, versie) {
      const oud = rijen[f];
      if (versie === null ? oud : !oud || oud.versie !== versie) return null;
      rijen[f] = { fles: +f, gezocht_op: null, zoekterm: null, kandidaten: [], zoekfout: null, site: null, schrijver: null,
        artikel_titel: null, link: null, artikel_datum: null, botteling: null, andere_uitgave: false, fragment: null, score: null,
        status: null, beoordeeld_door: null, beoordeeld_op: null, ...oud, ...velden, versie: (oud?.versie ?? 0) + 1 };
      return structuredClone(rijen[f]);
    },
  };
}

const blok = (score) => `<div class="lets-review-block__wrap"><div class="lets-review-block__title">Conclusion</div><div class="lets-review-block__conclusion">This is the test conclusion for this bottle.</div><div class="score__wrap"><div class="score">${score}</div></div></div><script type="application/ld+json">{"name":"geen tekst"}</script>`;
const WOW = [
  { id: 1, date: "2023-08-28T08:00:00", link: "https://wordsofwhisky.com/balcones-eclipse-texas-rye-single-malt-archives/",
    title: { rendered: "Balcones Eclipse Texas Rye &#038; 2017 Single Malt (Archives)" }, _embedded: { author: [{ name: "Thijs Klaverstijn" }] },
    content: { rendered: `<p>Test introduction &#8216;one&#8217;. Second test sentence.</p><figure><img src="x"><figcaption>geen tekst</figcaption></figure>
      <h2 class="a">Balcones 2017 Single Malt (63.6%)</h2><p><strong>Nose</strong>: Test fruit.<br><strong>Taste</strong>: Test oak.</p>${blok("8.8")}
      <h2 class="a">Balcones Eclipse Texas Rye (64%, Batch ECLIPSE22-1)</h2><p><strong>Nose</strong>: Test spice &amp; rye bread. It's a "test" <em>sentence</em>.<br><strong>Taste</strong>: Test pepper, healthy amounts of it.</p>${blok("8.6")}` } },
  { id: 2, date: "2023-08-16T08:00:00", link: "https://wordsofwhisky.com/indri-trini-the-three-wood-2022/",
    title: { rendered: "Indri Trini – The Three Wood (2022)" }, _embedded: { author: [{ name: "Thijs Klaverstijn" }] }, content: { rendered: "<p>Amrut Fusion is mentioned here.</p>" } },
  { id: 3, date: "2023-03-06T08:00:00", link: "https://wordsofwhisky.com/amrut-fusion-2022/",
    title: { rendered: "Amrut Fusion (2022)" }, _embedded: { author: [{ name: "Thijs Klaverstijn" }] },
    content: { rendered: `<h2>Amrut Fusion (50%, OB, 2022)</h2><p>Test sentence about mango. Another test sentence.</p>${blok("8.4")}` } },
  { id: 4, date: "2023-01-01T08:00:00", link: "https://wordsofwhisky.com/gast/", title: { rendered: "Gastartikel" },
    _embedded: { author: [{ name: "Iemand Anders" }] }, content: { rendered: "<p>Guest text.</p>" } },
  { id: 5, date: "2023-01-01T08:00:00", link: "https://wordsofwhisky.com/raar/", title: { rendered: `Balcones Rye &lt;img src=x onerror=alert(1)&gt; "quote" 'x'` },
    _embedded: { author: [{ name: "Thijs Klaverstijn" }] },
    content: { rendered: `<p>Text &lt;script&gt;alert(1)&lt;/script&gt; with 'quotes' and "more".</p><script>alert(2)</script>` } },
];
const WN = (auteur) => `<html><head><meta name="author" content="${auteur}"/><meta property="article:published_time" content="2024-02-01T00:00:00+00:00" /></head>
 <body><h1 class="entry-title">Amrut Fusion</h1><div class="entry-content" data-x="1"><div><p>Test opening.</p></div><h2>Amrut Fusion (50%, OB 2024)</h2>
 <p><strong>Nose:</strong> test barley. Test smoke.</p><p>Test ending. Score: 87/100</p><h3>Related posts</h3><ul><li>Niet meenemen 99/100</li></ul></div>
 <div id="comments"><p>Niet meenemen</p></div></body></html>`;

/** Nagebootste fetch: alleen deze adressen bestaan. */
export async function nepHaal(adres) {
  const u = new URL(adres), json = (x) => new Response(JSON.stringify(x), { status: 200 });
  const naar = (l) => new Response(null, { status: 301, headers: { location: l } });
  if (u.host === "wordsofwhisky.com" && u.pathname === "/wp-json/wp/v2/posts") {
    const slug = u.searchParams.get("slug");
    if (slug) return json(WOW.filter((a) => new URL(a.link).pathname === "/" + slug + "/"));
    const w = u.searchParams.get("search").toLowerCase().split(" ");
    return json(WOW.filter((a) => { const t = (a.title.rendered + a.content.rendered).toLowerCase(); return w.every((x) => t.includes(x)); }));
  }
  if (u.host === "www.whiskynotes.be") {
    if (u.pathname === "/2024/amrut/amrut-fusion/") return new Response(WN("Ruben"), { status: 200 });
    if (u.pathname === "/2024/amrut/gast/") return new Response(WN("Iemand Anders"), { status: 200 });
    if (u.pathname === "/2024/amrut/weg/") return naar("https://kwaad.example/2024/a/b/");
    if (u.pathname === "/2024/amrut/intern/") return naar("http://169.254.169.254/");
    if (u.pathname === "/2024/amrut/verhuisd/") return naar("/2024/amrut/amrut-fusion/");
    if (u.pathname === "/2024/amrut/kring/") return naar("/2024/amrut/kring/");
    if (u.pathname === "/2024/amrut/groot/") return new Response("x".repeat(2_100_000), { status: 200 });
    if (u.pathname === "/2024/amrut/dicht/") return new Response("nee", { status: 403 });
  }
  return new Response("weg", { status: 404 });
}
