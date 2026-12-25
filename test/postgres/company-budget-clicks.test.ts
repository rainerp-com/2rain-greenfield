// postgres-suite: postgres-487 (estimate 120 s)
/**
 * BUDGET-CHARTS-1, clicked in a real browser: a person pastes a budget, reads
 * it, adds it, and finds Budget and Difference on the income statement, also
 * on a phone; a second paste of the same rows adds nothing.
 */
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

import { NS } from '../helpers/company-budget-fixture.js';
import { withBudgetWorld } from '../helpers/company-budget-world.js';

const ROWS = [
  ['Account', 'April 2026', 'May 2026'],
  ['4000', '12,000.00', '13,000.00'],
  ['6000', '800.00', ''],
]
  .map((row) => row.join('\t'))
  .join('\n');

test(
  'a budget is pasted, read, added and compared by clicking',
  { timeout: 900_000 },
  async () => {
    await withBudgetWorld(async (w) => {
      await w.post('2026-04-10', [
        ['1000', 'D', 1_000_000],
        ['4000', 'C', 1_000_000],
      ]);
      await w.post('2026-04-20', [
        ['6000', 'D', 90_000],
        ['1000', 'C', 90_000],
      ]);
      const browser = await chromium.launch(
        existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
      );
      try {
        const context = await browser.newContext({
          viewport: { width: 390, height: 844 },
        });
        const { baseUrl } = w.f.app;
        await context.addCookies([
          { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(20_000);
        const main = page.locator('main');
        const inside = async () =>
          expect(
            await page.evaluate(
              () =>
                document.documentElement.scrollWidth <=
                document.documentElement.clientWidth,
            ),
            'the page is wider than the phone',
          ).toBe(true);
        const openPaste = async () => {
          await page.goto(
            `${baseUrl}/?surface=${encodeURIComponent(`${NS}:surface.custom_budget_row_list`)}&legalEntity=${w.f.scope}`,
          );
          await page.locator('[data-budget-paste-link]').click();
          await expect(
            page.getByRole('heading', { name: 'Paste rows' }),
          ).toBeVisible();
        };
        const check = async (text: string) => {
          await page.getByLabel('Rows copied from a spreadsheet').fill(text);
          await page.getByRole('button', { name: 'Check the rows' }).click();
        };

        await openPaste();
        await check('4000\tJan-27\t1.00');
        await expect(main).toContainText('can be read two ways');
        await expect(page.locator('[data-budget-add]')).toHaveCount(0);

        await check(ROWS);
        await expect(page.locator('[data-budget-row]')).toHaveCount(3);
        await expect(main).toContainText('Nothing is added yet');
        await inside();
        await page.getByRole('button', { name: 'Add 3 amounts' }).click();
        await expect(page.locator('[data-budget-added="3"]')).toBeVisible();
        await page.reload();
        await expect(page.locator('[data-budget-added="3"]')).toBeVisible();

        await openPaste();
        await check(ROWS);
        await expect(main).toContainText(
          'account 4000 has a budget for 2026-04 already (12000.00)',
        );
        await expect(page.locator('[data-budget-add]')).toHaveCount(0);

        const statement = new URLSearchParams({
          surface: `${NS}:surface.legal_entity_detail`,
          record: w.f.scope,
          inquiry: `${NS}:query.bookkeeping_income_statement`,
          'inquiry.from': '2026-04-01',
          'inquiry.asOf': '2026-04-30',
        });
        await page.goto(`${baseUrl}/?${statement.toString()}`);
        const table = page.locator('table', { hasText: 'Income statement' });
        await expect(table).toContainText(
          '-2000.00, less income than budgeted',
        );
        await expect(table).toContainText('100.00 over budget');
        await expect(main).toContainText('-2100.00, worse than budgeted');
      } finally {
        await browser.close();
      }
    });
  },
);
