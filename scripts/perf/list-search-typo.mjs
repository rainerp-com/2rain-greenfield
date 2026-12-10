#!/usr/bin/env node
// LIST-SEARCH-TYPO-DESIGN measurement harness (docs/design-notes/LIST-SEARCH-TYPO.md).
//
// Correct the QUERY, not every row: a per-tenant, per-company, per-record-type vocabulary of
// normalised words kept as a one-edit deletion index; a typed token of 4+ code points is mapped to
// vocabulary words at OSA distance 1, and only when the exact tier is thin does a second statement
// run with the corrected words.
//
// Nothing here touches db/migrations or product code. Not part of any CI shard.
//
// What it measures against: the EXACT statement PR 225 (LIST-SEARCH-1) ships. The tokeniser, the
// key expression, the segment tags and the predicate builder are IMPORTED from that branch
// (git show <ref>:<path>, three files, imports rewritten to .ts), never re-implemented:
//   packages/canonical-model/src/search-key.ts        parseSearchText, searchKeyExpressionSql, tags
//   packages/canonical-model/src/unicode-case-fold.ts
//   packages/postgres-provider/src/search-key-predicate.ts   buildSearchKeyPredicate
// The page statement is the one `listSharedRecords` builds (module-runtime-interpreter.ts
// :10255-10268 page, :10305-10320 count): archive predicate, company set `= ANY(uuid[])`, the
// key predicate (LIKE + segment-confined regex), ORDER BY the list sort then id, LIMIT 51.
//
//   node --experimental-strip-types scripts/perf/list-search-typo.mjs all --out=<dir>
//   commands: up | load | vocab | write | concurrency | lookup | scan | cap | ident | overlap | dense | recall | locale | report | all
//   options:  --ls1=<git ref of PR 225's branch> --rows=100000 --reps=25 --host=<socket dir> --port=5433
import { spawnSync, spawn } from 'node:child_process';
import console from 'node:console';
import process from 'node:process';
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  chmodSync,
} from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout } from 'node:timers';

const args = process.argv.slice(2);
const cmd = args[0] ?? 'all';
const opt = (k, d) => {
  const a = args.find((x) => x.startsWith(`--${k}=`));
  return a ? a.slice(k.length + 3) : d;
};
const OUT = resolve(opt('out', './tmp/list-search-typo'));
const ROWS = Number(opt('rows', '100000'));
const REPS = Number(opt('reps', '25'));
const PGHOST = opt('host', process.env.PGHOST ?? '/var/run/postgresql');
const PGPORT = opt('port', process.env.PGPORT ?? '5433');
const LS1_REF = opt('ls1', 'origin/packet/LIST-SEARCH-1');
const OTHER_TENANTS = 99;
const OTHER_ROWS = 1000;
mkdirSync(OUT, { recursive: true });
chmodSync(OUT, 0o755);
const RESULTS = join(OUT, 'results.json');
const results = existsSync(RESULTS)
  ? JSON.parse(readFileSync(RESULTS, 'utf8'))
  : {};
const save = () => writeFileSync(RESULTS, JSON.stringify(results, null, 1));

const T0 = '00000000-0000-4000-8000-000000000000';
const ENV = '11111111-1111-4111-8111-111111111111';
const CO_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CO_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const NIL = '00000000-0000-0000-0000-000000000000';
const DB = 'lst';
const DBC = 'lstc';
const RS = '\u001e';
const US = '\u001f';

// ---------------------------------------------------------------- the shipped modules (PR 225)
function loadShippedSources() {
  const dir = join(OUT, 'ls1');
  const files = [
    'packages/canonical-model/src/search-key.ts',
    'packages/canonical-model/src/unicode-case-fold.ts',
    'packages/postgres-provider/src/search-key-predicate.ts',
  ];
  for (const f of files) {
    const src = spawnSync('git', ['show', `${LS1_REF}:${f}`], {
      encoding: 'utf8',
      maxBuffer: 1 << 28,
    });
    if (src.status !== 0)
      throw new Error(`git show ${LS1_REF}:${f}\n${src.stderr}`);
    const to = join(dir, f);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, src.stdout.replace(/(from '\.[^']*)\.js'/g, "$1.ts'"));
  }
  const sha = spawnSync('git', ['rev-parse', LS1_REF], { encoding: 'utf8' });
  return { dir, sha: sha.stdout.trim() };
}
const shipped = loadShippedSources();
const K = await import(
  pathToFileURL(join(shipped.dir, 'packages/canonical-model/src/search-key.ts'))
);
const FOLD = await import(
  pathToFileURL(
    join(shipped.dir, 'packages/canonical-model/src/unicode-case-fold.ts'),
  )
);
const P = await import(
  pathToFileURL(
    join(shipped.dir, 'packages/postgres-provider/src/search-key-predicate.ts'),
  )
);

// ---------------------------------------------------------------- psql plumbing
function sh(argv, input) {
  const r = spawnSync(argv[0], argv.slice(1), {
    input,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
  });
  if (r.status !== 0)
    throw new Error(
      `${argv.join(' ').slice(0, 300)}\n${r.stderr}\n${(r.stdout ?? '').slice(0, 500)}`,
    );
  return r.stdout;
}
const psqlArgs = (user, db) => [
  'psql',
  '-X',
  '-q',
  '-v',
  'ON_ERROR_STOP=1',
  '-h',
  PGHOST,
  '-p',
  PGPORT,
  '-U',
  user,
  '-d',
  db,
];
const psql = (user, db, sql) =>
  sh([...psqlArgs(user, db), '-At', '-f', '-'], sql);
const su = (sql, db = DB) => psql('postgres', db, sql);
const SETT = `SET north_star.tenant_id='${T0}'; SET north_star.environment_id='${ENV}';\n`;
const RT = 'north_star_module_runtime';
const MAINT = 'nsm_maint';
const rt = (sql, db = DB) => psql(RT, db, SETT + sql);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor((s.length - 1) / 2)];
};
const p95 = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)];
};
const r1 = (x) => Math.round(x * 10) / 10;
const pct = (a, b) => (b === 0 ? null : r1((100 * a) / b));
const stat = (t) => ({
  median: r1(median(t)),
  p95: r1(p95(t)),
  max: r1(Math.max(...t)),
  n: t.length,
});
const sqlStr = (s) => `'${s.replaceAll("'", "''")}'`;
const sqlArr = (a) => `ARRAY[${a.map(sqlStr).join(',')}]::text[]`;

/** Run a group of statements REPS+1 times in one session; the first round is discarded.
 * Returns one array of ms samples per statement of the group. */
function timedGroup(stmts, reps = REPS, setup = '', db = DB, user = RT) {
  let body = `${user === 'postgres' ? '' : SETT}${setup}\n\\timing on\n\\o /dev/null\n`;
  for (let i = 0; i <= reps; i++) for (const s of stmts) body += `${s};\n`;
  const out = sh([...psqlArgs(user, db), '-f', '-'], body);
  const t = [...out.matchAll(/Time: ([0-9.]+) ms/g)].map((m) => Number(m[1]));
  if (t.length !== (reps + 1) * stmts.length)
    throw new Error(
      `timing parse: got ${t.length} of ${(reps + 1) * stmts.length}`,
    );
  const per = stmts.map(() => []);
  for (let i = stmts.length; i < t.length; i++)
    per[i % stmts.length].push(t[i]);
  return per;
}
const timed = (sql, reps, setup, db, user) =>
  timedGroup([sql], reps, setup, db, user)[0];
const MODES = {
  parallel: '',
  'parallel-bitmap': 'SET enable_indexscan = off;',
  serial: 'SET max_parallel_workers_per_gather = 0;',
  'serial-bitmap':
    'SET max_parallel_workers_per_gather = 0; SET enable_indexscan = off;',
};

/** Run many SELECTs in one session; each result row is prefixed with `#<index>|`. */
function batch(user, db, sqls) {
  let body = user === 'postgres' ? '' : SETT;
  sqls.forEach((s, i) => {
    body += `SELECT '#${i}|' || q::text FROM (${s}) q(q);\n`;
  });
  const out = sh([...psqlArgs(user, db), '-At', '-f', '-'], body);
  const res = sqls.map(() => []);
  for (const line of out.split('\n')) {
    const m = /^#(\d+)\|(.*)$/.exec(line);
    if (m) res[Number(m[1])].push(m[2]);
  }
  return res;
}

// ---------------------------------------------------------------- normaliser (the shipped function body)
const lit = (v) => `'${v.replaceAll("'", "''")}'::text`;
/** The materializer's fold expression over a value expression (translate, then the expansions). */
function foldExpr(v) {
  let f = `translate(${v}, ${lit(FOLD.UNICODE_CASE_FOLD_SIMPLE_SOURCES)}, ${lit(FOLD.UNICODE_CASE_FOLD_SIMPLE_TARGETS)})`;
  for (const [s, t] of FOLD.UNICODE_CASE_FOLD_EXPANSIONS)
    f = `replace(${f}, ${lit(s)}, ${lit(t)})`;
  return f;
}
const REMOVE_BODY = (() => {
  const src = K.searchKeyFunctionSource(() => 'x');
  const m = /COLLATE "C", '\[(.*?)\]', '', 'g'\)/s.exec(src);
  if (!m)
    throw new Error('cannot read the removed ranges from the shipped function');
  return m[1];
})();
const REMOVE = `[${REMOVE_BODY}]`;
const ACCENT_FROM = K.SEARCH_KEY_ACCENT_SOURCES;
const ACCENT_TO = K.SEARCH_KEY_ACCENT_TARGETS;

function functionsSql() {
  return `
CREATE FUNCTION north_star_module.nsm_unicode_case_fold_v1(value text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $f$SELECT ${foldExpr('value')}$f$;
-- nsm_search_key_v1: the body PR 225's materializer creates (searchKeyFunctionSource), verbatim.
CREATE FUNCTION north_star_module.nsm_search_key_v1(value text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog
  AS $f$${K.searchKeyFunctionSource((v) => `north_star_module.nsm_unicode_case_fold_v1(${v})`)}$f$;
-- The vocabulary's word splitter: the same fold, accent table and removal ranges as v1,
-- but the removed ranges SPLIT instead of being deleted. Words of 3-32 code points, no ASCII digit.
CREATE FUNCTION north_star_module.nsm_search_words_v1(value text) RETURNS text[]
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $f$
  SELECT coalesce(array_agg(DISTINCT w), '{}') FROM regexp_split_to_table(
    CASE WHEN value COLLATE "C" ~ '^[\\u0001-\\u007f]*$' THEN lower(value COLLATE "C")
         ELSE translate(north_star_module.nsm_unicode_case_fold_v1(left(value, 500)), ${lit(ACCENT_FROM)}, ${lit(ACCENT_TO)})::text COLLATE "C" END,
    '${REMOVE}+') w
  WHERE char_length(w) BETWEEN 3 AND 32 AND w !~ '[0-9]' $f$;
-- Deletion neighbourhood (distance 1): the word itself and every one-code-point deletion.
CREATE FUNCTION north_star_module.nsm_search_deletes_v1(word text) RETURNS text[]
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $f$
  SELECT array_agg(DISTINCT d) FROM (SELECT word UNION ALL
    SELECT overlay(word PLACING '' FROM i FOR 1) FROM generate_series(1, char_length(word)) i) x(d) $f$;`;
}

// ---------------------------------------------------------------- the tables (PR 225's key, tags and roles)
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
const ITEM_COLS = ['name', 'code', 'description', 'brand'];
/** Per table: its text columns, the display and identifier roles, and the v1 vocabulary fields. */
const TABLES = {
  cust: {
    cols: CUST_COLS,
    identifier: ['code'],
    scoped: true,
    vocab: ['name', 'first_name', 'last_name', 'address_line', 'city'],
  },
  cust2: {
    cols: CUST_COLS,
    identifier: ['code'],
    scoped: true,
    vocab: ['name', 'first_name', 'last_name', 'address_line', 'city'],
  },
  cust_nt: { cols: CUST_COLS, identifier: ['code'], scoped: true, vocab: [] },
  cust_dir: {
    cols: CUST_COLS,
    identifier: ['code'],
    scoped: true,
    vocab: ['name', 'first_name', 'last_name', 'address_line', 'city'],
  },
  item: {
    cols: ITEM_COLS,
    identifier: ['code'],
    scoped: false,
    vocab: ['name'],
  },
};
const tagOf = (col) => K.searchKeySegmentTag(col);
const segmentsOf = (table) =>
  TABLES[table].cols.map((c) => ({
    role:
      c === 'name'
        ? 'display'
        : TABLES[table].identifier.includes(c)
          ? 'identifier'
          : 'text',
    sourceColumn: c,
    tag: tagOf(c),
  }));
const keyTarget = (table) => ({
  physicalName: 'nsm_search_key',
  segments: segmentsOf(table),
});
const quoteId = (s) => `"${s}"`;
const keyExprSql = (table) =>
  K.searchKeyExpressionSql(
    segmentsOf(table).map((s) => ({
      sourceColumn: s.sourceColumn,
      tag: s.tag,
    })),
    quoteId,
  );

function rlsSql(table, grants) {
  return `ALTER TABLE north_star_module.${table} OWNER TO nsm_owner;
ALTER TABLE north_star_module.${table} ENABLE ROW LEVEL SECURITY;
ALTER TABLE north_star_module.${table} FORCE ROW LEVEL SECURITY;
CREATE POLICY p ON north_star_module.${table} FOR ALL TO north_star_module_runtime, ${MAINT}
  USING (tenant_id = north_star_internal.trusted_tenant_id() AND environment_id = north_star_internal.trusted_environment_id())
  WITH CHECK (tenant_id = north_star_internal.trusted_tenant_id() AND environment_id = north_star_internal.trusted_environment_id());
${grants}`;
}
const tableDdl = (table) => `CREATE TABLE north_star_module.${table} (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, id uuid NOT NULL, company_id uuid NOT NULL, archived_at timestamptz,
  status varchar(20) NOT NULL DEFAULT 'active',
  ${TABLES[table].cols.map((c) => `${c} varchar(${c === 'notes' || c === 'description' ? 1000 : 255})`).join(', ')},
  nsm_search_key text COLLATE "C" GENERATED ALWAYS AS (${keyExprSql(table)}) STORED,
  PRIMARY KEY (tenant_id, environment_id, id));`;
const bizGrants = (table) =>
  `GRANT SELECT, INSERT, UPDATE ON north_star_module.${table} TO north_star_module_runtime;
GRANT SELECT ON north_star_module.${table} TO ${MAINT};`;

