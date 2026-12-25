// postgres-suite: postgres-294 (estimate 124 s)
/**
 * HOLDS-HOME-1 on PostgreSQL: a release without the sales module, so without a
 * shipment, a sales order and the link from a hold to its line. Goods are
 * still held, lowered, released, taken and counted for an owner's own records;
 * the check finds a falsified balance and the rebuild mends it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import pg from 'pg';

import {
  fulfillmentBinding,
  holdOrderLineColumn,
  stockHoldBinding,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { InventoryPostingError } from '../../packages/postgres-provider/src/inventory-posting-error.js';
import { reservedUnitRefusal } from '../../packages/postgres-provider/src/reserved-unit-refusal.js';
import { stockNumbersRead } from '../../packages/postgres-provider/src/stock-numbers-read.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  checkStock,
  type Finding,
  holdRows,
  rebuildHolds,
  withoutSales,
} from '../helpers/holds-world.js';
import {
  entity,
  field,
  JOB,
  ns,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';
import { comesIn } from '../helpers/tracked-documents.js';

const outcome = async (work: Promise<unknown>) => {
  try {
    const done = await work;
    return (done as { outcome?: string } | undefined)?.outcome ?? 'succeeded';
  } catch (error) {
    return `${String((error as { code?: unknown }).code)}: ${String((error as Error).message)}`;
  }
};

test(
  'HOLDS-HOME-1: goods are held for a record in a release without a shipment',
  { timeout: 900_000 },
  async (t) => {
    const authored = withOrderingFor(true, withoutSales());
    await withEphemeralPostgres(
      'holds-without-shipment',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'holds-without-shipment',
          connection,
          pool,
        );
        /** `quantity` of a new item on the shelf, for nobody. */
        const shelf = async (sku: string, quantity: string) => {
          const item = await w.item(sku);
          const o = await w.order(`Shelf ${sku}`, [{ item, quantity }]);
          await w.receive(
            await w.arrival(`Truck ${sku}`, o.recordId, [
              { item, quantity, origin: o.lines[0]!, cost: '2' },
            ]),
          );
          return item;
        };
        try {
          await t.test('the release has the holds and no shipment', () => {
            assert.equal(fulfillmentBinding(w.storage), null);
            const holds = stockHoldBinding(w.storage)!;
            assert.ok(holds);
            assert.equal(holdOrderLineColumn(holds), null);
            assert.ok(
              !w.storage.entities.some((e) =>
                /:entity\.(?:shipment|sales_order)/u.test(e.entityId),
              ),
            );
          });

          await t.test('hold, take and cancel', async () => {
            const pump = await shelf('PUMP', '5');
            const a = await w.job('Job A', [[pump, '3']]);
            assert.deepEqual(
              (await holdRows(w, pool, a.lines[0]!)).map((h) => [
                h.state,
                h.quantity,
                h.left,
              ]),
              [['active', '3', '3']],
            );
            // 5 are there and 3 are held: another job cannot open with 3.
            assert.match(
              await outcome(w.job('Job B', [[pump, '3']])),
              /Only 2 of PUMP is free at this location; line 1 needs 3\. Nothing was held\./u,
            );
            const c = await w.job('Job C', [[pump, '2']]);
            // Nothing is free now. A takes its own; C's stands.
            await w.confirmTake(await w.takeSlip(a.recordId));
            assert.deepEqual(
              [await w.heldFor(a.lines[0]!), await w.heldFor(c.lines[0]!)],
              [0, 2],
            );
            assert.deepEqual(
              (await holdRows(w, pool, a.lines[0]!)).map((h) => [
                h.state,
                h.left,
              ]),
              [['released', '0']],
            );
            // Cancel lets C's go: 2 are free again, and not 5. WAITING-STOCK-1:
            // Job B, still a draft, has waited for them since it was refused.
            await w.move(JOB, c.recordId, 'cancel');
            assert.equal(await w.heldFor(c.lines[0]!), 0);
            assert.deepEqual(
              (await w.holds()).map((h) => h.quantity),
              ['2'],
            );
            assert.match(
              await outcome(w.job('Job E', [[pump, '1']])),
              /Only 0 of PUMP is free/u,
            );
          });

          await t.test(
            'what arrives is held; a lowered line gives up the rest',
            async () => {
              const seal = await w.item('SEAL');
              const j = await w.job('Lowered', [[seal, '6']], true);
              const o = await w.order('Order L', [
                { item: seal, quantity: '6', for: j.lines[0]! },
              ]);
              await w.receive(
                await w.arrival('Truck L', o.recordId, [
                  { item: seal, quantity: '6', origin: o.lines[0]!, cost: '2' },
                ]),
              );
              assert.equal(await w.heldFor(j.lines[0]!), 6);
              await w.setNeeded(j.lines[0]!, '2');
              assert.deepEqual(
                (await holdRows(w, pool, j.lines[0]!)).map((h) => [
                  h.state,
                  h.quantity,
                  h.left,
                ]),
                [['active', '2', '2']],
              );
              const other = await w.job('Takes the rest', [[seal, '4']]);
              assert.equal(await w.heldFor(other.lines[0]!), 4);
            },
          );

          await t.test(
            'two connections hold the last piece, one gets it',
            async () => {
              const last = await shelf('LAST', '1');
              const jobs = [
                await w.job('First', [[last, '1']], true),
                await w.job('Second', [[last, '1']], true),
              ];
              // Neither writes its evidence, the last thing a press writes,
              // before both have come as far as they can.
              const blocker = await pool.connect();
              let presses: Promise<string>[] = [];
              try {
                await blocker.query('BEGIN');
                await blocker.query(
                  'LOCK TABLE platform.trust_business_change_documents IN SHARE MODE',
                );
                presses = jobs.map((j) =>
                  outcome(
                    w.move(JOB, j.recordId, 'open').then(() => undefined),
                  ),
                );
                for (let i = 0; ; i += 1) {
                  const { rows } = await pool.query(
                    `SELECT 1 FROM pg_stat_activity
                      WHERE datname = current_database() AND wait_event_type = 'Lock'`,
                  );
                  if (rows.length >= 2) break;
                  assert.ok(i < 400, 'the two presses did not meet');
                  await sleep(25);
                }
              } finally {
                await blocker.query('COMMIT');
                blocker.release();
              }
              const ended = await Promise.all(presses);
              assert.equal(
                ended.filter((one) => one === 'succeeded').length,
                1,
                'the last piece was held twice: ' + ended.join(' | '),
              );
              assert.match(
                ended.find((one) => one !== 'succeeded')!,
                /Only 0 of LAST is free/u,
              );
              const held = await Promise.all(
                jobs.map((j) => w.heldFor(j.lines[0]!)),
              );
              assert.deepEqual(held.toSorted(), [0, 1]);
            },
          );

          await t.test(
            'a unit that cannot leave names the hold in its way',
            async () => {
              const crane = await shelf('CRANE', '1');
              await w.job('Needs it', [[crane, '1']]);
              const refused = await w.runtime.entry.run(w.manager, (view) =>
                reservedUnitRefusal(
                  w.runtime.queryGateway,
                  view,
                  { company: COMPANY, phase: 'out' },
                  new InventoryPostingError(
                    'FULFILLMENT_RESERVATION_SHORTAGE',
                    'short',
                    { itemId: crane, locationId: w.main },
                  ),
                ),
              );
              assert.match(
                refused.message,
                /its stock there is reserved for reservation Needs it\/1-1 /u,
              );
            },
          );

          await t.test(
            'the check finds a falsified balance and the rebuild mends it',
            async () => {
              const belt = await shelf('BELT', '9');
              const j = await w.job('Checked', [[belt, '4']]);
              const [hold] = await holdRows(w, pool, j.lines[0]!);
              // This company has no older stock count to compare with, which the
              // check says of another arm; the holds are asked for here.
              const holdsOf = ({ findings }: { findings: Finding[] }) =>
                findings
                  .filter((f) => f.severity === 'discrepant')
                  .map((f) => [f.armId, f.code]);
              const clean = await checkStock(w, connection);
              assert.deepEqual(holdsOf(clean), []);
              const arm = clean.arms.find(
                (one) => one.armId === 'reservationCoverage',
              );
              assert.ok(
                arm && arm.subjectIds.length > 0,
                'the holds of a release without shipments were not checked',
              );
              assert.ok(
                !clean.arms.some((one) => one.armId === 'salesOrderShipped'),
              );
              const balance = w.table(entity('reservation_balance'));
              const left = balance.column(
                field('reservation_balance_remaining_quantity'),
              );
              const falsified = await pool.query(
                `UPDATE ${balance.name} SET ${left} = 1
                  WHERE ${balance.link(`${ns}relation.reservation_balance_reservation`)} = $1`,
                [hold!.id],
              );
              assert.equal(falsified.rowCount, 1);
              const found = await checkStock(w, connection);
              assert.equal(found.outcome, 'discrepant');
              assert.deepEqual(
                holdsOf(found),
                [['reservationCoverage', 'RESERVATION_COVERAGE_DIVERGED']],
                'a falsified hold was not found',
              );
              assert.ok(
                (await rebuildHolds(w, connection)) > 0,
                'the rebuild wrote no hold',
              );
              assert.equal(
                (await holdRows(w, pool, j.lines[0]!))[0]!.left,
                '4',
                'the rebuild did not mend the hold',
              );
              const mended = await checkStock(w, connection);
              assert.deepEqual(holdsOf(mended), []);
            },
          );

          await t.test(
            'a number that is held is not free to take',
            async () => {
              const { identity } = w.runtime;
              await switchStockTracking(
                pool,
                identity,
                await seatStaffAccount(pool, identity, 'staff-owner'),
                COMPANY,
              );
              const drill = await w.item('DRILL', {
                tracking: `${ns}option.item_tracking_unit`,
              });
              await comesIn(w.world, drill, w.main, [
                ['D-1', '1'],
                ['D-2', '1'],
              ]);
              const reads = new pg.Pool({
                ...connection,
                user: 'north_star_runtime',
                max: 2,
              });
              const free = async () => {
                const read = await w.runtime.entry.run(w.manager, (view) =>
                  stockNumbersRead(reads, w.runtime.queryGateway).onHand(view, {
                    company: COMPANY,
                    itemId: drill,
                    locationId: w.main,
                  }),
                );
                assert.ok(read !== 'withheld');
                return read.rows.map((row) => row.number);
              };
              try {
                assert.deepEqual(await free(), ['D-1', 'D-2']);
                // No move holds a number yet, so a live hold is made to name one.
                const nut = await shelf('NUT', '1');
                const j = await w.job('Numbered', [[nut, '1']]);
                const hold = w.table(entity('reservation'));
                await pool.query(
                  `UPDATE ${hold.name} SET ${hold.column(field('reservation_item_id'))} = $2,
                        ${hold.column(field('reservation_tracking_number'))} = 'D-2'
                  WHERE ${hold.column(field('reservation_held_for_line'))} = $1`,
                  [j.lines[0]!, drill],
                );
                assert.deepEqual(
                  await free(),
                  ['D-1'],
                  'a held number reads as free',
                );
              } finally {
                await reads.end();
              }
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
