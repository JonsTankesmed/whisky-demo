-- ws_sommelier.sql — gegevens en zoekfuncties voor de AI-sommelier (Edge Function ws-sommelier).
--
-- Tabellen
--   ws_kennis              kennisstukken uit de kluis (per kop), gevuld door .scripts/kennis_export.py
--   ws_fles_profiel        per fles: herkomst, profiel, proefnotitie, sample; gevuld door tools/sommelier/vul_flessen.cjs
--   ws_alias               spelvarianten en synoniemen voor het zoeken
--   ws_sommelier_log       gesprekken (vraag, antwoord, gebruikte flessen en stukken, kosten). Géén IP. 90 dagen.
--   ws_sommelier_stand     één rij: aan/uit en plafonds (Jack/John zetten dit in het beheer)
--   ws_sommelier_teller    tellers voor de limiet per bezoeker (alleen gehashte sleutel, 2 dagen)
--   ws_sommelier_goud      de gouden set: Jacks top 3 per klantvraag
--
-- Lezen van kennis en flessen gaat alleen via de Edge Function (service role). Het log, de stand en
-- de gouden set zijn alleen voor accounts met ws_heeft_toegang(); aan/uit en plafonds alleen voor beheer.
-- Prijs en voorraad komen live uit ws_ls_varianten; deze tabellen bevatten geen handelscijfers.
--
-- Opnieuw uit te voeren (idempotent).

-- ===================================================================== kennis
create table if not exists public.ws_kennis (
  id             text primary key,                 -- '<notitiepad>#<volgnr>'
  notitie        text not null,                    -- titel van de notitie
  pad            text not null,                    -- pad in de kluis (map/bestand.md)
  map            text not null,                    -- bv. '04 Distilleerderijen'
  soort          text,                             -- YAML type (distillery, country, source, guide, ...)
  kop            text,                             -- kop van dit stuk ('' = begin van de notitie)
  tekst          text not null,
  bronkwaliteit  text,                             -- A–E (bronnotitie) of laagste/hoogste in de notitie
  zekerheid      text,                             -- YAML certainty
  status         text,                             -- YAML status (research, ready, ...)
  is_bronnotitie boolean not null default false,   -- 15 Bronnen: alleen parafraseren
  gids_url       text,                             -- '#/gids/<soort>/<id>' als er een gids op de site is
  bijgewerkt     date,
  geladen_op     timestamptz not null default now(),
  zoek_simpel    tsvector generated always as (
                   setweight(to_tsvector('simple', coalesce(notitie,'')), 'A') ||
                   setweight(to_tsvector('simple', coalesce(kop,'')), 'B') ||
                   setweight(to_tsvector('simple', coalesce(tekst,'')), 'C')) stored,
  zoek_nl        tsvector generated always as (
                   setweight(to_tsvector('dutch', coalesce(notitie,'')), 'A') ||
                   setweight(to_tsvector('dutch', coalesce(kop,'')), 'B') ||
                   setweight(to_tsvector('dutch', coalesce(tekst,'')), 'C')) stored,
  constraint ws_kennis_tekst_len check (char_length(tekst) <= 12000)
);
create index if not exists ws_kennis_zoek_simpel on public.ws_kennis using gin (zoek_simpel);
create index if not exists ws_kennis_zoek_nl on public.ws_kennis using gin (zoek_nl);
create index if not exists ws_kennis_notitie_trgm on public.ws_kennis using gin (lower(notitie) extensions.gin_trgm_ops);
alter table public.ws_kennis enable row level security;
-- geen policies: alleen de service role (Edge Function) leest en schrijft

-- ===================================================================== flessen
create table if not exists public.ws_fles_profiel (
  id            bigint primary key,                -- Lightspeed product-id
  naam          text not null,
  merk          text,                              -- merk volgens Lightspeed (stokerij of bottelaar)
  stokerij      text,
  streek        text,
  land          text,
  leeftijd      text,
  abv           numeric,
  vat           text,
  soort         text,                              -- single malt, blend, bourbon, ... (uit tags)
  tags          text[],
  sherry        boolean,
  turf          boolean,                           -- Jacks oordeel gaat voor
  assen         smallint[],                        -- [rook,zoet,fruit,kruidig] 0–5, null = onbekend
  profielbron   text check (profielbron in ('gelezen','berekend','jack')),
  zilt          smallint,                          -- vijfde as (zilt), telt mee in de afstand
  turfgraad     smallint,                          -- 0 ongeturfd … 3 zwaar; null = niet bepaald
  notitie       text,                              -- proefnotitie van de winkel (kleur/neus/smaak/afdronk)
  samenvatting  text,
  is_sample     boolean not null default false,
  sample_id     bigint,                            -- sampleflacon bij deze fles
  ouder_id      bigint,                            -- hoofdfles bij een sample
  url           text,
  img           text,
  zeldzaam      boolean not null default false,
  uit_ls        boolean not null default false,    -- staat niet meer in Lightspeed
  catalogusprijs numeric,                          -- terugval als ws_ls_varianten geen prijs heeft
  bron          text not null default 'catalogus' check (bron in ('catalogus','lightspeed')),
  basis         jsonb,                             -- waarden vóór Jacks oordelen: {assen, bron, sum, soort}
  ls_aangemaakt timestamptz,                       -- wanneer de fles in Lightspeed is aangemaakt ('nieuw binnen')
  geladen_op    timestamptz not null default now(),
  zoek          tsvector generated always as (
                  setweight(to_tsvector('simple', coalesce(naam,'')), 'A') ||
                  setweight(to_tsvector('simple', coalesce(stokerij,'') || ' ' || coalesce(merk,'') || ' ' || coalesce(streek,'') || ' ' || coalesce(land,'')), 'B') ||
                  setweight(to_tsvector('simple', coalesce(vat,'') || ' ' || coalesce(soort,'')), 'C') ||
                  setweight(to_tsvector('dutch', coalesce(notitie,'') || ' ' || coalesce(samenvatting,'')), 'D')) stored
);
create index if not exists ws_fles_profiel_zoek on public.ws_fles_profiel using gin (zoek);
create index if not exists ws_fles_profiel_naam_trgm on public.ws_fles_profiel using gin (lower(naam) extensions.gin_trgm_ops);
-- Afgeleide kolommen; ws_sommelier_afleiden() vult ze na elke lading en elke nacht.
alter table public.ws_fles_profiel add column if not exists andere_drank boolean not null default false;  -- gin, rum, sake, likeur: niet adviseren
alter table public.ws_fles_profiel add column if not exists geleend smallint[];    -- profiel van dezelfde whisky onder een andere vermelding (sample, literfles)
alter table public.ws_fles_profiel add column if not exists profiel_van bigint;    -- van welk product dat profiel komt
alter table public.ws_fles_profiel add column if not exists smaakwoorden text[];   -- rook/zoet/fruit/kruidig, gelezen uit de proefnotitie
alter table public.ws_fles_profiel add column if not exists huisstijl smallint[];  -- per as wat minstens 3 van de 4 flessen van deze stokerij halen
alter table public.ws_fles_profiel add column if not exists huisstijl_rook_max smallint;
alter table public.ws_fles_profiel enable row level security;

