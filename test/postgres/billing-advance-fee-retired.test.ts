// postgres-suite: postgres-197 (estimate 220 s)
/**
 * BILLING-FOLLOWUPS-1 round 3 (review N1) on PostgreSQL: time billed when a
 * week is over beside a weekly fee billed when it begins. The fee is always
 * ahead, so its last charge covers weeks whose time was never drafted yet.
 * After the fee rule is retired the time goes on, because one press drafted
 * both. Where nothing stored shows they stood side by side the time is
 * refused, and the sentence says that voiding takes the fee back too.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { civil } from '../helpers/billing-drafts-world.js';
import {
  addTime,
  addWeeklyFee,
  bind,
  orderField,
  recordTypes,
  withRollbackWorld,
} from '../helpers/billing-rollback-world.js';

const TIME = 'service-day';
const FEE = 'weekly-visit';

test(
  'BILLING-FOLLOWUPS-1 N1: time beside a weekly fee billed in advance goes on after the fee rule is retired',
  { timeout: 1_200_000 },
  async () => {
    await withRollbackWorld('billing-advance-fee-retired', async (w) => {
      await w.ship([
        ...recordTypes,
        addTime(TIME, { schedule: { kind: 'fixedDays', days: 7 } }),
        bind(TIME),
      ]);
      await w.ship([
        addWeeklyFee(
          FEE,
          'weekly-price',
          {},
          {
            fixedFeeDuringPause: 'continue',
          },
        ),
        bind(FEE, {
          name: 'visit',
          timing: {
            'weekly-price': {
              when: 'advance',
              earlyEnd: 'keepPaidPeriod',
            },
          },
        }),
      ]);
      await w.publish(TIME, { daily: '30' });
      await w.publish(FEE, { fee: '25' }, 'visit');
      // Two finished weeks and a third begun: one press drafts the first
      // week's time and all three fees.
      const order = await w.order('Pier Clinic', { starts: -16, ends: null });
      assert.equal(await w.generate(order.recordId), 'succeeded');
      assert.deepEqual(await order.amounts(), [
        '25.00',
        '25.00',
        '25.00',
        '210.00',
      ]);
      const first = (await w.linesOf(order.client))[0]!.invoice;
      assert.equal(await w.issue(order.client, first, '285.00'), 'succeeded');
      // Begun three days ago: its fee alone is due, no time yet.
      const alone = await w.order('Quay Clinic', { starts: -3, ends: null });
      assert.equal(await w.generate(alone.recordId), 'succeeded');
      assert.deepEqual(await alone.amounts(), ['25.00']);
      const feeOnly = (await w.linesOf(alone.client))[0]!.invoice;
      assert.equal(await w.issue(alone.client, feeOnly, '25.00'), 'succeeded');

      await w.rollback();
      const soFar = await w.chargeSoFar(order.recordId);
      assert.equal(
        await w.generate(order.recordId),
        'succeeded',
        'time beside a fee billed in advance must go on after the fee is retired',
      );
      assert.equal(await w.generate(order.recordId), 'succeeded');
      assert.deepEqual(await order.amounts(), [
        '25.00',
        '25.00',
        '25.00',
        '210.00',
        '210.00',
      ]);
      assert.equal(soFar.status, 'charge', JSON.stringify(soFar));

      await w.edit(alone.recordId, {
        [orderField('ends_at')]: civil(-1, true),
      });
      assert.match(
        await w.generate(alone.recordId),
        /billing\.coverageUnknown: .*CAD 25\.00.*Void the invoice that carries that charge \(take any payment or credit off it first\).*takes back every charge on it; one whose billing rule is gone is not billed again until its rule is back\./u,
        'a person must be told that voiding takes the fee back too',
      );
      assert.equal(await w.voidInvoice(feeOnly), 'succeeded');
      assert.equal(await w.generate(alone.recordId), 'succeeded');
      assert.deepEqual(await alone.amounts(), ['25.00', '60.00']);
    });
  },
);
