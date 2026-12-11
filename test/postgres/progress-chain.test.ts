// postgres-suite: postgres-64 (estimate 150 s)
// P2P-2 PROGRESS-CHAIN through the generic operation gateway, on two unrelated
// declared chains (design read amendment 2): billable = received - returned,
// a credit gives billed back, a receipt correction never takes received below
// billed, and a chained reader stages the same numbers.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import {
  type ChainNames,
  FABRICATOR_CHAIN,
  local,
  progressChainFixture,
  SALES_CHAIN,
} from '../fixtures/progress-chain.js';

const id = (kind: string, name: string) => 'northstar.app:' + kind + '.' + name;
const field = (name: string) => id('field', name);
const relation = (name: string) => id('relation', name);
const errorBody = async (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (err: { code?: string; message: string; subjectId?: string }) =>
      JSON.stringify({
        code: err.code,
        message: err.message,
        subjectId: err.subjectId,
      }),
  );

for (const names of [SALES_CHAIN, FABRICATOR_CHAIN] as ChainNames[]) {
  const label = names === SALES_CHAIN ? 'sales chain' : 'fabricator chain';
  test(
    'P2P-2 chained progress on the ' + label,
    { timeout: 900_000 },
    async (t) => {
      await withEphemeralPostgres(
        'progress-chain',
        async ({ connection: c, pool }) => {
          const authored = progressChainFixture(names);
          const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
          const runtime = await startRuntime(databaseUrl, 'progress-chain', {
            compiledApplication: rentalApplication(
              authored,
              customPermissionBindings(authored),
            ),
          });
          try {
            const world = worldOver(runtime, String(c.database));
            const sourceType = local(names.source);
            const kinds = {
              receive: local(names.receive),
              giveBack: local(names.giveBack),
              bill: local(names.bill),
              credit: local(names.credit),
            };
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
              authority?: string,
              company: string = COMPANY,
            ) =>
              create(
                type + '_lines',
                {
                  [field(type + '_lines_line_number')]: '1',
                  [field(type + '_lines_hours')]: qty,
                  [field(type + '_lines_unit')]: 'each',
                },
                {
                  [relation(type + '_lines_parent')]: parent,
                  ...(authority && {
                    [relation(type + '_lines_authority')]: authority,
                  }),
                },
                company,
              );
            const order = async (qty = '100', company: string = COMPANY) =>
              line(
                sourceType,
                await header(sourceType, company),
                qty,
                undefined,
                company,
              );
            type Doc = { type: string; recordId: string; revision: number };
            const draft = async (
              type: string,
              src: string,
              qty: string,
              company: string = COMPANY,
            ): Promise<Doc> => {
              const recordId = await header(type, company);
              await line(type, recordId, qty, src, company);
              return { type, recordId, revision: 1 };
            };
            const move = async (d: Doc, action: 'issue' | 'reopen') => {
              const result = await world.invoke(
                d.type + '_action_' + action,
                { recordId: d.recordId, expectedRevision: d.revision },
                { idempotencyKey: randomUUID(), channel: 'UI' },
              );
              d.revision += 1;
              return result;
            };
            // Issue a new document of `type` for `qty` against `src`.
            const post = async (type: string, src: string, qty: string) => {
              const d = await draft(type, src, qty);
              const refused = await errorBody(move(d, 'issue'));
              assert.equal(refused, null, type + ' ' + qty);
              return d;
            };
            const refusedPost = async (
              type: string,
              src: string,
              qty: string,
            ) => {
              const d = await draft(type, src, qty);
              const refused = await errorBody(move(d, 'issue'));
              return refused ?? '';
            };
            const nets = async (src: string) =>
              Object.fromEntries(
                (
                  await pool.query<{ measure: string; net: string }>(
                    `SELECT split_part(measure_id,'measure.',2) AS measure, trim_scale(sum(quantity))::text AS net
                     FROM platform.progress_allocations WHERE source_line_id=$1 GROUP BY 1`,
                    [src],
                  )
                ).rows.map((r) => [r.measure, r.net]),
              );
            const manager = {
              headers: { cookie: 'northstar-demo-actor=manager' },
            };
            const staged = async (measure: string, recordId: string) => {
              const key = sourceType + '_' + measure + '_remaining';
              const result = await runtime.entry.run(manager, (view) =>
                runtime.queryGateway.invoke(view, {
                  schemaVersion: 'northstar.semantic-query-request/v1',
                  queryId: id('query', key),
                  arguments: {
                    recordId,
                    [id('parameter', key + '_legal_entity_scope')]: COMPANY,
                  },
                }),
              );
              assert.equal(result.outcome, 'exact', JSON.stringify(result));
              const { cap, consumed, remaining } = result.records[0]!.values[
                field(key)
              ] as Record<string, string>;
              return { cap, consumed, remaining };
            };

            await t.test(
              'billable is received less returned (I4)' + ' / ' + label,
              async () => {
                const src = await order();
                await post(kinds.receive, src, '100');
                await post(kinds.giveBack, src, '20');
                assert.match(
                  await refusedPost(kinds.bill, src, '100'),
                  /PROGRESS_QUANTITY_EXCEEDED/u,
                  'a returned unit was billed',
                );
                await post(kinds.bill, src, '80');
                assert.deepEqual(await nets(src), {
                  received: '100',
                  returned: '20',
                  billed: '80',
                });
                assert.deepEqual(await staged('billed', src), {
                  cap: '80',
                  consumed: '80',
                  remaining: '0',
                });
                assert.deepEqual(await staged('received', src), {
                  cap: '100',
                  consumed: '100',
                  remaining: '0',
                });
              },
            );
            await t.test(
              'a receipt correction never takes received below billed (I9)' +
                ' / ' +
                label,
              async () => {
                const src = await order();
                await post(kinds.receive, src, '80');
                const late = await post(kinds.receive, src, '20');
                const bill = await post(kinds.bill, src, '100');
                assert.match(
                  (await errorBody(move(late, 'reopen'))) ?? '',
                  /PROGRESS_FLOOR_BELOW_CONSUMED/u,
                  'a correction left billed above received',
                );
                assert.equal((await nets(src)).received, '100');
                assert.equal(await errorBody(move(bill, 'reopen')), null);
                assert.equal(await errorBody(move(late, 'reopen')), null);
                assert.deepEqual(await nets(src), {
                  received: '80',
                  billed: '0',
                });
              },
            );
            await t.test(
              'returned never exceeds received' + ' / ' + label,
              async () => {
                const src = await order();
                await post(kinds.receive, src, '5');
                assert.match(
                  await refusedPost(kinds.giveBack, src, '6'),
                  /PROGRESS_QUANTITY_EXCEEDED/u,
                  'more came back than was received',
                );
                await post(kinds.giveBack, src, '5');
                assert.deepEqual(await nets(src), {
                  received: '5',
                  returned: '5',
                });
              },
            );
            await t.test(
              'a credit gives billed back and never below zero' + ' / ' + label,
              async () => {
                const src = await order();
                await post(kinds.receive, src, '50');
                await post(kinds.bill, src, '50');
                const credit = await post(kinds.credit, src, '10');
                assert.equal((await nets(src)).billed, '40');
                await post(kinds.bill, src, '10');
                assert.match(
                  await refusedPost(kinds.bill, src, '1'),
                  /PROGRESS_QUANTITY_EXCEEDED/u,
                  'a bill passed billable',
                );
                // Undoing the credit would bill 60 of 50 received.
                assert.match(
                  (await errorBody(move(credit, 'reopen'))) ?? '',
                  /PROGRESS_QUANTITY_EXCEEDED/u,
                  'an undone credit billed beyond received',
                );
                assert.match(
                  await refusedPost(kinds.credit, src, '50.5'),
                  /PROGRESS_QUANTITY_EXCEEDED/u,
                  'a credit took billed below zero',
                );
                await post(kinds.credit, src, '50');
                assert.equal((await nets(src)).billed, '0');
                assert.deepEqual(await staged('billed', src), {
                  cap: '50',
                  consumed: '0',
                  remaining: '50',
                });
              },
            );
            await t.test(
              'a return after billing is admitted and shows billed above billable' +
                ' / ' +
                label,
              async () => {
                const src = await order();
                await post(kinds.receive, src, '30');
                await post(kinds.bill, src, '30');
                await post(kinds.giveBack, src, '10');
                assert.deepEqual(await staged('billed', src), {
                  cap: '20',
                  consumed: '30',
                  remaining: '-10',
                });
                assert.match(
                  await refusedPost(kinds.bill, src, '1'),
                  /PROGRESS_QUANTITY_EXCEEDED/u,
                  'a bill passed billable',
                );
                await post(kinds.credit, src, '10');
                assert.deepEqual(await staged('billed', src), {
                  cap: '20',
                  consumed: '20',
                  remaining: '0',
                });
              },
            );
            await t.test(
              'two bills for the last units: exactly one issues' +
                ' / ' +
                label,
              async () => {
                const src = await order();
                await post(kinds.receive, src, '5');
                const [a, b] = [
                  await draft(kinds.bill, src, '5'),
                  await draft(kinds.bill, src, '5'),
                ];
                const outcomes = await Promise.all([
                  errorBody(move(a, 'issue')),
                  errorBody(move(b, 'issue')),
                ]);
                assert.equal(
                  outcomes.filter((o) => o === null).length,
                  1,
                  'two bills spent the same units',
                );
                assert.match(
                  outcomes.find((o) => o !== null) ?? '',
                  /PROGRESS_QUANTITY_EXCEEDED/u,
                );
                assert.equal((await nets(src)).billed, '5');
              },
            );
            await t.test(
              'source edits keep chained consumption coherent' + ' / ' + label,
              async () => {
                const src = await order('10');
                await post(kinds.receive, src, '10');
                const bill = await post(kinds.bill, src, '10');
                const edit = (name: string, value: string) =>
                  world.invoke(sourceType + '_lines_update', {
                    recordId: src,
                    expectedRevision: 1,
                    patch: { [field(sourceType + '_lines_' + name)]: value },
                  });
                assert.match(
                  (await errorBody(edit('unit', 'box'))) ?? '',
                  /PROGRESS_SOURCE_FLOOR/u,
                );
                assert.match(
                  (await errorBody(edit('hours', '9'))) ?? '',
                  /PROGRESS_SOURCE_FLOOR/u,
                );
                assert.equal(await errorBody(move(bill, 'reopen')), null);
                assert.equal((await edit('hours', '12')).outcome, 'succeeded');
              },
            );
            await t.test(
              'a foreign source and an unknown source refuse alike' +
                ' / ' +
                label,
              async () => {
                const south = randomUUID();
                await world.invoke('legal_entity_create', {
                  recordId: south,
                  values: {
                    [field('legal_entity_code')]: 'CHAINB',
                    [field('legal_entity_name')]: 'Second company',
                    [field('legal_entity_status')]: id(
                      'option',
                      'legal_entity_status_active',
                    ),
                    [field('legal_entity_is_default')]: false,
                  },
                });
                const foreign = await order('10', south);
                const d = await draft(kinds.bill, await order('10'), '1');
                const lineId = (
                  await pool.query<{ record_id: string }>(
                    `SELECT record_id FROM north_star_module.${physicalNameFor('table', id('entity', kinds.bill + '_lines'))} WHERE ${physicalNameFor('column', relation(kinds.bill + '_lines_parent') + '/target-record-id')}=$1`,
                    [d.recordId],
                  )
                ).rows[0]!.record_id;
                const admin = await pool.connect();
                try {
                  await admin.query('SET session_replication_role=replica');
                  const setSource = (value: string) =>
                    admin.query(
                      `UPDATE north_star_module.${physicalNameFor('table', id('entity', kinds.bill + '_lines'))} SET ${physicalNameFor('column', relation(kinds.bill + '_lines_authority') + '/target-record-id')}=$2 WHERE record_id=$1`,
                      [lineId, value],
                    );
                  await setSource(randomUUID());
                  const missing = await errorBody(move(d, 'issue'));
                  assert.match(missing ?? '', /PROGRESS_ENDPOINT_UNAVAILABLE/u);
                  await setSource(foreign);
                  assert.equal(
                    await errorBody(move(d, 'issue')),
                    missing,
                    'a foreign source was distinguishable from unknown',
                  );
                  assert.deepEqual(await nets(foreign), {});
                } finally {
                  await admin.query('RESET session_replication_role');
                  admin.release();
                }
              },
            );
          } finally {
            await runtime.close();
          }
        },
      );
    },
  );
}
