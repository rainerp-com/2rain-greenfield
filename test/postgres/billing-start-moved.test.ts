// postgres-suite: postgres-239 (estimate 240 s)
/**
 * BILLING-FOLLOWUPS-1 round 3 (review B1) on PostgreSQL, by the exact steps of
 * the review: one week invoiced by the day, the record's start corrected to a
 * week later, and the daily rule replaced by a flat weekly one. The daily
 * total has already set that invoice against the week that now comes first, so
 * that week must never be billed again while the invoice stands.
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

const DAILY = 'daily-price';
const FLAT = 'flat-price';

test(
  'BILLING-FOLLOWUPS-1 B1: a week a daily invoice paid for is never billed again at a flat price after the start was corrected',
  { timeout: 1_200_000 },
  async () => {
    await withRollbackWorld('billing-start-moved', async (w) => {
      await w.ship([...recordTypes, addTime('listed-only')]);
      await w.ship([
        addTime(DAILY, { schedule: { kind: 'fixedDays', days: 7 } }),
        bind(DAILY),
      ]);
      await w.publish(DAILY, { daily: '30' });
      /** One finished week invoiced by the day, 210.00. */
      const invoiced = async (name: string) => {
        const order = await w.order(name, { starts: -16, ends: null });
        assert.equal(await w.generate(order.recordId), 'succeeded');
        const [line] = await w.linesOf(order.client);
        assert.equal(
          await w.issue(order.client, line!.invoice, '210.00'),
          'succeeded',
        );
        return { ...order, invoice: line!.invoice };
      };
      const moved = await invoiced('Pier Clinic');
      const pressedOnlyAfter = await invoiced('Quay Clinic');
      for (const { recordId } of [moved, pressedOnlyAfter])
        await w.edit(recordId, { [orderField('starts_at')]: civil(-9, true) });
      // The daily rule sees the first week paid: nothing more is due.
      assert.equal(await w.generate(moved.recordId), 'succeeded');
      assert.deepEqual(await moved.amounts(), ['210.00']);

      await w.rollback();
      await w.ship([addWeeklyFee(FLAT), bind(FLAT)]);
      await w.publish(FLAT, { fee: '180' });

      for (const order of [moved, pressedOnlyAfter]) {
        const refused = await w.generate(order.recordId);
        assert.deepEqual(
          await order.amounts(),
          ['210.00'],
          'a week already paid for must never be billed again after the start moved',
        );
        assert.match(
          refused,
          /billing\.coverageUnknown: Nothing was drafted\. .*already billed CAD 210\.00 .*“daily-price”.*days or the quantity this record bills are no longer those it was billed for.*“flat-price”.*Void the invoice/u,
        );
        assert.equal((await w.preview(order.recordId))?.kind, 'refused');
        const soFar = await w.chargeSoFar(order.recordId);
        assert.equal(
          soFar.status,
          'refused',
          `the charge so far must refuse the same: ${JSON.stringify(soFar)}`,
        );
        // The way out works, and the week is then billed once.
        assert.equal(await w.voidInvoice(order.invoice), 'succeeded');
        assert.equal(await w.generate(order.recordId), 'succeeded');
        assert.equal(await w.generate(order.recordId), 'succeeded');
        assert.deepEqual(
          (await w.linesOf(order.client))
            .filter((l) => l.invoice !== order.invoice)
            .map((l) => l.amount),
          ['180.00'],
        );
      }
    });
  },
);