-- ===================================================================== aliassen
create table if not exists public.ws_alias (
  term  text primary key,                          -- kleine letters, zoals een klant het typt
  doel  text not null                              -- de vorm die in de data staat
);
alter table public.ws_alias enable row level security;

-- ===================================================================== stand en plafonds
create table if not exists public.ws_sommelier_stand (
  id                int primary key default 1 check (id = 1),
  aan               boolean not null default false,  -- aan na de meting (Beheer › Sommelier)
  dagplafond_eur    numeric not null default 5  check (dagplafond_eur between 0 and 500),
  maandplafond_eur  numeric not null default 50 check (maandplafond_eur between 0 and 5000),
  max_vragen_uur    int not null default 20 check (max_vragen_uur between 1 and 500),
  max_vragen_dag    int not null default 60 check (max_vragen_dag between 1 and 2000),
  bijgewerkt_door   uuid references auth.users(id),
  bijgewerkt_op     timestamptz not null default now()
);
insert into public.ws_sommelier_stand (id) values (1) on conflict do nothing;
alter table public.ws_sommelier_stand enable row level security;
drop policy if exists ws_sommelier_stand_lezen on public.ws_sommelier_stand;
create policy ws_sommelier_stand_lezen on public.ws_sommelier_stand for select to authenticated using (ws_heeft_toegang());
drop policy if exists ws_sommelier_stand_wijzigen on public.ws_sommelier_stand;
create policy ws_sommelier_stand_wijzigen on public.ws_sommelier_stand for update to authenticated
  using (ws_heeft_rol(array['beheer'])) with check (ws_heeft_rol(array['beheer']));

-- ===================================================================== logboek
create table if not exists public.ws_sommelier_log (
  id           bigint generated always as identity primary key,
  gemaakt      timestamptz not null default now(),
  sessie       text not null,                       -- willekeurige code uit de browser, geen persoonsgegeven
  beurt        int not null default 1,
  vraag        text not null check (char_length(vraag) <= 1000),
  antwoord     text check (char_length(antwoord) <= 8000),
  flessen      bigint[] not null default '{}',
  stukken      text[] not null default '{}',
  model        text,
  tokens_in    int, tokens_uit int, tokens_cache int,
  kosten_eur   numeric not null default 0,
  eerste_ms    int,
  duur_ms      int,
  rondes       int,
  verwijderd   int not null default 0,              -- fles-/stukverwijzingen die de controle schrapte
  duim         smallint check (duim in (-1, 1)),
  terugval     boolean not null default false,
  fout         text
);
create index if not exists ws_sommelier_log_gemaakt on public.ws_sommelier_log (gemaakt desc);
alter table public.ws_sommelier_log enable row level security;
drop policy if exists ws_sommelier_log_lezen on public.ws_sommelier_log;
create policy ws_sommelier_log_lezen on public.ws_sommelier_log for select to authenticated using (ws_heeft_toegang());

create or replace view public.ws_sommelier_kosten_dag with (security_invoker = true) as
  select (gemaakt at time zone 'Europe/Amsterdam')::date as dag,
         count(*) as vragen, round(sum(kosten_eur), 2) as kosten_eur,
         count(*) filter (where duim = 1) as duim_op, count(*) filter (where duim = -1) as duim_neer,
         count(*) filter (where terugval) as terugval,
         percentile_disc(0.5) within group (order by eerste_ms) as eerste_ms_mediaan,
         percentile_disc(0.9) within group (order by duur_ms) as duur_ms_p90
  from public.ws_sommelier_log group by 1;

-- ===================================================================== limiet per bezoeker
create table if not exists public.ws_sommelier_teller (
  sleutel  text not null,                           -- sha-256 van IP+dag+zout, of de sessiecode
  venster  timestamptz not null,
  aantal   int not null default 0,
  primary key (sleutel, venster)
);
alter table public.ws_sommelier_teller enable row level security;

-- Telt één vraag en zegt of het mag. Alleen voor de service role.
create or replace function public.ws_sommelier_mag(p_sleutel text, p_per_uur int, p_per_dag int)
returns boolean language plpgsql security definer set search_path = public as $$
declare u int; d int;
begin
  insert into ws_sommelier_teller (sleutel, venster, aantal) values (p_sleutel, date_trunc('hour', now()), 1)
    on conflict (sleutel, venster) do update set aantal = ws_sommelier_teller.aantal + 1
    returning aantal into u;
  select coalesce(sum(aantal), 0) into d from ws_sommelier_teller
    where sleutel = p_sleutel and venster >= now() - interval '24 hours';
  return u <= p_per_uur and d <= p_per_dag;
end $$;
revoke all on function public.ws_sommelier_mag(text, int, int) from public, anon, authenticated;

