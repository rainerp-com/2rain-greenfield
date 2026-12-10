// postgres-suite: postgres-72 (estimate 200 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  searchKeySegmentTag,
  searchVocabularyWords,
} from '../../packages/canonical-model/src/search-key.js';
import { physicalNameFor } from '../../packages/compiler/src/index.js';
import {
  rolePool,
  type ComposedApplicationRuntime,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  SEARCH_VOCABULARY_LIMITS,
  lookupSearchCorrections,
  runSearchVocabularyPass,
  type SearchVocabularyBranch,
} from '../../packages/postgres-provider/src/search-vocabulary.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const ENTITY = `${NS}:entity.custom_equipment`;
const field = (local: string) => `${NS}:field.custom_equipment_${local}`;
const NIL = '00000000-0000-0000-0000-000000000000';
const PROBE = 'search_vocab_probe';
const COMPANY_A = '0000000a-0000-4000-8000-00000000000a';
const COMPANY_B = '0000000b-0000-4000-8000-00000000000b';
const TAG = {
  city: searchKeySegmentTag('probe_city'),
  name: searchKeySegmentTag('probe_name'),
  notes: searchKeySegmentTag('probe_notes'),
};

async function create(
  runtime: ComposedApplicationRuntime,
  values: Record<string, string>,
): Promise<void> {
  const result = await runtime.entry.run(
    { headers: { authorization: 'local' } },
    (view) =>
      runtime.operationGateway.invoke(
        view,
        {
          confirmationGrant: null,
          idempotencyKey: randomUUID(),
          input: { recordId: randomUUID(), values },
          operationId: `${NS}:operation.custom_equipment_create`,
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
  );
  assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
}

interface Scope {
  readonly environment_id: string;
  readonly tenant_id: string;
}

/** The lookup as the module runtime role in the scope (the vocabulary's RLS applies). */
async function lookup(
  pool: pg.Pool,
  scope: Scope,
  branches: readonly SearchVocabularyBranch[],
  tokens: readonly string[],
) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE north_star_module_runtime');
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [scope.tenant_id, scope.environment_id],
    );
    return await lookupSearchCorrections(client, branches, tokens);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}

/** Statements as the platform owner in a scope (the probe table's writer). */
async function asOwner<T>(
  pool: pg.Pool | pg.PoolClient,
  scope: Scope,
  run: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = 'release' in pool ? pool : await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [scope.tenant_id, scope.environment_id],
    );
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    if (!('release' in pool)) client.release();
  }
}

const correctionsOf = (
  corrections: Awaited<ReturnType<typeof lookupSearchCorrections>>,
) => Object.fromEntries(corrections.map((c) => [c.token, c.candidates]));

