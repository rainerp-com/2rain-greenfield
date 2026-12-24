// postgres-suite: postgres-174 (estimate 280 s)
/**
 * BILLING-FOLLOWUPS-1 round 2 (review B1) on PostgreSQL, by the exact steps
 * of the review: two weeks invoiced by the day; the daily rule replaced by a
 * flat weekly one; the first week voided and billed flat; the daily rule put
 * back, as the refusal itself offers. Week one must never be billed again.
 * Each refusal's way out is followed and must work.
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
const daily = [
  addTime(DAILY, { schedule: { kind: 'fixedDays', days: 7 } }),
  bind(DAILY),
];
const flat = [addWeeklyFee(FLAT), bind(FLAT)];

test(
  'BILLING-FOLLOWUPS-1 B1: a first week voided and billed flat is never billed again by the day when the daily rule returns',
  { timeout: 1_200_000 },
  async () => {
    await withRollbackWorld('billing-first-week-voided', async (w) => {
      await w.ship([...recordTypes, addTime('listed-only')]);
      await w.ship(daily);
      await w.publish(DAILY, { daily: '30' });
      // Open-ended, started sixteen days ago: two finished weeks.
      const order = await w.order('Pier Clinic', { starts: -16, ends: null });
      /** The invoice of the line a press has just drafted. */
      const known = new Set<string>();
      const drafted = async () => {
        const fresh = (await w.linesOf(order.client)).filter(
          (l) => !known.has(l.invoice),
        );
        assert.equal(fresh.length, 1, JSON.stringify(fresh));
        known.add(fresh[0]!.invoice);
        return fresh[0]!.invoice;
      };
      const invoices: string[] = [];
      for (let week = 0; week < 2; week += 1) {
        assert.equal(await w.generate(order.recordId), 'succeeded');
        const invoice = await drafted();
        assert.equal(
          await w.issue(order.client, invoice, '210.00'),
          'succeeded',
        );
        invoices.push(invoice);
      }
      /** What stands on invoices that are not voided. */
      const voided = new Set<string>();
      const standing = async () =>
        (await w.linesOf(order.client))
          .filter((l) => !voided.has(l.invoice))
          .map((l) => l.amount);
      const voidIt = async (invoice: string) => {
        assert.equal(await w.voidInvoice(invoice), 'succeeded');
        voided.add(invoice);
      };
      // Another order, its first week only drafted by the day.
      const stale = await w.order('Quay Clinic', { ends: null });
      assert.equal(await w.generate(stale.recordId), 'succeeded');

      await w.rollback();
      await w.ship(flat);
      await w.publish(FLAT, { fee: '180' });

      // The preview and the charge so far refuse what Generate refuses.
      const refused = await w.generate(order.recordId);
      assert.match(
        refused,
        /billing\.coverageUnknown: Nothing was drafted\. .*“daily-price”.*“flat-price”.*Void the invoice/u,
      );
      const preview = await w.preview(order.recordId);
      assert.equal(
        preview?.kind,
        'refused',
        `the preview must not offer a week Generate refuses: ${JSON.stringify(preview)}`,
      );
      const soFar = await w.chargeSoFar(order.recordId);
      assert.equal(
        soFar.status,
        'refused',
        `the charge so far must not count a week already invoiced: ${JSON.stringify(soFar)}`,
      );

      // The first way out: void the first week, bill it flat.
      await voidIt(invoices[0]!);
      assert.equal(await w.generate(order.recordId), 'succeeded');
      const flatWeek = await drafted();
      assert.deepEqual(await standing(), ['180.00', '210.00']);
      assert.equal(
        await w.issue(order.client, flatWeek, '180.00'),
        'succeeded',
      );
      const second = await w.generate(order.recordId);
      assert.match(second, /billing\.coverageUnknown: .*“daily-price”/u);
      assert.deepEqual(await standing(), ['180.00', '210.00']);

      // A draft whose record changed can be neither issued nor voided.
      await w.edit(stale.recordId, {
        [orderField('ends_at')]: civil(-1, true),
      });
      const held = await w.generate(stale.recordId);
      assert.match(held, /billing\.coverageUnknown/u);
      assert.deepEqual(await stale.amounts(), ['210.00']);

      // The second way out the refusal offers: the daily rule again.
      await w.rollback();
      await w.ship(daily);
      const again = await w.generate(order.recordId);
      assert.deepEqual(
        await standing(),
        ['180.00', '210.00'],
        'a first week billed flat must never be billed again by the day',
      );
      assert.match(
        again,
        /billing\.coverageUnknown: Nothing was drafted\. .*already billed CAD 180\.00 .*“flat-price”.*“daily-price”.*Void the invoice/u,
      );
      assert.equal((await w.preview(order.recordId))?.kind, 'refused');
      assert.equal((await w.chargeSoFar(order.recordId)).status, 'refused');
      // Its way out works: the flat week voided, the week is billed by the day.
      await voidIt(flatWeek);
      assert.equal(await w.generate(order.recordId), 'succeeded');
      await drafted();
      assert.deepEqual(await standing(), ['210.00', '210.00']);
      assert.equal(await w.generate(order.recordId), 'succeeded');
      assert.deepEqual(await standing(), ['210.00', '210.00']);
      assert.deepEqual(
        await w.daysCharged(order.recordId),
        [
          { cents: '21000', days: [[0, 7]] },
          { cents: '21000', days: [[7, 14]] },
        ],
        'each line must be kept with the days its amount is for',
      );
      // So does the changed draft's: its days are drafted once, and can go out.
      assert.equal(await w.generate(stale.recordId), 'succeeded');
      assert.equal(await w.generate(stale.recordId), 'succeeded');
      assert.deepEqual(await stale.amounts(), ['60.00', '210.00']);
      assert.doesNotMatch(
        held,
        /[Ii]ssue|[Vv]oid/u,
        'a way out that cannot work must not be offered',
      );
      assert.match(held, /Put the earlier billing rules back/u);
    });
  },
);
