// postgres-suite: postgres-674 (estimate 124 s)
/**
 * SHOP-RESULT-1B, clicked in a real browser: from the income statement to the
 * columns, from an amount to its entries, and back; on a phone and on paper.
 * Then the same company without a kind, whose page offers none of it.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

import { budgetRelease, NS } from '../helpers/company-budget-fixture.js';
import { withBudgetWorld } from '../helpers/company-budget-world.js';

const SHOP = `${NS}:entity.custom_shop`;
const list = {
  kind: 'addRecordType',
  label: 'Shop',
  companyOwnership: 'entityOwned',
  fields: [{ type: 'text', label: 'Name' }],
};
const kind = {
  kind: 'declareResultMark',
  entity: SHOP,
  name: 'Shop',
  sources: [`${NS}:entity.bookkeeping_draft`],
};
const statementOf = (company: string) =>
  `/?${new URLSearchParams({
    surface: `${NS}:surface.legal_entity_detail`,
    record: company,
    inquiry: `${NS}:query.bookkeeping_income_statement`,
    'inquiry.from': '2026-04-01',
    'inquiry.asOf': '2026-04-30',
  }).toString()}`;

test(
  'the result by shop is found, read and opened by clicking',
  { timeout: 900_000 },
  async () => {
    await withBudgetWorld(
      async (w) => {
        const shop = async (name: string) => {
          const recordId = randomUUID();
          const made = await w.f.invoke(
            'custom_shop_create',
            {
              recordId,
              legalEntityId: w.f.scope,
              values: { [`${NS}:field.custom_shop_name`]: name },
              relations: {},
            },
            randomUUID(),
            'manager',
          );
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          return { dimensionId: 'shop', entityId: SHOP, recordId };
        };
        const North = await shop('North');
        const South = await shop('South <b>');
        await w.post('2026-04-10', [
          ['1000', 'D', 165_000],
          ['4000', 'C', 100_000, North],
          ['4000', 'C', 60_000, South],
          ['4000', 'C', 5_000],
        ]);
        const browser = await chromium.launch(
          existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
        );
        try {
          const context = await browser.newContext({
            viewport: { width: 1280, height: 900 },
          });
          const { baseUrl } = w.f.app;
          await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const main = page.locator('main');
          await page.goto(baseUrl + statementOf(w.f.scope));
          await page.getByRole('link', { name: 'By Shop' }).click();
          const table = page.locator('table', {
            hasText: 'Income statement by Shop',
          });
          await expect(table.locator('thead th')).toHaveText([
            'Currency',
            'Type',
            'Account code',
            'Account name',
            'North',
            'South <b>',
            'Not marked',
            'Whole company',
          ]);
          await expect(table).toContainText('Marked so far');
          await expect(main).toContainText('Not marked, CAD: revenue 50.00.');

          // Another period keeps the columns.
          await page.getByLabel('Through').fill('2026-04-29');
          await page.getByRole('button', { name: 'Run report' }).click();
          await expect(table.locator('thead th')).toHaveCount(8);
          await expect(table.locator('caption')).toContainText('2026-04-29');

          for (const width of [1280, 390]) {
            await page.setViewportSize({ width, height: 844 });
            expect(
              await page.evaluate(
                () =>
                  document.documentElement.scrollWidth <=
                  document.documentElement.clientWidth,
              ),
              `the page is wider than ${String(width)}`,
            ).toBe(true);
          }
          await page.setViewportSize({ width: 1280, height: 900 });

          await table.getByRole('link', { name: '1000.00' }).first().click();
          const entries = page.locator('table', {
            hasText: 'Entries of “North”',
          });
          await expect(entries.locator('tbody tr')).toHaveCount(1);
          await expect(entries).toContainText('1000.00');
          await expect(entries).not.toContainText('600.00');
          await page.getByRole('link', { name: 'By Shop' }).click();
          await page.getByRole('link', { name: 'Without columns' }).click();
          await expect(
            page.locator('table', { hasText: 'Income statement' }),
          ).toContainText('1650.00');
          await expect(main).not.toContainText('Marked so far');
        } finally {
          await browser.close();
        }
      },
      budgetRelease([list, kind]),
    );
  },
);

test(
  'a company that named no kind has the page it had',
  { timeout: 900_000 },
  async () => {
    await withBudgetWorld(
      async (w) => {
        await w.post('2026-04-10', [
          ['1000', 'D', 165_000],
          ['4000', 'C', 165_000],
        ]);
        const get = async (address: string) => {
          const response = await fetch(w.f.app.baseUrl + address, {
            headers: { cookie: 'northstar-demo-actor=manager' },
          });
          return response.text();
        };
        const page = await get(statementOf(w.f.scope));
        assert.match(page, /1650\.00/u);
        assert.doesNotMatch(page, /inquiry\.by|By Shop|Without columns/u);
        const asked = await get(statementOf(w.f.scope) + '&inquiry.by=shop');
        assert.match(asked, /Report unavailable/u);
        assert.doesNotMatch(asked, /1650\.00/u);
      },
      budgetRelease([list]),
    );
  },
);
