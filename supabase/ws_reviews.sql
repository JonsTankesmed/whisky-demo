-- Whiskysite: review van Words of Whisky of WhiskyNotes bij een nieuwe fles.
-- Uitvoeren in Supabase NA ws_vindbaarheid.sql en ws_seo_auto.sql. Idempotent: opnieuw draaien kan.
-- Niet op de echte database uitvoeren zonder akkoord van John, en pas als Jack een schriftelijk
-- akkoord van beide schrijvers heeft (zie Opdracht reviewblok.md).
--
-- Wat dit regelt:
-- 1. ws_reviews: hooguit één rij per fles, met de gevonden kandidaten, het gekozen fragment en het
--    besluit. Dit is de enige plek waar het besluit staat.
-- 2. Niemand leest of schrijft de tabel rechtstreeks. Schrijven kan alleen de edge function ws-review
--    (servicesleutel). Het beheer leest via ws_reviews_beheer(), bezoekers via ws_reviews_publiek():
--    vaste kolommen, alleen geplaatste reviews, nooit wie er beoordeelde.
-- 3. Zolang ws_reviews_publiek() niet bestaat, toont de site niets van het reviewblok.
-- Geen handelscijfers. Er gaat niets naar Lightspeed.

create table if not exists public.ws_reviews (
  fles bigint primary key,
  -- zoeken
  gezocht_op timestamptz,
  zoekterm text check (char_length(zoekterm) <= 200),
  kandidaten jsonb not null default '[]'::jsonb,
  zoekfout text check (char_length(zoekfout) <= 300),
  -- review
  site text, schrijver text,
  artikel_titel text check (char_length(artikel_titel) <= 300),
  link text,
  artikel_datum date,
  botteling text check (char_length(botteling) <= 160),
  andere_uitgave boolean not null default false,
  fragment text check (char_length(fragment) <= 600),
  score text check (char_length(score) <= 12),
  -- besluit
  status text,
  beoordeeld_door uuid, beoordeeld_op timestamptz,
  versie integer not null default 1,
  bijgewerkt_op timestamptz not null default now()
);

alter table public.ws_reviews drop constraint if exists ws_reviews_status_geldig;
alter table public.ws_reviews add constraint ws_reviews_status_geldig
  check (status is null or status in ('voorstel','geplaatst','niet'));
alter table public.ws_reviews drop constraint if exists ws_reviews_kandidaten_geldig;
alter table public.ws_reviews add constraint ws_reviews_kandidaten_geldig
  check (case when jsonb_typeof(kandidaten) = 'array' then jsonb_array_length(kandidaten) <= 5 else false end);
-- Site, schrijver en link horen bij elkaar: alleen deze twee.
alter table public.ws_reviews drop constraint if exists ws_reviews_bron_geldig;
alter table public.ws_reviews add constraint ws_reviews_bron_geldig check (
  (link is null and site is null and schrijver is null)
  or coalesce(site = 'Words of Whisky' and schrijver = 'Thijs Klaverstijn'
      and link ~ '^https://wordsofwhisky\.com/[A-Za-z0-9_-]+/$', false)
  or coalesce(site = 'WhiskyNotes' and schrijver = 'Ruben Luyten'
      and link ~ '^https://www\.whiskynotes\.be/[0-9]{4}/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+/$', false));
alter table public.ws_reviews drop constraint if exists ws_reviews_compleet;
alter table public.ws_reviews add constraint ws_reviews_compleet check (
  status is null or status = 'niet'
  or (link is not null and coalesce(btrim(artikel_titel), '') <> '' and coalesce(btrim(botteling), '') <> ''
      and coalesce(btrim(fragment), '') <> ''));
alter table public.ws_reviews drop constraint if exists ws_reviews_besluit_compleet;
alter table public.ws_reviews add constraint ws_reviews_besluit_compleet check (
  status is distinct from 'geplaatst' or (beoordeeld_door is not null and beoordeeld_op is not null));

-- Elke wijziging krijgt een nieuw versienummer. Wie een besluit neemt, stuurt het nummer mee dat hij
-- zag; zo plaatst niemand een fragment dat intussen door een ander is vervangen.
create or replace function public.ws_reviews_stempel()
returns trigger language plpgsql set search_path = public as $$
begin
  new.versie := old.versie + 1;
  new.bijgewerkt_op := now();
  return new;
end $$;
revoke execute on function public.ws_reviews_stempel() from public, anon, authenticated;
drop trigger if exists ws_reviews_stempel on public.ws_reviews;
create trigger ws_reviews_stempel before update on public.ws_reviews
  for each row execute function public.ws_reviews_stempel();

-- Rechten: expliciet dicht, ook als ws_inrichting.sql eerder leesrecht op alle tabellen gaf.
alter table public.ws_reviews enable row level security;
revoke all on public.ws_reviews from public, anon, authenticated;
grant all on public.ws_reviews to service_role;

-- Voor bezoekers: alleen geplaatst, vaste kolommen.
create or replace function public.ws_reviews_publiek()
returns table (fles bigint, site text, schrijver text, link text, artikel_datum date,
               botteling text, andere_uitgave boolean, fragment text, score text)
language sql stable security definer set search_path = public as $$
  select r.fles, r.site, r.schrijver, r.link, r.artikel_datum, r.botteling, r.andere_uitgave, r.fragment, r.score
  from public.ws_reviews r where r.status = 'geplaatst' order by r.fles
$$;
revoke execute on function public.ws_reviews_publiek() from public;
grant execute on function public.ws_reviews_publiek() to anon, authenticated, service_role;

-- Voor het beheer: per gevraagde fles of hij nieuw is, en de rij. Marketing krijgt een fout.
create or replace function public.ws_reviews_beheer(p_flessen bigint[])
returns table (fles bigint, nieuw boolean, rij jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.ws_heeft_toegang() then raise exception 'geen toegang' using errcode = '42501'; end if;
  if coalesce(array_length(p_flessen, 1), 0) > 500 then
    raise exception 'te veel flessen' using errcode = '22023';
  end if;
  return query
    select p.ls_id, coalesce(p.ls_aangemaakt::date >= public.ws_seo_peildatum(), false),
           to_jsonb(r) - 'beoordeeld_door'
    from public.ws_ls_producten p left join public.ws_reviews r on r.fles = p.ls_id
    where p.ls_id = any(p_flessen);
end $$;
revoke execute on function public.ws_reviews_beheer(bigint[]) from public, anon;
grant execute on function public.ws_reviews_beheer(bigint[]) to authenticated, service_role;