// ---- the vocabulary: ONE storage shape, the design note's (§2.1)
function vocabDdl() {
  return `
CREATE TABLE north_star_module.nsm_search_vocab (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, entity text COLLATE "C" NOT NULL, company_id uuid NOT NULL,
  del text COLLATE "C" NOT NULL, tag text COLLATE "C" NOT NULL, word text COLLATE "C" NOT NULL, n integer NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, environment_id, entity, company_id, del, tag, word));
-- the append-only log the statement trigger writes (no unique index: a plain insert never waits for another transaction)
CREATE TABLE north_star_module.nsm_search_vocab_pending (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, entity text COLLATE "C" NOT NULL, company_id uuid NOT NULL,
  tag text COLLATE "C" NOT NULL, word text COLLATE "C" NOT NULL);
CREATE INDEX nsm_search_vocab_pending_scope ON north_star_module.nsm_search_vocab_pending (tenant_id, environment_id, entity);
${rlsSql(
  'nsm_search_vocab',
  `GRANT SELECT ON north_star_module.nsm_search_vocab TO north_star_module_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON north_star_module.nsm_search_vocab TO ${MAINT};`,
)}
${rlsSql(
  'nsm_search_vocab_pending',
  `GRANT INSERT ON north_star_module.nsm_search_vocab_pending TO north_star_module_runtime;
GRANT SELECT, UPDATE, DELETE ON north_star_module.nsm_search_vocab_pending TO ${MAINT};`,
)}`;
}
/** Alternatives-only index (B, C, D scan the vocabulary rows; the design itself does not carry it). */
const ALT_INDEX = `CREATE INDEX nsm_search_vocab_words ON north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, tag, word) WHERE del = word;`;

const vocabFields = (table) => TABLES[table].vocab.map((c) => [tagOf(c), c]);
/** (tenant, environment, entity, company, tag, word, n) of every word in a table's vocabulary fields. */
function liveSelect(table, where = 'true') {
  const comp = TABLES[table].scoped ? 's.company_id' : `'${NIL}'::uuid`;
  return `SELECT s.tenant_id, s.environment_id, '${table}'::text AS entity, ${comp} AS company_id, x.tag, w AS word, count(*)::int AS n
   FROM north_star_module.${table} s
   CROSS JOIN LATERAL (VALUES ${vocabFields(table)
     .map(([t, c]) => `(${sqlStr(t)}::text, s.${c})`)
     .join(', ')}) x(tag, v)
   CROSS JOIN LATERAL unnest(north_star_module.nsm_search_words_v1(x.v)) w
   WHERE x.v IS NOT NULL AND ${where} GROUP BY 1, 2, 3, 4, 5, 6`;
}
/** The statement trigger of the design: log the (word, tag) pairs the committed vocabulary does not hold. */
function pendingTriggerDdl(table) {
  const comp = TABLES[table].scoped ? 's.company_id' : `'${NIL}'::uuid`;
  return `
CREATE FUNCTION north_star_module.${table}_vocab() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
BEGIN
  INSERT INTO north_star_module.nsm_search_vocab_pending (tenant_id, environment_id, entity, company_id, tag, word)
  SELECT DISTINCT s.tenant_id, s.environment_id, '${table}', ${comp}, x.tag, w
  FROM nt s CROSS JOIN LATERAL (VALUES ${vocabFields(table)
    .map(([t, c]) => `(${sqlStr(t)}::text, s.${c})`)
    .join(', ')}) x(tag, v)
  CROSS JOIN LATERAL unnest(north_star_module.nsm_search_words_v1(x.v)) w
  WHERE x.v IS NOT NULL AND NOT EXISTS (SELECT 1 FROM north_star_module.nsm_search_vocab v
    WHERE v.tenant_id = s.tenant_id AND v.environment_id = s.environment_id AND v.entity = '${table}'
      AND v.company_id = ${comp} AND v.del = w AND v.tag = x.tag AND v.word = w);
  RETURN NULL;
END $f$;
CREATE TRIGGER ${table}_vocab_ins AFTER INSERT ON north_star_module.${table} REFERENCING NEW TABLE AS nt FOR EACH STATEMENT EXECUTE FUNCTION north_star_module.${table}_vocab();
CREATE TRIGGER ${table}_vocab_upd AFTER UPDATE ON north_star_module.${table} REFERENCING NEW TABLE AS nt FOR EACH STATEMENT EXECUTE FUNCTION north_star_module.${table}_vocab();`;
}
/** The REJECTED shape (the first design): the trigger inserts straight into the vocabulary. Kept for the contrast. */
function directTriggerDdl(table) {
  const comp = TABLES[table].scoped ? 's.company_id' : `'${NIL}'::uuid`;
  return `
CREATE FUNCTION north_star_module.${table}_vocab() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
BEGIN
  INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, del, tag, word)
  SELECT w.tenant_id, w.environment_id, w.entity, w.company_id, d, w.tag, w.word FROM (
    SELECT DISTINCT s.tenant_id, s.environment_id, '${table}'::text AS entity, ${comp} AS company_id, x.tag, w AS word
    FROM nt s CROSS JOIN LATERAL (VALUES ${vocabFields(table)
      .map(([t, c]) => `(${sqlStr(t)}::text, s.${c})`)
      .join(', ')}) x(tag, v)
    CROSS JOIN LATERAL unnest(north_star_module.nsm_search_words_v1(x.v)) w WHERE x.v IS NOT NULL) w
  CROSS JOIN LATERAL unnest(north_star_module.nsm_search_deletes_v1(w.word)) d
  ON CONFLICT DO NOTHING;
  RETURN NULL;
END $f$;
CREATE TRIGGER ${table}_vocab_ins AFTER INSERT ON north_star_module.${table} REFERENCING NEW TABLE AS nt FOR EACH STATEMENT EXECUTE FUNCTION north_star_module.${table}_vocab();`;
}
const VOCAB_PK = '1, 2, 3, 4, 5, 6, 7';
/** Drain: the runner moves a batch of pending words into the vocabulary, in primary-key order, one transaction. */
const drainSql = (entity, batch = 5000) => `
WITH d AS (DELETE FROM north_star_module.nsm_search_vocab_pending p WHERE p.ctid IN (
    SELECT ctid FROM north_star_module.nsm_search_vocab_pending WHERE tenant_id = '${T0}' AND environment_id = '${ENV}' AND entity = '${entity}'
    LIMIT ${batch} FOR UPDATE SKIP LOCKED) RETURNING p.tenant_id, p.environment_id, p.entity, p.company_id, p.tag, p.word),
 w AS (SELECT DISTINCT * FROM d)
INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, del, tag, word, n)
SELECT w.tenant_id, w.environment_id, w.entity, w.company_id, x.del, w.tag, w.word, 1 FROM w
CROSS JOIN LATERAL unnest(north_star_module.nsm_search_deletes_v1(w.word)) x(del) ORDER BY ${VOCAB_PK} ON CONFLICT DO NOTHING`;

// ---- data generator for slice 0's 100k-row data set, verbatim from LIST-SEARCH-0 (slice 0 comparability)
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
  return `UPDATE north_star_module.${table} t SET notes = 'zephyrquill ' || coalesce(t.notes, ''), ref1 = 'harborline', serial = 'tangleroot'
  WHERE (tenant_id, id) IN (SELECT tenant_id, id FROM north_star_module.${table} WHERE tenant_id = '${T0}' ORDER BY md5(id::text) LIMIT 20);`;
}

