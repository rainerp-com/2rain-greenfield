#!/usr/bin/env node
// LIST-SEARCH-TYPO slice T1 measurement harness (docs/design-notes/LIST-SEARCH-TYPO.md §2.3, on
// packet/LIST-SEARCH-TYPO-DESIGN). Not part of any CI shard or package.json test chain.
//
//   PATH=/tmp/fakebin:$PATH node --import tsx scripts/perf/list-search-typo-t1.mjs [--rows=100000] [--reps=200]
//
// Boots the composed application once in a disposable PostgreSQL (migrations, roles and the
// materializer's case fold), then builds a company-owned keyed probe table carrying the very
// trigger the materializer generates (three v1 segments: name, city, street), loads the note's
// data size (100,000 rows, two companies, Zipf-distributed name-like words), and measures as the
// shipped code runs: the log on insert, one runner drain and one sweep, then the lookup
// (lookupSearchCorrections) as north_star_module_runtime under forced row-level security.
import console from 'node:console';
import process from 'node:process';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';

import { startComposedApplication } from '../../apps/api/src/composition-root.ts';
import {
  searchKeySegmentTag,
  searchVocabularyDeletes,
} from '../../packages/canonical-model/src/search-key.ts';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.ts';
import {
  lookupSearchCorrections,
  runSearchVocabularyPass,
} from '../../packages/postgres-provider/src/search-vocabulary.ts';
import { withEphemeralPostgres } from '../../test/helpers/postgres.ts';

const args = process.argv.slice(2);
const opt = (key, fallback) => {
  const found = args.find((value) => value.startsWith(`--${key}=`));
  return found ? found.slice(key.length + 3) : fallback;
};
const ROWS = Number(opt('rows', '100000'));
const REPS = Number(opt('reps', '200'));
const TABLE = 'search_vocab_perf';
const COMPANIES = [
  '0000000a-0000-4000-8000-00000000000a',
  '0000000b-0000-4000-8000-00000000000b',
];
const TAGS = {
  city: searchKeySegmentTag('perf_city'),
  name: searchKeySegmentTag('perf_name'),
  street: searchKeySegmentTag('perf_street'),
};

// Deterministic pseudo-random words that look like names (syllables), Zipf-picked.
let seed = 0x2545f491;
const random = () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return ((seed >>> 0) % 1_000_000) / 1_000_000;
};
const SYLLABLES =
  'ba be bi bo bu ca ce co da de di do fa fe fi ga ge go ha he ho ka ke ki ko la le li lo lu ma me mi mo na ne ni no pa pe po ra re ri ro sa se si so ta te ti to va ve vi wa we za zo ar el in on or an en ul ix'.split(
    ' ',
  );
const lexicon = [];
const seen = new Set();
while (lexicon.length < 40_000) {
  const count = 2 + Math.floor(random() * 3);
  let word = '';
  for (let i = 0; i < count; i += 1)
    word += SYLLABLES[Math.floor(random() * SYLLABLES.length)];
  if (word.length >= 4 && !seen.has(word)) {
    seen.add(word);
    lexicon.push(word);
  }
}
// Zipf over the lexicon (s = 1.05).
const weights = lexicon.map((_, index) => 1 / Math.pow(index + 1, 1.05));
const total = weights.reduce((sum, value) => sum + value, 0);
const cumulative = [];
weights.reduce((sum, value, index) => (cumulative[index] = sum + value), 0);
const pick = () => {
  const target = random() * total;
  let low = 0;
  let high = cumulative.length - 1;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (cumulative[middle] < target) low = middle + 1;
    else high = middle;
  }
  return lexicon[low];
};
const cap = (word) => word[0].toUpperCase() + word.slice(1);
const typo = (word) => {
  const points = Array.from(word);
  const at = 1 + Math.floor(random() * (points.length - 2));
  const kind = Math.floor(random() * 4);
  if (kind === 0) points.splice(at, 1);
  else if (kind === 1) points.splice(at, 0, 'x');
  else if (kind === 2) points[at] = points[at] === 'q' ? 'z' : 'q';
  else [points[at], points[at + 1]] = [points[at + 1], points[at]];
  return points.join('');
};

