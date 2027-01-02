// postgres-suite: postgres-895 (estimate 300 s)
/**
 * STARTER-2: the second trade, a repair shop with a counter, on the same steps
 * under its own names, installed already. It does what the first journey does
 * and the rest: a change with an approval, an order let through over the
 * limit, goods back to the supplier with the credit, an order from the buying
 * list and a paper.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { installableRelease } from '../helpers/combined-business.js';
import { said } from '../helpers/starter-complete-clicks.js';
import { REPAIR_SHOP } from '../helpers/starter-repair-shop.js';
import { company, takeAll } from '../helpers/starter-rounds.js';
import {
  act,
  billAndPay,
  bringBack,
  buy,
  changeWithApproval,
  draftOrder,
  invoiceAndCollect,
  openRecord,
  payBack,
  receive,
  REPAIRS as w,
  sendBackForCredit,
  setUpCompany,
  ship,
  shownBooks,
  stockBooks,
  stockOperations,
} from '../helpers/starter-trade.js';
import { withStarterWorld } from '../helpers/starter-world.js';

const shop = company(REPAIR_SHOP);
takeAll(shop);
const compiled = installableRelease(
  shop.changes.map(({ change }) => change as CustomizationPatch),
);

test('a repair shop works on every step under its own names', async (t) => {
  await withStarterWorld(
    'starter-trades',
    async ({ app, person, pool, principal }) => {
      const manager = await person('manager');
      const { o, page } = manager;
      const counter = await person('buyer');

      await t.test('parts in, two repairs hold what is there', async () => {
        await setUpCompany(o, '100');
        await stockBooks(pool, principal, stockOperations(w));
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
        await draftOrder(o, w, 'Sale 1', 'Customer A', '6', '60');
        assert.match(await act(o, 'Open'), /6 EA here and held/u);
        await draftOrder(o, w, 'Sale 2', 'Customer A', '16', '160');
        assert.match(
          await act(o, 'Open'),
          /14 EA here and held for this record\..*2 EA still to order\./u,
        );
      });

      await t.test(
        'taken, billed, collected, one back with its credit',
        async () => {
          await ship(o, w, 'Sale 1');
          await invoiceAndCollect(o, w, 'Sale 1', 'Customer A', '60.00');
          await bringBack(o, w, 'Sale 1', '6', '1', '10.00');
          // What came back goes to the repair that waits: 15 of its 16.
          assert.match(
            await openRecord(o, w.orders, 'Sale 2'),
            /15 EA here and held for this record\..*1 EA still to order\./u,
          );
        },
      );

      await t.test(
        'a change waits for a yes, lets go and holds again',
        async () => {
          const { draft, opened } = await changeWithApproval(
            counter.o,
            o,
            w,
            'Sale 2',
            '10',
            '100',
          );
          assert.match(draft, /Sale 2 Draft/u);
          assert.doesNotMatch(draft, /held for this record/u);
          assert.match(opened, /10 EA here and held for this record\./u);
          assert.doesNotMatch(opened, /still to order/u);
          const books = await shownBooks(o);
          assert.deepEqual(
            [books.onHand, books.reserved, books.value],
            ['15', '10', 'CAD 37.50'],
          );
        },
      );

      await t.test('a billed repair does not go back to a draft', async () => {
        await openRecord(counter.o, w.orders, 'Sale 1');
        await counter.o.press('Change');
        await counter.o.press('Ask for approval');
        await openRecord(o, w.orders, 'Sale 1');
        await o.fill('Reason', 'Two more');
        await o.press('Approve');
        await counter.o.home();
        await openRecord(counter.o, w.orders, 'Sale 1');
        await counter.o.press('Change');
        await counter.o.press('Confirm Change', 30_000).catch(() => undefined);
        assert.match(
          await said(counter.page),
          /“Change” cannot go ahead: issued .* stands on this record/u,
        );
        await counter.page.goto(app.baseUrl);
      });

      await t.test(
        'over the limit one is let through with a reason',
        async () => {
          await draftOrder(o, w, 'Sale 3', 'Customer B', '16', '160');
          await o.press('Open');
          assert.match(await o.text(), /CAD 60\.00 is over/u);
          await o.press('Back to record');
          await o.press('Edit');
          await o.fill('Reason over the limit', 'Pays on Monday');
          await o.press('Save draft');
          await o.press('Open over the limit');
          assert.match(await o.text(), /is over\. You can still confirm\./u);
          // Whoever loses that right meanwhile cannot confirm it, nor see it.
          const right = async (revoked: string) =>
            assert.ok(
              (
                await pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at=${revoked}
                    WHERE permission_id LIKE '%:permission.custom_repairs_%open_over_the_limit%'`,
                )
              ).rowCount,
              'there is no right of its own',
            );
          const late = await person('manager');
          await openRecord(late.o, w.orders, 'Sale 3');
          await late.o.press('Open over the limit');
          await right('now()');
          await late.o.press('Confirm Open over the limit');
          assert.match(
            await said(late.page),
            /Access denied Current policy does not allow this operation\./u,
            'opened over the limit without the right',
          );
          await late.page.goto(app.baseUrl);
          assert.match(
            await openRecord(late.o, w.orders, 'Sale 3'),
            /Sale 3 Draft/u,
          );
          assert.ok(!(await late.o.buttons()).includes('Open over the limit'));
          await right('NULL');
          await o.press('Confirm Open over the limit');
          // It holds as the ordinary way does: the 5 that nobody holds.
          assert.match(
            await o.text(),
            /Sale 3 Open.*5 EA here and held for this record\..*11 EA still to order\./u,
          );
          await act(o, 'Cancel');
          assert.equal((await shownBooks(o)).reserved, '10', 'let go');
        },
      );

      await t.test('a customer on credit hold opens nothing', async () => {
        const hold = async (action: string) => {
          await o.sidebar('Customers and suppliers');
          await o.open('Customer B');
          const read = await o.inDialog(action);
          await o.inDialog(action);
          return read;
        };
        assert.match(
          await hold('Put on credit hold'),
          /Stops Repairs for this customer, with a limit or without one/u,
        );
        await draftOrder(o, w, 'Sale 4', 'Customer B', '1', '1');
        const held = /The customer of Sale 4 is on credit hold/u;
        await o.press('Open');
        assert.match(await o.text(), held);
        await o.press('Back to record');
        await o.press('Edit');
        await o.fill('Reason over the limit', 'Pays on Monday');
        await o.press('Save draft');
        await o.press('Open over the limit');
        assert.match(await o.text(), held);
        await o.press('Back to record');
        await hold('Release credit hold');
        assert.match(await openRecord(o, w.orders, 'Sale 4'), /Sale 4 Draft/u);
        assert.match(await act(o, 'Open'), /Sale 4 Open/u);
        await act(o, 'Cancel');
      });

      await t.test('two go back to the supplier, with the credit', async () => {
        await sendBackForCredit(o, 'Delivery 1', w, '2', '5');
        const books = await shownBooks(o);
        assert.equal(books.onHand, '13');
        assert.equal(books.value, 'CAD 32.50');
        assert.deepEqual(books.accounts, [
          ['1000', '0.00', '50.00'],
          ['1050', '60.00', '0.00'],
          ['1100', '0.00', '10.00'],
          ['1200', '32.50', '0.00'],
          ['2000', '5.00', '0.00'],
          ['4000', '0.00', '50.00'],
          ['5000', '12.50', '0.00'],
        ]);
        assert.deepEqual(books.whole, [
          ['CAD', '110.00', '110.00', '0.00', 'Balanced'],
        ]);
      });

      await t.test('the credit is paid back, once', async () => {
        const review = await payBack(
          o,
          page,
          'Refund 1',
          'Customer A',
          '10.00',
        );
        assert.match(review, /10\.00/u);
        assert.match(
          await openRecord(o, 'Credit notes', 'Goods back on Sale 1'),
          /Balance 0\.00 CAD/u,
        );
        // Nothing is left on it, so it cannot be paid back again.
        const again = await payBack(
          o,
          page,
          'Refund 2',
          'Customer A',
          '10.00',
          'nothing',
        );
        assert.match(again, /That credit cannot pay this in full now\./u);
        await o.press('Back to record');
        const books = await shownBooks(o);
        assert.deepEqual(books.accounts, [
          ['1000', '0.00', '60.00'],
          ['1050', '60.00', '0.00'],
          ['1200', '32.50', '0.00'],
          ['2000', '5.00', '0.00'],
          ['4000', '0.00', '50.00'],
          ['5000', '12.50', '0.00'],
        ]);
        assert.deepEqual(books.whole, [
          ['CAD', '110.00', '110.00', '0.00', 'Balanced'],
        ]);
      });

      await t.test(
        'the buying list orders into its own parts orders',
        async () => {
          await openRecord(o, w.purchases, 'Purchase 1');
          await act(o, 'Close');
          await o.sidebar('Items');
          await o.open('PART-AX19');
          await o.press('Edit');
          await o.fill('Reorder point', '20');
          await o.press('Save');
          await o.sidebar('What to order');
          await page.getByRole('checkbox', { name: /Seal kit$/u }).check();
          await o.press('Order');
          assert.match(await o.text(), /Last CAD 2\.50 on /u);
          await o.press('Read what will happen');
          const read = await o.text();
          assert.match(read, /Supplier A/u);
          assert.match(read, /Last CAD 2\.50 on /u);
          await o.press(
            await page
              .getByRole('button', { name: /^Confirm: Order, CAD/u })
              .innerText(),
          );
          assert.match(await o.text(), /Done: 1 row/u);
        },
      );

      await t.test('its papers open', async () => {
        await openRecord(o, w.orders, 'Sale 1');
        const papers = await page
          .locator('main a[href*="mode=template-preview"]')
          .evaluateAll((links) =>
            links.map((link) => (link as HTMLAnchorElement).href),
          );
        assert.equal(papers.length, 2, 'the repair and its packing slip');
        for (const href of papers) {
          const answer = await page.request.get(href);
          assert.equal(answer.status(), 200);
          assert.ok((await answer.body()).length > 500);
        }
      });
      o.assertClean('while the shop worked');
    },
    compiled,
  );
});
