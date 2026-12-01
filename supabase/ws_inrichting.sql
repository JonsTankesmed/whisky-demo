-- Whiskysite: volledige inrichting voor een eigen Supabase-project (Jack / Whiskysite).
-- Gemaakt op 2026-11-30 uit de catalogus van het huidige project (TankeSmed-Web, alleen de ws_-objecten).
-- Idempotent bedoeld voor een LEEG project: draait in één transactie.
-- Verschil met het bronproject: de tabelrechten zijn per rol expliciet toegekend
-- (in het bron hadden anon/authenticated op een aantal ws_ls_-tabellen nog alle tabelrechten,
-- die RLS wel afving). Hier krijgt anon alleen SELECT op de drie publieke tabellen.

begin;

create extension if not exists pgcrypto with schema extensions;

-- ===================================================================== tabellen
create table public.ws_toegang (
  user_id uuid not null,
  naam text not null,
  rol text not null,
  aangemaakt_op timestamp with time zone default now() not null
);
create table public.ws_antwoorden (
  vraag_id text not null,
  oordeel text,
  antwoord text,
  bron text,
  bijgewerkt_door uuid,
  bijgewerkt_op timestamp with time zone default now() not null,
  lijst text default 'hiaten'::text not null,
  vraag_tekst text,
  waarde jsonb
);
create table public.ws_antwoord_log (
  id bigint generated always as identity not null,
  vraag_id text not null,
  oordeel text,
  antwoord text,
  bron text,
  door uuid,
  op timestamp with time zone default now() not null,
  lijst text,
  waarde jsonb
);
create table public.ws_verwerkt (
  vraag_id text not null,
  versie timestamp with time zone not null,
  status text not null,
  notitie text,
  verwerkt_op timestamp with time zone default now() not null
);
create table public.ws_beelden (
  product_id text not null,
  versie timestamp with time zone default now() not null
);
create table public.ws_stappen (
  stap_id text not null,
  gedaan boolean default false not null,
  door uuid,
  door_naam text,
  op timestamp with time zone default now() not null
);
create table public.ws_stappen_log (
  id bigint generated always as identity not null,
  stap_id text not null,
  gedaan boolean not null,
  door uuid,
  door_naam text,
  op timestamp with time zone default now() not null
);
create table public.ws_acties (
  id uuid default gen_random_uuid() not null,
  slug text not null,
  titel text not null,
  regel text,
  knop text,
  code text,
  code_pct numeric,
  code_niet_op_aanbiedingen boolean default true not null,
  voorwaarden text,
  van date not null,
  tot date not null,
  plekken text[] default '{}'::text[] not null,
  selectie text default 'lijst'::text not null,
  regel_filter text,
  beeld_url text,
  beeld_bron text,
  beeld_rechten text,
  markt text default 'ALLE'::text not null,
  ingetrokken boolean default false not null,
  bijgewerkt_door uuid default auth.uid(),
  bijgewerkt_op timestamp with time zone default now() not null
);
create table public.ws_actie_producten (
  actie_id uuid not null,
  product_id text not null,
  toegevoegd_op timestamp with time zone default now() not null
);
create table public.ws_actie_log (
  id bigint generated always as identity not null,
  actie_id uuid,
  handeling text not null,
  rij jsonb,
  door uuid default auth.uid(),
  op timestamp with time zone default now() not null
);
create table public.ws_ls_merken (
  ls_id bigint not null,
  titel text,
  gesynchroniseerd_op timestamp with time zone default now() not null
);
create table public.ws_ls_producten (
  ls_id bigint not null,
  titel text,
  merk text,
  url text,
  zichtbaar boolean,
  beschrijving_kort text,
  afbeelding_url text,
  ls_aangemaakt timestamp with time zone,
  ls_bijgewerkt timestamp with time zone,
  gesynchroniseerd_op timestamp with time zone default now() not null,
  ruwe_data jsonb,
  merk_id bigint
);
create table public.ws_ls_varianten (
  ls_id bigint not null,
  product_ls_id bigint,
  titel text,
  sku text,
  prijs_incl numeric(12,2),
  voorraad integer,
  voorraad_bijgehouden boolean,
  ls_bijgewerkt timestamp with time zone,
  gesynchroniseerd_op timestamp with time zone default now() not null,
  prijs_oud_incl numeric
);
create table public.ws_ls_prijshistorie (
  variant_ls_id bigint not null,
  datum date not null,
  prijs_incl numeric,
  prijs_oud_incl numeric
);
create table public.ws_ls_orders (
  ls_id bigint not null,
  nummer text,
  aangemaakt timestamp with time zone,
  bijgewerkt timestamp with time zone,
  status text,
  betaalstatus text,
  verzendstatus text,
  bedrag_incl numeric(12,2),
  bedrag_excl numeric(12,2),
  korting numeric(12,2),
  kanaal text,
  land text,
  klant_ls_id bigint,
  gesynchroniseerd_op timestamp with time zone default now()
);
create table public.ws_ls_categorieen (
  ls_id bigint not null,
  titel text,
  url text,
  ouder_ls_id bigint,
  diepte integer,
  zichtbaar boolean,
  actiecategorie boolean default false,
  gesynchroniseerd_op timestamp with time zone,
  ruwe_data jsonb
);
create table public.ws_ls_categorie_producten (
  categorie_ls_id bigint not null,
  product_ls_id bigint not null,
  gesynchroniseerd_op timestamp with time zone
);
create table public.ws_ls_kortingen (
  ls_id bigint not null,
  code text,
  titel text,
  soort text,
  waarde numeric,
  actief boolean,
  start_op timestamp with time zone,
  eind_op timestamp with time zone,
  gesynchroniseerd_op timestamp with time zone,
  ruwe_data jsonb
);
create table public.ws_ls_sync_log (
  id bigint generated always as identity not null,
  gestart_op timestamp with time zone default now() not null,
  klaar_op timestamp with time zone,
  soort text not null,
  status text default 'bezig'::text not null,
  producten_bijgewerkt integer default 0,
  varianten_bijgewerkt integer default 0,
  melding text,
  onderdeel text default 'catalogus'::text not null
);
create table public.ws_seo (
  sleutel text not null,
  soort text not null,
  titel text,
  omschrijving text,
  status text default 'concept'::text not null,
  opmerking text,
  voorgesteld_door uuid default auth.uid(),
  voorgesteld_op timestamp with time zone default now() not null,
  beoordeeld_door uuid,
  beoordeeld_op timestamp with time zone
);
create table public.ws_redirects (
  id bigint generated always as identity not null,
  oud_pad text not null,
  nieuw_pad text not null,
  status text default 'concept'::text not null,
  opmerking text,
  door uuid default auth.uid(),
  op timestamp with time zone default now() not null,
  beoordeeld_door uuid,
  beoordeeld_op timestamp with time zone
);
create table public.ws_instellingen (
  sleutel text not null,
  voorstel text,
  actief text,
  voorgesteld_door uuid,
  voorgesteld_op timestamp with time zone,
  actief_gezet_door uuid,
  actief_gezet_op timestamp with time zone
);
create table public.ws_vindbaarheid_log (
  id bigint generated always as identity not null,
  tabel text not null,
  sleutel text not null,
  actie text not null,
  oud jsonb,
  nieuw jsonb,
  door uuid default auth.uid(),
  door_naam text,
  op timestamp with time zone default now() not null
);

