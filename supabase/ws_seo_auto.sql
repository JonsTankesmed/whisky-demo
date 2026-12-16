-- Whiskysite: automatisch geschreven SEO-titel en meta-omschrijving per nieuwe fles.
-- Uitvoeren in Supabase NA ws_vindbaarheid.sql (die bevat de regel in ws_vb_bewaak die de
-- automaat doorlaat). Idempotent: opnieuw draaien kan.
--
-- Wat dit regelt:
-- 1. ws_seo krijgt herkomst (mens / automatisch), een vlag 'opnieuw' en de gebruikte feiten (bron).
--    Een tekst die een mens maakt of aanpast is vanaf dat moment van de mens: de automaat
--    overschrijft hem nooit meer.
-- 2. Eigen status 'akkoord_profiel': goedgekeurd samen met het smaakprofiel. Die status kan
--    alleen de database zelf zetten, op het moment dat Jack het profiel van die fles goedkeurt.
--    Hij geldt nooit als akkoord per regel voor Lightspeed.
-- 3. ws_seo_auto_zet(): de enige weg waarlangs de schrijver (edge function ws-seo-schrijf) een
--    tekst bewaart. Alleen voor flessen van na de peildatum; alleen als er nog geen tekst is of
--    als een onaangeraakte automatische tekst opnieuw moet.
-- 4. ws_seo_auto_intrekken(): noodknop voor beheer.
-- 5. ws_seo_tekst(): geeft bezoekers de goedgekeurde titel en omschrijving van één fles.
-- Geen handelscijfers. Er wordt niets in Lightspeed gewijzigd. De tabel ws_seo zelf is alleen
-- leesbaar voor ingelogde beheerders en het marketingbureau.

-- ---------- 1. Kolommen en status ----------
alter table public.ws_seo add column if not exists herkomst text not null default 'mens';
alter table public.ws_seo add column if not exists opnieuw boolean not null default false;
alter table public.ws_seo add column if not exists bron jsonb;

