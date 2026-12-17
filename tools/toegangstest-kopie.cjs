// Toegangstest op een wegwerpkopie, zodat er op de live database niets hoeft te gebeuren.
//   node tools/toegangstest-kopie.cjs <projectref> [migratie.sql …]   (migraties eerst op de kopie uitvoeren)
// 1. leest uit het project alleen de structuur van de ws_-objecten (kolommen, rechten, beleidsregels,
//    functies, triggers); geen enkele rij
// 2. bouwt die na in Docker (postgres:17) en zet in elke tabel één verzonnen rij
// 3. draait tools/toegangstest.sql, plus een proef waarin een tabel expres openstaat
// Nodig: Docker en een ingelogde Supabase CLI (npx supabase login). Ruimt de container zelf op.
// Niet nagebouwd: indexen, verwijzingen tussen tabellen en de edge functions.
const { execFileSync, spawnSync } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
const ref = process.argv[2];
if (!/^[a-z]{20}$/.test(ref || "")) { console.error("Geef het projectref van Supabase mee."); process.exit(2); }
const wortel = path.join(__dirname, ".."), N = "ws-toegang-proef";
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'", id = (s) => '"' + s.replace(/"/g, '""') + '"';

const vraag = `select json_build_object(
'tabs',(select json_agg(json_build_object('t',c.relname,'k',c.relkind::text,'rls',c.relrowsecurity,'def',case when c.relkind='v' then pg_get_viewdef(c.oid) end,'opt',c.reloptions,
 'acl',(select json_agg(json_build_object('r',case when a.grantee=0 then 'public' else a.grantee::regrole::text end,'p',a.privilege_type)) from aclexplode(c.relacl) a where a.grantee=0 or a.grantee::regrole::text in ('anon','authenticated','service_role')),
 'cacl',(select json_agg(json_build_object('c',a.attname,'r',case when x.grantee=0 then 'public' else x.grantee::regrole::text end,'p',x.privilege_type)) from pg_attribute a cross join lateral aclexplode(a.attacl) x where a.attrelid=c.oid and (x.grantee=0 or x.grantee::regrole::text in ('anon','authenticated'))),
 'cols',(select json_agg(json_build_object('n',a.attname,'ty',format_type(a.atttypid,a.atttypmod),'nn',a.attnotnull,'id',a.attidentity::text,'gen',a.attgenerated::text,'d',pg_get_expr(d.adbin,d.adrelid)) order by a.attnum) from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 'con',(select json_agg(json_build_object('n',conname,'t',contype::text,'d',pg_get_constraintdef(oid))) from pg_constraint where conrelid=c.oid and contype in ('p','u','c')),
 'trg',(select json_agg(pg_get_triggerdef(oid)) from pg_trigger where tgrelid=c.oid and not tgisinternal)) order by c.relkind, c.relname)
 from pg_class c where c.relnamespace='public'::regnamespace and c.relname like 'ws%' and c.relkind in ('r','v')),
'fn',(select json_agg(json_build_object('d',pg_get_functiondef(p.oid),'sig',p.oid::regprocedure::text,'anon',has_function_privilege('anon',p.oid,'execute'),'auth',has_function_privilege('authenticated',p.oid,'execute'))) from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'ws%' and p.prokind='f'),
'pol',(select json_agg(p) from pg_policies p where (schemaname='public' and tablename like 'ws%') or (schemaname='storage' and (coalesce(qual,'')||coalesce(with_check,'')) like '%ws-%'))) as j`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wstoegang-"));
const docker = (args, input) => spawnSync("docker", args, { input, encoding: "utf8", maxBuffer: 1e9 });
const psql = (sql, stop = true) => docker(["exec", "-i", N, "psql", "-U", "postgres", "-q", "-X", "-v", "ON_ERROR_STOP=" + (stop ? 1 : 0), "-P", "pager=off", "-At", "-F", " | "], sql);
const moet = (r, wat) => { if (r.status !== 0) throw new Error(wat + ": " + r.stderr.slice(0, 1200)); return r.stdout; };