-- ===================================================================== sleutels en regels
alter table public.ws_toegang add constraint ws_toegang_pkey PRIMARY KEY (user_id);
alter table public.ws_toegang add constraint ws_toegang_rol_geldig CHECK ((rol = ANY (ARRAY['beheer'::text, 'beoordelaar'::text, 'marketing'::text])));
alter table public.ws_toegang add constraint ws_toegang_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

alter table public.ws_antwoorden add constraint ws_antwoorden_pkey PRIMARY KEY (vraag_id);
alter table public.ws_antwoorden add constraint ws_antwoord_len CHECK (((char_length(COALESCE(antwoord, ''::text)) <= 4000) AND (char_length(COALESCE(bron, ''::text)) <= 1000) AND (char_length(COALESCE(vraag_tekst, ''::text)) <= 4000) AND (char_length(COALESCE(vraag_id, ''::text)) <= 120) AND (pg_column_size(waarde) <= 8000)));
alter table public.ws_antwoorden add constraint ws_antwoorden_bijgewerkt_door_fkey FOREIGN KEY (bijgewerkt_door) REFERENCES auth.users(id);
alter table public.ws_antwoorden add constraint ws_antwoorden_lijst_check CHECK ((lijst = ANY (ARRAY['hiaten'::text, 'beoordelen'::text, 'gidsen'::text])));
alter table public.ws_antwoorden add constraint ws_antwoorden_oordeel_check CHECK ((oordeel = ANY (ARRAY['klopt'::text, 'klopt niet'::text, 'weet niet'::text, 'overslaan'::text, 'akkoord'::text, 'bijgesteld'::text, 'afgekeurd'::text])));

