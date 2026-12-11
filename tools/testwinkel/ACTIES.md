# Acties met actieprijs in de testwinkel — verslag 9 december 2026

Doel: Jack maakt in het beheer een actie met een kortingspercentage of een vaste prijs per fles. De site zet die prijs, met de doorgestreepte van-prijs, in Lightspeed en zet hem na afloop of bij intrekken terug. Alles is gebouwd en getest tegen de testwinkel `test-whiskysite.webshopapp.com` en Supabase-project whiskysite-test. In de echte winkel is niets geschreven.

## Wat er staat

| Onderdeel | Plek | Stand in whiskysite-test |
|---|---|---|
| Database | `supabase/ws_actie_prijzen.sql` | Uitgevoerd. Kolommen `prijsactie`, `prijs_pct` (0–25) op `ws_acties`, `actieprijs` op `ws_actie_producten`; tabellen `ws_actie_prijzen` (wat er in Lightspeed staat en wat terug moet) en `ws_actie_prijs_log`; cron-taak `ws-acties` elke 15 minuten. |
| Edge Function | `supabase/functions/ws-acties/index.ts` | Gedeployd, Verify JWT uit; de functie controleert zelf `ws_heeft_toegang()` of de cron-kop. |
| Aan/uit | geheim `WS_ACTIES=aan` | Aan in de test. Zonder dit geheim rekent de functie alleen, schrijft niets. |
| Sleutel | `WS_LS_ACTIE_KEY/SECRET`, anders `WS_LS_CHECKOUT_*` | Test gebruikt de checkoutsleutel van de testwinkel. |
| Beheer | `acties.js` | Blok "Prijs in Lightspeed" in het actieformulier: vinkje, %-veld, per fles een vaste prijs, voorbeeldregel "nu · van → actie (−%)". Controle blokkeert boven 25%, bij prijs ≥ van-prijs, bij meer dan 100 flessen en als de selectie geen vaste lijst is. Overzicht toont per actie hoeveel prijzen in Lightspeed staan en heeft de knop "Prijzen bijwerken". |
| Site | `acties.js`, `index.html` | Productkaart en productpagina tonen de actieprijs, doorgestreept de van-prijs en een label "−N%" (naar beneden afgerond). |

### Rekenregels
- Van-prijs = laagste prijs in `ws_ls_prijshistorie` in de 30 dagen vóór de begindatum, nooit hoger dan de prijs vlak voor de actie (Prijsaanduidingsbesluit / Omnibus).
- Actieprijs = vaste prijs als Jack die invult, anders van-prijs × (1 − %), op centen naar boven afgerond.
- Meer dan 25% korting op de van-prijs wordt geweigerd (Alcoholwet art. 2a).
- Bij het zetten leest de functie eerst de live prijs in Lightspeed; die is de basis en wordt bewaard (`prijs_voor`, `oud_voor`).
- Terugzetten gebeurt alleen als de live prijs nog de actieprijs is. Heeft iemand intussen in Lightspeed een andere prijs gezet, dan blijft die staan en meldt het beheer een afwijking.
- Een fles die al in een andere lopende prijsactie staat, wordt overgeslagen.

## Testresultaten

Testflessen (testwinkel): Laphroaig Select Oak (variant 329878535, € 11,95), Glenallachie 15 (329878537, € 13,95), Ardmore 16 Dramfool (329878539, € 15,95).

| # | Test | Uitkomst | Bewijs |
|---|---|---|---|
| 1 | Actie "Test 20% Islay en Speyside", 20%, Select Oak + Glenallachie 15, controle | € 9,56 en € 11,16, let-op korte prijshistorie | `bewijs/2026-12-09-acties-1-controle-20pct.jpg` |
| 2 | Opslaan → Lightspeed | Toast "Lightspeed: 2 actieprijs(zen) gezet"; testwinkel `price 9.56 / price_old 11.95` en `11.16 / 13.95` | `bewijs/…-2-testwinkel-select-oak.jpg` |
| 3 | Actie "Test vaste prijs Ardmore", vaste prijs € 10,00 | Geblokkeerd: 37,3% korting, maximaal 25% | `bewijs/…-3-blokkade-25pct.jpg` |
| 4 | Vaste prijs € 12,95 (18,8%), opslaan | Toast "1 actieprijs(zen) gezet"; testwinkel `12.95 / 15.95` | `bewijs/…-4-beheer-overzicht.jpg` |
| 5 | Testsite productpagina Ardmore | € 12,95, doorgestreept € 15,95, label | `bewijs/…-5-testsite-ardmore.jpg` |
| 6 | Mandje testsite (`ws-mand`) | Live prijzen € 12,95 en € 9,56, subtotaal € 22,51 | `bewijs/…-6-mandje.jpg` |
| 7 | Afrekenpagina testsite | Bestelling toont € 12,95 en € 9,56 | `bewijs/…-7-afrekenpagina.jpg` |
| 8 | Winkelwagen testwinkel (Lightspeed rekent zelf) | € 9,56, € 11,16, € 12,95; gestopt vóór gegevens en betalen | `bewijs/…-8-winkelwagen-testwinkel.jpg` |
| 9 | 30-dagenregel: tijdelijke historieregel € 14,95 op 1 dec voor Four Oak (329878540, nu € 16,95), voorbeeld 10% | Van-prijs € 14,95 (bron "laagste prijs 30 dagen"), actieprijs € 13,46. Testregel daarna verwijderd. Alleen rekenen, niets in Lightspeed. | — |
| 10 | Actie 1 intrekken in het beheer | Toast "Lightspeed: 2 prijs(zen) teruggezet"; testwinkel `11.95 / 0` en `13.95 / 0`; status `terug` | — |
| 11 | Afloop: Ardmore-actie in de database op 8 dec gezet, `ws_cron_acties()` gestart | Cron-ronde (log "cron") zette € 15,95 / oud 0 terug; spiegel `ws_ls_varianten` ook; tweede ronde vond niets meer | — |
| 12 | Rechten zonder login | Publiek ziet alleen lopende, gezette regels en alleen de kolommen van/actie/%; `prijs_voor` geweigerd; functie geeft 403 "geen toegang" | — |

