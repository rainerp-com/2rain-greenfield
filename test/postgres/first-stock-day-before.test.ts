// postgres-suite: postgres-855 (estimate 110 s)
/**
 * FIRST-STOCK-1 on PostgreSQL: a second record type that brings goods in at a cost
 * goes live and is rolled back before anything came in by it. Who could not read
 * it was told no average while it was live, and is told none after. By hand: 10
 * at 8.00 are 80.00, and a take of one leaves 72.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  deliveriesChange,
  DELIVERY,
  withoutOrders,
  withPurchases,
} from '../helpers/cost-home-designs.js';
import {
  centsOf,
  costsToldTo,
  PEOPLE,
  press,
  review,
  roleOf,
  valueOf,
} from '../helpers/cost-home-world.js';
import {
  entity,
  JOB,
  withoutOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const TAKE = deriveLineStockIds(entity(`${JOB}_lines`)).issueOperationId;
const { BUYER, MANAGER } = PEOPLE;

test(
  'FIRST-STOCK-1: a rollback shows no average to who did not see it the day before',
  { timeout: 600_000 },
  async (t) => {
    const authored = withPurchases(withoutOrderingFor(false, withoutOrders()));
    await withEphemeralPostgres(
      'first-stock-day-before',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          authored,
          deliveriesChange(authored),
          'first-stock-day-before',
          connection,
          pool,
        );
        try {
          const item = await w.item('PUMP');
          const order = await w.order('Stock', [{ item, quantity: '10' }]);
          await w.receive(
            await w.arrival('Truck', order.recordId, [
              { item, quantity: '10', origin: order.lines[0]!, cost: '8' },
            ]),
          );
          const role = await roleOf(w, pool);
          const value = async (who: typeof BUYER) => {
            const told = await valueOf(w.runtime, who, item);
            return typeof told === 'object' ? told.inventory_value : null;
          };
          const told = async (who: typeof BUYER) => {
            const { costs, counts } = await costsToldTo(w, pool, who, item);
            return [await value(who), costs, counts];
          };
          const TYPES = [`${DELIVERY}_read`, `${DELIVERY}_lines_read`];
          await role(TYPES);
          assert.deepEqual(await told(BUYER), [null, false, false]);
          assert.deepEqual(await told(MANAGER), ['CAD 80.00', true, true]);

          const rolled = await w.service.rollback();
          assert.equal(rolled.status, 'rolledBack', JSON.stringify(rolled));
          await t.test('who did not see it does not see it now', async () => {
            for (const type of TYPES) {
              await role([type]);
              assert.deepEqual(
                await told(BUYER),
                [null, false, false],
                'an average is told after a rollback',
              );
            }
            // Who saw it goes on.
            await role([]);
            for (const who of [BUYER, MANAGER])
              assert.deepEqual(await told(who), ['CAD 80.00', true, true]);
          });
          await t.test('their work goes on, and shows no cost', async () => {
            await role(TYPES);
            const job = await w.job('Take', [[item, '1']]);
            const slip = await w.takeSlip(job.recordId);
            const shown = await review(w, BUYER, TAKE, slip);
            assert.match(shown.review.summary, /not shown to you/u);
            const done = await press(w, BUYER, TAKE, shown);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.equal(await centsOf(pool, slip), '-800');
            assert.equal(await value(MANAGER), 'CAD 72.00');
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
