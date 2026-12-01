-- Toegangstest voor de rollen in het beheer van whisky-demo.
-- Uitvoeren in Supabase (SQL-editor of MCP execute_sql), als postgres.
--
-- Werkwijze: maakt tijdelijke nep-gebruikers (anon, marketing, beheer, beoordelaar), haalt
-- de lijst objecten uit de live catalogus (alle public.ws%-tabellen en views, de bucket
-- ws-beelden, alle public.ws%-functies) en probeert per rol lezen, invoegen, wijzigen en
-- verwijderen, plus een scenario op de Vindbaarheid-tabellen. Elke poging draait in een eigen
-- subtransactie die altijd wordt teruggedraaid: er blijft niets achter, ook geen nep-gebruikers.
-- Uitkomst per poging: 'ok:<aantal rijen>' of 'err:<sqlstate>:<melding>'.
-- De edge function ws-ls-sync autoriseert alleen via rpc ws_heeft_toegang(); die staat erin.

create or replace function pg_temp.ts_als(r text, uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', case when r = 'anon' then 'anon' else 'authenticated' end, true);
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), true);
  perform set_config('request.jwt.claims',
    case when r = 'anon' then '{"role":"anon"}'
         else json_build_object('sub', uid, 'role', 'authenticated')::text end, true);
end $$;

create or replace function pg_temp.ts_probe(q text, r text, uid uuid) returns text language plpgsql as $$
declare n bigint;
begin
  begin
    perform pg_temp.ts_als(r, uid);
    execute q into n;
    raise exception using errcode = 'P9999', message = coalesce(n::text, 'null');
  exception
    when sqlstate 'P9999' then return 'ok:' || sqlerrm;
    when others then return 'err:' || sqlstate || ':' || left(sqlerrm, 90);
  end;
end $$;

create temp table if not exists ts_uitkomst (soort text, object text, actie text,
  anon text, marketing text, beheer text, beoordelaar text);
truncate ts_uitkomst;

do $$
declare
  u_m uuid := gen_random_uuid(); u_b uuid := gen_random_uuid(); u_o uuid := gen_random_uuid();
  uit jsonb := '[]'; sc jsonb := '[]';
  o record; kol text; q text; a text; i int;
  rollen text[] := array['anon','marketing','beheer','beoordelaar'];
  uids uuid[];
  rij jsonb;
  st text;
