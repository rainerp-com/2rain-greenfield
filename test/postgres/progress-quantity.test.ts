// postgres-suite: postgres-38 (estimate 85 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  withEphemeralPostgres,
  LINEAGE_INSTALL_VOLUME,
} from '../helpers/postgres.js';
import { progressFixture } from '../fixtures/progress-quantity.js';

const sourceType = 'custom_repair_approval',
  ticket = 'custom_work_ticket',
  visit = 'custom_service_visit';
const id = (kind: string, local: string) =>
  'northstar.app:' + kind + '.' + local;
const table = (local: string) =>
  'north_star_module.' + physicalNameFor('table', id('entity', local));
const field = (local: string) => id('field', local);
const relation = (local: string) => id('relation', local);
const errorBody = async (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (err: {
      code?: string;
      message: string;
      subjectId?: string;
      details?: unknown;
    }) =>
      JSON.stringify({
        code: err.code,
        message: err.message,
        subjectId: err.subjectId,
        details: err.details,
      }),
  );

test(
  'declared progress through the generic operation gateway',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'progress-quantity',
      async ({ connection: c, pool }) => {
        const authored = progressFixture();
        const runtime = await startRuntime(
          `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`,
          'progress-quantity',
          {
            compiledApplication: rentalApplication(
              authored,
              customPermissionBindings(authored),
            ),
          },
        );
        try {
          const world = worldOver(runtime, String(c.database));
          const create = async (
            type: string,
            values: Record<string, string>,
            relations: Record<string, string> = {},
            company: string = COMPANY,
          ) => {
            const recordId = randomUUID();
            const result = await world.invoke(type + '_create', {
              recordId,
              legalEntityId: company,
              values,
              relations,
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            return recordId;
          };
          const header = (type: string, company: string = COMPANY) =>
            create(
              type,
              { [field(type + '_name')]: randomUUID() },
              {},
              company,
            );
          const line = (
            type: string,
            parent: string,
            qty: string,
            unit: string,
            authority?: string,
            company: string = COMPANY,
          ) =>
            create(
              type + '_lines',
              {
                [field(type + '_lines_line_number')]: '1',
                [field(type + '_lines_hours')]: qty,
                [field(type + '_lines_unit')]: unit,
              },
              {
                [relation(type + '_lines_parent')]: parent,
                ...(authority && {
                  [relation(type + '_lines_authority')]: authority,
                }),
              },
              company,
            );
          const source = async (cap = '10', company: string = COMPANY) =>
            line(
              sourceType,
              await header(sourceType, company),
              cap,
              'hours',
              undefined,
              company,
            );
          const draft = async (
            src: string,
            qty: string,
            unit = 'hours',
            type = ticket,
          ) => {
            const recordId = await header(type);
            const lineId = await line(type, recordId, qty, unit, src);
            return { type, recordId, lineId };
          };
          const move = (
            d: { type: string; recordId: string },
            action = 'issue',
            expectedRevision = 1,
            idempotencyKey = randomUUID(),
            channel: 'UI' | 'AGENT' = 'UI',
          ) =>
            world.invoke(
              d.type + '_action_' + action,
              { recordId: d.recordId, expectedRevision },
              { idempotencyKey, channel },
            );
          const net = async (src: string) =>
            Number(
              (
                await pool.query<{ used: string }>(
                  'SELECT coalesce(sum(quantity),0)::text AS used FROM platform.progress_allocations WHERE source_line_id=$1',
                  [src],
                )
              ).rows[0]!.used,
            );
          const state = async (d: { type: string; recordId: string }) =>
            (
              await pool.query<{ revision: string }>(
                `SELECT revision FROM ${table(d.type)} WHERE record_id=$1`,
                [d.recordId],
              )
            ).rows[0]!.revision;

          await t.test(
            'originals and compensations survive replay and reissue',
            async () => {
              const src = await source(),
                d = await draft(src, '4'),
                key = randomUUID();
              const first = await move(d, 'issue', 1, key);
              assert.equal(10 - (await net(src)), 6);
              assert.deepEqual(
                (await move(d, 'issue', 1, key)).trust,
                first.trust,
              );
              assert.ok(await errorBody(move(d, 'issue', 2)));
              const patch = { [field(ticket + '_lines_hours')]: '3' };
              assert.ok(
                await errorBody(
                  world.invoke(ticket + '_lines_update', {
                    recordId: d.lineId,
                    expectedRevision: 1,
                    patch,
                  }),
                ),
              );
              assert.ok(
                await errorBody(
                  world.invoke(ticket + '_lines_archive', {
                    recordId: d.lineId,
                    expectedRevision: 1,
                  }),
                ),
              );
              assert.ok(
                await errorBody(line(ticket, d.recordId, '1', 'hours', src)),
              );
              await move(d, 'reopen', 2);
              assert.equal(10 - (await net(src)), 10);
              assert.ok(await errorBody(move(d, 'reopen', 3)));
              assert.equal(await net(src), 0);
              await move(d, 'issue', 3);
              assert.equal(await net(src), 4);
              const full = await draft(src, '6');
              assert.equal(
                await errorBody(move(full)),
                null,
                'compensated units were still counted',
              );
              assert.equal(await net(src), 10);
            },
          );
          await t.test(
            'an empty or over-cap batch rolls back the entire transition',
            async () => {
              const d = { type: ticket, recordId: await header(ticket) };
              assert.match(
                (await errorBody(move(d))) ?? '',
                /PROGRESS_LINES_REQUIRED/u,
              );
              const src = await source();
              await line(ticket, d.recordId, '6', 'hours', src);
              await create(
                ticket + '_lines',
                {
                  [field(ticket + '_lines_line_number')]: '2',
                  [field(ticket + '_lines_hours')]: '4.01',
                  [field(ticket + '_lines_unit')]: 'hours',
                },
                {
                  [relation(ticket + '_lines_parent')]: d.recordId,
                  [relation(ticket + '_lines_authority')]: src,
                },
              );
              assert.match(
                (await errorBody(move(d))) ?? '',
                /PROGRESS_QUANTITY_EXCEEDED/u,
              );
              assert.equal(Number(await state(d)), 1);
              assert.equal(await net(src), 0);
            },
          );
          await t.test('two target types spend the same measure', async () => {
            const src = await source();
            await move(await draft(src, '8'));
            const second = await draft(src, '3', 'hours', visit);
            assert.match(
              (await errorBody(
                move(second, 'issue', 1, randomUUID(), 'AGENT'),
              )) ?? '',
              /PROGRESS_QUANTITY_EXCEEDED/u,
              'another link spent the same capacity again',
            );
            assert.equal(Number(await state(second)), 1);
            assert.equal(await net(src), 8);
          });
          await t.test(
            'consumption and capacity require identical stored units',
            async () => {
              const src = await source();
              assert.match(
                (await errorBody(move(await draft(src, '4', 'days')))) ?? '',
                /PROGRESS_UNIT_MISMATCH/u,
                'a different unit consumed the source',
              );
              assert.equal(await net(src), 0);
            },
          );
          await t.test(
            'source edits preserve all live consumption',
            async () => {
              const src = await source(),
                d = await draft(src, '4');
              await move(d);
              const edit = (
                local: string,
                value: string,
                expectedRevision = 1,
              ) =>
                world.invoke(sourceType + '_lines_update', {
                  recordId: src,
                  expectedRevision,
                  patch: { [field(sourceType + '_lines_' + local)]: value },
                });
              assert.match(
                (await errorBody(edit('hours', '3'))) ?? '',
                /PROGRESS_SOURCE_FLOOR/u,
                'a cap below live consumption was written',
              );
              assert.match(
                (await errorBody(edit('unit', 'days'))) ?? '',
                /PROGRESS_SOURCE_FLOOR/u,
              );
              assert.match(
                (await errorBody(
                  world.invoke(sourceType + '_lines_archive', {
                    recordId: src,
                    expectedRevision: 1,
                  }),
                )) ?? '',
                /PROGRESS_SOURCE_FLOOR/u,
              );
              assert.equal((await edit('hours', '4')).outcome, 'succeeded');
              await move(d, 'reopen', 2);
              assert.equal(
                (await edit('unit', 'days', 2)).outcome,
                'succeeded',
              );
            },
          );
          await t.test(
            'a foreign source and an unknown source give identical refusals',
            async () => {
              const south = randomUUID();
              await world.invoke('legal_entity_create', {
                recordId: south,
                values: {
                  [field('legal_entity_code')]: 'PROGRESSB',
                  [field('legal_entity_name')]: 'Second company',
                  [field('legal_entity_status')]: id(
                    'option',
                    'legal_entity_status_active',
                  ),
                  [field('legal_entity_is_default')]: false,
                },
              });
              const src = await source(),
                foreign = await source('10', south),
                d = await draft(src, '1');
              // Isolate the definer from the independent same-company FK on staging.
              const admin = await pool.connect();
              try {
                await admin.query('SET session_replication_role=replica');
                const stagedUnknown = await errorBody(
                  line(ticket, d.recordId, '1', 'hours', randomUUID()),
                );
                assert.match(
                  stagedUnknown ?? '',
                  /MODULE_RELATION_TARGET_NOT_FOUND/u,
                );
                assert.equal(
                  await errorBody(
                    line(ticket, d.recordId, '1', 'hours', foreign),
                  ),
                  stagedUnknown,
                );
                const setSource = (value: string) =>
                  admin.query(
                    `UPDATE ${table(ticket + '_lines')} SET ${physicalNameFor('column', relation(ticket + '_lines_authority') + '/target-record-id')}=$2 WHERE record_id=$1`,
                    [d.lineId, value],
                  );
                await setSource(randomUUID());
                const missing = await errorBody(move(d));
                assert.match(missing ?? '', /PROGRESS_ENDPOINT_UNAVAILABLE/u);
                await setSource(foreign);
                assert.equal(
                  await errorBody(move(d)),
                  missing,
                  'foreign progress source was distinguishable from unknown',
                );
                assert.equal(Number(await state(d)), 1);
                assert.equal(await net(foreign), 0);
              } finally {
                await admin.query('RESET session_replication_role');
                admin.release();
              }
            },
          );
          await t.test(
            'a receipt without a moved header cannot allocate',
            async () => {
              const src = await source(),
                d = await draft(src, '1');
              // Undo the move after occurrence recording but before the SQL guard.
              const stateColumn = physicalNameFor(
                'column',
                id('derived_state_field', 'machine.' + ticket),
              );
              const original = (
                await pool.query<{ state: string }>(
                  `SELECT ${stateColumn} AS state FROM ${table(ticket)} WHERE record_id=$1`,
                  [d.recordId],
                )
              ).rows[0]!.state;
              await pool.query(`CREATE FUNCTION public.progress_test_unmove() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
          UPDATE ${table(ticket)} SET ${stateColumn}=TG_ARGV[1] WHERE record_id=TG_ARGV[0]::uuid; RETURN NEW; END $$`);
              try {
                await pool.query(
                  `CREATE TRIGGER progress_test_unmove AFTER INSERT ON platform.semantic_operation_receipts FOR EACH ROW WHEN (NEW.action_id='${id('operation', ticket + '_action_issue')}') EXECUTE FUNCTION public.progress_test_unmove('${d.recordId}','${original}')`,
                );
                assert.match(
                  (await errorBody(move(d))) ?? '',
                  /PROGRESS_HEADER_UNPROVEN/u,
                  'a header outside its counted state allocated quantity',
                );
                assert.equal(await net(src), 0);
              } finally {
                await pool.query(
                  'DROP TRIGGER IF EXISTS progress_test_unmove ON platform.semantic_operation_receipts',
                );
                await pool.query('DROP FUNCTION public.progress_test_unmove()');
              }
            },
          );
          await t.test(
            'a held issue serializes two tickets for the last units',
            async () => {
              const src = await source('2'),
                left = await draft(src, '2'),
                right = await draft(src, '2');
              const hold = await pool.connect();
              const waitsFor = async (blocker: number) => {
                const deadline = performance.now() + 15_000;
                do {
                  const row = (
                    await pool.query<{ pid: number }>(
                      'SELECT pid FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid)) LIMIT 1',
                      [blocker],
                    )
                  ).rows[0];
                  if (row) return row.pid;
                  await delay(25);
                } while (performance.now() < deadline);
                throw new Error(
                  'second transaction did not block on the first issue',
                );
              };
              const key = 317851;
              const pending: Promise<string | null>[] = [];
              try {
                await pool.query(`CREATE FUNCTION public.progress_test_hold() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
            PERFORM pg_advisory_xact_lock(${key}); RETURN NEW; END $$`);
                await pool.query(
                  `CREATE TRIGGER progress_test_hold BEFORE INSERT ON platform.progress_allocations FOR EACH ROW WHEN (NEW.target_header_id='${left.recordId}') EXECUTE FUNCTION public.progress_test_hold()`,
                );
                const pid = Number(
                  (
                    await hold.query(
                      'SELECT pg_advisory_lock($1),pg_backend_pid() AS pid',
                      [key],
                    )
                  ).rows[0]!.pid,
                );
                pending.push(errorBody(move(left)));
                const firstPid = await waitsFor(pid);
                pending.push(errorBody(move(right)));
                await waitsFor(firstPid);
                // A concurrent direct source edit must also wait, independently of
                // the parent lock that serializes the two transitions.
                await assert.rejects(
                  pool.query(
                    `SELECT record_id FROM ${table(sourceType + '_lines')} WHERE record_id=$1 FOR NO KEY UPDATE NOWAIT`,
                    [src],
                  ),
                  { code: '55P03' },
                  'the issue did not hold its source line lock',
                );
                await hold.query('SELECT pg_advisory_unlock($1)', [key]);
                assert.equal(await pending[0], null);
                assert.match(
                  (await pending[1]) ?? '',
                  /PROGRESS_QUANTITY_EXCEEDED/u,
                );
                assert.equal(Number(await state(right)), 1);
                assert.equal(await net(src), 2);
                assert.equal(
                  Number(
                    (
                      await pool.query(
                        "SELECT count(*) FROM platform.semantic_operation_receipts WHERE mutation_result->>'recordId'=$1 AND action_id=$2",
                        [
                          right.recordId,
                          id('operation', ticket + '_action_issue'),
                        ],
                      )
                    ).rows[0]!.count,
                  ),
                  0,
                );
              } finally {
                await hold.query('SELECT pg_advisory_unlock_all()');
                hold.release();
                await Promise.allSettled(pending);
                await pool.query(
                  'DROP TRIGGER IF EXISTS progress_test_hold ON platform.progress_allocations',
                );
                await pool.query(
                  'DROP FUNCTION IF EXISTS public.progress_test_hold()',
                );
              }
            },
          );
        } finally {
          await runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