-- Kosten vandaag en deze maand (Amsterdamse tijd), voor het plafond.
create or replace function public.ws_sommelier_kosten()
returns table (vandaag numeric, maand numeric) language sql stable security definer set search_path = public as $$
  select coalesce(sum(kosten_eur) filter (where gemaakt >= date_trunc('day', now() at time zone 'Europe/Amsterdam') at time zone 'Europe/Amsterdam'), 0),
         coalesce(sum(kosten_eur) filter (where gemaakt >= date_trunc('month', now() at time zone 'Europe/Amsterdam') at time zone 'Europe/Amsterdam'), 0)
  from ws_sommelier_log where gemaakt >= now() - interval '32 days' and sessie not like 'proef-%';
$$;
revoke all on function public.ws_sommelier_kosten() from public, anon, authenticated;

-- Kosten van metingen (proefsleutel) vandaag; die hebben een eigen plafond in de Edge Function.
create or replace function public.ws_sommelier_proefkosten()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(kosten_eur), 0) from ws_sommelier_log
  where sessie like 'proef-%' and gemaakt >= date_trunc('day', now() at time zone 'Europe/Amsterdam') at time zone 'Europe/Amsterdam';
$$;
revoke all on function public.ws_sommelier_proefkosten() from public, anon, authenticated;

-- ===================================================================== gouden set
create table if not exists public.ws_sommelier_goud (
  vraag_id      text primary key check (vraag_id ~ '^goud-[0-9]{1,3}$'),
  top3          bigint[] not null check (cardinality(top3) between 1 and 3),
  gelijkwaardig bigint[] not null default '{}',     -- flessen die Jack achteraf als even goed markeert
  toelichting   text check (char_length(toelichting) <= 1000),
  door          uuid references auth.users(id) default auth.uid(),
  op            timestamptz not null default now()
);
alter table public.ws_sommelier_goud enable row level security;
drop policy if exists ws_sommelier_goud_lezen on public.ws_sommelier_goud;
create policy ws_sommelier_goud_lezen on public.ws_sommelier_goud for select to authenticated using (ws_heeft_toegang());
drop policy if exists ws_sommelier_goud_invoegen on public.ws_sommelier_goud;
create policy ws_sommelier_goud_invoegen on public.ws_sommelier_goud for insert to authenticated with check (ws_heeft_toegang());
drop policy if exists ws_sommelier_goud_wijzigen on public.ws_sommelier_goud;
create policy ws_sommelier_goud_wijzigen on public.ws_sommelier_goud for update to authenticated using (ws_heeft_toegang()) with check (ws_heeft_toegang());

-- ===================================================================== zoeken
-- Zoekwoorden aanvullen met aliassen ('laphroig' -> 'laphroaig', 'sherryvat' -> 'sherry').
create or replace function public.ws_alias_uitbreid(q text)
returns text language sql stable security definer set search_path = public as $$
  select trim(coalesce(q,'') || ' ' || coalesce(string_agg(distinct a.doel, ' '), ''))
  from regexp_split_to_table(lower(coalesce(q,'')), '[^[:alnum:]'']+') w
  left join ws_alias a on a.term = w
$$;
revoke all on function public.ws_alias_uitbreid(text) from public, anon, authenticated;

-- Kennis zoeken: full-text (simpel en Nederlands) + trigram op de notitietitel. Elk zoekwoord telt naar
-- zeldzaamheid: 'whisky' staat bijna overal en weegt dus bijna niets, 'bourbon' of 'E150a' weegt zwaar.
create or replace function public.ws_zoek_kennis(q text, n int default 8)
returns table (id text, notitie text, kop text, map text, soort text, bronkwaliteit text, zekerheid text,
               is_bronnotitie boolean, gids_url text, fragment text, score real)
language sql stable security definer set search_path = public, extensions as $$
  with woord as (
    select w, plainto_tsquery('simple', w) as s, plainto_tsquery('dutch', w) as d
    from (select distinct w from regexp_split_to_table(lower(ws_alias_uitbreid(left(q, 300))), '[^[:alnum:]]+') w where length(w) > 1) x
    where numnode(plainto_tsquery('dutch', w)) > 0      -- Nederlandse stopwoorden vallen weg
      and w not in ('hoe','wat','waarom','welke','welk','wie','waar','wanneer','moet','moeten','mag','lang','heeft','hebben','komt','komen','vertel','iets','over')
  ), treffer as materialized (
    select woord.w, k.id, greatest(ts_rank(k.zoek_simpel, woord.s), ts_rank(k.zoek_nl, woord.d)) as r
    from woord join ws_kennis k on k.zoek_simpel @@ woord.s or k.zoek_nl @@ woord.d
  ), gewicht as (
    select w, ln((select count(*) from ws_kennis)::numeric / count(*)) as g from treffer group by w
  ), som as (
    select t.id, sum(g.g * (0.3 + t.r)) as punten from treffer t join gewicht g using (w) group by t.id
  ), titel as (
    select k.id, similarity(lower(k.notitie), lower(q)) as sim from ws_kennis k
  )
  select k.id, k.notitie, k.kop, k.map, k.soort, k.bronkwaliteit, k.zekerheid, k.is_bronnotitie, k.gids_url,
         left(k.tekst, 600) as fragment,
         (coalesce(som.punten, 0) + 2 * titel.sim
          + case when k.is_bronnotitie then -0.4 else 0 end
          + case when k.gids_url is not null then 0.2 else 0 end)::real as score
  from ws_kennis k join titel on titel.id = k.id left join som on som.id = k.id
  where som.id is not null or titel.sim > 0.35
  order by score desc
  limit least(greatest(coalesce(n, 8), 1), 20)
$$;
revoke all on function public.ws_zoek_kennis(text, int) from public, anon, authenticated;

-- Flessen zoeken met filters. Prijs en voorraad live uit ws_ls_varianten.
-- f: { tekst, land, streek, stokerij, vat, soort, prijs_min, prijs_max, leeftijd_min, op_voorraad,
--      sample, rook_min, rook_max, zoet_min, fruit_min, kruidig_min, sherry, turf, met_profiel, limiet }
-- ===================================================================== actueel houden
-- De sommelier kent altijd de laatste stand:
--   prijs, voorraad, actieprijs en aanbiedingscategorie  -> live uit de Lightspeed-sync (ws_sommelier_live)
--   Jacks oordelen (turf, profiel, omschrijving, soort)   -> direct na elk oordeel (trigger op ws_antwoorden)
--   nieuwe flessen en flessen die uit het assortiment gaan -> elke nacht na de sync (ws_sommelier_bij)
--   catalogusprofielen en kennisbank                        -> verversroute in tools/sommelier/LEESMIJ.md
-- ws_sommelier_bron houdt per onderdeel bij wanneer het voor het laatst is bijgewerkt (zichtbaar in Beheer › Sommelier).