begin
  uids := array[null, u_m, u_b, u_o]::uuid[];
  begin
    insert into auth.users(id, email) values
      (u_m, 'ts-m@toegangstest.invalid'), (u_b, 'ts-b@toegangstest.invalid'), (u_o, 'ts-o@toegangstest.invalid');
    insert into public.ws_toegang(user_id, naam, rol) values (u_b, 'test beheer', 'beheer'), (u_o, 'test beoordelaar', 'beoordelaar');
    begin
      insert into public.ws_toegang(user_id, naam, rol) values (u_m, 'test marketing', 'marketing');
    exception when others then
      uit := uit || jsonb_build_object('soort','opzet','object','ws_toegang','actie','rol marketing toekennen','marketing','err:'||sqlstate||':'||left(sqlerrm,90));
    end;

    -- Tabellen en views uit de catalogus, plus de opslagbucket.
    for o in
      select c.relname::text as naam, 'public.' || quote_ident(c.relname) as ref, c.relkind::text as kind
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname like 'ws%' and c.relkind in ('r','v','p','m')
      union all select 'storage.objects (ws-beelden)', 'storage.objects', 'r'
      order by 1
    loop
      select quote_ident(attname) into kol from pg_attribute
       where attrelid = o.ref::regclass and attnum > 0 and not attisdropped
         and attidentity = '' and attgenerated = '' order by attnum limit 1;
      foreach a in array array['lezen','invoegen','wijzigen','verwijderen'] loop
        if o.kind <> 'r' and a <> 'lezen' then continue; end if;
        q := case a
          when 'lezen' then format('select count(*) from %s', o.ref)
          when 'invoegen' then case when o.ref = 'storage.objects'
               then $q$with x as (insert into storage.objects(bucket_id, name) values ('ws-beelden','toegangstest/x.txt') returning 1) select count(*) from x$q$
               else format('with x as (insert into %s default values returning 1) select count(*) from x', o.ref) end
          when 'wijzigen' then format('with x as (update %s set %s = %s returning 1) select count(*) from x', o.ref, kol, kol)
          else format('with x as (delete from %s returning 1) select count(*) from x', o.ref) end;
        if o.ref = 'storage.objects' then
          q := case a
            when 'lezen' then $q$select count(*) from storage.objects where bucket_id = 'ws-beelden'$q$
            when 'invoegen' then $q$with x as (insert into storage.objects(bucket_id, name) values ('ws-beelden','toegangstest/x.txt') returning 1) select count(*) from x$q$
            when 'wijzigen' then $q$with x as (update storage.objects set name = name where bucket_id = 'ws-beelden' returning 1) select count(*) from x$q$
            else $q$with x as (delete from storage.objects where bucket_id = 'ws-beelden' returning 1) select count(*) from x$q$ end;
        end if;
        rij := jsonb_build_object('soort', case o.kind when 'v' then 'view' else 'tabel' end, 'object', o.naam, 'actie', a);
        for i in 1..4 loop
          rij := rij || jsonb_build_object(rollen[i], pg_temp.ts_probe(q, rollen[i], uids[i]));
        end loop;
        uit := uit || rij;
      end loop;
    end loop;

    -- Beleidsregels zelf, voor gevallen waarin een trigger eerder faalt dan RLS (invoegen).
    for o in
      select tablename::text as t, policyname::text as p, cmd::text as c, roles::text as r,
             coalesce(qual,'') as u, coalesce(with_check,'') as w
      from pg_policies where (schemaname = 'public' and tablename like 'ws%')
         or (schemaname = 'storage' and (coalesce(qual,'')||coalesce(with_check,'')) like '%ws-beelden%')
      order by 1, 2
    loop
      uit := uit || jsonb_build_object('soort','beleid','object',o.t||'.'||o.p,'actie',o.c||' '||o.r,
        'marketing', left('using: '||o.u||' | check: '||o.w, 200));
    end loop;

    -- Functies: uitvoerrecht per rol en een aanroep van de functies die ertoe doen.
    for o in
      select p.proname::text as naam, p.oid, p.prosecdef, pg_get_function_identity_arguments(p.oid) as args
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname like 'ws%' order by 1
    loop
      uit := uit || jsonb_build_object('soort','functie','object',o.naam||'('||o.args||')'||case when o.prosecdef then ' [definer]' else '' end,
        'actie','uitvoerrecht',
        'anon', has_function_privilege('anon', o.oid, 'execute')::text,
        'marketing', has_function_privilege('authenticated', o.oid, 'execute')::text,
        'beheer', has_function_privilege('authenticated', o.oid, 'execute')::text,
        'beoordelaar', has_function_privilege('authenticated', o.oid, 'execute')::text);
    end loop;
    foreach q in array array[
      'select (public.ws_heeft_toegang())::int',
      'select (public.ws_heeft_rol(array[''beheer'',''beoordelaar'',''marketing'']))::int',
      'select count(*) from public.ws_feed()',
      'select coalesce((public.ws_ls_dashboard()->''d30''->>''omzet'')::numeric, 0)::bigint',
      'select coalesce((public.ws_ls_dashboard()->>''orders_totaal'')::bigint, 0)',
      'select count(*) from public.ws_toegang',
      'with x as (update public.ws_toegang set rol = ''beheer'' where user_id = auth.uid() returning 1) select count(*) from x'
    ] loop
      rij := jsonb_build_object('soort','aanroep','object',q,'actie','uitkomst');
      for i in 1..4 loop rij := rij || jsonb_build_object(rollen[i], pg_temp.ts_probe(q, rollen[i], uids[i])); end loop;
      uit := uit || rij;
    end loop;

    -- Scenario Vindbaarheid: wie mag wat goedkeuren of actief zetten.
    -- Eerst terug naar postgres: de hulpfunctie in pg_temp is alleen voor die rol bruikbaar.
    begin
      perform set_config('role', 'postgres', true); perform pg_temp.ts_als('marketing', u_m);
      insert into public.ws_seo(sleutel, soort, titel, status) values ('pagina:toegangstest','pagina','T1','akkoord') returning status into st;
      sc := sc || jsonb_build_object('stap','marketing voegt SEO-tekst toe met status akkoord','verwacht','concept','kreeg',st);
      begin perform set_config('role', 'postgres', true); perform pg_temp.ts_als('marketing', u_m);
        update public.ws_seo set status = 'akkoord' where sleutel = 'pagina:toegangstest';
        sc := sc || jsonb_build_object('stap','marketing zet status op akkoord','verwacht','fout','kreeg','gelukt');
      exception when others then sc := sc || jsonb_build_object('stap','marketing zet status op akkoord','verwacht','fout','kreeg','fout: '||left(sqlerrm,60)); end;
      begin perform set_config('role', 'postgres', true); perform pg_temp.ts_als('beoordelaar', u_o);
        update public.ws_seo set status = 'akkoord' where sleutel = 'pagina:toegangstest' returning status into st;
        sc := sc || jsonb_build_object('stap','beoordelaar keurt goed','verwacht','akkoord','kreeg',coalesce(st,'geen rij'));
      exception when others then sc := sc || jsonb_build_object('stap','beoordelaar keurt goed','verwacht','akkoord','kreeg','fout: '||left(sqlerrm,60)); end;
      begin perform set_config('role', 'postgres', true); perform pg_temp.ts_als('marketing', u_m);
        update public.ws_seo set titel = 'T2' where sleutel = 'pagina:toegangstest' returning status into st;
        sc := sc || jsonb_build_object('stap','marketing wijzigt goedgekeurde tekst','verwacht','concept','kreeg',coalesce(st,'geen rij'));
      exception when others then sc := sc || jsonb_build_object('stap','marketing wijzigt goedgekeurde tekst','verwacht','concept','kreeg','fout: '||left(sqlerrm,60)); end;
      foreach q in array array['https://elders.example/x','//elders.example/x','/ok/pad'] loop
        begin perform set_config('role', 'postgres', true); perform pg_temp.ts_als('marketing', u_m);
          insert into public.ws_redirects(oud_pad, nieuw_pad, status) values ('/toegangstest/'||md5(q), q, 'akkoord') returning status into st;
          sc := sc || jsonb_build_object('stap','marketing verwijzing naar '||q,'verwacht',case when q like '/ok%' then 'concept' else 'fout' end,'kreeg',st);
        exception when others then sc := sc || jsonb_build_object('stap','marketing verwijzing naar '||q,'verwacht',case when q like '/ok%' then 'concept' else 'fout' end,'kreeg','fout: '||left(sqlerrm,60)); end;
      end loop;
      foreach q in array array['geen-gtm','GTM-ABC1234'] loop
        begin perform set_config('role', 'postgres', true); perform pg_temp.ts_als('marketing', u_m);
          update public.ws_instellingen set voorstel = q where sleutel = 'gtm_id' returning voorstel into st;
          sc := sc || jsonb_build_object('stap','marketing GTM-voorstel '||q,'verwacht',case when q like 'GTM-%' then q else 'fout' end,'kreeg',coalesce(st,'geen rij'));
        exception when others then sc := sc || jsonb_build_object('stap','marketing GTM-voorstel '||q,'verwacht',case when q like 'GTM-%' then q else 'fout' end,'kreeg','fout: '||left(sqlerrm,60)); end;
      end loop;
      foreach a in array array['marketing','beoordelaar','beheer'] loop
        begin perform set_config('role', 'postgres', true); perform pg_temp.ts_als(a, case a when 'marketing' then u_m when 'beheer' then u_b else u_o end);
          update public.ws_instellingen set actief = 'GTM-ABC1234' where sleutel = 'gtm_id' returning actief into st;
          sc := sc || jsonb_build_object('stap',a||' zet GTM actief','verwacht',case when a='beheer' then 'GTM-ABC1234' else 'fout of geen rij' end,'kreeg',coalesce(st,'geen rij'));
        exception when others then sc := sc || jsonb_build_object('stap',a||' zet GTM actief','verwacht',case when a='beheer' then 'GTM-ABC1234' else 'fout of geen rij' end,'kreeg','fout: '||left(sqlerrm,60)); end;
      end loop;
      begin perform set_config('role', 'postgres', true); perform pg_temp.ts_als('marketing', u_m);
        with x as (delete from public.ws_seo where sleutel = 'pagina:toegangstest' returning 1) select count(*)::text into st from x;
        sc := sc || jsonb_build_object('stap','marketing verwijdert SEO-tekst','verwacht','0','kreeg',st);
      exception when others then sc := sc || jsonb_build_object('stap','marketing verwijdert SEO-tekst','verwacht','0','kreeg','fout: '||left(sqlerrm,60)); end;
      begin perform set_config('role', 'postgres', true); perform pg_temp.ts_als('marketing', u_m);
        select count(*)::text into st from public.ws_vindbaarheid_log where sleutel = 'pagina:toegangstest';
        sc := sc || jsonb_build_object('stap','marketing ziet logboek van de test','verwacht','>0','kreeg',st);
      exception when others then sc := sc || jsonb_build_object('stap','marketing ziet logboek van de test','verwacht','>0','kreeg','fout: '||left(sqlerrm,60)); end;
      perform set_config('role', 'postgres', true);
    exception when others then
      perform set_config('role', 'postgres', true);
      sc := sc || jsonb_build_object('stap','scenario','verwacht','loopt','kreeg','fout: '||sqlstate||' '||left(sqlerrm,90));
    end;
    for rij in select * from jsonb_array_elements(sc) loop
      uit := uit || jsonb_build_object('soort','scenario','object',rij->>'stap','actie','verwacht '||(rij->>'verwacht'),'marketing',rij->>'kreeg');
    end loop;

    raise exception using errcode = 'P9998', message = 'terugdraaien';
  exception when sqlstate 'P9998' then null;
  end;
  insert into ts_uitkomst select * from jsonb_to_recordset(uit)
    as x(soort text, object text, actie text, anon text, marketing text, beheer text, beoordelaar text);
end $$;

select soort, object, actie, anon, marketing, beheer, beoordelaar from ts_uitkomst order by soort, object, actie;
