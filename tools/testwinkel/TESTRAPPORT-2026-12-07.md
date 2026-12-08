# Testrapport lokale testsite tegen de Lightspeed-testwinkel, 7 december 2026

Getest: `node tools/testsite.js` (poort 8768, gestart via `.claude/launch.json` > `testsite`) in de
interne browser, branch `claude/testsite-operationeel-26f1e3` op `711a07c`. Lightspeed alleen gelezen
(openbare winkelpagina's), niets geschreven. In de productie-Supabase (TankeSmed-Web) alleen gelezen.

## Samenvatting

De testsite zelf werkt: hij draait schoon, praat alleen met whiskysite-test en toont alle 20
testflessen met verrijking uit de kennisbank. **De keten met de testwinkel is nog niet te testen.**
De testwinkel is leeg, want Jack heeft de importvraag nog niet beantwoord. In whiskysite-test
ontbreekt de tabel `ws_koppeling`. Zonder login op whiskysite-test zijn de sync en de koppeling in
het beheer niet aan te roepen.

| # | Onderdeel | Uitkomst |
|---|---|---|
| 1 | Testsite start, geen consolefouten, alle data van whiskysite-test | **werkt** |
| 2 | Testflessen in de testwinkel | **werkt niet**: winkel leeg (blokkade Jack) |
| 3 | `ws-ls-sync` tegen de testwinkel, nachtelijke prijstaak | **niet te testen** (login en database-toegang ontbreken, winkel leeg) |
| 4 | Koppeling winkel↔kennisbank in het beheer | **niet te testen in het beheer**; de toets op het koppelstuk zelf werkt (20/20) |
| 5 | Productpagina's en ontdekroutes met verrijking | **werkt** (uit de kennisbank, niet uit de testwinkel) |
| 6 | Winkelmand via `ws-mand` naar de testwinkel-checkout | **deels**: mandje en doorsturen werken, `ws-mand` vindt geen variant |

## 1. Testsite start en praat alleen met whiskysite-test: werkt

- De server start op `http://localhost:8768`. De pagina heet `[TEST] Whiskysite.nl — …`, en de
  testbanner en het label "Testsite · testwinkel" staan erop.
- De demopoort ("Besloten demo") is gepasseerd met de vlag `wsdemo` in localStorage. De
  leeftijdscheck is aangeklikt.
- Console: geen meldingen, ook geen fouten.
- Netwerk (Resource Timing, per host):
  ```
  localhost:8768: 27 · xcudokrmlhumgwfrqrqe.supabase.co: 5 · fonts.googleapis.com: 2 · cdn.webshopapp.com: 1
  xcudokrmlhumgwfrqrqe.supabase.co/rest/v1/ws_beelden?select=product_id,versie
  xcudokrmlhumgwfrqrqe.supabase.co/rest/v1/ws_acties?select=*&order=van.desc
  xcudokrmlhumgwfrqrqe.supabase.co/rest/v1/ws_actie_producten?select=actie_id,product_id&offset=0&limit=1000
  ```
  Er zijn geen verzoeken naar `fbtsezpjutzhvjodexpa` (TankeSmed-Web). `cdn.webshopapp.com/shops/39103/…/logo.png`
  is het logo van de echte winkel, een statisch bestand en geen data.
- De productie-adressen staan alleen in `.js`-bestanden (`beelden-live.js`, `vragenlijst.js`,
  `winkelmand.js`) en die worden door `testsite.js` vervangen. In de HTML staat geen productie-adres.
  In de pagina geldt `WM_FUNCTIE = https://xcudokrmlhumgwfrqrqe.supabase.co/functions/v1/ws-mand`
  en `WM_SHOP = https://test-whiskysite.webshopapp.com/nl/`.
- Stand van whiskysite-test met de publieke sleutel (anon):
  ```
  ws_beelden 200 (0 rijen) · ws_acties 200 (0 rijen)
  ws_ls_producten / ws_ls_varianten / ws_ls_merken / ws_ls_sync_log / ws_ls_prijshistorie: 401 (afgeschermd, goed)
  ws_koppeling: 404 PGRST205 "Could not find the table 'public.ws_koppeling'"
  ```

## 2. Testflessen in de testwinkel: werkt niet (blokkade)

- `https://test-whiskysite.webshopapp.com/nl/collection/?format=json` geeft `count: 0, products: 0, brands: 0`
  (winkel "Test - Whiskysite", balk "Deze winkel is in aanbouw").
- Zoeken op laphroaig, glenallachie, lakes en penderyn levert telkens "0 producten" op.
  Screenshot: [bewijs/2026-12-07-testwinkel-leeg.jpg](bewijs/2026-12-07-testwinkel-leeg.jpg).
- De vraag `q-testwinkel-schrijven` ("Testwinkel: mogen wij zelf iets aanmaken?") staat in het beheer,
  maar heeft geen antwoord. In TankeSmed-Web (alleen gelezen) vindt een zoektocht naar "testwinkel" in
  `ws_antwoorden` en `ws_antwoord_log` 0 rijen. Het laatste antwoord in `ws_antwoorden` is van 19-11-2026.
- Daarom niet geïmporteerd, conform LEESMIJ.

## 3. ws-ls-sync en de nachtelijke prijstaak: niet te testen

- De functie staat in whiskysite-test. Een POST zonder login geeft `403 {"fout":"geen toegang"}`, dus de
  functie is uitgerold en weigert onbevoegden, zoals bedoeld. Of het v9 is, valt van buitenaf niet te zien.
- Het beheer > Lightspeed-sync op de testsite vraagt om in te loggen ("Log in om de gegevens uit Lightspeed
  te zien"). In de repo staan geen testaccounts (terecht), dus de sync is niet gestart.
- De Supabase-koppeling van deze sessie heeft geen toegang tot whiskysite-test (`list_tables` en
  `list_edge_functions` geven "You do not have permission"). Het project staat niet in de organisatie
  van TankeSmed. Daardoor zijn `cron.job` (`ws-prijssync`), de Vault-geheimen (`ws_cron_url`,
  `ws_cron_anon`, `ws_cron_sleutel`), `ws_ls_sync_log` en de functieversie niet te controleren.
- Zelfs met een login levert een sync nu 0 producten op, want de testwinkel is leeg (punt 2).

## 4. Koppeling winkel↔kennisbank: in het beheer niet te testen, het koppelstuk zelf werkt

- In het beheer niet te testen: daarvoor zijn een login, een gevulde testwinkel en de tabel
  `ws_koppeling` in whiskysite-test nodig. Die ontbreken alle drie.
- `node tools/koppeltoets.js` (alleen lokale bestanden) eindigt met "Alles goed.":
  ```
  1. De 20 testflessen: goed gekoppeld: 20 van 20
  2. Hele kennisbank: zeker_goed 6324, zeker_tweeling 47, zeker_fout 0, twijfel 0, geen 0
  3. Anders geschreven (hoofdletters, YO, punt, 70cl, volgorde): 911 van 911, 0 fout
  4. Niet in kennisbank: zeker 0 (nooit stilzwijgend een andere fles)
  5. goed · Laphroaig 10 … Cadenhead … Sample -> geen · ander merk
     goed · Singleton Radiant Spring Garden … -> twijfel · ander merk
  ```
  Een ander merk met een andere titel telt dus als niet gevonden.

## 5. Productpagina's en ontdekroutes: werkt (uit de kennisbank)

- Alle 20 testflessen openen op `#/product/<Data_03>`, met titel en smaakprofiel. Screenshot:
  [bewijs/2026-12-07-productpagina-select-oak.jpg](bewijs/2026-12-07-productpagina-select-oak.jpg).
- Bij Laphroaig Select Oak en Glenallachie 15 verwijst de fles naar de sample ("Proef eerst — sample €4,49").
- `#/collectie?q=laphroaig` toont Select Oak. `#/selectie/streek/campbeltown` toont Glen Scotia 7.
  `#/selectie/streek/islay` toont Select Oak niet (de streekselectie is een keuze, geen volledige lijst).
- Let op: de site vindt deze flessen op het nummer van de **echte** winkel in `catalogus-lokaal.js`, niet via
  de testwinkel. Dat de verrijking het juiste testwinkelproduct vindt, is pas te toetsen na import en sync.
- The Lakes Signature toont €59,99, zonder oude prijs en zonder waarschuwing. De oude prijs (€74,99)
  staat alleen in de testwinkel, die leeg is. De 30-dagencontrole is dus niet getoetst.
- Gevonden fout in de data: in de omschrijving van Laphroaig Select Oak (fles en sample) staan kapotte tekens
  (`â€œ`, `â ditributed by Maxxium UK`). Dat komt uit de broncatalogus en niet van de testsite.

## 6. Winkelmand: deels

- "In winkelwagen" op Select Oak zet de fles in het mandje: `WM.items=[{id:"6638454",…,prijs:37.99,n:1}]`
  en het teller-icoon springt op 1. `#/winkelwagen` toont de fles met een subtotaal van €37,99.
- `ws-mand` wordt aangeroepen zoals `winkelmand.js` het doet (alleen de `apikey`-kop, vanaf
  `http://localhost:8768`). Antwoord: `200 {"producten":{}}`. CORS voor localhost:8768 werkt (de fetch slaagt),
  dus `WS_TOEGESTAAN` is ingesteld. Er is geen variant gevonden: in whiskysite-test staan geen varianten
  en `ws_koppeling` ontbreekt. Daarom staat bij de fles "zelf toevoegen op Whiskysite.nl →".
- De knop "Afrekenen bij Whiskysite.nl →" opent een nieuw venster. Het browserpaneel blokkeert pop-ups die
  niet van een menselijke klik komen, dus dat venster is niet open gegaan. De bestemming is los gecontroleerd:
  `https://test-whiskysite.webshopapp.com/nl/cart/` laadt ("U heeft geen artikelen in uw winkelwagen").
  De link "zelf toevoegen" (`…/nl/laphroaig-select-oak.html`) geeft 404 in de testwinkel.
- Er is geen bestelling geplaatst en er zijn geen betaalgegevens ingevuld.
- Kleinigheid: in de teksten van mandje en afrekenen staat ook op de testsite "Whiskysite.nl". Dat klopt
  inhoudelijk niet, maar het is alleen tekst.

## Blokkades en wie ze oplost

| Blokkade | Wie | Wat |
|---|---|---|
| Testwinkel leeg | **Jack** | Vraag `q-testwinkel-schrijven` beantwoorden in het beheer (Vragen voor Jack). Daarna importeert **John** `testflessen.csv` volgens LEESMIJ. |
| ~~Tabel `ws_koppeling` ontbreekt in whiskysite-test~~ | **John** | Opgelost op 8 december: `supabase/ws_koppeling.sql` uitgevoerd in de SQL-editor van whiskysite-test. Tabel en functie bestaan; zonder login geeft de API 401 (permission denied), zoals bedoeld. |
| Geen toegang tot whiskysite-test voor Claude | **John** | Het project toevoegen aan de Supabase-koppeling (andere organisatie), of zelf in de SQL-editor controleren: `select * from cron.job where jobname='ws-prijssync'`, `select name from vault.secrets where name like 'ws_cron%'` en de versie van `ws-ls-sync`. |
| Geen login op het beheer van de testsite | **John** | Een testaccount in whiskysite-test (rol beheer) en zelf inloggen, of het wachtwoord in een lokaal, niet-gecommit bestand. Dan de catalogussync en de koppeling starten. |
| Pop-up van afrekenen niet automatisch te testen | **John** | Na de import: in de testsite zelf op "Afrekenen" klikken en controleren dat de fles in de winkelwagen van de testwinkel staat. Stop vóór betalen. |
| ~~Kapotte tekens in de Select Oak-omschrijving~~ | **code**, opgelost | `tools/winkelteksten.py` herstelt mojibake nu bij het genereren; `winkelteksten.js` opnieuw gemaakt (Select Oak plus 18 andere tekstblokken met dezelfde fout). |
| Tekst "Whiskysite.nl" bij afrekenen op de testsite | **code** (optioneel) | In `testsite.js` ook de knoptekst vervangen, of laten zo. |

## Volgorde om de proef af te maken
1. Jack beantwoordt `q-testwinkel-schrijven`.
2. ~~John voert `ws_koppeling.sql` uit in whiskysite-test~~ (gedaan op 8 december) en importeert de 20 flessen (`testflessen-kaal.csv`).
3. John logt in op de testsite > Beheer > Lightspeed-sync en start de catalogussync. Verwacht: 20 producten en
   de koppeling 20/20 "zeker", met dezelfde nummers als in Data_03.
4. Daarna opnieuw toetsen: punt 3 (inclusief de prijzen-run en `cron.job`), punt 4 in het beheer, punt 5
   The Lakes (waarschuwing voor de oude prijs) en punt 6 (variant gevonden, fles in de winkelwagen van de testwinkel).

## Commits
- Op deze branch: `.claude/launch.json` (entry `testsite` voor preview_start), dit rapport en de drie screenshots in
  `tools/testwinkel/bewijs/`. Geen wijzigingen aan site-bestanden.

## Aanvulling 8 december: testflessen geïmporteerd
- Jack antwoordde in het beheer "Ja, in de testwinkel mag dat" en "Ja, zet ze erin" (q-testwinkel-schrijven, q-testwinkel-20flessen).
- `testflessen-kaal.csv` geïmporteerd in de backoffice van test-whiskysite (import 1357744): 20 producten en 20 varianten.
  De eerste poging (1357743) las de komma-CSV als één kolom en is geannuleerd zonder iets aan te maken; het bestand gebruikt nu puntkomma's.
- Controle op de winkelkant (`/nl/collection/?format=json`): 20 producten, elk met foto, prijs € 11,95 tot en met € 30,95 en te koop.

## Aanvulling 8 december (avond): de keten van testwinkel tot winkelwagen
| Stap | Uitkomst |
|---|---|
| Nachtelijke prijstaak `ws-prijssync` | Draait: 5, 6, 7 en 8 december om 02:00, status OK (toen 0 producten, de winkel was leeg). |
| Catalogussync (beheer, Volledige sync, 22:39) | 20 producten, 20 varianten, OK. |
| Koppeling met de kennisbank | 20 van 20 "zeker" op titel (zonder merk); controle Data_03 20 van 20 goed; bewaard in `ws_koppeling` (20 regels). Alle flessen krijgen smaakprofiel en proefnotities, 8 ook producenttekst, de 4 samples hangen aan hun fles. |
| `ws-mand` | Eerst leeg: whiskysite-test draaide een oude versie zonder `ws_koppeling`. Na deploy van de repo-versie nog leeg: `service_role` mocht `ws_koppeling` niet lezen (fout in `ws_koppeling.sql`, nu hersteld met `grant select ... to service_role`). Daarna goed: variant-id, prijs € 11,95 enz. en te koop; onbekend nummer blijft weg. CORS geeft `http://localhost:8768` terug. |
| Mandje testsite | Select Oak 1× en Glenallachie 15 2×: prijzen bijgewerkt naar de testwinkel ("was € 37,99"), subtotaal € 39,85. Talisker 44 kan niet in het mandje: de site behandelt hem als "op aanvraag" (`rare`). |
| Naar de winkelwagen van de testwinkel | Zelfde adressen als `wmAfrekenen` (`cart/add/{variant}/?quantity=n`, daarna `cart/`), in een eigen tabblad omdat het browserpaneel pop-ups blokkeert. Winkelwagen: beide flessen, totaal € 39,85. Bewijs: `bewijs/2026-12-08-winkelwagen-testwinkel.jpg`. Gestopt vóór de checkout. |

### Bevindingen
1. **Productpagina's tonen de catalogusprijs**, niet de winkelprijs (Select Oak € 37,99 in plaats van € 11,95). De actuele prijs komt pas in het mandje. Voor de echte winkel betekent dit dat een prijswijziging in Lightspeed pas na een nieuwe catalogus op de productpagina staat. Keuze voor John.
2. **`ws_koppeling.sql` miste het leesrecht voor `service_role`.** Hersteld in de repo en uitgevoerd in whiskysite-test. Draai de nieuwe versie ook in productie als de koppeling daar nodig is.
3. **whiskysite-test draaide een oude `ws-mand`.** Opnieuw gedeployed via het dashboard (8 december).
4. ~~**De testwinkel heeft geen verzendmethoden**~~ Opgelost op 8 december, nagebouwd naar de echte checkout (schermafdrukken van John) en de openbare verzendpagina van whiskysite.nl:
   - "Afhalen in de Winkel (Leiden NL)!", gratis, voor alle landen hieronder (type ophalen, id 750760).
   - Nederland: "Bezorgd thuis of op het werk", "Zo snel mogelijk bezorgd", € 6,95 (id 750736).
   - 21 landen "Shipping with PostNL to: {land}" en Griekenland "Shipping with DHL Parcel to: Griekenland", elk met het tarief voor 1 fles (Duitsland € 9,95, Frankrijk € 9,95, Italië € 11,95 … Noorwegen en Zwitserland € 27,95; id 750737 tot en met 750759).
   - Niet nagebouwd: "Ophalen bij PostNL locatie" (vraagt de PostNL-koppeling) en de staffels per aantal flessen (Lightspeed rekent in gewichtsklassen; de testflessen hebben geen gewicht). België, Zweden, Ierland, Finland en de VS krijgen, net als in de echte winkel, geen verzending.
   - Controle in de winkelwagen: Nederland toont Bezorgd thuis € 6,95 en Afhalen € 0,00 (`bewijs/2026-12-08-bezorgopties-nl.jpg`); Duitsland toont "Shipping with PostNL to: Duitsland" en Afhalen.
   - Aangemaakt via de backoffice van de testwinkel (Johns login, Jacks akkoord voor de testwinkel). De testwinkel staat nog "in aanbouw".
5. Afrekenen vanuit het browserpaneel opent geen pop-up; in een gewone browser wel. De stap zelf is met dezelfde adressen getest.

### Nog open
- Checkout vanaf "Uw gegevens" tot vóór betalen: daar worden persoonsgegevens ingevuld, dus John klikt zelf.
- Prijswijziging in de testwinkel (John of Jack) en controleren dat de nachtelijke prijstaak hem de volgende ochtend oppakt.