create table if not exists public.ws_sommelier_bron (
  onderdeel   text primary key check (onderdeel in ('catalogus','kennisbank','lightspeed','oordelen')),
  aantal      int,
  toelichting text,
  bijgewerkt  timestamptz not null default now()
);
alter table public.ws_sommelier_bron enable row level security;
drop policy if exists ws_sommelier_bron_lezen on public.ws_sommelier_bron;
create policy ws_sommelier_bron_lezen on public.ws_sommelier_bron for select to authenticated using (public.ws_heeft_toegang());

create or replace function public.ws_sommelier_bron_zet(p_onderdeel text, p_aantal int, p_toelichting text default null)
returns void language sql security definer set search_path = public as $$
  insert into ws_sommelier_bron (onderdeel, aantal, toelichting, bijgewerkt) values (p_onderdeel, p_aantal, p_toelichting, now())
  on conflict (onderdeel) do update set aantal = excluded.aantal, toelichting = coalesce(excluded.toelichting, ws_sommelier_bron.toelichting), bijgewerkt = now();
$$;
revoke all on function public.ws_sommelier_bron_zet(text, int, text) from public, anon, authenticated;

-- Categorieën in Lightspeed. Whisky: Scotch, Overige Whisky Landen, Independent Bottlers, Whisky Samples,
-- WHISKY Aanbiedingen (met hun subcategorieën). Aanbieding: als actie gemarkeerde categorieën plus
-- WHISKY/SPIRIT Aanbiedingen, RESTANTEN en BLACK FRIDAY.
create or replace view public.ws_sommelier_categorie with (security_invoker = true) as
with recursive boom as (
  select c.ls_id, x.rol
  from ws_ls_categorieen c
  cross join lateral unnest(array_remove(array[
    case when c.ls_id in (1037697, 1037925, 1038088, 1036277, 1038385) then 'whisky' end,
    case when c.ls_id in (1038385, 13562132, 14151341, 14300252) or coalesce(c.actiecategorie, false) then 'aanbieding' end
  ], null)) as x(rol)
  union
  select c.ls_id, b.rol from ws_ls_categorieen c join boom b on c.ouder_ls_id = b.ls_id
)
select distinct ls_id, rol from boom;
revoke all on public.ws_sommelier_categorie from anon, authenticated;

create or replace view public.ws_sommelier_live with (security_invoker = true) as
select v.product_ls_id as id,
       min(v.prijs_incl) as prijs,
       max(v.prijs_oud_incl) filter (where v.prijs_oud_incl > v.prijs_incl) as van_prijs,
       bool_or(coalesce(v.voorraad, 0) > 0 or not coalesce(v.voorraad_bijgehouden, true)) as voorraad,
       max(v.gesynchroniseerd_op) as bijgewerkt,
       bool_or(v.prijs_oud_incl > v.prijs_incl)
         or exists (select 1 from ws_ls_categorie_producten cp join ws_sommelier_categorie k on k.ls_id = cp.categorie_ls_id and k.rol = 'aanbieding'
                    where cp.product_ls_id = v.product_ls_id) as aanbieding
from ws_ls_varianten v
group by v.product_ls_id;
revoke all on public.ws_sommelier_live from anon, authenticated;

