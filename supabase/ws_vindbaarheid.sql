-- Whiskysite: rol 'marketing' en de groep Vindbaarheid in het beheer.
-- Uitvoeren in Supabase (SQL-editor of migratie). Idempotent: opnieuw draaien kan.
--
-- 1. Rolmodel als toestemmingslijst. ws_heeft_toegang() geldt alleen nog voor
--    'beheer' en 'beoordelaar'. Daarmee sluiten alle bestaande policies, de opslag
--    (ws-beelden) en de edge function ws-ls-sync de rol 'marketing' vanzelf buiten.
-- 2. Nieuwe tabellen ws_seo, ws_redirects, ws_instellingen en ws_vindbaarheid_log.
--    Marketing mag lezen en concepten schrijven; alleen beheer/beoordelaar keurt goed
--    of zet iets actief (afgedwongen met een trigger, RLS kent geen kolomrechten).
-- 3. ws_feed(): conceptfeed voor Merchant Center. Geen voorraadaantallen, geen inkoop,
--    geen orders; beschikbaarheid alleen als ja/nee.
-- Rollen toekennen gebeurt met de hand door John, na akkoord van Jack:
--   insert into public.ws_toegang(user_id,naam,rol) values ('<uuid>','Dennis (2ndchapter)','marketing');

-- ---------- 1. Rolmodel ----------
update public.ws_toegang set rol = lower(trim(rol)) where rol is distinct from lower(trim(rol));
alter table public.ws_toegang alter column rol set not null;
-- Bestaande CHECK op rol (alleen beoordelaar/beheer, naam onbekend) vervangen door de nieuwe lijst.
do $$ declare c record; begin
  for c in select conname from pg_constraint
           where conrelid = 'public.ws_toegang'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%rol%' loop
    execute format('alter table public.ws_toegang drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.ws_toegang add constraint ws_toegang_rol_geldig
  check (rol in ('beheer','beoordelaar','marketing'));

create or replace function public.ws_heeft_toegang()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ws_toegang t
                 where t.user_id = auth.uid() and t.rol in ('beheer','beoordelaar'))
$$;
revoke execute on function public.ws_heeft_toegang() from public, anon;
grant execute on function public.ws_heeft_toegang() to authenticated;

-- Invoker is genoeg: iedereen mag zijn eigen rij in ws_toegang lezen (policy ws_toegang_eigen).
create or replace function public.ws_heeft_rol(rollen text[])
returns boolean language sql stable security invoker set search_path = public as $$
  select exists (select 1 from public.ws_toegang t
                 where t.user_id = auth.uid() and t.rol = any(rollen))
$$;
revoke execute on function public.ws_heeft_rol(text[]) from public, anon;
grant execute on function public.ws_heeft_rol(text[]) to authenticated;

-- Eigen rol, voor de triggers hieronder (niet aanroepbaar van buitenaf).
create or replace function public.ws_mijn_rol()
returns text language sql stable security definer set search_path = public as $$
  select t.rol from public.ws_toegang t where t.user_id = auth.uid()
$$;
revoke execute on function public.ws_mijn_rol() from public, anon, authenticated;

-- ---------- 2. Tabellen ----------
create table if not exists public.ws_seo (
  sleutel text primary key check (sleutel ~ '^[a-z]+:[A-Za-z0-9._/-]{1,160}$'),
  soort text not null check (soort in ('pagina','product','gids','distilleerderij','overig')),
  titel text check (char_length(titel) <= 120),
  omschrijving text check (char_length(omschrijving) <= 320),
  status text not null default 'concept' check (status in ('concept','akkoord','afgewezen')),
  opmerking text check (char_length(opmerking) <= 1000),
  voorgesteld_door uuid default auth.uid(),
  voorgesteld_op timestamptz not null default now(),
  beoordeeld_door uuid,
  beoordeeld_op timestamptz
);

