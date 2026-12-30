"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-307 (estimate 120 s)
/**
 * BUDGET-CHARTS-1, clicked in a real browser: an owner names a type of their
 * own as the budget, which writes the page “Paste rows” (IMPORT-BOOKS-1: the
 * block “Records from a file”); a person pastes rows, reads them, adds them,
 * and finds Budget and Difference on the income statement, also on a phone; a
 * second paste of the same rows adds nothing, and another amount replaces.
 */
require("../helpers/use-orders-design.js");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const company_budget_fixture_js_1 = require("../helpers/company-budget-fixture.js");
const company_budget_world_js_1 = require("../helpers/company-budget-world.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const ROWS = [
    ['Account', 'April 2026', 'May 2026'],
    ['4000', '12,000.00', '13,000.00'],
    ['6000', '800.00', ''],
]
    .map((row) => row.join('\t'))
    .join('\n');
(0, node_test_1.default)('a budget is pasted, read, added and compared by clicking', { timeout: 900_000 }, async () => {
    await (0, company_budget_world_js_1.withBudgetWorld)(async (w) => {
        await w.post('2026-04-10', [
            ['1000', 'D', 1_000_000],
            ['4000', 'C', 1_000_000],
        ]);
        await w.post('2026-04-20', [
            ['6000', 'D', 90_000],
            ['1000', 'C', 90_000],
        ]);
        const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)(test_1.chromium.executablePath()) ? {} : { channel: 'chrome' });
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
            const inside = async () => (0, test_1.expect)(await page.evaluate(() => {
                const { clientWidth, scrollWidth } = document.documentElement;
                return scrollWidth <= clientWidth
                    ? []
                    : [...document.querySelectorAll('main *')]
                        .filter((one) => one.getBoundingClientRect().right > clientWidth + 1)
                        .map((one) => one.outerHTML.slice(0, 120));
            }), 'the page is wider than the phone').toEqual([]);
            const openPaste = async () => {
                await page.goto(`${baseUrl}/?surface=${encodeURIComponent(`${company_budget_fixture_js_1.NS}:surface.custom_budget_row_list`)}&legalEntity=${w.f.scope}`);
                await page.getByRole('link', { name: 'Paste rows' }).click();
                await (0, test_1.expect)(page.getByRole('heading', { name: 'Paste rows' })).toBeVisible();
            };
            const paste = page.locator('[data-import-paste]');
            const check = async (text) => {
                await paste.getByLabel('Currency of Amount').selectOption('CAD');
                await paste.getByLabel('Rows copied from a spreadsheet').fill(text);
                await paste.getByRole('button', { name: 'Check the rows' }).click();
            };
            const mayAdd = page.locator('[name="confirmToken"]');
            // The owner names the type as the budget; until then nothing offers it.
            await page.goto(`${baseUrl}/?surface=${encodeURIComponent(`${company_budget_fixture_js_1.NS}:surface.custom_budget_row_list`)}`);
            await (0, test_1.expect)(page.getByRole('link', { name: 'Paste rows' })).toHaveCount(0);
            await page.goto(`${baseUrl}/?customize`);
            const form = page
                .locator('form')
                .filter({ hasText: 'Budget row: use it as the budget' });
            await form
                .getByLabel('On')
                .selectOption({ label: 'Budget row: use it as the budget' });
            await form.getByRole('button', { name: 'Continue' }).click();
            await page.getByLabel('Account code').selectOption('Account');
            await page.getByLabel('Month (any day in it)').selectOption('Month');
            await page.getByLabel('Amount').selectOption('Amount (CAD)');
            page.setDefaultTimeout(4 * owner_clicks_js_1.COMPILE_WAIT);
            await page.getByRole('button', { name: 'Draft change' }).click();
            await (0, test_1.expect)(main).toContainText('“Budget row” is the budget of each company');
            await page.getByRole('button', { name: 'Approve' }).click();
            await page.getByRole('button', { name: 'Activate now' }).click();
            await (0, test_1.expect)(main).toContainText('The change is live');
            page.setDefaultTimeout(20_000);
            await openPaste();
            await check('4000\tJan-27\t1.00');
            await (0, test_1.expect)(main).toContainText('can be read two ways');
            await (0, test_1.expect)(mayAdd).toHaveCount(0);
            await openPaste();
            await inside();
            await check(ROWS);
            await (0, test_1.expect)(page.locator('[data-import-read] tbody tr')).toHaveCount(3);
            await (0, test_1.expect)(main).toContainText('Nothing has been saved');
            await (0, test_1.expect)(main).toContainText('nothing is saved for: row 3 (6000), 2026-05');
            await inside();
            await page.getByRole('button', { name: /^Add 3 records/u }).click();
            await (0, test_1.expect)(main).toContainText('Added 3 records');
            // The answer of the same press, asked for once more.
            await page.reload();
            await (0, test_1.expect)(main).toContainText('This press added nothing more');
            await openPaste();
            await check(ROWS);
            await (0, test_1.expect)(main).toContainText('Nothing to add');
            await (0, test_1.expect)(mayAdd).toHaveCount(0);
            // Another amount for April: both are read before the yes.
            await openPaste();
            await check('4000\tApril 2026\t11,000.00');
            await (0, test_1.expect)(page.locator('[data-import-changes]')).toContainText('Amount 12,000.00');
            await (0, test_1.expect)(page.locator('[data-import-changes]')).toContainText('Amount 11,000.00');
            await page.getByRole('button', { name: /^Save 1 row/u }).click();
            await (0, test_1.expect)(main).toContainText('Changed 1 record');
            await openPaste();
            await check('4000\tApril 2026\t12,000.00');
            await page.getByRole('button', { name: /^Save 1 row/u }).click();
            await (0, test_1.expect)(main).toContainText('Changed 1 record');
            const statement = new URLSearchParams({
                surface: `${company_budget_fixture_js_1.NS}:surface.legal_entity_detail`,
                record: w.f.scope,
                inquiry: `${company_budget_fixture_js_1.NS}:query.bookkeeping_income_statement`,
                'inquiry.from': '2026-04-01',
                'inquiry.asOf': '2026-04-30',
            });
            await page.goto(`${baseUrl}/?${statement.toString()}`);
            const table = page.locator('table', { hasText: 'Income statement' });
            await (0, test_1.expect)(table).toContainText('-2000.00, less income than budgeted');
            await (0, test_1.expect)(table).toContainText('100.00 over budget');
            await (0, test_1.expect)(main).toContainText('-2100.00, worse than budgeted');
            await inside();
        }
        finally {
            await browser.close();
        }
    }, (0, company_budget_fixture_js_1.budgetRelease)([(0, company_budget_fixture_js_1.budgetType)()]));
});
