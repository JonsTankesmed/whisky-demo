-- Whiskysite: samples aanvinken (9-12-2026).
-- Jack vinkt per fles aan of hij er een sample van wil verkopen, met een prijs. De knop
-- "Zet in Lightspeed" (Edge Function ws-samples) maakt daarna per regel het sampleproduct aan
-- of werkt de prijs bij. Uitvoeren in Supabase > SQL Editor. Mag twee keer worden uitgevoerd.
-- Alleen accounts in ws_toegang kunnen lezen en schrijven (RLS, via ws_heeft_toegang()).
-- Het beheer mag alleen de keuze schrijven (aan, prijs, maat). Wat in Lightspeed staat
-- (sample_ls_id, status) schrijft alleen de Edge Function, met de service-role.
-- Wie en wanneer vult de database zelf in. Elke wijziging komt in ws_samples_log.
-- Geen inkoopprijs, marge of andere handelscijfers; alleen de verkoopprijs van de sample.

create table if not exists public.ws_samples (
  fles_ls_id bigint primary key check (fles_ls_id > 0),   -- product-id van de fles in deze winkel
  fles_titel text check (char_length(fles_titel) <= 200),
  aan boolean not null default false,
  prijs numeric(7,2) check (prijs is null or (prijs >= 0.5 and prijs <= 999)),
  maat_cl smallint not null default 6 check (maat_cl in (3, 6)),
  sample_ls_id bigint,          -- het sampleproduct in Lightspeed (eigen product)
  sample_variant_id bigint,
  ls_prijs numeric(7,2),        -- de prijs die het laatst in Lightspeed is gezet
  status text not null default 'nieuw' check (status in ('nieuw', 'in_lightspeed', 'fout')),
  melding text,
  lightspeed_op timestamptz,
  door uuid,
  door_naam text,
  op timestamptz not null default now()
);
create table if not exists public.ws_samples_log (
  id bigint generated always as identity primary key,
  fles_ls_id bigint not null,
  actie text not null,          -- 'keuze' (beheer) of 'lightspeed' (Edge Function)
  aan boolean,
  prijs numeric(7,2),
  maat_cl smallint,
  ls_status integer,
  ls_antwoord jsonb,
  door uuid,
  door_naam text,
  op timestamptz not null default now()
);
create index if not exists ws_samples_log_fles on public.ws_samples_log (fles_ls_id, op desc);

create or replace function public.ws_samples_stempel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Alleen bij een wijziging van de keuze stempelen en loggen; de Edge Function logt zelf.
  if tg_op = 'INSERT' or new.aan is distinct from old.aan or new.prijs is distinct from old.prijs
     or new.maat_cl is distinct from old.maat_cl then
    if auth.uid() is not null then
      new.door := auth.uid();
      select t.naam into new.door_naam from ws_toegang t where t.user_id = auth.uid();
    end if;
    new.op := now();
    insert into ws_samples_log(fles_ls_id, actie, aan, prijs, maat_cl, door, door_naam)
      values (new.fles_ls_id, 'keuze', new.aan, new.prijs, new.maat_cl, new.door, new.door_naam);
  end if;
  return new;
end $$;
revoke all on function public.ws_samples_stempel() from public, anon, authenticated;

drop trigger if exists ws_samples_stempel on public.ws_samples;
create trigger ws_samples_stempel before insert or update on public.ws_samples
  for each row execute function public.ws_samples_stempel();

alter table public.ws_samples enable row level security;
alter table public.ws_samples_log enable row level security;

drop policy if exists ws_samples_lezen on public.ws_samples;
create policy ws_samples_lezen on public.ws_samples for select to authenticated using (public.ws_heeft_toegang());
drop policy if exists ws_samples_invoegen on public.ws_samples;
create policy ws_samples_invoegen on public.ws_samples for insert to authenticated with check (public.ws_heeft_toegang());
drop policy if exists ws_samples_wijzigen on public.ws_samples;
create policy ws_samples_wijzigen on public.ws_samples for update to authenticated
  using (public.ws_heeft_toegang()) with check (public.ws_heeft_toegang());
-- Geen delete-policy: een sample stoppen is uitvinken, niet verwijderen.
drop policy if exists ws_samples_log_lezen on public.ws_samples_log;
create policy ws_samples_log_lezen on public.ws_samples_log for select to authenticated using (public.ws_heeft_toegang());

revoke all on public.ws_samples, public.ws_samples_log from anon, authenticated;
grant select on public.ws_samples to authenticated;
-- Het beheer mag alleen de keuze schrijven, niet wat er in Lightspeed staat.
grant insert (fles_ls_id, fles_titel, aan, prijs, maat_cl) on public.ws_samples to authenticated;
grant update (fles_titel, aan, prijs, maat_cl) on public.ws_samples to authenticated;
grant select on public.ws_samples_log to authenticated;
-- De Edge Function ws-samples werkt met de service-rol. Niet elk project geeft die rol vanzelf
-- rechten op nieuwe tabellen (whiskysite-test niet), dus expliciet.
grant select, insert, update on public.ws_samples, public.ws_samples_log to service_role;
