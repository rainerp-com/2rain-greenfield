// postgres-suite: postgres-851 (estimate 300 s)
/**
 * BILL-FIRST-1 on PostgreSQL: the supplier's paper is booked in one press. The
 * order, the arrival on the day the goods came, and the supplier's bill all
 * stand, with both entries, or nothing does.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billFirstDesign,
  bookIt,
  id,
  R,
} from '../helpers/bill-first-design.js';
import { ago, dayOf, withBillFirst } from '../helpers/bill-first-world.js';

const press = id('operation', `${R.paper}_action_book_it`);

test('BILL-FIRST-1: the paper that came first, in one press', async (t) => {
  await withBillFirst(
    'bill-first-chain',
    bookIt(billFirstDesign()),
    async (w) => {
      await w.books.enable(w.operation.receive);
      const checked = async (sku: string, more = {}) => {
        const paper = await w.paper(await w.item(sku), more);
        await w.move(R.paper, paper, 'check');
        return paper;
      };

      await t.test('order, arrival, bill and both entries', async () => {
        const paper = await checked('REED');
        const looked = await w.look(paper, press);
        console.log(
          JSON.stringify(looked, null, 1).slice(0, 9000),
          (looked.review as { stopped?: unknown }).stopped,
          looked.review.actionLines
            ?.map((l) => (l as { refusal?: unknown }).refusal)
            .filter(Boolean),
        );
        assert.ok(looked.grant);
        const done = await w.say(looked, press);
        assert.equal(done.outcome, 'succeeded');
        assert.deepEqual(await w.journal(), [
          `${dayOf(ago(5))}: inventory_asset 12000, accrued_liability -12000`,
          `${dayOf(ago(1))}: accrued_liability 12000, payable -12000`,
        ]);
        await w.agree('in one press');
      });
    },
  );
});
