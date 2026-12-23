// postgres-suite: postgres-270 (estimate 170 s)
/**
 * RETURN-CREDIT-1, clicked by the signed-in owner alone: 7 are sold at 36.00
 * each and billed, 2 come back, and the button on the return makes the credit
 * note, filled in: 2 for 72.00. Nothing is credited until the owner issues it.
 * Then the customer owes 252.00 - 72.00 = 180.00, on the page and in the books.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import { ownList } from '../helpers/owner-clicks-starter.js';
import {
  buy,
  CREDIT_NOTES,
  issueDraftInvoice,
  move,
  newItem,
  newParty,
  putBack,
  sell,
  setUpCompany,
  ship,
  trialBalance,
  withPutBackShop,
} from '../helpers/put-back-clicks.js';

const ITEM = 'Seal kit';
const LABEL = 'Draft a credit for what came back';

test('sell 7, bill, 2 come back, draft the credit, issue it: the customer owes the right amount', async (t) => {
  await withPutBackShop(
    t,
    async ({ f, o, mark }) => {
      await setUpCompany(o);
      await newItem(o, 'PART-AX19', ITEM);
      await newParty(o, 'S-01', 'Supplier A');
      await newParty(o, 'C-01', 'Customer A');
      await buy(o, { name: 'Lot 1', item: ITEM, quantity: '7', cost: '10' });
      const order = await sell(o, {
        name: 'Order 1',
        item: ITEM,
        quantity: '7',
        price: '36',
      });
      const { slip } = await ship(o, order, 'Order 1');
      await o.visit(order);
      assert.ok(
        !(await o.text()).includes(LABEL),
        'a credit is offered before anything came back',
      );
      await o.press('Bill lines');
      await o.press('Review Bill lines');
      await o.press('Confirm Bill lines');
      await issueDraftInvoice(o);
      mark('sold, shipped and billed');

      await putBack(o, slip, {
        [`Line 1 · ${ITEM} · 7 EA still out`]: '2',
        'Send them again?': 'No, they are no longer owed',
      });
      // The confirmed return is on screen; its page has the button.
      const back = o.address();
      assert.match(
        await o.text(),
        /Credit for what came back.*Nothing is credited until a person issues it\..*This covers everything that came back of Order 1\./u,
      );
      mark('two came back');

      await o.press(LABEL);
      await o.press('Review ' + LABEL);
      const reviewed = await o.text();
      assert.match(
        reviewed,
        /Confirm makes one draft credit note, for INV-0*1\. Nothing is issued, refunded or used\./u,
      );
      assert.match(reviewed, /2 EA of Seal kit came back/u);
      assert.match(reviewed, /CAD 72\.00/u);
      const before = await netByRole(f);
      await o.press('Confirm ' + LABEL);
      assert.match(
        await o.text(),
        /Made a draft credit note for INV-0*1 \(CAD 72\.00\)\. Read it, then issue it\./u,
      );
      assert.deepEqual(
        await netByRole(f),
        before,
        'the draft posted something',
      );
      mark('drafted');

      // Asked again, the page names the open draft and has no button.
      for (const page of [back, order]) {
        await o.visit(page);
        const text = await o.text();
        assert.match(
          text,
          /INV-0*1 has an open draft credit already: “Goods back on Order 1”/u,
        );
        assert.ok(!text.includes('makes the credit note as a draft'));
      }

      await ownList(o, CREDIT_NOTES);
      await o.openRow('Goods back on Order 1', 'Draft');
      await move(o, 'Issue');
      await o.visit(order);
      assert.match(
        await o.text(),
        /Line 1: 2 of 2 that came back are on a credit note already\./u,
      );
      mark('issued');

      assert.deepEqual(await trialBalance(o), [
        ['1100', 'Accounts receivable', '180.00', '0.00'],
        ['1200', 'Inventory', '20.00', '0.00'],
        ['2400', 'Accrued liabilities', '0.00', '70.00'],
        ['4000', 'Revenue', '0.00', '180.00'],
        ['5000', 'Cost of sales', '50.00', '0.00'],
      ]);
      await ownList(o, 'Customer invoices');
      await o.openRow('Customer A', 'Partially settled');
      assert.match(await o.text(), /180\.00/u);
      mark('the customer owes 180.00');
    },
    { credit: true },
  );
});
