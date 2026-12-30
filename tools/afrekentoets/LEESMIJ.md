# Afrekenen alleen voor testers

Bestellen in de testwinkel kan alleen met een testaccount. De controle zit in `supabase/functions/ws-afrekenen`
en `supabase/ws_testers.sql`; het inlogscherm in `afrekenen.js` is er alleen voor het gemak.

## Aanzetten (alleen in Supabase-project whiskysite-test)
1. SQL-editor: voer `supabase/ws_testers.sql` uit.
2. Authentication > Users: maak de testaccounts aan. Wachtwoorden horen niet in deze repo of in een mail.
3. SQL-editor: zet elk account op de lijst (voorbeeld bovenin `ws_testers.sql`).
4. Rol `ws-afrekenen` uit met "Verify JWT" uit: de functie controleert de login zelf.
5. Controleer: zonder login moet de functie 401 geven, met een testaccount komen de bezorgopties.

Eerst de SQL, dan de functie. Andersom weigert de functie iedereen, ook testers.

## Schakelaar op de demo
`AF_SCHAKELAAR` bovenin `afrekenen.js`, los van `WM_SHOP`. Omzetten alleen na akkoord van John.
- `uit`: afrekenen op de demo is een voorbeeld.
- `proef`: alleen in een browser die de demo een keer opende met `?testwinkel=1`. Weer uit: `?testwinkel=0`.
  Zo staat het in de repo sinds 30-12-2026 (akkoord John).
- `aan`: voor iedereen op de demo. Bestellen vraagt nog steeds een testaccount.

Op de demo komen prijzen en productpagina's uit de echte winkel; het afrekenen gebruikt variant en prijs
uit de testwinkel. Een fles die daar niet staat of uitverkocht is, kan niet mee; de tester krijgt dan een
melding. Vanuit het mandje gaat er met de schakelaar aan niets naar de winkelwagen van whiskysite.nl.

De pagina `#/testflessen` ("Te bestellen in de test") toont welke flessen mee kunnen. De nummers staan in
`testflessen.js`; na een nieuwe import opnieuw maken met `node tools/testwinkel/maak-testlijst.js`.

## Limiet per account
30 keer beginnen per uur en 20 bestelpogingen per 24 uur. Aanpassen in `ws_afreken_mag()`.

## Toetsen (niets gaat naar buiten)
- `node --experimental-strip-types --no-warnings tools/afrekentoets/functietoets.mjs`
- `node tools/afrekentoets/browsertoets.cjs` (vraagt Playwright)
- `node tools/afrekentoets/demotoets.cjs` toetst de schakelaar: uit, proef en aan (vraagt Playwright)
- `db-toets.sql` in een wegwerpdatabase, na `tools/seo-dbtoets/stub.sql` en `ws_testers.sql`; de tabel
  `auth.users(id uuid primary key, email text)` moet er dan staan.
