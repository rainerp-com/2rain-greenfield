#!/usr/bin/env node
// LIST-SEARCH slice 0 measurement harness (docs/design-notes/LIST-SEARCH.md section 3.7, N2/N5/N6/N8/N9).
//
// Not part of any CI shard and not in a package.json test chain. Temporary DDL lives only in a
// disposable container; nothing here touches db/migrations or product code.
//
//   node --experimental-strip-types scripts/perf/list-search-0.mjs all --out <dir>
//   commands: up | load | m1 | m3 | m4 | m5 | report | down | all
//
// Everything is measured as role north_star_module_runtime (LOGIN, NOBYPASSRLS, not the table owner)
// on tables with FORCE ROW LEVEL SECURITY, in the repository's pinned PostgreSQL image.
import { spawnSync, spawn } from 'node:child_process';
import console from 'node:console';
import process from 'node:process';
import { setTimeout } from 'node:timers';
import { URL } from 'node:url';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

const IMAGE =
  'postgres@sha256:57c72fd2a128e416c7fcc499958864df5301e940bca0a56f58fddf30ffc07777';
const NAME = 'list-search-0-pg';
const args = process.argv.slice(2);
const cmd = args[0] ?? 'all';
const opt = (k, d) => {
  const a = args.find((x) => x.startsWith(`--${k}=`));
  return a ? a.slice(k.length + 3) : d;
};
const OUT = opt('out', './tmp/list-search-0');
const ROWS = Number(opt('rows', '100000'));
const OTHER_TENANTS = 99;
const OTHER_ROWS = 1000;
const REPS = Number(opt('reps', '25'));
mkdirSync(OUT, { recursive: true });
const RESULTS = join(OUT, 'results.json');
const results = existsSync(RESULTS)
  ? JSON.parse(readFileSync(RESULTS, 'utf8'))
  : {};
const save = () => writeFileSync(RESULTS, JSON.stringify(results, null, 1));

const T0 = '00000000-0000-4000-8000-000000000000';
const ENV = '11111111-1111-4111-8111-111111111111';
const CO_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CO_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

// ---------------------------------------------------------------- docker / psql plumbing
function sh(argv, input) {
  const r = spawnSync(argv[0], argv.slice(1), {
    input,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
  });
  if (r.status !== 0)
    throw new Error(
      `${argv.join(' ')}\n${r.stderr}\n${r.stdout.slice(0, 500)}`,
    );
  return r.stdout;
}
function psql(user, db, sql, extra = []) {
  return sh(
    [
      'docker',
      'exec',
      '-i',
      NAME,
      'psql',
      '-X',
      '-q',
      '-At',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      user,
      '-d',
      db,
      ...extra,
      '-f',
      '-',
    ],
    sql,
  );
}
const su = (sql, db = 'postgres') => psql('postgres', db, sql);
const rt = (sql, db = 'postgres') =>
  psql(
    'north_star_module_runtime',
    db,
    `SET north_star.tenant_id='${T0}'; SET north_star.environment_id='${ENV}';\n${sql}`,
  );
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor((s.length - 1) / 2)];
};
const p95 = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)];
};
const r1 = (x) => Math.round(x * 10) / 10;

/** Time one statement REPS+1 times in a single session (first run discarded). Returns ms samples. */
function timed(
  sql,
  reps = REPS,
  db = 'postgres',
  user = 'north_star_module_runtime',
  setup = '',
) {
  const pre =
    (user === 'postgres'
      ? ''
      : `SET north_star.tenant_id='${T0}'; SET north_star.environment_id='${ENV}';\n`) +
    setup;
  let body = `${pre}\\timing on\n\\o /dev/null\n`;
  for (let i = 0; i <= reps; i++) body += `${sql};\n`;
  const out = sh(
    [
      'docker',
      'exec',
      '-i',
      NAME,
      'psql',
      '-X',
      '-q',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      user,
      '-d',
      db,
      '-f',
      '-',
    ],
    body,
  );
  const t = [...out.matchAll(/Time: ([0-9.]+) ms/g)].map((m) => Number(m[1]));
  if (t.length !== reps + 1)
    throw new Error(`timing parse: got ${t.length} of ${reps + 1}`);
  return t.slice(1);
}
const stat = (t) => ({
  median: r1(median(t)),
  p95: r1(p95(t)),
  min: r1(Math.min(...t)),
  max: r1(Math.max(...t)),
  n: t.length,
});
const explain = (sql, db = 'postgres') =>
  rt(`EXPLAIN (ANALYZE, BUFFERS) ${sql}`, db).trim();
const explainJson = (sql) => rt(`EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`).trim();

// ---------------------------------------------------------------- SQL building blocks
async function foldSql() {
  const m =
    await import('../../packages/canonical-model/src/unicode-case-fold.ts');
  const lit = (v) => `'${v.replaceAll("'", "''")}'::text`;
  let f = `translate(value, ${lit(m.UNICODE_CASE_FOLD_SIMPLE_SOURCES)}, ${lit(m.UNICODE_CASE_FOLD_SIMPLE_TARGETS)})`;
  for (const [s, t] of m.UNICODE_CASE_FOLD_EXPANSIONS)
    f = `replace(${f}, ${lit(s)}, ${lit(t)})`;
  return `SELECT ${f}`;
}
function accentMap() {
  let from = '',
    to = '';
  for (let cp = 0xe0; cp <= 0x17f; cp++) {
    const ch = String.fromCodePoint(cp);
    if (ch.toLowerCase() !== ch) continue;
    let base = ch.normalize('NFD')[0];
    const special = { ø: 'o', đ: 'd', ħ: 'h', ł: 'l', ŧ: 't', ı: 'i', ŀ: 'l' };
    if (special[ch]) base = special[ch];
    if (/^[a-z]$/.test(base) && base !== ch) {
      from += ch;
      to += base;
    }
  }
  return [from, to];
}
// Section 3.4 explicit removal ranges (first range starts at U+0001: a regex cannot hold U+0000).
const REMOVE =
  '[\\u0001-\\u002f\\u003a-\\u0040\\u005b-\\u0060\\u007b-\\u00bf\\u00d7\\u00f7\\u2000-\\u206f\\u2e00-\\u2e7f\\u3000-\\u303f\\ue000-\\uf8ff\\ufe10-\\ufe6f\\uff00-\\uff0f\\uff1a-\\uff20\\uff3b-\\uff40\\uff5b-\\uff65]';

async function functionsSql() {
  const [from, to] = accentMap();
  return `
CREATE FUNCTION north_star_module.nsm_unicode_case_fold_v1(value text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $f$${await foldSql()}$f$;
CREATE FUNCTION north_star_module.nsm_search_key_v1(value text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $f$
  SELECT regexp_replace(translate(north_star_module.nsm_unicode_case_fold_v1(value), '${from}', '${to}')::text COLLATE "C",
    '${REMOVE}', '', 'g') $f$;
CREATE FUNCTION north_star_module.nsm_search_key_slots_v1(k text, tags text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $f$
  SELECT coalesce(string_agg(m[1], ''), '') FROM regexp_matches(k, E'(\\x1e[' || tags || E']\\x1f[^\\x1e]*)', 'g') m $f$;
GRANT EXECUTE ON FUNCTION north_star_module.nsm_unicode_case_fold_v1(text), north_star_module.nsm_search_key_v1(text),
  north_star_module.nsm_search_key_slots_v1(text,text) TO north_star_module_runtime;`;
}
const tagChar = (n) => `chr(${57344 + n})`;
/** Segment expression (N2: a segment is emitted only when the source is non-empty). */
function segment(col, n, naive = false) {
  const v = `north_star_module.nsm_search_key_v1(left(${col}, 500))`;
  if (naive)
    return `E'\\x1e' || ${tagChar(n)} || E'\\x1f' || coalesce(${v}, '')`;
  return `CASE WHEN nullif(${col}, '') IS NOT NULL THEN E'\\x1e' || ${tagChar(n)} || E'\\x1f' || ${v} ELSE '' END`;
}
const keyExpr = (cols, naive = false) =>
  `${cols.map(([c, n]) => segment(c, n, naive)).join(' || ')} || E'\\x1e'`;

const CUST_COLS = [
  'name',
  'code',
  'first_name',
  'last_name',
  'phone',
  'email',
  'address_line',
  'city',
  'notes',
  'ref1',
  'ref2',
  'serial',
];
const FOREIGN = 200;
function rls(table) {
  return `ALTER TABLE north_star_module.${table} OWNER TO nsm_owner;
ALTER TABLE north_star_module.${table} ENABLE ROW LEVEL SECURITY;
ALTER TABLE north_star_module.${table} FORCE ROW LEVEL SECURITY;
CREATE POLICY p ON north_star_module.${table} FOR ALL TO north_star_module_runtime
  USING (tenant_id = north_star_internal.trusted_tenant_id() AND environment_id = north_star_internal.trusted_environment_id())
  WITH CHECK (tenant_id = north_star_internal.trusted_tenant_id() AND environment_id = north_star_internal.trusted_environment_id());
GRANT SELECT, INSERT, UPDATE ON north_star_module.${table} TO north_star_module_runtime;`;
}
const FIRST =
  'john jonathan anna maria peter paul mark luke sarah emma olivia liam noah james robert michael william david richard joseph thomas charles daniel matthew anthony donald steven kevin brian george edward ronald timothy jason jeffrey ryan jacob gary nicholas eric jonas stephen larry justin scott brandon benjamin samuel gregory frank alexander raymond patrick jack dennis jerry tyler aaron henry douglas adam nathan zachary kyle walter harold carl arthur gerald lawrence roger albert joe juan'.split(
    ' ',
  );
