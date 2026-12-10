#!/usr/bin/env node
// LIST-SEARCH-TYPO-DESIGN measurement harness (docs/design-notes/LIST-SEARCH-TYPO.md).
//
// Correct the QUERY, not every row: a per-tenant, per-company, per-record-type, per-segment
// vocabulary of normalised words; at search time each typed token is mapped to vocabulary words
// within a small edit distance, and the corrected words feed the EXISTING exact key search
// (stored-column LIKE under forced RLS), exact hits ranked first.
//
// Not part of any CI shard and not in a package.json test chain. Runs against a local, disposable
// PostgreSQL (default: unix socket /var/run/postgresql, port 5433, trust auth). Nothing here touches
// db/migrations or product code. The data generator, the typo set and the key expression are copied
// verbatim from slice 0's scripts/perf/list-search-0.mjs (packet/LIST-SEARCH-1), so the numbers are
// comparable with LIST-SEARCH-0 M4 and LIST-SEARCH-2.
//
//   node --experimental-strip-types scripts/perf/list-search-typo.mjs all --out=<dir>
//   commands: up | load | vocab | write | lookup | scan | recall | locale | report | all
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import process from 'node:process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

const args = process.argv.slice(2);
const cmd = args[0] ?? 'all';
const opt = (k, d) => {
  const a = args.find((x) => x.startsWith(`--${k}=`));
  return a ? a.slice(k.length + 3) : d;
};
const OUT = opt('out', './tmp/list-search-typo');
const ROWS = Number(opt('rows', '100000'));
const REPS = Number(opt('reps', '25'));
const PGHOST = opt('host', process.env.PGHOST ?? '/var/run/postgresql');
const PGPORT = opt('port', process.env.PGPORT ?? '5433');
const OTHER_TENANTS = 99;
const OTHER_ROWS = 1000;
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
const DB = 'lst';
const DBC = 'lstc';

// ---------------------------------------------------------------- psql plumbing
function sh(argv, input) {
  const r = spawnSync(argv[0], argv.slice(1), {
    input,
    encoding: 'utf8',
    maxBuffer: 1 << 30,
  });
  if (r.status !== 0)
    throw new Error(
      `${argv.join(' ')}\n${r.stderr}\n${(r.stdout ?? '').slice(0, 500)}`,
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
const rt = (sql, db = DB) => psql('north_star_module_runtime', db, SETT + sql);
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor((s.length - 1) / 2)];
};
const p95 = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)];
};
const r1 = (x) => Math.round(x * 10) / 10;
const stat = (t) => ({
  median: r1(median(t)),
  p95: r1(p95(t)),
  max: r1(Math.max(...t)),
  n: t.length,
});

/** Run a group of statements REPS+1 times in one runtime session; first round discarded.
 * Returns one array of ms samples per statement of the group. */
function timedGroup(
  stmts,
  reps = REPS,
  setup = '',
  db = DB,
  user = 'north_star_module_runtime',
) {
  let body = `${user === 'postgres' ? '' : SETT}${setup}\\timing on\n\\o /dev/null\n`;
  for (let i = 0; i <= reps; i++) for (const s of stmts) body += `${s};\n`;
  const out = sh([...psqlArgs(user, db), '-f', '-'], body);
  const t = [...out.matchAll(/Time: ([0-9.]+) ms/g)].map((m) => Number(m[1]));
  const tt = t; // SETT and setup run before \\timing on, so only the group is timed
  if (tt.length !== (reps + 1) * stmts.length)
    throw new Error(
      `timing parse: got ${tt.length} of ${(reps + 1) * stmts.length}`,
    );
  const per = stmts.map(() => []);
  for (let i = stmts.length; i < tt.length; i++)
    per[i % stmts.length].push(tt[i]);
  return per;
}
const timed = (sql, reps, setup, db, user) =>
  timedGroup([sql], reps, setup, db, user)[0];

// ---------------------------------------------------------------- normaliser (slice 0 + M5c fast path)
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
const REMOVE =
  '[\\u0001-\\u002f\\u003a-\\u0040\\u005b-\\u0060\\u007b-\\u00bf\\u00d7\\u00f7\\u2000-\\u206f\\u2e00-\\u2e7f\\u3000-\\u303f\\ue000-\\uf8ff\\ufe10-\\ufe6f\\uff00-\\uff0f\\uff1a-\\uff20\\uff3b-\\uff40\\uff5b-\\uff65]';