alter table public.ws_antwoord_log add constraint ws_antwoord_log_pkey PRIMARY KEY (id);

alter table public.ws_verwerkt add constraint ws_verwerkt_pkey PRIMARY KEY (vraag_id);
alter table public.ws_verwerkt add constraint ws_verwerkt_notitie_check CHECK ((char_length(COALESCE(notitie, ''::text)) <= 500));
alter table public.ws_verwerkt add constraint ws_verwerkt_status_check CHECK ((status = ANY (ARRAY['gezien'::text, 'verwerkt'::text, 'vraag terug'::text])));
alter table public.ws_verwerkt add constraint ws_verwerkt_vraag_id_fkey FOREIGN KEY (vraag_id) REFERENCES public.ws_antwoorden(vraag_id) ON UPDATE CASCADE ON DELETE CASCADE;

alter table public.ws_beelden add constraint ws_beelden_pkey PRIMARY KEY (product_id);
alter table public.ws_beelden add constraint ws_beelden_product_id_check CHECK ((product_id ~ '^[0-9]+$'::text));

alter table public.ws_stappen add constraint ws_stappen_pkey PRIMARY KEY (stap_id);
alter table public.ws_stappen add constraint ws_stappen_stap_id_check CHECK ((stap_id ~ '^[a-z0-9-]{2,40}$'::text));
alter table public.ws_stappen_log add constraint ws_stappen_log_pkey PRIMARY KEY (id);

alter table public.ws_acties add constraint ws_acties_pkey PRIMARY KEY (id);
alter table public.ws_acties add constraint ws_acties_slug_key UNIQUE (slug);
alter table public.ws_acties add constraint ws_acties_beeld_bron_check CHECK ((char_length(beeld_bron) <= 200));
alter table public.ws_acties add constraint ws_acties_beeld_rechten_check CHECK ((char_length(beeld_rechten) <= 200));
alter table public.ws_acties add constraint ws_acties_beeld_url_check CHECK (((beeld_url IS NULL) OR (beeld_url ~ '^https://'::text)));
alter table public.ws_acties add constraint ws_acties_check CHECK ((tot >= van));
alter table public.ws_acties add constraint ws_acties_code_check CHECK ((code ~ '^[A-Za-z0-9_-]{0,30}$'::text));
alter table public.ws_acties add constraint ws_acties_code_pct_check CHECK (((code_pct IS NULL) OR ((code_pct >= (0)::numeric) AND (code_pct <= (100)::numeric))));
alter table public.ws_acties add constraint ws_acties_knop_check CHECK ((char_length(knop) <= 40));
alter table public.ws_acties add constraint ws_acties_plekken_check CHECK ((plekken <@ ARRAY['balk'::text, 'hoofd'::text, 'tegel'::text, 'label'::text]));
alter table public.ws_acties add constraint ws_acties_regel_check CHECK ((char_length(regel) <= 200));
alter table public.ws_acties add constraint ws_acties_regel_filter_check CHECK ((char_length(regel_filter) <= 1000));
alter table public.ws_acties add constraint ws_acties_selectie_check CHECK ((selectie = ANY (ARRAY['lijst'::text, 'regel'::text, 'alles'::text])));
alter table public.ws_acties add constraint ws_acties_slug_check CHECK ((slug ~ '^[a-z0-9-]{2,60}$'::text));
alter table public.ws_acties add constraint ws_acties_titel_check CHECK (((char_length(titel) >= 2) AND (char_length(titel) <= 80)));
alter table public.ws_acties add constraint ws_acties_voorwaarden_check CHECK ((char_length(voorwaarden) <= 200));

alter table public.ws_actie_producten add constraint ws_actie_producten_pkey PRIMARY KEY (actie_id, product_id);
alter table public.ws_actie_producten add constraint ws_actie_producten_actie_id_fkey FOREIGN KEY (actie_id) REFERENCES public.ws_acties(id) ON DELETE CASCADE;
alter table public.ws_actie_producten add constraint ws_actie_producten_product_id_check CHECK ((product_id ~ '^[0-9]{1,15}$'::text));
alter table public.ws_actie_log add constraint ws_actie_log_pkey PRIMARY KEY (id);

