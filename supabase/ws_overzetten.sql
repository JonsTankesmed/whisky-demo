-- Whiskysite: gegevens eenmalig overzetten van TankeSmed-Web (fbtsezpjutzhvjodexpa) naar Jacks project.
-- Draaien in de SQL-editor van JACKS project, NA ws_inrichting.sql.
-- John vult zelf het databasewachtwoord van TankeSmed-Web in op de plek van WACHTWOORD.
-- Het wachtwoord wordt nergens opgeslagen, maar de SQL-editor bewaart de tekst als snippet:
-- verwijder die snippet direct na afloop (of zet het wachtwoord van TankeSmed-Web daarna opnieuw).
-- De SQL-editor draait het hele script als één transactie: mislukt er iets, dan blijft Jacks project leeg.

set statement_timeout = 0;

create extension if not exists dblink with schema extensions;
select extensions.dblink_connect('bron',
  'host=aws-0-eu-west-1.pooler.supabase.com port=5432 dbname=postgres sslmode=require '
  || 'user=postgres.fbtsezpjutzhvjodexpa password=WACHTWOORD');

-- 1. De twee accounts (Jack en John) met dezelfde ID's, zonder wachtwoord.
--    Ze zetten zelf een wachtwoord via "wachtwoord vergeten" in het beheer.
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at,
                        raw_app_meta_data, raw_user_meta_data, encrypted_password,
                        confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', b.id, 'authenticated', 'authenticated', b.email,
       coalesce(b.email_confirmed_at, now()), b.created_at, now(),
       '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, '', '', '', '', ''
from extensions.dblink('bron',
  'select u.id, u.email, u.email_confirmed_at, u.created_at from auth.users u
   join public.ws_toegang t on t.user_id = u.id')
  as b(id uuid, email text, email_confirmed_at timestamptz, created_at timestamptz);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now()
from auth.users u where not exists (select 1 from auth.identities i where i.user_id = u.id);

-- 2. Triggers uit tijdens het kopiëren (anders overschrijven ze 'door' en 'op' en vullen ze de logs dubbel).
do $$ declare t text; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'ws\_%' loop
    execute format('alter table public.%I disable trigger user', t);
  end loop;
end $$;

delete from public.ws_instellingen;   -- vaste rijen uit de inrichting; komen hieronder uit de bron

-- 3. Alle tabellen, in volgorde van afhankelijkheid. Generiek via JSON, dus kolomvolgorde maakt niet uit.
do $$
declare
  t text;
  volgorde text[] := array[
    'ws_toegang','ws_antwoorden','ws_antwoord_log','ws_verwerkt','ws_beelden',
    'ws_stappen','ws_stappen_log','ws_acties','ws_actie_producten','ws_actie_log',
    'ws_ls_merken','ws_ls_producten','ws_ls_varianten','ws_ls_prijshistorie','ws_ls_orders',
    'ws_ls_categorieen','ws_ls_categorie_producten','ws_ls_kortingen','ws_ls_sync_log',
    'ws_seo','ws_redirects','ws_instellingen','ws_vindbaarheid_log'];
begin
  foreach t in array volgorde loop
    execute format(
      'insert into public.%1$I overriding system value
         select (json_populate_record(null::public.%1$I, b.j::json)).*
         from extensions.dblink(%2$L, %3$L) as b(j text)',
      t, 'bron', format('select row_to_json(x)::text from public.%I x', t));
  end loop;
end $$;

-- 4. Teller van de identity-kolommen bijzetten.
do $$ declare c text; m bigint; begin
  foreach c in array array['ws_antwoord_log','ws_stappen_log','ws_actie_log','ws_ls_sync_log','ws_redirects','ws_vindbaarheid_log'] loop
    execute format('select max(id) from public.%I', c) into m;
    perform setval(pg_get_serial_sequence('public.' || c, 'id'), greatest(coalesce(m, 0), 1), m is not null);
  end loop;
end $$;

-- 5. Triggers weer aan.
do $$ declare t text; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'ws\_%' loop
    execute format('alter table public.%I enable trigger user', t);
  end loop;
end $$;

-- 6. Controle: aantallen bron tegen doel. Elke regel moet 'gelijk' tonen.
create temp table ws_telling(tabel text, bron bigint, doel bigint);
do $$ declare t text; nb bigint; nd bigint; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'ws\_%' order by 1 loop
    select x.n into nb from extensions.dblink('bron', format('select count(*) from public.%I', t)) as x(n bigint);
    execute format('select count(*) from public.%I', t) into nd;
    insert into ws_telling values (t, nb, nd);
  end loop;
end $$;

select extensions.dblink_disconnect('bron');

select tabel, bron, doel, case when bron = doel then 'gelijk' else 'VERSCHIL' end as uitkomst
from ws_telling order by (bron = doel), tabel;
