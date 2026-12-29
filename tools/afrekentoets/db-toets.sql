-- Toets van supabase/ws_testers.sql in een wegwerpdatabase (na tools/seo-dbtoets/stub.sql).
\set ON_ERROR_STOP on
insert into auth.users(id, email) values
 ('00000000-0000-0000-0000-0000000000a1','tester@toets.invalid'), ('00000000-0000-0000-0000-0000000000a2','gestopt@toets.invalid'),
 ('00000000-0000-0000-0000-0000000000a3','vreemd@toets.invalid'), ('00000000-0000-0000-0000-00000000000b','beheer@toets.invalid'),
 ('00000000-0000-0000-0000-00000000000c','marketing@toets.invalid');
insert into public.ws_testers(user_id, naam, actief) values
 ('00000000-0000-0000-0000-0000000000a1','Tester',true), ('00000000-0000-0000-0000-0000000000a2','Gestopt',false);
create function pg_temp.moet(naam text, a text, b text) returns void language plpgsql as $$
begin if a is distinct from b then raise exception 'FOUT %: % in plaats van %', naam, a, b; end if; raise notice 'goed  %', naam; end $$;
create function pg_temp.dicht(naam text, rol text, q text) returns void language plpgsql as $$
begin
  execute format('set local role %I', rol);
  begin execute q; exception when insufficient_privilege then reset role; raise notice 'goed  %', naam; return; end;
  reset role; raise exception 'FOUT %: % mag dit', naam, rol;
end $$;
do $$
declare t uuid := '00000000-0000-0000-0000-0000000000a1'; r text; q text;
begin
  perform pg_temp.moet('tester', ws_afreken_mag(t), 'ok');
  perform pg_temp.moet('gestopte tester', ws_afreken_mag('00000000-0000-0000-0000-0000000000a2'), 'geen');
  perform pg_temp.moet('vreemd account', ws_afreken_mag('00000000-0000-0000-0000-0000000000a3','bestel'), 'geen');
  perform pg_temp.moet('geen account', ws_afreken_mag(null), 'geen');
  perform pg_temp.moet('beheer', ws_afreken_mag('00000000-0000-0000-0000-00000000000b'), 'ok');
  perform pg_temp.moet('marketing', ws_afreken_mag('00000000-0000-0000-0000-00000000000c'), 'geen');
  perform pg_temp.moet('toegang telt niet mee', (select count(*)::text from ws_afreken_teller), '0');
  for i in 1..20 loop r := ws_afreken_mag(t,'bestel'); end loop;
  perform pg_temp.moet('bestelling 20', r, 'ok');
  perform pg_temp.moet('bestelling 21', ws_afreken_mag(t,'bestel'), 'limiet');
  perform pg_temp.moet('start heeft een eigen teller', ws_afreken_mag(t,'start'), 'ok');
  update ws_afreken_teller set venster = venster - interval '25 hours' where soort='bestel';
  perform pg_temp.moet('na een dag weer', ws_afreken_mag(t,'bestel'), 'ok');
  update ws_afreken_teller set aantal = 30 where soort='start';
  perform pg_temp.moet('start 31', ws_afreken_mag(t,'start'), 'limiet');
  begin perform ws_afreken_mag(t,'x'); raise exception 'FOUT soort'; exception when sqlstate '22023' then raise notice 'goed  onbekende soort'; end;
  foreach r in array array['anon','authenticated'] loop
    foreach q in array array['select 1 from public.ws_testers','select 1 from public.ws_afreken_teller',
      'insert into public.ws_testers(user_id,naam) values (''00000000-0000-0000-0000-0000000000a3'',''x'')',
      'update public.ws_testers set actief=true','select public.ws_afreken_mag(''00000000-0000-0000-0000-0000000000a1'')'] loop
      perform pg_temp.dicht(r||': '||left(q,45), r, q);
    end loop;
  end loop;
  set local role service_role;
  perform pg_temp.moet('functie als service-rol', ws_afreken_mag(t), 'ok');
  reset role;
end $$;
\echo ALLE TOETSEN GOED