alter table public.ws_ls_merken add constraint ws_ls_merken_pkey PRIMARY KEY (ls_id);
alter table public.ws_ls_producten add constraint ws_ls_producten_pkey PRIMARY KEY (ls_id);
alter table public.ws_ls_varianten add constraint ws_ls_varianten_pkey PRIMARY KEY (ls_id);
alter table public.ws_ls_varianten add constraint ws_ls_varianten_product_ls_id_fkey FOREIGN KEY (product_ls_id) REFERENCES public.ws_ls_producten(ls_id) ON DELETE CASCADE;
alter table public.ws_ls_prijshistorie add constraint ws_ls_prijshistorie_pkey PRIMARY KEY (variant_ls_id, datum);
alter table public.ws_ls_orders add constraint ws_ls_orders_pkey PRIMARY KEY (ls_id);
alter table public.ws_ls_categorieen add constraint ws_ls_categorieen_pkey PRIMARY KEY (ls_id);
alter table public.ws_ls_categorie_producten add constraint ws_ls_categorie_producten_pkey PRIMARY KEY (categorie_ls_id, product_ls_id);
alter table public.ws_ls_kortingen add constraint ws_ls_kortingen_pkey PRIMARY KEY (ls_id);
alter table public.ws_ls_sync_log add constraint ws_ls_sync_log_pkey PRIMARY KEY (id);
alter table public.ws_ls_sync_log add constraint ws_ls_sync_log_onderdeel_check CHECK ((onderdeel = ANY (ARRAY['catalogus'::text, 'orders'::text, 'acties'::text])));
alter table public.ws_ls_sync_log add constraint ws_ls_sync_log_soort_check CHECK ((soort = ANY (ARRAY['volledig'::text, 'incrementeel'::text, 'test'::text])));
alter table public.ws_ls_sync_log add constraint ws_ls_sync_log_status_check CHECK ((status = ANY (ARRAY['bezig'::text, 'ok'::text, 'fout'::text])));

alter table public.ws_seo add constraint ws_seo_pkey PRIMARY KEY (sleutel);
alter table public.ws_seo add constraint ws_seo_omschrijving_check CHECK ((char_length(omschrijving) <= 320));
alter table public.ws_seo add constraint ws_seo_opmerking_check CHECK ((char_length(opmerking) <= 1000));
alter table public.ws_seo add constraint ws_seo_sleutel_check CHECK ((sleutel ~ '^[a-z]+:[A-Za-z0-9._/-]{1,160}$'::text));
alter table public.ws_seo add constraint ws_seo_soort_check CHECK ((soort = ANY (ARRAY['pagina'::text, 'product'::text, 'gids'::text, 'distilleerderij'::text, 'overig'::text])));
alter table public.ws_seo add constraint ws_seo_status_check CHECK ((status = ANY (ARRAY['concept'::text, 'akkoord'::text, 'afgewezen'::text])));
alter table public.ws_seo add constraint ws_seo_titel_check CHECK ((char_length(titel) <= 120));

alter table public.ws_redirects add constraint ws_redirects_pkey PRIMARY KEY (id);
alter table public.ws_redirects add constraint ws_redirects_oud_pad_key UNIQUE (oud_pad);
alter table public.ws_redirects add constraint ws_redirects_check CHECK ((oud_pad <> nieuw_pad));
alter table public.ws_redirects add constraint ws_redirects_nieuw_pad_geldig CHECK (((nieuw_pad ~ '^/(?!/)[^\s\\:]*$'::text) AND (char_length(nieuw_pad) <= 300)));
alter table public.ws_redirects add constraint ws_redirects_oud_pad_geldig CHECK (((oud_pad ~ '^/(?!/)[^\s\\:]*$'::text) AND (char_length(oud_pad) <= 300)));
alter table public.ws_redirects add constraint ws_redirects_opmerking_check CHECK ((char_length(opmerking) <= 1000));
alter table public.ws_redirects add constraint ws_redirects_status_check CHECK ((status = ANY (ARRAY['concept'::text, 'akkoord'::text, 'afgewezen'::text])));

