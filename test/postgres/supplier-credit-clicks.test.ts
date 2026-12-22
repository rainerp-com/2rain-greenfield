// postgres-suite: postgres-221 (estimate 200 s)
/**
 * SUPPLIER-CREDIT-1, clicked by the owner alone. 10 are bought at 5.00 and
 * billed; 4 go back; the supplier credits 18.00. After every step the stock, its
 * value, the order's open quantity and the trial balance are read on the
 * product's own pages.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bill,
  buy,
  draftCredit,
  move,
  newItem,
  newSupplier,
  sendBack,
  setUpBooks,
  stockOf,
  trialBalance,
  withCreditShop,
} from '../helpers/supplier-credit-clicks.js';

test('goods a supplier already billed go back and the credit clears them, by clicking', async (t) => {
  await withCreditShop(t, async ({ o, mark }) => {
    await setUpBooks(o);
    mark('books');
    await newItem(o, 'KIT-1', 'Seal kit');
    await newSupplier(o, 'S-01', 'Supplier A');
    const supplier = o.address();
    const lot = {
      name: 'Lot one',
      item: 'Seal kit',
      quantity: '10',
      cost: '5',
      amount: '50.00',
    };
    const { order, receipt } = await buy(o, lot);
    const billed = await bill(o, lot, { quantity: '10', amount: '50.00' });
    mark('bought and billed');
    const back = await sendBack(o, receipt, 'Return one', '4');
    t.diagnostic(back.review.summary);
    for (const at of [back.address, receipt, order, supplier, billed]) {
      await o.visit(at);
      t.diagnostic((await o.text()).slice(-2500));
    }
    t.diagnostic(JSON.stringify(await stockOf(o, 'Seal kit')));
    t.diagnostic(JSON.stringify(await trialBalance(o)));
    mark('sent back');
    await draftCredit(o, {
      name: 'Credit one',
      goods: 'Return one',
      line: 'Goods of Lot one',
      quantity: '4',
      amount: '18.00',
    });
    const issued = await move(o, 'Issue');
    t.diagnostic(issued.summary);
    assert.deepEqual(issued.rows, []);
    t.diagnostic(JSON.stringify(await trialBalance(o)));
  });
});
