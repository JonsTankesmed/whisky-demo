# Sommelier: actueel houden

De sommelier (Edge Function `ws-sommelier`) leest alles uit de database. Hoe elk onderdeel actueel blijft:

| Onderdeel | Hoe het bijgewerkt wordt | Handwerk |
|---|---|---|
| Prijs, voorraad, actieprijs, aanbiedingscategorie | live uit de Lightspeed-sync (view `ws_sommelier_live`) | geen |
| Lopende acties op de site | live uit `ws_acties` (titel, regel, einddatum; nooit codes) | geen |
| Jacks oordelen (turf, profiel, omschrijving, soort) | trigger op `ws_antwoorden`: direct na elk oordeel in Beoordelen | geen |
| Nieuwe whisky's in Lightspeed, uit of terug in het assortiment, 'nieuw binnen' | `ws_sommelier_bij()` elke nacht om 03:10, na de sync | geen |
| Catalogus en smaakprofielen (`catalogus-lokaal.js`, `winkelteksten.js`) | verversen, zie hieronder | na elke catalogusronde |
| Kennisbank en gidsen (Obsidian-kluis) | verversen, zie hieronder | na werk in de kluis |

In Beheer › Sommelier staat per onderdeel wanneer het voor het laatst is bijgewerkt (tabel `ws_sommelier_bron`). Een rode datum betekent: verversen.

## Verversen na een catalogusronde

```
node tools/sommelier/vul_flessen.cjs
```

Laad daarna `tools/sommelier/uit/flessen-01.sql` … `flessen-10.sql`, `alias.sql` en als laatste `flessen-99.sql` op de database (Supabase, project fbtsezpjutzhvjodexpa). `flessen-99.sql` legt Jacks oordelen opnieuw over de nieuwe stand, vult aan uit Lightspeed en zet de datum. Daarbij leidt `ws_sommelier_afleiden()` (ook elke nacht) af welke producten geen whisky zijn, welke smaak uit de proefnotitie blijkt en welk profiel van dezelfde whisky overgenomen kan worden.

Een rookscore die niet uit eigen tekst komt maar van zusterflessen is overgenomen (`herk` in `beoordeling.js`), krijgt in `basis` het merkteken `rook_geerfd`. Vindt Jack minstens 3 flessen van die stokerij duidelijk minder rokerig, dan zet `ws_sommelier_oordelen()` de rook op onbekend tot hij de fles zelf beoordeelt. Alleen dit merkteken bijwerken: laad `rook-geerfd.sql`.

## Verversen na werk in de kennisbank

Vanuit de kluis (`C:\Obsidian\Whiskysite`):

```
python .scripts/kennis_export.py "C:/Dev/whisky-demo/tools/sommelier/uit"
```

Laad `kennis-wijzigingen.sql` (alleen wat nieuw, gewijzigd of verdwenen is) en leg de stand vast:

```
python .scripts/kennis_export.py "C:/Dev/whisky-demo/tools/sommelier/uit" --geladen
```

De eerste keer, of bij twijfel: laad de volledige set `kennis-01.sql` … `kennis-07.sql` en daarna `kennis-opruimen.sql`.

## Toetsen

```
node tools/sommelier/kerntoets.mjs
node tools/sommelier/afstandtoets.mjs
```

Meting (na uitrol, kost API-tegoed), in PowerShell 7:

1. Eenmalig `meetsleutel.ps1`: maakt `WS_SOMMELIER_ZOUT` en `WS_SOMMELIER_PROEF_SLEUTEL`, zet ze in Supabase en bewaart de proefsleutel versleuteld in `uit/`.
2. `meet.ps1 --model alle --droog` toont wat er gevraagd zou worden, zonder kosten.
3. `meet.ps1 --model alle --max-eur 15` meet 70 vragen per model. Onderbroken? Zelfde `--naam` hervat. Overige opties: kop van `meet.mjs`.

De meting zoekt ook naar werknotities van het model, aanspreken met u, bedragen in de tekst en interne woorden. Tussennotities die de server heeft tegengehouden staan per vraag in de uitvoer.

Metingen tellen niet mee voor het plafond van bezoekers; ze hebben een eigen plafond van € 20 per dag (`PROEF_PLAFOND` in `index.ts`).