alter table public.ws_instellingen add constraint ws_instellingen_pkey PRIMARY KEY (sleutel);
alter table public.ws_instellingen add constraint ws_instellingen_sleutel_check CHECK ((sleutel = ANY (ARRAY['gtm_id'::text, 'utm_standaard'::text])));
alter table public.ws_instellingen add constraint ws_instellingen_actief_check CHECK ((char_length(actief) <= 500));
alter table public.ws_instellingen add constraint ws_instellingen_voorstel_check CHECK ((char_length(voorstel) <= 500));
alter table public.ws_instellingen add constraint ws_instellingen_check CHECK (((sleutel <> 'gtm_id'::text) OR (voorstel IS NULL) OR (voorstel ~ '^GTM-[A-Z0-9]{4,10}$'::text)));
alter table public.ws_instellingen add constraint ws_instellingen_check1 CHECK (((sleutel <> 'gtm_id'::text) OR (actief IS NULL) OR (actief ~ '^GTM-[A-Z0-9]{4,10}$'::text)));

alter table public.ws_vindbaarheid_log add constraint ws_vindbaarheid_log_pkey PRIMARY KEY (id);

create index ws_ls_orders_aangemaakt on public.ws_ls_orders using btree (aangemaakt desc);
create index ws_ls_varianten_product_ls_id_idx on public.ws_ls_varianten using btree (product_ls_id);

-- ===================================================================== functies
CREATE OR REPLACE FUNCTION public.ws_heeft_toegang()
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.ws_toegang t
                 where t.user_id = auth.uid() and t.rol in ('beheer','beoordelaar'))
$function$;

CREATE OR REPLACE FUNCTION public.ws_heeft_rol(rollen text[])
 RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  select exists (select 1 from public.ws_toegang t
                 where t.user_id = auth.uid() and t.rol = any(rollen))
$function$;

CREATE OR REPLACE FUNCTION public.ws_mijn_rol()
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select t.rol from public.ws_toegang t where t.user_id = auth.uid()
$function$;

CREATE OR REPLACE FUNCTION public.ws_actie_loopt(a public.ws_acties)
 RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  select not a.ingetrokken
     and (now() at time zone 'Europe/Amsterdam')::date between a.van and a.tot
$function$;

CREATE OR REPLACE FUNCTION public.ws_actie_logger()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if tg_table_name = 'ws_acties' then
    insert into ws_actie_log(actie_id, handeling, rij)
    values (coalesce(new.id, old.id), tg_op, case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end);
  else
    insert into ws_actie_log(actie_id, handeling, rij)
    values (coalesce(new.actie_id, old.actie_id), tg_op || ' product',
            jsonb_build_object('product_id', coalesce(new.product_id, old.product_id)));
  end if;
  return coalesce(new, old);
end $function$;

CREATE OR REPLACE FUNCTION public.ws_acties_stempel()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
begin new.bijgewerkt_op := now(); new.bijgewerkt_door := auth.uid(); return new; end $function$;

CREATE OR REPLACE FUNCTION public.ws_log_antwoord()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  new.bijgewerkt_door := auth.uid();
  new.bijgewerkt_op := now();
  insert into public.ws_antwoord_log(vraag_id, lijst, oordeel, antwoord, bron, waarde, door)
  values (new.vraag_id, new.lijst, new.oordeel, new.antwoord, new.bron, new.waarde, auth.uid());
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.ws_stappen_stempel()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  new.door := auth.uid();
  new.op := now();
  select t.naam into new.door_naam from ws_toegang t where t.user_id = auth.uid();
  insert into ws_stappen_log(stap_id, gedaan, door, door_naam) values (new.stap_id, new.gedaan, new.door, new.door_naam);
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.ws_ls_dashboard()
 RETURNS jsonb LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