async function functionsSql() {
  const [from, to] = accentMap();
  return `
CREATE FUNCTION north_star_module.nsm_unicode_case_fold_v1(value text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $f$${await foldSql()}$f$;
CREATE FUNCTION north_star_module.nsm_search_key_v1_slow(value text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $f$
  SELECT regexp_replace(translate(north_star_module.nsm_unicode_case_fold_v1(value), '${from}', '${to}')::text COLLATE "C",
    '${REMOVE}', '', 'g') $f$;
-- M5c's output-identical ASCII fast path (slice 0: 0 differences over 12 x 100,000 values)
CREATE FUNCTION north_star_module.nsm_search_key_v1(value text) RETURNS text
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $f$
  SELECT CASE WHEN value COLLATE "C" ~ '^[\\u0001-\\u007f]*$' THEN regexp_replace(lower(value COLLATE "C"), '[^a-z0-9]', '', 'g')
              ELSE north_star_module.nsm_search_key_v1_slow(value) END $f$;
-- The vocabulary's word splitter: the same fold, accent table and explicit removal ranges as v1,
-- but the removed ranges SPLIT instead of being deleted. Words of 3-32 code points with no ASCII digit.
CREATE FUNCTION north_star_module.nsm_search_words_v1(value text) RETURNS text[]
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $f$
  SELECT coalesce(array_agg(DISTINCT w), '{}') FROM regexp_split_to_table(
    CASE WHEN value COLLATE "C" ~ '^[\\u0001-\\u007f]*$' THEN lower(value COLLATE "C")
         ELSE translate(north_star_module.nsm_unicode_case_fold_v1(left(value, 500)), '${from}', '${to}')::text COLLATE "C" END,
    '${REMOVE}+') w
  WHERE char_length(w) BETWEEN 3 AND 32 AND w !~ '[0-9]' $f$;
-- Deletion neighbourhood (distance 1): the word itself and every one-code-point deletion.
CREATE FUNCTION north_star_module.nsm_search_deletes_v1(word text) RETURNS text[]
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE SET search_path = pg_catalog AS $f$
  SELECT array_agg(DISTINCT d) FROM (SELECT word UNION ALL
    SELECT overlay(word PLACING '' FROM i FOR 1) FROM generate_series(1, char_length(word)) i) x(d) $f$;`;
}
const tagChar = (n) => `chr(${57344 + n})`;
const tagLit = (n) => String.fromCodePoint(0xe000 + n);
function segment(col, n) {
  const v = `north_star_module.nsm_search_key_v1(left(${col}, 500))`;
  return `CASE WHEN nullif(${col}, '') IS NOT NULL THEN E'\\x1e' || ${tagChar(n)} || E'\\x1f' || ${v} ELSE '' END`;
}
const keyExpr = (cols) =>
  `${cols.map(([c, n]) => segment(c, n)).join(' || ')} || E'\\x1e'`;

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
// Fields whose words enter the vocabulary: display name, person names, address, city, notes.
// Identifiers, phone, e-mail, references and serials are matched exactly and never corrected.
const VOCAB_COLS = [
  ['name', 0],
  ['first_name', 2],
  ['last_name', 3],
  ['address_line', 6],
  ['city', 7],
  ['notes', 8],
];

function rls(table) {
  return `ALTER TABLE north_star_module.${table} OWNER TO nsm_owner;
ALTER TABLE north_star_module.${table} ENABLE ROW LEVEL SECURITY;
ALTER TABLE north_star_module.${table} FORCE ROW LEVEL SECURITY;
CREATE POLICY p ON north_star_module.${table} FOR ALL TO north_star_module_runtime
  USING (tenant_id = north_star_internal.trusted_tenant_id() AND environment_id = north_star_internal.trusted_environment_id())
  WITH CHECK (tenant_id = north_star_internal.trusted_tenant_id() AND environment_id = north_star_internal.trusted_environment_id());
GRANT SELECT, INSERT, UPDATE ON north_star_module.${table} TO north_star_module_runtime;`;
}

// ---- data generator, verbatim from slice 0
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

// ---------------------------------------------------------------- the correction (server side, TypeScript twin)
/** Optimal string alignment distance (Levenshtein + adjacent transposition), on code points, with a cut-off. */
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
/** Distance allowed by token length (code points): < 4 never corrected, 4+ distance 1 (OSA). */
const allowed = (tok) => ([...tok].length < 4 ? 0 : 1);
const MAX_CANDIDATES = 8;
const sqlStr = (s) => `'${s.replaceAll("'", "''")}'`;
const sqlArr = (a) => `ARRAY[${a.map(sqlStr).join(',')}]::text[]`;

// lookup statements, one per variant (scope: entity, company A, readable tags R)
const scopeW = (entity, tags) =>
  `v.entity = '${entity}' AND v.company_id = '${CO_A}' AND v.tag = ANY(${sqlArr(tags)})`;
const LOOKUP = {
  /** A: deletion neighbourhood, btree equality under forced RLS, no extension. */
  del: (tok, entity, tags) =>
    `SELECT DISTINCT v.word FROM north_star_module.nsm_search_vocab_del v WHERE ${scopeW(entity, tags)} AND v.del = ANY(${sqlArr(deletes1(tok))}) AND v.word <> ${sqlStr(tok)}`,
  /** B: fuzzystrmatch levenshtein_less_equal(…, 2) over the scope's words in the length band (no index can serve it). */
  lev: (tok, entity, tags) => {
    const L = [...tok].length;
    return `SELECT DISTINCT v.word FROM north_star_module.nsm_search_vocab v WHERE ${scopeW(entity, tags)} AND v.wlen BETWEEN ${L - 2} AND ${L + 2} AND north_star_module.levenshtein_less_equal(${sqlStr(tok)}, v.word, 2) <= 2 AND v.word <> ${sqlStr(tok)}`;
  },
  /** C: pg_trgm similarity over the scope's words under forced RLS (the GIN index cannot be used). */
  trgm: (tok, entity, tags) =>
    `SELECT v.word FROM north_star_module.nsm_search_vocab v WHERE ${scopeW(entity, tags)} AND north_star_module.similarity(${sqlStr(tok)}, v.word) >= 0.3 AND v.word <> ${sqlStr(tok)} GROUP BY v.word ORDER BY max(north_star_module.similarity(${sqlStr(tok)}, v.word)) DESC, v.word LIMIT ${MAX_CANDIDATES}`,
  /** D: client-side: fetch the scope's words in the length band, OSA in the server process. */
  client: (tok, entity, tags) => {
    const L = [...tok].length;
    return `SELECT DISTINCT v.word FROM north_star_module.nsm_search_vocab v WHERE ${scopeW(entity, tags)} AND v.wlen BETWEEN ${L - 1} AND ${L + 1}`;
  },
  /** C2: pg_trgm GIN on an RLS-free copy, read as its owner (the 'definer path'); shown for its speed only. */
  trgmGin: (tok, entity, tags) =>
    `SELECT v.word FROM north_star_module.nsm_search_vocab_open v WHERE ${scopeW(entity, tags)} AND v.tenant_id = '${T0}' AND v.word OPERATOR(north_star_module.%) ${sqlStr(tok)} AND v.word <> ${sqlStr(tok)} GROUP BY v.word ORDER BY max(north_star_module.similarity(${sqlStr(tok)}, v.word)) DESC, v.word LIMIT ${MAX_CANDIDATES}`,
};
/** Final candidate list from a lookup's rows. del/lev/client verify with OSA; trgm takes its own ranking. */
function pick(variant, tok, words) {
  if (allowed(tok) === 0) return [];
  if (variant === 'trgm' || variant === 'trgmGin')
    return words.slice(0, MAX_CANDIDATES);
  const d = allowed(tok);
  return words
    .map((w) => [w, osa(tok, w, d)])
    .filter(([, x]) => x <= d)
    .sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, MAX_CANDIDATES)
    .map(([w]) => w);
}
/** The server normalises typed text with the same nsm_search_key_v1 as the key (e.g. final sigma folds to sigma). */
const normCache = new Map();
function norm(tok, db = DB) {
  const k = `${db}|${tok}`;
  if (!normCache.has(k))
    normCache.set(
      k,
      su(
        `SELECT north_star_module.nsm_search_key_v1(${sqlStr(tok)})`,
        db,
      ).trim(),
    );
  return normCache.get(k);
}
function lookupRun(variant, tok, entity, tags, db = DB) {
  const sql = LOOKUP[variant](tok, entity, tags);
  const user = variant === 'trgmGin' ? 'postgres' : 'north_star_module_runtime';
  const raw = (user === 'postgres' ? su(sql, db) : rt(sql, db)).trim();
  const words = raw ? raw.split('\n') : [];
  return {
    sql,
    rows: words.length,
    candidates: pick(variant, tok, words),
    user,
  };
}

