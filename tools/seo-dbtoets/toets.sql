\set ON_ERROR_STOP on
\set B '00000000-0000-0000-0000-00000000000b'
\set J '00000000-0000-0000-0000-00000000000a'
\set M '00000000-0000-0000-0000-00000000000c'
create or replace function pg_temp.als(wie text) returns void language sql as
$$ select set_config('request.jwt.claim.sub', wie, false) $$;
create or replace function pg_temp.st(k text) returns text language sql as
$$ select status || '/' || herkomst || '/' || opnieuw from public.ws_seo where sleutel = k $$;
create or replace function pg_temp.eis(naam text, ok boolean) returns void language plpgsql as
$$ begin if ok is not true then raise exception 'TOETS FAALT: %', naam; end if; raise notice 'goed: %', naam; end $$;
create or replace function pg_temp.moet_falen(naam text, q text) returns void language plpgsql as
$$ begin begin execute q; exception when others then raise notice 'goed: % (geweigerd: %)', naam, sqlerrm; return; end;
   raise exception 'TOETS FAALT: % had geweigerd moeten worden', naam; end $$;

-- 1. De schrijver bewaart: alleen flessen van na de peildatum
select pg_temp.als('');
select pg_temp.eis('1 schrijver bewaart 1, 2 en 4, niet de oude fles 3',
 (select array_agg(x order by x) from public.ws_seo_auto_zet(
   '[{"sleutel":"product:1","titel":"Ardbeg 10","omschrijving":"a","bron":{}},
     {"sleutel":"product:2","titel":"Glenallachie 15","omschrijving":"b","bron":{}},
     {"sleutel":"product:3","titel":"Oud","omschrijving":"c","bron":{}},
     {"sleutel":"product:4","titel":"Kavalan","omschrijving":"d","bron":{}}]'::jsonb, :'B') x)
 = array['product:1','product:2','product:4']);
select pg_temp.eis('1b status concept, herkomst automatisch', pg_temp.st('product:1') = 'concept/automatisch/false');
create temp table if not exists _n(n int); truncate _n; insert into _n select count(*) from public.ws_seo_auto_zet('[{"sleutel":"product:1","titel":"ANDERS","omschrijving":"x","bron":{}}]'::jsonb, :'B');
select pg_temp.eis('1c tweede keer schrijven overschrijft niets (aantal)', (select n from _n) = 0);
select pg_temp.eis('1c tweede keer schrijven overschrijft niets', (select titel from public.ws_seo where sleutel='product:1') = 'Ardbeg 10');
create temp table if not exists _j(n int); insert into _j select count(*) from public.ws_seo_auto_zet('[{"sleutel":"product:1","titel":"x","omschrijving":"y","bron":{}}]'::jsonb, :'J');
select pg_temp.eis('1d schrijver mag namens de beoordelaar starten (overschrijft niets)', (select n from _j) = 0);
select pg_temp.moet_falen('2 schrijver namens marketing',
 $q$select public.ws_seo_auto_zet('[{"sleutel":"product:1","titel":"x","omschrijving":"y","bron":{}}]'::jsonb, '00000000-0000-0000-0000-00000000000c')$q$);

-- 3. Jack keurt het profiel goed: de tekst gaat mee
select pg_temp.als(:'J');
insert into public.ws_antwoorden (vraag_id, lijst, oordeel, waarde) values ('product:1','beoordelen','akkoord','{"w":"ja"}');
select pg_temp.eis('3 akkoord op profiel keurt tekst goed', pg_temp.st('product:1') = 'akkoord_profiel/automatisch/false'
 and (select beoordeeld_door from public.ws_seo where sleutel='product:1') = :'J');

-- 4. Marketing kan dat niet (zou in het echt ook door RLS op ws_antwoorden worden tegengehouden)
select pg_temp.als(:'M');
insert into public.ws_antwoorden (vraag_id, lijst, oordeel, waarde) values ('product:2','beoordelen','akkoord','{"w":"ja"}');
select pg_temp.eis('4 marketing keurt geen tekst goed', pg_temp.st('product:2') = 'concept/automatisch/false');
delete from public.ws_antwoorden where vraag_id = 'product:2';

-- 5. Groepsbesluit keurt geen tekst goed
select pg_temp.als(:'J');
insert into public.ws_antwoorden (vraag_id, lijst, oordeel, waarde) values ('product:2','beoordelen','akkoord','{"w":"ja","groep":true}');
select pg_temp.eis('5 groepsbesluit keurt geen tekst goed', pg_temp.st('product:2') = 'concept/automatisch/false');

-- 6. Assen bijgesteld: opnieuw schrijven, daarna goedkeuren
update public.ws_antwoorden set oordeel='bijgesteld', waarde='{"w":{"a":[1,2,3,4],"was":[0,2,3,4]}}' where vraag_id='product:2';
select pg_temp.eis('6 bijgestelde assen: tekst moet opnieuw', pg_temp.st('product:2') = 'concept/automatisch/true');
select pg_temp.als('');
create temp table if not exists _n(n int); truncate _n; insert into _n select count(*) from public.ws_seo_auto_zet('[{"sleutel":"product:2","titel":"Glenallachie 15 nieuw","omschrijving":"b2","bron":{}}]'::jsonb, :'B');
select pg_temp.eis('6b schrijver vervangt de tekst die opnieuw moet (aantal)', (select n from _n) = 1);
select pg_temp.eis('6b schrijver vervangt de tekst die opnieuw moet', pg_temp.st('product:2') = 'concept/automatisch/false'
 and (select titel from public.ws_seo where sleutel='product:2') = 'Glenallachie 15 nieuw');
select pg_temp.als(:'J');
update public.ws_antwoorden set waarde='{"w":{"a":[1,2,3,4],"was":[0,2,3,4],"oms":"ja"}}' where vraag_id='product:2';
select pg_temp.eis('6c alleen omschrijving akkoord keurt de tekst niet goed', pg_temp.st('product:2') = 'concept/automatisch/false');
update public.ws_antwoorden set waarde='{"w":{"a":[1,2,3,4],"was":[0,2,3,4],"oms":"ja","seo":"ja"}}' where vraag_id='product:2';
select pg_temp.eis('6d akkoord op de tekst met dezelfde assen keurt de nieuwe tekst goed', pg_temp.st('product:2') = 'akkoord_profiel/automatisch/false');

-- 7. Een mens past een automatische tekst aan: die is daarna van de mens
select pg_temp.als(:'M');
update public.ws_seo set titel = 'Kavalan door Dennis' where sleutel = 'product:4';
select pg_temp.eis('7 aangepaste tekst is van de mens', pg_temp.st('product:4') = 'concept/mens/false');
select pg_temp.als('');
create temp table if not exists _n(n int); truncate _n; insert into _n select count(*) from public.ws_seo_auto_zet('[{"sleutel":"product:4","titel":"AUTOMAAT","omschrijving":"x","bron":{}}]'::jsonb, :'B');
select pg_temp.eis('7b schrijver overschrijft een tekst van een mens niet (aantal)', (select n from _n) = 0);
select pg_temp.eis('7b schrijver overschrijft een tekst van een mens niet', (select titel from public.ws_seo where sleutel='product:4') = 'Kavalan door Dennis');
select pg_temp.als(:'J');
insert into public.ws_antwoorden (vraag_id, lijst, oordeel, waarde) values ('product:4','beoordelen','akkoord','{"w":"ja"}');
select pg_temp.eis('7c akkoord op profiel keurt een tekst van een mens niet goed', pg_temp.st('product:4') = 'concept/mens/false');

-- 8. De status akkoord_profiel is niet met de hand te zetten
select pg_temp.als(:'M');
select pg_temp.moet_falen('8 marketing zet akkoord_profiel', $q$update public.ws_seo set status='akkoord_profiel' where sleutel='product:4'$q$);
select pg_temp.moet_falen('8a marketing zet akkoord', $q$update public.ws_seo set status='akkoord' where sleutel='product:4'$q$);
select pg_temp.als(:'J');
select pg_temp.moet_falen('8b beoordelaar zet akkoord_profiel met de hand', $q$update public.ws_seo set status='akkoord_profiel' where sleutel='product:4'$q$);
select pg_temp.moet_falen('8c nieuwe rij direct als akkoord_profiel', $q$insert into public.ws_seo (sleutel, soort, titel, status) values ('product:99','product','x','akkoord_profiel')$q$);
update public.ws_seo set herkomst = 'automatisch' where sleutel = 'product:4';
select pg_temp.eis('8d herkomst is niet met de hand terug te zetten', pg_temp.st('product:4') = 'concept/mens/false');

-- 9. Jack past een goedgekeurde automatische tekst aan: zijn eigen akkoord
update public.ws_seo set omschrijving = 'Door Jack herschreven' where sleutel = 'product:1';
select pg_temp.eis('9 eigen tekst van de beoordelaar wordt gewoon akkoord', pg_temp.st('product:1') = 'akkoord/mens/false');

-- 10. Noodknop
select pg_temp.moet_falen('10 noodknop door beoordelaar', $q$select public.ws_seo_auto_intrekken()$q$);
select pg_temp.als(:'B');
truncate _n; insert into _n select public.ws_seo_auto_intrekken();
select pg_temp.eis('10b noodknop zet 1 tekst terug', (select n from _n) = 1 and pg_temp.st('product:2') = 'concept/automatisch/false');
select pg_temp.eis('10c handmatig goedgekeurde tekst blijft staan', pg_temp.st('product:1') = 'akkoord/mens/false');

-- 11. Akkoord ingetrokken
select pg_temp.als(:'J');
update public.ws_antwoorden set oordeel='akkoord', waarde='{"w":{"a":[1,2,3,4],"was":[0,2,3,4],"oms":"ja","seo":"ja","x":1}}' where vraag_id='product:2';
select pg_temp.eis('11 opnieuw goedgekeurd na noodknop', pg_temp.st('product:2') = 'akkoord_profiel/automatisch/false');
update public.ws_antwoorden set oordeel='afgekeurd', waarde='{"w":"nee"}' where vraag_id='product:2';
select pg_temp.eis('11b afgekeurd profiel trekt het akkoord op de tekst in', pg_temp.st('product:2') = 'concept/automatisch/false');

-- 11c. Eén besluitobject per fles: alleen seo:'ja' keurt de tekst
select pg_temp.als(:'B');
insert into public.ws_ls_producten (ls_id, titel, merk, ls_aangemaakt) values (5,'Springbank 10 0,70 ltr 46%','Springbank','2026-12-09');
create temp table if not exists _k(n int); insert into _k select count(*) from public.ws_seo_auto_zet('[{"sleutel":"product:5","titel":"Springbank 10","omschrijving":"e","bron":{}}]'::jsonb, :'B');
select pg_temp.als(:'J');
insert into public.ws_antwoorden (vraag_id, lijst, oordeel, waarde) values ('product:5','beoordelen','bijgesteld','{"w":{"oms":"nee"}}');
select pg_temp.eis('11c niet plaatsen op de omschrijving keurt de tekst niet goed', pg_temp.st('product:5') = 'concept/automatisch/false');
update public.ws_antwoorden set waarde='{"w":{"oms":"Eigen tekst van Jack"}}' where vraag_id='product:5';
select pg_temp.eis('11d eigen omschrijving keurt de tekst niet goed', pg_temp.st('product:5') = 'concept/automatisch/false');
update public.ws_antwoorden set oordeel='akkoord', waarde='{"w":{"oms":"Eigen tekst van Jack","prof":"ja","seo":"ja"}}' where vraag_id='product:5';
select pg_temp.eis('11e alles klopt met eigen omschrijving keurt de tekst goed', pg_temp.st('product:5') = 'akkoord_profiel/automatisch/false');
update public.ws_antwoorden set oordeel='bijgesteld', waarde='{"w":{"oms":"ja","prof":"ja","seo":"ja"}}' where vraag_id='product:5';
select pg_temp.eis('11f omschrijving wijzigen houdt het akkoord op de tekst', pg_temp.st('product:5') = 'akkoord_profiel/automatisch/false');
update public.ws_antwoorden set waarde='{"w":{"oms":"ja","prof":"ja","a":[3,2,1,0],"was":[2,2,1,0]}}' where vraag_id='product:5';
select pg_temp.eis('11g as bijstellen na akkoord: tekst moet opnieuw', pg_temp.st('product:5') = 'concept/automatisch/true');
update public.ws_antwoorden set oordeel='akkoord', waarde='{"w":{"oms":"ja","prof":"ja","a":[3,2,1,0],"was":[2,2,1,0],"seo":"ja"}}' where vraag_id='product:5';
select pg_temp.eis('11h akkoord terwijl de tekst opnieuw moet keurt niets', pg_temp.st('product:5') = 'concept/automatisch/true');
select pg_temp.als(:'B');
truncate _k; insert into _k select count(*) from public.ws_seo_auto_zet('[{"sleutel":"product:5","titel":"Springbank 10 herschreven","omschrijving":"e2","bron":{}}]'::jsonb, :'B');
select pg_temp.eis('11i herschreven tekst wacht weer op akkoord', pg_temp.st('product:5') = 'concept/automatisch/false');
select pg_temp.als(:'J');
update public.ws_antwoorden set waarde='{"w":{"oms":"ja","prof":"ja","a":[3,2,1,0],"was":[2,2,1,0]}}' where vraag_id='product:5';
update public.ws_antwoorden set waarde='{"w":{"oms":"ja","prof":"ja","a":[3,2,1,0],"was":[2,2,1,0],"seo":"ja"}}' where vraag_id='product:5';
select pg_temp.eis('11j nieuw akkoord op de herschreven tekst', pg_temp.st('product:5') = 'akkoord_profiel/automatisch/false');
update public.ws_antwoorden set waarde='{"w":{"oms":"ja","prof":"ja","a":[3,2,1,0],"was":[2,2,1,0]}}' where vraag_id='product:5';
select pg_temp.eis('11k akkoord op de tekst intrekken', pg_temp.st('product:5') = 'concept/automatisch/false');

-- 12. Rechten
select pg_temp.eis('12 ingelogde gebruiker kan de schrijver-opslag niet aanroepen',
 not has_function_privilege('authenticated','public.ws_seo_auto_zet(jsonb,uuid)','execute')
 and not has_function_privilege('anon','public.ws_seo_auto_zet(jsonb,uuid)','execute')
 and has_function_privilege('service_role','public.ws_seo_auto_zet(jsonb,uuid)','execute'));
select pg_temp.eis('12b anoniem kan niets', not has_function_privilege('anon','public.ws_seo_auto_intrekken()','execute')
 and not has_table_privilege('anon','public.ws_seo','select'));
select pg_temp.eis('12c logboek heeft elke wijziging', (select count(*) from public.ws_vindbaarheid_log where tabel='ws_seo') >= 10);

-- 13. Andere lijsten en vragen raken de tekst niet
insert into public.ws_antwoorden (vraag_id, lijst, oordeel, waarde) values ('turf:2','beoordelen','akkoord','{"w":"ja"}');
select pg_temp.eis('13 ander soort besluit doet niets', pg_temp.st('product:2') = 'concept/automatisch/false');

-- 14. De goedgekeurde tekst voor bezoekers
select pg_temp.eis('14 concept is niet te zien', (select count(*) from public.ws_seo_tekst(2)) = 0 and pg_temp.st('product:2') like 'concept/%');
update public.ws_antwoorden set oordeel='akkoord', waarde='{"w":{"oms":"ja","prof":"ja","a":[3,2,1,0],"was":[2,2,1,0],"seo":"ja"}}' where vraag_id='product:5';
select pg_temp.eis('14b akkoord samen met het profiel is te zien', (select titel from public.ws_seo_tekst(5)) = 'Springbank 10 herschreven');
select pg_temp.eis('14c gewoon akkoord van een mens is te zien', (select count(*) from public.ws_seo_tekst(1)) = 1);
update public.ws_antwoorden set waarde='{"w":{"oms":"ja","prof":"ja","a":[0,2,1,0],"was":[3,2,1,0]}}' where vraag_id='product:5';
select pg_temp.eis('14d tekst die opnieuw moet is weer weg', (select count(*) from public.ws_seo_tekst(5)) = 0);
select pg_temp.eis('14e bezoeker mag de functie, niet de tabel', has_function_privilege('anon','public.ws_seo_tekst(bigint)','execute')
 and not has_table_privilege('anon','public.ws_seo','select'));
set role anon;
select count(*) as bezoeker_ziet from public.ws_seo_tekst(1);
reset role;
\echo ALLE TOETSEN GOED
