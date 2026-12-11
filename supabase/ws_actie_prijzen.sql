-- Actieprijzen in Lightspeed (9-12-2026).
-- Uitvoeren in Supabase → SQL Editor, NA ws_acties.sql en ws_prijssync_cron.sql. Mag twee keer worden uitgevoerd.
-- Jack kiest per actie een percentage en/of per fles een vaste actieprijs. De Edge Function ws-acties
-- zet die prijs met de doorgestreepte van-prijs op de variant in Lightspeed en zet hem na afloop terug.
-- Alleen de functie schrijft in ws_actie_prijzen; het beheer leest. Geen geheimen in dit bestand.

-- 1. Per actie: prijsactie aan of uit, en het percentage. Per fles: een vaste actieprijs (optioneel).
alter table public.ws_acties add column if not exists prijsactie boolean not null default false;
alter table public.ws_acties add column if not exists prijs_pct numeric;
alter table public.ws_acties drop constraint if exists ws_acties_prijs_pct_check;
alter table public.ws_acties add constraint ws_acties_prijs_pct_check
  check (prijs_pct is null or (prijs_pct > 0 and prijs_pct <= 25));
alter table public.ws_actie_producten add column if not exists actieprijs numeric;
alter table public.ws_actie_producten drop constraint if exists ws_actie_producten_actieprijs_check;
alter table public.ws_actie_producten add constraint ws_actie_producten_actieprijs_check
  check (actieprijs is null or (actieprijs >= 0.5 and actieprijs <= 99999));

-- 2. Wat er per variant in Lightspeed is gezet, en wat er stond. Hiermee gaat de prijs terug.
create table if not exists public.ws_actie_prijzen (
  actie_id uuid not null references public.ws_acties(id) on delete restrict,
  variant_ls_id bigint not null,
  product_id text not null,                -- zoals in ws_actie_producten (nummer op de site)
  product_ls_id bigint not null,           -- nummer in deze winkel (kan via ws_koppeling anders zijn)
  prijs_voor numeric,                      -- priceIncl in Lightspeed vóór de actie
  oud_voor numeric,                        -- oldPriceIncl in Lightspeed vóór de actie
  van_prijs numeric,                       -- laagste prijs van de 30 dagen vóór de begindatum
  actieprijs numeric,
  korting_pct numeric,
  status text not null check (status in ('gezet','terug','afwijking','fout')),
  melding text,
  gezet_op timestamptz,
  terug_op timestamptz,
  bijgewerkt_op timestamptz not null default now(),
  primary key (actie_id, variant_ls_id)
);
create index if not exists ws_actie_prijzen_gezet on public.ws_actie_prijzen (variant_ls_id) where status = 'gezet';

create table if not exists public.ws_actie_prijs_log (
  id bigint generated always as identity primary key,
  actie_id uuid,
  door uuid,
  door_naam text,
  aanleiding text,                         -- beheer, cron, voorbeeld
  uitkomst jsonb,
  ls_antwoord jsonb,
  op timestamptz not null default now()
);

-- 3. Rechten. Bezoekers zien alleen de prijs van flessen in een lopende actie die echt in Lightspeed staat.
alter table public.ws_actie_prijzen enable row level security;
alter table public.ws_actie_prijs_log enable row level security;
drop policy if exists ws_actie_prijzen_publiek on public.ws_actie_prijzen;
drop policy if exists ws_actie_prijzen_beheer on public.ws_actie_prijzen;
create policy ws_actie_prijzen_publiek on public.ws_actie_prijzen for select to anon, authenticated
  using (status = 'gezet' and exists (select 1 from public.ws_acties a where a.id = actie_id and public.ws_actie_loopt(a)));
create policy ws_actie_prijzen_beheer on public.ws_actie_prijzen for select to authenticated using (public.ws_heeft_toegang());
drop policy if exists ws_actie_prijs_log_lezen on public.ws_actie_prijs_log;
create policy ws_actie_prijs_log_lezen on public.ws_actie_prijs_log for select to authenticated using (public.ws_heeft_toegang());

