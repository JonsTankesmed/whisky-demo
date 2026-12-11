-- Whiskysite: bestellingen ouder dan 90 dagen elke nacht opruimen (11-12-2026).
-- Uitvoeren in Supabase > SQL Editor. Mag twee keer worden uitgevoerd.
--
-- ws-ls-sync ruimt dezelfde rijen op, maar alleen als er een orders-sync draait. Deze taak
-- doet het elke nacht om 03:40 UTC, ook als er geen sync is. Zelfde grens als ORDER_DAGEN = 90
-- in supabase/functions/ws-ls-sync/index.ts. Vereist de extensie pg_cron.

create or replace function public.ws_orders_opruimen()
 returns integer language plpgsql security definer set search_path to 'public'
as $$
declare n integer;
begin
  delete from public.ws_ls_orders where aangemaakt < now() - interval '90 days';
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.ws_orders_opruimen() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname = 'ws-orders-opruimen';
select cron.schedule('ws-orders-opruimen', '40 3 * * *', 'select public.ws_orders_opruimen()');
