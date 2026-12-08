# Samples aanvinken en in Lightspeed zetten (9 december 2026)

## Wat er staat
- **Beheer > Winkel > Samples** (`samples.js`). Per fles: foto, naam, flesprijs, of er al een sample in de
  winkel staat, vinkje "sample verkopen", maat (6 of 3 cl), prijs (voorstel, aan te passen), status en per
  regel de knop **Zet in Lightspeed** of **Prijs bijwerken**. Die knop vraagt eerst om bevestiging.
- **Prijsregel:** 10,5% van de flesprijs, omgerekend per cl, naar boven afgerond op ,49 of ,99, minimaal
  € 4,49 (3 cl: € 2,49). Afgeleid uit 912 bestaande samples van 6 cl bij een fles van 70 cl; bij 390 precies
  gelijk aan Jacks prijs, bij ongeveer twee derde binnen € 0,50. In de kennisbank stond geen vaste regel.
  Jacks eigen prijs gaat altijd voor.
- **Opslag:** `ws_samples` en `ws_samples_log` (`supabase/ws_samples.sql`). RLS via `ws_heeft_toegang()`;
  het beheer mag alleen vinkje, prijs en maat schrijven. Wat in Lightspeed staat, schrijft alleen de functie.
- **Edge Function `ws-samples`.** Eén fles per aanroep, alleen als die is aangevinkt. Nieuw sampleproduct =
  eigen product (zoals de 1.500 bestaande samples), titel "<fles> <abv>% 6 CL Sample", verborgen, voorraad 0,
  Jacks sample-foto. Bestaat de sample al, dan alleen de prijs. Een bestaande sample van vóór deze functie
  wordt alleen gekoppeld als de naam (zonder maat, alcohol en "sample") gelijk is aan die van de fles.
  Werkt alleen met `WS_SAMPLES=aan`. Sleutel: `WS_LS_SAMPLE_KEY/SECRET`, of zolang die er niet zijn de
  checkoutsleutel `WS_LS_CHECKOUT_KEY/SECRET` (op aanwijzing van John). Verify JWT staat uit; de functie
  controleert zelf `ws_heeft_toegang()`.

## Inrichting whiskysite-test (9 december, via het dashboard)
1. `supabase/ws_samples.sql` uitgevoerd (inclusief de grant aan `service_role`, die dit project niet vanzelf geeft).
2. Functie `ws-samples` gedeployd, Verify JWT uit.
3. Geheim `WS_SAMPLES=aan` gezet. Geen eigen samplesleutel: de checkoutsleutel heeft ook productrechten.

## TankeSmed-Web (live demo, 9 december)
Alleen de tabellen: `ws_samples.sql` als migratie `ws_samples` toegepast (RLS aan, anon geen toegang).
Daar staat géén functie `ws-samples` en géén `WS_SAMPLES`: Jack kan in de live demo aanvinken en prijzen
bewaren, maar er gaat niets naar zijn echte winkel. De knop "Zet in Lightspeed" geeft daar een foutmelding.

## Getest in de testwinkel
| Test | Uitkomst |
|---|---|
| Aanvinken The Lakes Signature | bewaard met voorstel € 4,49 (fictieve flesprijs € 29,95 → minimum) |
| Prijs aangepast naar € 5,49, pagina herladen | vinkje en € 5,49 blijven staan |
| Zet in Lightspeed | `POST products` 201: product 165716632 "The Lakes Single Malt Signature 47% 6 CL Sample", hidden; `PUT variants/329880902` 200: priceIncl 5.49, stockLevel 0, stockTracking enabled; `POST products/#/images` 201 |
| Prijs naar € 5,99, Prijs bijwerken | `GET products/#` 200, `PUT variants/#` 200: priceIncl 5.99 |
| Aanroep zonder login | 403 `{"fout":"geen toegang"}` |
| Logboek | 3 keuzes en 2 Lightspeed-acties, met naam (John) |

Bewijs: `bewijs/2026-12-09-samples-aangemaakt.jpg`, `bewijs/2026-12-09-samples-prijs-bijgewerkt.png`.
De bevestigingsvraag van de knop is bij de test in de browser automatisch met "ja" beantwoord (de vraag zelf
is gelogd en klopt).

**Schrijfacties in de testwinkel:** één verborgen product aangemaakt (165716632, met variant en foto) en
daarvan één keer de prijs gewijzigd. Verder niets. Het product kan blijven staan of in de backoffice weg.

## Open voor de echte winkel
- Apart akkoord van John, en Jack via de demo (de vraag `q-testwinkel-schrijven` staat ook nog open).
- In Jacks hoofdproject: `ws_samples.sql` uitvoeren, `ws-samples` deployen, een eigen sleutel met alleen
  productrechten (`WS_LS_SAMPLE_*`; liever niet de checkoutsleutel delen) en pas dan `WS_SAMPLES=aan`.
- Jack laten bevestigen dat de prijsregel klopt (10,5%, ,49/,99, minimaal € 4,49), via Vragen voor Jack.
- Na het aanmaken staat de sample pas na de volgende catalogussync in "Bestaat al"; de status in de tab
  komt direct uit `ws_samples`.
- Bestaande samples (van vóór deze functie) koppelt de knop op naam; in de echte winkel steekproefsgewijs
  nakijken of dat bij afwijkende titels goed gaat.