try {
  const vf = path.join(tmp, "vraag.sql"); fs.writeFileSync(vf, vraag);
  const uit = execFileSync("npx --no-install supabase db query --remote=" + ref + ' --yes -f "' + vf + '"', { cwd: wortel, shell: true, encoding: "utf8", maxBuffer: 1e9, stdio: ["ignore", "pipe", "ignore"] });
  let j = JSON.parse(uit.slice(uit.indexOf("{"))).rows[0].j; if (typeof j === "string") j = JSON.parse(j);
  const tabs = j.tabs.filter((t) => t.k === "r"), views = j.tabs.filter((t) => t.k === "v");

  docker(["rm", "-f", N]); moet(docker(["run", "-d", "--rm", "--name", N, "-e", "POSTGRES_PASSWORD=proef", "postgres:17"]), "docker");
  for (let i = 0; i < 60 && docker(["exec", N, "pg_isready", "-U", "postgres", "-h", "127.0.0.1"]).status !== 0; i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);

  let s = `set check_function_bodies=off;
create role anon; create role authenticated; create role service_role bypassrls;
create schema auth; create schema storage; create schema extensions;
create extension pg_trgm with schema extensions; create extension unaccent with schema extensions; create extension pgcrypto with schema extensions;
alter database postgres set search_path = public, extensions; set search_path = public, extensions;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant usage on schema auth, storage, public, extensions to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to anon, authenticated;
`;
  for (const t of tabs) s += `create table public.${id(t.t)} (` + t.cols.map((c) => id(c.n) + " " + c.ty
    + (c.gen ? ` generated always as (${c.d}) stored` : c.id ? " generated by default as identity" : "") + (c.nn && !c.gen ? " not null" : "")).join(", ") + ");\n";
  // Functies verwijzen soms naar elkaar of naar een view; daarom twee rondes, de tweede moet slagen.
  moet(psql(s), "tabellen");
  const rest = j.fn.map((f) => f.d + ";").join("\n") + "\n" + views.map((v) => `create or replace view public.${id(v.t)} ${v.opt ? "with (" + v.opt.join(",") + ")" : ""} as ${v.def}`).join("\n");
  psql("set check_function_bodies=off;\n" + rest, false); moet(psql("set check_function_bodies=off;\n" + rest), "functies en views");

  // Eén verzonnen rij per tabel, vóór de controles en triggers erop staan.
  const waarde = (c) => /\[\]$/.test(c.ty) ? "'{}'" : /^(bigint|integer|smallint|numeric)/.test(c.ty) ? "1" : { uuid: "gen_random_uuid()", jsonb: "'{}'", boolean: "true", date: "current_date", "timestamp with time zone": "now()", tsvector: "''" }[c.ty] || "'proef'";
  s = "";
  for (const t of tabs) { const c = t.cols.filter((x) => !x.gen); s += `insert into public.${id(t.t)} (${c.map((x) => id(x.n)).join(",")}) values (${c.map((x) => t.t === "ws_instellingen" && x.n === "sleutel" ? "'gtm_id'" : t.t === "ws_instellingen" && x.ty === "text" ? "null" : waarde(x)).join(",")});\n`; }
  s += "insert into storage.objects(bucket_id,name) values ('ws-beelden','1.webp'), ('ws-handleidingen','a.mp4');\n";
  for (const t of tabs) {
    for (const c of t.cols) if (c.d && !c.gen && !c.id) s += `alter table public.${id(t.t)} alter ${id(c.n)} set default ${c.d};\n`;
    for (const c of t.con || []) s += `alter table public.${id(t.t)} add constraint ${id(c.n)} ${c.d}${c.t === "c" && !/NOT VALID$/.test(c.d) ? " not valid" : ""};\n`;
    for (const g of t.trg || []) s += g + ";\n";
    if (t.rls) s += `alter table public.${id(t.t)} enable row level security;\n`;
  }
  for (const t of j.tabs) {
    for (const a of t.acl || []) s += `grant ${a.p} on public.${id(t.t)} to ${a.r};\n`;
    for (const a of t.cacl || []) s += `grant ${a.p} (${id(a.c)}) on public.${id(t.t)} to ${a.r};\n`;
  }
  for (const f of j.fn) { s += `revoke execute on function ${f.sig} from public;\n`; if (f.anon) s += `grant execute on function ${f.sig} to anon;\n`; if (f.auth) s += `grant execute on function ${f.sig} to authenticated;\n`; }
  for (const p of j.pol) s += `create policy ${id(p.policyname)} on ${id(p.schemaname)}.${id(p.tablename)} as ${p.permissive} for ${p.cmd} to ${[].concat(typeof p.roles === "string" ? p.roles.replace(/[{}]/g, "").split(",") : p.roles).join(",")}${p.qual ? ` using (${p.qual})` : ""}${p.with_check ? ` with check (${p.with_check})` : ""};\n`;
  moet(psql("set check_function_bodies=off;\n" + s), "rechten");

  for (const m of process.argv.slice(3)) { moet(psql(fs.readFileSync(m, "utf8")), "migratie " + m); console.log("Op de kopie uitgevoerd: " + m); }

  const test = fs.readFileSync(path.join(__dirname, "toegangstest.sql"), "utf8");
  const rijen = (o) => o.split("\n").filter((r) => / \| /.test(r));
  const uitkomst = rijen(moet(psql(test), "toegangstest"));
  console.log("soort | object | actie | anon | marketing | beheer | beoordelaar | oordeel");
  for (const r of uitkomst) if (!r.startsWith("beleid |")) console.log(r);
  const tel = (l, k) => l.filter((r) => r.endsWith("| " + k)).length;
  console.log(`\nObjecten: ${tabs.length} tabellen, ${views.length} views, ${j.fn.length} functies, ${j.pol.length} beleidsregels`);
  console.log(`Uitkomst: goed ${tel(uitkomst, "goed")} · leeg ${tel(uitkomst, "leeg")} · FOUT ${tel(uitkomst, "FOUT")}`);

  // Slaat de test wel aan? Zet één tabel met handelscijfers expres open voor elke ingelogde gebruiker.
  const lek = rijen(moet(psql("create policy proef_lek on public.ws_ls_orders for select to authenticated using (true);\n" + test), "tegenproef"));
  const gezien = lek.some((r) => /ws_ls_orders \| lezen/.test(r) && r.endsWith("| FOUT"));
  console.log("Tegenproef (orders expres opengezet): " + (gezien ? "gezien door de test" : "NIET GEZIEN"));
  process.exitCode = tel(uitkomst, "FOUT") || !gezien ? 1 : 0;
} catch (e) { console.error("Mislukt:", e.message); process.exitCode = 2; } finally { docker(["rm", "-f", N]); fs.rmSync(tmp, { recursive: true, force: true }); }