create table if not exists public.ws_redirects (
  id bigint generated always as identity primary key,
  -- Alleen eigen, relatieve paden: begint met één '/', geen '//', geen schema of host.
  -- Postgres staat in een regex maximaal {0,255} toe; de lengte staat daarom apart.
  oud_pad text not null unique constraint ws_redirects_oud_pad_geldig
    check (oud_pad ~ '^/(?!/)[^\s\\:]*$' and char_length(oud_pad) <= 300),
  nieuw_pad text not null constraint ws_redirects_nieuw_pad_geldig
    check (nieuw_pad ~ '^/(?!/)[^\s\\:]*$' and char_length(nieuw_pad) <= 300),
  status text not null default 'concept' check (status in ('concept','akkoord','afgewezen')),
  opmerking text check (char_length(opmerking) <= 1000),
  door uuid default auth.uid(),
  op timestamptz not null default now(),
  beoordeeld_door uuid,
  beoordeeld_op timestamptz,
  check (oud_pad <> nieuw_pad)
);

create table if not exists public.ws_instellingen (
  sleutel text primary key check (sleutel in ('gtm_id','utm_standaard')),
  voorstel text check (char_length(voorstel) <= 500),
  actief text check (char_length(actief) <= 500),
  voorgesteld_door uuid,
  voorgesteld_op timestamptz,
  actief_gezet_door uuid,
  actief_gezet_op timestamptz,
  check (sleutel <> 'gtm_id' or voorstel is null or voorstel ~ '^GTM-[A-Z0-9]{4,10}$'),
  check (sleutel <> 'gtm_id' or actief is null or actief ~ '^GTM-[A-Z0-9]{4,10}$')
);
insert into public.ws_instellingen(sleutel) values ('gtm_id'),('utm_standaard') on conflict do nothing;

create table if not exists public.ws_vindbaarheid_log (
  id bigint generated always as identity primary key,
  tabel text not null,
  sleutel text not null,
  actie text not null,
  oud jsonb,
  nieuw jsonb,
  door uuid default auth.uid(),
  door_naam text,
  op timestamptz not null default now()
);

-- ---------- Triggers: wie mag wat ----------
-- Marketing maakt concepten. Alleen beheer/beoordelaar wijzigt status of 'actief'.
-- Past marketing de inhoud van een goedgekeurde regel aan, dan wordt het weer een concept.
create or replace function public.ws_vb_bewaak()
returns trigger language plpgsql security definer set search_path = public as $$
declare r text := public.ws_mijn_rol();
        keurt boolean := r in ('beheer','beoordelaar');
begin
  -- De automaat (supabase/ws_seo_auto.sql) zet deze vlag binnen zijn eigen functies en regelt
  -- daar zelf wie wat mag. Van buitenaf is de vlag niet te zetten.
  if tg_table_name = 'ws_seo' and coalesce(current_setting('ws.seo_auto', true), '') <> '' then return new; end if;
  if r is null then raise exception 'geen toegang'; end if;
  if tg_table_name in ('ws_seo','ws_redirects') then
    if tg_op = 'INSERT' then
      if not keurt then new.status := 'concept'; new.beoordeeld_door := null; new.beoordeeld_op := null; end if;
      if tg_table_name = 'ws_seo' then new.voorgesteld_door := auth.uid(); new.voorgesteld_op := now();
      else new.door := auth.uid(); new.op := now(); end if;
    else
      if new.status is distinct from old.status
         or new.beoordeeld_door is distinct from old.beoordeeld_door
         or new.beoordeeld_op is distinct from old.beoordeeld_op then
        if not keurt then raise exception 'alleen beheer kan goedkeuren of afwijzen'; end if;
        new.beoordeeld_door := auth.uid(); new.beoordeeld_op := now();
      end if;
      if tg_table_name = 'ws_seo' then
        if (new.titel, new.omschrijving, new.soort) is distinct from (old.titel, old.omschrijving, old.soort) then
          new.voorgesteld_door := auth.uid(); new.voorgesteld_op := now();
          if not keurt then new.status := 'concept'; new.beoordeeld_door := null; new.beoordeeld_op := null; end if;
        else
          new.voorgesteld_door := old.voorgesteld_door; new.voorgesteld_op := old.voorgesteld_op;
        end if;
        if new.sleutel <> old.sleutel then raise exception 'sleutel kan niet wijzigen'; end if;
      else
        if (new.oud_pad, new.nieuw_pad) is distinct from (old.oud_pad, old.nieuw_pad) then
          new.door := auth.uid(); new.op := now();
          if not keurt then new.status := 'concept'; new.beoordeeld_door := null; new.beoordeeld_op := null; end if;
        else
          new.door := old.door; new.op := old.op;
        end if;
      end if;
    end if;
  elsif tg_table_name = 'ws_instellingen' then
    if tg_op = 'INSERT' then raise exception 'instellingen liggen vast'; end if;
    if new.sleutel <> old.sleutel then raise exception 'sleutel kan niet wijzigen'; end if;
    if new.actief is distinct from old.actief
       or new.actief_gezet_door is distinct from old.actief_gezet_door
       or new.actief_gezet_op is distinct from old.actief_gezet_op then
      if r <> 'beheer' then raise exception 'alleen beheer kan een instelling actief zetten'; end if;
      new.actief_gezet_door := auth.uid(); new.actief_gezet_op := now();
    end if;
    if new.voorstel is distinct from old.voorstel then
      new.voorgesteld_door := auth.uid(); new.voorgesteld_op := now();
    else
      new.voorgesteld_door := old.voorgesteld_door; new.voorgesteld_op := old.voorgesteld_op;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.ws_vb_bewaak() from public, anon, authenticated;

