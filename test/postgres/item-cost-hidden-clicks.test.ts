// postgres-suite: postgres-293 (estimate 108 s)
/**
 * COST-HIDDEN-1, clicked: a buyer who may not read supplier bills opens the
 * Items list, an item and its form in a real browser and never meets the
 * standard cost; a purchase line they add still starts from it. A person who
 * holds every read sees it on the same pages.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';
import {
  applicationShowingCosts,
  costField,
  ITEM,
  rolesOf,
} from '../helpers/item-cost-people.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

const ns = 'northstar.app';
const FIGURES = /7\.31|5\.19/u;

test(
  'a buyer without the cost reads clicks through items and a purchase order',
  { timeout: 240_000 },
  async () => {
    await withOrderEntryFixture(
      async (f) => {
        await f.invoke('item_update', {
          recordId: ITEM,
          expectedRevision: 2,
          patch: { [costField]: '7.31' },
        });
        const principalId = await f.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=buyer' } },
          (view) => view.principalId,
        );
        const give = await rolesOf(f.pool, f.app.runtime.identity, principalId);
        const browser = await chromium.launch(
          existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
        );
        try {
          const page = await browser.newPage();
          page.setDefaultTimeout(15_000);
          const note = page.locator('[data-withheld-fields]');
          const openItem = async () => {
            await page.goto(f.app.baseUrl + '/');
            await page.goto(
              `${f.app.baseUrl}/?surface=${encodeURIComponent(`${ns}:surface.item_list`)}`,
            );
            const list = await page.content();
            await page.locator(`[data-record-id="${ITEM}"] a`).first().click();
            await expect(
              page.getByRole('heading', { name: 'Field notebook' }).first(),
            ).toBeVisible();
            return { list, item: await page.content() };
          };

          // Every read: the figure is on the list and on the item.
          await give({ company: null });
          const whole = await openItem();
          assert.match(whole.list, /7\.31/u);
          assert.match(whole.item, /7\.31/u);
          await expect(note).toHaveCount(0);

          // Without supplier bills: on neither, and the page says so once.
          await give({ company: null, without: ['vendor_bill_read'] });
          const { list, item } = await openItem();
          for (const html of [list, item]) assert.doesNotMatch(html, FIGURES);
          await expect(note).toHaveCount(1);
          await expect(note).toContainText('not shown to you');

          // The form changes the name and leaves the figure alone.
          await page.getByRole('link', { name: 'Edit', exact: true }).click();
          await expect(note).toHaveCount(1);
          assert.doesNotMatch(await page.content(), FIGURES);
          await page
            .getByLabel('Name', { exact: false })
            .first()
            .fill('Field notebook, ruled');
          await page
            .getByRole('button', { name: 'Save', exact: true })
            .first()
            .click();
          await expect(page.locator('main')).toContainText(
            'Field notebook, ruled',
          );
          assert.doesNotMatch(await page.content(), FIGURES);

          // A purchase line starts from it: this person writes its price.
          await page.goto(
            `${f.app.baseUrl}/?surface=${encodeURIComponent(`${ns}:surface.purchase_order_list`)}`,
          );
          await page
            .locator('a[data-list-create]')
            .filter({ hasText: /^New(?:[: ]|$)/u })
            .click();
          const pick = async (name: string, term: string, label: string) => {
            const combo = page.getByRole('combobox', { name, exact: true });
            await combo.fill(term);
            await page
              .locator('[data-reference-field]')
              .filter({ has: combo })
              .getByRole('option')
              .filter({ hasText: label })
              .first()
              .click();
            await expect(combo).toHaveAttribute('data-selected-label', label);
          };
          await pick('Vendor', 'Alpine', 'Alpine Office Supply');
          await pick('Line 1 product', 'OFF-100', 'Field notebook, ruled');
          await expect(
            page.getByLabel('Line 1 unit cost', { exact: true }),
          ).toHaveValue('7.31');

          // Nothing was lost: with every read the figure is there again.
          await give({ company: null });
          assert.match((await openItem()).item, /7\.31/u);
        } finally {
          await browser.close();
        }
      },
      'demo',
      0,
      0,
      applicationShowingCosts(),
    );
  },
);
