// postgres-suite: postgres-572 (estimate 240 s)
/**
 * DROP-SHIP-1 beside FREIGHT-COST-1: a cost added later belongs to the goods
 * it was paid for. By hand; 5 of each item lie on the shelf at 50.00, and what
 * is delivered came at 80.00 (its order said 75.00):
 *
 * | step                                                | shelf     | record |
 * | 1 delivered                                         | 5, 250.00 |  80.00 |
 * | 12.00 of freight for that delivery                  | 5, 250.00 |  92.00 |
 * | the freight taken back, and added again             | 5, 250.00 |  92.00 |
 * | the customer brings it back: the freight is spent   | 6, 330.00 |  12.00 |
 * |                                                     |           |        |
 * | 1 delivered, then 12.00 of freight for the shelf's 5| 5, 262.00 |  80.00 |
 * | 1 more delivered, and that freight is taken back    | 5, 250.00 | 160.00 |
 * |                                                     |           |        |
 * | 2 delivered, 1 brought back, then 24.00 of freight  | 6, 342.00 |  92.00 |
 * | the same beside another delivery of 1 of that item  | 6, 342.00 |  92.00 |
 * | 12.00 of freight for that other one                 | 6, 342.00 |  92.00 |
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import type { PoolClient } from 'pg';
import { draftRecordAdditions } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import type { CostPlanStanding } from '../../packages/canonical-model/src/cost-plan.js';
import { withDirect } from '../helpers/direct-delivery-designs.js';
import { KEEPING } from '../helpers/made-plan.js';
import {
  directBooks,
  directSteps,
  RECEIVE,
  STOCK,
  stockDifference,
} from '../helpers/direct-delivery-world.js';
import { BILL, OUTSIDE, withBills } from '../helpers/part-for-record-books.js';
import {
  ARRIVAL,
  changed,
  entity,
  JOB,
  ns,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';

test(
  'DROP-SHIP-1: a cost added later follows the goods it was paid for',
  { timeout: 900_000 },
  async (t) => {
    const costed = changed(withBills(withDirect()), {
      kind: 'declareStockCosts',
      entity: entity(OUTSIDE),
    });
    // Part of a slip can come back here.
    const parts = draftRecordAdditions(costed, entity(JOB), {
      partReturns: true,
    });
    assert.ok(parts);
    // MADE-PLAN-1: a job keeps what its lines were planned to cost.
    const authored = changed(changed(costed, parts), KEEPING);
    await withEphemeralPostgres(
      'direct-delivery-freight',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'direct-delivery-freight',
          connection,
          pool,
        );
        try {
          const { drafted, issue } = await directBooks(w, pool);
          const d = directSteps(w, pool);
          const person = await w.runtime.entry.run(w.manager, (view) =>
            Promise.resolve([
              view.tenantId,
              view.environmentId,
              view.principalId,
              view.release.releaseId,
            ]),
          );
          const release = person[3]!;
          const scoped = async <T>(run: (db: PoolClient) => Promise<T>) => {
            const db = await pool.connect();
            try {
              await db.query('BEGIN');
              await db.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                person.slice(0, 3),
              );
              const result = await run(db);
              await db.query('COMMIT');
              return result;
            } catch (error) {
              await db.query('ROLLBACK');
              throw error;
            } finally {
              db.release();
            }
          };
          /** A carrier's bill, issued, and all of it added to one arrival. */
          const freight = async (amount: string, arrival: string) => {
            const bill = await drafted(
              OUTSIDE,
              { item: 'Freight' },
              {},
              amount,
            );
            await w.posted(`${ns}operation.${OUTSIDE}_action_issue`, bill);
            const added = await scoped(async (db) => {
              const { rows } = await db.query<{ id: string }>(
                `SELECT movement_id::text AS id FROM platform.inventory_movement_facts
                  WHERE source_record_id=$1 AND effect='receive'`,
                [arrival],
              );
              const of = [
                release,
                COMPANY,
                entity(OUTSIDE),
                bill,
                JSON.stringify({
                  amount,
                  split: 'value',
                  receipts: rows[0]!.id,
                }),
              ];
              const plan = await db.query<{ digest: string }>(
                "SELECT north_star_internal.stock_cost_plan($1,$2,$3,$4,$5)->>'digest' AS digest",
                of,
              );
              const done = await db.query<{ id: string }>(
                "SELECT north_star_internal.stock_cost_add($1,$2,$3,$4,$5,$6,$7,$8)->>'id' AS id",
                [
                  release,
                  'test:operation.add',
                  ...of.slice(1),
                  plan.rows[0]!.digest,
                  randomUUID(),
                ],
              );
              return done.rows[0]!.id;
            });
            /** "Undo cost added to stock". */
            return () =>
              scoped(async (db) => {
                const of = [COMPANY, entity(OUTSIDE), bill, added];
                const plan = await db.query<{ digest: string }>(
                  "SELECT north_star_internal.stock_cost_undo_plan($1,$2,$3,$4)->>'digest' AS digest",
                  of,
                );
                await db.query(
                  'SELECT north_star_internal.stock_cost_undo($1,$2,$3,$4,$5,$6,$7,$8)',
                  [
                    release,
                    'test:operation.undo',
                    ...of,
                    plan.rows[0]!.digest,
                    randomUUID(),
                  ],
                );
              });
          };
          /** Units and cents on the shelf, and what the record cost. */
          const stands = async (item: string, job: string) => {
            const [pool] = await scoped(
              async (db) =>
                (
                  await db.query<{ units: string; minor: string }>(
                    'SELECT trim_scale(units)::text AS units, minor::text AS minor FROM north_star_internal.stock_cost_pool($1,$2)',
                    [COMPANY, item],
                  )
                ).rows,
            );
            return [
              pool!.units,
              (Number(pool!.minor) / 100).toFixed(2),
              await d.cost(job),
            ];
          };
          /** 5 on the shelf at 50.00, and a record whose goods come direct. */
          const start = async (sku: string, needed: string) => {
            const item = await w.item(sku);
            const shelf = await w.order(`${sku} shelf`, [
              { item, quantity: '5', rate: '50' },
            ]);
            const stocked = await w.arrival(`${sku} truck`, shelf.recordId, [
              { item, quantity: '5', origin: shelf.lines[0]!, cost: '50' },
            ]);
            await w.receive(stocked);
            return { item, stocked, ...(await direct(sku, item, needed)) };
          };
          /** A record whose goods come direct, whatever lies on the shelf. */
          const direct = async (sku: string, item: string, needed: string) => {
            const job = await d.job(`Job ${sku}`, [[item, needed, true]]);
            const order = await w.order(`${sku} direct`, [
              { item, quantity: needed, for: job.lines[0]!, rate: '75' },
            ]);
            const deliver = async (
              quantity: string,
              at?: ReturnType<typeof w.now>,
            ) => {
              const arrival = await w.arrival(
                `${sku} delivery`,
                order.recordId,
                [{ item, quantity, origin: order.lines[0]!, cost: '80' }],
                at,
              );
              await d.confirm(RECEIVE, await d.review(RECEIVE, arrival));
              return arrival;
            };
            return { job: job.recordId, order, deliver };
          };
          /** The customer brings one of the record's one slip back. */
          const broughtBack = async (job: string) => {
            const [slip] = await d.slips(job);
            const [line] = await w.linesOf(
              STOCK.slipEntityId.split(':entity.')[1]!,
              slip!.id,
            );
            const { recordId } = w.succeeded(
              await w.press(STOCK.putBackOperationId, {
                recordId: slip!.id,
                quantities: [{ lineId: line!, quantity: '1' }],
                sendAgain: true,
              }),
            );
            await w.posted(STOCK.returnOperationId, recordId);
          };

          await t.test(
            'the freight of a delivery is the customer’s record’s alone',
            async () => {
              const { item, job, order, deliver } = await start('PUMP', '1');
              const arrival = await deliver('1');
              // Billed at 80.00 where the order said 75.00.
              await issue(
                BILL,
                { description: 'Goods', billed: '1', price: '80', unit: 'EA' },
                {
                  request: order.lines[0]!,
                  delivery: (await w.linesOf(ARRIVAL, arrival))[0]!,
                  product: item,
                },
                '80',
              );
              assert.deepEqual(await stands(item, job), [
                '5',
                '250.00',
                '80.00',
              ]);
              const undo = await freight('12', arrival);
              assert.deepEqual(
                await stands(item, job),
                ['5', '250.00', '92.00'],
                'the freight of a delivery lies on the shelf',
              );
              await undo();
              assert.deepEqual(await stands(item, job), [
                '5',
                '250.00',
                '80.00',
              ]);
              await freight('12', arrival);
              await broughtBack(job);
              assert.deepEqual(await stands(item, job), [
                '6',
                '330.00',
                '12.00',
              ]);
            },
          );

          await t.test(
            'the freight of the shelf stays on the shelf',
            async () => {
              const { item, stocked, job, deliver } = await start('VALVE', '2');
              await deliver('1');
              const undo = await freight('12', stocked);
              assert.deepEqual(
                await stands(item, job),
                ['5', '262.00', '80.00'],
                'a delivery pays for the freight of other goods',
              );
              // Not before the day from which the freight counts.
              await deliver('1', w.now(0));
              assert.deepEqual(await stands(item, job), [
                '5',
                '262.00',
                '160.00',
              ]);
              // Nothing left the shelf since, so the freight can be undone.
              await undo();
              assert.deepEqual(await stands(item, job), [
                '5',
                '250.00',
                '160.00',
              ]);
            },
          );

          await t.test(
            'BATCH-271: of two deliveries side by side each pays its own freight',
            async () => {
              const one = await start('FAN', '1');
              const two = await direct('FAN again', one.item, '2');
              const first = await one.deliver('1');
              const second = await two.deliver('2');
              await broughtBack(two.job);
              await freight('24', second);
              assert.deepEqual(
                await stands(one.item, two.job),
                ['6', '342.00', '92.00'],
                'half the freight went back to the shelf with its unit',
              );
              assert.equal(await d.cost(one.job), '80.00');
              await freight('12', first);
              assert.deepEqual(await stands(one.item, one.job), [
                '6',
                '342.00',
                '92.00',
              ]);
              assert.equal(await d.cost(two.job), '92.00');
            },
          );
          await t.test(
            'BATCH-271: a line delivered straight to the customer is planned at 40.00 and used at 40.00, once',
            async () => {
              const item = await w.item('TANK', { standard_cost_cad: '40' });
              const job = await d.job('Tank on site', [[item, '1', true]]);
              const figures = async () => {
                const { costPlan } = (await w.world.read(
                  JOB,
                  job.recordId,
                )) as { costPlan?: CostPlanStanding };
                assert.ok(costPlan?.status === 'available');
                return {
                  planned: costPlan.plan!.lines.map((l) => [
                    l.item,
                    l.quantity,
                    l.minor,
                  ]),
                  used: costPlan.parts.map((l) => [
                    l.item,
                    l.quantity,
                    l.minor,
                  ]),
                  other: costPlan.other.map((l) => l.minor),
                };
              };
              const planned = [[item, '1', '4000']];
              assert.deepEqual(await figures(), {
                planned,
                used: [],
                other: [],
              });
              const order = await w.order('Tank order', [
                { item, quantity: '1', for: job.lines[0]!, rate: '40' },
              ]);
              const arrival = await w.arrival('Tank truck', order.recordId, [
                { item, quantity: '1', origin: order.lines[0]!, cost: '40' },
              ]);
              await d.confirm(RECEIVE, await d.review(RECEIVE, arrival));
              assert.deepEqual(
                await figures(),
                { planned, used: planned, other: [] },
                'a direct delivery is not planned and used once',
              );
              assert.equal(await d.cost(job.recordId), '40.00');
              // Its freight is a cost of the job beside its parts, not planned.
              await freight('12', arrival);
              assert.deepEqual(await figures(), {
                planned,
                used: planned,
                other: ['1200'],
              });
              assert.equal(await d.cost(job.recordId), '52.00');
            },
          );
          await t.test(
            'what came back before the freight takes its own part of it',
            async () => {
              const { item, job, deliver } = await start('MOTOR', '2');
              const arrival = await deliver('2');
              await broughtBack(job);
              assert.deepEqual(await stands(item, job), [
                '6',
                '330.00',
                '80.00',
              ]);
              await freight('24', arrival);
              assert.deepEqual(await stands(item, job), [
                '6',
                '342.00',
                '92.00',
              ]);
            },
          );

          assert.deepEqual(await stockDifference(w, pool), [
            { difference: '0', first: null },
          ]);
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