// ---------------------------------------------------------------- the corrected search statement
const SCOPE = `t.company_id = '${CO_A}' AND t.archived_at IS NULL`;
const lk = (tok) => `t.nsm_search_key LIKE ${sqlStr('%' + tok + '%')}`;
function exactPred(toks) {
  if (toks.length === 1) return lk(toks[0]);
  return `(${lk(toks.join(''))} OR (${toks.map(lk).join(' AND ')}))`;
}
/** Exact OR corrected, per token; exact hits first; close matches kept only while exact hits < 5. */
function correctedSql(toks, cands, mode = 'page') {
  const per = toks.map((t, i) => {
    const alts = [t, ...(cands[i] ?? [])];
    return alts.length === 1 ? lk(t) : `(${alts.map(lk).join(' OR ')})`;
  });
  const anyPred =
    toks.length === 1
      ? per[0]
      : `(${lk(toks.join(''))} OR (${per.join(' AND ')}))`;
  const m = `SELECT t.id, t.name, ${exactPred(toks)} AS exact FROM north_star_module.cust t WHERE ${SCOPE} AND ${anyPred}`;
  if (mode === 'ids') return m;
  return `WITH m AS MATERIALIZED (${m}), c AS (SELECT count(*) FILTER (WHERE exact) AS e, count(*) AS a FROM m)
SELECT m.id, m.name, m.exact, c.e AS exact_total, c.a AS all_total FROM m, c WHERE m.exact OR c.e < 5 ORDER BY m.exact DESC, m.name, m.id LIMIT 50`;
}
/** Today's exact page + count in one scan (slice 0 M1 shape), for the baseline. */
const exactSql = (toks) =>
  `SELECT t.id, t.name, count(*) OVER () AS total FROM north_star_module.cust t WHERE ${SCOPE} AND ${exactPred(toks)} ORDER BY t.name, t.id LIMIT 50`;

// ---------------------------------------------------------------- phases
async function up() {
  for (const db of [DB, DBC]) su(`DROP DATABASE IF EXISTS ${db}`, 'postgres');
  try {
    su(
      `DROP ROLE IF EXISTS north_star_module_runtime; DROP ROLE IF EXISTS nsm_owner;`,
      'postgres',
    );
  } catch {
    /* objects in other dbs */
  }
  su(
    `CREATE ROLE nsm_owner NOLOGIN; CREATE ROLE north_star_module_runtime LOGIN NOSUPERUSER NOBYPASSRLS;`,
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
    trusted: su(
      `SELECT string_agg(name || ' ' || version || ' trusted=' || trusted, '; ' ORDER BY name) FROM pg_available_extension_versions WHERE name IN ('pg_trgm','fuzzystrmatch') AND version IN ('1.6','1.2')`,
    ).trim(),
  };
  save();
}

function vocabDdl() {
  return `
CREATE TABLE north_star_module.nsm_search_vocab (tenant_id uuid NOT NULL, environment_id uuid NOT NULL, entity text COLLATE "C" NOT NULL,
  company_id uuid NOT NULL, tag text COLLATE "C" NOT NULL, word text COLLATE "C" NOT NULL, wlen smallint NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, entity, company_id, tag, word));
CREATE INDEX nsm_search_vocab_len ON north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, wlen);
CREATE TABLE north_star_module.nsm_search_vocab_del (tenant_id uuid NOT NULL, environment_id uuid NOT NULL, entity text COLLATE "C" NOT NULL,
  company_id uuid NOT NULL, del text COLLATE "C" NOT NULL, tag text COLLATE "C" NOT NULL, word text COLLATE "C" NOT NULL,
  PRIMARY KEY (tenant_id, environment_id, entity, company_id, del, tag, word));
${rls('nsm_search_vocab')}
${rls('nsm_search_vocab_del')}
-- derived data, not business data: the sweep (prune) deletes and rebuilds it under the same RLS
GRANT DELETE ON north_star_module.nsm_search_vocab, north_star_module.nsm_search_vocab_del TO north_star_module_runtime;`;
}
/** Vocabulary rows of a set of customer rows `src` (a table or transition table). */
const vocabSelect = (src, entity = 'cust') =>
  `SELECT DISTINCT s.tenant_id, s.environment_id, '${entity}', s.company_id, x.tag, w, char_length(w)::smallint
   FROM ${src} s CROSS JOIN LATERAL (VALUES ${VOCAB_COLS.map(([c, n]) => `(${tagChar(n)}, s.${c})`).join(', ')}) x(tag, v)
   CROSS JOIN LATERAL unnest(north_star_module.nsm_search_words_v1(x.v)) w WHERE x.v IS NOT NULL`;
