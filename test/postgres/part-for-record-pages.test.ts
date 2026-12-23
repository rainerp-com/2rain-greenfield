// postgres-suite: postgres-259 (estimate 120 s)
/**
 * PART-FOR-JOB-1 on PostgreSQL: what the pages say was ordered, came and is
 * held for a record, what a new order for it starts with, and what an order's
 * lines are for. Worked out by hand:
 * to order = needed - taken - held - still coming - free on the shelf.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Pool } from 'pg';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  companyDay,
  entity,
  field,
  FOR_JOB,
  JOB,
  ORDER,
  relation,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import { withReadSnapshot } from '../../packages/postgres-provider/src/request-context.js';
import { orderedForRead } from '../../packages/postgres-provider/src/ordered-for-read.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';

test(
  'PART-FOR-JOB-1: a record says what was ordered for it and offers what is still short',
  { timeout: 900_000 },
  async (t) => {
    const authored = withOrderingFor();
    await withEphemeralPostgres(
      'part-for-record-pages',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'part-for-record-pages',
          connection,
          pool,
        );
        const reader = new Pool({
          ...connection,
          user: 'north_star_runtime',
          max: 4,
        });
        // A page reads everything in one read-only snapshot; so does this.
        const as = <T>(read: (view: RequestRuntimeView) => Promise<T>) =>
          w.runtime.entry.run(w.manager, (view) =>
            withReadSnapshot(reader, () => read(view)),
          );
        const orderedFor = orderedForRead(w.runtime.queryGateway, reader);
        const page = async (recordId: string) => {
          const supply = await as((view) =>
            orderedFor.forRecord(view, COMPANY, {
              entityId: entity(JOB),
              recordId,
            }),
          );
          assert.ok(supply?.status === 'ready', JSON.stringify(supply));
          return supply;
        };
        /** Owed, held, still to order. */
        const row = async (recordId: string) =>
          (await page(recordId)).lines.map((l) => [l.owed, l.held, l.toOrder]);
        const offer = (recordId: string) =>
          as((view) =>
            orderedFor.offer(view, COMPANY, entity(ORDER), {
              entityId: entity(JOB),
              recordId,
            }),
          );
        const purposes = async (recordId: string) => {
          const read = await as((view) =>
            orderedFor.forOrder(view, COMPANY, {
              entityId: entity(ORDER),
              recordId,
            }),
          );
          assert.ok(read?.status === 'ready', JSON.stringify(read));
          return read.lines.map((line) => [
            line.lineNumber,
            line.record && [line.record.name, line.record.lineNumber],
            line.says,
          ]);
        };
        try {
          const pump = await w.item('PUMP');
          const seal = await w.item('SEAL');
          await t.test('short lines, step by step', async () => {
            // Two pumps on the shelf, for nobody.
            const shelf = await w.order('Shelf', [
              { item: pump, quantity: '2' },
            ]);
            await w.receive(
              await w.arrival('Shelf truck', shelf.recordId, [
                {
                  item: pump,
                  quantity: '2',
                  origin: shelf.lines[0]!,
                  cost: '10',
                },
              ]),
            );
            // Lines 1 and 2 share the shelf: 2 free cover line 1 only in part.
            const job = await w.job('Job 1', [
              [pump, '3'],
              [pump, '1'],
              [seal, '4'],
            ]);
            assert.deepEqual(await row(job.recordId), [
              ['3', '0', '1'],
              ['1', '0', '1'],
              ['4', '0', '4'],
            ]);
            const offered = await offer(job.recordId);
            assert.equal(offered?.record, 'Job 1');
            assert.deepEqual(
              offered.lines.map((l) => [
                l.lineNumber,
                l.quantity,
                l.values[relation(FOR_JOB)],
                l.values[relation(`${ORDER}_lines_product`)],
                l.values[field(`${ORDER}_lines_requested`)],
                l.values[field(`${ORDER}_lines_unit`)],
                l.values[field(`${ORDER}_lines_description`)],
              ]),
              [
                [
                  1,
                  '1',
                  job.lines[0],
                  pump,
                  '1',
                  'EA',
                  'Sample PUMP for Job 1',
                ],
                [
                  2,
                  '1',
                  job.lines[1],
                  pump,
                  '1',
                  'EA',
                  'Sample PUMP for Job 1',
                ],
                [
                  3,
                  '4',
                  job.lines[2],
                  seal,
                  '4',
                  'EA',
                  'Sample SEAL for Job 1',
                ],
              ],
              'the order starts with something other than what is short',
            );
            assert.deepEqual(offered.header, {
              [relation(`${ORDER}_location`)]: w.main,
            });

            // Ordered in draft: nothing is short any more, and it says draft.
            const order = await w.order(
              'Order 1',
              [
                { item: pump, quantity: '1', for: job.lines[0]! },
                { item: seal, quantity: '4', for: job.lines[2]! },
              ],
              true,
            );
            w.succeeded(
              await w.world.invoke(`${ORDER}_update`, {
                recordId: order.recordId,
                expectedRevision: 1,
                patch: { [field(`${ORDER}_expected_on`)]: companyDay(3) },
              }),
            );
            assert.deepEqual(
              await row(job.recordId),
              [
                ['3', '0', '0'],
                ['1', '0', '1'],
                ['4', '0', '0'],
              ],
              'what is ordered already is offered to be ordered again',
            );
            let supply = await page(job.recordId);
            assert.deepEqual(supply.lines[2]!.orders, [
              {
                orderId: order.recordId,
                order: 'Order 1',
                status: 'draft',
                ordered: '4',
                received: '0',
                expected: companyDay(3),
              },
            ]);
            assert.equal(supply.offered, true);
            assert.deepEqual(supply.drafts, [
              { recordId: order.recordId, name: 'Order 1' },
            ]);
            await w.move(ORDER, order.recordId, 'open');

            // 3 of the 4 seals come: held for the job, one still coming.
            await w.receive(
              await w.arrival('Truck 1', order.recordId, [
                {
                  item: seal,
                  quantity: '3',
                  origin: order.lines[1]!,
                  cost: '2',
                },
              ]),
            );
            assert.deepEqual((await row(job.recordId))[2], ['4', '3', '0']);
            supply = await page(job.recordId);
            assert.deepEqual(
              supply.lines[2]!.orders.map((o) => [
                o.status,
                o.ordered,
                o.received,
              ]),
              [['open', '4', '3']],
            );
            // The order is closed short: the last seal has to be ordered.
            await w.move(ORDER, order.recordId, 'close');
            assert.deepEqual((await row(job.recordId))[2], ['4', '3', '1']);
            // And the pump that never came: 2 free for 3 and 1 again.
            assert.deepEqual((await row(job.recordId)).slice(0, 2), [
              ['3', '0', '1'],
              ['1', '0', '1'],
            ]);
            // Another job sees the two free pumps, never the held seals.
            const other = await w.job('Job 2', [
              [pump, '2'],
              [seal, '1'],
            ]);
            assert.deepEqual(
              await row(other.recordId),
              [
                ['2', '0', '0'],
                ['1', '0', '1'],
              ],
              'what is held for one record is offered to another',
            );
          });

          await t.test('an order says what each line is for', async () => {
            const j = await w.job('Job 3', [
              [seal, '5'],
              [seal, '2'],
              [seal, '1'],
            ]);
            const gone = await w.job('Job 4', [[pump, '2']]);
            const o = await w.order('Order 3', [
              { item: seal, quantity: '5', for: j.lines[0]! },
              { item: seal, quantity: '2', for: j.lines[1]! },
              { item: pump, quantity: '1', for: j.lines[2]! },
              { item: pump, quantity: '2', for: gone.lines[0]! },
              { item: pump, quantity: '9' },
            ]);
            await w.move(JOB, gone.recordId, 'cancel');
            await w.move(JOB, j.recordId, 'reopen');
            await w.setNeeded(j.lines[0]!, '3');
            assert.deepEqual(await purposes(o.recordId), [
              [1, ['Job 3', 1], { kind: 'less', needs: '3' }],
              [2, ['Job 3', 2], { kind: 'waits' }],
              [3, ['Job 3', 3], { kind: 'otherItem' }],
              [4, ['Job 4', 1], { kind: 'over', state: 'Cancelled' }],
            ]);
            // Nothing is offered for a cancelled job.
            const supply = await page(gone.recordId);
            assert.equal(supply.offered, false);
            assert.equal(await offer(gone.recordId), null);
          });

          await t.test('what a person may not read is not told', async () => {
            const j = await w.job('Job 5', [[seal, '6']]);
            const o = await w.order('Order 5', [
              { item: seal, quantity: '1', for: j.lines[0]! },
            ]);
            const denying = (...hidden: string[]) =>
              orderedForRead(
                {
                  invoke: (view, request) =>
                    hidden.includes((request as { queryId: string }).queryId)
                      ? Promise.reject(new Error('denied'))
                      : w.runtime.queryGateway.invoke(view, request),
                  previewEligibility: (view, queryId, company) =>
                    hidden.includes(queryId)
                      ? Promise.resolve('denied' as never)
                      : w.runtime.queryGateway.previewEligibility(
                          view,
                          queryId,
                          company,
                        ),
                },
                reader,
              );
            const query = (local: string) => `northstar.app:query.${local}`;
            const job = { entityId: entity(JOB), recordId: j.recordId };
            const ordered = { entityId: entity(ORDER), recordId: o.recordId };
            // No right to stock figures: no hold and no shelf, and said so.
            const blind = await as((view) =>
              denying(query('reservation_list')).forRecord(view, COMPANY, job),
            );
            assert.ok(blind?.status === 'ready');
            assert.equal(blind.shelfRead, false);
            assert.deepEqual(
              blind.lines.map((l) => [l.held, l.toOrder]),
              [[null, '5']],
              'a figure the person may not read is shown',
            );
            // No right to orders: nothing about them, not "none".
            assert.deepEqual(
              await as((view) =>
                denying(query(`${ORDER}_get`)).forRecord(view, COMPANY, job),
              ),
              {
                orderEntityId: entity(ORDER),
                offered: false,
                status: 'withheld',
              },
            );
            // No right to jobs: the order says so and names nobody.
            const hidden = await as((view) =>
              denying(query(`${JOB}_get`)).forOrder(view, COMPANY, ordered),
            );
            assert.ok(hidden?.status === 'ready');
            assert.deepEqual(
              hidden.lines.map((l) => [l.record, l.says]),
              [[null, { kind: 'hidden' }]],
            );
          });

          await t.test(
            'nothing for a record that cannot be ordered for',
            async () => {
              assert.equal(
                await as((view) =>
                  orderedFor.forRecord(view, COMPANY, {
                    entityId: entity('item'),
                    recordId: pump,
                  }),
                ),
                null,
              );
            },
          );
        } finally {
          await reader.end();
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