with o as (
  select *, (aangemaakt at time zone 'Europe/Amsterdam')::date as dag
  from ws_ls_orders
  where coalesce(status,'') not ilike '%cancel%'
), vandaag as (select (now() at time zone 'Europe/Amsterdam')::date as d)
select jsonb_build_object(
  'vandaag', (select jsonb_build_object('orders', count(*), 'omzet', coalesce(sum(bedrag_incl),0)) from o, vandaag where o.dag = vandaag.d),
  'gisteren', (select jsonb_build_object('orders', count(*), 'omzet', coalesce(sum(bedrag_incl),0)) from o, vandaag where o.dag = vandaag.d - 1),
  'd7', (select jsonb_build_object('orders', count(*), 'omzet', coalesce(sum(bedrag_incl),0)) from o, vandaag where o.dag > vandaag.d - 7),
  'd30', (select jsonb_build_object('orders', count(*), 'omzet', coalesce(sum(bedrag_incl),0), 'gem', coalesce(round(avg(bedrag_incl),2),0)) from o, vandaag where o.dag > vandaag.d - 30),
  'per_dag', (select coalesce(jsonb_agg(jsonb_build_object('d', g.d, 'orders', coalesce(x.n,0), 'omzet', coalesce(x.s,0)) order by g.d), '[]'::jsonb)
              from (select generate_series(vandaag.d - 29, vandaag.d, interval '1 day')::date as d from vandaag) g
              left join (select dag, count(*) n, sum(bedrag_incl) s from o group by dag) x on x.dag = g.d),
  'te_verzenden', (select count(*) from o, vandaag where verzendstatus is distinct from 'shipped' and o.dag > vandaag.d - 30),
  'niet_betaald', (select count(*) from o, vandaag where betaalstatus is distinct from 'paid' and o.dag > vandaag.d - 30),
  'orders_totaal', (select count(*) from ws_ls_orders),
  'oudste_order', (select min(aangemaakt) from ws_ls_orders),
  'catalogus', jsonb_build_object(
     'producten', (select count(*) from ws_ls_producten),
     'zichtbaar', (select count(*) from ws_ls_producten where zichtbaar),
     'uitverkocht', (select count(*) from ws_ls_varianten where voorraad_bijgehouden and coalesce(voorraad,0) <= 0)),
  'sync', (select coalesce(jsonb_object_agg(onderdeel, laatst), '{}'::jsonb) from (
     select onderdeel, max(klaar_op) laatst from ws_ls_sync_log where status = 'ok' group by onderdeel) s)
);
$function$;

CREATE OR REPLACE FUNCTION public.ws_feed()
 RETURNS TABLE(id text, item_group_id text, titel text, url text, afbeelding text, merk text, prijs numeric, beschikbaar boolean)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.ws_vb_bewaak()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare r text := public.ws_mijn_rol();
        keurt boolean := r in ('beheer','beoordelaar');
begin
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
end $function$;

CREATE OR REPLACE FUNCTION public.ws_vb_log()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare k text;
begin
  k := coalesce(to_jsonb(new)->>'sleutel', to_jsonb(new)->>'id',
                to_jsonb(old)->>'sleutel', to_jsonb(old)->>'id');
  insert into public.ws_vindbaarheid_log(tabel, sleutel, actie, oud, nieuw, door, door_naam)
  values (tg_table_name, k, lower(tg_op),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end,
          auth.uid(), (select t.naam from public.ws_toegang t where t.user_id = auth.uid()));
  return null;
end $function$;

-- ===================================================================== view
create or replace view public.ws_te_verwerken with (security_invoker=on) as
 SELECT a.vraag_id, a.lijst, a.oordeel, a.antwoord, a.bron, a.vraag_tekst, a.waarde, a.bijgewerkt_op,
    t.naam AS door, v.status AS vorige_status, v.versie AS vorige_versie
   FROM public.ws_antwoorden a
     LEFT JOIN public.ws_verwerkt v ON v.vraag_id = a.vraag_id
     LEFT JOIN public.ws_toegang t ON t.user_id = a.bijgewerkt_door
  WHERE v.vraag_id IS NULL OR a.bijgewerkt_op > v.versie;

-- ===================================================================== triggers
CREATE TRIGGER ws_antwoorden_log BEFORE INSERT OR UPDATE ON public.ws_antwoorden FOR EACH ROW EXECUTE FUNCTION public.ws_log_antwoord();
CREATE TRIGGER ws_stappen_stempel BEFORE INSERT OR UPDATE ON public.ws_stappen FOR EACH ROW EXECUTE FUNCTION public.ws_stappen_stempel();
CREATE TRIGGER ws_acties_stempel BEFORE UPDATE ON public.ws_acties FOR EACH ROW EXECUTE FUNCTION public.ws_acties_stempel();
CREATE TRIGGER ws_acties_log AFTER INSERT OR DELETE OR UPDATE ON public.ws_acties FOR EACH ROW EXECUTE FUNCTION public.ws_actie_logger();
CREATE TRIGGER ws_actie_producten_log AFTER INSERT OR DELETE ON public.ws_actie_producten FOR EACH ROW EXECUTE FUNCTION public.ws_actie_logger();
CREATE TRIGGER ws_seo_bewaak BEFORE INSERT OR UPDATE ON public.ws_seo FOR EACH ROW EXECUTE FUNCTION public.ws_vb_bewaak();
CREATE TRIGGER ws_seo_log AFTER INSERT OR DELETE OR UPDATE ON public.ws_seo FOR EACH ROW EXECUTE FUNCTION public.ws_vb_log();
CREATE TRIGGER ws_redirects_bewaak BEFORE INSERT OR UPDATE ON public.ws_redirects FOR EACH ROW EXECUTE FUNCTION public.ws_vb_bewaak();
CREATE TRIGGER ws_redirects_log AFTER INSERT OR DELETE OR UPDATE ON public.ws_redirects FOR EACH ROW EXECUTE FUNCTION public.ws_vb_log();
CREATE TRIGGER ws_instellingen_bewaak BEFORE INSERT OR UPDATE ON public.ws_instellingen FOR EACH ROW EXECUTE FUNCTION public.ws_vb_bewaak();
CREATE TRIGGER ws_instellingen_log AFTER UPDATE ON public.ws_instellingen FOR EACH ROW EXECUTE FUNCTION public.ws_vb_log();