-- Jacks oordelen over de basiswaarden leggen; dezelfde regels als .scripts/oordelen_js.py en de site.
create or replace function public.ws_sommelier_oordelen(p_id bigint default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  r record; w jsonb; o text; v_assen smallint[]; v_bron text; v_turf boolean; tg smallint; sam text; srt text;
  g smallint[]; n int := 0;
begin
  for r in select f.id, f.basis, f.stokerij from ws_fles_profiel f where f.basis is not null and (p_id is null or f.id = p_id) loop
    v_assen := case when jsonb_typeof(r.basis->'assen') = 'array'
                  then array(select nullif(x, '')::smallint from jsonb_array_elements_text(r.basis->'assen') with ordinality t(x, i) order by i)
             end;
    v_bron := r.basis->>'bron'; sam := r.basis->>'sum'; srt := r.basis->>'soort';
    v_turf := null;
    tg := case when v_assen[1] is null then null when v_assen[1] >= 4 then 3 when v_assen[1] >= 3 then 2 when v_assen[1] >= 2 then 1 else 0 end;
    -- turf: afgekeurd of akkoord
    select x.waarde->'w', x.oordeel into w, o from ws_antwoorden x where x.lijst = 'beoordelen' and x.vraag_id = 'turf:' || r.id;
    if found then
      if w #>> '{}' = 'nee' or o = 'afgekeurd' then v_assen[1] := null; v_turf := false; tg := null;
      elsif w #>> '{}' = 'ja' or o = 'akkoord' then v_turf := true; end if;
    end if;
    -- product: smaakassen en omschrijving
    select x.waarde->'w' into w from ws_antwoorden x where x.lijst = 'beoordelen' and x.vraag_id = 'product:' || r.id;
    if found and jsonb_typeof(w) = 'object' then
      if jsonb_typeof(w->'a') = 'array'
         and (jsonb_typeof(w->'was') is distinct from 'array'
              or (select jsonb_agg(e order by i) from jsonb_array_elements(w->'a') with ordinality t(e, i) where i <= 4)
                 is distinct from (select jsonb_agg(e order by i) from jsonb_array_elements(w->'was') with ordinality t(e, i) where i <= 4)) then
        v_assen := array(select nullif(x, '')::smallint from jsonb_array_elements_text(w->'a') with ordinality t(x, i) where i <= 4 order by i);
        v_bron := 'jack';
        tg := case when v_assen[1] is null then null when v_assen[1] >= 4 then 3 when v_assen[1] >= 3 then 2 when v_assen[1] >= 2 then 1 else 0 end;
      end if;
      if w->>'oms' = 'nee' then sam := null;
      elsif coalesce(w->>'oms', '') not in ('', 'ja') then sam := w->>'oms'; end if;
    end if;
    -- turfgraad (vervolgvraag)
    select x.waarde->>'w' into o from ws_antwoorden x where x.lijst = 'beoordelen' and x.vraag_id = 'turfgraad:' || r.id;
    g := case o when 'Licht turfig' then '{1,2}' when 'Licht' then '{1,2}' when 'Middel' then '{2,3}' when 'Zwaar' then '{3,4}'
                when 'Toch uitgesproken' then '{3,4}' when 'Ongeturfd' then '{0,0}' end;
    if g is not null then tg := g[1]; v_turf := g[1] > 0; if v_assen is not null then v_assen[1] := g[2]; end if; end if;
    -- Rook overgenomen van zusterflessen, terwijl Jack de flessen van deze stokerij (minstens 3) op smaak duidelijk
    -- minder rokerig vindt: dan is de rook onbekend, tot hij deze fles zelf beoordeelt.
    if v_bron = 'gelezen' and v_turf is null and (r.basis->>'rook_geerfd')::boolean and v_assen[1] >= 2 and exists (
         select 1 from ws_fles_profiel x where x.stokerij = r.stokerij and x.profielbron = 'jack' and x.assen[1] is not null
         having count(*) >= 3 and percentile_disc(0.5) within group (order by x.assen[1]) <= v_assen[1] - 2) then
      v_assen[1] := null; tg := null;
    end if;
    if v_assen is not null and (select bool_and(v is null) from unnest(v_assen) v) then v_assen := null; v_bron := null; end if;
    -- soort (VS)
    select x.waarde->>'w' into o from ws_antwoorden x where x.lijst = 'beoordelen' and x.vraag_id = 'soort:' || r.id;
    if o is not null and trim(o) <> '' and o <> 'onbekend' then srt := lower(trim(o)); end if;
    update ws_fles_profiel f set assen = v_assen, profielbron = v_bron, turf = v_turf,
           turfgraad = tg, samenvatting = sam, soort = srt
     where f.id = r.id
       and (f.assen, f.profielbron, f.turf, f.turfgraad, f.samenvatting, f.soort) is distinct from (v_assen, v_bron, v_turf, tg, sam, srt);
    if found then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on function public.ws_sommelier_oordelen(bigint) from public, anon, authenticated;

-- Een nieuw of gewijzigd oordeel van Jack werkt meteen door. Een fout hier mag het opslaan nooit blokkeren.
create or replace function public.ws_sommelier_oordeel_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.lijst = 'beoordelen' and new.vraag_id ~ '^(turf|turfgraad|soort|product):[0-9]{1,15}$' then
    begin
      if public.ws_sommelier_oordelen(split_part(new.vraag_id, ':', 2)::bigint) > 0 then
        perform public.ws_sommelier_bron_zet('oordelen', null, null);
      end if;
    exception when others then null;
    end;
  end if;
  return null;
end $$;
revoke all on function public.ws_sommelier_oordeel_trigger() from public, anon, authenticated;
drop trigger if exists ws_sommelier_oordeel on public.ws_antwoorden;
create trigger ws_sommelier_oordeel after insert or update of waarde, oordeel on public.ws_antwoorden
  for each row execute function public.ws_sommelier_oordeel_trigger();

-- Andere dranken die tussen de whisky's staan. 'Rum Cask Finish' e.d. blijft whisky.
create or replace function public.ws_is_andere_drank(p_naam text, p_abv numeric)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_abv < 37, false)
      or p_naam ~* '\m(liqueurs?|liquer|likeur(en)?|jenever|mead)\M'
      or (p_naam ~* '\m(gin|rum|brandy|vodka|grappa)\M(?!\s*(&|cask|finish|barrel|wood|matured|seasoned|riot|single cask))' and p_naam !~* 'first fill rum')
      or (p_naam ~* '\m(cognac|armagnac|calvados|tequila|mezcal|sake|saké)\M' and p_naam !~* '(cask|fini|barrel|wood|matured)');
$$;
revoke all on function public.ws_is_andere_drank(text, numeric) from public, anon, authenticated;

-- Smaakrichting uit een proefnotitie. Ontkenningen ('ongeturfd') en zwakke hints ('vleugje rook') tellen niet mee.
create or replace function public.ws_smaakwoorden(p_tekst text)
returns text[] language sql immutable set search_path = public as $$
  with t as (
    select lower(coalesce(p_tekst, '')) as ruw,
           regexp_replace(regexp_replace(lower(coalesce(p_tekst, '')),
             'ongeturf\w*|turfvrij\w*|un-?peated|non-?peated|(zonder|geen|niet|nauwelijks|no)\s+(\w+\s+)?(turf|rook|gerookt|geturfd|rokerig|smoke|peat)\w*', ' ', 'g'),
             '(vleugje|hint|zweem|snufje|lichte?|subtiele?|beetje|tikje|touch|toets)\M[^.,;]{0,20}(rook|rokerig|turf|smok|peat)\w*', ' ', 'g') as rook
  )
  select nullif(array_remove(array[
    case when rook ~ '\m(rook|rokerig|turf|geturfd|smok|peat)' then 'rook' end,
    case when ruw ~ '\m(zoet|honing|karamel|caramel|toffee|vanille|stroop|siroop|fudge|chocola|honey|sweet|vanilla)' then 'zoet' end,
    case when ruw ~ 'fruit|\m(appel|peer|peren|citrus|sinaasappel|citroen|rozijn|kers|abrikoos|abrikozen|perzik|pruim|banaan|bananen|ananas|mango|vijg|dadel|bessen|bosbes|framboz|apple|pear|raisin|cherr|orange|lemon)' then 'fruit' end,
    case when ruw ~ 'kruid|\m(peper|kaneel|gember|nootmuskaat|anijs|spic|pepper|cinnamon|ginger)' then 'kruidig' end
  ], null), '{}') from t;
