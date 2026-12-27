// postgres-suite: postgres-730 (estimate 420 s)
/**
 * STARTER-2: a company that has every step of the starter buys, sells, bills,
 * takes back and credits on them, by clicking. Every figure is worked out by
 * hand. Split from `starter-complete`, which takes the steps (BATCH-277).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { installableRelease } from '../helpers/combined-business.js';
import { company, takeAll } from '../helpers/starter-rounds.js';
import {
  act,
  billAndPay,
  bringBack,
  buy,
  DISTRIBUTOR as w,
  draftOrder,
  invoiceAndCollect,
  openRecord,
  receive,
  setUpCompany,
  ship,
  shownBooks,
  stockBooks,
  stockOperations,
} from '../helpers/starter-trade.js';
import { withStarterWorld } from '../helpers/starter-world.js';

const shop = company(DISTRIBUTION_STARTER);
takeAll(shop);
const compiled = installableRelease(
  shop.changes.map(({ change }) => change as CustomizationPatch),
);

test('a company with the whole starter trades on it', async (t) => {
  await withStarterWorld(
    'starter-complete-shop',
    async (world) => {
      const { pool } = world;
      const { o } = await world.person('manager');
      await o.home();
      await setUpCompany(o, '100');
      await stockBooks(pool, world.principal, stockOperations(w));

      // 20 at 2.50 in two receipts of 12 and 8; billed 50.00 and paid.
      await buy(o, w, 'Purchase 1', '20', '50');
      await receive(o, w, 'Purchase 1', 'Delivery 1', '12');
      await receive(o, w, 'Purchase 1', 'Delivery 2', '8');
      await billAndPay(
        o,
        w,
        'Purchase 1',
        [
          { receipt: 'Delivery 1', quantity: '12', amount: '30' },
          { receipt: 'Delivery 2', quantity: '8', amount: '20' },
        ],
        '50.00',
      );

      // 6 at the list price hold 6; 16 hold the 14 left and say 2 short.
      await draftOrder(o, w, 'Sale 1', 'Customer A', '6', '60');
      assert.match(await o.text(), /10\.00 CAD Price \(CAD\) of Product/u);
      assert.match(
        await act(o, 'Open'),
        /Line 1 · Seal kit: 6 EA here and held for this record\./u,
      );
      await draftOrder(o, w, 'Sale 2', 'Customer A', '16', '160');
      assert.match(
        await act(o, 'Open'),
        /Line 1 · Seal kit: 14 EA here and held for this record\. .*Line 1 · Seal kit: 2 EA still to order\./u,
      );

      await ship(o, w, 'Sale 1');
      await invoiceAndCollect(o, w, 'Sale 1', 'Customer A', '60.00');
      assert.match(
        await openRecord(o, w.orders, 'Sale 1'),
        /Billed so far 60\.00 CAD.*Order total 60\.00 CAD Not billed 0\.00 CAD/u,
      );
      await bringBack(o, w, 'Sale 1', '6', '1', '10.00');
      assert.match(
        await openRecord(o, w.orders, 'Sale 1'),
        /Billed so far 50\.00 CAD.*1 of 1 that came back is on a credit note already/u,
      );

      // A limit of 100.00 and 160.00 on order: stopped.
      await draftOrder(o, w, 'Sale 3', 'Customer B', '16', '160');
      await o.press('Open');
      assert.match(
        await o.text(),
        /Open is not possible now\. Sale 3 goes over the credit limit of Customer B\..*together CAD 160\.00\. The limit is CAD 100\.00, so CAD 60\.00 is over\./u,
      );
      await o.press('Back to record');
      assert.match(await o.text(), /Sale 3 is Draft/u);

      const books = await shownBooks(o);
      assert.equal(books.onHand, '15');
      assert.equal(books.value, 'CAD 37.50');
      assert.equal(books.average, 'CAD 2.5');
      assert.deepEqual(books.accounts, [
        ['1000', '0.00', '50.00'],
        ['1050', '60.00', '0.00'],
        ['1100', '0.00', '10.00'],
        ['1200', '37.50', '0.00'],
        ['4000', '0.00', '50.00'],
        ['5000', '12.50', '0.00'],
      ]);
      assert.deepEqual(books.whole, [
        ['CAD', '110.00', '110.00', '0.00', 'Balanced'],
      ]);

      // Today counts the company's own records.
      await o.home();
      assert.match(
        await o.text(),
        /Open: Sales orders 2 Open: Purchase orders 1 Unpaid: Customer invoices 0/u,
      );
      const { rows } = await pool.query<{ size: string }>(
        'SELECT pg_database_size(current_database())::text AS size',
      );
      t.diagnostic('database bytes at the end: ' + rows[0]!.size);
      o.assertClean('on the company the starter made');
    },
    compiled,
  );
});
