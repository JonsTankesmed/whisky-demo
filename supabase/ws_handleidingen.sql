-- Whiskysite: besloten opslag voor de handleidingvideo's (beheer, blad Handleidingen).
-- Uitvoeren in Supabase, na ws_inrichting.sql. Idempotent. Ook nodig in het project van de
-- definitieve site: de bestanden zelf gaan niet mee en moeten daar opnieuw worden geüpload.
--
-- De video's staan NIET in de (publieke) repo. De bucket is niet openbaar: het beheer vraagt na
-- het inloggen een tijdelijke link aan. Wie die link heeft, kan hem tot het verlopen gebruiken.
-- Lezen:    ws_heeft_toegang() (rollen beheer en beoordelaar).
-- Uploaden: alleen beheer. Verwijderen: alleen via het Supabase-dashboard.
-- Anon, marketing en eventuele meekijkers krijgen niets.

begin;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('ws-handleidingen', 'ws-handleidingen', false, 52428800, array['video/mp4','text/vtt'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists ws_handleidingen_lezen on storage.objects;
create policy ws_handleidingen_lezen on storage.objects for select to authenticated
  using (bucket_id = 'ws-handleidingen' and public.ws_heeft_toegang());

drop policy if exists ws_handleidingen_upload on storage.objects;
create policy ws_handleidingen_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'ws-handleidingen' and public.ws_heeft_rol(array['beheer']) and name ~ '^[a-z]\.(mp4|vtt)$');

drop policy if exists ws_handleidingen_vervangen on storage.objects;
create policy ws_handleidingen_vervangen on storage.objects for update to authenticated
  using (bucket_id = 'ws-handleidingen' and public.ws_heeft_rol(array['beheer']))
  with check (bucket_id = 'ws-handleidingen' and public.ws_heeft_rol(array['beheer']) and name ~ '^[a-z]\.(mp4|vtt)$');

commit;
