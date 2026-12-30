"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-555 (estimate 90 s)
/**
 * SHOP-RESULT-1B, clicked in a real browser: from the income statement to the
 * columns, from an amount to its entries, and back; on a phone and on paper.
 * Then the same company without a kind, whose page offers none of it.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const company_budget_fixture_js_1 = require("../helpers/company-budget-fixture.js");
const company_budget_world_js_1 = require("../helpers/company-budget-world.js");
const SHOP = `${company_budget_fixture_js_1.NS}:entity.custom_shop`;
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
    sources: [`${company_budget_fixture_js_1.NS}:entity.bookkeeping_draft`],
};
const statementOf = (company) => `/?${new URLSearchParams({
    surface: `${company_budget_fixture_js_1.NS}:surface.legal_entity_detail`,
    record: company,
    inquiry: `${company_budget_fixture_js_1.NS}:query.bookkeeping_income_statement`,
    'inquiry.from': '2026-04-01',
    'inquiry.asOf': '2026-04-30',
}).toString()}`;
(0, node_test_1.default)('the result by shop is found, read and opened by clicking', { timeout: 900_000 }, async () => {
    await (0, company_budget_world_js_1.withBudgetWorld)(async (w) => {
        const shop = async (name) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const made = await w.f.invoke('custom_shop_create', {
                recordId,
                legalEntityId: w.f.scope,
                values: { [`${company_budget_fixture_js_1.NS}:field.custom_shop_name`]: name },
                relations: {},
            }, (0, node_crypto_1.randomUUID)(), 'manager');
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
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
        const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)(test_1.chromium.executablePath()) ? {} : { channel: 'chrome' });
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
            await (0, test_1.expect)(table.locator('thead th')).toHaveText([
                'Currency',
                'Type',
                'Account code',
                'Account name',
                'North',
                'South <b>',
                'Not marked',
                'Whole company',
            ]);
            await (0, test_1.expect)(table).toContainText('Marked so far');
            await (0, test_1.expect)(main).toContainText('Not marked, CAD: revenue 50.00.');
            // Another period keeps the columns.
            await page.getByLabel('Through').fill('2026-04-29');
            await page.getByRole('button', { name: 'Run report' }).click();
            await (0, test_1.expect)(table.locator('thead th')).toHaveCount(8);
            await (0, test_1.expect)(table.locator('caption')).toContainText('2026-04-29');
            for (const width of [1280, 390]) {
                await page.setViewportSize({ width, height: 844 });
                (0, test_1.expect)(await page.evaluate(() => document.documentElement.scrollWidth <=
                    document.documentElement.clientWidth), `the page is wider than ${String(width)}`).toBe(true);
            }
            await page.setViewportSize({ width: 1280, height: 900 });
            await table.getByRole('link', { name: '1000.00' }).first().click();
            const entries = page.locator('table', {
                hasText: 'Entries of “North”',
            });
            await (0, test_1.expect)(entries.locator('tbody tr')).toHaveCount(1);
            await (0, test_1.expect)(entries).toContainText('1000.00');
            await (0, test_1.expect)(entries).not.toContainText('600.00');
            await page.getByRole('link', { name: 'By Shop' }).click();
            await page.getByRole('link', { name: 'Without columns' }).click();
            await (0, test_1.expect)(page.locator('table', { hasText: 'Income statement' })).toContainText('1650.00');
            await (0, test_1.expect)(main).not.toContainText('Marked so far');
        }
        finally {
            await browser.close();
        }
    }, (0, company_budget_fixture_js_1.budgetRelease)([list, kind]));
});
(0, node_test_1.default)('a company that named no kind has the page it had', { timeout: 900_000 }, async () => {
    await (0, company_budget_world_js_1.withBudgetWorld)(async (w) => {
        await w.post('2026-04-10', [
            ['1000', 'D', 165_000],
            ['4000', 'C', 165_000],
        ]);
        const get = async (address) => {
            const response = await fetch(w.f.app.baseUrl + address, {
                headers: { cookie: 'northstar-demo-actor=manager' },
            });
            return response.text();
        };
        const page = await get(statementOf(w.f.scope));
        strict_1.default.match(page, /1650\.00/u);
        strict_1.default.doesNotMatch(page, /inquiry\.by|By Shop|Without columns/u);
        const asked = await get(statementOf(w.f.scope) + '&inquiry.by=shop');
        strict_1.default.match(asked, /Report unavailable/u);
        strict_1.default.doesNotMatch(asked, /1650\.00/u);
    }, (0, company_budget_fixture_js_1.budgetRelease)([list]));
});