-- ===================================================================== RLS en regels
do $$ declare t text; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
           where n.nspname='public' and c.relkind='r' and c.relname like 'ws\_%' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

create policy ws_toegang_eigen on public.ws_toegang for select to authenticated using ((user_id = auth.uid()));

create policy ws_antwoorden_lezen on public.ws_antwoorden for select to authenticated using (ws_heeft_toegang());
create policy ws_antwoorden_invoegen on public.ws_antwoorden for insert to authenticated with check (ws_heeft_toegang());
create policy ws_antwoorden_wijzigen on public.ws_antwoorden for update to authenticated using (ws_heeft_toegang()) with check (ws_heeft_toegang());
create policy ws_verwerkt_lezen on public.ws_verwerkt for select to authenticated using (ws_heeft_toegang());

create policy ws_beelden_lezen on public.ws_beelden for select to anon, authenticated using (true);
create policy ws_beelden_invoegen on public.ws_beelden for insert to authenticated with check (ws_heeft_toegang());
create policy ws_beelden_wijzigen on public.ws_beelden for update to authenticated using (ws_heeft_toegang()) with check (ws_heeft_toegang());

create policy ws_stappen_lezen on public.ws_stappen for select to authenticated using (ws_heeft_toegang());
create policy ws_stappen_invoegen on public.ws_stappen for insert to authenticated with check (ws_heeft_toegang());
create policy ws_stappen_wijzigen on public.ws_stappen for update to authenticated using (ws_heeft_toegang()) with check (ws_heeft_toegang());
create policy ws_stappen_log_lezen on public.ws_stappen_log for select to authenticated using (ws_heeft_toegang());

create policy ws_acties_publiek on public.ws_acties for select to anon, authenticated using (ws_actie_loopt(ws_acties.*));
create policy ws_acties_beheer_lezen on public.ws_acties for select to authenticated using (ws_heeft_toegang());
create policy ws_acties_beheer_schrijven on public.ws_acties for insert to authenticated with check (ws_heeft_toegang());
create policy ws_acties_beheer_wijzigen on public.ws_acties for update to authenticated using (ws_heeft_toegang()) with check (ws_heeft_toegang());
create policy ws_actie_producten_publiek on public.ws_actie_producten for select to anon, authenticated
  using ((exists (select 1 from public.ws_acties a where ((a.id = ws_actie_producten.actie_id) and ws_actie_loopt(a.*)))));
create policy ws_actie_producten_beheer_lezen on public.ws_actie_producten for select to authenticated using (ws_heeft_toegang());
create policy ws_actie_producten_beheer_toevoegen on public.ws_actie_producten for insert to authenticated with check (ws_heeft_toegang());
create policy ws_actie_producten_beheer_verwijderen on public.ws_actie_producten for delete to authenticated using (ws_heeft_toegang());
create policy ws_actie_log_lezen on public.ws_actie_log for select to authenticated using (ws_heeft_toegang());

