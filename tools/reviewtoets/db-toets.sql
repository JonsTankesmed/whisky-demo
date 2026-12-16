-- Toets van supabase/ws_reviews.sql in een wegwerpdatabase (zie LEESMIJ.md). Raakt geen echt project.
\set ON_ERROR_STOP on
create function pg_temp.eis(naam text, goed boolean) returns void language plpgsql as $$
begin if goed is not true then raise exception 'FOUT: %', naam; end if; raise notice 'goed: %', naam; end $$;
create function pg_temp.moet_falen(naam text, q text, code text default null) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if code is not null and sqlstate <> code then raise exception 'FOUT: % (andere fout: % %)', naam, sqlstate, sqlerrm; end if;
    raise notice 'goed: % (%)', naam, sqlstate; return; end;
  raise exception 'FOUT: % werd toegelaten', naam;
end $$;
grant usage on schema public to anon, authenticated, service_role;
alter role service_role bypassrls;  -- zoals bij Supabase
-- Nabootsing van het brede leesrecht uit ws_inrichting.sql, vóór een tweede uitvoering.
grant select on all tables in schema public to authenticated;
\i /werk/ws_reviews.sql
select pg_temp.eis('tweede uitvoering trekt het brede leesrecht in',
  not has_table_privilege('authenticated','public.ws_reviews','select')
  and not has_table_privilege('anon','public.ws_reviews','select')
  and not has_table_privilege('authenticated','public.ws_reviews','insert,update,delete'));

set role service_role;
insert into public.ws_reviews (fles, gezocht_op, zoekterm, kandidaten) values (1, now(), 'Ardbeg 10', '[{"titel":"x"}]');
insert into public.ws_reviews (fles, site, schrijver, artikel_titel, link, botteling, fragment, status)
 values (2,'WhiskyNotes','Ruben Luyten','Glenallachie 15','https://www.whiskynotes.be/2024/glenallachie/glenallachie-15/','Glenallachie 15','Rich and sweet.','voorstel');
reset role;

select pg_temp.moet_falen('andere host', $q$update public.ws_reviews set link='https://kwaad.example/a/' where fles=2$q$, '23514');
select pg_temp.moet_falen('http', $q$update public.ws_reviews set link='http://www.whiskynotes.be/2024/a/b/' where fles=2$q$, '23514');
select pg_temp.moet_falen('host als voorvoegsel', $q$update public.ws_reviews set link='https://www.whiskynotes.be.kwaad.example/2024/a/b/' where fles=2$q$, '23514');
select pg_temp.moet_falen('aanhalingsteken in link', $q$update public.ws_reviews set link='https://www.whiskynotes.be/2024/a/b"/' where fles=2$q$, '23514');
select pg_temp.moet_falen('schrijver hoort niet bij site', $q$update public.ws_reviews set schrijver='Thijs Klaverstijn' where fles=2$q$, '23514');
select pg_temp.moet_falen('link zonder site', $q$update public.ws_reviews set site=null where fles=2$q$, '23514');
select pg_temp.moet_falen('voorstel zonder fragment', $q$update public.ws_reviews set fragment=' ' where fles=2$q$, '23514');
select pg_temp.moet_falen('fragment boven 600 tekens', $q$update public.ws_reviews set fragment=repeat('a',601) where fles=2$q$, '23514');
select pg_temp.moet_falen('zes kandidaten', $q$update public.ws_reviews set kandidaten='[1,2,3,4,5,6]' where fles=1$q$, '23514');
select pg_temp.moet_falen('kandidaten geen lijst', $q$update public.ws_reviews set kandidaten='{}' where fles=1$q$, '23514');
select pg_temp.moet_falen('onbekende status', $q$update public.ws_reviews set status='live' where fles=2$q$, '23514');
select pg_temp.moet_falen('geplaatst zonder beoordelaar', $q$update public.ws_reviews set status='geplaatst' where fles=2$q$, '23514');
update public.ws_reviews set status='niet' where fles=1;
select pg_temp.eis('niet mag zonder fragment, versie telt op', (select status='niet' and versie=2 from public.ws_reviews where fles=1));

-- bezoeker
set role anon;
select pg_temp.eis('bezoeker ziet geen voorstel', (select count(*)=0 from public.ws_reviews_publiek()));
select pg_temp.moet_falen('bezoeker leest de tabel', 'select * from public.ws_reviews', '42501');
select pg_temp.moet_falen('bezoeker schrijft', $q$update public.ws_reviews set status='niet'$q$, '42501');
select pg_temp.moet_falen('bezoeker roept beheer aan', $q$select * from public.ws_reviews_beheer('{2}')$q$, '42501');
reset role;
update public.ws_reviews set status='geplaatst', beoordeeld_door='00000000-0000-0000-0000-00000000000a', beoordeeld_op=now() where fles=2;
set role anon;
select pg_temp.eis('bezoeker ziet de geplaatste review', (select count(*)=1 from public.ws_reviews_publiek() where fles=2 and fragment='Rich and sweet.'));
select pg_temp.eis('bezoeker ziet geen beoordelaar, status of kandidaten',
  (select not (j ?| array['beoordeeld_door','beoordeeld_op','status','kandidaten','zoekterm']) from (select to_jsonb(p) j from public.ws_reviews_publiek() p) x));
reset role;

-- marketing
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
set role authenticated;
select pg_temp.moet_falen('marketing roept beheer aan', $q$select * from public.ws_reviews_beheer('{2}')$q$, '42501');
select pg_temp.moet_falen('marketing leest de tabel', 'select * from public.ws_reviews', '42501');
select pg_temp.moet_falen('marketing schrijft', $q$insert into public.ws_reviews(fles) values (4)$q$, '42501');
select pg_temp.eis('marketing ziet wat een bezoeker ziet', (select count(*)=1 from public.ws_reviews_publiek()));
reset role;

-- beoordelaar
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
set role authenticated;
select pg_temp.eis('beoordelaar ziet de rij, zonder wie beoordeelde',
  (select nieuw and rij->>'status'='geplaatst' and not rij ? 'beoordeeld_door' from public.ws_reviews_beheer('{2}')));
select pg_temp.eis('oude fles is niet nieuw', (select not nieuw and rij is null from public.ws_reviews_beheer('{3}')));
select pg_temp.eis('nieuwe fles zonder rij', (select nieuw and rij is null from public.ws_reviews_beheer('{4}')));
select pg_temp.eis('onbekende fles komt niet terug', (select count(*)=0 from public.ws_reviews_beheer('{999}')));
select pg_temp.moet_falen('beoordelaar leest de tabel rechtstreeks', 'select * from public.ws_reviews', '42501');
select pg_temp.moet_falen('beoordelaar schrijft rechtstreeks', $q$update public.ws_reviews set status='niet'$q$, '42501');
reset role;
\echo ALLE TOETSEN GOED