const delSelect = (src) =>
  `SELECT i.tenant_id, i.environment_id, i.entity, i.company_id, d, i.tag, i.word FROM ${src} i CROSS JOIN LATERAL unnest(north_star_module.nsm_search_deletes_v1(i.word)) d`;
function triggerDdl(table) {
  return `
CREATE FUNCTION north_star_module.${table}_vocab() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
BEGIN
  WITH ins AS (INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, tag, word, wlen)
      ${vocabSelect('nt')} ON CONFLICT DO NOTHING
      RETURNING tenant_id, environment_id, entity, company_id, tag, word)
  INSERT INTO north_star_module.nsm_search_vocab_del (tenant_id, environment_id, entity, company_id, del, tag, word)
    ${delSelect('ins')} ON CONFLICT DO NOTHING;
  RETURN NULL;
END $f$;
CREATE TRIGGER ${table}_vocab_ins AFTER INSERT ON north_star_module.${table} REFERENCING NEW TABLE AS nt FOR EACH STATEMENT EXECUTE FUNCTION north_star_module.${table}_vocab();
CREATE TRIGGER ${table}_vocab_upd AFTER UPDATE ON north_star_module.${table} REFERENCING NEW TABLE AS nt FOR EACH STATEMENT EXECUTE FUNCTION north_star_module.${table}_vocab();`;
}

async function schema(db, rows, others) {
  su(
    `
CREATE SCHEMA north_star_internal; CREATE SCHEMA north_star_module AUTHORIZATION nsm_owner;
CREATE FUNCTION north_star_internal.trusted_tenant_id() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE SET search_path = pg_catalog
  AS $$ SELECT nullif(current_setting('north_star.tenant_id', true), '')::uuid $$;
CREATE FUNCTION north_star_internal.trusted_environment_id() RETURNS uuid LANGUAGE sql STABLE PARALLEL SAFE SET search_path = pg_catalog
  AS $$ SELECT nullif(current_setting('north_star.environment_id', true), '')::uuid $$;
GRANT USAGE ON SCHEMA north_star_internal, north_star_module TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id() TO north_star_module_runtime;
CREATE EXTENSION pg_trgm SCHEMA north_star_module;
CREATE EXTENSION fuzzystrmatch SCHEMA north_star_module;
${await functionsSql()}
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA north_star_module TO north_star_module_runtime;`,
    db,
  );
  const base = `tenant_id uuid NOT NULL, environment_id uuid NOT NULL, id uuid NOT NULL, company_id uuid NOT NULL, archived_at timestamptz,
    name text, code text, first_name text, last_name text, phone text, email text, address_line text, city text, notes text, ref1 text, ref2 text, serial text`;
  const cols12 = CUST_COLS.map((c, i) => [c, i]);
  su(
    `CREATE TABLE north_star_module.cust (${base}, nsm_search_key text COLLATE "C" GENERATED ALWAYS AS (${keyExpr(cols12)}) STORED, PRIMARY KEY (tenant_id, environment_id, id));
CREATE TABLE north_star_module.cust_nt (LIKE north_star_module.cust INCLUDING GENERATED INCLUDING DEFAULTS, PRIMARY KEY (tenant_id, environment_id, id));
${vocabDdl()}`,
    db,
  );
  const t0 = performance.now();
  su(custInsert('cust', rows, others, OTHER_ROWS) + plantSql('cust'), db);
  const loadMs = performance.now() - t0;
  su(
    `${rls('cust')}\n${rls('cust_nt')}\nVACUUM (ANALYZE) north_star_module.cust;`,
    db,
  );
  return loadMs;
}

async function load() {
  const loadMs = await schema(DB, ROWS, OTHER_TENANTS);
  // forklift-themed item words do not exist in the customer generator beyond notes ('forklift'); planted words are rare.
  results.load = { custMs: Math.round(loadMs) };
  save();
}

