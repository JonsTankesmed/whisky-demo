# Toetsen en proefsite van het reviewblok

Niets hiervan raakt een echt project. De artikelen in `nep.mjs` zijn verzonnen testzinnen.

**Zelf bekijken** (nagebootste opslag, je bent vanzelf ingelogd als beoordelaar):

```
node tools/reviewtoets/proefsite.mjs
```

Open http://localhost:8775/#/admin/nieuw. Met `--echt` zoekt en leest hij echt op Words of Whisky en
WhiskyNotes; opslaan blijft op deze computer en is weg na het stoppen. Als bezoeker kijken: `/?bezoeker`
in een privévenster.

**Toetsen**

```
node tools/reviewtoets/functietoets.mjs        (met --echt ook drie openbare artikelen en twee zoekvragen)
node tools/reviewtoets/browsertoets.cjs        (Playwright uit tools/video)
```

Databaseregels, in een wegwerpdatabase (Docker, Git Bash):

```
export MSYS_NO_PATHCONV=1
docker run -d --rm --name ws-review-proef -e POSTGRES_PASSWORD=proef postgres:17
docker exec ws-review-proef mkdir -p /werk
docker cp supabase/ws_reviews.sql ws-review-proef:/werk/ws_reviews.sql
for f in tools/seo-dbtoets/stub.sql supabase/ws_vindbaarheid.sql supabase/ws_seo_auto.sql supabase/ws_reviews.sql tools/reviewtoets/db-toets.sql; do
  docker exec -i ws-review-proef psql -U postgres -v ON_ERROR_STOP=1 -q < $f || break; done
docker rm -f ws-review-proef
```

Niet getoetst: `index.ts` in Supabase zelf (inlog, rollen en opslag via de echte koppeling). Dat kan pas op
whiskysite-test.