const LAST =
  'smith johnson williams brown jones garcia miller davis rodriguez martinez hernandez lopez gonzalez wilson anderson thomas taylor moore jackson martin lee perez thompson white harris sanchez clark ramirez lewis robinson walker young allen king wright scott torres nguyen hill flores green adams nelson baker hall rivera campbell mitchell carter roberts gomez phillips evans turner diaz parker cruz edwards collins reyes stewart morris morales murphy cook rogers gutierrez ortiz morgan cooper peterson bailey reed kelly howard ramos kim cox ward richardson watson brooks chavez wood james bennett gray mendoza ruiz hughes price alvarez castillo sanders patel myers long ross foster mullerschmidt'.split(
    ' ',
  );
const CITIES =
  'springfield harbor riverton lakeside fairview georgetown clinton franklin greenville bristol madison salem arlington ashland oxford milton dover hudson kingston jackson cleveland dayton auburn centerville manchester clayton burlington newport winchester lexington milford chester marion oakland vienna lisbon athens paris berlin madrid rome'.split(
    ' ',
  );
const NOTEW =
  'delivery contact paid late invoice account referred warehouse gate access dock call before arrival fragile pallet urgent weekend credit hold terms net thirty review renewal contract seasonal discount special handling forklift crane lift rented returned deposit damaged inspection quarterly annual supplier preferred rental overdue balance statement shipping address change confirmed pending approved'.split(
    ' ',
  );
const GREEK = [
  'γιωργος',
  'νικολαος',
  'ελενη',
  'μαρια',
  'δημητρης',
  'κωνσταντινος',
  'αναστασια',
  'παπαδοπουλος',
  'αλεξανδρος',
  'ιωαννης',
];
const CYR = [
  'иванов',
  'смирнов',
  'кузнецов',
  'попов',
  'васильев',
  'петров',
  'соколов',
  'михайлов',
  'новиков',
  'федоров',
];
const arr = (a) => `array[${a.map((x) => `'${x}'`).join(',')}]::text[]`;

/** Data generator shared by every customer-shaped table (deterministic ids; setseed for the values). */
function custInsert(table, n0, others, otherRows) {
  return `SELECT setseed(0.42);
WITH w AS (SELECT ${arr(FIRST)} AS fn, ${arr(LAST)} AS ln, ${arr(CITIES)} AS ci, ${arr(NOTEW)} AS nw, ${arr(GREEK)} AS gr, ${arr(CYR)} AS cy),
tn AS (SELECT '${T0}'::uuid AS tid, ${n0} AS n UNION ALL SELECT md5('t' || g)::uuid, ${otherRows} FROM generate_series(1, ${others}) g),
g AS (SELECT tn.tid, s.i, random() AS r1, random() AS r2, random() AS r3, random() AS r4, random() AS r5, random() AS r6, random() AS r7, random() AS r8, random() AS r9 FROM tn, LATERAL generate_series(1, tn.n) s(i)),
v AS (SELECT g.*, w.*,
  CASE WHEN g.r1 < 0.01 THEN w.gr[1 + floor(g.r2 * 10)::int] WHEN g.r1 < 0.02 THEN w.cy[1 + floor(g.r2 * 10)::int] ELSE w.fn[1 + floor(g.r2 * array_length(w.fn, 1))::int] END AS f,
  CASE WHEN g.r1 < 0.01 THEN w.gr[1 + floor(g.r3 * 10)::int] WHEN g.r1 < 0.02 THEN w.cy[1 + floor(g.r3 * 10)::int] ELSE w.ln[1 + floor(g.r3 * array_length(w.ln, 1))::int] END AS l
  FROM g, w)
INSERT INTO north_star_module.${table} (tenant_id, environment_id, id, company_id, name, code, first_name, last_name, phone, email, address_line, city, notes, ref1, ref2, serial)
SELECT v.tid, '${ENV}', md5('c' || v.tid || v.i)::uuid, CASE WHEN v.r9 < 0.5 THEN '${CO_A}'::uuid ELSE '${CO_B}'::uuid END,
  CASE WHEN v.r4 < 0.3 THEN initcap(v.l) || ' ' || initcap(v.ci[1 + floor(v.r5 * array_length(v.ci, 1))::int]) || ' Trading Co' ELSE initcap(v.f) || ' ' || initcap(v.l) END,
  'C-' || lpad(v.i::text, 6, '0'),
  initcap(v.f), initcap(v.l),
  '+1 (555) ' || lpad((floor(v.r6 * 1000))::int::text, 3, '0') || '-' || lpad((floor(v.r7 * 10000))::int::text, 4, '0'),
  v.f || '.' || v.l || (v.i % 97) || '@example.com',
  (floor(v.r8 * 9000) + 1)::int || ' ' || initcap(v.ln[1 + floor(v.r6 * array_length(v.ln, 1))::int]) || ' Street',
  initcap(v.ci[1 + floor(v.r5 * array_length(v.ci, 1))::int]),
  CASE WHEN v.r4 < 0.05 THEN (SELECT string_agg(x.w, ' ') FROM (SELECT v.nw[1 + floor(random() * array_length(v.nw, 1))::int] AS w FROM generate_series(1, 70 + (v.i % 3))) x)
       WHEN v.r4 < 0.35 THEN NULL
       ELSE (SELECT string_agg(x.w, ' ') FROM (SELECT v.nw[1 + floor(random() * array_length(v.nw, 1))::int] AS w FROM generate_series(1, 2 + (v.i % 5))) x) END,
  CASE WHEN v.r7 < 0.5 THEN NULL ELSE 'R' || (v.i * 7 % 100000) END,
  CASE WHEN v.r8 < 0.8 THEN NULL ELSE 'X-' || (v.i % 5000) END,
  CASE WHEN v.r9 < 0.7 THEN NULL ELSE 'SN' || md5(v.i::text || 'z')::text END
FROM v;`;
}
function plantSql(table) {
  // 20 rows in tenant T0 carry rare tokens in three different fields (N8, M1 20-match).
  return `UPDATE north_star_module.${table} t SET notes = 'zephyrquill ' || coalesce(t.notes, ''), ref1 = 'harborline', serial = 'tangleroot'
  WHERE (tenant_id, id) IN (SELECT tenant_id, id FROM north_star_module.${table} WHERE tenant_id = '${T0}' ORDER BY md5(id::text) LIMIT 20);`;
}

// ---------------------------------------------------------------- phases
async function up() {
  try {
    sh(['docker', 'rm', '-f', NAME]);
  } catch {
    /* none */
  }
  sh([
    'docker',
    'run',
    '-d',
    '--name',
    NAME,
    '--shm-size=1g',
    '-e',
    'POSTGRES_PASSWORD=pw',
    '-e',
    'POSTGRES_INITDB_ARGS=--no-sync',
    IMAGE,
    '-c',
    'fsync=off',
    '-c',
    'synchronous_commit=off',
    '-c',
    'shared_buffers=512MB',
    '-c',
    'max_wal_size=4GB',
    '-c',
    'track_io_timing=on',
  ]);
  for (let i = 0; i < 60; i++) {
    try {
      su('SELECT 1');
      break;
    } catch {
      sh(['sleep', '1']);
    }
  }
  su('SELECT 1'); // second check: the entrypoint restarts the server once
  sh(['sleep', '3']);
  su('SELECT 1');
  results.env = {
    image: IMAGE,
    version: su('SHOW server_version').trim(),
    datcollate: su(
      `SELECT datcollate || ' / ' || datctype || ' / ' || datlocprovider::text FROM pg_database WHERE datname='postgres'`,
    ).trim(),
    encoding: su('SHOW server_encoding').trim(),
    shared_buffers: su('SHOW shared_buffers').trim(),
    nproc: sh(['nproc']).trim(),
    mem: sh(['bash', '-c', 'free -m | awk \'NR==2{print $2" MiB"}\'']).trim(),
    rows: ROWS,
    otherTenants: OTHER_TENANTS,
    otherRows: OTHER_ROWS,
    reps: REPS,
  };
  save();
}

