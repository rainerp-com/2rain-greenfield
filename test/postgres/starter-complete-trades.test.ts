// postgres-suite: postgres-654 (estimate 240 s)
/**
 * STARTER-2: the second trade, a repair shop with a counter, on the same steps
 * under its own names, installed already. It does what the first journey does
 * and the rest: a change with an approval, an order let through over the
 * limit, goods back to the supplier with the credit, an order from the buying
 * list and a paper. Then who may use the starter, and a step sent twice.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { installableRelease } from '../helpers/combined-business.js';
import { said, starterForm } from '../helpers/starter-complete-clicks.js';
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

test('a repair shop works on every step, and only an author gets the starter', async (t) => {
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
          await o.sidebar('Buying worklist');
          await o.press('Order from this list');
          await o.tick('Order Seal kit');
          await o.press('Read the orders');
          const read = await o.text();
          assert.match(read, /Supplier A/u);
          assert.match(read, /Last CAD 2\.50 on /u);
          await o.press('Confirm: make the drafts');
          assert.equal(await o.heading(), 'Drafts made');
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

      await t.test('a step sent twice makes one change', async () => {
        const patches = async () =>
          (
            await pool.query<{ patch: string }>(
              'SELECT patch_id::text AS patch FROM platform.customization_patches',
            )
          ).rows.map(({ patch }) => patch);
        assert.deepEqual(await patches(), []);
        for (let press = 0; press < 2; press++) {
          await page.goto(`${app.baseUrl}/?customize`);
          const form = starterForm(page);
          if (press === 0) {
            for (const box of await form
              .locator('input[type="checkbox"]:checked')
              .all())
              if ((await box.getAttribute('name')) !== 'step:purchase-orders')
                await box.uncheck();
          } else {
            // Drafted already, so the page offers it no more: posted again.
            assert.equal(
              await form.locator('input[name="step:purchase-orders"]').count(),
              0,
            );
            const again = await page.request.post(`${app.baseUrl}/?customize`, {
              form: {
                action: 'starter',
                'step:purchase-orders': 'yes',
                'name:purchase-orders': 'Purchase orders',
              },
              headers: { origin: app.baseUrl },
              timeout: 120_000,
            });
            assert.equal(again.status(), 200);
            continue;
          }
          await page
            .getByRole('button', { name: 'Review these steps' })
            .click({ timeout: 120_000 });
          await page.waitForLoadState('load');
          assert.match(
            await said(page),
            /This change is one step of the starter app/u,
          );
        }
        assert.equal((await patches()).length, 1);
      });

      await t.test(
        'without the right to customize there is no starter',
        async () => {
          const taken = await pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
            WHERE permission_id='northstar.runtime:permission.customize_author' AND revoked_at IS NULL`,
          );
          assert.ok(taken.rowCount, 'nobody held the right');
          await page.goto(`${app.baseUrl}/?customize`);
          assert.equal(await page.locator('[data-starter]').count(), 0);
          const direct = await page.request.post(`${app.baseUrl}/?customize`, {
            form: { action: 'starter', 'step:sales-orders': 'yes' },
            headers: { origin: app.baseUrl },
          });
          assert.equal(direct.status(), 422);
          assert.match(
            await direct.text(),
            /There is no starter app here for you\./u,
          );
        },
      );
    },
    compiled,
  );
});