create or replace function public.ws_vb_log()
returns trigger language plpgsql security definer set search_path = public as $$
declare k text;
begin
  -- Via to_jsonb, omdat de tabellen verschillende sleutelkolommen hebben (sleutel / id).
  k := coalesce(to_jsonb(new)->>'sleutel', to_jsonb(new)->>'id',
                to_jsonb(old)->>'sleutel', to_jsonb(old)->>'id');
  insert into public.ws_vindbaarheid_log(tabel, sleutel, actie, oud, nieuw, door, door_naam)
  values (tg_table_name, k, lower(tg_op),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end,
          auth.uid(), (select t.naam from public.ws_toegang t where t.user_id = auth.uid()));
  return null;
end $$;
revoke execute on function public.ws_vb_log() from public, anon, authenticated;

drop trigger if exists ws_seo_bewaak on public.ws_seo;
create trigger ws_seo_bewaak before insert or update on public.ws_seo for each row execute function public.ws_vb_bewaak();
drop trigger if exists ws_redirects_bewaak on public.ws_redirects;
create trigger ws_redirects_bewaak before insert or update on public.ws_redirects for each row execute function public.ws_vb_bewaak();
drop trigger if exists ws_instellingen_bewaak on public.ws_instellingen;
create trigger ws_instellingen_bewaak before insert or update on public.ws_instellingen for each row execute function public.ws_vb_bewaak();
drop trigger if exists ws_seo_log on public.ws_seo;
create trigger ws_seo_log after insert or update or delete on public.ws_seo for each row execute function public.ws_vb_log();
drop trigger if exists ws_redirects_log on public.ws_redirects;
create trigger ws_redirects_log after insert or update or delete on public.ws_redirects for each row execute function public.ws_vb_log();
drop trigger if exists ws_instellingen_log on public.ws_instellingen;
create trigger ws_instellingen_log after update on public.ws_instellingen for each row execute function public.ws_vb_log();

-- ---------- RLS ----------
alter table public.ws_seo enable row level security;
alter table public.ws_redirects enable row level security;
alter table public.ws_instellingen enable row level security;
alter table public.ws_vindbaarheid_log enable row level security;

revoke all on public.ws_seo, public.ws_redirects, public.ws_instellingen, public.ws_vindbaarheid_log from anon, public;
revoke all on public.ws_seo, public.ws_redirects, public.ws_instellingen, public.ws_vindbaarheid_log from authenticated;
grant select, insert, update, delete on public.ws_seo, public.ws_redirects to authenticated;
grant select, update on public.ws_instellingen to authenticated;
grant select on public.ws_vindbaarheid_log to authenticated;