test(
  'the search vocabulary: the log, its runner, the lookup and its bounds (LIST-SEARCH-TYPO T1)',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'list-search-vocabulary',
      async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const open = async (tenantSlug: string) => {
          const options = { databaseUrl, tenantSlug };
          const app = await startComposedApplication({ ...options, port: 0 });
          const opened = await openCustomizeService(options);
          return {
            runtime: app.runtime,
            scope: {
              environment_id: app.runtime.identity.environmentId,
              tenant_id: app.runtime.identity.tenantId,
            } as Scope,
            service: opened.service,
            close: async () => {
              await opened.close();
              await app.close();
            },
          };
        };
        const tenants = [
          await open('search-vocab-a'),
          await open('search-vocab-b'),
        ] as const;
        const [a, b] = tenants;
        const worker = rolePool(databaseUrl, 'north_star_workflow_worker', 2);
        const reported: string[] = [];
        let clock = new Date('2026-12-10T08:00:00Z');
        const pass = (
          scope: Scope,
          limits: typeof SEARCH_VOCABULARY_LIMITS = SEARCH_VOCABULARY_LIMITS,
        ) =>
          runSearchVocabularyPass(worker, scope, {
            limits,
            now: () => clock,
            report: (line) => reported.push(line),
          });
        try {
          for (const tenant of tenants) {
            const drafted = await tenant.service.draft(
              {
                kind: 'addRecordType',
                label: 'Equipment',
                companyOwnership: 'tenantShared',
                fields: [
                  { label: 'Name', type: 'text', required: true },
                  { label: 'Remark', type: 'text' },
                ],
              },
              'visualBuilder',
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            await tenant.service.approve(drafted.patchId);
            await tenant.service.activate(drafted.patchId);
          }
          const table = physicalNameFor('table', ENTITY);
          const nameTag = searchKeySegmentTag(
            physicalNameFor('column', field('name')),
          );
          const remarkTag = searchKeySegmentTag(
            physicalNameFor('column', field('remark')),
          );

          await t.test(
            'the keyed table logs its v1 words: the name, not a remark',
            async () => {
              const tables = await pool.query<{
                columns: string[];
                company_column: string;
                tags: string[];
              }>(
                'SELECT * FROM platform.search_vocab_tables() WHERE table_name = $1',
                [table],
              );
              assert.equal(tables.rowCount, 1);
              assert.equal(tables.rows[0]!.company_column, '');
              assert.deepEqual(tables.rows[0]!.tags, [nameTag]);

              // As the runtime role, through the operation gateway.
              await create(a.runtime, {
                [field('name')]: 'Forklift Hire Ltd',
                [field('remark')]: 'zebra crossing',
              });
              await create(a.runtime, { [field('name')]: 'Müller Grúas' });
              await create(b.runtime, { [field('name')]: 'Tractor Depot' });
              const pending = await pool.query<{
                company_id: string;
                tag: string;
                tenant_id: string;
                word: string;
              }>(
                `SELECT tenant_id, company_id, tag, word
                   FROM north_star_search.vocab_pending WHERE entity = $1
                  ORDER BY tenant_id, word`,
                [table],
              );
              const ofA = pending.rows.filter(
                (row) => row.tenant_id === a.scope.tenant_id,
              );
              assert.deepEqual(ofA.map((row) => row.word).sort(), [
                'forklift',
                'gruas',
                'hire',
                'ltd',
                'muller',
              ]);
              assert.ok(
                ofA.every(
                  (row) => row.tag === nameTag && row.company_id === NIL,
                ),
              );
              assert.ok(!pending.rows.some((row) => row.tag === remarkTag));
            },
          );

          await t.test(
            'one runner pass promotes the words with their deletions; the lookup corrects one edit (C21: never another tenant)',
            async () => {
              const first = await pass(a.scope);
              assert.ok(first, 'the pass ran');
              assert.ok(first.promoted >= 5);
              assert.ok(first.swept.includes(table), 'first pass sweeps');
              assert.ok((await pass(b.scope))?.swept.includes(table));
              const rows = await pool.query<{ del: string }>(
                `SELECT del FROM north_star_search.vocab
                  WHERE tenant_id = $1 AND entity = $2 AND word = 'forklift'
                  ORDER BY del`,
                [a.scope.tenant_id, table],
              );
              assert.deepEqual(
                rows.rows.map((row) => row.del),
                [
                  'forklift',
                  'orklift',
                  'frklift',
                  'foklift',
                  'forlift',
                  'forkift',
                  'forklft',
                  'forklit',
                  'forklif',
                ].sort(),
              );
              const remaining = await pool.query(
                'SELECT 1 FROM north_star_search.vocab_pending WHERE tenant_id = $1',
                [a.scope.tenant_id],
              );
              assert.equal(remaining.rowCount, 0, 'the log is drained');

              const branch = [
                { companyIds: [], entity: table, tags: [nameTag] },
              ];
              assert.deepEqual(
                correctionsOf(
                  await lookup(pool, a.scope, branch, [
                    'forklfit',
                    'mulller',
                    'forklift',
                    'tractr',
                  ]),
                ),
                { forklfit: ['forklift'], mulller: ['muller'] },
                'a correct word is not corrected; another tenant word is never a candidate',
              );
              assert.deepEqual(
                correctionsOf(await lookup(pool, b.scope, branch, ['tractr'])),
                { tractr: ['tractor'] },
              );
            },
          );

          await t.test(
            'the SQL word rule equals searchVocabularyWords',
            async () => {
              const samples = [
                'Forklift Hire Ltd',
                'Müller-Schmidt GmbH & Co. KG',
                'ИВАНОВ Иван',
                'Σωκράτης Παπαδόπουλος',
                'SO-000123 Zebra42 ab abc',
                'µicro ﬁne ẞtraße Ǆemal',
                'a'.repeat(32) + ' ' + 'b'.repeat(33),
                'São Paulo / Łódź — Zürich',
              ];
              for (const sample of samples) {
                const sql = await pool.query<{ word: string }>(
                  'SELECT north_star_internal.search_words_v1($1) AS word',
                  [sample],
                );
                assert.deepEqual(
                  sql.rows.map((row) => row.word).sort(),
                  searchVocabularyWords(sample).sort(),
                  sample,
                );
              }
            },
          );

          // A probe table in tenant A shaped like a company-owned keyed table:
          // name and city in R, notes outside it.
          await pool.query(
            `CREATE TABLE north_star_module.${PROBE} (
               tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
               legal_entity_id uuid NOT NULL, record_id uuid NOT NULL,
               probe_name text, probe_city text, probe_notes text)`,
          );
          for (const event of ['INSERT', 'UPDATE'])
            await pool.query(
              `CREATE TRIGGER nsm_search_vocab_${event.toLowerCase()} AFTER ${event}
                 ON north_star_module.${PROBE} REFERENCING NEW TABLE AS new_rows
                 FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.search_vocab_log(
                   '${PROBE}', 'legal_entity_id', 'probe_city', '${TAG.city}',
                   'probe_name', '${TAG.name}', 'probe_notes', '${TAG.notes}')`,
            );
          const insertProbe = (
            client: pg.Pool | pg.PoolClient,
            company: string,
            name: string,
            city: string | null = null,
            notes: string | null = null,
          ) =>
            asOwner(client, a.scope, (tx) =>
              tx.query(
                `INSERT INTO north_star_module.${PROBE} VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [
                  a.scope.tenant_id,
                  a.scope.environment_id,
                  company,
                  randomUUID(),
                  name,
                  city,
                  notes,
                ],
              ),
            );
          try {
            await t.test(
              'a writer of a new word never waits for another open writer of it (the log takes no lock)',
              async () => {
                const holder = await pool.connect();
                const second = await pool.connect();
                try {
                  await holder.query('BEGIN');
                  await holder.query(
                    `SELECT set_config('north_star.tenant_id', $1, true),
                            set_config('north_star.environment_id', $2, true)`,
                    [a.scope.tenant_id, a.scope.environment_id],
                  );
                  await holder.query(
                    `INSERT INTO north_star_module.${PROBE} VALUES ($1, $2, $3, $4, 'Zeppelin Works', NULL, NULL)`,
                    [
                      a.scope.tenant_id,
                      a.scope.environment_id,
                      COMPANY_A,
                      randomUUID(),
                    ],
                  );
                  await second.query("SET statement_timeout = '2s'");
                  await insertProbe(second, COMPANY_A, 'Zeppelin Works');
                  await holder.query('COMMIT');
                } finally {
                  await second.query('RESET statement_timeout');
                  holder.release();
                  second.release();
                }
              },
            );

            await insertProbe(
              pool,
              COMPANY_A,
              'Harbour Cranes',
              'Lisbon',
              'quarry',
            );
            await insertProbe(pool, COMPANY_A, 'Harbour Lifts');
            await insertProbe(pool, COMPANY_B, 'Meadow Lifts');
            const drained = await pass(a.scope);
            assert.ok(drained && drained.refused === 0);
            const probe = (companyIds: string[], tags: string[]) => [
              { companyIds, entity: PROBE, tags },
            ];

            await t.test(
              'a company outside the read-scope set is never a candidate source (C2-vocab)',
              async () => {
                assert.deepEqual(
                  correctionsOf(
                    await lookup(
                      pool,
                      a.scope,
                      probe([COMPANY_A], [TAG.name, TAG.city]),
                      ['medow', 'harbor', 'lisbn'],
                    ),
                  ),
                  { harbor: ['harbour'], lisbn: ['lisbon'] },
                );
                // The set is the whole read scope; a linked branch keeps its own set.
                assert.deepEqual(
                  correctionsOf(
                    await lookup(
                      pool,
                      a.scope,
                      [
                        ...probe([COMPANY_A], [TAG.name]),
                        ...probe([COMPANY_B], [TAG.city]),
                      ],
                      ['medow', 'zeppelinn'],
                    ),
                  ),
                  { zeppelinn: ['zeppelin'] },
                );
                assert.deepEqual(
                  correctionsOf(
                    await lookup(
                      pool,
                      a.scope,
                      probe([COMPANY_A, COMPANY_B], [TAG.name]),
                      ['medow'],
                    ),
                  ),
                  { medow: ['meadow'] },
                );
              },
            );

            await t.test(
              'a word only in a field outside the readable tags is never a candidate (C6/C7-vocab)',
              async () => {
                assert.deepEqual(
                  await lookup(
                    pool,
                    a.scope,
                    probe([COMPANY_A], [TAG.name, TAG.city]),
                    ['quary'],
                  ),
                  [],
                );
                assert.deepEqual(
                  correctionsOf(
                    await lookup(
                      pool,
                      a.scope,
                      probe([COMPANY_A], [TAG.notes]),
                      ['quary'],
                    ),
                  ),
                  { quary: ['quarry'] },
                );
              },
            );

            await t.test(
              'ranking by rows holding the word, capped at 3 per token',
              async () => {
                for (const name of ['Lifts Lifts', 'Lifes', 'Lofts', 'Lints'])
                  await insertProbe(pool, COMPANY_A, name);
                await pass(a.scope);
                clock = new Date(clock.getTime() + 25 * 3600 * 1000);
                await pass(a.scope); // the nightly sweep counts rows (n)
                const [lifts] = await lookup(
                  pool,
                  a.scope,
                  probe([COMPANY_A, COMPANY_B], [TAG.name]),
                  ['lifys'],
                );
                assert.deepEqual(lifts?.candidates, ['lifts', 'lifes']);
                const [lints] = await lookup(
                  pool,
                  a.scope,
                  probe([COMPANY_A, COMPANY_B], [TAG.name]),
                  ['lilts'],
                );
                assert.deepEqual(lints?.candidates, ['lifts', 'lints']);
              },
            );

            await t.test(
              'at the scope ceiling new words are counted, logged and dropped; the scope stays searchable',
              async () => {
                const words = await pool.query<{ words: number }>(
                  `SELECT words FROM north_star_search.vocab_scopes
                    WHERE tenant_id = $1 AND entity = $2 AND company_id = $3`,
                  [a.scope.tenant_id, PROBE, COMPANY_A],
                );
                const limit = words.rows[0]!.words;
                await insertProbe(pool, COMPANY_A, 'Obsidian Harbour');
                reported.length = 0;
                const capped = await pass(a.scope, {
                  ...SEARCH_VOCABULARY_LIMITS,
                  scopeAlarm: limit,
                  scopeCeiling: limit,
                });
                assert.equal(capped?.promoted, 0);
                assert.equal(capped?.refused, 1);
                assert.ok(
                  reported.some(
                    (line) =>
                      line.startsWith('SEARCH_VOCAB_CEILING') &&
                      line.includes(`entity=${PROBE}`) &&
                      line.includes(`company=${COMPANY_A}`),
                  ),
                  reported.join('\n'),
                );
                const diagnostic = await pool.query<{
                  ceiling_reached_at: Date | null;
                  refused: string;
                }>(
                  `SELECT refused::text, ceiling_reached_at FROM north_star_search.vocab_scopes
                    WHERE tenant_id = $1 AND entity = $2 AND company_id = $3`,
                  [a.scope.tenant_id, PROBE, COMPANY_A],
                );
                assert.equal(diagnostic.rows[0]!.refused, '1');
                assert.ok(diagnostic.rows[0]!.ceiling_reached_at);
                assert.equal(
                  (
                    await pool.query(
                      'SELECT 1 FROM north_star_search.vocab_pending WHERE tenant_id = $1',
                      [a.scope.tenant_id],
                    )
                  ).rowCount,
                  0,
                );
                assert.deepEqual(
                  correctionsOf(
                    await lookup(
                      pool,
                      a.scope,
                      probe([COMPANY_A], [TAG.name]),
                      ['obsidan', 'harbor'],
                    ),
                  ),
                  { harbor: ['harbour'] },
                );
              },
            );

            await t.test(
              'the nightly sweep removes a word no row holds, and backfills one the log missed',
              async () => {
                await asOwner(pool, a.scope, (tx) =>
                  tx.query(
                    `UPDATE north_star_module.${PROBE} SET probe_name = 'Harbour Hoists'
                      WHERE probe_name = 'Harbour Cranes'`,
                  ),
                );
                await pool.query(
                  'DELETE FROM north_star_search.vocab_pending WHERE tenant_id = $1',
                  [a.scope.tenant_id],
                );
                const unchanged = await pass(a.scope);
                assert.deepEqual(unchanged?.swept, [], 'not yet due');
                clock = new Date(clock.getTime() + 25 * 3600 * 1000);
                const swept = await pass(a.scope);
                assert.ok(swept?.swept.includes(PROBE));
                const words = await pool.query<{ word: string }>(
                  `SELECT word FROM north_star_search.vocab
                    WHERE tenant_id = $1 AND entity = $2 AND del = word AND company_id = $3
                    ORDER BY word`,
                  [a.scope.tenant_id, PROBE, COMPANY_A],
                );
                const list = words.rows.map((row) => row.word);
                assert.ok(!list.includes('cranes'), 'cranes is pruned');
                assert.ok(list.includes('hoists'), 'hoists is backfilled');
                assert.ok(
                  list.includes('obsidian'),
                  'the sweep has room again',
                );
              },
            );
          } finally {
            await pool.query(`DROP TABLE north_star_module.${PROBE}`);
          }
        } finally {
          await worker.end();
          const deadline = Date.now() + 120_000;
          let quiet = 0;
          while (Date.now() < deadline && quiet < 8) {
            const busy = await pool.query<{ n: string }>(
              `SELECT count(*)::text AS n FROM pg_stat_activity
                WHERE datname = current_database() AND pid <> pg_backend_pid()
                  AND backend_type = 'client backend' AND state <> 'idle'`,
            );
            quiet = busy.rows[0]!.n === '0' ? quiet + 1 : 0;
            await new Promise((resolve) => setTimeout(resolve, 250));
          }
          for (const tenant of tenants) await tenant.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
