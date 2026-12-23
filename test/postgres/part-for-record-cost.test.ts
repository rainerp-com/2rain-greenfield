// postgres-suite: postgres-271 (estimate 130 s)
/**
 * PART-FOR-JOB-1 on PostgreSQL: the cost of what is bought for a record
 * reaches it once. By hand:
 *
 * | step                                 | stock | not billed | job cost |
 * | 2 to the shelf at 10.00              | 20.00 |      20.00 |     0.00 |
 * | 2 for the job at 16.00               | 52.00 |      52.00 |     0.00 |
 * | the job takes 2 at the average 13.00 | 26.00 |      52.00 |    26.00 |
 * | the supplier bills the 2 at 16.00    | 26.00 |      20.00 |    26.00 |
 * | an outside repair of 45.00 is billed | 26.00 |      20.00 |    71.00 |
 *
 * The purchase and its bill never reach the job beside the take.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  ARRIVAL,
  JOB,
  ns,
  relation,
  withOrderingFor,
  type Json,
} from '../helpers/part-for-record-designs.js';
import {
  BILL,
  OUTSIDE,
  partForRecordBooks,
  withBills,
} from '../helpers/part-for-record-books.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';

test(
  'PART-FOR-JOB-1: what is bought for a record costs it once',
  { timeout: 900_000 },
  async () => {
    const authored = withBills(withOrderingFor(true));
    await withEphemeralPostgres(
      'part-for-record-cost',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'part-for-record-cost',
          connection,
          pool,
        );
        try {
          const { ledger, issue } = await partForRecordBooks(w, pool);
          const part = await w.item('PART');
          const job = await w.job('Job 1', [[part, '2']], true);
          const jobCost = async () => {
            const pl = (await w.world.read(JOB, job.recordId))
              .costObjectProfitAndLoss as Json | undefined;
            assert.equal(pl?.status, 'available', JSON.stringify(pl));
            return ((pl.totals as Json[])[0]?.cost as string) ?? '0.00';
          };
          const shelf = await w.order('Shelf', [{ item: part, quantity: '2' }]);
          await w.receive(
            await w.arrival('Shelf truck', shelf.recordId, [
              {
                item: part,
                quantity: '2',
                origin: shelf.lines[0]!,
                cost: '10',
              },
            ]),
          );
          assert.deepEqual(await ledger(), { 1200: '20.00', 2100: '-20.00' });
          const order = await w.order('Order 1', [
            { item: part, quantity: '2', for: job.lines[0]!, rate: '16' },
          ]);
          const truck = await w.arrival('Truck 1', order.recordId, [
            { item: part, quantity: '2', origin: order.lines[0]!, cost: '16' },
          ]);
          await w.receive(truck);
          assert.equal(await w.heldFor(job.lines[0]!), 2);
          assert.equal(await jobCost(), '0.00', 'the purchase cost the job');

          // Opening the job holds what it needs: it has it already.
          await w.move(JOB, job.recordId, 'open');
          assert.equal(
            await w.heldFor(job.lines[0]!),
            2,
            'opening held the part a second time',
          );
          await w.confirmTake(await w.takeSlip(job.recordId));
          assert.equal(await w.heldFor(job.lines[0]!), 0);
          const taken = {
            1200: '26.00',
            2100: '-52.00',
            5000: '26.00',
          };
          assert.deepEqual(await ledger(), taken);
          assert.equal(await jobCost(), '26.00');

          const arrived = (
            await w.world.list(`${ns}query.${ARRIVAL}_lines_list`, {
              parentScope: {
                recordId: truck,
                relationId: relation(`${ARRIVAL}_lines_parent`),
              },
            })
          )[0]!.recordId;
          await issue(
            BILL,
            { description: 'Parts', billed: '2', price: '16', unit: 'EA' },
            {
              request: order.lines[0]!,
              delivery: arrived,
              product: part,
            },
            '32',
          );
          assert.deepEqual(await ledger(), {
            ...taken,
            2000: '-32.00',
            2100: '-20.00',
          });
          assert.equal(
            await jobCost(),
            '26.00',
            'the bill for the part cost the job a second time',
          );

          // Never in stock: work done outside, billed with the job named.
          await issue(
            OUTSIDE,
            { item: 'Outside repair' },
            { job: job.recordId },
            '45',
          );
          assert.deepEqual(await ledger(), {
            ...taken,
            2000: '-77.00',
            2100: '-20.00',
            6000: '45.00',
          });
          assert.equal(
            await jobCost(),
            '71.00',
            'the outside repair does not cost the job exactly once',
          );

          // A bill whose line names the job and the order line that is for a
          // line of that job: 2 at 16.00 were taken, and would cost it again.
          const books = await ledger();
          await assert.rejects(
            issue(
              OUTSIDE,
              { item: 'The part again' },
              { job: job.recordId, ordered_as: order.lines[0]! },
              '32',
            ),
            /Line 1 of this bill would cost Job 1 a second time\. Its goods were ordered for Job 1 on Order 1 and cost it when they are taken from stock\. Take Job 1 off this line/u,
            'the bill costs the job what its take cost already',
          );
          assert.deepEqual(await ledger(), books);
          assert.equal(await jobCost(), '71.00');
          // For the shelf, or for work that is never in stock, it is the cost.
          const weld = await w.item('WELD', {
            inventory_policy: `${ns}option.item_inventory_policy_non_stocked`,
          });
          const other = await w.job('Job 2', [[weld, '1']], true);
          const service = await w.order('Order 2', [
            { item: weld, quantity: '1', for: other.lines[0]!, rate: '5' },
          ]);
          await issue(
            OUTSIDE,
            { item: 'Welding' },
            { job: other.recordId, ordered_as: service.lines[0]! },
            '5',
          );
          await issue(
            OUTSIDE,
            { item: 'Freight' },
            { job: job.recordId, ordered_as: shelf.lines[0]! },
            '4',
          );
          assert.equal(await jobCost(), '75.00');
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