// ---- typo set, verbatim from slice 0
const rngSeed = (s) => () =>
  (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
function typoOf(word, rnd) {
  const ch = [...word];
  const kind = Math.floor(rnd() * 4);
  const i = 1 + Math.floor(rnd() * Math.max(1, ch.length - 2));
  if (kind === 0 && ch.length > 3) ch.splice(i, 1);
  else if (kind === 1) {
    [ch[i - 1], ch[i]] = [ch[i], ch[i - 1]];
  } else if (kind === 2) ch.splice(i, 0, ch[i]);
  else ch[i] = String.fromCodePoint(ch[i].codePointAt(0) + 1);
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

// ---- the dense, realistic vocabulary (amendment 5): dictionary-derived pools, Zipf-distributed use
const mulberry = (a) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
function readDict(name) {
  const p = `/usr/share/dict/${name}`;
  if (!existsSync(p))
    throw new Error(
      `${p} is missing: apt-get install wamerican wfrench wspanish witalian wngerman`,
    );
  return readFileSync(p, 'utf8').split('\n').filter(Boolean);
}
function shuffled(list, rnd) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function zipf(pool, s, rnd) {
  const cum = new Float64Array(pool.length);
  let t = 0;
  for (let i = 0; i < pool.length; i++) cum[i] = t += 1 / Math.pow(i + 1, s);
  return () => {
    const x = rnd() * t;
    let lo = 0,
      hi = cum.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (cum[m] < x) lo = m + 1;
      else hi = m;
    }
    return pool[lo];
  };
}
const cap = (w) => w[0].toUpperCase() + w.slice(1);
function densePools(rnd) {
  const en = readDict('words');
  const cs = /^[\p{L}]{3,14}$/u;
  const upper = en.filter((w) => /^[A-Z][a-z]{2,13}$/.test(w));
  const lower = en.filter((w) => /^[a-z]{3,14}$/.test(w));
  const de = readDict('ngerman').filter((w) => /^[A-Z][a-z]{3,10}$/.test(w));
  const it = readDict('italian').filter((w) => /^[A-Z][a-z]{2,13}$/.test(w));
  const others = ['french', 'spanish', 'italian']
    .flatMap((f) => readDict(f))
    .filter((w) => cs.test(w) && w === w.toLowerCase());
  return {
    surname: shuffled([...upper, ...de.slice(0, 22000), ...it], rnd),
    given: shuffled([...upper.slice(0, 6000), ...it], rnd).slice(0, 5000),
    city: shuffled(
      [
        ...upper,
        ...shuffled(others, rnd)
          .slice(0, 6000)
          .map((w) => cap(w)),
      ],
      rnd,
    ).slice(0, 9000),
    street: shuffled(
      [...upper, ...shuffled(lower, rnd).slice(0, 12000).map(cap)],
      rnd,
    ),
    common: shuffled(lower, rnd),
    multi: shuffled(others, rnd),
  };
}
const CSV_COLS = {
  cust2: [
    'tenant_id',
    'environment_id',
    'id',
    'company_id',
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
  ],
  item: [
    'tenant_id',
    'environment_id',
    'id',
    'company_id',
    'name',
    'code',
    'description',
    'brand',
  ],
};
const csvCell = (v) =>
  v === null ? '' : `"${String(v).replaceAll('"', '""')}"`;
/** Writes the dense customer and item CSVs; returns {file, rows} per table. */
function denseCsv() {
  const rnd = mulberry(20261210);
  const pools = densePools(rnd);
  const surname = zipf(pools.surname, 1.0, rnd);
  const given = zipf(pools.given, 1.0, rnd);
  const city = zipf(pools.city, 1.0, rnd);
  const street = zipf(pools.street, 0.8, rnd);
  const trade = zipf(pools.common.slice(0, 6000), 0.9, rnd);
  const noteWord = zipf(pools.common, 0.8, rnd);
  const itemWord = zipf(pools.common, 0.75, rnd);
  const itemMulti = zipf(pools.multi, 0.8, rnd);
  const brand = zipf(pools.surname.slice(0, 4000), 0.9, rnd);
  const SUFFIX = ['Co', 'Ltd', 'Inc', 'GmbH', 'SA', 'Supply', 'Services'];
  const ROAD = ['Street', 'Avenue', 'Road', 'Lane', 'Way', 'Drive', 'Court'];
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const files = {};
  const write = (table, rowsPerTenant, mk) => {
    const lines = [];
    const tenants = [[T0, rowsPerTenant]];
    for (let g = 1; g <= OTHER_TENANTS; g++)
      tenants.push([
        `${g.toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`,
        Math.round(rowsPerTenant / 100),
      ]);
    for (const [tid, n] of tenants)
      for (let i = 1; i <= n; i++)
        lines.push(mk(tid, i).map(csvCell).join(','));
    const file = join(OUT, `${table}.csv`);
    writeFileSync(file, lines.join('\n') + '\n');
    chmodSync(file, 0o644);
    files[table] = { file, rows: lines.length };
  };
  write('cust2', ROWS, (tid, i) => {
    const f = given(),
      l = surname();
    const company = rnd() < 0.3;
    const nm = company ? `${l} ${cap(trade())} ${pick(SUFFIX)}` : `${f} ${l}`;
    const sn = street();
    return [
      tid,
      ENV,
      mdId('c2' + tid + i),
      rnd() < 0.5 ? CO_A : CO_B,
      nm,
      `C-${String(i).padStart(6, '0')}`,
      f,
      l,
      `+1 (555) ${String(Math.floor(rnd() * 1000)).padStart(3, '0')}-${String(Math.floor(rnd() * 10000)).padStart(4, '0')}`,
      `${f}.${l}${i % 97}@example.com`.toLowerCase(),
      `${Math.floor(rnd() * 9000) + 1} ${sn} ${pick(ROAD)}`,
      city(),
      rnd() < 0.4
        ? null
        : Array.from({ length: 3 + Math.floor(rnd() * 10) }, noteWord).join(
            ' ',
          ),
      rnd() < 0.5 ? null : `R${(i * 7) % 100000}`,
      rnd() < 0.8 ? null : `X-${i % 5000}`,
      rnd() < 0.7 ? null : `SN${i}z`,
    ];
  });
  write('item', Math.round(ROWS * 0.6), (tid, i) => {
    const k = 2 + Math.floor(rnd() * 3);
    const words = Array.from({ length: k }, () =>
      rnd() < 0.12 ? itemMulti() : itemWord(),
    );
    return [
      tid,
      ENV,
      mdId('it' + tid + i),
      NIL,
      cap(words.join(' ')) +
        (rnd() < 0.4 ? ` ${pick(['2in', '10mm', 'xl', '12v'])}` : ''),
      `IT-${String(i).padStart(6, '0')}`,
      Array.from({ length: 5 + Math.floor(rnd() * 10) }, itemWord).join(' '),
      brand(),
    ];
  });
  return files;
}
function mdId(s) {
  const h = createHash('md5').update(s).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

// ---------------------------------------------------------------- OSA, deletions, the candidate rule
function osa(a, b, max) {
  const s = [...a],
    t = [...b];
  if (Math.abs(s.length - t.length) > max) return max + 1;
  const n = s.length,
    m = t.length;
  let pp = new Array(m + 1).fill(0),
    p = Array.from({ length: m + 1 }, (_, j) => j),
    c = new Array(m + 1);
  for (let i = 1; i <= n; i++) {
    c[0] = i;
    let rowMin = c[0];
    for (let j = 1; j <= m; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + cost);
      if (i > 1 && j > 1 && s[i - 1] === t[j - 2] && s[i - 2] === t[j - 1])
        v = Math.min(v, pp[j - 2] + 1);
      c[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    [pp, p, c] = [p, c, pp];
  }
  return p[m];
}
const deletes1 = (w) => {
  const ch = [...w];
  const s = new Set([w]);
  for (let i = 0; i < ch.length; i++)
    s.add([...ch.slice(0, i), ...ch.slice(i + 1)].join(''));
  return [...s];
};
const MIN_TOKEN = 4; // code points
const PER_TOKEN = 3;
const PER_SEARCH = 4;
const SKIP_N = 1; // a token that is itself a word of the scope's vocabulary (n >= SKIP_N rows) is not a typo and is not corrected; 0 = rule off
/** Candidates of one token from lookup rows [{word, n}] (n already summed over tags). */
function candidatesOf(tok, rows, skipN = SKIP_N) {
  if ([...tok].length < MIN_TOKEN) return [];
  const own = rows.find((r) => r.word === tok);
  if (skipN > 0 && own && own.n >= skipN) return [];
  return rows
    .filter((r) => r.word !== tok && osa(tok, r.word, 1) <= 1)
    .sort((a, b) => b.n - a.n || (a.word < b.word ? -1 : 1))
    .slice(0, PER_TOKEN);
}
/** The search cap: each corrected token keeps its best, then the rest by n, 4 in all. */
function capSearch(perToken) {
  const out = perToken.map(() => []);
  const all = [];
  perToken.forEach((c, i) =>
    c.forEach((x, k) => all.push({ i, k, word: x.word, n: x.n })),
  );
  let used = 0;
  for (const x of all.filter((y) => y.k === 0)) {
    if (used >= PER_SEARCH) break;
    out[x.i].push(x.word);
    used++;
  }
  for (const x of all
    .filter((y) => y.k > 0)
    .sort((a, b) => b.n - a.n || (a.word < b.word ? -1 : 1))) {
    if (used >= PER_SEARCH) break;
    out[x.i].push(x.word);
    used++;
  }
  return out;
}

// ---------------------------------------------------------------- the lookup, per variant
/** `scope`: entities = [{entity, tags[]}], companies = uuid[] (a SET, the read scope). */
const scopeSql = (scope) =>
  scope.entities
    .map(
      (e) =>
        `v.entity = ${sqlStr(e.entity)} AND v.company_id = ANY(${sqlArr(scope.companies)}::uuid[]) AND v.tag = ANY(${sqlArr(e.tags)})`,
    )
    .map((w) => `(${w})`)
    .join(' OR ');
const LOOKUP = {
  /** A: deletion neighbourhood, btree equality under forced RLS, no extension. One branch per entity. */
  del: (tok, scope) =>
    scope.entities
      .map(
        (e) =>
          `SELECT v.word, v.n FROM north_star_module.nsm_search_vocab v WHERE v.entity = ${sqlStr(e.entity)} AND v.company_id = ANY(${sqlArr(scope.companies)}::uuid[]) AND v.tag = ANY(${sqlArr(e.tags)}) AND v.del = ANY(${sqlArr(deletes1(tok))})`,
      )
      .join(' UNION ALL '),
  /** B: levenshtein_less_equal over the scope's words (partial index on del = word; no index can serve the distance). */
  lev: (tok, scope) => {
    const L = [...tok].length;
    return `SELECT v.word, v.n FROM north_star_module.nsm_search_vocab v WHERE v.del = v.word AND (${scopeSql(scope)}) AND char_length(v.word) BETWEEN ${L - 2} AND ${L + 2} AND north_star_module.levenshtein_less_equal(${sqlStr(tok)}, v.word, 2) <= 2`;
  },
  /** C: pg_trgm similarity over the scope's words under forced RLS (the GIN index cannot be used). */
  trgm: (tok, scope) =>
    `SELECT v.word, sum(v.n)::int AS n FROM north_star_module.nsm_search_vocab v WHERE v.del = v.word AND (${scopeSql(scope)}) AND north_star_module.similarity(${sqlStr(tok)}, v.word) >= 0.3 GROUP BY v.word ORDER BY max(north_star_module.similarity(${sqlStr(tok)}, v.word)) DESC, v.word LIMIT 8`,
  /** D: fetch the scope's words in the length band, OSA in the server process. */
  client: (tok, scope) => {
    const L = [...tok].length;
    return `SELECT v.word, v.n FROM north_star_module.nsm_search_vocab v WHERE v.del = v.word AND (${scopeSql(scope)}) AND char_length(v.word) BETWEEN ${L - 1} AND ${L + 1}`;
  },
  /** C2: pg_trgm GIN on an RLS-free copy, read as its owner (a definer path); shown for its speed only. */
  trgmGin: (tok, scope) =>
    `SELECT v.word, sum(v.n)::int AS n FROM north_star_module.nsm_search_vocab_open v WHERE v.tenant_id = '${T0}' AND (${scopeSql(scope)}) AND v.word OPERATOR(north_star_module.%) ${sqlStr(tok)} GROUP BY v.word ORDER BY max(north_star_module.similarity(${sqlStr(tok)}, v.word)) DESC, v.word LIMIT 8`,
};
/** Sum n over tags/rows per word. */
const sumWords = (lines) => {
  const m = new Map();
  for (const l of lines) {
    const [w, n] = l.split('|');
    m.set(w, (m.get(w) ?? 0) + Number(n));
  }
  return [...m].map(([word, n]) => ({ word, n }));
};
const pickCandidates = (variant, tok, rows, skipN = SKIP_N) => {
  if ([...tok].length < MIN_TOKEN) return [];
  if (variant === 'trgm' || variant === 'trgmGin')
    return rows
      .filter((r) => r.word !== tok)
      .slice(0, 8)
      .map((r) => r);
  return candidatesOf(tok, rows, skipN);
};
const normCache = new Map();
/** The server normalises typed text with the shipped nsm_search_key_v1; the harness mirrors it with the shipped TS. */
const norm = (tok) => {
  if (!normCache.has(tok)) normCache.set(tok, K.normalizeSearchText(tok));
  return normCache.get(tok);
};
const scopeOf = (table, companies = [CO_A], tags) => ({
  companies: TABLES[table].scoped ? companies : [NIL],
  entities: [
    {
      entity: table,
      tags: tags ?? TABLES[table].vocab.map(tagOf),
    },
  ],
});

// ---------------------------------------------------------------- the statements (PR 225's page + count, T2's close tier)
const SRC = 'table_source';
const inline = (sql, values) =>
  sql.replace(/\$(\d+)/g, (_, k) => sqlStr(String(values[Number(k) - 1])));
const companyAny = (cos) =>
  `${SRC}.company_id = ANY(ARRAY[${cos.map(sqlStr).join(',')}]::uuid[])`;
/** The shipped key predicate for `text` over the table's readable segments. */
function shippedPred(table, text, readable) {
  const values = [];
  const out = P.buildSearchKeyPredicate(
    `${SRC}.nsm_search_key`,
    keyTarget(table),
    new Set(readable ?? TABLES[table].cols),
    text,
    values,
  );
  return out ? inline(out.sql, values) : 'false';
}
/** What an unkeyed selected column (an enum) adds: today's per-row fold, ORed in (searchPredicate :9931-9933). */
const legacyPred = (text) =>
  `north_star_module.nsm_unicode_case_fold_v1(initcap(replace(regexp_replace(${SRC}.status::text, '^.*[.:]', ''), '_', ' '))) LIKE ('%' || replace(replace(replace(north_star_module.nsm_unicode_case_fold_v1(${sqlStr(text)}::text), '!', '!!'), '%', '!%'), '_', '!_') || '%') ESCAPE '!'`;
const FROM_WHERE = (table, cos, search) =>
  `FROM north_star_module.${table} AS ${SRC} WHERE ${SRC}.archived_at IS NULL AND ${companyAny(cos)} AND (${search})`;
const selectList = (table) =>
  `${[SRC + '.id', SRC + '.archived_at', SRC + '.status', ...TABLES[table].cols.map((c) => `${SRC}.${c}`)].join(', ')}, ${TABLES[table].cols.map((c, i) => `${SRC}.${c}::text AS nsm_table_display_${i}`).join(', ')}`;
/** PR 225's list page statement (listSharedRecords :10255-10268). */
function s1Page(table, text, { companies = [CO_A], legacy = false } = {}) {
  const terms = [shippedPred(table, text)];
  if (legacy) terms.push(legacyPred(text));
  return `SELECT ${selectList(table)} ${FROM_WHERE(table, companies, terms.join(' OR '))} ORDER BY ${SRC}.name::text ASC NULLS LAST, ${SRC}.id ASC LIMIT 51 OFFSET 0`;
}
/** PR 225's count statement (:10305-10320), run when the page has more than 50 rows. */
function s1Count(table, text, { companies = [CO_A], legacy = false } = {}) {
  const terms = [shippedPred(table, text)];
  if (legacy) terms.push(legacyPred(text));
  return `SELECT count(*)::text AS total_count ${FROM_WHERE(table, companies, terms.join(' OR '))}`;
}
/** T2's close tier: the shipped predicate per ALTERNATIVE token, ANDed over tokens, never an exact row. */
function s2Close(table, text, cands, { companies = [CO_A], limit = 10 } = {}) {
  const toks = K.parseSearchText(text).tokens;
  if (cands.every((c) => c.length === 0)) return null;
  const one = (tok) => shippedPred(table, tok);
  const per = toks.map((t, i) => {
    const alts = [t, ...(cands[i] ?? [])];
    return alts.length === 1 ? one(t) : `(${alts.map(one).join(' OR ')})`;
  });
  const corrected = per.length === 1 ? per[0] : per.join(' AND ');
  return `SELECT ${selectList(table)} ${FROM_WHERE(table, companies, `(${corrected}) AND NOT (${shippedPred(table, text)})`)} ORDER BY ${SRC}.name::text ASC NULLS LAST, ${SRC}.id ASC LIMIT ${limit}`;
}
/** Ids of every row the close tier would match (no LIMIT), for the recall measure. */
const s2Ids = (table, text, cands, o) => {
  const sql = s2Close(table, text, cands, { ...o, limit: 1000000 });
  return (
    sql &&
    sql.replace(
      /SELECT .*? FROM north_star_module/s,
      `SELECT ${SRC}.id FROM north_star_module`,
    )
  );
};
/** The padding-only identifier match (amendment 1): letters, then digits, with zero exact hits. */
function identPattern(token) {
  const m = /^(\p{L}+)(\d+)$/u.exec(token);
  if (!m) return null;
  const digits = m[2].replace(/^0+/, '');
  if (digits === '') return null;
  return { letters: m[1], digits };
}
function s2Ident(
  table,
  token,
  { companies = [CO_A], prefilter = true, limit = 10 } = {},
) {
  const p = identPattern(token);
  if (!p) return null;
  const tags = segmentsOf(table)
    .filter((s) => s.role === 'identifier')
    .map((s) => s.tag);
  const re = `${RS}(?:${tags.join('|')})${US}${p.letters}0*${p.digits}${RS}`;
  const like = `${SRC}.nsm_search_key LIKE ${sqlStr(`%${p.letters}%${p.digits}${RS}%`)}`;
  const pred = `${prefilter ? `${like} AND ` : ''}${SRC}.nsm_search_key ~ ${sqlStr(re)}`;
  return `SELECT ${selectList(table)} ${FROM_WHERE(table, companies, pred)} AND NOT (${shippedPred(table, token)}) ORDER BY ${SRC}.name::text ASC NULLS LAST, ${SRC}.id ASC LIMIT ${limit}`;
}

// ---------------------------------------------------------------- phases: up, load, vocab, write, concurrency
async function up() {
  for (const db of [DB, DBC]) su(`DROP DATABASE IF EXISTS ${db}`, 'postgres');
  su(
    `DROP ROLE IF EXISTS north_star_module_runtime; DROP ROLE IF EXISTS ${MAINT}; DROP ROLE IF EXISTS nsm_owner;`,
    'postgres',
  );
  su(
    `CREATE ROLE nsm_owner NOLOGIN; CREATE ROLE north_star_module_runtime LOGIN NOSUPERUSER NOBYPASSRLS; CREATE ROLE ${MAINT} LOGIN NOSUPERUSER NOBYPASSRLS;`,
    'postgres',
  );
  su(
    `CREATE DATABASE ${DB} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'en_US.UTF-8' LC_CTYPE 'en_US.UTF-8'`,
    'postgres',
  );
  su(
    `CREATE DATABASE ${DBC} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`,
    'postgres',
  );
  results.env = {
    version: su('SHOW server_version').trim(),
    datctype: su(
      `SELECT datname || ': ' || datcollate || ' / ' || datctype FROM pg_database WHERE datname IN ('${DB}','${DBC}') ORDER BY 1`,
    )
      .trim()
      .split('\n'),
    shared_buffers: su('SHOW shared_buffers').trim(),
    parallel_workers_per_gather: su(
      'SHOW max_parallel_workers_per_gather',
    ).trim(),
    nproc: sh(['nproc']).trim(),
    mem: sh(['bash', '-c', 'free -m | awk \'NR==2{print $2" MiB"}\'']).trim(),
    rows: ROWS,
    reps: REPS,
    ls1Ref: LS1_REF,
    ls1Sha: shipped.sha,
    node: process.version,
  };
  save();
}

async function schema(db, rows, others, tables) {
  su(
    `
CREATE SCHEMA north_star_internal; CREATE SCHEMA north_star_module AUTHORIZATION nsm_owner;
CREATE FUNCTION north_star_internal.trusted_tenant_id() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE SET search_path = pg_catalog
  AS $$ SELECT nullif(current_setting('north_star.tenant_id', true), '')::uuid $$;
CREATE FUNCTION north_star_internal.trusted_environment_id() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE SET search_path = pg_catalog
  AS $$ SELECT nullif(current_setting('north_star.environment_id', true), '')::uuid $$;
GRANT USAGE ON SCHEMA north_star_internal, north_star_module TO north_star_module_runtime, ${MAINT};
GRANT EXECUTE ON FUNCTION north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id() TO north_star_module_runtime, ${MAINT};
CREATE EXTENSION pg_trgm SCHEMA north_star_module;
CREATE EXTENSION fuzzystrmatch SCHEMA north_star_module;
${functionsSql()}
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA north_star_module TO north_star_module_runtime, ${MAINT};`,
    db,
  );
  su(`${tables.map(tableDdl).join('\n')}\n${vocabDdl()}`, db);
  const t0 = performance.now();
  su(custInsert('cust', rows, others, OTHER_ROWS) + plantSql('cust'), db);
  const loadMs = performance.now() - t0;
  su(
    `${tables.map((t) => rlsSql(t, bizGrants(t))).join('\n')}\nVACUUM (ANALYZE) north_star_module.cust;`,
    db,
  );
  return loadMs;
}
const PLANT = `
UPDATE north_star_module.cust SET last_name = 'Quillbrook', name = 'Rhea Quillbrook' WHERE (tenant_id, id) IN (SELECT tenant_id, id FROM north_star_module.cust WHERE tenant_id = '${T0}' AND company_id = '${CO_A}' ORDER BY md5(id::text || 'q') LIMIT 3);
UPDATE north_star_module.cust SET last_name = 'Quilbrook', name = 'Ivo Quilbrook' WHERE (tenant_id, id) IN (SELECT tenant_id, id FROM north_star_module.cust WHERE tenant_id = '${T0}' AND company_id = '${CO_A}' AND last_name <> 'Quillbrook' ORDER BY md5(id::text || 'r') LIMIT 2);
INSERT INTO north_star_module.cust (tenant_id, environment_id, id, company_id, name, code)
  SELECT '${T0}', '${ENV}', md5('so' || c)::uuid, '${CO_A}', 'Plant ' || c, c FROM unnest(ARRAY['SO-000012','SO-000120','SO-12','SO-0012','SO-1200','SO-000123','SO-000013','PO-000012']) c;`;

async function load() {
  const loadMs = await schema(DB, ROWS, OTHER_TENANTS, [
    'cust',
    'cust_nt',
    'cust_dir',
  ]);
  su(PLANT);
  su(`VACUUM (ANALYZE) north_star_module.cust`);
  results.load = { custMs: Math.round(loadMs) };
  save();
}

/** Runs a script as the maintenance role and returns the per-statement times. */
function maintScript(body, db = DB) {
  const out = sh(
    [...psqlArgs(MAINT, db), '-f', '-'],
    `${SETT}\\timing on\n\\o /dev/null\n${body}`,
  );
  return [...out.matchAll(/Time: ([0-9.]+) ms/g)].map((m) => Number(m[1]));
}
/** The sweep: rebuild n and remove stale words of one (tenant, entity), in short transactions (the runner's step). */
function sweep(table, db = DB, chunks = 40) {
  const pkConflict = `ON CONFLICT (tenant_id, environment_id, entity, company_id, del, tag, word) DO UPDATE SET n = EXCLUDED.n WHERE nsm_search_vocab.n IS DISTINCT FROM EXCLUDED.n`;
  const body = `
CREATE TEMP TABLE live AS ${liveSelect(table, `s.tenant_id = '${T0}'`)};
CREATE INDEX ON live (word); ANALYZE live;
SELECT format($q$INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, del, tag, word, n)
  SELECT l.tenant_id, l.environment_id, l.entity, l.company_id, x.del, l.tag, l.word, l.n FROM live l
  CROSS JOIN LATERAL unnest(north_star_module.nsm_search_deletes_v1(l.word)) x(del)
  WHERE l.word >= %L AND (%L::text IS NULL OR l.word < %L) ORDER BY ${VOCAB_PK} ${pkConflict}$q$, lo, hi, hi)
FROM (SELECT min(word) AS lo, lead(min(word)) OVER (ORDER BY min(word)) AS hi
      FROM (SELECT word, ntile(${chunks}) OVER (ORDER BY word) b FROM (SELECT DISTINCT word FROM live) d) x GROUP BY b) c \\gexec
`;
  return maintScript(body, db);
}
/** Stale pass: delete words no row holds any more, 5,000 rows a transaction. Returns [times]. */
function staleSweep(table, db = DB) {
  const times = [];
  for (;;) {
    const out = sh(
      [...psqlArgs(MAINT, db), '-At', '-f', '-'],
      `${SETT}CREATE TEMP TABLE live AS ${liveSelect(table, `s.tenant_id = '${T0}'`)};
CREATE INDEX ON live (company_id, tag, word);
\\timing on
WITH d AS (DELETE FROM north_star_module.nsm_search_vocab v WHERE v.ctid IN (SELECT v2.ctid FROM north_star_module.nsm_search_vocab v2
   WHERE v2.tenant_id = '${T0}' AND v2.environment_id = '${ENV}' AND v2.entity = '${table}'
     AND NOT EXISTS (SELECT 1 FROM live l WHERE l.company_id = v2.company_id AND l.tag = v2.tag AND l.word = v2.word) LIMIT 5000) RETURNING 1)
SELECT count(*) FROM d;`,
    );
    times.push(Number(/Time: ([0-9.]+) ms/.exec(out)?.[1] ?? 0));
    if (Number(out.split('\n')[0]) === 0) break;
  }
  return times;
}
function sizes(tables) {
  return JSON.parse(
    su(`SELECT json_agg(x ORDER BY x.entity) FROM (
      SELECT v.entity,
             count(*) AS vocab_rows,
             count(*) FILTER (WHERE v.del = v.word) AS word_rows,
             count(DISTINCT v.word) FILTER (WHERE v.del = v.word) AS distinct_words,
             (SELECT max(c) FROM (SELECT count(DISTINCT w.word) c FROM north_star_module.nsm_search_vocab w WHERE w.tenant_id = '${T0}' AND w.entity = v.entity AND w.del = w.word GROUP BY w.company_id) q) AS words_in_largest_scope
        FROM north_star_module.nsm_search_vocab v WHERE v.tenant_id = '${T0}' AND v.entity = ANY(${sqlArr(tables)}) GROUP BY v.entity) x`),
  );
}

/** Build the vocabulary from the loaded table with the runner's sweep, size it, and make the synthetic-scale scopes. */
async function vocab() {
  const out = {};
  // 0. the normaliser is the shipped one: SQL output equals the shipped TypeScript output
  const samples = [
    'John Smith',
    'Müller-Schmidt',
    'ΓΙΩΡΓΟΣ Παπαδόπουλος',
    'Иванов',
    'SO-000012',
    'Ångström',
    'İstanbul',
    'ǅ ǆ',
    'Σίσυφος',
    'x y',
    'a--b',
    'ﬁne',
  ];
  const sqlOut = batch(
    'postgres',
    DB,
    samples.map(
      (s) => `SELECT north_star_module.nsm_search_key_v1(${sqlStr(s)})`,
    ),
  );
  out.normaliserParity = {
    samples: samples.length,
    differences: samples.filter(
      (s, i) => sqlOut[i][0] !== K.normalizeSearchText(s),
    ).length,
  };
  // 1. other tenants (the 99 x 1,000 rows) as owner, set-based; T0 by the runner under forced RLS
  su(`TRUNCATE north_star_module.nsm_search_vocab, north_star_module.nsm_search_vocab_pending;
INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, del, tag, word, n)
  SELECT l.tenant_id, l.environment_id, l.entity, l.company_id, x.del, l.tag, l.word, l.n
  FROM (${liveSelect('cust', `s.tenant_id <> '${T0}'`)}) l CROSS JOIN LATERAL unnest(north_star_module.nsm_search_deletes_v1(l.word)) x(del);`);
  const t = sweep('cust');
  out.sweepBuild = {
    transactions: t.length - 2,
    totalMs: r1(t.reduce((a, b) => a + b, 0)),
    longestTransactionMs: r1(Math.max(...t.slice(2))),
    note: 'the runner builds one (tenant, entity) from nothing in 40 range-chunked statements, each its own transaction, as the maintenance role under forced RLS (the temp table and its index are the first two)',
  };
  // 2. a second pass is a no-op rewrite of n (the nightly sweep over unchanged data)
  const t2 = sweep('cust');
  out.sweepNoChange = {
    totalMs: r1(t2.reduce((a, b) => a + b, 0)),
    longestTransactionMs: r1(Math.max(...t2.slice(2))),
  };
  // 3. stale words: add 20,000 words no row holds, then prune them
  su(`INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, del, tag, word, n)
  SELECT '${T0}', '${ENV}', 'cust', '${CO_A}', x.del, ${sqlStr(tagOf('name'))}, w, 1
  FROM (SELECT 'stale' || lpad(g::text, 6, 'x') AS w FROM generate_series(1, 20000) g) s
  CROSS JOIN LATERAL unnest(north_star_module.nsm_search_deletes_v1(s.w)) x(del);`);
  const t3 = staleSweep('cust');
  out.stalePrune = {
    wordsRemoved: 20000,
    transactions: t3.length,
    totalMs: r1(t3.reduce((a, b) => a + b, 0)),
    longestTransactionMs: r1(Math.max(...t3)),
    note: 'each pass re-reads the live set (temp table) and deletes 5,000 rows; the last pass finds none',
  };
  su(`${ALT_INDEX} VACUUM ANALYZE north_star_module.nsm_search_vocab;`);
  // 4. triggers go on only now (the loads above ran without them)
  su(pendingTriggerDdl('cust'));
  su(directTriggerDdl('cust_dir'));
  // 5. synthetic large scopes: the natural words of company A plus N pseudo-words, for lookup scaling
  const syl = `array['ba','ce','di','do','fu','ga','he','ki','lo','ma','ne','ri','sa','te','vo','zu','an','er','in','os','ul','tr','st','ch','sh','br','cl','gr','pl','th']`;
  for (const [entity, n] of [
    ['syn10k', 10000],
    ['syn50k', 50000],
    ['syn200k', 200000],
  ]) {
    su(`INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, del, tag, word, n)
  SELECT tenant_id, environment_id, '${entity}', company_id, del, tag, word, n FROM north_star_module.nsm_search_vocab WHERE tenant_id = '${T0}' AND entity = 'cust' AND company_id = '${CO_A}';
SELECT setseed(0.5);
INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, del, tag, word, n)
  SELECT '${T0}', '${ENV}', '${entity}', '${CO_A}', x.del, tg, w, 1 + (length(w) % 7)
  FROM (SELECT DISTINCT (SELECT string_agg((${syl})[1 + floor(random()*30)::int], '') FROM generate_series(1, 2 + (g % 4) + (g*0)) k) AS w,
          (array[${TABLES.cust.vocab.map((c) => sqlStr(tagOf(c))).join(',')}])[1 + floor(random()*${TABLES.cust.vocab.length})::int] AS tg
        FROM generate_series(1, ${Math.round(n * 1.25)}) g) s(w, tg)
  CROSS JOIN LATERAL unnest(north_star_module.nsm_search_deletes_v1(s.w)) x(del)
  WHERE char_length(w) BETWEEN 4 AND 14 ON CONFLICT DO NOTHING;`);
  }
  su(`CREATE TABLE north_star_module.nsm_search_vocab_open AS SELECT * FROM north_star_module.nsm_search_vocab WHERE del = word;
CREATE INDEX ON north_star_module.nsm_search_vocab_open USING gin (word north_star_module.gin_trgm_ops);
CREATE INDEX ON north_star_module.nsm_search_vocab_open (tenant_id, environment_id, entity, company_id, tag, word);
VACUUM ANALYZE north_star_module.nsm_search_vocab; VACUUM ANALYZE north_star_module.nsm_search_vocab_open;`);
  out.size = sizes(['cust', 'syn10k', 'syn50k', 'syn200k']);
  out.tables = JSON.parse(
    su(`SELECT json_build_object(
      'vocab_total_mb', pg_total_relation_size('north_star_module.nsm_search_vocab') / 1048576.0,
      'vocab_heap_mb', pg_relation_size('north_star_module.nsm_search_vocab') / 1048576.0,
      'vocab_rows_all', (SELECT count(*) FROM north_star_module.nsm_search_vocab),
      'cust_mb', pg_total_relation_size('north_star_module.cust') / 1048576.0)`),
  );
  out.perCompany = su(
    `SELECT company_id::text || ' ' || tag || ' ' || count(*) FROM north_star_module.nsm_search_vocab WHERE tenant_id = '${T0}' AND entity = 'cust' AND del = word GROUP BY company_id, tag ORDER BY 1`,
  )
    .trim()
    .split('\n')
    .map((l) => {
      const [co, tag, n] = l.split(' ');
      const col = TABLES.cust.cols.find((c) => tagOf(c) === tag);
      return `${co === CO_A ? 'A' : 'B'} ${col}=${n}`;
    });
  results.vocab = out;
  save();
}

/** Write cost: the design's trigger (pending log), the rejected direct trigger, and no trigger. */
function write() {
  const out = {};
  // the rejected shape needs INSERT on the vocabulary for the request role; the design does not (granted for this contrast only)
  su(
    `GRANT INSERT ON north_star_module.nsm_search_vocab TO north_star_module_runtime`,
  );
  const bulk = (
    table,
    fresh,
  ) => `BEGIN; INSERT INTO north_star_module.${table} (tenant_id, environment_id, id, company_id, name, code, first_name, last_name, phone, email, address_line, city, notes, ref1, ref2, serial)
    SELECT tenant_id, environment_id, md5('n' || id::text || clock_timestamp()::text)::uuid, company_id,
      ${fresh ? `name || ' ' || md5(id::text || clock_timestamp()::text)::text` : 'name'}, code, first_name,
      ${fresh ? `translate(md5(id::text || clock_timestamp()::text), '0123456789', 'ghijklmnop')` : 'last_name'}, phone, email, address_line, city, notes, ref1, ref2, serial
    FROM north_star_module.cust WHERE tenant_id = '${T0}' LIMIT 10000; ROLLBACK`;
  const variants = [
    ['no trigger', 'cust_nt'],
    ['design: trigger -> pending log', 'cust'],
    ['rejected: trigger -> vocabulary directly', 'cust_dir'],
  ];
  for (const [fresh, label] of [
    [false, '10k rows, words already known'],
    [true, '10k rows, every row brings one new 32-letter word'],
  ])
    for (const [vl, table] of variants) {
      const t = timedGroup(
        bulk(table, fresh)
          .split(';')
          .map((s) => s.trim())
          .filter(Boolean),
        5,
      );
      out[`${label}, ${vl}`] = stat(t[1]);
    }
  const single = (table, kind) => {
    const stmts = [];
    const tag = Date.now().toString(36);
    for (let i = 0; i < 200; i++) {
      const id = `md5('s${table}${kind}${i}${tag}')::uuid`;
      if (kind === 'insert-known')
        stmts.push(
          `INSERT INTO north_star_module.${table} (tenant_id, environment_id, id, company_id, name, first_name, last_name, city, notes, address_line) VALUES ('${T0}', '${ENV}', ${id}, '${CO_A}', 'John Smith', 'John', 'Smith', 'Dayton', 'forklift rental deposit paid', '12 Wood Street')`,
        );
      else if (kind === 'insert-new')
        stmts.push(
          `INSERT INTO north_star_module.${table} (tenant_id, environment_id, id, company_id, name, first_name, last_name, city, notes, address_line) VALUES ('${T0}', '${ENV}', ${id}, '${CO_A}', 'Quorvath Ellsbrine', 'Quorvath${String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26))}', 'Ellsbrine${String.fromCharCode(97 + Math.floor(i / 26), 97 + (i % 26))}x', 'Dayton', 'forklift rental', '12 Wood Street')`,
        );
      else
        stmts.push(
          `UPDATE north_star_module.${table} SET name = 'Upd ' || ${i} || ' Wexbridge${String.fromCharCode(97 + (i % 26))}${tag}' WHERE tenant_id = '${T0}' AND environment_id = '${ENV}' AND id = md5('c' || '${T0}' || ${1000 + i})::uuid`,
        );
    }
    const o = sh(
      [...psqlArgs(RT, DB), '-f', '-'],
      `${SETT}\\timing on\n\\o /dev/null\n${stmts.join(';\n')};\n`,
    );
    return [...o.matchAll(/Time: ([0-9.]+) ms/g)].map((m) => Number(m[1]));
  };
  su(`DROP TABLE IF EXISTS north_star_module.cust_bak; CREATE TABLE north_star_module.cust_bak AS SELECT id, name FROM north_star_module.cust WHERE tenant_id = '${T0}' AND id IN (SELECT md5('c' || '${T0}' || g)::uuid FROM generate_series(1000, 1200) g);
INSERT INTO north_star_module.cust_nt (tenant_id, environment_id, id, company_id, archived_at, name, code, first_name, last_name, phone, email, address_line, city, notes, ref1, ref2, serial)
  SELECT tenant_id, environment_id, id, company_id, archived_at, name, code, first_name, last_name, phone, email, address_line, city, notes, ref1, ref2, serial FROM north_star_module.cust WHERE tenant_id = '${T0}' AND id IN (SELECT md5('c' || '${T0}' || g)::uuid FROM generate_series(1000, 1200) g);
INSERT INTO north_star_module.cust_dir (tenant_id, environment_id, id, company_id, archived_at, name, code, first_name, last_name, phone, email, address_line, city, notes, ref1, ref2, serial)
  SELECT tenant_id, environment_id, id, company_id, archived_at, name, code, first_name, last_name, phone, email, address_line, city, notes, ref1, ref2, serial FROM north_star_module.cust WHERE tenant_id = '${T0}' AND id IN (SELECT md5('c' || '${T0}' || g)::uuid FROM generate_series(1000, 1200) g);`);
  for (const kind of ['insert-known', 'insert-new', 'update'])
    for (const [vl, table] of variants)
      out[`single ${kind}, ${vl}`] = stat(single(table, kind));
  // the drain: the 200 new-word inserts left pending rows; the runner moves them into the vocabulary
  out.pendingAfterSingles = Number(
    su(
      `SELECT count(*) FROM north_star_module.nsm_search_vocab_pending`,
    ).trim(),
  );
  const d = maintScript(`${drainSql('cust')};`);
  out.drain = {
    pendingRows: out.pendingAfterSingles,
    ms: r1(d[0]),
    note: 'one transaction, as the maintenance role',
  };
  out.pendingAfterDrain = Number(
    su(
      `SELECT count(*) FROM north_star_module.nsm_search_vocab_pending`,
    ).trim(),
  );
  // clean up probe rows and the probe words they left in the vocabulary (disposable database)
  su(`DELETE FROM north_star_module.cust WHERE name IN ('John Smith', 'Quorvath Ellsbrine') AND code IS NULL;
DELETE FROM north_star_module.cust_dir WHERE code IS NULL AND name IN ('John Smith', 'Quorvath Ellsbrine');
DELETE FROM north_star_module.nsm_search_vocab WHERE word ~ '^(quorvath|ellsbrine|wexbridge)' OR word = 'upd';
UPDATE north_star_module.cust c SET name = b.name FROM north_star_module.cust_bak b WHERE c.tenant_id = '${T0}' AND c.id = b.id;
TRUNCATE north_star_module.cust_nt, north_star_module.cust_dir; VACUUM ANALYZE north_star_module.cust; VACUUM ANALYZE north_star_module.nsm_search_vocab;`);
  su(
    `REVOKE INSERT ON north_star_module.nsm_search_vocab FROM north_star_module_runtime`,
  );
  results.write = out;
  save();
}

/** Two sessions, a shared uncommitted word: what the trigger really does (amendment 7). */
async function concurrency() {
  const out = {};
  su(
    `GRANT INSERT ON north_star_module.nsm_search_vocab TO north_star_module_runtime`,
  );
  const session = (user, sql) =>
    new Promise((res) => {
      const t0 = performance.now();
      const p = spawn(
        psqlArgs(user, DB)[0],
        [...psqlArgs(user, DB).slice(1), '-f', '-'],
        {
          stdio: ['pipe', 'pipe', 'pipe'],
        },
      );
      let so = '',
        se = '';
      p.stdout.on('data', (d) => (so += d));
      p.stderr.on('data', (d) => (se += d));
      p.on('close', (code) =>
        res({ code, ms: r1(performance.now() - t0), out: so, err: se.trim() }),
      );
      p.stdin.end(sql);
    });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const row = (table, word, key) =>
    `INSERT INTO north_star_module.${table} (tenant_id, environment_id, id, company_id, name, first_name, last_name, code) VALUES ('${T0}', '${ENV}', md5('${key}')::uuid, '${CO_A}', 'John ${word}', 'John', '${word}', 'ZED')`;
  const run = async (label, table, sqlA, sqlB, delayB = 300) => {
    const a = session(RT, `${SETT}${sqlA}`);
    await wait(delayB);
    const b = session(RT, `${SETT}${sqlB}`);
    const [ra, rb] = await Promise.all([a, b]);
    out[label] = {
      sessionA: { ms: ra.ms, error: ra.err.split('\n')[0] || null },
      sessionB: { ms: rb.ms, error: rb.err.split('\n')[0] || null },
    };
    console.log('concurrency', label, JSON.stringify(out[label]));
  };
  const tag = Date.now().toString(36);
  const w = (s) => `${s}${tag.replace(/[0-9]/g, 'q')}`; // words carry no digit (the word rule drops them)
  for (const [kind, table] of [
    ['rejected direct trigger (cust_dir)', 'cust_dir'],
    ['design: pending log (cust)', 'cust'],
  ]) {
    // 1. the same NEW word, A holds its transaction open for 2 s
    await run(
      `${kind}: B writes the same new word while A's transaction is open`,
      table,
      `BEGIN;\n${row(table, w('shared'), `a1${kind}${tag}`)};\nSELECT pg_sleep(2);\nCOMMIT;`,
      `BEGIN;\n${row(table, w('shared'), `b1${kind}${tag}`)};\nCOMMIT;`,
    );
    // 2. a word that is already committed: no wait at all
    await run(
      `${kind}: B writes an already-committed word while A's transaction is open`,
      table,
      `BEGIN;\n${row(table, 'Smith', `a2${kind}${tag}`)};\nSELECT pg_sleep(2);\nCOMMIT;`,
      `BEGIN;\n${row(table, 'Smith', `b2${kind}${tag}`)};\nCOMMIT;`,
    );
    // 3. opposite order across two statements of one transaction each: the deadlock
    await run(
      `${kind}: two transactions, two new words each, opposite order`,
      table,
      `BEGIN;\n${row(table, w('alphaa'), `a3${kind}${tag}`)};\nSELECT pg_sleep(1);\n${row(table, w('betaa'), `a4${kind}${tag}`)};\nCOMMIT;`,
      `BEGIN;\n${row(table, w('betaa'), `b3${kind}${tag}`)};\nSELECT pg_sleep(0.3);\n${row(table, w('alphaa'), `b4${kind}${tag}`)};\nCOMMIT;`,
      100,
    );
  }
  out.pendingNow = Number(
    su(
      `SELECT count(*) FROM north_star_module.nsm_search_vocab_pending`,
    ).trim(),
  );
  const d = maintScript(`${drainSql('cust')};`);
  out.drainMs = r1(d[0]);
  out.pendingAfterDrain = Number(
    su(
      `SELECT count(*) FROM north_star_module.nsm_search_vocab_pending`,
    ).trim(),
  );
  su(`DELETE FROM north_star_module.cust WHERE code = 'ZED'; DELETE FROM north_star_module.cust_dir WHERE code = 'ZED';
DELETE FROM north_star_module.nsm_search_vocab WHERE word ~ '(alphaa|betaa|shared)'; TRUNCATE north_star_module.cust_dir; VACUUM ANALYZE north_star_module.nsm_search_vocab;`);
  su(
    `REVOKE INSERT ON north_star_module.nsm_search_vocab FROM north_star_module_runtime`,
  );
  results.concurrency = out;
  save();
}

// ---------------------------------------------------------------- phases: lookup, scan, cap, ident
const PROBES = [
  ['jonh', 'john (4, transposition)'],
  ['smiht', 'smith (5, transposition)'],
  ['springfeild', 'springfield (11, transposition)'],
  ['jonathn', 'jonathan (7, deletion)'],
  ['richadrson', 'richardson (10, transposition)'],
  ['mullerschmidt'.replace('ll', 'l'), 'mullerschmidt (13, deletion)'],
  ['γιωργος'.replace('ρ', 'ρρ'), 'γιωργος (Greek, insertion)'],
  ['ивнов', 'иванов (Cyrillic, deletion)'],
  ['qzxjvk', 'nothing near it (zero candidates)'],
  ['smith', 'a correctly spelled word (the token itself is a vocabulary word)'],
];

/** One lookup: rows from SQL, then the TypeScript rule. */
function lookupRun(variant, tok, scope, db = DB) {
  const sql = LOOKUP[variant](tok, scope);
  const user = variant === 'trgmGin' ? 'postgres' : RT;
  const raw = (user === 'postgres' ? su(sql, db) : rt(sql, db)).trim();
  const rows = sumWords(
    raw
      ? raw
          .split('\n')
          .filter(Boolean)
          .map((l) => l.replace(/\|/, '|'))
      : [],
  );
  return { sql, user, rows, candidates: pickCandidates(variant, tok, rows) };
}
/** Lookup in the design's own shape, many tokens in one session (rows then the rule in TypeScript). */
function lookupMany(tokens, scope, db = DB) {
  const res = batch(
    RT,
    db,
    tokens.map(
      (t) => `SELECT v.word || '|' || v.n FROM (${LOOKUP.del(t, scope)}) v`,
    ),
  );
  return res.map((lines) => sumWords(lines));
}

/** Lookup cost per variant and per vocabulary size in one scope (one table shape, the design's). */
function lookup() {
  const out = [];
  const plans = [];
  for (const entity of ['cust', 'syn10k', 'syn50k', 'syn200k'])
    for (const variant of ['del', 'lev', 'trgm', 'client', 'trgmGin']) {
      const samples = [];
      let cand = 0,
        rows = 0;
      const scope = {
        companies: [CO_A],
        entities: [{ entity, tags: TABLES.cust.vocab.map(tagOf) }],
      };
      for (const [tok0] of PROBES) {
        const tok = norm(tok0);
        const r = lookupRun(variant, tok, scope);
        cand += r.candidates.length;
        rows += r.rows.length;
        const t = timed(r.sql, 15, '', DB, r.user);
        const j0 = performance.now();
        for (let k = 0; k < 50; k++) pickCandidates(variant, tok, r.rows);
        const js = (performance.now() - j0) / 50;
        samples.push(...t.map((x) => x + js));
        if (entity === 'syn50k' && tok === 'jonh')
          plans.push({
            title: `lookup ${variant} 'jonh' over syn50k`,
            text: (r.user === 'postgres' ? su : rt)(
              `EXPLAIN (ANALYZE, BUFFERS) ${r.sql}`,
            ).trim(),
          });
      }
      out.push({
        entity,
        variant,
        ...stat(samples),
        avgRowsReturned: r1(rows / PROBES.length),
        avgCandidates: r1(cand / PROBES.length),
      });
      console.log('lookup', entity, variant, stat(samples));
    }
  results.lookup = out;
  results.lookupPlans = plans;
  save();
}

const exactCount = (table, text, o) =>
  Number(
    rt(`SELECT count(*) FROM (${s1Page(table, text, o)}) q`)
      .trim()
      .split('\n')
      .pop(),
  );

/** The two-statement flow at 100k rows: PR 225's statement, then (only when it is thin) lookup + close tier. */
function scan() {
  const out = [];
  const plans = [];
  const queries = [
    ['jonh'],
    ['smiht'],
    ['springfeild'],
    ['richadrson'],
    ['jonathn'],
    ['jonh smiht'],
    ['ивнов'],
    ['quillbrook'], // a correct word with 3 exact hits and a variant spelling (2 rows): skip rule, S1 only
    ['quillbrok'], // a typo of it: both spellings are candidates
    ['qzxjvk'],
    ['qzxjvk wvhqtz'],
    ['smith'], // broad: far more than 5 exact hits
    ['smith springfield'],
    ['zephyrquill'], // 20 exact hits in notes
  ];
  for (const [mode, setup] of Object.entries(MODES)) {
    for (const [legacy, qs] of [
      [false, queries],
      ...(mode === 'parallel'
        ? [[true, [['jonh'], ['smith'], ['qzxjvk']]]]
        : []),
    ]) {
      for (const text of qs.map((q) => q.join(' '))) {
        const toks = K.parseSearchText(text).tokens;
        const o = { legacy };
        const exact = exactCount('cust', text, o);
        const scopes = toks.map((t) => LOOKUP.del(norm(t), scopeOf('cust')));
        // candidates (TypeScript rule over the lookup's rows)
        const rowsPer = lookupMany(toks.map(norm), scopeOf('cust'));
        const per = rowsPer.map((rows, i) => candidatesOf(norm(toks[i]), rows));
        const capped = capSearch(per);
        const s1 = s1Page('cust', text, o);
        const stmts = [s1];
        const countSql = s1Count('cust', text, o);
        stmts.push(countSql);
        scopes.forEach((s) => stmts.push(s));
        const s2 = exact < 5 ? s2Close('cust', text, capped, o) : null;
        if (s2) stmts.push(s2);
        const t = timedGroup(stmts, legacy ? 8 : REPS, setup);
        const nLook = scopes.length;
        const tS1 = t[0];
        const tCount = t[1];
        const tLook = t[0].map((_, i) =>
          t.slice(2, 2 + nLook).reduce((s, a) => s + a[i], 0),
        );
        const tS2 = s2 ? t[2 + nLook] : null;
        const sparse = exact < 5;
        // total the user waits: S1 alone when >= 5 exact hits; else S1 + lookup (+ close tier when there are candidates)
        const hasMore = exact > 50;
        const total = tS1.map(
          (x, i) =>
            x +
            (hasMore ? tCount[i] : 0) +
            (sparse ? tLook[i] + (tS2 ? tS2[i] : 0) : 0),
        );
        const rec = {
          mode,
          legacyEnum: legacy,
          q: text,
          exactHits: exact,
          corrections: capped.map((c) => c.join(',')).join(' / '),
          s1Page: stat(tS1),
          s1Count: stat(tCount),
          lookup: sparse ? stat(tLook) : null,
          closeTier: tS2 ? stat(tS2) : null,
          total: stat(total),
          ran: !sparse
            ? 'S1 only'
            : tS2
              ? 'S1 + lookup + close tier'
              : 'S1 + lookup (no candidates)',
        };
        out.push(rec);
        console.log(
          'scan',
          mode,
          legacy ? 'legacy' : '',
          text,
          '|',
          rec.ran,
          '|',
          rec.s1Page.p95,
          rec.total.p95,
        );
        if (
          mode === 'parallel' &&
          !legacy &&
          ['jonh', 'jonh smiht'].includes(text) &&
          s2
        )
          plans.push({
            title: `close tier '${text}' (${mode})`,
            text: rt(`${setup}\nEXPLAIN (ANALYZE, BUFFERS) ${s2}`).trim(),
          });
        if (mode === 'parallel' && !legacy && text === 'smith')
          plans.push({
            title: `PR 225 page statement 'smith' (${mode})`,
            text: rt(`${setup}\nEXPLAIN (ANALYZE, BUFFERS) ${s1}`).trim(),
          });
      }
    }
  }
  results.scan = out;
  results.scanPlans = plans;
  save();
}

/** Cost per alternative: one absent token with 0..8 absent alternatives in the close tier, per plan mode (sets the cap). */
function capPhase() {
  const out = [];
  const pad = Array.from({ length: 8 }, (_, i) => `qzxjv${'abcdefgh'[i]}k`);
  for (const [mode, setup] of Object.entries(MODES)) {
    const ns = [1, 2, 4, 8];
    const stmts = [
      s1Page('cust', 'qzxjvk'),
      ...ns.map((n) => s2Close('cust', 'qzxjvk', [pad.slice(0, n)])),
    ];
    const t = timedGroup(stmts, REPS, setup);
    out.push({
      mode,
      alternatives: 0,
      label: 'PR 225 statement',
      ...stat(t[0]),
    });
    ns.forEach((n, i) =>
      out.push({
        mode,
        alternatives: n,
        label: 'close tier',
        ...stat(t[i + 1]),
      }),
    );
    console.log(
      'cap',
      mode,
      out
        .slice(-5)
        .map((x) => `${x.alternatives}:${x.median}/${x.p95}`)
        .join(' '),
    );
  }
  results.cap = out;
  save();
}

/** One psql session as a promise: its \timing values in order. */
function timedSession(user, db, setup, stmts) {
  return new Promise((res, rej) => {
    const a = psqlArgs(user, db);
    const p = spawn(a[0], [...a.slice(1), '-f', '-'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let so = '',
      se = '';
    p.stdout.on('data', (d) => (so += d));
    p.stderr.on('data', (d) => (se += d));
    p.on('close', (code) =>
      code === 0
        ? res([...so.matchAll(/Time: ([0-9.]+) ms/g)].map((m) => Number(m[1])))
        : rej(new Error(se)),
    );
    p.stdin.end(
      `${SETT}${setup}\n\\timing on\n\\o /dev/null\n${stmts.map((s) => `${s};`).join('\n')}\n`,
    );
  });
}
/** The page statement on one connection while the lookup and the close tier run on another, started together. */
async function overlapRun(table, text, setup, reps = 15) {
  const toks = K.parseSearchText(text).tokens;
  const sc = scopeOf(table);
  const rows = lookupMany(toks.map(norm), sc);
  const capped = capSearch(rows.map((r, i) => candidatesOf(norm(toks[i]), r)));
  const s2 = s2Close(table, text, capped);
  if (!s2) return null;
  const lookups = toks.map((t) => LOOKUP.del(norm(t), sc));
  const sequential = [];
  const overlapped = [];
  for (let i = 0; i <= reps; i++) {
    const [a, b] = await Promise.all([
      timedSession(RT, DB, setup, [s1Page(table, text)]),
      timedSession(RT, DB, setup, [...lookups, s2]),
    ]);
    if (i === 0) continue;
    const tb = b.reduce((x, y) => x + y, 0);
    overlapped.push(Math.max(a[0], tb));
    sequential.push(a[0] + tb);
  }
  return {
    sequentialUnderLoad: stat(sequential),
    overlapped: stat(overlapped),
  };
}
async function overlap() {
  const out = [];
  const cases = [
    ['cust', 'jonh'],
    ['cust', 'richadrson'],
    ['cust', 'jonh smiht'],
    ['cust2', 'cyble'],
    ['cust2', 'pamwla'],
    ['item', 'parls'],
    ['item', 'umzzle'],
  ];
  for (const mode of ['parallel', 'parallel-bitmap', 'serial-bitmap'])
    for (const [table, text] of cases) {
      const r = await overlapRun(table, text, MODES[mode]);
      if (r) {
        out.push({ mode, table, text, ...r });
        console.log(
          'overlap',
          mode,
          table,
          text,
          r.sequentialUnderLoad.p95,
          r.overlapped.p95,
        );
      }
    }
  results.overlap = out;
  save();
}

/** Identifier padding (amendment 1): letters then digits, zero exact hits -> <letters>0*<digits>, segment-anchored. */
function ident() {
  const out = {};
  const rows = (sql) => rt(sql).trim().split('\n').filter(Boolean);
  const idRows = (token, o) => {
    const sql = s2Ident('cust', token, { ...o, limit: 100 });
    return sql
      ? rows(`SELECT code FROM (${sql}) q ORDER BY code`).join(', ')
      : '(not an identifier shape)';
  };
  // 1. the anchoring cases (planted codes: SO-000012, SO-000120, SO-12, SO-0012, SO-1200, SO-000123, SO-000013, PO-000012)
  out.cases = [];
  for (const typed of [
    'so12',
    'so-0012',
    'so000012',
    'so120',
    'so132',
    'so13',
    'po12',
    'so1',
    'c123',
    'c000123',
    '12',
    'jonh',
  ]) {
    const tok = K.parseSearchText(typed).tokens[0];
    out.cases.push({
      typed,
      exactHits: Number(
        rows(
          `SELECT count(*) FROM (${s1Page('cust', typed, { companies: [CO_A] })}) q`,
        )[0],
      ),
      closeMatches: idRows(tok, {}),
    });
  }
  // 2. recall and precision over 300 random company-A codes, typed without the zeros
  const sample = rows(
    `SELECT code FROM north_star_module.cust WHERE tenant_id = '${T0}' AND company_id = '${CO_A}' AND code ~ '^C-[0-9]{6}$' ORDER BY md5(code) LIMIT 300`,
  );
  let found = 0,
    exactEmpty = 0,
    precise = 0;
  const probe = sample.map((code) => {
    const stripped = `c${Number(code.slice(2))}`;
    return { code, typed: stripped };
  });
  const sqls = probe.flatMap(({ typed }) => {
    const tok = K.parseSearchText(typed).tokens[0];
    return [
      `SELECT count(*) FROM (${s1Page('cust', typed)}) q`,
      `SELECT string_agg(code, ',' ORDER BY code) FROM (${s2Ident('cust', tok, { limit: 100 })}) q`,
      `SELECT string_agg(code, ',' ORDER BY code) FROM north_star_module.cust WHERE tenant_id = '${T0}' AND company_id = '${CO_A}' AND archived_at IS NULL AND regexp_replace(lower(code), '[^a-z0-9]', '', 'g') ~ ${sqlStr(`^${identPattern(tok).letters}0*${identPattern(tok).digits}$`)}`,
    ];
  });
  const res = batch(RT, DB, sqls);
  probe.forEach((p, i) => {
    const [ex, got, truth] = [
      res[3 * i][0],
      res[3 * i + 1][0] ?? '',
      res[3 * i + 2][0] ?? '',
    ];
    if (Number(ex) === 0) {
      exactEmpty++;
      if (got.includes(p.code)) found++;
      if (got === truth) precise++;
    }
  });
  out.recall = {
    sampled: probe.length,
    withZeroExactHits: exactEmpty,
    found,
    foundPct: pct(found, exactEmpty),
    resultEqualsGroundTruth: precise,
  };
  // 3. latency of the close tier: regex alone vs LIKE prefilter + regex
  out.latency = [];
  for (const [mode, setup] of Object.entries(MODES)) {
    const tok = 'c123';
    const [a, b, c] = timedGroup(
      [
        s1Page('cust', tok),
        s2Ident('cust', tok, { prefilter: false }),
        s2Ident('cust', tok, { prefilter: true }),
      ],
      REPS,
      setup,
    );
    out.latency.push({
      mode,
      'PR 225 statement': stat(a),
      'regex only': stat(b),
      'LIKE prefilter + regex': stat(c),
    });
    console.log('ident', mode, stat(a).p95, stat(b).p95, stat(c).p95);
  }
  out.plan = rt(`EXPLAIN (ANALYZE, BUFFERS) ${s2Ident('cust', 'c123')}`).trim();
  results.ident = out;
  save();
}

// ---------------------------------------------------------------- phase: dense vocabulary (amendment 5)
const KEYBOARD = {
  q: 'wa',
  w: 'qse',
  e: 'wrd',
  r: 'etf',
  t: 'ryg',
  y: 'tuh',
  u: 'yij',
  i: 'uok',
  o: 'ipl',
  p: 'ol',
  a: 'qsz',
  s: 'awdx',
  d: 'serfc',
  f: 'drtgv',
  g: 'ftyhb',
  h: 'gyujn',
  j: 'huikm',
  k: 'jiol',
  l: 'kop',
  z: 'asx',
  x: 'zsdc',
  c: 'xdfv',
  v: 'cfgb',
  b: 'vghn',
  n: 'bhjm',
  m: 'njk',
};
/** One edit, kinds rotated for balance: deletion, adjacent swap, doubling, neighbour-key substitution. */
function typoKind(word, kind, rnd) {
  const ch = [...word];
  const i = 1 + Math.floor(rnd() * Math.max(1, ch.length - 2));
  if (kind === 0) ch.splice(i, 1);
  else if (kind === 1) {
    if (ch[i - 1] === ch[i]) return null;
    [ch[i - 1], ch[i]] = [ch[i], ch[i - 1]];
  } else if (kind === 2) ch.splice(i, 0, ch[i]);
  else {
    const nb = KEYBOARD[ch[i]];
    ch[i] = nb
      ? nb[Math.floor(rnd() * nb.length)]
      : String.fromCodePoint(ch[i].codePointAt(0) + 1);
  }
  const t = ch.join('');
  return t === word ? null : t;
}
const KIND = ['deletion', 'swap', 'doubling', 'substitution'];

async function dense() {
  const out = {};
  const files = denseCsv();
  su(
    `DROP TABLE IF EXISTS north_star_module.cust2, north_star_module.item CASCADE; DELETE FROM north_star_module.nsm_search_vocab WHERE entity IN ('cust2', 'item'); DROP FUNCTION IF EXISTS north_star_module.cust2_vocab(); DROP FUNCTION IF EXISTS north_star_module.item_vocab();`,
  );
  su(`${['cust2', 'item'].map(tableDdl).join('\n')}`);
  for (const t of ['cust2', 'item'])
    su(
      `COPY north_star_module.${t} (${CSV_COLS[t].join(', ')}) FROM '${files[t].file}' WITH (FORMAT csv)`,
    );
  su(
    `${['cust2', 'item'].map((t) => rlsSql(t, bizGrants(t))).join('\n')}\nVACUUM (ANALYZE) north_star_module.cust2; VACUUM (ANALYZE) north_star_module.item;`,
  );
  // other tenants' words, then the runner builds the big tenant
  for (const t of ['cust2', 'item']) {
    su(`INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, del, tag, word, n)
  SELECT l.tenant_id, l.environment_id, l.entity, l.company_id, x.del, l.tag, l.word, l.n
  FROM (${liveSelect(t, `s.tenant_id <> '${T0}'`)}) l CROSS JOIN LATERAL unnest(north_star_module.nsm_search_deletes_v1(l.word)) x(del)`);
    const times = sweep(t);
    out[`sweep ${t}`] = {
      totalMs: r1(times.reduce((a, b) => a + b, 0)),
      longestTransactionMs: r1(Math.max(...times.slice(2))),
      transactions: times.length - 2,
    };
  }
  su(`VACUUM ANALYZE north_star_module.nsm_search_vocab`);
  su(pendingTriggerDdl('cust2'));
  su(pendingTriggerDdl('item'));
  // sizes
  out.rows = su(
    `SELECT json_build_object('cust2', (SELECT count(*) FROM north_star_module.cust2 WHERE tenant_id = '${T0}'), 'item', (SELECT count(*) FROM north_star_module.item WHERE tenant_id = '${T0}'), 'cust2_company_a', (SELECT count(*) FROM north_star_module.cust2 WHERE tenant_id = '${T0}' AND company_id = '${CO_A}'))`,
  );
  out.rows = JSON.parse(out.rows);
  out.size = JSON.parse(
    su(`SELECT json_agg(x) FROM (
      SELECT v.entity, v.company_id = '${CO_A}' AS company_a, v.company_id = '${NIL}' AS unscoped, v.company_id = '${CO_B}' AS company_b,
             count(*) FILTER (WHERE v.del = v.word) AS word_rows, count(*) AS deletion_rows,
             count(DISTINCT v.word) FILTER (WHERE v.del = v.word) AS distinct_words
      FROM north_star_module.nsm_search_vocab v WHERE v.tenant_id = '${T0}' AND v.entity IN ('cust2','item') GROUP BY 1, 2, 3, 4 ORDER BY 1, 2) x`),
  );
  out.bytes = JSON.parse(
    su(`SELECT json_build_object('total_mb', pg_total_relation_size('north_star_module.nsm_search_vocab') / 1048576.0,
      'rows', (SELECT count(*) FROM north_star_module.nsm_search_vocab),
      'bytes_per_row', pg_total_relation_size('north_star_module.nsm_search_vocab')::numeric / (SELECT count(*) FROM north_star_module.nsm_search_vocab),
      'dense_rows_t0', (SELECT count(*) FROM north_star_module.nsm_search_vocab WHERE tenant_id = '${T0}' AND entity IN ('cust2','item')),
      'dense_word_rows_t0', (SELECT count(*) FROM north_star_module.nsm_search_vocab WHERE tenant_id = '${T0}' AND entity IN ('cust2','item') AND del = word))`),
  );
  // what notes / description would add (the "joins later" decision, with numbers)
  const counterfactual = (table, col) =>
    Number(
      su(
        `SELECT count(DISTINCT w) FROM north_star_module.${table} s CROSS JOIN LATERAL unnest(north_star_module.nsm_search_words_v1(s.${col})) w WHERE s.tenant_id = '${T0}' AND s.company_id = '${TABLES[table].scoped ? CO_A : NIL}'`,
      ).trim(),
    );
  out.withFreeText = {
    'cust2 company A, v1 fields': out.size.find(
      (x) => x.entity === 'cust2' && x.company_a,
    )?.distinct_words,
    'cust2 company A, notes alone (distinct words)': counterfactual(
      'cust2',
      'notes',
    ),
    'item, v1 field (name)': out.size.find((x) => x.entity === 'item')
      ?.distinct_words,
    'item, description alone (distinct words)': counterfactual(
      'item',
      'description',
    ),
  };

  // ---- sample words, stratified by length and frequency, from the live vocabulary
  const rnd = mulberry(99);
  const scopes = [
    { label: 'cust2 (company A)', table: 'cust2', scope: scopeOf('cust2') },
    { label: 'item', table: 'item', scope: scopeOf('item') },
  ];
  const strata = [];
  for (const s of scopes) {
    const words = su(
      `SELECT word || '|' || sum(n) FROM north_star_module.nsm_search_vocab WHERE tenant_id = '${T0}' AND entity = '${s.table}' AND company_id = '${s.scope.companies[0]}' AND del = word GROUP BY word`,
    )
      .trim()
      .split('\n')
      .map((l) => {
        const [w, n] = l.split('|');
        return { word: w, n: Number(n) };
      })
      .filter((x) => [...x.word].length >= 4);
    s.vocabSize = words.length;
    s.byWord = new Map(words.map((x) => [x.word, x.n]));
    const cell = (x) => {
      const L = [...x.word].length;
      return `${L <= 5 ? '4-5' : L <= 8 ? '6-8' : '9+'} letters, ${x.n === 1 ? 'n=1' : x.n < 10 ? 'n=2-9' : 'n>=10'}`;
    };
    const byCell = new Map();
    for (const x of shuffled(words, rnd)) {
      const c = cell(x);
      if (!byCell.has(c)) byCell.set(c, []);
      if (byCell.get(c).length < 35) byCell.get(c).push(x);
    }
    for (const [c, list] of byCell)
      for (const x of list)
        strata.push({ ...x, cell: c, scope: s, table: s.table });
  }
  // typos (one edit each, kinds rotated) and the same words typed correctly
  const cases = [];
  strata.forEach((x, k) => {
    let kind = k % 4,
      typo = null;
    for (
      let tries = 0;
      tries < 8 && (!typo || [...norm(typo)].length < 4);
      tries++
    ) {
      typo = typoKind(x.word, (kind + tries) % 4, rnd);
      if (typo) kind = (kind + tries) % 4;
    }
    if (typo && [...norm(typo)].length >= 4)
      cases.push({ ...x, typo: norm(typo), kind: KIND[kind] });
  });
  out.sample = {
    words: strata.length,
    typos: cases.length,
    vocabSizes: Object.fromEntries(scopes.map((s) => [s.label, s.vocabSize])),
  };
  // lookups: the typos and the correct words, per scope, in a few sessions
  const lookups = new Map();
  for (const s of scopes) {
    const toks = [
      ...new Set([
        ...cases.filter((c) => c.scope === s).map((c) => c.typo),
        ...strata.filter((c) => c.scope === s).map((c) => c.word),
      ]),
    ];
    const rows = lookupMany(toks, s.scope);
    toks.forEach((t, i) => lookups.set(`${s.table}|${t}`, rows[i]));
  }
  const RULES = [0, 1, 3, 10];
  const acc = {};
  const sumBy = (a, f) => a.reduce((n, x) => n + f(x), 0);
  for (const rule of RULES) {
    const cell = {};
    for (const group of ['all', '4-5 letters', '6-8 letters', '9+ letters']) {
      const rs = cases.filter(
        (c) => group === 'all' || c.cell.startsWith(group),
      );
      let at1 = 0,
        at3 = 0,
        at8 = 0,
        anyCand = 0,
        typoIsWord = 0;
      for (const c of rs) {
        const rows = lookups.get(`${c.table}|${c.typo}`);
        const own = rows.find((r) => r.word === c.typo);
        if (own) typoIsWord++;
        const near = rows
          .filter((r) => r.word !== c.typo && osa(c.typo, r.word, 1) <= 1)
          .sort((a, b) => b.n - a.n || (a.word < b.word ? -1 : 1));
        const skipped = rule > 0 && own && own.n >= rule;
        const list = skipped ? [] : near;
        if (list.length > 0) anyCand++;
        const idx = list.findIndex((r) => r.word === c.word);
        if (idx === 0) at1++;
        if (idx >= 0 && idx < PER_TOKEN) at3++;
        if (idx >= 0 && idx < 8) at8++;
      }
      cell[group] = {
        typos: rs.length,
        intendedFirst: pct(at1, rs.length),
        intendedWithinCap3: pct(at3, rs.length),
        intendedWithin8: pct(at8, rs.length),
        anyCandidate: pct(anyCand, rs.length),
        typoIsAVocabularyWord: pct(typoIsWord, rs.length),
      };
    }
    acc[`skip rule n>=${rule || 'off'}`] = cell;
  }
  out.recall = acc;
  // false correction: correctly spelled vocabulary words
  const fc = {};
  for (const rule of RULES) {
    const grp = {};
    for (const group of ['all', 'n=1', 'n=2-9', 'n>=10']) {
      const ws = strata.filter(
        (x) => group === 'all' || x.cell.endsWith(group),
      );
      let withCand = 0,
        cands = 0,
        neighbourRows = 0,
        ownRows = 0;
      for (const x of ws) {
        const rows = lookups.get(`${x.table}|${x.word}`);
        const own = rows.find((r) => r.word === x.word);
        const near = rows
          .filter((r) => r.word !== x.word && osa(x.word, r.word, 1) <= 1)
          .sort((a, b) => b.n - a.n)
          .slice(0, PER_TOKEN);
        const list = rule > 0 && own && own.n >= rule ? [] : near;
        if (list.length > 0) withCand++;
        cands += list.length;
        neighbourRows += sumBy(list, (r) => r.n);
        ownRows += x.n;
      }
      grp[group] = {
        words: ws.length,
        getAnyCandidate: pct(withCand, ws.length),
        meanCandidates: r1(cands / ws.length),
        neighbourRowsPerOwnRow: r1(neighbourRows / Math.max(1, ownRows)),
      };
    }
    fc[`skip rule n>=${rule || 'off'}`] = grp;
  }
  out.falseCorrection = fc;
  // The real false-correction question: a correctly spelled word that is NOT in this scope's records
  // (dictionary words absent from company A's vocabulary) -- does the lookup "correct" it to a neighbour?
  {
    const rndA = mulberry(4242);
    const dict = shuffled(
      readDict('words').filter((w) => /^[a-z]{4,12}$/.test(w)),
      rndA,
    );
    const absentWords = [];
    for (const s of scopes) {
      const have = s.byWord;
      let k = 0;
      for (const w of dict) {
        if (have.has(w)) continue;
        absentWords.push({ table: s.table, word: w, scope: s.scope });
        if (++k >= 300) break;
      }
    }
    const rowsFor = new Map();
    for (const s of scopes) {
      const ws = absentWords
        .filter((x) => x.table === s.table)
        .map((x) => x.word);
      const rs = lookupMany(ws, s.scope);
      ws.forEach((w, i) => rowsFor.set(`${s.table}|${w}`, rs[i]));
    }
    const fcAbsent = {};
    for (const group of ['all', '4-5 letters', '6-8 letters', '9+ letters'])
      for (const s of [...scopes.map((x) => x.table), 'both']) {
        const ws = absentWords.filter(
          (x) =>
            (s === 'both' || x.table === s) &&
            (group === 'all' ||
              ([...x.word].length <= 5
                ? '4-5 letters'
                : [...x.word].length <= 8
                  ? '6-8 letters'
                  : '9+ letters') === group),
        );
        let withCand = 0,
          cands = 0;
        for (const x of ws) {
          const list = candidatesOf(
            x.word,
            rowsFor.get(`${x.table}|${x.word}`),
          );
          if (list.length > 0) withCand++;
          cands += list.length;
        }
        fcAbsent[`${s} / ${group}`] = {
          words: ws.length,
          getAnyCandidate: pct(withCand, ws.length),
          meanCandidates: r1(cands / Math.max(1, ws.length)),
        };
      }
    out.falseCorrectionAbsent = fcAbsent;
  }
  // under the shipped policy (correction only when the exact tier holds < 5 rows), who is corrected at all?
  const thin = strata.filter((x) => x.n < 5);
  out.policy = {
    correctlySpelledWords: strata.length,
    exactTierThin: thin.length,
    exactTierThinPct: pct(thin.length, strata.length),
    note: 'n is the number of rows holding the word (summed over the v1 fields); a one-word query has an exact tier of about n rows',
  };

  // ---- the statements on dense data: PR 225's page, then lookup + close tier (parallel, serial-bitmap)
  const pickTypos = (table, f) =>
    cases.filter((c) => c.table === table && f(c)).slice(0, 4);
  const dq = [
    ...pickTypos('cust2', (c) => c.cell.endsWith('n>=10')).map((c) => [
      'cust2',
      c.typo,
      `typo of ${c.word} (n=${c.n})`,
    ]),
    ...pickTypos('cust2', (c) => c.cell.endsWith('n=1')).map((c) => [
      'cust2',
      c.typo,
      `typo of ${c.word} (n=1)`,
    ]),
    ...pickTypos('item', (c) => c.cell.endsWith('n>=10')).map((c) => [
      'item',
      c.typo,
      `typo of ${c.word} (n=${c.n})`,
    ]),
    ...pickTypos('item', (c) => c.cell.endsWith('n=1')).map((c) => [
      'item',
      c.typo,
      `typo of ${c.word} (n=1)`,
    ]),
  ];
  const common = strata
    .filter((x) => x.n >= 50)
    .slice(0, 4)
    .map((x) => [x.table, x.word, `correct word, n=${x.n}`]);
  out.statements = [];
  for (const [mode, setup] of Object.entries({
    parallel: MODES.parallel,
    'parallel-bitmap': MODES['parallel-bitmap'],
    'serial-bitmap': MODES['serial-bitmap'],
  }))
    for (const [table, text, label] of [...dq, ...common]) {
      const sc = scopeOf(table);
      const toks = K.parseSearchText(text).tokens;
      const o = { companies: [CO_A] };
      const exact = Number(
        rt(`SELECT count(*) FROM (${s1Page(table, text, o)}) q`).trim(),
      );
      const rows = lookupMany(toks.map(norm), sc);
      const capped = capSearch(
        rows.map((r, i) => candidatesOf(norm(toks[i]), r)),
      );
      const s2 = exact < 5 ? s2Close(table, text, capped, o) : null;
      const stmts = [
        s1Page(table, text, o),
        s1Count(table, text, o),
        LOOKUP.del(norm(toks[0]), sc),
        ...(s2 ? [s2] : []),
      ];
      const t = timedGroup(stmts, 15, setup);
      const total = t[0].map(
        (x, i) => x + (exact < 5 ? t[2][i] + (s2 ? t[3][i] : 0) : 0),
      );
      out.statements.push({
        mode,
        table,
        label,
        text,
        exactHits: exact,
        corrections: capped.map((c) => c.join(',')).join(' / '),
        s1: stat(t[0]),
        lookup: exact < 5 ? stat(t[2]) : null,
        closeTier: s2 ? stat(t[3]) : null,
        total: stat(total),
      });
      console.log(
        'dense',
        mode,
        table,
        text,
        exact,
        capped.flat().join(','),
        stat(total).p95,
      );
    }
  // ---- the lookup in dense scopes: median/p95 over the sampled typos, and the company-set and linked-entity shapes
  const sample40 = cases
    .filter((c) => c.table === 'cust2')
    .slice(0, 40)
    .map((c) => c.typo);
  const lt = timedGroup(
    sample40.map((t) => LOOKUP.del(t, scopeOf('cust2'))),
    5,
  );
  out.lookupDense = { 'cust2 company A (one company)': stat(lt.flat()) };
  const set2 = {
    companies: [CO_A, CO_B],
    entities: [{ entity: 'cust2', tags: TABLES.cust2.vocab.map(tagOf) }],
  };
  const lt2 = timedGroup(
    sample40.map((t) => LOOKUP.del(t, set2)),
    5,
  );
  out.lookupDense['cust2, a set of 2 companies'] = stat(lt2.flat());
  const linked = {
    companies: [CO_A],
    entities: [
      { entity: 'cust2', tags: [tagOf('name')] },
      { entity: 'item', tags: [tagOf('name')] },
    ],
  };
  const lt3 = timedGroup(
    sample40.map((t) => LOOKUP.del(t, linked)),
    5,
  );
  out.lookupDense['linked: own entity + a linked entity (two branches)'] = stat(
    lt3.flat(),
  );
  out.lookupPlan = rt(
    `EXPLAIN (ANALYZE, BUFFERS) ${LOOKUP.del(sample40[0], linked)}`,
  ).trim();
  results.dense = out;
  save();
}

// ---------------------------------------------------------------- phase: recall on slice 0's 100 typos (the T2 rule on the shipped statement)
function recallIn(db, variants, set) {
  const rows = [];
  const lev = (a, b) => `north_star_module.levenshtein(${sqlStr(a)}, ${b})`;
  for (const variant of variants) {
    let script = '';
    for (const { typo: typo0, word, script: sc } of set) {
      const typo = norm(typo0);
      const r = lookupRun(variant, typo, scopeOf('cust'), db);
      const cands = capSearch([
        r.candidates.map((c) =>
          typeof c === 'string' ? { word: c, n: 1 } : c,
        ),
      ]);
      const k = [...typo].length <= 3 ? 1 : 2;
      const rel0 = `(${lev(typo, 'lower(t.first_name)')} <= ${k} OR ${lev(typo, 'lower(t.last_name)')} <= ${k} OR ${lev(typo, 'lower(t.city)')} <= ${k})`;
      const rel1 = `(lower(t.first_name) = ${sqlStr(word)} OR lower(t.last_name) = ${sqlStr(word)} OR lower(t.city) = ${sqlStr(word)})`;
      const ids =
        s2Ids('cust', typo, cands) ??
        `SELECT ${SRC}.id FROM north_star_module.cust AS ${SRC} WHERE false`;
      const base = `FROM north_star_module.cust t WHERE t.company_id = '${CO_A}' AND t.archived_at IS NULL`;
      script += `SELECT ${sqlStr(`${sc}|${word}|${typo}|${cands[0].join(',')}`)},
  (SELECT count(*) FROM (${ids}) r),
  (SELECT count(*) ${base} AND ${rel0}),
  (SELECT count(*) ${base} AND ${rel0} AND t.id IN (SELECT id FROM (${ids}) r)),
  (SELECT count(*) ${base} AND ${rel1}),
  (SELECT count(*) ${base} AND ${rel1} AND t.id IN (SELECT id FROM (${ids}) r));\n`;
    }
    for (const line of rt(script, db).trim().split('\n')) {
      const [sc, word, typo, cands, ret, rel0, hit0, rel1, hit1] =
        line.split('|');
      rows.push({
        variant,
        script: sc,
        word,
        typo,
        cands,
        returned: +ret,
        rel0: +rel0,
        hit0: +hit0,
        rel1: +rel1,
        hit1: +hit1,
      });
    }
  }
  const summary = [];
  for (const variant of variants)
    for (const sc of ['all', 'latin', 'greek', 'cyrillic', 'len4-5']) {
      const r = rows.filter(
        (x) =>
          x.variant === variant &&
          (sc === 'all' ||
            x.script === sc ||
            (sc === 'len4-5' &&
              [...x.typo].length >= 4 &&
              [...x.typo].length <= 5)),
      );
      const w0 = r.filter((x) => x.rel0 > 0),
        w1 = r.filter((x) => x.rel1 > 0);
      const ret = r.filter((x) => x.returned > 0);
      summary.push({
        variant,
        script: sc,
        queries: r.length,
        recallSlice0: w0.length
          ? r1((100 * w0.reduce((s, x) => s + x.hit0 / x.rel0, 0)) / w0.length)
          : null,
        recallIntended: w1.length
          ? r1((100 * w1.reduce((s, x) => s + x.hit1 / x.rel1, 0)) / w1.length)
          : null,
        intendedFound: `${w1.filter((x) => x.hit1 === x.rel1).length}/${w1.length}`,
        precision: ret.length
          ? r1(
              (100 * ret.reduce((s, x) => s + x.hit0 / x.returned, 0)) /
                ret.length,
            )
          : null,
        emptyResults: r.filter((x) => x.returned === 0).length,
      });
    }
  return { rows, summary };
}
function recall() {
  const r = recallIn(DB, ['del', 'lev', 'trgm'], typoSet());
  results.recall = r;
  save();
  for (const s of r.summary) console.log(s);
}

/** The same in a C-ctype database (slice 0's N9): 20k rows, vocabulary built set-based. */
async function locale() {
  su(`DROP DATABASE IF EXISTS ${DBC}`, 'postgres');
  su(
    `CREATE DATABASE ${DBC} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`,
    'postgres',
  );
  await schema(DBC, 20000, 0, ['cust']);
  su(
    `INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, del, tag, word, n)
     SELECT l.tenant_id, l.environment_id, l.entity, l.company_id, x.del, l.tag, l.word, l.n FROM (${liveSelect('cust')}) l
     CROSS JOIN LATERAL unnest(north_star_module.nsm_search_deletes_v1(l.word)) x(del);
     ${ALT_INDEX} VACUUM ANALYZE north_star_module.cust; VACUUM ANALYZE north_star_module.nsm_search_vocab;`,
    DBC,
  );
  const set = typoSet()
    .filter((x) => x.script !== 'latin')
    .concat(
      typoSet()
        .filter((x) => x.script === 'latin')
        .slice(0, 20),
    );
  const out = {};
  for (const [label, db] of [
    ['en_US.UTF-8', DB],
    ['C', DBC],
  ]) {
    const r = recallIn(db, ['del', 'trgm'], set);
    out[label] = r.summary.filter((s) =>
      ['latin', 'greek', 'cyrillic'].includes(s.script),
    );
  }
  results.locale = out;
  save();
}

// ---------------------------------------------------------------- report
function report() {
  const L = [];
  const tbl = (head, rows) => {
    L.push(
      `| ${head.join(' | ')} |`,
      `| ${head.map(() => '---').join(' | ')} |`,
    );
    for (const r of rows) L.push(`| ${r.join(' | ')} |`);
    L.push('');
  };
  const ms = (s) => (s ? `${s.median} / ${s.p95}` : '-');
  const R = results;
  L.push('# LIST-SEARCH-TYPO-DESIGN — measurements', '');
  L.push(
    'Generated by `scripts/perf/list-search-typo.mjs` (`report.md`). Medians / p95 in ms. Role `north_star_module_runtime` under forced RLS unless a row says otherwise; the vocabulary runner is the `nsm_maint` role, also under forced RLS.',
    '',
  );
  L.push('## Environment', '');
  L.push('```json', JSON.stringify(R.env, null, 1), '```', '');
  L.push(
    `The search statement is PR 225's, built by importing its own modules at \`${R.env?.ls1Sha}\` (\`parseSearchText\`, \`searchKeyExpressionSql\`, \`searchKeySegmentTag\`, \`buildSearchKeyPredicate\`, \`searchKeyFunctionSource\`). SQL/TypeScript normaliser parity: ${JSON.stringify(R.vocab?.normaliserParity)}.`,
    '',
  );
  if (R.vocab) {
    L.push("## Vocabulary: one table, the design's shape", '');
    L.push(
      'Slice 0 data set (generator verbatim), v1 fields: display name, first/last name, address line, city.',
      '',
    );
    tbl(
      [
        'entity',
        'vocabulary rows (all deletions)',
        'word rows',
        'distinct words',
        'words in the largest scope',
      ],
      R.vocab.size.map((s) => [
        s.entity,
        s.vocab_rows,
        s.word_rows,
        s.distinct_words,
        s.words_in_largest_scope,
      ]),
    );
    L.push(
      '```json',
      JSON.stringify(
        { tables: R.vocab.tables, perCompanyAndField: R.vocab.perCompany },
        null,
        1,
      ),
      '```',
      '',
    );
    L.push('### The runner (sweep and prune), maintenance role', '');
    tbl(
      ['operation', 'transactions', 'total ms', 'longest transaction ms'],
      [
        [
          'build one (tenant, entity) from nothing',
          R.vocab.sweepBuild.transactions,
          R.vocab.sweepBuild.totalMs,
          R.vocab.sweepBuild.longestTransactionMs,
        ],
        [
          'nightly sweep, nothing changed',
          '',
          R.vocab.sweepNoChange.totalMs,
          R.vocab.sweepNoChange.longestTransactionMs,
        ],
        [
          'prune 20,000 stale words',
          R.vocab.stalePrune.transactions,
          R.vocab.stalePrune.totalMs,
          R.vocab.stalePrune.longestTransactionMs,
        ],
      ],
    );
  }
  if (R.write) {
    L.push('## Write cost', '');
    tbl(
      ['case', 'median / p95 ms'],
      Object.entries(R.write)
        .filter(([, v]) => v && v.median !== undefined)
        .map(([k, v]) => [k, ms(v)]),
    );
    L.push(
      '```json',
      JSON.stringify(
        {
          drain: R.write.drain,
          pendingAfterSingles: R.write.pendingAfterSingles,
          pendingAfterDrain: R.write.pendingAfterDrain,
        },
        null,
        1,
      ),
      '```',
      '',
    );
  }
  if (R.concurrency) {
    L.push('## Concurrent writers of an uncommitted word', '');
    tbl(
      ['case', 'session A', 'session B'],
      Object.entries(R.concurrency)
        .filter(([, v]) => v && v.sessionA)
        .map(([k, v]) => [
          k,
          `${v.sessionA.ms} ms ${v.sessionA.error ?? ''}`,
          `${v.sessionB.ms} ms ${v.sessionB.error ?? ''}`,
        ]),
    );
    L.push(
      '```json',
      JSON.stringify({
        pendingNow: R.concurrency.pendingNow,
        drainMs: R.concurrency.drainMs,
        pendingAfterDrain: R.concurrency.pendingAfterDrain,
      }),
      '```',
      '',
    );
  }
  if (R.lookup) {
    L.push(
      '## The lookup, by vocabulary size in one scope (median / p95 incl. the OSA step)',
      '',
    );
    const sizes = ['cust', 'syn10k', 'syn50k', 'syn200k'];
    const variants = ['del', 'lev', 'trgm', 'client', 'trgmGin'];
    const wordsOf = (e) =>
      R.vocab?.size.find((s) => s.entity === e)?.distinct_words;
    tbl(
      [
        'words in the scope',
        ...variants.map(
          (v) =>
            ({
              del: 'A: deletion index',
              lev: 'B: levenshtein scan',
              trgm: 'C: pg_trgm, forced RLS',
              client: 'D: fetch + OSA',
              trgmGin: 'C2: pg_trgm GIN, owner path',
            })[v],
        ),
      ],
      sizes.map((e) => [
        wordsOf(e) ?? e,
        ...variants.map((v) =>
          ms(R.lookup.find((x) => x.entity === e && x.variant === v)),
        ),
      ]),
    );
    for (const p of R.lookupPlans ?? [])
      L.push(`### ${p.title}`, '```', p.text, '```', '');
  }
  if (R.scan) {
    L.push(
      "## PR 225's statement, then (only when the exact tier is thin) lookup + close tier — 100k rows in the viewer's tenant",
      '',
    );
    L.push(
      '"Total" is what the user waits: the page statement alone when it returns 5 or more rows (plus the count statement is separate and not added); otherwise page + lookup + close tier. 50-row page, LIMIT 51.',
      '',
    );
    for (const mode of Object.keys(MODES)) {
      for (const legacy of [false, true]) {
        const rows = R.scan.filter(
          (x) => x.mode === mode && x.legacyEnum === legacy,
        );
        if (rows.length === 0) continue;
        L.push(
          `### ${mode}${legacy ? ', with an unkeyed enum column (per-row legacy fold ORed in)' : ''}`,
          '',
        );
        tbl(
          [
            'query',
            'exact rows',
            'what ran',
            'corrections',
            'PR 225 page',
            'count',
            'lookup',
            'close tier',
            '**total**',
          ],
          rows.map((x) => [
            x.q,
            x.exactHits,
            x.ran,
            x.corrections || '-',
            ms(x.s1Page),
            ms(x.s1Count),
            ms(x.lookup),
            ms(x.closeTier),
            `**${ms(x.total)}**`,
          ]),
        );
      }
    }
    for (const p of R.scanPlans ?? [])
      L.push(`### ${p.title}`, '```', p.text, '```', '');
  }
  if (R.cap) {
    L.push(
      '## Cost per alternative in the close tier (one absent token, k absent alternatives)',
      '',
    );
    tbl(
      ['mode', 'alternatives', 'median / p95'],
      R.cap.map((x) => [
        x.mode,
        x.alternatives === 0 ? 'PR 225 statement' : x.alternatives,
        ms(x),
      ]),
    );
  }
  if (R.ident) {
    L.push('## Identifier padding (amendment 1)', '');
    L.push(
      'Planted codes in company A: SO-000012, SO-000120, SO-12, SO-0012, SO-1200, SO-000123, SO-000013, PO-000012.',
      '',
    );
    tbl(
      ['typed', 'exact rows', 'close matches (codes)'],
      R.ident.cases.map((c) => [
        c.typed,
        c.exactHits,
        c.closeMatches || '(none)',
      ]),
    );
    L.push('```json', JSON.stringify(R.ident.recall), '```', '');
    tbl(
      ['mode', 'PR 225 statement', 'regex only', 'LIKE prefilter + regex'],
      R.ident.latency.map((x) => [
        x.mode,
        ms(x['PR 225 statement']),
        ms(x['regex only']),
        ms(x['LIKE prefilter + regex']),
      ]),
    );
    L.push('```', R.ident.plan, '```', '');
  }
  if (R.dense) {
    const D = R.dense;
    L.push('## Dense vocabulary (amendment 5)', '');
    L.push(
      "Dictionary-derived (american English, French, Spanish, Italian, German word lists), Zipf-distributed use, 100,000 customers and 60,000 items in the viewer's tenant plus 99 other tenants. Words are normalised by the shipped function (accents folded).",
      '',
    );
    L.push(
      '```json',
      JSON.stringify(
        {
          rows: D.rows,
          sample: D.sample,
          bytes: D.bytes,
          runner: { cust2: D['sweep cust2'], item: D['sweep item'] },
          withFreeText: D.withFreeText,
        },
        null,
        1,
      ),
      '```',
      '',
    );
    tbl(
      ['entity', 'scope', 'distinct words', 'word rows', 'all vocabulary rows'],
      D.size.map((s) => [
        s.entity,
        s.company_a ? 'company A' : s.company_b ? 'company B' : 'unscoped',
        s.distinct_words,
        s.word_rows,
        s.deletion_rows,
      ]),
    );
    L.push(
      '### Recall of the intended word (single-edit typos, 4+ letters; n = rows holding the word)',
      '',
    );
    for (const [rule, cell] of Object.entries(D.recall)) {
      L.push(`**${rule}**`, '');
      tbl(
        [
          'group',
          'typos',
          'intended word first',
          'within the cap of 3',
          'within 8',
          'typo gets any candidate',
          'typo is itself a vocabulary word',
        ],
        Object.entries(cell).map(([g, v]) => [
          g,
          v.typos,
          `${v.intendedFirst}%`,
          `${v.intendedWithinCap3}%`,
          `${v.intendedWithin8}%`,
          `${v.anyCandidate}%`,
          `${v.typoIsAVocabularyWord}%`,
        ]),
      );
    }
    L.push(
      '### False correction (a correctly spelled vocabulary word receives candidates)',
      '',
    );
    for (const [rule, grp] of Object.entries(D.falseCorrection)) {
      L.push(`**${rule}**`, '');
      tbl(
        [
          'group',
          'words',
          'receive any candidate',
          'mean candidates (cap 3)',
          'neighbour rows per own row',
        ],
        Object.entries(grp).map(([g, v]) => [
          g,
          v.words,
          `${v.getAnyCandidate}%`,
          v.meanCandidates,
          v.neighbourRowsPerOwnRow,
        ]),
      );
    }
    L.push('```json', JSON.stringify(D.policy), '```', '');
    L.push(
      '### False correction of correctly spelled words that are NOT in the scope',
      '',
    );
    L.push(
      "Dictionary words (4-12 letters) absent from the scope's vocabulary: how many receive a candidate, i.e. are offered a neighbour?",
      '',
    );
    tbl(
      ['scope / length', 'words', 'receive a candidate', 'mean candidates'],
      Object.entries(D.falseCorrectionAbsent).map(([k, v]) => [
        k,
        v.words,
        `${v.getAnyCandidate}%`,
        v.meanCandidates,
      ]),
    );
    L.push('### Statements on dense data', '');
    for (const mode of ['parallel', 'parallel-bitmap', 'serial-bitmap']) {
      L.push(`**${mode}**`, '');
      tbl(
        [
          'table',
          'case',
          'typed',
          'exact rows',
          'corrections',
          'PR 225 page',
          'lookup',
          'close tier',
          '**total**',
        ],
        D.statements
          .filter((x) => x.mode === mode)
          .map((x) => [
            x.table,
            x.label,
            x.text,
            x.exactHits,
            x.corrections || '-',
            ms(x.s1),
            ms(x.lookup),
            ms(x.closeTier),
            `**${ms(x.total)}**`,
          ]),
      );
    }
    L.push('### The lookup in dense scopes (median / p95)', '');
    tbl(
      ['shape', 'median / p95'],
      Object.entries(D.lookupDense).map(([k, v]) => [k, ms(v)]),
    );
    L.push('```', D.lookupPlan, '```', '');
  }
  if (R.overlap) {
    L.push(
      '## Page statement and close tier on two connections at once (total = the slower of the two)',
      '',
    );
    L.push(
      'Both sessions start together; "sequential" is the sum of the same two measured while the other runs. 15 pairs.',
      '',
    );
    tbl(
      [
        'mode',
        'table',
        'typed',
        'sequential (sum) median / p95',
        'overlapped (max) median / p95',
      ],
      R.overlap.map((x) => [
        x.mode,
        x.table,
        x.text,
        ms(x.sequentialUnderLoad),
        `**${ms(x.overlapped)}**`,
      ]),
    );
  }
  if (R.recall) {
    L.push(
      "## Recall on slice 0's 100 typos (T2 rule on the shipped statement; v1 vocabulary fields)",
      '',
    );
    tbl(
      [
        'variant',
        'script',
        'queries',
        'intended word found',
        'recall (intended)',
        'recall (slice 0 truth)',
        'precision',
        'empty',
      ],
      R.recall.summary.map((s) => [
        s.variant,
        s.script,
        s.queries,
        s.intendedFound,
        s.recallIntended,
        s.recallSlice0,
        s.precision,
        s.emptyResults,
      ]),
    );
  }
  if (R.locale) {
    L.push('## Locale', '');
    for (const [label, summary] of Object.entries(R.locale)) {
      L.push(`**${label}**`, '');
      tbl(
        [
          'variant',
          'script',
          'queries',
          'intended word found',
          'recall (intended)',
        ],
        summary.map((s) => [
          s.variant,
          s.script,
          s.queries,
          s.intendedFound,
          s.recallIntended,
        ]),
      );
    }
  }
  writeFileSync(join(OUT, 'report.md'), L.join('\n'));
  console.log(`wrote ${join(OUT, 'report.md')}`);
}

const PHASES = {
  up,
  load,
  vocab,
  write,
  concurrency,
  lookup,
  scan,
  cap: capPhase,
  ident,
  overlap,
  dense,
  recall,
  locale,
  report,
};
const run = async (c) => {
  const t = performance.now();
  await PHASES[c]();
  console.log(`${c}: ${Math.round((performance.now() - t) / 1000)} s`);
};
if (cmd === 'all') for (const c of Object.keys(PHASES)) await run(c);
else if (PHASES[cmd]) await run(cmd);
else throw new Error(`unknown command ${cmd}`);
