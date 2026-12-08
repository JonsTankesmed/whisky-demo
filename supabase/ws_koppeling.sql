-- Whiskysite: koppeling winkelproduct ↔ kennisbank (op titel en merk).
-- Uitvoeren in Supabase (SQL-editor of migratie). Idempotent: opnieuw draaien kan.
--
-- De kennisbank (smaakprofiel, proefnotities, producenttekst) hangt aan het productnummer van de
-- winkel waar hij uit is opgebouwd. In een andere winkel (de testwinkel) heeft dezelfde fles een
-- ander nummer. Het beheer zoekt de fles dan terug op titel en merk (koppeling.js) en bewaart hier
-- alleen de uitkomst: welk winkelproduct bij welk kennisbanknummer hoort.
-- Producten waarvan het nummer al gelijk is, staan hier niet in: daar valt niets te koppelen.
-- Geen prijzen, voorraad of andere handelsgegevens. Er wordt niets in Lightspeed gewijzigd.

create table if not exists public.ws_koppeling (
  ls_id bigint primary key references public.ws_ls_producten(ls_id) on delete cascade,
  kennis_id text,
  zekerheid text not null,
  score numeric,
  reden text,
  controle_id text,           -- alleen in de testwinkel: het nummer uit veld Data_03, ter controle
  bijgewerkt_op timestamptz not null default now(),
  constraint ws_koppeling_zekerheid_geldig check (zekerheid in ('zeker','twijfel','geen')),
  constraint ws_koppeling_kennis_id_geldig check (kennis_id is null or kennis_id ~ '^[0-9]{1,12}$')
);
create index if not exists ws_koppeling_kennis on public.ws_koppeling (kennis_id) where zekerheid = 'zeker';

alter table public.ws_koppeling enable row level security;
revoke all on public.ws_koppeling from anon, public, authenticated;
grant select on public.ws_koppeling to authenticated;
-- De winkelmand (ws-mand) leest de koppeling met de service-rol. Nieuwe tabellen krijgen dat recht
-- niet altijd vanzelf, dus hier expliciet.
grant select on public.ws_koppeling to service_role;
drop policy if exists ws_koppeling_lezen on public.ws_koppeling;
create policy ws_koppeling_lezen on public.ws_koppeling for select to authenticated
  using (public.ws_heeft_toegang());

-- De hele koppeling in één keer vervangen (alles of niets). Alleen met toegang tot het beheer.
create or replace function public.ws_koppeling_zet(rijen jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.ws_heeft_toegang() then
    raise exception 'geen toegang' using errcode = '42501';
  end if;
  if jsonb_typeof(rijen) is distinct from 'array' or jsonb_array_length(rijen) > 20000 then
    raise exception 'ongeldige invoer' using errcode = '22023';
  end if;
  delete from public.ws_koppeling where true;
  insert into public.ws_koppeling (ls_id, kennis_id, zekerheid, score, reden, controle_id)
  select r.ls_id, r.kennis_id, r.zekerheid, r.score, left(r.reden, 200), left(r.controle_id, 40)
  from jsonb_to_recordset(rijen) as r(ls_id bigint, kennis_id text, zekerheid text, score numeric, reden text, controle_id text)
  where exists (select 1 from public.ws_ls_producten p where p.ls_id = r.ls_id);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.ws_koppeling_zet(jsonb) from anon, public;
grant execute on function public.ws_koppeling_zet(jsonb) to authenticated;
