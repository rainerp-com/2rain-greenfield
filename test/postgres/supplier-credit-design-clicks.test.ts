// postgres-suite: postgres-421 (estimate 178 s)
/**
 * SUPPLIER-CREDIT-1: on the shipped starter the owner clicks "Goods can go back to
 * the supplier" on Customize, reads what it does and who will hold the new
 * right, and saves it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPILE_WAIT } from '../helpers/owner-clicks.js';
import { openBuilder } from '../helpers/owner-clicks-designs.js';
import { clickFirstLocation } from '../helpers/owner-clicks-journey.js';
import { setStaffPart } from '../helpers/staff-parts.js';
import { withCreditShop } from '../helpers/supplier-credit-clicks.js';
import { NAMES } from '../helpers/supplier-credit-design.js';

test('an owner lets goods go back to the supplier, by clicking on Customize', async (t) => {
  await withCreditShop(
    t,
    async ({ f, o }) => {
      await clickFirstLocation(o);
      // BATCH-267: a stock part; said in words until it is opened by name.
      await openBuilder(o);
      await o.reveal('Add to Goods receipts');
      assert.match(
        await o.text(),
        /Goods can go back to the supplier: not possible\. It decides about stock, so it is not open here yet\./u,
      );
      assert.equal(await o.form('Preview goods back').count(), 0);
      await setStaffPart(f, 'open-kinds', 'goodsBack');
      await openBuilder(o);
      await o.reveal('Add to Goods receipts');
      const form = () => o.form('Preview goods back');
      await o.fill('Record of goods sent back', NAMES.sent, form());
      await o.fill('Record of goods taken in again', NAMES.again, form());
      await o.press('Preview goods back');
      const shown = await o.text();
      for (const sentence of [
        /Confirming it takes the goods out of stock at the cost they were received at\./u,
        /Goods the supplier has not billed: the bill to come covers only what stays\. Goods the supplier has billed wait as Returned, credit expected until the supplier’s credit is entered/u,
        /The rights to confirm Send goods back and Take goods in again are given by name only\. The owner holds them\. A role that holds every permission does not get them until you give them to it by name\./u,
        /an administrator must enable both actions once with “Choose the accounts of stock \(set up stock accounting\)”/u,
      ])
        assert.match(shown, sentence);
      await o.press('Save draft', COMPILE_WAIT);
      assert.match(await o.text(), /Draft saved for review/u);
    },
    'starter',
  );
});