async function load() {
  const t0 = performance.now();
  const resume = opt('resume', '') === '1'; // cust already loaded; redo the rest
  if (!resume)
    su(`
CREATE ROLE nsm_owner NOLOGIN;
CREATE ROLE north_star_module_runtime LOGIN NOSUPERUSER NOBYPASSRLS;
CREATE SCHEMA north_star_internal; CREATE SCHEMA north_star_module AUTHORIZATION nsm_owner;
CREATE FUNCTION north_star_internal.trusted_tenant_id() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE SET search_path = pg_catalog
  AS $$ SELECT nullif(current_setting('north_star.tenant_id', true), '')::uuid $$;
CREATE FUNCTION north_star_internal.trusted_environment_id() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE SET search_path = pg_catalog
  AS $$ SELECT nullif(current_setting('north_star.environment_id', true), '')::uuid $$;
GRANT USAGE ON SCHEMA north_star_internal, north_star_module TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id() TO north_star_module_runtime;
CREATE EXTENSION pg_trgm SCHEMA north_star_module;
CREATE EXTENSION fuzzystrmatch SCHEMA north_star_module;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA north_star_module TO north_star_module_runtime;
${await functionsSql()}`);

  const base = `tenant_id uuid NOT NULL, environment_id uuid NOT NULL, id uuid NOT NULL, company_id uuid NOT NULL, archived_at timestamptz,
    name text, code text, first_name text, last_name text, phone text, email text, address_line text, city text, notes text, ref1 text, ref2 text, serial text`;
  const cols12 = CUST_COLS.map((c, i) => [c, i]);
  // cust: base layout, empty segments suppressed (the design after N2). cust_f: same plus FOREIGN other-tenant segments
  // (suppressed). cust_n: naive markers for every foreign segment (the pre-N2 shape), to show the size of what N2 removes.
  const foreignCols = Array.from(
    { length: FOREIGN },
    (_, i) => `x${i} text`,
  ).join(', ');
  const foreignRef = Array.from({ length: FOREIGN }, (_, i) => [
    `x${i}`,
    100 + i,
  ]);
  if (!resume)
    su(`
CREATE TABLE north_star_module.cust (${base}, nsm_search_key text COLLATE "C" GENERATED ALWAYS AS (${keyExpr(cols12)}) STORED, PRIMARY KEY (tenant_id, environment_id, id));
CREATE TABLE north_star_module.cust_f (${base}, ${foreignCols}, nsm_search_key text COLLATE "C" GENERATED ALWAYS AS (${keyExpr([...cols12, ...foreignRef])}) STORED, PRIMARY KEY (tenant_id, environment_id, id));
CREATE TABLE north_star_module.cust_n (${base}, ${foreignCols}, nsm_search_key text COLLATE "C" GENERATED ALWAYS AS (${keyExpr([...cols12, ...foreignRef], true)}) STORED, PRIMARY KEY (tenant_id, environment_id, id));
`);
  results.load = {};
  for (const t of ['cust', 'cust_f', 'cust_n']) {
    if (t === 'cust' && resume) continue;
    const s = performance.now();
    // The variants copy cust's base columns (T0 in full, 4% of the other tenants) so only the key expression differs.
    if (t === 'cust')
      su(custInsert(t, ROWS, OTHER_TENANTS, OTHER_ROWS) + plantSql(t));
    else
      su(`TRUNCATE north_star_module.${t}; INSERT INTO north_star_module.${t} (tenant_id, environment_id, id, company_id, archived_at, name, code, first_name, last_name, phone, email, address_line, city, notes, ref1, ref2, serial)
      SELECT tenant_id, environment_id, id, company_id, archived_at, name, code, first_name, last_name, phone, email, address_line, city, notes, ref1, ref2, serial FROM north_star_module.cust WHERE tenant_id = '${T0}' OR md5(id::text) < '0a'`);
    if (t !== 'cust') {
      // N2: some rows carry real values in the foreign fields (5% of rows, 3 foreign fields each), as other tenants' rows would.
      su(
        `UPDATE north_star_module.${t} SET x7 = 'gatecode ' || (id::text), x41 = 'loyalty gold', x150 = 'serialfoo' || md5(id::text) WHERE md5(id::text) < '0d'`,
      );
    }
    su(`${rls(t)}\nVACUUM (ANALYZE) north_star_module.${t}`);
    results.load[t] = { ms: Math.round(performance.now() - s) };
  }
  // M3 shape: items (relation target, 100k), orders (100k, two relations), order lines (child, 300k)
  const T0n = ROWS;
  su(`
CREATE TABLE north_star_module.itm (tenant_id uuid NOT NULL, environment_id uuid NOT NULL, id uuid NOT NULL, company_id uuid NOT NULL, archived_at timestamptz,
  name text, sku text, descr text, nsm_search_key text COLLATE "C" GENERATED ALWAYS AS (${keyExpr(
    [
      ['name', 0],
      ['sku', 1],
      ['descr', 2],
    ],
  )}) STORED, PRIMARY KEY (tenant_id, environment_id, id));
CREATE TABLE north_star_module.ord (tenant_id uuid NOT NULL, environment_id uuid NOT NULL, id uuid NOT NULL, company_id uuid NOT NULL, archived_at timestamptz,
  customer_id uuid, item_id uuid, ref text, memo text, nsm_search_key text COLLATE "C" GENERATED ALWAYS AS (${keyExpr(
    [
      ['ref', 0],
      ['memo', 1],
    ],
  )}) STORED, PRIMARY KEY (tenant_id, environment_id, id));
CREATE TABLE north_star_module.ordl (tenant_id uuid NOT NULL, environment_id uuid NOT NULL, id uuid NOT NULL, company_id uuid NOT NULL, archived_at timestamptz,
  order_id uuid NOT NULL, line_ref text, note text, nsm_search_key text COLLATE "C" GENERATED ALWAYS AS (${keyExpr(
    [
      ['line_ref', 0],
      ['note', 1],
    ],
  )}) STORED, PRIMARY KEY (tenant_id, environment_id, id));
SELECT setseed(0.43);
WITH w AS (SELECT ${arr(NOTEW)} AS nw, ${arr(LAST)} AS ln, ${arr(FIRST)} AS fn),
tn AS (SELECT '${T0}'::uuid AS tid, ${T0n} AS n UNION ALL SELECT md5('t' || g)::uuid, ${OTHER_ROWS} FROM generate_series(1, ${OTHER_TENANTS}) g)
INSERT INTO north_star_module.itm SELECT tn.tid, '${ENV}', md5('i' || tn.tid || s.i)::uuid, CASE WHEN random() < 0.5 THEN '${CO_A}'::uuid ELSE '${CO_B}'::uuid END, NULL,
  initcap(w.ln[1 + floor(random() * array_length(w.ln, 1))::int]) || ' ' || w.nw[1 + floor(random() * array_length(w.nw, 1))::int], 'SKU-' || lpad(s.i::text, 6, '0'),
  (SELECT string_agg(x.w, ' ') FROM (SELECT w.nw[1 + floor(random() * array_length(w.nw, 1))::int] AS w FROM generate_series(1, 3 + (s.i % 6))) x)
FROM tn, w, LATERAL generate_series(1, tn.n) s(i);
WITH w AS (SELECT ${arr(NOTEW)} AS nw),
tn AS (SELECT '${T0}'::uuid AS tid, ${T0n} AS n UNION ALL SELECT md5('t' || g)::uuid, ${OTHER_ROWS} FROM generate_series(1, ${OTHER_TENANTS}) g)
INSERT INTO north_star_module.ord SELECT tn.tid, '${ENV}', md5('o' || tn.tid || s.i)::uuid, CASE WHEN random() < 0.5 THEN '${CO_A}'::uuid ELSE '${CO_B}'::uuid END, NULL,
  md5('c' || tn.tid || (1 + floor(random() * tn.n))::int)::uuid, md5('i' || tn.tid || (1 + floor(random() * tn.n))::int)::uuid,
  'SO-' || lpad(s.i::text, 6, '0'), (SELECT string_agg(x.w, ' ') FROM (SELECT w.nw[1 + floor(random() * array_length(w.nw, 1))::int] AS w FROM generate_series(1, 2 + (s.i % 5))) x)
FROM tn, w, LATERAL generate_series(1, tn.n) s(i);
WITH w AS (SELECT ${arr(NOTEW)} AS nw),
tn AS (SELECT '${T0}'::uuid AS tid, ${T0n} * 3 AS n, ${T0n} AS no UNION ALL SELECT md5('t' || g)::uuid, ${OTHER_ROWS} * 3, ${OTHER_ROWS} FROM generate_series(1, ${OTHER_TENANTS}) g)
INSERT INTO north_star_module.ordl SELECT tn.tid, '${ENV}', md5('l' || tn.tid || s.i)::uuid, CASE WHEN random() < 0.5 THEN '${CO_A}'::uuid ELSE '${CO_B}'::uuid END, NULL,
  md5('o' || tn.tid || (1 + (s.i % tn.no)))::uuid, 'L-' || s.i, (SELECT string_agg(x.w, ' ') FROM (SELECT w.nw[1 + floor(random() * array_length(w.nw, 1))::int] AS w FROM generate_series(1, 1 + (s.i % 4))) x)
FROM tn, w, LATERAL generate_series(1, tn.n) s(i);
-- plant the rare tokens on 20 customers' names, 20 items, 20 order lines (the 20-match case of M3)
UPDATE north_star_module.itm SET descr = 'zephyrquill ' || descr WHERE (tenant_id, id) IN (SELECT tenant_id, id FROM north_star_module.itm WHERE tenant_id = '${T0}' ORDER BY md5(id::text) LIMIT 20);
UPDATE north_star_module.ordl SET note = 'harborline ' || coalesce(note, '') WHERE (tenant_id, id) IN (SELECT tenant_id, id FROM north_star_module.ordl WHERE tenant_id = '${T0}' ORDER BY md5(id::text) LIMIT 20);
${rls('itm')}\n${rls('ord')}\n${rls('ordl')}
CREATE INDEX ON north_star_module.ordl (tenant_id, environment_id, order_id);
VACUUM (ANALYZE) north_star_module.itm; VACUUM (ANALYZE) north_star_module.ord; VACUUM (ANALYZE) north_star_module.ordl;`);
  results.load.total_s = Math.round((performance.now() - t0) / 1000);
  results.shape = JSON.parse(
    su(`SELECT json_build_object(
    'cust_rows', (SELECT count(*) FROM north_star_module.cust), 'cust_T0', (SELECT count(*) FROM north_star_module.cust WHERE tenant_id='${T0}'),
    'ord_T0', (SELECT count(*) FROM north_star_module.ord WHERE tenant_id='${T0}'), 'ordl_T0', (SELECT count(*) FROM north_star_module.ordl WHERE tenant_id='${T0}'),
    'itm_T0', (SELECT count(*) FROM north_star_module.itm WHERE tenant_id='${T0}'),
    'key_len_median', (SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY length(nsm_search_key)) FROM north_star_module.cust WHERE tenant_id='${T0}'),
    'key_len_p95', (SELECT percentile_disc(0.95) WITHIN GROUP (ORDER BY length(nsm_search_key)) FROM north_star_module.cust WHERE tenant_id='${T0}'),
    'key_len_median_foreign_suppressed', (SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY length(nsm_search_key)) FROM north_star_module.cust_f WHERE tenant_id='${T0}'),
    'key_len_median_foreign_naive', (SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY length(nsm_search_key)) FROM north_star_module.cust_n WHERE tenant_id='${T0}'),
    'key_len_p95_foreign_naive', (SELECT percentile_disc(0.95) WITHIN GROUP (ORDER BY length(nsm_search_key)) FROM north_star_module.cust_n WHERE tenant_id='${T0}'),
    'rows_over_2kB_cust', (SELECT count(*) FROM north_star_module.cust WHERE tenant_id='${T0}' AND octet_length(nsm_search_key) > 2000),
    'rows_over_2kB_cust_naive', (SELECT count(*) FROM north_star_module.cust_n WHERE tenant_id='${T0}' AND octet_length(nsm_search_key) > 2000),
    'table_mb_cust', (SELECT pg_total_relation_size('north_star_module.cust')/1048576),
    'table_mb_cust_f', (SELECT pg_total_relation_size('north_star_module.cust_f')/1048576),
    'table_mb_cust_n', (SELECT pg_total_relation_size('north_star_module.cust_n')/1048576),
    'sample_key', (SELECT replace(replace(nsm_search_key, E'\\x1e', '|'), E'\\x1f', ':') FROM north_star_module.cust WHERE tenant_id='${T0}' AND id = md5('c' || '${T0}' || 77)::uuid))`),
  );
  save();
}

