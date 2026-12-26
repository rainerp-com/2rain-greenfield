// postgres-suite: postgres-687 (estimate 960 s)
/**
 * STARTER-2, the whole way by clicking: a company nothing is entered in takes
 * every step of the starter on the Customize page, then buys, sells, bills,
 * takes back and credits on what it made. Every figure is worked out by hand.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  said,
  shownSteps,
  starterForm,
  takeRound,
  type StarterRound,
} from '../helpers/starter-complete-clicks.js';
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

test('a blank company takes the whole starter and trades on it', async (t) => {
  await withStarterWorld('starter-complete', async (world) => {
    const { app, pool } = world;
    const { o, page } = await world.person('manager');
    const drafts = async () =>
      (
        await pool.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM platform.customization_patches',
        )
      ).rows[0]!.n;

    const opened = Date.now();
    await page.goto(`${app.baseUrl}/?customize`);
    assert.equal(
      await starterForm(page).locator('input[name="step:hold-stock"]').count(),
      0,
      'a step is offered before the records it names',
    );
    const rounds: StarterRound[] = [];
    const words: string[] = [];
    for (;;) {
      const round = await takeRound(page, app.baseUrl, (review, steps) => {
        words.push(review);
        if (steps.length > 1)
          assert.match(review, /One approval is for all of them\./u);
      });
      if (!round) break;
      rounds.push(round);
      assert.equal(await drafts(), String(rounds.length));
    }
    const seconds = Math.round((Date.now() - opened) / 1000);
    t.diagnostic(
      `from opening the starter to the last step live: ${String(seconds)} s; ${JSON.stringify(rounds)}`,
    );
    assert.equal(rounds.length, 5, JSON.stringify(rounds));
    const steps = await shownSteps(page);
    assert.equal(Object.keys(steps).length, 21);
    assert.deepEqual([...new Set(Object.values(steps))], ['live']);
    assert.match(await said(page), /Every step is live\./u);
    // Every step was read in words before the one approval that carried it.
    for (const said of [
      /holds what is there for its lines, the oldest first/u,
      /starts as the item’s own price in Canadian dollars/u,
      /goes back to a draft, and only after somebody who may approve it says yes/u,
      /is refused when the customer’s unpaid invoices/u,
    ])
      assert.ok(
        words.some((review) => said.test(review)),
        String(said),
      );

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
  });
});