const stats = (samples) => {
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (q) =>
    sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
  return { n: sorted.length, p50: at(0.5), p95: at(0.95), max: at(1) };
};
const fmt = ({ n, p50, p95, max }) =>
  `n=${n} p50=${p50.toFixed(2)} ms p95=${p95.toFixed(2)} ms max=${max.toFixed(2)} ms`;

await withEphemeralPostgres(
  'list-search-typo-t1',
  async ({ connection, pool }) => {
    const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
    const app = await startComposedApplication({
      databaseUrl,
      tenantSlug: 'perf',
      port: 0,
    });
    const scope = {
      environment_id: app.runtime.identity.environmentId,
      tenant_id: app.runtime.identity.tenantId,
    };
    const worker = rolePool(databaseUrl, 'north_star_workflow_worker', 2);
    const report = {};
    try {
      await pool.query(
        `CREATE TABLE north_star_module.${TABLE} (
           tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
           legal_entity_id uuid NOT NULL, record_id uuid NOT NULL,
           perf_name text, perf_city text, perf_street text,
           PRIMARY KEY (tenant_id, environment_id, record_id))`,
      );
      for (const event of ['INSERT', 'UPDATE'])
        await pool.query(
          `CREATE TRIGGER nsm_search_vocab_${event.toLowerCase()} AFTER ${event === 'UPDATE' ? 'UPDATE OF perf_city, perf_name, perf_street' : event}
             ON north_star_module.${TABLE} ${event === 'UPDATE' ? 'FOR EACH ROW' : 'REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT'} EXECUTE FUNCTION north_star_internal.search_vocab_log(
               '${TABLE}', 'legal_entity_id', 'perf_city', '${TAGS.city}',
               'perf_name', '${TAGS.name}', 'perf_street', '${TAGS.street}')`,
        );
      const scoped = async (client, run) => {
        await client.query('BEGIN');
        await client.query(
          `SELECT set_config('north_star.tenant_id', $1, true),
                  set_config('north_star.environment_id', $2, true)`,
          [scope.tenant_id, scope.environment_id],
        );
        const result = await run(client);
        await client.query('COMMIT');
        return result;
      };
      const row = () => [
        `${cap(pick())} ${cap(pick())}${random() < 0.4 ? ' ' + cap(pick()) : ''}`,
        cap(pick()),
        `${1 + Math.floor(random() * 300)} ${cap(pick())} Street`,
      ];

      // Load: 10,000-row statements, with the log trigger on.
      const client = await pool.connect();
      const loadTimes = [];
      try {
        for (let offset = 0; offset < ROWS; offset += 10_000) {
          const size = Math.min(10_000, ROWS - offset);
          const values = {
            company: [],
            id: [],
            name: [],
            city: [],
            street: [],
          };
          for (let i = 0; i < size; i += 1) {
            const [name, city, street] = row();
            values.company.push(COMPANIES[(offset + i) % 2]);
            values.id.push(randomUUID());
            values.name.push(name);
            values.city.push(city);
            values.street.push(street);
          }
          const started = performance.now();
          await scoped(client, (tx) =>
            tx.query(
              `INSERT INTO north_star_module.${TABLE}
               SELECT $1, $2, c, i, n, ci, s
                 FROM unnest($3::uuid[], $4::uuid[], $5::text[], $6::text[], $7::text[]) AS u(c, i, n, ci, s)`,
              [
                scope.tenant_id,
                scope.environment_id,
                values.company,
                values.id,
                values.name,
                values.city,
                values.street,
              ],
            ),
          );
          loadTimes.push(performance.now() - started);
        }
      } finally {
        client.release();
      }
      report.load = `${ROWS} rows in ${loadTimes.length} statements of 10,000: ${stats(loadTimes).p50.toFixed(0)} ms median per statement (log trigger on, first statement ${loadTimes[0].toFixed(0)} ms)`;
      const pending = await pool.query(
        'SELECT count(*)::int AS n FROM north_star_internal.search_vocab_pending',
      );
      report.logRows = pending.rows[0].n;

      // One runner pass: drain (5,000 log rows a transaction) and the first sweep.
      const timeline = [];
      const instrumented = {
        connect: async () => {
          const inner = await worker.connect();
          const query = inner.query.bind(inner);
          inner.query = async (...parameters) => {
            const started = performance.now();
            try {
              return await query(...parameters);
            } finally {
              const text =
                typeof parameters[0] === 'string' ? parameters[0] : '';
              const name = /platform\.(search_vocab_\w+)/u.exec(text)?.[1];
              if (name)
                timeline.push({ ms: performance.now() - started, name });
            }
          };
          return inner;
        },
      };
      let started = performance.now();
      const first = await runSearchVocabularyPass(instrumented, scope, {
        report: (line) => console.log(line),
      });
      report.firstPass = `${(performance.now() - started).toFixed(0)} ms: promoted ${first.promoted} words, swept ${first.swept.length} tables`;
      const byStep = {};
      for (const entry of timeline) {
        const step = (byStep[entry.name] ??= {
          calls: 0,
          longest: 0,
          total: 0,
        });
        step.calls += 1;
        step.total += entry.ms;
        step.longest = Math.max(step.longest, entry.ms);
      }
      report.steps = Object.fromEntries(
        Object.entries(byStep).map(([name, step]) => [
          name,
          `${step.calls} transactions, ${step.total.toFixed(0)} ms total, longest ${step.longest.toFixed(1)} ms`,
        ]),
      );
      const size = await pool.query(
        `SELECT (SELECT count(*) FROM north_star_internal.search_vocab WHERE entity = $1)::int AS rows,
                (SELECT count(*) FROM north_star_internal.search_vocab WHERE entity = $1 AND del = word)::int AS words,
                (SELECT count(DISTINCT word) FROM north_star_internal.search_vocab WHERE entity = $1 AND company_id = $2 AND del = word)::int AS words_a,
                pg_total_relation_size('north_star_internal.search_vocab')::bigint AS bytes`,
        [TABLE, COMPANIES[0]],
      );
      report.vocabulary = size.rows[0];

      // A nightly sweep over unchanged data.
      timeline.length = 0;
      started = performance.now();
      await runSearchVocabularyPass(instrumented, scope, {
        now: () => new Date(Date.now() + 25 * 3600 * 1000),
      });
      report.nightlySweep = `${(performance.now() - started).toFixed(0)} ms, longest transaction ${Math.max(...timeline.map((entry) => entry.ms)).toFixed(1)} ms`;

      // The lookup, as the runtime role in the scope: one token, then three.
      const words = (
        await pool.query(
          `SELECT word FROM north_star_internal.search_vocab
            WHERE entity = $1 AND company_id = $2 AND del = word AND char_length(word) >= 5
            ORDER BY md5(word) LIMIT $3`,
          [TABLE, COMPANIES[0], REPS * 3],
        )
      ).rows.map((value) => value.word);
      const runtime = await pool.connect();
      const lookups = { one: [], oneTwoCompanies: [], three: [] };
      let found = 0;
      try {
        await runtime.query('SET ROLE north_star_module_runtime');
        await runtime.query(
          `SELECT set_config('north_star.tenant_id', $1, false),
                  set_config('north_star.environment_id', $2, false)`,
          [scope.tenant_id, scope.environment_id],
        );
        const branch = (companies) => [
          {
            companyIds: companies,
            entity: TABLE,
            tags: [TAGS.name, TAGS.city, TAGS.street],
          },
        ];
        for (let i = 0; i < 20; i += 1)
          await lookupSearchCorrections(runtime, branch([COMPANIES[0]]), [
            typo(words[i]),
          ]);
        for (let i = 0; i < REPS; i += 1) {
          const token = typo(words[i]);
          let at = performance.now();
          const result = await lookupSearchCorrections(
            runtime,
            branch([COMPANIES[0]]),
            [token],
          );
          lookups.one.push(performance.now() - at);
          if (result[0]?.candidates.includes(words[i])) found += 1;
          at = performance.now();
          await lookupSearchCorrections(runtime, branch(COMPANIES), [token]);
          lookups.oneTwoCompanies.push(performance.now() - at);
          at = performance.now();
          await lookupSearchCorrections(runtime, branch([COMPANIES[0]]), [
            token,
            typo(words[REPS + i]),
            typo(words[2 * REPS + i]),
          ]);
          lookups.three.push(performance.now() - at);
        }
        // The body of search_vocab_candidates, planned as its owner in the scope
        // (the runtime role has no grant on the table itself).
        await runtime.query('RESET ROLE');
        const plan = await runtime.query(
          `EXPLAIN (COSTS OFF) SELECT v.word, v.n FROM north_star_internal.search_vocab AS v
            WHERE v.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
              AND v.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
              AND v.entity = $1 AND v.company_id = ANY ($2::uuid[]) AND v.tag = ANY ($3::text[])
              AND v.del = ANY ($4::text[])`,
          [
            TABLE,
            [COMPANIES[0]],
            [TAGS.name],
            searchVocabularyDeletes('forklfit'),
          ],
        );
        report.lookupPlan = plan.rows.map((value) => value['QUERY PLAN']);
      } finally {
        await runtime.query('RESET ROLE');
        runtime.release();
      }
      report.lookupOneToken = fmt(stats(lookups.one));
      report.lookupOneTokenTwoCompanies = fmt(stats(lookups.oneTwoCompanies));
      report.lookupThreeTokens = fmt(stats(lookups.three));
      report.lookupRecall = `${found}/${REPS} single-edit typos had the intended word among the candidates`;

      // Single-row writes, autocommit-like (one statement a transaction): with and without the log.
      const writer = await pool.connect();
      const writes = { knownOn: [], newOn: [], knownOff: [], newOff: [] };
      try {
        const write = async (series, name) => {
          const at = performance.now();
          await scoped(writer, (tx) =>
            tx.query(
              `INSERT INTO north_star_module.${TABLE} VALUES ($1, $2, $3, $4, $5, $6, $7)`,
              [
                scope.tenant_id,
                scope.environment_id,
                COMPANIES[0],
                randomUUID(),
                name,
                cap(pick()),
                `12 ${cap(pick())} Street`,
              ],
            ),
          );
          writes[series].push(performance.now() - at);
        };
        const fresh = () =>
          `Zq${randomUUID()
            .replaceAll(/[0-9-]/gu, '')
            .slice(0, 10)} Works`;
        for (let i = 0; i < REPS; i += 1) {
          await write('knownOn', `${cap(pick())} ${cap(pick())}`);
          await write('newOn', fresh());
        }
        await pool.query(
          `ALTER TABLE north_star_module.${TABLE} DISABLE TRIGGER USER`,
        );
        for (let i = 0; i < REPS; i += 1) {
          await write('knownOff', `${cap(pick())} ${cap(pick())}`);
          await write('newOff', fresh());
        }
        await pool.query(
          `ALTER TABLE north_star_module.${TABLE} ENABLE TRIGGER USER`,
        );
      } finally {
        writer.release();
      }
      report.insertKnownWordsWithLog = fmt(stats(writes.knownOn));
      report.insertNewWordsWithLog = fmt(stats(writes.newOn));
      report.insertKnownWordsNoLog = fmt(stats(writes.knownOff));
      report.insertNewWordsNoLog = fmt(stats(writes.newOff));
      const version = await pool.query('SHOW server_version');
      report.host = `PostgreSQL ${version.rows[0].server_version}, ${process.platform}, node ${process.version}`;
      console.log(JSON.stringify(report, null, 2));
    } finally {
      await worker.end();
      await app.close();
    }
  },
  { dataSizeMegabytes: 2048 },
);
