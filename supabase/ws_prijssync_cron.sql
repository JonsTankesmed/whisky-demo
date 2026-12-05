-- Dagelijkse prijssync (alleen lezen) via pg_cron + pg_net.
-- Elke nacht haalt ws-ls-sync (onderdeel "prijzen") alle varianten op, zodat er per variant per dag
-- een regel in ws_ls_prijshistorie staat (30-dagenregel voor van-prijzen).
-- Herbruikbaar bij de overstap: vul hieronder de projectgegevens in (zie de twee vault-regels).
-- Vereist: extensies pg_cron, pg_net, supabase_vault; edge function ws-ls-sync v9 of later.

-- 1. Logregel: onderdeel 'prijzen' toestaan en vervolgpunt bewaren.
alter table public.ws_ls_sync_log drop constraint if exists ws_ls_sync_log_onderdeel_check;
alter table public.ws_ls_sync_log add constraint ws_ls_sync_log_onderdeel_check
  check (onderdeel in ('catalogus','orders','acties','prijzen'));
alter table public.ws_ls_sync_log add column if not exists vervolg jsonb;

-- 2. Geheimen in de Vault. De cron-sleutel wordt hier willekeurig gemaakt en nergens opgeschreven.
--    ws_cron_url en ws_cron_anon: projecturl en de (publieke) legacy anon-sleutel van DIT project.
--    Die twee vul je eenmalig in met:
--      select vault.create_secret('https://<ref>.supabase.co/functions/v1/ws-ls-sync', 'ws_cron_url');
--      select vault.create_secret('<legacy anon key>', 'ws_cron_anon');
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'ws_cron_sleutel') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'ws_cron_sleutel');
  end if;
end $$;

-- 3. Controle voor de edge function: alleen service_role mag dit aanroepen.
create or replace function public.ws_cron_ok(sleutel text) returns boolean
language sql security definer set search_path = '' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'ws_cron_sleutel' and decrypted_secret = sleutel);
$$;
revoke all on function public.ws_cron_ok(text) from public, anon, authenticated;
grant execute on function public.ws_cron_ok(text) to service_role;

-- 4. Eén stap van de nachtelijke run: overslaan als vandaag al klaar, anders verder of nieuw.
create or replace function public.ws_cron_prijzen() returns void
language plpgsql security definer set search_path = '' as $$
declare
  vandaag date := (now() at time zone 'Europe/Amsterdam')::date;
  l record; body jsonb := '{}'::jsonb;
  u text; a text; s text;
begin
  if exists (select 1 from public.ws_ls_sync_log where onderdeel = 'prijzen' and status = 'ok'
             and (gestart_op at time zone 'Europe/Amsterdam')::date = vandaag) then return; end if;
  -- Vastgelopen run (portie nooit teruggemeld): na 30 minuten afsluiten en opnieuw beginnen.
  update public.ws_ls_sync_log set status = 'fout', klaar_op = now(), melding = 'prijssync vastgelopen'
    where onderdeel = 'prijzen' and status = 'bezig' and vervolg is null and gestart_op < now() - interval '30 minutes';
  select id, vervolg into l from public.ws_ls_sync_log
    where onderdeel = 'prijzen' and status = 'bezig' order by id desc limit 1;
  if found then
    if l.vervolg is null then return; end if;          -- portie loopt nog
    body := jsonb_build_object('log_id', l.id, 'fase', l.vervolg->>'fase', 'pagina', (l.vervolg->>'pagina')::int);
    update public.ws_ls_sync_log set vervolg = null where id = l.id;
  end if;
  select decrypted_secret into u from vault.decrypted_secrets where name = 'ws_cron_url';
  select decrypted_secret into a from vault.decrypted_secrets where name = 'ws_cron_anon';
  select decrypted_secret into s from vault.decrypted_secrets where name = 'ws_cron_sleutel';
  perform net.http_post(url := u, body := body, timeout_milliseconds := 150000,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || a, 'x-ws-cron', s));
end $$;
revoke all on function public.ws_cron_prijzen() from public, anon, authenticated;

-- 5. Planning: elke 5 minuten tussen 01:00 en 02:55 UTC (circa 02:00-03:55 Nederlandse wintertijd).
select cron.unschedule('ws-prijssync') where exists (select 1 from cron.job where jobname = 'ws-prijssync');
select cron.schedule('ws-prijssync', '*/5 1,2 * * *', 'select public.ws_cron_prijzen()');