/** Build the vocabulary from the loaded table (the sweep), size, and the synthetic-scale scopes. */
function vocab() {
  const out = {};
  // The sweep as the runtime role under forced RLS, for the big tenant: delete + rebuild in one transaction.
  const sweep = (entity) => `BEGIN;
DELETE FROM north_star_module.nsm_search_vocab_del WHERE entity = '${entity}';
DELETE FROM north_star_module.nsm_search_vocab WHERE entity = '${entity}';
WITH ins AS (INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, tag, word, wlen)
  ${vocabSelect('north_star_module.cust')} RETURNING tenant_id, environment_id, entity, company_id, tag, word)
INSERT INTO north_star_module.nsm_search_vocab_del (tenant_id, environment_id, entity, company_id, del, tag, word) ${delSelect('ins')};
COMMIT`;
  // idempotent re-run: start from empty vocabulary tables
  su(`DROP TRIGGER IF EXISTS cust_vocab_ins ON north_star_module.cust; DROP TRIGGER IF EXISTS cust_vocab_upd ON north_star_module.cust;
DROP FUNCTION IF EXISTS north_star_module.cust_vocab(); DROP TABLE IF EXISTS north_star_module.nsm_search_vocab_open;
TRUNCATE north_star_module.nsm_search_vocab, north_star_module.nsm_search_vocab_del;`);
  // other tenants first (as owner, no RLS), then T0 timed as the runtime role
  su(`INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, tag, word, wlen)
  ${vocabSelect(`(SELECT * FROM north_star_module.cust WHERE tenant_id <> '${T0}')`)};
INSERT INTO north_star_module.nsm_search_vocab_del (tenant_id, environment_id, entity, company_id, del, tag, word)
  ${delSelect(`(SELECT * FROM north_star_module.nsm_search_vocab WHERE tenant_id <> '${T0}')`)};`);
  const parts = timedGroup(
    sweep('cust')
      .split(';')
      .map((x) => x.trim())
      .filter(Boolean),
    3,
  );
  const t = parts[0].map((_, i) => parts.reduce((s, p) => s + p[i], 0));
  out.sweepT0 = {
    ...stat(t),
    note: 'delete + rebuild of the big tenant (100k rows), runtime role, forced RLS, one transaction; includes the commit',
  };
  // Synthetic large scopes: the natural words of company A plus N pseudo-words, for lookup scaling.
  const syl = `array['ba','ce','di','do','fu','ga','he','ki','lo','ma','ne','ri','sa','te','vo','zu','an','er','in','os','ul','tr','st','ch','sh','br','cl','gr','pl','th']`;
  for (const [entity, n] of [
    ['syn10k', 10000],
    ['syn50k', 50000],
    ['syn200k', 200000],
  ]) {
    su(`INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, tag, word, wlen)
  SELECT tenant_id, environment_id, '${entity}', company_id, tag, word, wlen FROM north_star_module.nsm_search_vocab WHERE tenant_id = '${T0}' AND entity = 'cust' AND company_id = '${CO_A}';
SELECT setseed(0.5);
INSERT INTO north_star_module.nsm_search_vocab (tenant_id, environment_id, entity, company_id, tag, word, wlen)
  SELECT '${T0}', '${ENV}', '${entity}', '${CO_A}', chr(57344 + (array[0,2,3,6,7,8])[1 + floor(random()*6)::int]), w, char_length(w)
  FROM (SELECT DISTINCT (SELECT string_agg((${syl})[1 + floor(random()*30)::int], '') FROM generate_series(1, 2 + (g % 4) + (g*0)) k) AS w
        FROM generate_series(1, ${Math.round(n * 1.25)}) g) s
  WHERE char_length(w) BETWEEN 4 AND 14 LIMIT ${n} ON CONFLICT DO NOTHING;
INSERT INTO north_star_module.nsm_search_vocab_del (tenant_id, environment_id, entity, company_id, del, tag, word)
  ${delSelect(`(SELECT * FROM north_star_module.nsm_search_vocab WHERE entity = '${entity}')`)} ON CONFLICT DO NOTHING;`);
  }
  su(`CREATE TABLE north_star_module.nsm_search_vocab_open AS SELECT * FROM north_star_module.nsm_search_vocab;
CREATE INDEX ON north_star_module.nsm_search_vocab_open USING gin (word north_star_module.gin_trgm_ops);
CREATE INDEX ON north_star_module.nsm_search_vocab_open (tenant_id, environment_id, entity, company_id, tag, word);
VACUUM ANALYZE north_star_module.nsm_search_vocab; VACUUM ANALYZE north_star_module.nsm_search_vocab_del; VACUUM ANALYZE north_star_module.nsm_search_vocab_open;`);
  su(triggerDdl('cust'));
  out.size = JSON.parse(
    su(`SELECT json_agg(x ORDER BY x.entity) FROM (
    SELECT v.entity, count(*) AS vocab_rows, count(DISTINCT v.word) AS distinct_words,
      count(*) FILTER (WHERE v.company_id = '${CO_A}') AS rows_company_a,
      (SELECT count(*) FROM north_star_module.nsm_search_vocab_del d WHERE d.tenant_id = '${T0}' AND d.entity = v.entity) AS del_rows,
      round(avg(v.wlen), 1) AS avg_len
    FROM north_star_module.nsm_search_vocab v WHERE v.tenant_id = '${T0}' GROUP BY v.entity) x`),
  );
  out.sizeByTag = su(
    `SELECT tag::text || '=' || count(*) FROM north_star_module.nsm_search_vocab WHERE tenant_id = '${T0}' AND entity = 'cust' AND company_id = '${CO_A}' GROUP BY tag ORDER BY tag`,
  )
    .trim()
    .split('\n')
    .map((x) => {
      const [t, n] = x.split('=');
      return `${CUST_COLS[t.codePointAt(0) - 0xe000]}=${n}`;
    });
  out.allTenants = JSON.parse(
    su(`SELECT json_build_object('vocab_rows', (SELECT count(*) FROM north_star_module.nsm_search_vocab WHERE entity = 'cust'),
    'del_rows', (SELECT count(*) FROM north_star_module.nsm_search_vocab_del WHERE entity = 'cust'),
    'vocab_mb_all_entities', pg_total_relation_size('north_star_module.nsm_search_vocab') / 1048576.0,
    'del_mb_all_entities', pg_total_relation_size('north_star_module.nsm_search_vocab_del') / 1048576.0,
    'cust_mb', pg_total_relation_size('north_star_module.cust') / 1048576.0)`),
  );
  results.vocab = out;
  save();
}

