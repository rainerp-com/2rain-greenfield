// postgres-suite: postgres-443 (estimate 200 s)
/**
 * SUPPLIER-CREDIT-1: once goods can go back, the owner clicks "New credit note"
 * against "The goods sent back" on Customize, reads what a credit books and
 * refuses, and saves it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPILE_WAIT } from '../helpers/owner-clicks.js';
import { openBuilder } from '../helpers/owner-clicks-designs.js';
import { clickFirstLocation } from '../helpers/owner-clicks-journey.js';
import { withCreditShop } from '../helpers/supplier-credit-clicks.js';
import { NAMES } from '../helpers/supplier-credit-design.js';

test('an owner designs the credit for goods sent back, by clicking on Customize', async (t) => {
  await withCreditShop(
    t,
    async ({ o }) => {
      await clickFirstLocation(o);
      await openBuilder(o);
      await o.reveal('New credit note');
      const form = () => o.form('Preview credit note');
      await o.fill('Credit record name', NAMES.credit, form());
      await o.fill(
        'Apply the credit to',
        'From supplier · Supplier bills · Party',
        form(),
      );
      await o.fill(
        'Account the credit goes against',
        'The goods sent back',
        form(),
      );
      await o.fill('Credit number prefix', 'SC', form());
      await o.fill('Credit application record name', NAMES.use, form());
      await o.press('Preview credit note');
      assert.match(
        await o.text(),
        /Each credit names one return, and each of its lines one line of that return.*goes to Price difference, an account the company must have\. Never more is credited than went back\. A credit with sales tax is not possible\./u,
      );
      await o.press('Save draft', COMPILE_WAIT);
      assert.match(await o.text(), /Draft saved for review/u);
    },
    'goodsBack',
  );
});