$$;
revoke all on function public.ws_smaakwoorden(text) from public, anon, authenticated;

-- Sleutel van een whisky: naam met alcoholpercentage, zonder inhoud, 'sample' en verpakking. Gelijke sleutel = dezelfde whisky.
create or replace function public.ws_whiskysleutel(p_naam text)
returns text language sql immutable set search_path = public as $$
  select case when k ~ '\d%' then k end from (select trim(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(p_naam, '')),
    '\m\d+(?:[.,]\d+)?\s*(?:ltr|liter|cl)\M\.?|\msample\M|\m(?:giftpack|giftset|cadeauverpakking)\M|\mmet (?:2 )?glas(?:zen|en)?\M', ' ', 'g'),
    '(\d),(\d)', '\1.\2', 'g'), '\s+', ' ', 'g')) as k) x;
$$;
revoke all on function public.ws_whiskysleutel(text) from public, anon, authenticated;

create or replace function public.ws_sommelier_afleiden()
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  -- Samples die niet als sample gemarkeerd zijn: 'Sample' in de naam, of geen inhoudsmaat en een samplesprijs.
  update ws_fles_profiel f set is_sample = true
   where not f.is_sample and (f.naam ~* '\msample\M'
      or (f.naam !~* '(ltr|liter|\mcl\M|\d\s*l\M)' and exists (select 1 from ws_sommelier_live l where l.id = f.id and l.prijs < 12)));
  -- Zelfde whisky, andere vermelding: profiel overnemen. Jacks oordeel eerst, dan de vermelding die nu in de winkel staat.
  with bron as materialized (
    select distinct on (sl) sl, id, assen from (select ws_whiskysleutel(naam) as sl, id, assen, profielbron, uit_ls from ws_fles_profiel where assen is not null) b
    where sl is not null order by sl, (profielbron = 'jack') desc, uit_ls, id desc
  ), doel as materialized (
    select id, case when assen is null then ws_whiskysleutel(naam) end as sl from ws_fles_profiel
  )
  update ws_fles_profiel f set geleend = b.assen, profiel_van = b.id from doel d left join bron b on b.sl = d.sl
   where f.id = d.id and (f.geleend, f.profiel_van) is distinct from (b.assen, b.id);
  -- Sample bij een fles zonder sample: zelfde whisky, en de sample staat in de winkel.
  with sm as materialized (
    select ws_whiskysleutel(naam) as sl, max(id) as id from ws_fles_profiel where is_sample and not uit_ls and naam ~* '\msample\M' group by 1
  ), fl as materialized (
    select f.id, ws_whiskysleutel(f.naam) as sl from ws_fles_profiel f where not f.is_sample and not f.uit_ls
       and (f.sample_id is null or exists (select 1 from ws_fles_profiel x where x.id = f.sample_id and x.uit_ls))
  )
  update ws_fles_profiel f set sample_id = sm.id from fl join sm on sm.sl = fl.sl where f.id = fl.id and f.sample_id is distinct from sm.id;
  with stijl as (
    select stokerij, array[
        percentile_disc(0.25) within group (order by assen[1]), percentile_disc(0.25) within group (order by assen[2]),
        percentile_disc(0.25) within group (order by assen[3]), percentile_disc(0.25) within group (order by assen[4])]::smallint[] as laag,
      percentile_disc(0.75) within group (order by assen[1])::smallint as rook_hoog
    from ws_fles_profiel where assen is not null and not is_sample and stokerij is not null and stokerij <> 'Onbekend'
    group by stokerij having count(assen[1]) >= 4
  ), nieuw as (
    select f.id, ws_is_andere_drank(f.naam, f.abv) as ad,
           case when coalesce(f.assen, f.geleend) is null then ws_smaakwoorden(concat_ws(' ', f.notitie, f.samenvatting)) end as sw,
           case when coalesce(f.assen, f.geleend) is null then s.laag end as hs, case when coalesce(f.assen, f.geleend) is null then s.rook_hoog end as hr
    from ws_fles_profiel f left join stijl s on s.stokerij = f.stokerij
  )
  update ws_fles_profiel f set andere_drank = n2.ad, smaakwoorden = n2.sw, huisstijl = n2.hs, huisstijl_rook_max = n2.hr
    from nieuw n2 where n2.id = f.id
     and (f.andere_drank, f.smaakwoorden, f.huisstijl, f.huisstijl_rook_max) is distinct from (n2.ad, n2.sw, n2.hs, n2.hr);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.ws_sommelier_afleiden() from public, anon, authenticated;

