-- Houdt Jacks Supabase-project (bbchekepfyhudcacmhuk, gratis abonnement) wakker tot het op Pro staat.
-- Uitvoeren in TankeSmed-Web (fbtsezpjutzhvjodexpa), NIET in Jacks project. Mag twee keer worden uitgevoerd.
-- Supabase pauzeert gratis projecten met te weinig databaseverzoeken in 7 dagen; een paar per dag is
-- volgens de documentatie meestal genoeg, maar geen garantie. Alleen Pro sluit een pauze uit.
-- Elke 4 uur twee leesverzoeken op tabellen die de site ook zonder inlog leest (12 per dag).
-- De sleutel hieronder is de publieke sleutel van Jacks project.
-- Vereist: extensies pg_cron en pg_net.
--
-- Weghalen zodra Jack op Pro zit of de site op zijn project draait:
--   select cron.unschedule('ws-wakker-jack');
-- Nakijken (pg_net bewaart antwoorden enkele uren):
--   select id, status_code, error_msg, created from net._http_response order by id desc limit 10;

select cron.unschedule(jobid) from cron.job where jobname = 'ws-wakker-jack';
select cron.schedule('ws-wakker-jack', '25 */4 * * *', $taak$
  select net.http_get(
    url := 'https://bbchekepfyhudcacmhuk.supabase.co/rest/v1/' || t || '?select=*&limit=1',
    headers := jsonb_build_object('apikey', 'sb_publishable_gUF_EkuOdsAfiAxZ34HceA_SUCuEIDf'),
    timeout_milliseconds := 20000)
  from unnest(array['ws_acties', 'ws_beelden']) as t;
$taak$);