// ---------------------------------------------------------------- predicate builders
const lk = (col, tok) => `${col} LIKE '%${tok}%' ESCAPE '!'`;
const tagsFor = (idxs) =>
  idxs.map((i) => String.fromCodePoint(0xe000 + i)).join('');
const slotPattern = (tags, tok) => `\\u001e[${tags}]\\u001f[^\\u001e]*${tok}`;
function predK(col, toks) {
  if (toks.length === 1) return lk(col, toks[0]);
  return `(${lk(col, toks.join(''))} OR (${toks.map((t) => lk(col, t)).join(' AND ')}))`;
}
function predS(col, toks, tags) {
  const one = (t) => `(${lk(col, t)} AND ${col} ~ '${slotPattern(tags, t)}')`;
  if (toks.length === 1) return one(toks[0]);
  return `(${one(toks.join(''))} OR (${toks.map(one).join(' AND ')}))`;
}
const SCOPE = `t.company_id = '${CO_A}' AND t.archived_at IS NULL`;
const pageSql = (table, pred, over = true) =>
  `SELECT t.id, t.name, t.code, t.phone, t.city${over ? ', count(*) OVER () AS total' : ''} FROM north_star_module.${table} t WHERE ${SCOPE} AND ${pred} ORDER BY t.name, t.id LIMIT 50`;
const countSql = (table, pred) =>
  `SELECT count(*) FROM north_star_module.${table} t WHERE ${SCOPE} AND ${pred}`;

const TOKSETS = {
  'zero (all tokens absent)': [
    ['qzxjvk'],
    ['qzxjvk', 'wvhqtz'],
    ['qzxjvk', 'wvhqtz', 'xkqzjw'],
  ],
  'zero (common first token)': [
    ['smith'],
    ['smith', 'wvhqtz'],
    ['smith', 'anna', 'xkqzjw'],
  ],
  '20 rows': [
    ['zephyrquill'],
    ['zephyrquill', 'harborline'],
    ['zephyrquill', 'harborline', 'tangleroot'],
  ],
  'many rows': [['smith'], ['smith', 'anna'], ['smith', 'anna', 'harbor']],
};

function m1() {
  const out = [];
  const guards = vacuityGuards();
  results.guards = guards;
  for (const [table, label] of [
    ['cust', 'base (12 fields, no foreign segments)'],
    ['cust_f', 'N2: + 200 foreign segments, empty ones suppressed'],
    [
      'cust_n',
      'N2 counter-example: + 200 foreign segments, markers always emitted',
    ],
  ]) {
    const tagsHalf = tagsFor([0, 1, 2, 3, 4, 5]);
    for (const shape of ['K', 'S']) {
      for (const [setName, sets] of Object.entries(TOKSETS)) {
        sets.forEach((toks, i) => {
          const pred =
            shape === 'K'
              ? predK('t.nsm_search_key', toks)
              : predS('t.nsm_search_key', toks, tagsHalf);
          const stmts =
            table === 'cust'
              ? {
                  'page+count (one scan)': pageSql(table, pred, true),
                  'page only': pageSql(table, pred, false),
                  'count only': countSql(table, pred),
                }
              : { 'page+count (one scan)': pageSql(table, pred, true) };
          for (const [stmtName, sql] of Object.entries(stmts)) {
            const t = timed(sql);
            const total = Number(
              rt(`${pageSql(table, pred, true).replace('LIMIT 50', 'LIMIT 1')}`)
                .split('|')
                .pop() || 0,
            );
            const rec = {
              m: 'M1/M2',
              table,
              tableLabel: label,
              shape,
              set: setName,
              tokens: i + 1,
              stmt: stmtName,
              ...stat(t),
              matches: Number.isNaN(total) ? null : total,
              sql,
            };
            out.push(rec);
            console.log(
              table,
              shape,
              setName,
              i + 1,
              stmtName,
              rec.median,
              rec.p95,
            );
          }
        });
      }
    }
  }
  // plans: base table, K and S, each outcome, 2 tokens
  const plans = [];
  for (const shape of ['K', 'S'])
    for (const [setName, sets] of Object.entries(TOKSETS)) {
      const toks = sets[1];
      const pred =
        shape === 'K'
          ? predK('t.nsm_search_key', toks)
          : predS('t.nsm_search_key', toks, tagsFor([0, 1, 2, 3, 4, 5]));
      const sql = pageSql('cust', pred, true);
      const text = explain(sql);
      plans.push({
        title: `M1/M2 cust ${shape} ${setName}, 2 tokens, page+count`,
        sql,
        text,
      });
      if (shape === 'K' && setName === 'zero (all tokens absent)') {
        const json = explainJson(sql);
        results.planAssert = {
          rowSideFunction: /nsm_search_key_v1|nsm_unicode_case_fold_v1/.test(
            text,
          ),
          mentionsKey: /nsm_search_key/.test(text),
        };
        void json;
      }
    }
  results.m1 = out;
  results.plans = { ...(results.plans ?? {}), m1: plans };
  save();
}

function vacuityGuards() {
  const q = `SELECT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS super,
    (SELECT relowner = (SELECT oid FROM pg_roles WHERE rolname = current_user) FROM pg_class WHERE oid = 'north_star_module.cust'::regclass) AS is_owner,
    (SELECT relforcerowsecurity FROM pg_class WHERE oid = 'north_star_module.cust'::regclass) AS forced,
    (SELECT rolbypassrls FROM pg_roles WHERE rolname = current_user) AS bypass,
    (SELECT count(*) FROM north_star_module.cust) AS visible`;
  const fields = (txt) => txt.trim().split('|');
  const good = fields(rt(q));
  const verdict = (f) =>
    f[0] === 'f' &&
    f[1] === 'f' &&
    f[2] === 't' &&
    f[3] === 'f' &&
    Number(f[4]) > 0
      ? 'PASS'
      : 'REFUSE';
  // recorded reds: each vacuity vector turned on once
  const asSuper = fields(
    su(
      `SET north_star.tenant_id='${T0}'; SET north_star.environment_id='${ENV}';\n${q}`,
    ),
  );
  const asOwner = fields(
    psql(
      'postgres',
      'postgres',
      `SET ROLE nsm_owner; SET north_star.tenant_id='${T0}'; SET north_star.environment_id='${ENV}';\n${q.replaceAll('current_user', 'session_user').replace(/session_user/g, 'current_user')}`,
    ),
  );
  const noTenant = fields(psql('north_star_module_runtime', 'postgres', q));
  return {
    runtime: { fields: good, verdict: verdict(good) },
    redSuperuser: { fields: asSuper, verdict: verdict(asSuper) },
    redOwner: { fields: asOwner, verdict: verdict(asOwner) },
    redNoTenantSetting: { fields: noTenant, verdict: verdict(noTenant) },
    columns:
      'super | is_owner | relforcerowsecurity | bypassrls | visible_rows',
  };
}

/** Supplements: S with readable planted fields (S 20-match), regex-only S (N8), and serial (no parallel workers) K/S. */
function m1b() {
  const out = [];
  const add = (group, label, sql, setup = '') => {
    const t = timed(sql, REPS, 'postgres', 'north_star_module_runtime', setup);
    const total = Number(
      rt(`${setup}${sql.replace('LIMIT 50', 'LIMIT 1')}`)
        .trim()
        .split('\n')
        .pop()
        .split('|')
        .pop() || 0,
    );
    out.push({ group, label, ...stat(t), matches: total, sql });
    console.log(group, label, stat(t).median, stat(t).p95);
  };
  const half = tagsFor([0, 1, 2, 3, 4, 5]);
  const plantedR = tagsFor([0, 1, 2, 8, 9, 11]); // display, code, first name + the three planted fields
  for (const [i, toks] of TOKSETS['20 rows'].entries())
    add(
      'S 20-match (R holds the planted fields)',
      `${i + 1} token(s)`,
      pageSql('cust', predS('t.nsm_search_key', toks, plantedR)),
    );
  // N8: regex cost alone. R = phone/email/address/city: the name segments are unreadable.
  const rOther = tagsFor([4, 5, 6, 7]);
  add(
    'N8 regex-only S',
    "LIKE only, 'smith' (981 rows pass LIKE)",
    pageSql('cust', lk('t.nsm_search_key', 'smith')),
  );
  add(
    'N8 regex-only S',
    "S, 'smith' (LIKE passes 981 rows, regex rejects all: R excludes names)",
    pageSql('cust', predS('t.nsm_search_key', ['smith'], rOther)),
  );
  add(
    'N8 regex-only S',
    'S, absent token (LIKE passes 0 rows: no regex runs)',
    pageSql('cust', predS('t.nsm_search_key', ['qzxjvk'], rOther)),
  );
  add(
    'N8 regex-only S',
    "regex alone on every row (no LIKE), 'smith', R excludes names",
    pageSql('cust', `t.nsm_search_key ~ '${slotPattern(rOther, 'smith')}'`),
  );
  add(
    'N8 regex-only S',
    "S, 'a' (LIKE passes almost every row; worst case for the regex), R excludes names",
    pageSql('cust', predS('t.nsm_search_key', ['an'], rOther)),
  );
  // serial: the planner chooses parallel scans for 2+ tokens; show what one backend costs.
  const serial = 'SET max_parallel_workers_per_gather = 0;\n';
  for (const shape of ['K', 'S'])
    for (const [setName, toks] of [
      ['zero (all tokens absent)', TOKSETS['zero (all tokens absent)']],
      ['zero (common first token)', TOKSETS['zero (common first token)']],
      ['many rows', TOKSETS['many rows']],
    ])
      toks.forEach((t, i) =>
        add(
          `serial (no parallel workers) ${shape}`,
          `${setName}, ${i + 1} token(s)`,
          pageSql(
            'cust',
            shape === 'K'
              ? predK('t.nsm_search_key', t)
              : predS('t.nsm_search_key', t, half),
          ),
          serial,
        ),
      );
  results.m1b = out;
  save();
}