-- Elke nacht na de Lightspeed-sync: nieuwe whisky's erbij, namen/foto's van die nieuwe flessen bijwerken,
-- 'aangemaakt' bijhouden (nieuw binnen) en flessen die niet meer zichtbaar zijn uit de adviezen halen.
create or replace function public.ws_sommelier_bij()
returns jsonb language plpgsql security definer set search_path = public as $$
declare nieuw int; weg int; terug int;
begin
  if (select count(*) from ws_ls_producten) < 1000 then
    return jsonb_build_object('overgeslagen', 'Lightspeed-tabel lijkt onvolledig');
  end if;
  with wp as (
    select distinct cp.product_ls_id as id from ws_ls_categorie_producten cp
    join ws_sommelier_categorie k on k.ls_id = cp.categorie_ls_id and k.rol = 'whisky'
  ), ins as (
    insert into ws_fles_profiel (id, naam, merk, abv, soort, is_sample, url, img, samenvatting, bron, basis, ls_aangemaakt)
    select p.ls_id, p.titel, nullif(p.merk, ''),
           nullif(replace(substring(p.titel from '([0-9]{2}(?:[.,][0-9]+)?) ?%'), ',', '.'), '')::numeric,
           s.soort, p.titel ~* 'sample', p.url, p.afbeelding_url, k.sam, 'lightspeed',
           jsonb_build_object('assen', null, 'bron', null, 'sum', k.sam, 'soort', s.soort), p.ls_aangemaakt
    from ws_ls_producten p
    join wp on wp.id = p.ls_id
    cross join lateral (select case
        when p.titel ~* 'single malt' then 'single malt' when p.titel ~* 'blended malt|vatted' then 'blended malt'
        when p.titel ~* 'single grain|grain whisk' then 'grain' when p.titel ~* 'bourbon' then 'bourbon'
        when p.titel ~* '\mrye\M' then 'rye' when p.titel ~* 'blend' then 'blend' when p.titel ~* 'pot still' then 'single pot still' end as soort) s
    cross join lateral (select case when length(b) > 80 and lower(b) <> lower(p.titel) then left(b, 2000) end as sam
                        from (select trim(regexp_replace(regexp_replace(coalesce(p.beschrijving_kort, ''), '<[^>]+>', ' ', 'g'), '\s+', ' ', 'g')) as b) t) k
    where p.zichtbaar
    on conflict (id) do nothing
    returning 1
  ) select count(*) into nieuw from ins;
  -- Naam en foto volgen Lightspeed voor flessen die alleen uit Lightspeed komen.
  update ws_fles_profiel f set naam = p.titel, url = p.url, img = p.afbeelding_url, merk = nullif(p.merk, '')
    from ws_ls_producten p where p.ls_id = f.id and f.bron = 'lightspeed'
     and (f.naam, f.url, f.img, f.merk) is distinct from (p.titel, p.url, p.afbeelding_url, nullif(p.merk, ''));
  update ws_fles_profiel f set ls_aangemaakt = p.ls_aangemaakt, merk = coalesce(f.merk, nullif(p.merk, ''))
    from ws_ls_producten p where p.ls_id = f.id and (f.ls_aangemaakt is distinct from p.ls_aangemaakt or (f.merk is null and nullif(p.merk, '') is not null));
  -- Uit of terug in het assortiment.
  update ws_fles_profiel f set uit_ls = true
   where not f.uit_ls and not exists (select 1 from ws_ls_producten p where p.ls_id = f.id and p.zichtbaar);
  get diagnostics weg = row_count;
  update ws_fles_profiel f set uit_ls = false
   where f.uit_ls and exists (select 1 from ws_ls_producten p where p.ls_id = f.id and p.zichtbaar);
  get diagnostics terug = row_count;
  -- Sample bij een hoofdfles: zelfde naam zonder de sampleaanduiding.
  with s as materialized (
    select min(id) as id, lower(regexp_replace(naam, '\s*[-–]?\s*\d+\s*cl.*$|\s*sample.*$', '', 'i')) as sleutel
      from ws_fles_profiel where is_sample and not uit_ls and bron = 'lightspeed' group by 2
  ), h as materialized (
    select id, lower(regexp_replace(naam, '\s*\d+[.,]\d+\s*ltr.*$|\s*\d+\s*cl.*$', '', 'i')) as sleutel
      from ws_fles_profiel where not is_sample and sample_id is null and bron = 'lightspeed'
  )
  update ws_fles_profiel f set sample_id = s.id from h join s on s.sleutel = h.sleutel where f.id = h.id;
  perform ws_sommelier_oordelen(id) from ws_fles_profiel where bron = 'lightspeed' and ls_aangemaakt > now() - interval '2 days';
  perform ws_sommelier_afleiden();
  perform ws_sommelier_bron_zet('lightspeed', (select count(*)::int from ws_fles_profiel where not uit_ls and not is_sample and not andere_drank),
          format('%s nieuw, %s uit het assortiment, %s terug', nieuw, weg, terug));
  return jsonb_build_object('nieuw', nieuw, 'uit', weg, 'terug', terug);
end $$;
revoke all on function public.ws_sommelier_bij() from public, anon, authenticated;

do $$ begin
  perform cron.unschedule('ws_sommelier_bij') where exists (select 1 from cron.job where jobname = 'ws_sommelier_bij');
  perform cron.schedule('ws_sommelier_bij', '10 3 * * *', 'select public.ws_sommelier_bij()');
end $$;

-- Flessen die nu niet in de winkel staan (uit_ls) komen mee, achteraan en nooit als 'op voorraad', tenzij de
-- vraag om voorraad, aanbieding, nieuw of sample gaat. Zonder profiel telt de proefnotitie (smaakwoorden) of
-- de huisstijl van de stokerij; de sommelier krijgt erbij waar de smaak vandaan komt.
drop function if exists public.ws_zoek_flessen(jsonb);
create function public.ws_zoek_flessen(f jsonb)
returns table (id bigint, naam text, merk text, stokerij text, streek text, land text, leeftijd text, vat text, soort text,
               assen smallint[], profielbron text, prijs numeric, voorraad boolean, van_prijs numeric,
               aanbieding boolean, nieuw boolean, sample_id bigint,
               sample_prijs numeric, heeft_notitie boolean, smaakwoorden text[], huisstijl smallint[], uit_ls boolean, score real)
