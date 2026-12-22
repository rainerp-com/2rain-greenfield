// postgres-suite: postgres-231 (estimate 220 s)
/**
 * BILLING-FOLLOWUPS-1 round 2 (review B2) on PostgreSQL: time and a WEEKLY
 * fee drafted side by side, the fee rule rolled back, the record edited. The
 * time goes on: its own withdrawn draft line shows it stood beside the fee.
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
  'BILLING-FOLLOWUPS-1 B2: time drafted beside a weekly fee goes on after the fee rule is rolled back',
  { timeout: 1_200_000 },
  async () => {
    await withRollbackWorld('billing-weekly-fee-rolled-back', async (w) => {
      await w.ship([
        ...recordTypes,
        addTime(TIME, { schedule: { kind: 'fixedDays', days: 7 } }),
        bind(TIME),
      ]);
      await w.ship([addWeeklyFee(FEE), bind(FEE, { name: 'visit' })]);
      await w.publish(TIME, { daily: '30' });
      await w.publish(FEE, { fee: '25' }, 'visit');
      const order = await w.order('Quay Clinic');
      assert.equal(await w.generate(order.recordId), 'succeeded');
      assert.deepEqual(await order.amounts(), ['25.00', '210.00']);
      const old = (await w.linesOf(order.client))[0]!.invoice;

      await w.rollback();
      await w.edit(order.recordId, {
        [orderField('name')]: 'Call-out, second visit',
      });
      const soFar = await w.chargeSoFar(order.recordId);
      assert.equal(
        await w.generate(order.recordId),
        'succeeded',
        'time that stood beside a weekly fee must go on after the fee is gone',
      );
      const lines = await w.linesOf(order.client);
      assert.deepEqual(
        lines.map((l) => [l.amount, l.invoice === old]),
        [
          ['25.00', true],
          ['210.00', false],
        ],
      );
      assert.equal(soFar.status, 'charge', JSON.stringify(soFar));
      assert.equal(
        await w.issue(order.client, lines[1]!.invoice, '210.00'),
        'succeeded',
      );
      // Two days more: they are billed, no day twice.
      await w.edit(order.recordId, {
        [orderField('ends_at')]: civil(-1, true),
      });
      assert.equal(await w.generate(order.recordId), 'succeeded');
      assert.equal(await w.generate(order.recordId), 'succeeded');
      assert.deepEqual(await order.amounts(), ['25.00', '60.00', '210.00']);
    });
  },
);
