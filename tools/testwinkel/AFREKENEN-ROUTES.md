# Afrekenen op de eigen site: twee routes (8 december 2026)

Wens van John: de klant rekent af op de eigen site, in de huisstijl van de site, met de functies van Lightspeed.
De pagina van Lightspeed in de site tonen (iframe) kan niet: Lightspeed stuurt `X-Frame-Options: SAMEORIGIN`
bij winkelwagen en checkout, dus de browser blokkeert dat.

Er is van beide routes een voorbeeld gemaakt.

## Route 1: de checkout van Lightspeed in de huisstijl
**Wat het is.** De klant gaat bij Afrekenen naar de checkout van Lightspeed, maar die heeft de kleuren, letters
en het logo van de site en draait op het eigen domein (bijvoorbeeld `www.whiskysite.nl/nl/checkout/`).

**Voorbeeld.** In de testwinkel zijn de systeemkleuren van het thema (Ignite, Pagina's > Systeem kleuren > Core
styling) gezet op de kleuren van de site: wijnrood `#8A1C26` voor knoppen, links en accenten, crème `#FAF6F1`
voor de blokken. Gepubliceerd op 8 december. Bewijs: `bewijs/2026-12-08-route1-checkout-huisstijl.jpg`.

**Nieuwe checkout (8 december).** De echte winkel gebruikt al de nieuwe checkout (`/nl/checkouts/`), de
testwinkel draaide nog de oude one-step. De testwinkel staat nu ook op de nieuwe checkout (Instellingen >
Checkout > Checkout upgraden; terugschakelen kan op hetzelfde dashboard). In de huisstijl gezet en gepubliceerd
onder Thema > Pagina's > New Checkout:
- achtergrond: links wit, rechterpaneel en besteloverzicht crème `#FAF6F1`;
- knoppen: wijnrood `#8A1C26` met witte tekst; links: wijnrood `#8A1C26`;
- lettertype kopjes: Playfair Display (zoals de site); tekst: Roboto (Inter, de letter van de site, staat
  niet in de lijst van Lightspeed);
- logo: het logo van de echte winkel (`logo.png` uit het thema van whiskysite.nl, 380×120, transparant),
  geüpload en gepubliceerd. Lightspeed toont het op een vaste, lage hoogte, dus het staat klein boven
  Contactgegevens; groter zetten kan niet. Favicon: nog niet gezet.

Meer knoppen zijn er niet: alleen deze vier groepen (achtergrond, knop- en tekstkleur, lettertype en
linkkleur, logo en favicon). Volgorde, blokken, velden, kop en voet liggen vast. Niet ondersteund volgens
Lightspeed: apps die checkoutvelden valideren (zoals btw-nummer of adres), apps met dynamische prijzen,
abandoned-cart-apps, Sisow, Tradetracker en Daisycon. Bewijs: `bewijs/2026-12-08-route1-nieuwe-checkout-huisstijl.jpg`.

**Wat er kan.** Kleuren van tekst, titels, links, blokken, knoppen en formulieren, plus logo en favicon.
De nieuwe checkout is een vaste pagina van Lightspeed: indeling, velden en volgorde liggen vast.
Een eigen domein kan via Instellingen > Domeinen. ([Lightspeed: new checkout](https://ecom-support.lightspeedhq.com/hc/en-us/articles/4795407422875), [domein](https://ecom-support.lightspeedhq.com/hc/en-us/articles/115006448468-Setting-up-your-domain))

**Voordelen.** Weinig werk en weinig risico. Adres, verzending, betalen, btw, voorwaarden, facturen en
voorraad blijven precies zoals nu. De site schrijft zelf niets in Lightspeed.

**Nadelen.** Het blijft zichtbaar een ander scherm: kop en voet zijn die van het Lightspeed-thema, niet die van
de nieuwe site. De indeling kun je niet aanpassen.

## Route 2: een eigen afrekenpagina op de site, met Lightspeed eronder
**Wat het is.** De site toont de stappen Gegevens, Bezorging, Betalen en Overzicht zelf, in de eigen huisstijl.
Op de achtergrond maakt een Supabase-functie met de checkout-API van Lightspeed de bestelling aan. Alleen het
betalen zelf gaat even naar de betaalpagina van Lightspeed en de bank (iDEAL, kaart), daarna komt de klant
terug op een bedankpagina van de site.

**Voorbeeld.** `afrekenen.js`, op de site onder `#/afrekenen` (knop Afrekenen in het mandje). Het voorbeeld
bestelt niets en verstuurt niets; ingevulde gegevens blijven alleen in het venster. De bezorgkosten komen uit
de verzendtabel van Whiskysite.nl, per land en per aantal flessen; afhalen in Leiden is gratis.
Bewijs: `bewijs/2026-12-08-route2-eigen-afrekenpagina.jpg`.

**Zo werkt de echte uitvoering** ([checkout-API](https://developers.lightspeedhq.com/ecom/endpoints/checkout/)):
1. `POST /checkouts.json`: checkout aanmaken met klant en adressen (gast).
2. `POST /checkouts/{id}/products.json`: flessen toevoegen.
3. `GET /checkouts/{id}/shipment_methods.json`: de echte bezorgopties en prijzen; keuze met `PUT /checkouts/{id}.json`.
4. `GET /checkouts/{id}/payment_methods.json`: de echte betaalmethodes; keuze met `PUT`.
5. `GET /checkouts/{id}/validate.json`: controle.
6. `POST /checkouts/{id}/order.json`: bestelling aanmaken; het antwoord bevat `payment_url`.

**Voordelen.** Volledig in de eigen huisstijl; de klant ziet één site. Bezorg- en betaalopties komen live uit
Lightspeed, dus Jack beheert ze daar zoals nu.

**Nadelen en voorwaarden.**
- De site schrijft dan bestellingen in Lightspeed. Daarvoor is Jacks akkoord nodig, en een API-sleutel met
  schrijfrechten die alleen in een Supabase-functie staat, nooit in de site.
- Persoonsgegevens gaan via de eigen functie: privacyverklaring en verwerkersafspraak bijwerken (AVG).
- De leeftijdscontrole (NIX18) moet de site zelf doen vóór de bestelling. Lightspeed heeft die niet ingebouwd;
  de app vErify werkt alleen met de oude checkout.
- Limieten van de API: 300 verzoeken per 5 minuten per winkel. Ruim genoeg voor afrekenen, maar de sync deelt
  dezelfde limiet.
- Meer bouw- en testwerk: foutmeldingen, verplichte adresvelden per land, terugkomen na betalen.

## Wat de testwinkel nog mist
- **Betaalmethodes.** De checkout zegt "Geen betaalmethoden gevonden". Nodig voor beide routes (in de testwinkel
  bijvoorbeeld een testprovider of "betalen in de winkel").
- **Leeftijdscontrole.** Er zit nu geen leeftijdscontrole in de checkout van de testwinkel.

## Keuze (8 december)
John kiest route 2: afrekenen op de eigen site, in de eigen huisstijl. Route 1 (nieuwe checkout in huisstijl)
blijft in de testwinkel staan als vergelijking.

## Advies (vóór de keuze)
Begin met route 1 voor een snelle, veilige stap; die werkt meteen met alles wat Jack al heeft ingesteld.
Bouw route 2 als de eigen look and feel in de afrekenstappen het waard is. Het voorbeeld laat zien hoe dat
eruitziet. Vragen voor Jack bij route 2: mag de site bestellingen aanmaken, en welke betaalmethodes en
welke leeftijdscontrole wil hij?