language sql stable security definer set search_path = public, extensions as $$
  with par as (
    select nullif(trim(f->>'tekst'),'') as tekst,
           websearch_to_tsquery('simple', replace(ws_alias_uitbreid(f->>'tekst'), ' ', ' or ')) as tq
  ),
  live as (select * from ws_sommelier_live)
  select p.id, p.naam, p.merk, p.stokerij, p.streek, p.land, p.leeftijd, p.vat, p.soort, coalesce(p.assen, p.geleend) as assen, case when p.assen is not null then p.profielbron when p.geleend is not null then 'zelfde whisky' end as profielbron,
         coalesce(l.prijs, p.catalogusprijs) as prijs, coalesce(l.voorraad, false) and not p.uit_ls as voorraad,
         case when not p.uit_ls then l.van_prijs end as van_prijs, coalesce(l.aanbieding, false) and not p.uit_ls as aanbieding,
         coalesce(p.ls_aangemaakt > now() - interval '30 days', false) as nieuw,
         case when coalesce(ls.voorraad, false) then p.sample_id end as sample_id, case when coalesce(ls.voorraad, false) then ls.prijs end as sample_prijs,
         p.notitie is not null as heeft_notitie, p.smaakwoorden, p.huisstijl, p.uit_ls,
         (case when par.tekst is null then 0 else ts_rank_cd(p.zoek, par.tq) + similarity(lower(p.naam), lower(par.tekst)) end
          + case when p.uit_ls then -0.4 when coalesce(l.voorraad, false) then 0.2 else 0 end
          + case when coalesce(p.assen, p.geleend) is not null then 0.1 when p.smaakwoorden is not null or p.huisstijl is not null then 0.06 else 0 end
          -- binnen een budget liever een fles die het budget benut dan de allergoedkoopste
          + case when (f->>'prijs_max')::numeric > 0 then 0.15 * least(coalesce(l.prijs, p.catalogusprijs, 0) / (f->>'prijs_max')::numeric, 1) else 0 end)::real as score
  from ws_fles_profiel p
  cross join par
  left join live l on l.id = p.id
  left join live ls on ls.id = p.sample_id and exists (select 1 from ws_ls_producten sp where sp.ls_id = p.sample_id and sp.zichtbaar)
  where not p.is_sample and not p.andere_drank
    and (not p.uit_ls or not (coalesce((f->>'op_voorraad')::boolean, false) or coalesce((f->>'sample')::boolean, false)
                              or coalesce((f->>'aanbieding')::boolean, false) or f->>'nieuw_dagen' is not null))
    and (par.tekst is null or p.zoek @@ par.tq or similarity(lower(p.naam), lower(par.tekst)) > 0.3)
    and (f->>'land'     is null or p.land     ilike '%' || (f->>'land') || '%')
    and (f->>'streek'   is null or p.streek   ilike '%' || (f->>'streek') || '%')
    and (f->>'stokerij' is null or p.stokerij ilike '%' || (f->>'stokerij') || '%' or p.merk ilike '%' || (f->>'stokerij') || '%' or p.naam ilike '%' || (f->>'stokerij') || '%')
    and (f->>'vat'      is null or p.vat      ilike '%' || (f->>'vat') || '%' or p.naam ilike '%' || (f->>'vat') || '%')
    and (f->>'soort'    is null or p.soort    ilike '%' || (f->>'soort') || '%' or p.naam ilike '%' || (f->>'soort') || '%')
    and (f->>'prijs_min' is null or coalesce(l.prijs, p.catalogusprijs) >= (f->>'prijs_min')::numeric)
    and (f->>'prijs_max' is null or coalesce(l.prijs, p.catalogusprijs) <= (f->>'prijs_max')::numeric)
    and (f->>'leeftijd_min' is null or nullif(regexp_replace(coalesce(p.leeftijd,''), '[^0-9]', '', 'g'), '')::int >= (f->>'leeftijd_min')::int)
    and (coalesce((f->>'op_voorraad')::boolean, false) = false or coalesce(l.voorraad, false))
    and (coalesce((f->>'sample')::boolean, false) = false or coalesce(ls.voorraad, false))
    and (f->>'sherry' is null or coalesce(p.sherry, false) = (f->>'sherry')::boolean)
    and (f->>'turf'   is null or coalesce(p.turf, (coalesce(p.assen, p.geleend))[1] >= 3, 'rook' = any(p.smaakwoorden) or p.huisstijl[1] >= 3, false) = (f->>'turf')::boolean)
    and (coalesce((f->>'met_profiel')::boolean, false) = false or coalesce(p.assen, p.geleend) is not null)
    and (coalesce((f->>'aanbieding')::boolean, false) = false or coalesce(l.aanbieding, false))
    and (f->>'nieuw_dagen' is null or p.ls_aangemaakt >= now() - make_interval(days => least((f->>'nieuw_dagen')::int, 365)))
    and (f->>'rook_min' is null or (coalesce(p.assen, p.geleend))[1] >= (f->>'rook_min')::int or (coalesce(p.assen, p.geleend) is null and ((f->>'rook_min')::int <= 4 and 'rook' = any(p.smaakwoorden) or p.huisstijl[1] >= (f->>'rook_min')::int)))
    and (f->>'rook_max' is null or (coalesce(p.assen, p.geleend))[1] <= (f->>'rook_max')::int
         or (coalesce(p.assen, p.geleend) is null and p.huisstijl_rook_max <= (f->>'rook_max')::int and not coalesce('rook' = any(p.smaakwoorden), false)))
    and (f->>'zoet_min' is null or (coalesce(p.assen, p.geleend))[2] >= (f->>'zoet_min')::int or (coalesce(p.assen, p.geleend) is null and ((f->>'zoet_min')::int <= 4 and 'zoet' = any(p.smaakwoorden) or p.huisstijl[2] >= (f->>'zoet_min')::int)))
    and (f->>'fruit_min' is null or (coalesce(p.assen, p.geleend))[3] >= (f->>'fruit_min')::int or (coalesce(p.assen, p.geleend) is null and ((f->>'fruit_min')::int <= 4 and 'fruit' = any(p.smaakwoorden) or p.huisstijl[3] >= (f->>'fruit_min')::int)))
    and (f->>'kruidig_min' is null or (coalesce(p.assen, p.geleend))[4] >= (f->>'kruidig_min')::int or (coalesce(p.assen, p.geleend) is null and ((f->>'kruidig_min')::int <= 4 and 'kruidig' = any(p.smaakwoorden) or p.huisstijl[4] >= (f->>'kruidig_min')::int)))
  order by case when f->>'nieuw_dagen' is not null then p.ls_aangemaakt end desc nulls last,
           score desc, coalesce(l.prijs, p.catalogusprijs) nulls last
  limit least(greatest(coalesce((f->>'limiet')::int, 8), 1), 15)
$$;
revoke all on function public.ws_zoek_flessen(jsonb) from public, anon, authenticated;

-- ===================================================================== opruimen (90 dagen log, 2 dagen tellers)
do $$ begin
  perform cron.unschedule('ws_sommelier_opruimen') where exists (select 1 from cron.job where jobname = 'ws_sommelier_opruimen');
  perform cron.schedule('ws_sommelier_opruimen', '17 3 * * *', $c$
    delete from public.ws_sommelier_log where gemaakt < now() - interval '90 days';
    delete from public.ws_sommelier_teller where venster < now() - interval '2 days';
  $c$);
end $$;