create policy ws_ls_merken_lezen on public.ws_ls_merken for select to authenticated using (ws_heeft_toegang());
create policy ws_ls_producten_lezen on public.ws_ls_producten for select to authenticated using (ws_heeft_toegang());
create policy ws_ls_varianten_lezen on public.ws_ls_varianten for select to authenticated using (ws_heeft_toegang());
create policy ws_ls_prijshistorie_lezen on public.ws_ls_prijshistorie for select to authenticated using (ws_heeft_toegang());
create policy ws_ls_orders_lezen on public.ws_ls_orders for select to authenticated using (ws_heeft_toegang());
create policy ws_ls_categorieen_lezen on public.ws_ls_categorieen for select to authenticated using (ws_heeft_toegang());
create policy ws_ls_categorie_producten_lezen on public.ws_ls_categorie_producten for select to authenticated using (ws_heeft_toegang());
create policy ws_ls_kortingen_lezen on public.ws_ls_kortingen for select to authenticated using (ws_heeft_toegang());
create policy ws_ls_sync_log_lezen on public.ws_ls_sync_log for select to authenticated using (ws_heeft_toegang());

create policy ws_seo_lezen on public.ws_seo for select to authenticated using (ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_seo_invoegen on public.ws_seo for insert to authenticated with check (ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_seo_wijzigen on public.ws_seo for update to authenticated using (ws_heeft_rol(array['beheer','beoordelaar','marketing'])) with check (ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_seo_verwijderen on public.ws_seo for delete to authenticated using (ws_heeft_rol(array['beheer','beoordelaar']));
create policy ws_redirects_lezen on public.ws_redirects for select to authenticated using (ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_redirects_invoegen on public.ws_redirects for insert to authenticated with check (ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_redirects_wijzigen on public.ws_redirects for update to authenticated using (ws_heeft_rol(array['beheer','beoordelaar','marketing'])) with check (ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_redirects_verwijderen on public.ws_redirects for delete to authenticated using (ws_heeft_rol(array['beheer','beoordelaar']));
create policy ws_instellingen_lezen on public.ws_instellingen for select to authenticated using (ws_heeft_rol(array['beheer','beoordelaar','marketing']));
create policy ws_instellingen_wijzigen on public.ws_instellingen for update to authenticated using (ws_heeft_rol(array['beheer','marketing'])) with check (ws_heeft_rol(array['beheer','marketing']));
create policy ws_vindbaarheid_log_lezen on public.ws_vindbaarheid_log for select to authenticated using (ws_heeft_rol(array['beheer','beoordelaar','marketing']));

-- ===================================================================== tabelrechten (expliciet)
do $$ declare t text; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
           where n.nspname='public' and c.relkind in ('r','v') and c.relname like 'ws\_%' loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant select on public.ws_acties, public.ws_actie_producten, public.ws_beelden to anon;
grant select on all tables in schema public to authenticated;   -- RLS bepaalt welke rijen
revoke select on public.ws_te_verwerken from authenticated;      -- alleen service_role (tools/)
grant insert, update on public.ws_antwoorden, public.ws_beelden, public.ws_stappen, public.ws_acties to authenticated;
grant insert, delete on public.ws_actie_producten to authenticated;
grant insert, update, delete on public.ws_seo, public.ws_redirects to authenticated;
grant update on public.ws_instellingen to authenticated;

-- ===================================================================== functierechten
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.ws_actie_loopt(public.ws_acties) to anon, authenticated;
grant execute on function public.ws_heeft_toegang(), public.ws_heeft_rol(text[]),
                          public.ws_ls_dashboard(), public.ws_feed() to authenticated;
grant execute on all functions in schema public to service_role;
-- Nieuwe functies niet automatisch openzetten voor anon/authenticated.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ===================================================================== vaste instellingen
-- De bewakingstrigger weigert inserts zonder rol; voor de vaste rijen even uit.
alter table public.ws_instellingen disable trigger ws_instellingen_bewaak;
insert into public.ws_instellingen(sleutel) values ('gtm_id'), ('utm_standaard')
  on conflict do nothing;
alter table public.ws_instellingen enable trigger ws_instellingen_bewaak;

-- ===================================================================== opslag (productbeelden)
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('ws-beelden', 'ws-beelden', true, 5242880, array['image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy ws_beelden_lezen_beheer on storage.objects for select to authenticated
  using (((bucket_id = 'ws-beelden'::text) and public.ws_heeft_toegang()));
create policy ws_beelden_upload on storage.objects for insert to authenticated
  with check (((bucket_id = 'ws-beelden'::text) and public.ws_heeft_toegang() and (name ~ '^[0-9]+\.webp$'::text)));
create policy ws_beelden_vervangen on storage.objects for update to authenticated
  using (((bucket_id = 'ws-beelden'::text) and public.ws_heeft_toegang()))
  with check (((bucket_id = 'ws-beelden'::text) and public.ws_heeft_toegang() and (name ~ '^[0-9]+\.webp$'::text)));

commit;