revoke all on public.ws_actie_prijzen, public.ws_actie_prijs_log from anon, authenticated;
grant select (actie_id, product_id, van_prijs, actieprijs, korting_pct, status) on public.ws_actie_prijzen to anon;
grant select on public.ws_actie_prijzen, public.ws_actie_prijs_log to authenticated;
grant select, insert, update on public.ws_actie_prijzen, public.ws_actie_prijs_log to service_role;
grant select, update on public.ws_acties, public.ws_actie_producten to service_role;
grant select on public.ws_ls_varianten, public.ws_ls_prijshistorie, public.ws_koppeling, public.ws_toegang to service_role;
grant update (prijs_incl, prijs_oud_incl) on public.ws_ls_varianten to service_role;
grant insert, update on public.ws_ls_prijshistorie to service_role;

-- Het beheer mag de actieprijs per fles wijzigen (upsert vanuit het actieformulier).
drop policy if exists ws_actie_producten_beheer_wijzigen on public.ws_actie_producten;
create policy ws_actie_producten_beheer_wijzigen on public.ws_actie_producten for update to authenticated
  using (public.ws_heeft_toegang()) with check (public.ws_heeft_toegang());
grant update (actieprijs) on public.ws_actie_producten to authenticated;

-- Wijziging van de actieprijs per fles ook in het logboek.
create or replace function public.ws_actie_logger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'ws_acties' then
    insert into ws_actie_log(actie_id, handeling, rij)
    values (coalesce(new.id, old.id), tg_op, case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end);
  else
    insert into ws_actie_log(actie_id, handeling, rij)
    values (coalesce(new.actie_id, old.actie_id), tg_op || ' product',
            jsonb_build_object('product_id', coalesce(new.product_id, old.product_id),
                               'actieprijs', case when tg_op = 'DELETE' then old.actieprijs else new.actieprijs end));
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function public.ws_actie_logger() from public, anon, authenticated;
drop trigger if exists ws_actie_producten_log on public.ws_actie_producten;
create trigger ws_actie_producten_log after insert or update or delete on public.ws_actie_producten
  for each row execute function public.ws_actie_logger();

-- 4. Geplande taak: elke 15 minuten zet ws-acties acties aan op hun begindatum en terug na afloop.
--    Gebruikt dezelfde Vault-geheimen als de prijssync (ws_cron_url, ws_cron_anon, ws_cron_sleutel);
--    het adres van ws-acties wordt afgeleid van dat van ws-ls-sync. Doet niets zolang er geen
--    prijsactie is: de functie kijkt eerst in de database en belt Lightspeed alleen bij een wijziging.
create or replace function public.ws_cron_acties() returns void
language plpgsql security definer set search_path = '' as $$
declare u text; a text; s text;
begin
  if not exists (select 1 from public.ws_acties where prijsactie and not ingetrokken
                   and tot >= (now() at time zone 'Europe/Amsterdam')::date - 1)
     and not exists (select 1 from public.ws_actie_prijzen where status = 'gezet') then return; end if;
  select replace(decrypted_secret, '/ws-ls-sync', '/ws-acties') into u from vault.decrypted_secrets where name = 'ws_cron_url';
  select decrypted_secret into a from vault.decrypted_secrets where name = 'ws_cron_anon';
  select decrypted_secret into s from vault.decrypted_secrets where name = 'ws_cron_sleutel';
  if u is null or s is null then return; end if;
  perform net.http_post(url := u, body := '{"ronde":true}'::jsonb, timeout_milliseconds := 150000,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || a, 'x-ws-cron', s));
end $$;
revoke all on function public.ws_cron_acties() from public, anon, authenticated;

select cron.unschedule('ws-acties') where exists (select 1 from cron.job where jobname = 'ws-acties');
select cron.schedule('ws-acties', '*/15 * * * *', 'select public.ws_cron_acties()');

-- Tijdelijke tag in Lightspeed per actie (11-12-2026): id en titel van de tag, en per fles de koppeling.
alter table public.ws_acties add column if not exists ls_tag_id bigint;
alter table public.ws_acties add column if not exists ls_tag_titel text;
alter table public.ws_actie_prijzen add column if not exists ls_tag_link bigint;