Eindstand testwinkel: alle drie de flessen weer op € 11,95 / € 13,95 / € 15,95 zonder oude prijs. Beide testacties zijn ingetrokken of verlopen en blijven als voorbeeld in het beheer staan.

## Schrijfacties in de testwinkel

Alle via `ws-acties`, `PUT variants/{id}.json` met `priceIncl` en `oldPriceIncl`:

1. 329878535 Select Oak → 9,56 / oud 11,95 (actie 1 opslaan)
2. 329878537 Glenallachie 15 → 11,16 / oud 13,95 (actie 1 opslaan)
3. 329878539 Ardmore 16 → 12,95 / oud 15,95 (actie 2 opslaan)
4. 329878535 Select Oak → 11,95 / oud 0 (actie 1 intrekken)
5. 329878537 Glenallachie 15 → 13,95 / oud 0 (actie 1 intrekken)
6. 329878539 Ardmore 16 → 15,95 / oud 0 (cron na afloop actie 2)

Verder alleen GET's. In de winkelwagen van de testwinkel liggen nog testflessen (geen order, niet afgerekend).

In whiskysite-test (database): het SQL-bestand, de twee testacties, één tijdelijke prijshistorieregel (toegevoegd en weer verwijderd) en de datums van de Ardmore-actie teruggezet naar 8 december om de afloop te testen.

## Open voor de echte winkel

1. **Akkoord van Jack en John** om prijzen in de echte Lightspeed te laten schrijven. Tot die tijd blijft `WS_ACTIES` daar uit.
2. **Eigen sleutel** `WS_LS_ACTIE_KEY/SECRET` met alleen schrijfrecht op producten. Opgemerkt in de test: de synckey `WS_LIGHTSPEED_KEY` heeft dezelfde digest als `WS_LS_CHECKOUT_KEY`, dus de leessleutel kan daar ook schrijven. In productie scheiden.
3. **SQL en deploy in productie**: `ws_actie_prijzen.sql` uitvoeren, functie deployen (Verify JWT uit), geheim zetten. De cron gebruikt de bestaande Vault-geheimen van de prijssync.
4. **Prijshistorie**: de 30-dagenregel werkt pas goed als `ws_ls_prijshistorie` 30 dagen gevuld is; tot dan geeft de controle een let-op en is de van-prijs de prijs vlak vóór de actie.
5. **Productpagina's van de echte site** tonen nog de catalogusprijs uit `CAT`; de actieprijs wordt erover gelegd uit `ws_actie_prijzen`. Dat is getest op de testsite; op de echte site nog niet.
6. **Starttijd**: een actie gaat aan bij de eerste cron-ronde na middernacht (uiterlijk 00:15), of meteen bij opslaan in het beheer.
7. Mogelijke vraag voor Jack (via Vragen voor Jack): moet een percentage-actieprijs afgerond worden op ,99 of ,49, zoals bij de samples, of op de cent blijven?

## Demonstratie 11 december 2026

Op verzoek van John nog een keer van begin tot eind getoond, in de browser pane:

| Stap | Wat | Bewijs |
|---|---|---|
| 1 | Testwinkel vooraf: Glenallachie 15 op € 13,95, geen doorgestreepte prijs | `bewijs/2026-12-11-demo-1-testwinkel-vooraf.jpg` |
| 2 | Beheer: nieuwe actie "Demo 15% Glenallachie", 11–25 dec, tegel, Prijsactie 15%. Controle: van € 13,95 → € 11,86 (−15%) | `bewijs/2026-12-11-demo-2-beheer-actie.jpg` |
| 3 | Opslaan en live zetten: "Lightspeed: 1 actieprijs(zen) gezet", actie staat Live | `bewijs/2026-12-11-demo-3-beheer-live.jpg` |
| 4 | Testwinkel daarna: doorgestreept € 13,95, nu € 11,86 | `bewijs/2026-12-11-demo-4-testwinkel-actieprijs.jpg` |

Schrijfactie 7: 329878537 Glenallachie 15 → 11,86 / oud 13,95. De actie staat nog aan; na 25 december of bij intrekken gaat de prijs vanzelf terug naar € 13,95.
