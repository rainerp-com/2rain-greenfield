// postgres-suite: postgres-851 (estimate 300 s)
/**
 * BILL-FIRST-1 on PostgreSQL: the supplier's paper is booked in one press. The
 * order, the arrival on the day the goods came with its entry, and the drafted
 * bill all stand, or nothing does. The bill's own button then issues it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BOOK_IT,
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
    bookIt(billFirstDesign(), BOOK_IT.slice(0, -1)),
    async (w) => {
      await w.books.enable(w.operation.receive);
      const checked = async (sku: string, more = {}) => {
        const paper = await w.paper(await w.item(sku), more);
        await w.move(R.paper, paper, 'check');
        return paper;
      };

      await t.test('order, arrival and the drafted bill', async () => {
        const paper = await checked('REED');
        const drafts = await w.all(R.bill);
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
        ]);
        const [bill, ...more] = (await w.all(R.bill)).filter(
          (one) => !drafts.includes(one),
        );
        assert.deepEqual(more, []);
        await w.confirm(bill!, w.operation.issue);
        assert.deepEqual(await w.journal(), [
          `${dayOf(ago(5))}: inventory_asset 12000, accrued_liability -12000`,
          `${dayOf(ago(1))}: accrued_liability 12000, payable -12000`,
        ]);
        await w.agree('in one press');
      });
    },
  );
});
