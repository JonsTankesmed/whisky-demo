# Proef van de database-regels voor automatische SEO-teksten

Draait `supabase/ws_vindbaarheid.sql` en `supabase/ws_seo_auto.sql` in een wegwerpdatabase
(Docker, `postgres:17`) met een nagebootste Supabase-omgeving en loopt dan ruim 40 controles na:
wie een tekst kan goedkeuren (alleen met een expliciet akkoord `seo:"ja"` in het besluit), wat de schrijver wel en niet overschrijft, de noodknop en de rechten.
Raakt geen echt project.

```
docker run -d --name ws-seo-proef -e POSTGRES_PASSWORD=proef postgres:17
docker exec -i ws-seo-proef psql -U postgres -v ON_ERROR_STOP=1 -q < tools/seo-dbtoets/stub.sql
docker exec -i ws-seo-proef psql -U postgres -v ON_ERROR_STOP=1 -q < supabase/ws_vindbaarheid.sql
docker exec -i ws-seo-proef psql -U postgres -v ON_ERROR_STOP=1 -q < supabase/ws_seo_auto.sql
docker exec -i ws-seo-proef psql -U postgres -q < tools/seo-dbtoets/toets.sql
docker rm -f ws-seo-proef
```

Goed als de laatste regel `ALLE TOETSEN GOED` is. De controles op de tekst zelf: `node tools/seotoets.js`.