function m3() {
  const out = [];
  const tagsCust = tagsFor([0, 2, 3]);
  const tagsItm = tagsFor([0, 1, 2]);
  const tagsLine = tagsFor([0, 1]);
  const cases = {
    'zero (all tokens absent)': [['qzxjvk'], ['qzxjvk', 'wvhqtz']],
    '20 rows (planted on item descr / order lines)': [
      ['zephyrquill'],
      ['zephyrquill', 'harborline'],
    ],
    'many rows': [['smith'], ['smith', 'anna']],
  };
  const plans = [];
  const build = (toks, withRel, withChild) => {
    const parts = [predK('t.nsm_search_key', toks)];
    if (withRel) {
      parts.push(
        `t.customer_id IN (SELECT c.id FROM north_star_module.cust c WHERE c.company_id = '${CO_A}' AND c.archived_at IS NULL AND ${predS('c.nsm_search_key', toks, tagsCust)})`,
      );
      parts.push(
        `t.item_id IN (SELECT c.id FROM north_star_module.itm c WHERE c.company_id = '${CO_A}' AND c.archived_at IS NULL AND ${predS('c.nsm_search_key', toks, tagsItm)})`,
      );
    }
    if (withChild)
      parts.push(
        `t.id IN (SELECT l.order_id FROM north_star_module.ordl l WHERE l.archived_at IS NULL AND ${predS('l.nsm_search_key', toks, tagsLine)})`,
      );
    return `SELECT t.id, t.ref, t.memo, count(*) OVER () AS total FROM north_star_module.ord t WHERE t.company_id = '${CO_A}' AND t.archived_at IS NULL AND (${parts.join(' OR ')}) ORDER BY t.ref, t.id LIMIT 50`;
  };
  for (const [setName, sets] of Object.entries(cases)) {
    sets.forEach((toks, i) => {
      for (const [variant, rel, child] of [
        ['own key only (= M1)', false, false],
        ['+ 2 relations', true, false],
        ['+ 2 relations + 1 child type', true, true],
      ]) {
        const sql = build(toks, rel, child);
        const t = timed(sql, Math.min(REPS, 15));
        const total = rt(sql.replace('LIMIT 50', 'LIMIT 1')).split('|').pop();
        const rec = {
          m: 'M3',
          set: setName,
          tokens: i + 1,
          variant,
          ...stat(t),
          matches: Number(total) || 0,
          sql,
        };
        out.push(rec);
        console.log('M3', setName, i + 1, variant, rec.median, rec.p95);
      }
      if (i === 1 || setName.startsWith('many'))
        plans.push({
          title: `M3 ${setName}, ${i + 1} token(s), +2 relations +1 child`,
          sql: build(toks, true, true),
          text: explain(build(toks, true, true)),
        });
    });
  }
  results.m3 = out;
  results.plans = { ...(results.plans ?? {}), m3: plans };
  save();
}