drop policy if exists ws_seo_lezen on public.ws_seo;
drop policy if exists ws_seo_invoegen on public.ws_seo;
drop policy if exists ws_seo_wijzigen on public.ws_seo;
drop policy if exists ws_seo_verwijderen on public.ws_seo;
create policy ws_seo_lezen on public.ws_seo for select to authenticated
  using (public.ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_seo_invoegen on public.ws_seo for insert to authenticated
  with check (public.ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_seo_wijzigen on public.ws_seo for update to authenticated
  using (public.ws_heeft_rol(array['beheer','beoordelaar','marketing']))
  with check (public.ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_seo_verwijderen on public.ws_seo for delete to authenticated
  using (public.ws_heeft_rol(array['beheer','beoordelaar']));

drop policy if exists ws_redirects_lezen on public.ws_redirects;
drop policy if exists ws_redirects_invoegen on public.ws_redirects;
drop policy if exists ws_redirects_wijzigen on public.ws_redirects;
drop policy if exists ws_redirects_verwijderen on public.ws_redirects;
create policy ws_redirects_lezen on public.ws_redirects for select to authenticated
  using (public.ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_redirects_invoegen on public.ws_redirects for insert to authenticated
  with check (public.ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_redirects_wijzigen on public.ws_redirects for update to authenticated
  using (public.ws_heeft_rol(array['beheer','beoordelaar','marketing']))
  with check (public.ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_redirects_verwijderen on public.ws_redirects for delete to authenticated
  using (public.ws_heeft_rol(array['beheer','beoordelaar']));

drop policy if exists ws_instellingen_lezen on public.ws_instellingen;
drop policy if exists ws_instellingen_wijzigen on public.ws_instellingen;
create policy ws_instellingen_lezen on public.ws_instellingen for select to authenticated
  using (public.ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_instellingen_wijzigen on public.ws_instellingen for update to authenticated
  using (public.ws_heeft_rol(array['beheer','marketing']))
  with check (public.ws_heeft_rol(array['beheer','marketing']));

drop policy if exists ws_vindbaarheid_log_lezen on public.ws_vindbaarheid_log;
create policy ws_vindbaarheid_log_lezen on public.ws_vindbaarheid_log for select to authenticated
  using (public.ws_heeft_rol(array['beheer','beoordelaar','marketing']));

-- ---------- 3. Conceptfeed ----------
-- Eén regel per variant van een zichtbaar product. Prijs is de publieke verkoopprijs.
-- GTIN/EAN staat niet in de sync-tabellen en ontbreekt dus (zie de beheergroep).
create or replace function public.ws_feed()
returns table (id text, item_group_id text, titel text, url text, afbeelding text,
               merk text, prijs numeric, beschikbaar boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.ws_heeft_rol(array['beheer','beoordelaar','marketing']) then
    raise exception 'geen toegang' using errcode = '42501';
  end if;
  return query
    select v.ls_id::text, p.ls_id::text,
           case when v.titel is null or v.titel = '' or lower(v.titel) = 'default' then p.titel
                else p.titel || ' – ' || v.titel end,
           p.url, p.afbeelding_url, p.merk, v.prijs_incl,
           not (coalesce(v.voorraad_bijgehouden,false) and coalesce(v.voorraad,0) <= 0)
    from public.ws_ls_varianten v
    join public.ws_ls_producten p on p.ls_id = v.product_ls_id
    where p.zichtbaar and v.prijs_incl is not null
    order by p.ls_id, v.ls_id;
end $$;
revoke execute on function public.ws_feed() from public, anon;
grant execute on function public.ws_feed() to authenticated;

-- Controle na uitvoeren:
--   select rol, count(*) from public.ws_toegang group by rol;   -- alleen beheer/beoordelaar
--   select proname, proacl from pg_proc where proname in ('ws_heeft_toegang','ws_heeft_rol','ws_feed','ws_mijn_rol');
