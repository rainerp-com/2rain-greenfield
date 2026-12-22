// postgres-suite: postgres-185 (estimate 230 s)
/**
 * BILLING-FOLLOWUPS-1 on PostgreSQL: the ID of a time plan that billed days
 * and was rolled back is used again for a fee, billed by the month, beside
 * another time plan; both draft onto the invoice. The reused ID counts as
 * known, and its monthly fee is not due yet, so nothing would compare the
 * days it billed before with the new time plan's.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addFee,
  addTime,
  bind,
  recordTypes,
  withRollbackWorld,
} from '../helpers/billing-rollback-world.js';

const weekly = { schedule: { kind: 'fixedDays', days: 7 } };
const REUSED = 'service-week';
const NEXT = 'service-week-2';

test(
  'BILLING-FOLLOWUPS-1: a plan ID that billed time, used again for a fee: another time plan never bills the same week again',
  { timeout: 1_200_000 },
  async () => {
    await withRollbackWorld('billing-plan-id-reused', async (w) => {
      await w.ship([...recordTypes, addTime('listed-only')]);
      await w.ship([
        addTime(REUSED, weekly),
        bind(REUSED),
        addFee('service-note'),
        bind('service-note', { name: 'cleaning', drafts: false }),
      ]);
      await w.publish(REUSED, { daily: '30' });
      // Open-ended, started ten days ago: one finished week.
      const order = await w.order('Pier Clinic', { ends: null });
      assert.equal(await w.generate(order.recordId), 'succeeded');
      assert.deepEqual(await order.amounts(), ['210.00']);
      const invoice = (await w.linesOf(order.client))[0]!.invoice;
      assert.equal(await w.issue(order.client, invoice, '210.00'), 'succeeded');

      await w.rollback();
      await w.ship([
        addTime(NEXT, weekly),
        bind(NEXT),
        addFee(REUSED, 'cleaning', {
          version: '2',
          schedule: { kind: 'anniversary', months: 1 },
        }),
        bind(REUSED, { name: 'cleaning', version: '2' }),
      ]);
      await w.publish(NEXT, { daily: '30' });
      await w.publish(REUSED, { fee: '25' }, 'cleaning');

      const pressed = await w.generate(order.recordId);
      assert.deepEqual(
        await order.amounts(),
        ['210.00'],
        'a week billed under a plan ID now used for a fee must never be billed again under another plan',
      );
      assert.match(
        pressed,
        /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under rate plan “service-week”.*“service-week-2”/u,
      );
      const fresh = await w.order('Lock Clinic', { ends: null });
      assert.equal(await w.generate(fresh.recordId), 'succeeded');
      assert.deepEqual(await fresh.amounts(), ['210.00']);
    });
  },
);
