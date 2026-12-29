-- Whiskysite: wie mag er afrekenen in de testwinkel, en hoe vaak.
-- Uitvoeren in Supabase, ALLEEN in het project van de testwinkel (whiskysite-test). Idempotent.
-- Eerst dit bestand uitvoeren, dan pas de functie ws-afrekenen uitrollen: zonder deze tabel
-- weigert de functie elke bestelling.
--
-- Een tester kan bestellen en verder niets: hij staat in ws_testers en niet in ws_toegang, dus het
-- beheer, de winkelcijfers en de antwoorden van Jack blijven voor hem dicht. Wie beheer of
-- beoordelaar is in ws_toegang, mag ook bestellen.
--
-- Tester toevoegen: maak het account aan onder Authentication > Users (Add user) en voer uit:
--   insert into public.ws_testers (user_id, naam)
--   select id, 'Voornaam' from auth.users where email = 'adres@voorbeeld.nl'
--   on conflict (user_id) do update set naam = excluded.naam, actief = true;
-- Tester stoppen:
--   update public.ws_testers set actief = false where naam = 'Voornaam';

create table if not exists public.ws_testers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  naam text not null,
  actief boolean not null default true,
  aangemaakt_op timestamptz not null default now()
);
-- Tellers voor de limiet per account. Alleen aantallen per uur; geen bestelling, naam of adres.
create table if not exists public.ws_afreken_teller (
  user_id uuid not null references auth.users(id) on delete cascade,
  soort text not null check (soort in ('start','bestel')),
  venster timestamptz not null,
  aantal int not null default 0,
  primary key (user_id, soort, venster)
);
alter table public.ws_testers enable row level security;
alter table public.ws_afreken_teller enable row level security;
-- Geen beleidsregels: alleen de functie (service-rol) komt erbij, ook een ingelogde tester niet.
revoke all on public.ws_testers, public.ws_afreken_teller from public, anon, authenticated;
grant select on public.ws_testers, public.ws_afreken_teller to service_role;

-- Mag dit account afrekenen? 'ok', 'geen' (geen tester) of 'limiet'.
-- p_soort: 'toegang' telt niets; 'start' hooguit 30 per uur; 'bestel' hooguit 20 per 24 uur.
create or replace function public.ws_afreken_mag(p_gebruiker uuid, p_soort text default 'toegang')
returns text language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_soort is null or p_soort not in ('toegang','start','bestel') then
    raise exception 'onbekende soort' using errcode = '22023';
  end if;
  if p_gebruiker is null or not (
       exists (select 1 from ws_testers t where t.user_id = p_gebruiker and t.actief)
    or exists (select 1 from ws_toegang t where t.user_id = p_gebruiker and t.rol in ('beheer','beoordelaar'))) then
    return 'geen';
  end if;
  if p_soort = 'toegang' then return 'ok'; end if;

  -- Eén tegelijk per account, zodat gelijktijdige verzoeken niet samen over de limiet gaan.
  perform pg_advisory_xact_lock(hashtextextended('ws_afreken|' || p_gebruiker::text || '|' || p_soort, 0));
  select coalesce(sum(aantal), 0) into n from ws_afreken_teller
    where user_id = p_gebruiker and soort = p_soort
      and venster >= case p_soort when 'start' then date_trunc('hour', now()) else now() - interval '24 hours' end;
  if n >= (case p_soort when 'start' then 30 else 20 end) then return 'limiet'; end if;
  insert into ws_afreken_teller (user_id, soort, venster, aantal) values (p_gebruiker, p_soort, date_trunc('hour', now()), 1)
    on conflict (user_id, soort, venster) do update set aantal = ws_afreken_teller.aantal + 1;
  delete from ws_afreken_teller where user_id = p_gebruiker and venster < now() - interval '30 days';
  return 'ok';
end $$;
revoke all on function public.ws_afreken_mag(uuid, text) from public, anon, authenticated;
grant execute on function public.ws_afreken_mag(uuid, text) to service_role;
