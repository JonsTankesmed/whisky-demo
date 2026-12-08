# Testflessen voor de Lightspeed-testwinkel

`testflessen.csv` bevat 20 echte producten van whiskysite.nl. Per product staan alleen
titel, merk, omschrijving, afbeelding, prijs en voorraad erin. De rest (smaakprofiel,
proefnotities, producenttekst, gids) moet de site er zelf bij zoeken. Dat is de proef.

## Pas importeren na Jacks "ja"
In het beheer staat de vraag "Testwinkel: mogen wij zelf iets aanmaken?" (`q-testwinkel-schrijven`).
Importeer pas als Jack daar "Ja, in de testwinkel mag dat" heeft gekozen. Kiest hij "per regel",
dan zetten we de 20 flessen eerst in het beheer klaar. In de echte winkel komt dit bestand nooit.

## Importeren (John, in de testwinkel)
1. Backoffice test-whiskysite > Tools > Imports > New Import, categorie Products.
2. Upload `testflessen.csv`. Behavior: "Only creates new products". Group by: Internal ID.
3. Bij Set Field Types: controleer dat elke kolom aan het juiste veld hangt. Wijkt een kolomnaam af
   van het sjabloon (Download Template), pas dan de kolomkop aan, niet de inhoud.
4. Na de import: in het beheer > Lightspeed een catalogussync starten (testsite, `node tools/testsite.js`).

## Kale variant: alleen titel, foto en een fictieve prijs
`testflessen-kaal.csv` bevat dezelfde 20 flessen, maar zonder merk, omschrijving, voorraad en echte
prijs. Elke fles krijgt een eigen, duidelijk verzonnen prijs (€ 11,95 tot en met € 30,95, steeds € 1
hoger). Zo zie je op de site meteen of de prijs uit de testwinkel komt en niet uit de kennisbank.
Alle andere informatie moet de site zelf uit de kennisbank halen.
Kolommen: `Internal_ID`, `Visible`, `NL_Title_Short`, `Price`, `Images` en `Data_03`. `Data_03` is
alleen de controlesleutel en is niet zichtbaar voor de klant.
Scheidingsteken is de puntkomma: met komma's leest Lightspeed alle kolommen als één kolom.
Geïmporteerd op 8 december (import 1357744, Alleen nieuwe producten toevoegen, groeperen op
Product ID): 20 producten en 20 varianten, product-id's 165715886 tot en met 165715905.
Koppeltoets zonder merk (7 december): 20 van de 20 goed. Omdat het merk ontbreekt, test deze
variant de oude-prijscontrole (The Lakes) en de voorraad niet. Voor het importeren gelden dezelfde
stappen en dezelfde voorwaarde (Jacks "ja").

## Waarom deze 20
- 10 met een producenttekst én eigen proefnotities, 10 met alleen eigen proefnotities.
- Fles en sample van dezelfde whisky (Laphroaig Select Oak, Glenallachie 15): koppeling fles ↔ sample.
- Spreiding over Islay, Speyside, Highland, Lowland, Island, Campbeltown, Ierland, Japan, India,
  Israël, Amerika, Nederland, Engeland en Wales.
- Duur (Laphroaig 36, Talisker 44) en goedkoop (samples vanaf € 4,49).
- The Lakes Signature heeft een oude prijs (€ 74,99 → € 59,99): de actie- en 30-dagencontrole.
  In de testwinkel is er geen prijshistorie, dus de site moet hier een waarschuwing geven.

## Koppelen aan de kennisbank
In de echte winkel staat in het SKU-veld het land ("Scotland"), niet een uniek nummer, en het
EAN-veld gebruiken we niet. Daarom draagt kolom `Data_03` het product-id uit de echte winkel. Dat is
alleen de controlesleutel voor deze proef: de verrijking moet het juiste product vinden op titel en
merk, en `Data_03` laat zien of dat gelukt is. In de echte winkel blijft Data_03 leeg.

De koppeling staat in `koppeling.js`. Na een catalogussync draait hij vanzelf in het beheer
(Lightspeed-verbinding > Koppeling met de kennisbank) en bewaart de uitkomst in `ws_koppeling`
(eenmalig `supabase/ws_koppeling.sql` uitvoeren). De winkelmand (`ws-mand`) zoekt daarmee het
juiste product in de testwinkel. Zonder winkel toetsen: `node tools/koppeltoets.js`.

## Bron
Gemaakt op 2026-12-05 uit de gesynchroniseerde catalogus (Supabase TankeSmed-Web, `ws_ls_producten`
en `ws_ls_varianten`). Omschrijvingen zijn ingekort en ontdaan van `div`-tags (Lightspeed staat die
niet toe in de lange omschrijving). Afbeeldingen verwijzen naar de bestaande foto's van whiskysite.nl.
