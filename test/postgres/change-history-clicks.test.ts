// postgres-suite: postgres-550 (estimate 116 s)
/**
 * HISTORY-1, clicked in a real browser: a person corrects a price on its own
 * form, a second person puts it back, and the record's page says who, when,
 * from what to what; a person without the cost reads opens an item and is told
 * that something is left out, never the figure.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect, type Page } from '@playwright/test';

import { NS } from '../helpers/change-history-fixture.js';
import { PEOPLE, withHistoryWorld } from '../helpers/change-history-world.js';
import { ITEM } from '../helpers/item-cost-people.js';

test(
  'two people change a price by clicking and both read who did it',
  { timeout: 240_000 },
  async () => {
    await withHistoryWorld(async (w) => {
      const order = await w.add('custom_order', {
        name: 'Rope order',
        currency: 'CAD',
        price: '85',
      });
      const browser = await chromium.launch(
        existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
      );
      const open = async (actor: 'buyer' | 'manager') => {
        const context = await browser.newContext({
          extraHTTPHeaders: { cookie: `northstar-demo-actor=${actor}` },
        });
        await context.addCookies([
          { name: 'northstar-demo-actor', value: actor, url: w.f.app.baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(15_000);
        return page;
      };
      const setPrice = async (page: Page, price: string) => {
        await page.goto(
          `${w.f.app.baseUrl}/?surface=${encodeURIComponent(`${NS}:surface.custom_order_list`)}`,
        );
        await page
          .locator(`[data-record-id="${order.recordId}"] a`)
          .first()
          .click();
        await page.getByRole('link', { name: 'Edit', exact: true }).click();
        await page.getByLabel('Price', { exact: false }).first().fill(price);
        const main = page.locator('main');
        const save = main.getByRole('button', { name: /^Save/u }).first();
        await save.click().catch(async (error: unknown) => {
          throw new Error(
            `no Save among: ${(await main.getByRole('button').allTextContents()).join(' | ')}`,
            { cause: error },
          );
        });
        await expect(
          page.locator('[data-known="northstar.history:source.changes"]'),
        ).toBeVisible();
      };
      const cells = (page: Page) =>
        page
          .locator(
            '[data-known="northstar.history:source.changes"] tr[data-known-row]',
          )
          .evaluateAll((rows) =>
            rows.map((row) =>
              [...row.children].slice(1).map((cell) => cell.textContent ?? ''),
            ),
          );
      try {
        const anna = await open('buyer');
        await setPrice(anna, '90.00');
        const ben = await open('manager');
        await setPrice(ben, '85.00');
        assert.deepEqual(await cells(ben), [
          [PEOPLE.manager, 'Price', '90.00 CAD', '85.00 CAD'],
          [PEOPLE.buyer, 'Price', '85.00 CAD', '90.00 CAD'],
          [PEOPLE.buyer, 'Created', '', ''],
        ]);
        // The other person, on opening it again, reads the same.
        await anna.reload();
        assert.deepEqual(await cells(anna), await cells(ben));
        await expect(
          ben.locator('a[data-way-on]:has-text("Show older changes")'),
        ).toHaveCount(0);

        // More than one page of changes: the older ones are one click away.
        let at = await w.edit(
          'custom_order',
          { recordId: order.recordId, revision: 3 },
          { name: 'Rope order 0' },
          'buyer',
        );
        for (let n = 1; n <= 25; n++)
          at = await w.edit(
            'custom_order',
            at,
            { name: `Rope order ${String(n)}` },
            'buyer',
          );
        await ben.reload();
        await expect(
          ben.locator(
            '[data-known="northstar.history:source.changes"] tr[data-known-row]',
          ),
        ).toHaveCount(25);
        await ben
          .locator('a[data-way-on]:has-text("Show older changes")')
          .click();
        await expect(
          ben.locator(
            '[data-known="northstar.history:source.changes"] tr[data-known-row]',
          ),
        ).toHaveCount(29);
        await expect(
          ben
            .locator(
              '[data-known="northstar.history:source.changes"] tr[data-known-row]',
            )
            .last(),
        ).toContainText('Created');

        // An item's cost, changed, is told to nobody without the cost reads.
        await w.edit(
          'item',
          { recordId: ITEM, revision: 2 },
          { standard_cost_cad: '7.31' },
          'manager',
        );
        const give = await w.rolesFor('buyer');
        await give({ company: null, without: ['vendor_bill_read'] });
        const item = `${w.f.app.baseUrl}/?surface=${encodeURIComponent(`${NS}:surface.item_detail`)}&record=${ITEM}`;
        await anna.goto(item);
        const panel = anna.locator(
          '[data-known="northstar.history:source.changes"]',
        );
        await expect(panel).toContainText('Something is left out');
        assert.doesNotMatch(await anna.content(), /7\.31/u);
        await give({ company: null });
        await anna.reload();
        await expect(panel).toContainText('7.31');
        await expect(panel).not.toContainText('Something is left out');
      } finally {
        await browser.close();
      }
    });
  },
);