/** Write cost: the statement trigger on inserts and updates, against an identical table without it. */
function write() {
  const out = {};
  // Bulk: 10,000 rows copied from the big tenant under new ids (steady state: their words already exist; the fresh variant adds one 32-letter word per row, the md5 in the name has digits and is not a word).
  const bulk = (
    table,
    fresh,
  ) => `BEGIN; INSERT INTO north_star_module.${table} (tenant_id, environment_id, id, company_id, name, code, first_name, last_name, phone, email, address_line, city, notes, ref1, ref2, serial)
    SELECT tenant_id, environment_id, md5('n' || id::text || clock_timestamp()::text)::uuid, company_id,
      ${fresh ? `name || ' ' || md5(id::text || clock_timestamp()::text)::text` : 'name'}, code, first_name,
      ${fresh ? `translate(md5(id::text || clock_timestamp()::text), '0123456789', 'ghijklmnop')` : 'last_name'}, phone, email, address_line, city, notes, ref1, ref2, serial
    FROM north_star_module.cust WHERE tenant_id = '${T0}' LIMIT 10000; ROLLBACK`;
  for (const [label, table, fresh] of [
    ['10k rows, words already known, no trigger', 'cust_nt', false],
    ['10k rows, words already known, with trigger', 'cust', false],
    [
      '10k rows, every row brings one new 32-letter word, no trigger',
      'cust_nt',
      true,
    ],
    [
      '10k rows, every row brings one new 32-letter word, with trigger',
      'cust',
      true,
    ],
  ]) {
    const t = timedGroup(
      bulk(table, fresh)
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean),
      5,
    );
    out[label] = stat(t[1]);
  }
  // Single-row inserts and updates, autocommit (each its own transaction): 200 each.
  const single = (table, kind) => {
    const stmts = [];
    for (let i = 0; i < 200; i++) {
      const id = `md5('s${table}${kind}${i}' || '${Date.now()}')::uuid`;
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
          `UPDATE north_star_module.${table} SET name = 'Upd ' || ${i} || ' Wexbridge${String.fromCharCode(97 + (i % 26))}' WHERE tenant_id = '${T0}' AND environment_id = '${ENV}' AND id = md5('c' || '${T0}' || ${1000 + i})::uuid`,
        );
    }
    let body = `${SETT}\\timing on\n\\o /dev/null\n${stmts.join(';\n')};\n`;
    const o = sh(
      [...psqlArgs('north_star_module_runtime', DB), '-f', '-'],
      body,
    );
    return [...o.matchAll(/Time: ([0-9.]+) ms/g)].map((m) => Number(m[1]));
  };
  su(`DROP TABLE IF EXISTS north_star_module.cust_bak; CREATE TABLE north_star_module.cust_bak AS SELECT id, name FROM north_star_module.cust WHERE tenant_id = '${T0}' AND id IN (SELECT md5('c' || '${T0}' || g)::uuid FROM generate_series(1000, 1200) g);
INSERT INTO north_star_module.cust_nt SELECT tenant_id, environment_id, id, company_id, archived_at, name, code, first_name, last_name, phone, email, address_line, city, notes, ref1, ref2, serial FROM north_star_module.cust WHERE tenant_id = '${T0}' AND id IN (SELECT md5('c' || '${T0}' || g)::uuid FROM generate_series(1000, 1200) g)`);
  for (const kind of ['insert-known', 'insert-new', 'update'])
    for (const table of ['cust_nt', 'cust'])
      out[`single ${kind}, ${table === 'cust' ? 'with' : 'no'} trigger`] = stat(
        single(table, kind),
      );
  // clean up the probe rows (disposable database) so later phases see the loaded data only
  su(`DELETE FROM north_star_module.cust WHERE name IN ('John Smith') AND notes = 'forklift rental deposit paid' AND code IS NULL;
DELETE FROM north_star_module.cust WHERE name = 'Quorvath Ellsbrine';
DELETE FROM north_star_module.nsm_search_vocab WHERE word LIKE 'quorvath%' OR word LIKE 'ellsbrine%' OR word LIKE 'wexbridge%' OR word = 'upd';
DELETE FROM north_star_module.nsm_search_vocab_del WHERE word LIKE 'quorvath%' OR word LIKE 'ellsbrine%' OR word LIKE 'wexbridge%' OR word = 'upd';
UPDATE north_star_module.cust c SET name = b.name FROM north_star_module.cust_bak b WHERE c.tenant_id = '${T0}' AND c.id = b.id;
TRUNCATE north_star_module.cust_nt; VACUUM ANALYZE north_star_module.cust;`);
  results.write = out;
  save();
}

const PROBES = [
  ['jonh', 'john (4, transposition)'],
  ['smiht', 'smith (5, transposition)'],
  ['forklfit', 'forklift (8, transposition, a notes word)'],
  ['jonathn', 'jonathan (7, deletion)'],
  ['springfeild', 'springfield (11, transposition)'],
  ['richadrson', 'richardson (10, transposition)'],
  ['warehuose', 'warehouse (9, transposition)'],
  ['γιωργος'.replace('ρ', 'ρρ'), 'γιωργος (Greek, insertion)'],
  ['ивнов', 'иванов (Cyrillic, deletion)'],
  ['qzxjvk', 'nothing near it (zero candidates)'],
];
const R_ALL = VOCAB_COLS.map(([, n]) => tagLit(n));

