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

Meting (na uitrol, kost API-tegoed): zie de kop van `meet.mjs`.
