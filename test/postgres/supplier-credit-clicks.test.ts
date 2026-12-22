// postgres-suite: postgres-221 (estimate 175 s)
/**
 * SUPPLIER-CREDIT-1, clicked by the owner alone. 10 are bought at 5.00 and
 * billed; 4 go back; the supplier credits 18.00. After every step the stock, its
 * value, the order's open quantity and the trial balance are read on the
 * product's own pages, and the waiting goods on each page that shows them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bill,
  buy,
  creditsWaiting,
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
    await o.sidebar('Customers and suppliers');
    await o.open('Supplier A');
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
    assert.match(
      back.review.summary,
      /Send back 4 of 10 at the cost they were received at, CAD 20\.00\..*The supplier has billed these goods, so they wait as "Returned, credit expected"; this creates no credit\..*In stock after this: Seal kit \(KIT-1\): 6, worth CAD 30\.00, on average CAD 5 each\./u,
    );
    assert.deepEqual(await stockOf(o, 'Seal kit'), {
      onHand: '6',
      onOrder: '4',
      value: 'CAD 30.00',
    });
    assert.deepEqual(await trialBalance(o), [
      ['1200', 'Inventory', '30.00', '0.00'],
      ['2000', 'Accounts payable', '0.00', '50.00'],
      ['2400', 'Accrued liabilities', '20.00', '0.00'],
    ]);
    const pages = [back.address, receipt, order, supplier];
    for (const page of pages)
      assert.deepEqual(
        await creditsWaiting(o, page),
        [['Return one', '4 EA', '4 EA', 'CAD 20.00']],
        page,
      );
    // The bill stays as it was issued: it had billed what went back.
    await o.visit(billed);
    assert.doesNotMatch(await o.text(), /not to be billed|above/u);
    mark('sent back');

    const credit = await draftCredit(o, {
      name: 'Credit one',
      goods: 'Return one',
      line: 'Goods of Lot one',
      quantity: '4',
      amount: '18.00',
    });
    const issued = await move(o, 'Issue');
    assert.match(
      issued.summary,
      /Credits 4 of 4 sent back, booked at CAD 20\.00\. The supplier credits CAD 2\.00 less; that goes to Price difference\./u,
    );
    assert.deepEqual(issued.rows, [
      ['2000 Accounts payable', 'payable', '', '18.00', ''],
      ['2400 Accrued liabilities', 'accrued liability', '', '', '20.00'],
      ['5100 Price difference', 'purchase price variance', '', '2.00', ''],
    ]);
    // Stock 30.00, payable 32.00, Price difference 2.00, clearing nothing.
    const books = await trialBalance(o);
    assert.deepEqual(
      books.filter((row) => row[2] !== row[3]),
      [
        ['1200', 'Inventory', '30.00', '0.00'],
        ['2000', 'Accounts payable', '0.00', '32.00'],
        ['5100', 'Price difference', '2.00', '0.00'],
      ],
    );
    assert.equal((await stockOf(o, 'Seal kit')).value, 'CAD 30.00');
    for (const page of pages)
      assert.equal(await creditsWaiting(o, page), undefined, page);
    await o.visit(credit);
    await o.reveal('More details');
    assert.match(await o.text(), /Return one/u, 'the credit names the return');
  });
});