/** Lookup cost per variant, per scope size. */
function lookup() {
  const out = [];
  const plans = [];
  for (const entity of ['cust', 'syn10k', 'syn50k', 'syn200k'])
    for (const variant of ['del', 'lev', 'trgm', 'client', 'trgmGin']) {
      const samples = [];
      let cand = 0,
        rows = 0;
      for (const [tok0] of PROBES) {
        const tok = norm(tok0);
        const r = lookupRun(variant, tok, entity, R_ALL);
        cand += r.candidates.length;
        rows += r.rows;
        const t = timed(r.sql, 15, '', DB, r.user);
        // server-side OSA over the returned rows (D/A/B), timed in this process
        const words = (r.user === 'postgres' ? su(r.sql) : rt(r.sql))
          .trim()
          .split('\n')
          .filter(Boolean);
        const j0 = performance.now();
        for (let k = 0; k < 50; k++) pick(variant, tok, words);
        const js = (performance.now() - j0) / 50;
        samples.push(...t.map((x) => x + js));
        if (entity === 'syn50k' && tok === 'forklfit')
          plans.push({
            title: `lookup ${variant} 'forklfit' over syn50k`,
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

/** The corrected search statement and the end-to-end total (lookup A + OSA + statement), at 100k rows. */
function scan() {
  const out = [];
  const plans = [];
  const queries = [
    ['jonh'],
    ['smiht'],
    ['forklfit'],
    ['springfeild'],
    ['richadrson'],
    ['warehuose'],
    ['jonh', 'smiht'],
    ['ивнов'],
    ['smith'],
    ['qzxjvk'],
    ['qzxjvk', 'wvhqtz'],
    ['zephyrquill'],
  ];
  // serial: no parallel workers (the planner then picks a pkey index scan over the whole tenant here);
  // serial-bitmap: no workers and no plain index scan (the serial plan slice 0's pinned host chose).
  const MODES = {
    parallel: '',
    serial: 'SET max_parallel_workers_per_gather = 0;',
    'serial-bitmap':
      'SET max_parallel_workers_per_gather = 0; SET enable_indexscan = off;',
  };
  for (const [parallel, setup] of Object.entries(MODES)) {
    for (const toks0 of queries) {
      const toks = toks0.map((x) => norm(x));
      const cands = toks.map(
        (t) => lookupRun('del', t, 'cust', R_ALL).candidates,
      );
      const look = toks.map((t) => LOOKUP.del(t, 'cust', R_ALL));
      const [tl0, tl1, tc, te] = timedGroup(
        [
          look[0],
          look[1] ?? 'SELECT 1',
          correctedSql(toks, cands),
          exactSql(toks),
        ],
        REPS,
        setup,
      );
      const total = tc.map(
        (x, i) => x + tl0[i] + (toks.length > 1 ? tl1[i] : 0),
      );
      const res = rt(correctedSql(toks, cands).replace('LIMIT 50', 'LIMIT 1'))
        .trim()
        .split('|');
      const rec = {
        parallel,
        q: toks.join(' '),
        candidates: cands.map((c) => c.join(',')).join(' / '),
        exactToday: stat(te),
        corrected: stat(tc),
        lookup: stat(toks.length > 1 ? tl0.map((x, i) => x + tl1[i]) : tl0),
        total: stat(total),
        exactHits: Number(res[3] ?? 0),
        allHits: Number(res[4] ?? 0),
      };
      out.push(rec);
      console.log(
        'scan',
        parallel,
        rec.q,
        rec.candidates,
        rec.corrected.p95,
        rec.total.p95,
        rec.exactHits,
        rec.allHits,
      );
      if (parallel !== 'serial' && ['forklfit', 'jonh smiht'].includes(rec.q))
        plans.push({
          title: `corrected statement '${rec.q}' (${parallel})`,
          text: rt(
            `${setup}\nEXPLAIN (ANALYZE, BUFFERS) ${correctedSql(toks, cands)}`,
          ).trim(),
        });
    }
  }
  // Timing channel: the same absent token with 0 and with 8 (absent) candidates.
  const pad = Array.from({ length: 8 }, (_, i) => `qzxjv${'abcdefgh'[i]}k`);
  const ch = {};
  for (const [parallel, setup] of Object.entries(MODES)) {
    const [a, b] = timedGroup(
      [correctedSql(['qzxjvk'], [[]]), correctedSql(['qzxjvk'], [pad])],
      REPS,
      setup,
    );
    ch[parallel] = { zeroCandidates: stat(a), eightCandidates: stat(b) };
  }
  results.scan = out;
  results.timingChannel = ch;
  results.scanPlans = plans;
  save();
}

/** Cost per candidate: one absent token with 0, 1, 2, 4 and 8 absent candidates, per plan mode (sets the cap). */
function cap() {
  const out = [];
  const MODES = {
    parallel: '',
    serial: 'SET max_parallel_workers_per_gather = 0;',
    'serial-bitmap':
      'SET max_parallel_workers_per_gather = 0; SET enable_indexscan = off;',
  };
  const pad = Array.from({ length: 8 }, (_, i) => `qzxjv${'abcdefgh'[i]}k`);
  for (const [mode, setup] of Object.entries(MODES)) {
    const ns = [0, 1, 2, 4, 8];
    const t = timedGroup(
      ns.map((n) => correctedSql(['qzxjvk'], [pad.slice(0, n)])),
      REPS,
      setup,
    );
    ns.forEach((n, i) => out.push({ mode, candidates: n, ...stat(t[i]) }));
    console.log(
      mode,
      ns.map((n, i) => `${n}:${stat(t[i]).median}/${stat(t[i]).p95}`).join(' '),
    );
  }
  results.cap = out;
  save();
}

/** Recall on slice 0's typo set (100 queries), per variant, against slice 0's ground truth and the intended word. */
function recallIn(db, variants, set) {
  const rows = [];
  const lev = (a, b) => `north_star_module.levenshtein(${sqlStr(a)}, ${b})`;
  for (const variant of variants) {
    let script = '';
    for (const { typo: typo0, word, script: sc } of set) {
      const typo = norm(typo0, db);
      const cands = [lookupRun(variant, typo, 'cust', R_ALL, db).candidates];
      const k = [...typo].length <= 3 ? 1 : 2;
      const rel0 = `(${lev(typo, 'lower(t.first_name)')} <= ${k} OR ${lev(typo, 'lower(t.last_name)')} <= ${k} OR ${lev(typo, 'lower(t.city)')} <= ${k})`;
      const rel1 = `(lower(t.first_name) = ${sqlStr(word)} OR lower(t.last_name) = ${sqlStr(word)} OR lower(t.city) = ${sqlStr(word)})`;
      const ids = correctedSql([typo], cands, 'ids');
      script += `SELECT ${sqlStr(`${sc}|${word}|${typo}|${cands[0].join(',')}`)},
  (SELECT count(*) FROM (${ids}) r),
  (SELECT count(*) FROM north_star_module.cust t WHERE ${SCOPE} AND ${rel0}),
  (SELECT count(*) FROM north_star_module.cust t WHERE ${SCOPE} AND ${rel0} AND t.id IN (SELECT id FROM (${ids}) r)),
  (SELECT count(*) FROM north_star_module.cust t WHERE ${SCOPE} AND ${rel1}),
  (SELECT count(*) FROM north_star_module.cust t WHERE ${SCOPE} AND ${rel1} AND t.id IN (SELECT id FROM (${ids}) r));\n`;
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

/** The same in a C-ctype database (slice 0's N9): 20k rows, vocabulary built by the trigger. */
async function locale() {
  await schema(DBC, 20000, 0);
  su(triggerDdl('cust'), DBC);
  su(
    `UPDATE north_star_module.cust SET name = name; VACUUM ANALYZE north_star_module.cust; ANALYZE north_star_module.nsm_search_vocab;`,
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
  const ms = (s) => (s ? `${s.median} / ${s.p95}` : '');
  L.push('# LIST-SEARCH-TYPO-DESIGN — measurements', '');
  L.push(
    `Harness: \`scripts/perf/list-search-typo.mjs\`. Medians / p95 in ms. Role \`north_star_module_runtime\` under forced RLS unless a row says otherwise.`,
    '',
  );
  L.push(
    '## Environment',
    '',
    '```',
    JSON.stringify(results.env, null, 1),
    '```',
    '',
  );
  if (results.vocab) {
    L.push('## Vocabulary size and sweep', '');
    tbl(
      [
        'scope (big tenant)',
        'vocab rows',
        'distinct words',
        'rows in company A',
        'deletion rows',
        'avg length',
      ],
      results.vocab.size.map((x) => [
        x.entity,
        x.vocab_rows,
        x.distinct_words,
        x.rows_company_a,
        x.del_rows,
        x.avg_len,
      ]),
    );
    L.push(
      `Company A words by field: ${results.vocab.sizeByTag.join(', ')}.`,
      '',
    );
    L.push('```', JSON.stringify(results.vocab.allTenants), '```', '');
    L.push(
      `Sweep (delete + rebuild the big tenant's vocabulary): ${ms(results.vocab.sweepT0)} (n=${results.vocab.sweepT0.n}).`,
      '',
    );
  }
  if (results.write) {
    L.push('## Write cost', '');
    tbl(
      ['case', 'median / p95'],
      Object.entries(results.write).map(([k, v]) => [k, ms(v)]),
    );
  }
  if (results.lookup) {
    L.push(
      '## Lookup (query correction) per variant and scope; includes the server-side OSA step',
      '',
    );
    tbl(
      [
        'scope',
        'variant',
        'median / p95',
        'max',
        'rows returned (avg)',
        'candidates (avg)',
      ],
      results.lookup.map((x) => [
        x.entity,
        x.variant,
        `${x.median} / ${x.p95}`,
        x.max,
        x.avgRowsReturned,
        x.avgCandidates,
      ]),
    );
  }
  if (results.scan) {
    L.push('## Corrected search at 100k rows (lookup A + one statement)', '');
    tbl(
      [
        'parallel',
        'query',
        'candidates',
        'exact today',
        'corrected statement',
        'lookup',
        'total',
        'exact / all hits',
      ],
      results.scan.map((x) => [
        x.parallel,
        x.q,
        x.candidates || '-',
        ms(x.exactToday),
        ms(x.corrected),
        ms(x.lookup),
        ms(x.total),
        `${x.exactHits} / ${x.allHits}`,
      ]),
    );
    L.push(
      'Timing channel (absent token, 0 vs 8 absent candidates):',
      '',
      '```',
      JSON.stringify(results.timingChannel, null, 1),
      '```',
      '',
    );
  }
  if (results.cap) {
    L.push('## Cost per candidate (absent token, absent candidates)', '');
    tbl(
      ['mode', 'candidates', 'median / p95'],
      results.cap.map((x) => [x.mode, x.candidates, `${x.median} / ${x.p95}`]),
    );
  }
  if (results.recall) {
    L.push("## Recall on slice 0's typo set (100 queries)", '');
    tbl(
      [
        'variant',
        'script',
        'queries',
        'recall (slice-0 truth)',
        'recall (intended word)',
        'intended word fully found',
        'precision',
        'empty',
      ],
      results.recall.summary.map((s) => [
        s.variant,
        s.script,
        s.queries,
        s.recallSlice0,
        s.recallIntended,
        s.intendedFound,
        s.precision,
        s.emptyResults,
      ]),
    );
    const miss = results.recall.rows.filter(
      (x) => x.variant === 'del' && x.rel1 > 0 && x.hit1 < x.rel1,
    );
    L.push(
      `Variant del, queries whose intended word is not fully found: ${miss.map((x) => `${x.typo}→${x.word} [${x.cands}]`).join('; ') || 'none'}.`,
      '',
    );
  }
  if (results.locale) {
    L.push('## Locale (20 Latin, 20 Greek, 20 Cyrillic typos; 20k rows)', '');
    const rows = [];
    for (const [db, ss] of Object.entries(results.locale))
      for (const s of ss)
        rows.push([
          db,
          s.variant,
          s.script,
          s.recallIntended,
          s.intendedFound,
          s.recallSlice0,
        ]);
    tbl(
      [
        'datctype',
        'variant',
        'script',
        'recall (intended)',
        'fully found',
        'recall (slice-0 truth)',
      ],
      rows,
    );
  }
  for (const [k, ps] of [
    ['lookupPlans', results.lookupPlans],
    ['scanPlans', results.scanPlans],
  ])
    if (ps) {
      L.push(`## Plans: ${k}`, '');
      for (const p of ps)
        L.push(`### ${p.title}`, '', '```', p.text, '```', '');
    }
  writeFileSync(join(OUT, 'report.md'), L.join('\n'));
  console.log(join(OUT, 'report.md'));
}

const PHASES = {
  up,
  load,
  vocab,
  write,
  lookup,
  scan,
  cap,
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
