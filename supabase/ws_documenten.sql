-- Whiskysite: documenten ter beoordeling in het beheer (10-12-2026), te beginnen met de
-- verwerkersovereenkomst tussen V.O.F. De Druiventuin en Jons TankeSmed.
-- Uitvoeren in Supabase > SQL Editor. Mag twee keer worden uitgevoerd.
--
-- De TEKST van een document staat niet in deze (publieke) repo. Hij staat in de kluis
-- (Whiskysite, 20 Website-content/Juridisch) en komt met een aparte insert in deze tabel,
-- buiten de repo, met de service-role of als postgres.
--
-- Lezen: alleen ingelogde accounts met ws_heeft_toegang() (rollen beheer en beoordelaar).
--        Niet voor bezoekers zonder login (anon) en niet voor de rol marketing.
-- Schrijven: alleen service_role (en postgres). Er is geen schrijfpolicy voor authenticated.
--
-- Elke versie is een eigen rij. Een nieuwe versie = een nieuwe rij met versie + 1; oude
-- versies blijven staan, zodat te bewijzen is waarmee Jack akkoord ging.
-- Jacks oordeel komt in ws_antwoorden: lijst 'documenten', vraag_id 'doc-<id>', en in waarde
-- {versie, geplaatst_op}. Het beheer toont een akkoord op een oudere versie als verouderd.

create table if not exists public.ws_documenten (
  id          text        not null check (id ~ '^[a-z0-9-]{3,60}$'),
  versie      integer     not null check (versie > 0),
  titel       text        not null check (length(titel) between 3 and 200),
  inhoud      jsonb       not null check (jsonb_typeof(inhoud) = 'array'),  -- lijst van alinea's
  geplaatst_op timestamptz not null default now(),
  primary key (id, versie)
);

comment on table public.ws_documenten is
  'Documenten ter beoordeling door Jack (verwerkersovereenkomst e.d.). Tekst niet in de repo. Lezen: ws_heeft_toegang(); schrijven: service_role.';

alter table public.ws_documenten enable row level security;

revoke all on public.ws_documenten from anon, authenticated;
grant select on public.ws_documenten to authenticated;
grant all on public.ws_documenten to service_role;

drop policy if exists ws_documenten_lezen on public.ws_documenten;
create policy ws_documenten_lezen on public.ws_documenten
  for select to authenticated using (public.ws_heeft_toegang());

-- Jacks oordeel in ws_antwoorden: lijst 'documenten' en de oordelen 'graag anders' en 'vraag'
-- erbij ('akkoord' bestond al). De bestaande waarden blijven toegestaan.
alter table public.ws_antwoorden drop constraint if exists ws_antwoorden_lijst_check;
alter table public.ws_antwoorden add constraint ws_antwoorden_lijst_check
  check (lijst = any (array['hiaten','beoordelen','gidsen','documenten']));
alter table public.ws_antwoorden drop constraint if exists ws_antwoorden_oordeel_check;
alter table public.ws_antwoorden add constraint ws_antwoorden_oordeel_check
  check (oordeel = any (array['klopt','klopt niet','weet niet','overslaan','akkoord','bijgesteld','afgekeurd','graag anders','vraag']));

-- Een geplaatste versie is vast: wijzigen kan niet, ook niet met de service-role.
-- Een correctie wordt een nieuwe versie.
create or replace function public.ws_documenten_vast()
 returns trigger language plpgsql set search_path to 'public'
as $$
begin
  raise exception 'Een geplaatste versie wijzig je niet; plaats een nieuwe versie (versie + 1).';
end $$;

drop trigger if exists ws_documenten_vast on public.ws_documenten;
create trigger ws_documenten_vast before update on public.ws_documenten
  for each row execute function public.ws_documenten_vast();