// ---------------------------------------------------------------- M4: fuzzy
const rngSeed = (s) => () =>
  (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
function typoOf(word, rnd) {
  const ch = [...word];
  const kind = Math.floor(rnd() * 4);
  const i = 1 + Math.floor(rnd() * Math.max(1, ch.length - 2));
  if (kind === 0 && ch.length > 3)
    ch.splice(i, 1); // deletion
  else if (kind === 1) {
    [ch[i - 1], ch[i]] = [ch[i], ch[i - 1]];
  } // transposition
  else if (kind === 2)
    ch.splice(i, 0, ch[i]); // doubling / insertion
  else
    ch[i] = String.fromCodePoint(
      ch[i].codePointAt(0) + (/[a-z]/.test(ch[i]) ? 1 : 1),
    ); // substitution by next code point
  return ch.join('');
}
function typoSet() {
  const rnd = rngSeed(7);
  const latin = [
    ...FIRST.slice(0, 40),
    ...LAST.slice(0, 30),
    ...CITIES.slice(0, 20),
    'mullerschmidt',
  ].filter((w) => w.length >= 4);
  const mk = (list, n, script) =>
    Array.from({ length: n }, (_, k) => {
      const w = list[k % list.length];
      return { word: w, typo: typoOf(w, rnd), script };
    });
  return [
    ...mk(latin, 60, 'latin'),
    ...mk(GREEK, 20, 'greek'),
    ...mk(CYR, 20, 'cyrillic'),
  ];
}
const grams = (tok) => {
  const g = [];
  for (let i = 0; i + 3 <= [...tok].length; i++)
    g.push([...tok].slice(i, i + 3).join(''));
  return g;
};
function prefilter(col, tok) {
  const parts = grams(tok).map((g) => lk(col, g));
  parts.push(
    `${col} LIKE '%' || E'\\x1f' || '${[...tok].slice(0, 2).join('')}' || '%'`,
  );
  return `(${parts.join(' OR ')})`;
}
const fuzzy = (tok, theta, pf, col = 't.nsm_search_key', ret = 'page') => {
  const wsim = `north_star_module.word_similarity('${tok}', ${col}) >= ${theta}`;
  const where = `${SCOPE} AND ${pf ? prefilter(col, tok) + ' AND ' : ''}${wsim}`;
  return ret === 'ids'
    ? `SELECT t.id FROM north_star_module.cust t WHERE ${where}`
    : `SELECT t.id, t.name, count(*) OVER () AS total FROM north_star_module.cust t WHERE ${where} ORDER BY t.name, t.id LIMIT 50`;
};

async function m4() {
  const out = {};
  out.trusted = su(
    `SELECT name || ' ' || version || ' trusted=' || trusted FROM pg_available_extension_versions WHERE name = 'pg_trgm' ORDER BY version DESC LIMIT 2`,
  )
    .trim()
    .split('\n');
  out.datctype = su(
    `SELECT datname || ': datcollate=' || datcollate || ' datctype=' || datctype || ' provider=' || datlocprovider::text FROM pg_database WHERE datname = 'postgres'`,
  ).trim();
  // timing: representative typo tokens, prefilter on/off, theta
  const probes = [
    ['jonh', 'john (4 chars, transposition)'],
    ['smiht', 'smith (5)'],
    ['jonathn', 'jonathan (7)'],
    ['springfeild', 'springfield (11)'],
    ['forklfit', 'forklift (8, planted word)'],
  ];
  const timing = [];
  for (const theta of [0.4, 0.5])
    for (const pf of [true, false])
      for (const [tok, desc] of probes) {
        const sql = fuzzy(tok, theta, pf);
        const t = timed(sql, 9);
        const total = Number(
          rt(sql.replace('LIMIT 50', 'LIMIT 1')).split('|').pop() || 0,
        );
        timing.push({
          theta,
          prefilter: pf,
          tok,
          desc,
          ...stat(t),
          matches: total,
          sql,
        });
        console.log('M4', theta, pf, tok, stat(t).median);
      }
  out.timing = timing;
  // pooled across tokens per variant
  out.pooled = [];
  for (const theta of [0.4, 0.5])
    for (const pf of [true, false]) {
      const all = timing.filter((x) => x.theta === theta && x.prefilter === pf);
      out.pooled.push({
        theta,
        prefilter: pf,
        median: r1(median(all.map((x) => x.median))),
        p95: r1(Math.max(...all.map((x) => x.p95))),
      });
    }
  // S-shape fuzzy (confirm on readable segments) for one token
  const tagsHalf = tagsFor([0, 1, 2, 3, 4, 5]);
  const sK = (tok) =>
    `SELECT t.id, t.name, count(*) OVER () AS total FROM north_star_module.cust t WHERE ${SCOPE} AND ${prefilter('t.nsm_search_key', tok)} AND north_star_module.word_similarity('${tok}', t.nsm_search_key) >= 0.5 AND north_star_module.word_similarity('${tok}', north_star_module.nsm_search_key_slots_v1(t.nsm_search_key, '${tagsHalf}')) >= 0.5 ORDER BY t.name, t.id LIMIT 50`;
  out.shapeS = probes.map(([tok]) => {
    const t = timed(sK(tok), 9);
    return { tok, ...stat(t), sql: sK(tok) };
  });
  // plans
  const plans = [];
  for (const [tok] of [probes[0], probes[3]])
    for (const pf of [true, false])
      plans.push({
        title: `M4 fuzzy '${tok}' theta 0.5 prefilter ${pf ? 'on' : 'off'}`,
        sql: fuzzy(tok, 0.5, pf),
        text: explain(fuzzy(tok, 0.5, pf)),
      });
  plans.push({
    title: `M4 fuzzy '${probes[0][0]}' shape S (slots confirm)`,
    sql: sK(probes[0][0]),
    text: explain(sK(probes[0][0])),
  });
  // recall / precision / prefilter equality over the whole typo set, within tenant T0
  const set = typoSet();
  const lev = (a, b) => `north_star_module.levenshtein('${a}', ${b})`;
  const rows = [];
  for (const theta of [0.4, 0.5]) {
    let script = '';
    for (const { typo, script: sc, word } of set) {
      const k = [...typo].length <= 3 ? 1 : 2;
      const relevant = `(${lev(typo, 'lower(t.first_name)')} <= ${k} OR ${lev(typo, 'lower(t.last_name)')} <= ${k} OR ${lev(typo, 'lower(t.city)')} <= ${k})`;
      script += `SELECT '${sc}|${word}|${typo}|${theta}',
  (SELECT count(*) FROM (${fuzzy(typo, theta, true, 't.nsm_search_key', 'ids')}) a),
  (SELECT count(*) FROM (${fuzzy(typo, theta, false, 't.nsm_search_key', 'ids')}) b),
  (SELECT md5(coalesce(string_agg(id::text, ',' ORDER BY id), '')) FROM (${fuzzy(typo, theta, true, 't.nsm_search_key', 'ids')}) c),
  (SELECT md5(coalesce(string_agg(id::text, ',' ORDER BY id), '')) FROM (${fuzzy(typo, theta, false, 't.nsm_search_key', 'ids')}) d),
  (SELECT count(*) FROM north_star_module.cust t WHERE ${SCOPE} AND ${relevant}),
  (SELECT count(*) FROM north_star_module.cust t WHERE ${SCOPE} AND ${relevant} AND north_star_module.word_similarity('${typo}', t.nsm_search_key) >= ${theta});\n`;
    }
    const txt = rt(script);
    for (const line of txt.trim().split('\n')) {
      const [script_, word, typo, th, a, b, ha, hb, rel, relHit] =
        line.split('|');
      rows.push({
        script: script_,
        word,
        typo,
        theta: Number(th),
        returnedOn: Number(a),
        returnedOff: Number(b),
        same: ha === hb && a === b,
        relevant: Number(rel),
        relevantReturned: Number(relHit),
      });
    }
  }
  out.rows = rows;
  out.summary = [];
  for (const theta of [0.4, 0.5])
    for (const sc of ['all', 'latin', 'greek', 'cyrillic']) {
      const r = rows.filter(
        (x) => x.theta === theta && (sc === 'all' || x.script === sc),
      );
      const withRel = r.filter((x) => x.relevant > 0);
      out.summary.push({
        theta,
        script: sc,
        queries: r.length,
        prefilterEquality: `${r.filter((x) => x.same).length}/${r.length}`,
        recall: withRel.length
          ? r1(
              (100 *
                withRel.reduce(
                  (s, x) => s + x.relevantReturned / x.relevant,
                  0,
                )) /
                withRel.length,
            )
          : null,
        precision: r1(
          (100 *
            r
              .filter((x) => x.returnedOn > 0)
              .reduce((s, x) => s + x.relevantReturned / x.returnedOn, 0)) /
            Math.max(1, r.filter((x) => x.returnedOn > 0).length),
        ),
        avgReturned: r1(
          r.reduce((s, x) => s + x.returnedOn, 0) / Math.max(1, r.length),
        ),
        emptyResults: r.filter((x) => x.returnedOn === 0).length,
      });
    }
  results.m4 = out;
  results.plans = { ...(results.plans ?? {}), m4: plans };
  save();
  await m4Locale();
}

/** N9: the same recall set in a database whose LC_CTYPE is C (non-ASCII letters become separators). */
function m4Locale() {
  const set = typoSet()
    .filter((x) => x.script !== 'latin')
    .concat(
      typoSet()
        .filter((x) => x.script === 'latin')
        .slice(0, 20),
    );
  const dbs = { 'main (en_US.utf8)': 'postgres', 'LC_CTYPE=C': 'dbc' };
  try {
    su('DROP DATABASE IF EXISTS dbc');
  } catch {
    /* none */
  }
  su(
    `CREATE DATABASE dbc TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`,
  );
  const fnSql = psql('postgres', 'postgres', `SELECT 1`) && null;
  void fnSql;
  su(
    `CREATE SCHEMA north_star_module; CREATE SCHEMA north_star_internal; CREATE EXTENSION pg_trgm SCHEMA north_star_module; CREATE EXTENSION fuzzystrmatch SCHEMA north_star_module;`,
    'dbc',
  );
  const base = `tenant_id uuid NOT NULL, environment_id uuid NOT NULL, id uuid NOT NULL, company_id uuid NOT NULL, archived_at timestamptz, name text, code text, first_name text, last_name text, phone text, email text, address_line text, city text, notes text, ref1 text, ref2 text, serial text`;
  // functions need the fold fn + v1; create them in dbc too
  return functionsSql().then((f) => {
    su(f.replace(/GRANT EXECUTE[\s\S]*$/, ''), 'dbc');
    su(
      `CREATE TABLE north_star_module.cust (${base}, nsm_search_key text COLLATE "C" GENERATED ALWAYS AS (${keyExpr(CUST_COLS.map((c, i) => [c, i]))}) STORED, PRIMARY KEY (tenant_id, environment_id, id));`,
      'dbc',
    );
    su(custInsert('cust', 20000, 0, 0), 'dbc');
    const rows = [];
    for (const [label, db] of Object.entries(dbs)) {
      const row = {
        db: label,
        datctype: su(
          `SELECT datctype FROM pg_database WHERE datname = current_database()`,
          db,
        ).trim(),
        byScript: {},
      };
      for (const sc of ['latin', 'greek', 'cyrillic']) {
        let recall = 0,
          n = 0,
          empty = 0;
        for (const { typo, script } of set.filter((x) => x.script === sc)) {
          const k = [...typo].length <= 3 ? 1 : 2;
          const q = `SELECT (SELECT count(*) FROM north_star_module.cust t WHERE t.tenant_id='${T0}' AND (north_star_module.levenshtein('${typo}', lower(t.first_name)) <= ${k} OR north_star_module.levenshtein('${typo}', lower(t.last_name)) <= ${k})),
            (SELECT count(*) FROM north_star_module.cust t WHERE t.tenant_id='${T0}' AND (north_star_module.levenshtein('${typo}', lower(t.first_name)) <= ${k} OR north_star_module.levenshtein('${typo}', lower(t.last_name)) <= ${k}) AND north_star_module.word_similarity('${typo}', t.nsm_search_key) >= 0.5)`;
          const [rel, hit] = su(q, db).trim().split('|').map(Number);
          if (rel > 0) {
            recall += hit / rel;
            n++;
            if (hit === 0) empty++;
          }
          void script;
        }
        row.byScript[sc] = {
          queries: n,
          recallPct: n ? r1((100 * recall) / n) : null,
          queriesFindingNothing: empty,
        };
      }
      rows.push(row);
    }
    results.m4.locale = rows;
    save();
  });
}

// ---------------------------------------------------------------- M5: rebuild blocking
async function m5() {
  const out = { rebuilds: [], attnum: [] };
  const cols11 = CUST_COLS.slice(0, 11).map((c, i) => [c, i]);
  const cols12 = CUST_COLS.map((c, i) => [c, i]);
  const f12 = (cols) =>
    `ALTER TABLE north_star_module.rbX DROP COLUMN nsm_search_key, ADD COLUMN nsm_search_key text COLLATE "C" GENERATED ALWAYS AS (${keyExpr(cols)}) STORED`;
  for (const n of [10000, 25000, ROWS]) {
    const tbl = `rb${n}`;
    su(`DROP TABLE IF EXISTS north_star_module.${tbl};
CREATE TABLE north_star_module.${tbl} (tenant_id uuid NOT NULL, environment_id uuid NOT NULL, id uuid NOT NULL, company_id uuid NOT NULL, archived_at timestamptz,
  name text, code text, first_name text, last_name text, phone text, email text, address_line text, city text, notes text, ref1 text, ref2 text, serial text,
  nsm_search_key text COLLATE "C" GENERATED ALWAYS AS (${keyExpr(cols11)}) STORED, PRIMARY KEY (tenant_id, environment_id, id));
INSERT INTO north_star_module.${tbl} (tenant_id, environment_id, id, company_id, archived_at, name, code, first_name, last_name, phone, email, address_line, city, notes, ref1, ref2, serial)
  SELECT tenant_id, environment_id, id, company_id, archived_at, name, code, first_name, last_name, phone, email, address_line, city, notes, ref1, ref2, serial
  FROM north_star_module.cust ORDER BY md5(id::text) LIMIT ${n};
${rls(tbl)}\nVACUUM (ANALYZE) north_star_module.${tbl};`);
    const visibleT0 = Number(
      rt(`SELECT count(*) FROM north_star_module.${tbl}`).trim(),
    );
    const reps = n === ROWS ? 1 : 3;
    for (let rep = 1; rep <= reps; rep++) {
      const iterations = Math.round((n / 10000) * 2500 + 2500);
      const probeScript = (kind) => {
        let s = `SET north_star.tenant_id='${T0}'; SET north_star.environment_id='${ENV}';\n\\pset tuples_only on\n`;
        for (let i = 0; i < iterations; i++) {
          s += `SELECT clock_timestamp() AS t0 \\gset\n`;
          s +=
            kind === 'reader'
              ? `SELECT count(*) FROM north_star_module.${tbl} WHERE id = md5('c' || '${T0}' || ${1 + (i % 1000)})::uuid \\g /dev/null\n`
              : `INSERT INTO north_star_module.${tbl} (tenant_id, environment_id, id, company_id, name, first_name) VALUES ('${T0}', '${ENV}', gen_random_uuid(), '${CO_A}', 'w', 'w') \\g /dev/null\n`;
          s += `SELECT round(1000 * extract(epoch FROM clock_timestamp() - :'t0'::timestamptz)::numeric, 1);\n`;
          s += `SELECT pg_sleep(0.002) \\g /dev/null\n`;
        }
        return s;
      };
      const stmt = f12(cols12).replaceAll('rbX', tbl);
      const alterScript = `\\timing off\nSELECT clock_timestamp() AS t0 \\gset\n${stmt};\nSELECT round(1000 * extract(epoch FROM clock_timestamp() - :'t0'::timestamptz)::numeric, 1) AS alter_ms;\nSELECT attnum FROM pg_attribute WHERE attrelid = 'north_star_module.${tbl}'::regclass AND attname = 'nsm_search_key';`;
      const launch = (user, script) =>
        new Promise((res, rej) => {
          const p = spawn('docker', [
            'exec',
            '-i',
            NAME,
            'psql',
            '-X',
            '-q',
            '-At',
            '-U',
            user,
            '-d',
            'postgres',
            '-f',
            '-',
          ]);
          let o = '',
            e = '';
          p.stdout.on('data', (d) => (o += d));
          p.stderr.on('data', (d) => (e += d));
          p.on('close', (c) => (c === 0 ? res(o) : rej(new Error(e + o))));
          p.stdin.end(script);
        });
      const readerP = launch(
        'north_star_module_runtime',
        probeScript('reader'),
      );
      const writerP = launch(
        'north_star_module_runtime',
        probeScript('writer'),
      );
      await new Promise((r) => setTimeout(r, 1500)); // probes are running; start the rebuild as the owner
      const alterOut = (
        await launch(
          'postgres',
          `SET ROLE nsm_owner; SET statement_timeout = 0;\n${alterScript}`,
        )
      )
        .trim()
        .split('\n');
      const [rd, wr] = await Promise.all([readerP, writerP]);
      const lat = (o) =>
        o
          .trim()
          .split('\n')
          .filter((l) => /^\s*[0-9.]+$/.test(l))
          .map(Number);
      const rl = lat(rd),
        wl = lat(wr);
      out.rebuilds.push({
        rows: n,
        rep,
        visibleToRuntimeRole: visibleT0,
        alterMs: Number(alterOut[0]),
        attnum: Number(alterOut[1]),
        readerMaxBlockMs: Math.max(...rl),
        readerOver100ms: rl.filter((x) => x > 100).length,
        readerSamples: rl.length,
        writerMaxBlockMs: Math.max(...wl),
        writerOver100ms: wl.filter((x) => x > 100).length,
        writerSamples: wl.length,
      });
      console.log('M5', n, rep, out.rebuilds.at(-1));
    }
  }
  // single DROP+ADD accepted (above ran it); attnum growth and the 1,600-column ceiling on a tiny table
  const rr = spawnSync(
    'docker',
    [
      'exec',
      '-i',
      NAME,
      'psql',
      '-X',
      '-q',
      '-At',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-f',
      '-',
    ],
    {
      encoding: 'utf8',
      input: `DROP TABLE IF EXISTS north_star_module.tiny; CREATE TABLE north_star_module.tiny (id int, a text, k text GENERATED ALWAYS AS (coalesce(a,'')) STORED);
DO $$ DECLARE i int := 0; m text; BEGIN
  LOOP i := i + 1;
    EXECUTE 'ALTER TABLE north_star_module.tiny DROP COLUMN k, ADD COLUMN k text GENERATED ALWAYS AS (coalesce(a, '''')) STORED';
    IF i > 3000 THEN RAISE NOTICE 'no limit by 3000'; EXIT; END IF;
  END LOOP;
EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS m = MESSAGE_TEXT; RAISE NOTICE 'failed at rebuild %: %', i, m; END $$;
SELECT max(attnum) FROM pg_attribute WHERE attrelid = 'north_star_module.tiny'::regclass;`,
    },
  );
  out.columnCap = {
    notice: rr.stderr
      .trim()
      .split('\n')
      .filter((l) => /rebuild|limit/.test(l))
      .join(' | '),
    maxAttnum: rr.stdout.trim(),
  };
  out.pgVersion = results.env?.version;
  out.setExpressionAvailable = su(
    `SELECT 'ALTER COLUMN ... SET EXPRESSION is PG17+; server_version=' || current_setting('server_version')`,
  ).trim();
  results.m5 = out;
  save();
}

/** M5b: where the per-row key cost goes, and whether an ASCII fast path (same output) is a cheaper pinned body. Superuser, T0 rows, no RLS: this is a CPU measurement. */
function m5b() {
  const out = {};
  const T = `north_star_module.cust WHERE tenant_id = '${T0}'`;
  const ms = (sql) => {
    const t = timed(sql, 2, 'postgres', 'postgres');
    return r1(median(t));
  };
  out.rows = Number(su(`SELECT count(*) FROM ${T}`).trim());
  out.fold_name_ms = ms(
    `SELECT count(north_star_module.nsm_unicode_case_fold_v1(name)) FROM ${T}`,
  );
  out.v1_name_ms = ms(
    `SELECT count(north_star_module.nsm_search_key_v1(name)) FROM ${T}`,
  );
  out.lower_name_ms = ms(`SELECT count(lower(name)) FROM ${T}`);
  const cols = CUST_COLS.map((c, i) => [c, i]);
  out.key12_ms = ms(`SELECT count(length(${keyExpr(cols)})) FROM ${T}`);
  su(`CREATE FUNCTION north_star_module.nsm_search_key_v1b(value text) RETURNS text LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $f$
    SELECT CASE WHEN value COLLATE "C" ~ '^[\\u0001-\\u007f]*$' THEN regexp_replace(lower(value COLLATE "C"), '[^a-z0-9]', '', 'g') ELSE north_star_module.nsm_search_key_v1(value) END $f$`);
  out.v1b_name_ms = ms(
    `SELECT count(north_star_module.nsm_search_key_v1b(name)) FROM ${T}`,
  );
  out.key12b_ms = ms(
    `SELECT count(length(${keyExpr(cols).replaceAll('nsm_search_key_v1', 'nsm_search_key_v1b')})) FROM ${T}`,
  );
  const bad = CUST_COLS.map(
    (c) =>
      `count(*) FILTER (WHERE north_star_module.nsm_search_key_v1(left(${c}, 500)) IS DISTINCT FROM north_star_module.nsm_search_key_v1b(left(${c}, 500)))`,
  ).join(' + ');
  out.fastPathMismatches = Number(su(`SELECT ${bad} FROM ${T}`).trim());
  results.m5b = out;
  save();
  console.log(out);
}

/** Writes the data tables and plans. The reading (summary, what the note must change) is written by hand above them. */
function report() {
  const MD = opt(
    'md',
    '../../docs/execution/measurements/LIST-SEARCH-0.data.md',
  );
  const PL = opt(
    'plans',
    '../../docs/execution/measurements/LIST-SEARCH-0.plans.txt',
  );
  const here = new URL('.', import.meta.url).pathname;
  const L = [];
  const row = (...c) => `| ${c.join(' | ')} |`;
  const e = results.env ?? {},
    sh_ = results.shape ?? {};
  L.push(
    '### Environment and fixture',
    '',
    row('item', 'value'),
    row('---', '---'),
    row('image', `\`${e.image ?? IMAGE}\``),
    row('server', e.version),
    row('datcollate / datctype / provider', e.datcollate),
    row(
      'host',
      `${e.nproc} cores, ${e.mem}; shared_buffers ${e.shared_buffers}; fsync off; warm cache (every plan is \`shared hit\`)`,
    ),
    row(
      'rows',
      `${sh_.cust_T0} customers, ${sh_.itm_T0} items, ${sh_.ord_T0} orders, ${sh_.ordl_T0} order lines in the big tenant; 99 tenants x ${e.otherRows} rows (1 environment)`,
    ),
    row(
      'key length (base)',
      `median ${sh_.key_len_median} B, p95 ${sh_.key_len_p95} B, ${sh_.rows_over_2kB_cust} rows over 2 kB`,
    ),
    row(
      'key length, 200 foreign segments, empty suppressed (N2)',
      `median ${sh_.key_len_median_foreign_suppressed} B`,
    ),
    row(
      'key length, 200 foreign segments, markers always emitted',
      `median ${sh_.key_len_median_foreign_naive} B, p95 ${sh_.key_len_p95_foreign_naive} B`,
    ),
    row(
      'table size incl. toast (MB)',
      `base ${sh_.table_mb_cust} (199k rows); with foreign suppressed ${sh_.table_mb_cust_f} (104k rows); markers always ${sh_.table_mb_cust_n} (104k rows)`,
    ),
    row('sample key', `\`${sh_.sample_key}\``),
    '',
  );
  const g = results.guards;
  if (g) {
    L.push(
      '### Vacuity guards, with recorded reds',
      '',
      `Columns: ${g.columns}`,
      '',
      row('run', 'fields', 'verdict'),
      row('---', '---', '---'),
    );
    for (const [k, v] of Object.entries(g).filter(([k]) => k !== 'columns'))
      L.push(row(k, v.fields.join(' / '), v.verdict));
    L.push(
      '',
      `Plan assertion (EXPLAIN text of the zero-match K statement): no \`nsm_search_key_v1\` or fold call on the row side = ${results.planAssert?.rowSideFunction === false}; key column in the filter = ${results.planAssert?.mentionsKey}. No index is asserted.`,
      '',
    );
  }
  L.push(
    '### M1 / M2: K and S, page + count in one scan (median / p95 ms)',
    '',
    'Zero-match "absent" = no token exists; "common first" = first token is common (about 1,000 rows pass it), the rest absent. "20 rows": 20 planted rows in the big tenant, about 12 in the viewer company. S uses R = 6 of 12 segments; for S the planted fields are unreadable, so its "20 rows" cases return nothing by design (the S 20-match case with the planted fields readable is in the supplements).',
    '',
    row(
      'table',
      'shape',
      'case',
      '1 token',
      '2 tokens',
      '3 tokens',
      'matches (1/2/3)',
    ),
    row('---', '---', '---', '---', '---', '---', '---'),
  );
  const m1 = (results.m1 ?? []).filter((r) => r.stmt.startsWith('page+count'));
  const keyOf = (r) => `${r.table}|${r.shape}|${r.set}`;
  const seen = new Set();
  for (const r of m1) {
    const k = keyOf(r);
    if (seen.has(k)) continue;
    seen.add(k);
    const g3 = m1
      .filter((x) => keyOf(x) === k)
      .sort((a, b) => a.tokens - b.tokens);
    L.push(
      row(
        r.tableLabel.split(' (')[0].split(':')[0],
        r.shape,
        r.set,
        ...g3.map((x) => `${x.median} / ${x.p95}`),
        g3.map((x) => x.matches).join(' / '),
      ),
    );
  }
  L.push(
    '',
    '### M1: page, page+count and count as separate statements (base table, median / p95 ms)',
    '',
    row(
      'shape',
      'case',
      'tokens',
      'page+count (one scan)',
      'page only',
      'count only',
    ),
    row('---', '---', '---', '---', '---', '---'),
  );
  const base = (results.m1 ?? []).filter((r) => r.table === 'cust');
  const k2 = new Set();
  for (const r of base) {
    const k = `${r.shape}|${r.set}|${r.tokens}`;
    if (k2.has(k)) continue;
    k2.add(k);
    const f = (n) =>
      base.find(
        (x) =>
          x.shape === r.shape &&
          x.set === r.set &&
          x.tokens === r.tokens &&
          x.stmt.startsWith(n),
      );
    L.push(
      row(
        r.shape,
        r.set,
        r.tokens,
        `${f('page+count').median} / ${f('page+count').p95}`,
        `${f('page only').median} / ${f('page only').p95}`,
        `${f('count only').median} / ${f('count only').p95}`,
      ),
    );
  }
  L.push(
    '',
    '### Supplements: S with readable planted fields, regex-only S (N8), no parallel workers (median / p95 ms)',
    '',
    row('group', 'case', 'median', 'p95', 'matches'),
    row('---', '---', '---', '---', '---'),
  );
  for (const r of results.m1b ?? [])
    L.push(row(r.group, r.label, r.median, r.p95, r.matches));
  L.push(
    '',
    '### M3: own key + 2 relations (target partitions 100k) + 1 child type (300k) (median / p95 ms; 15 runs)',
    '',
    row('case', 'tokens', 'variant', 'median', 'p95', 'matches'),
    row('---', '---', '---', '---', '---', '---'),
  );
  for (const r of results.m3 ?? [])
    L.push(row(r.set, r.tokens, r.variant, r.median, r.p95, r.matches));
  const m4 = results.m4;
  if (m4) {
    L.push(
      '',
      '### M4: fuzzy statement (page + count, one scan; 10 runs per token)',
      '',
      `pg_trgm: ${m4.trusted.join('; ')}. ${m4.datctype}.`,
      '',
      row('theta', 'prefilter', 'token', 'median', 'p95', 'rows returned'),
      row('---', '---', '---', '---', '---', '---'),
    );
    for (const t of m4.timing)
      L.push(
        row(
          t.theta,
          t.prefilter ? 'on' : 'off',
          `${t.tok} (${t.desc})`,
          t.median,
          t.p95,
          t.matches,
        ),
      );
    L.push(
      '',
      'Pooled (median of medians / worst p95):',
      '',
      row('theta', 'prefilter', 'median', 'worst p95'),
      row('---', '---', '---', '---'),
    );
    for (const t of m4.pooled)
      L.push(row(t.theta, t.prefilter ? 'on' : 'off', t.median, t.p95));
    L.push(
      '',
      'Shape S (also confirms word_similarity on the readable segments), theta 0.5, prefilter on:',
      '',
      row('token', 'median', 'p95'),
      row('---', '---', '---'),
    );
    for (const t of m4.shapeS) L.push(row(t.tok, t.median, t.p95));
    L.push(
      '',
      'Recall, precision and prefilter equality over the typo set (60 Latin, 20 Greek, 20 Cyrillic typos of words present in the data; ground truth = rows whose first name, last name or city is within Levenshtein distance 2 of the typed word, 1 for 3-letter words; en_US.utf8 database, 100k-row tenant):',
      '',
      row(
        'theta',
        'script',
        'queries',
        'prefilter on = off',
        'recall %',
        'precision %',
        'avg rows returned',
        'queries returning nothing',
      ),
      row('---', '---', '---', '---', '---', '---', '---', '---'),
    );
    for (const t of m4.summary)
      L.push(
        row(
          t.theta,
          t.script,
          t.queries,
          t.prefilterEquality,
          t.recall,
          t.precision,
          t.avgReturned,
          t.emptyResults,
        ),
      );
    const diff = m4.rows.filter((x) => !x.same);
    L.push(
      '',
      `Queries where prefilter-on and prefilter-off returned different rows (${diff.length} of ${m4.rows.length}): ` +
        (diff
          .map(
            (x) =>
              `${x.typo}/${x.word} theta ${x.theta}: ${x.returnedOn} vs ${x.returnedOff}`,
          )
          .join('; ') || 'none') +
        '.',
    );
    L.push(
      '',
      'Locale (N9): the same typo set on a 20k-row copy in two databases (recall % of rows, theta 0.5):',
      '',
      row('database', 'Latin', 'Greek', 'Cyrillic'),
      row('---', '---', '---', '---'),
    );
    for (const d of m4.locale ?? [])
      L.push(
        row(
          `${d.db} (datctype ${d.datctype})`,
          ...['latin', 'greek', 'cyrillic'].map(
            (k) =>
              `${d.byScript[k].recallPct}% (${d.byScript[k].queriesFindingNothing}/${d.byScript[k].queries} found nothing)`,
          ),
        ),
      );
  }
  const m5 = results.m5;
  if (m5) {
    L.push(
      '',
      '### M5: rebuild of a 12-field key on a populated shared table, with a reader and a writer probing every few ms',
      '',
      'Rows are pooled across all tenants of the table. The runtime role sees about half of them. "Blocked" is the longest single statement latency seen by the probe.',
      '',
      row(
        'pooled rows',
        'rebuild #',
        'ALTER ms',
        'reader max blocked ms',
        'writer max blocked ms',
        'attnum of key after',
      ),
      row('---', '---', '---', '---', '---', '---'),
    );
    for (const r of m5.rebuilds)
      L.push(
        row(
          r.rows,
          r.rep,
          r.alterMs,
          r.readerMaxBlockMs,
          r.writerMaxBlockMs,
          r.attnum,
        ),
      );
    L.push(
      '',
      `Single statement \`DROP COLUMN k, ADD COLUMN k ... GENERATED ... STORED\` accepted: yes (every row above). ${m5.setExpressionAvailable}. Column cap on a 3-column table, rebuilt in a loop: ${m5.columnCap?.notice}; max attnum ${m5.columnCap?.maxAttnum}.`,
    );
  }
  if (results.m5b) {
    const b = results.m5b;
    L.push(
      '',
      `### M5b: where the per-row key cost goes (superuser, no RLS, ${b.rows} rows, median of 3 full scans, ms)`,
      '',
      row('expression', 'ms'),
      row('---', '---'),
      row('fold(name) only', b.fold_name_ms),
      row('lower(name)', b.lower_name_ms),
      row('nsm_search_key_v1(name)', b.v1_name_ms),
      row('full 12-field key expression', b.key12_ms),
      row('nsm_search_key_v1b(name) (ASCII fast path)', b.v1b_name_ms),
      row('full 12-field key with the fast path', b.key12b_ms),
      row(
        'rows where v1 and fast path differ (12 fields)',
        b.fastPathMismatches,
      ),
    );
  }
  if (results.m5c) {
    L.push(
      '',
      '### M5c: the same rebuild with the ASCII fast-path normaliser (nsm_search_key_v1b), ALTER time = blocking time (median / all reps, ms)',
      '',
      row('pooled rows', 'rebuild ms (each rep)'),
      row('---', '---'),
    );
    for (const n of [...new Set(results.m5c.map((r) => r.rows))])
      L.push(
        row(
          n,
          results.m5c
            .filter((r) => r.rows === n)
            .map((r) => r.alterMs)
            .join(' / '),
        ),
      );
  }
  writeFileSync(join(here, MD), L.join('\n') + '\n');
  const P = [];
  for (const [grp, list] of Object.entries(results.plans ?? {}))
    for (const p of list)
      P.push(`=== ${grp}: ${p.title}\n${p.sql}\n\n${p.text}\n`);
  writeFileSync(join(here, PL), P.join('\n'));
  console.log('wrote', MD, PL);
}

/** M5c: the same rebuild as M5 with the ASCII fast-path normaliser. Blocking equals the ALTER time (M5 showed readers and writers blocked for the whole statement), so only the ALTER is timed. */
function m5c() {
  const cols12 = CUST_COLS.map((c, i) => [c, i]);
  const expr = keyExpr(cols12).replaceAll(
    'nsm_search_key_v1',
    'nsm_search_key_v1b',
  );
  const out = [];
  for (const n of [10000, 25000, ROWS])
    for (let rep = 1; rep <= (n === ROWS ? 1 : 3); rep++) {
      const o = psql(
        'postgres',
        'postgres',
        `SET ROLE nsm_owner; SET statement_timeout = 0;\nSELECT clock_timestamp() AS t0 \\gset\nALTER TABLE north_star_module.rb${n} DROP COLUMN nsm_search_key, ADD COLUMN nsm_search_key text COLLATE "C" GENERATED ALWAYS AS (${expr}) STORED;\nSELECT round(1000 * extract(epoch FROM clock_timestamp() - :'t0'::timestamptz)::numeric, 1);`,
      ).trim();
      out.push({ rows: n, rep, alterMs: Number(o.split('\n').pop()) });
      console.log(out.at(-1));
    }
  results.m5c = out;
  save();
}

function down() {
  try {
    sh(['docker', 'rm', '-f', NAME]);
  } catch {
    /* gone */
  }
}

async function run(c) {
  if (c === 'up') await up();
  else if (c === 'load') await load();
  else if (c === 'm1') m1();
  else if (c === 'm1b') m1b();
  else if (c === 'm3') m3();
  else if (c === 'm4') await m4();
  else if (c === 'm5') await m5();
  else if (c === 'm5b') m5b();
  else if (c === 'm5c') m5c();
  else if (c === 'report') report();
  else if (c === 'down') down();
  else throw new Error(`unknown command ${c}`);
}
if (cmd === 'all')
  for (const c of ['up', 'load', 'm1', 'm3', 'm4', 'm5']) await run(c);
else await run(cmd);
// m4 starts an async locale pass; give it time to settle
await new Promise((r) => setTimeout(r, 500));
