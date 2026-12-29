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

## Limiet per account
30 keer beginnen per uur en 20 bestelpogingen per 24 uur. Aanpassen in `ws_afreken_mag()`.

## Toetsen (niets gaat naar buiten)
- `node --experimental-strip-types --no-warnings tools/afrekentoets/functietoets.mjs`
- `node tools/afrekentoets/browsertoets.cjs` (vraagt Playwright)
- `db-toets.sql` in een wegwerpdatabase, na `tools/seo-dbtoets/stub.sql` en `ws_testers.sql`; de tabel
  `auth.users(id uuid primary key, email text)` moet er dan staan.
