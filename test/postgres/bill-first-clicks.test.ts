// postgres-suite: postgres-757 (estimate 300 s)
/**
 * BILL-FIRST-1, clicked by the owner alone, in a business in which nothing has
 * the name it was built under (`starter-reeds`): 10 bundles at 12.00 came four
 * days ago without an order; the grower's letter over 120.00 is entered today.
 * One press, one review, one yes: the order, the arrival and the bill stand. The
 * same letter is not taken a second time. Another letter goes without an order.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { OwnerClicks } from '../helpers/owner-clicks.js';
import { ownList } from '../helpers/owner-clicks-starter.js';
import { waysOfBuying } from '../helpers/starter-reeds.js';
import {
  move,
  newItem,
  newSupplier,
  setUpBooks,
  stockOf,
  trialBalance,
  withCreditShop,
} from '../helpers/supplier-credit-clicks.js';
import { dayOf } from '../helpers/supplier-credit-world.js';

const ago = (days: number) => dayOf(new Date(Date.now() - days * 86_400_000));

/** What the grower sent, entered as it is read; its address. */
async function letter(o: OwnerClicks, name: string, number: string) {
  await ownList(o, 'Grower letters');
  await o.press('New');
  await o.fill('Name', name);
  await o.fill('Currency', 'CAD');
  await o.fill('Number', number);
  await o.fill('Dated', ago(0));
  await o.fill('Came on', ago(4));
  await o.choose('Location', 'North', 'North depot');
  await o.choose('Supplier', 'Grower', 'Grower A');
  await o.fill('Line 1 description', 'Reeds of ' + name);
  await o.fill('Line 1 quantity', '10');
  await o.fill('Line 1 unit', 'EA');
  await o.fill('Line 1 unit price', '12');
  await o.fill('Line 1 amount', '120.00');
  await o.choose('Line 1 product', 'Reed', 'Reed bundle');
  await o.choose('Line 1 place', 'North', 'North depot');
  await o.press('Save draft');
  return o.address();
}

test('the paper that came first is booked in one press, by clicking', async (t) => {
  await withCreditShop(
    t,
    async ({ o, mark }) => {
      await setUpBooks(o, [
        'Receive stock (Reed carts)',
        'Receive stock (Reeds brought along)',
      ]);
      mark('books');
      await newItem(o, 'REED-1', 'Reed bundle');
      await newSupplier(o, 'G-01', 'Grower A');

      const first = await letter(o, 'First letter', 'GL-7');
      await move(o, 'Check');
      await o.press('Book it');
      // One review: each record, each movement, each entry, before the yes.
      const review = await o.text();
      for (const said of [
        `set “Received at” on the reed carts it makes\\. It is ${ago(4)}\\.`,
        'do Receive stock on the reed carts it makes: Receive stock at actual cost effective',
        `Total CAD 120\\.00\\. Account map 0\\. Supplier: Grower A \\(G-01\\)\\. Document date: ${ago(0)}`,
        'It pays nothing\\. All of it is done together, or none of it\\.',
      ])
        assert.match(review, new RegExp(said, 'u'));
      assert.doesNotMatch(review, /ustomer|\.\./u);
      const tables = (await o.tables()).map(({ rows }) => rows);
      assert.equal(tables.length, 5, 'three records, goods, the bill’s entry');
      assert.deepEqual(tables[4], [
        ['2400 Accrued liabilities', 'accrued liability', '', '120.00', ''],
        ['2000 Accounts payable', 'payable', '', '', '120.00'],
      ]);
      await o.press('Confirm Book it');
      assert.match(await o.text(), /Book it complete\./u);
      assert.deepEqual(await trialBalance(o), [
        ['1200', 'Inventory', '120.00', '0.00'],
        ['2000', 'Accounts payable', '0.00', '120.00'],
      ]);
      assert.deepEqual(await stockOf(o, 'Reed bundle'), {
        onHand: '10',
        onOrder: '0',
        value: 'CAD 120.00',
      });
      await o.visit(first);
      assert.match(
        await o.text(),
        /1\. Void the Grower notes? GN-000001, on its own page, or credit it\. 2\. The goods of the Reed carts? First letter stay moved\./u,
      );
      mark('booked in one press');

      // The same letter, typed again in small letters.
      await letter(o, 'Second letter', 'gl-7');
      await o.press('Check');
      await o.refused(() => o.press('Confirm Check'));
      assert.match(
        await o.text(),
        /Another Grower letters record with this Number and Supplier is Booked already \(First letter\)\. Nothing was changed/u,
      );

      await letter(o, 'Third letter', 'GL-8');
      await move(o, 'Check');
      await o.press('Book without an order');
      assert.match(
        await o.text(),
        new RegExp(
          `It is ${ago(4)}, right after Items? Reed bundle last moved that day\\.`,
          'u',
        ),
      );
      await o.press('Confirm Book without an order');
      assert.match(await o.text(), /Book without an order complete\./u);
      assert.deepEqual(await trialBalance(o), [
        ['1200', 'Inventory', '240.00', '0.00'],
        ['2000', 'Accounts payable', '0.00', '240.00'],
      ]);
      assert.deepEqual(await stockOf(o, 'Reed bundle'), {
        onHand: '20',
        onOrder: '0',
        value: 'CAD 240.00',
      });
      mark('booked without an order');
    },
    undefined,
    waysOfBuying(),
  );
});