do $$ declare c record; begin
  for c in select conname from pg_constraint
           where conrelid = 'public.ws_seo'::regclass and contype = 'c'
             and (pg_get_constraintdef(oid) ilike '%status%' or pg_get_constraintdef(oid) ilike '%herkomst%') loop
    execute format('alter table public.ws_seo drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.ws_seo add constraint ws_seo_status_geldig
  check (status in ('concept','akkoord','afgewezen','akkoord_profiel'));
alter table public.ws_seo add constraint ws_seo_herkomst_geldig
  check (herkomst in ('mens','automatisch'));
create index if not exists ws_seo_automatisch on public.ws_seo (status) where herkomst = 'automatisch';

-- Peildatum: alleen flessen die vanaf deze dag in de winkel zijn aangemaakt.
create or replace function public.ws_seo_peildatum()
returns date language sql immutable as $$ select date '2026-12-06' $$;
revoke execute on function public.ws_seo_peildatum() from public, anon;
grant execute on function public.ws_seo_peildatum() to authenticated, service_role;

-- ---------- 2. Bewaking van herkomst en status ----------
-- Draait vóór ws_seo_bewaak (triggers lopen op alfabet). De vlag ws.seo_auto wordt alleen
-- gezet binnen de functies hieronder; van buitenaf is hij niet te zetten.
create or replace function public.ws_seo_auto_bewaak()
returns trigger language plpgsql security definer set search_path = public as $$
declare keurt boolean;
begin
  if coalesce(current_setting('ws.seo_auto', true), '') <> '' then return new; end if;
  if tg_op = 'INSERT' then
    if new.status = 'akkoord_profiel' then raise exception 'deze status zet alleen het akkoord op het smaakprofiel'; end if;
    new.herkomst := 'mens'; new.opnieuw := false; new.bron := null;
    return new;
  end if;
  if new.status = 'akkoord_profiel' and old.status is distinct from 'akkoord_profiel' then
    raise exception 'deze status zet alleen het akkoord op het smaakprofiel';
  end if;
  new.herkomst := old.herkomst; new.opnieuw := old.opnieuw; new.bron := old.bron;
  if (new.titel, new.omschrijving) is distinct from (old.titel, old.omschrijving) then
    -- Een mens heeft de tekst aangeraakt: vanaf nu is hij van de mens.
    new.herkomst := 'mens'; new.opnieuw := false;
    keurt := public.ws_mijn_rol() in ('beheer','beoordelaar');
    if old.status = 'akkoord_profiel' and new.status = 'akkoord_profiel' and keurt then
      new.status := 'akkoord';   -- eigen tekst van de beoordelaar: zijn gewone akkoord
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.ws_seo_auto_bewaak() from public, anon, authenticated;
drop trigger if exists ws_seo_auto_bewaak on public.ws_seo;
create trigger ws_seo_auto_bewaak before insert or update on public.ws_seo
  for each row execute function public.ws_seo_auto_bewaak();

-- ---------- 3. De schrijver bewaart ----------
-- Alleen aanroepbaar met de servicesleutel (de edge function). 'door' is de beheerder of
-- beoordelaar die de run startte (sinds 14-12: het schrijven start vanzelf in het beheer, ook bij Jack). Geeft de sleutels terug die echt zijn bewaard.
create or replace function public.ws_seo_auto_zet(rijen jsonb, door uuid)
returns setof text language plpgsql security definer set search_path = public as $$
begin
  if jsonb_typeof(rijen) is distinct from 'array' or jsonb_array_length(rijen) > 20 then
    raise exception 'ongeldige invoer' using errcode = '22023';
  end if;
  if not exists (select 1 from public.ws_toegang t where t.user_id = door and t.rol in ('beheer','beoordelaar')) then
    raise exception 'geen toegang' using errcode = '42501';
  end if;
  perform set_config('ws.seo_auto', 'schrijf', true);
  return query
    insert into public.ws_seo as s (sleutel, soort, titel, omschrijving, status, herkomst, opnieuw, bron,
                                    voorgesteld_door, voorgesteld_op, beoordeeld_door, beoordeeld_op)
    select r.sleutel, 'product', r.titel, r.omschrijving, 'concept', 'automatisch', false, r.bron,
           door, now(), null, null
    from jsonb_to_recordset(rijen) as r(sleutel text, titel text, omschrijving text, bron jsonb)
    join public.ws_ls_producten p on r.sleutel = 'product:' || p.ls_id::text
    where r.sleutel ~ '^product:[0-9]{1,12}$'
      and p.ls_aangemaakt::date >= public.ws_seo_peildatum()
    on conflict (sleutel) do update
      set titel = excluded.titel, omschrijving = excluded.omschrijving, bron = excluded.bron,
          opnieuw = false, voorgesteld_door = excluded.voorgesteld_door, voorgesteld_op = now()
      where s.herkomst = 'automatisch' and s.opnieuw and s.status = 'concept'
    returning s.sleutel;
  perform set_config('ws.seo_auto', '', true);
end $$;
revoke execute on function public.ws_seo_auto_zet(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.ws_seo_auto_zet(jsonb, uuid) to service_role;

-- ---------- 4. Akkoord samen met het smaakprofiel ----------
-- Het besluit over een fles is een rij in ws_antwoorden (vraag_id 'product:<nummer>', lijst
-- 'beoordelen'). Sinds 14-12 is dat één object per fles: w = {oms, a, was, prof, seo}, waarin elk
-- blok zijn eigen veld heeft. De tekst voor Google wordt alleen goedgekeurd met een expliciet
-- akkoord daarop: w.seo = 'ja' ("Alles klopt" of de knop bij de tekst), of het oude w = 'ja'.
-- Een besluit over alleen de omschrijving ("Niet plaatsen", eigen tekst) keurt de tekst dus niet.
-- Stelt Jack de assen bij, dan klopt de tekst mogelijk niet meer: die gaat terug naar concept
-- en wordt opnieuw geschreven. Een tekst die opnieuw moet, wordt nooit goedgekeurd.
-- Een groepsbesluit keurt geen tekst goed (niet stuk voor stuk gezien).
create or replace function public.ws_seo_bij_profiel()
returns trigger language plpgsql security definer set search_path = public as $$
declare nieuw_a jsonb; oud_a jsonb; gewijzigd boolean; keurt boolean;
begin
  if new.lijst is distinct from 'beoordelen' or new.vraag_id !~ '^product:[0-9]{1,12}$' then return null; end if;
  if coalesce(public.ws_mijn_rol(), '') not in ('beheer','beoordelaar') then return null; end if;
  if tg_op = 'UPDATE' and (new.oordeel, new.waarde) is not distinct from (old.oordeel, old.waarde) then return null; end if;
  if coalesce(new.waarde->>'groep', 'false') = 'true' then return null; end if;

  if jsonb_typeof(new.waarde->'w') = 'object' then
    nieuw_a := new.waarde->'w'->'a';
    oud_a := new.waarde->'w'->'was';
  end if;
  if tg_op = 'UPDATE' and jsonb_typeof(old.waarde->'w') = 'object'
     and jsonb_typeof(old.waarde->'w'->'a') = 'array' then
    oud_a := old.waarde->'w'->'a';
  end if;
  gewijzigd := jsonb_typeof(nieuw_a) = 'array' and nieuw_a is distinct from oud_a;
  keurt := new.waarde->'w' = '"ja"'::jsonb
        or (jsonb_typeof(new.waarde->'w') = 'object' and new.waarde->'w'->>'seo' = 'ja');

  perform set_config('ws.seo_auto', 'profiel', true);
  if gewijzigd then
    update public.ws_seo set opnieuw = true, status = 'concept', beoordeeld_door = null, beoordeeld_op = null
     where sleutel = new.vraag_id and herkomst = 'automatisch' and status in ('concept','akkoord_profiel');
  elsif keurt then
    update public.ws_seo set status = 'akkoord_profiel', beoordeeld_door = auth.uid(), beoordeeld_op = now()
     where sleutel = new.vraag_id and herkomst = 'automatisch' and status = 'concept' and not opnieuw;
  else
    -- Geen (of ingetrokken) akkoord op de tekst: de tekst is niet meer goedgekeurd.
    update public.ws_seo set status = 'concept', beoordeeld_door = null, beoordeeld_op = null
     where sleutel = new.vraag_id and herkomst = 'automatisch' and status = 'akkoord_profiel';
  end if;
  perform set_config('ws.seo_auto', '', true);
  return null;
end $$;
revoke execute on function public.ws_seo_bij_profiel() from public, anon, authenticated;
drop trigger if exists ws_seo_bij_profiel on public.ws_antwoorden;
create trigger ws_seo_bij_profiel after insert or update on public.ws_antwoorden
  for each row execute function public.ws_seo_bij_profiel();

-- ---------- 5. Noodknop ----------
-- Zet alle automatische teksten die via het profiel zijn goedgekeurd terug naar concept.
create or replace function public.ws_seo_auto_intrekken()
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if coalesce(public.ws_mijn_rol(), '') <> 'beheer' then
    raise exception 'geen toegang' using errcode = '42501';
  end if;
  perform set_config('ws.seo_auto', 'intrek', true);
  update public.ws_seo set status = 'concept', beoordeeld_door = null, beoordeeld_op = null
   where herkomst = 'automatisch' and status = 'akkoord_profiel';
  get diagnostics n = row_count;
  perform set_config('ws.seo_auto', '', true);
  return n;
end $$;
revoke execute on function public.ws_seo_auto_intrekken() from public, anon;
grant execute on function public.ws_seo_auto_intrekken() to authenticated;

-- ---------- 6. Goedgekeurde tekst op de productpagina ----------
-- Voor bezoekers: alleen titel en omschrijving van één fles, en alleen als de tekst is goedgekeurd.
-- De tabel zelf blijft dicht; concepten, herkomst en namen komen hier niet uit.
create or replace function public.ws_seo_tekst(p_fles bigint)
returns table (titel text, omschrijving text)
language sql stable security definer set search_path = public as $$
  select s.titel, s.omschrijving from public.ws_seo s
  where s.sleutel = 'product:' || p_fles::text and s.soort = 'product'
    and s.status in ('akkoord','akkoord_profiel') and not s.opnieuw
$$;
revoke execute on function public.ws_seo_tekst(bigint) from public;
grant execute on function public.ws_seo_tekst(bigint) to anon, authenticated, service_role;
