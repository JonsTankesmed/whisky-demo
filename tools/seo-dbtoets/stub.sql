-- Wegwerpdatabase: nagebootste Supabase-omgeving voor de proef van ws_seo_auto.sql.
create role anon; create role authenticated; create role service_role;
create schema auth;
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table public.ws_toegang (user_id uuid primary key, naam text, rol text);
create table public.ws_ls_producten (ls_id bigint primary key, titel text, merk text, url text, zichtbaar boolean,
  afbeelding_url text, ls_aangemaakt timestamptz);
create table public.ws_ls_varianten (ls_id bigint primary key, product_ls_id bigint, titel text, prijs_incl numeric,
  voorraad integer, voorraad_bijgehouden boolean);
create table public.ws_antwoorden (vraag_id text primary key, oordeel text, antwoord text, bron text,
  bijgewerkt_door uuid, bijgewerkt_op timestamptz default now(), lijst text, vraag_tekst text, waarde jsonb);
insert into public.ws_toegang values
 ('00000000-0000-0000-0000-00000000000b','John','beheer'),
 ('00000000-0000-0000-0000-00000000000a','Jack','beoordelaar'),
 ('00000000-0000-0000-0000-00000000000c','Dennis','marketing');
insert into public.ws_ls_producten (ls_id, titel, merk, ls_aangemaakt) values
 (1,'Ardbeg 10 Years Old 0,70 ltr 46%','Ardbeg','2026-12-07'),
 (2,'Glenallachie 15 Years Old 0,70 ltr 46%','Glenallachie','2026-12-07'),
 (3,'Oude Fles 12 Years Old 0,70 ltr 40%','Oud','2026-11-01'),
 (4,'Kavalan Solist Fino 58,6% 6 CL Sample','Kavalan','2026-12-08');
