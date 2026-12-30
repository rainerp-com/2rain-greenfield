"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-sales-tasks
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const node_fs_1 = require("node:fs");
const test_1 = require("@playwright/test");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
(0, node_test_1.default)('picking a new item discards the old manual price intent before save', { timeout: 240_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const replacement = await f.create('item', {
            sku: 'G15-B',
            name: 'Replacement notebook',
            base_unit: 'EA',
            price_cad: '12',
        }, {}, false);
        const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)(test_1.chromium.executablePath()) ? {} : { channel: 'chrome' });
        try {
            const page = await browser.newPage();
            await page.goto(f.app.baseUrl + '/?surface=northstar.app%3Asurface.sales_order_list');
            await page.getByRole('link', { name: 'New', exact: true }).click();
            const pick = async (name, term, label) => {
                const combo = page.getByRole('combobox', { name, exact: true });
                await combo.fill(term);
                await page
                    .locator('[data-reference-field]')
                    .filter({ has: combo })
                    .getByRole('option')
                    .filter({ hasText: label })
                    .first()
                    .click();
                await (0, test_1.expect)(combo).toHaveAttribute('data-selected-label', label);
            };
            await pick('Customer', 'Alpine', 'Alpine Office Supply');
            const qty = page.getByLabel('Line 1 quantity', { exact: true });
            await qty.fill('1');
            await pick('Line 1 product', 'OFF-100', 'Field notebook');
            const price = page.getByLabel('Line 1 unit price', { exact: true });
            await price.fill('20');
            await pick('Line 1 product', 'G15-B', 'Replacement notebook');
            await (0, test_1.expect)(price).toHaveValue('12');
            await f.invoke('item_update', {
                recordId: replacement.recordId,
                expectedRevision: replacement.revision,
                patch: { 'northstar.app:field.item_price_cad': '10' },
            });
            await page
                .getByRole('button', { name: 'Save draft', exact: true })
                .click();
            await (0, test_1.expect)(page).toHaveURL(/sales_order_detail/u);
            const line = page
                .locator('[data-composition-dataset$="dataset.order_lines"] tbody tr')
                .first();
            const amount = await line
                .locator('td[data-column-label="Amount"]')
                .innerText();
            strict_1.default.equal(amount, '10.00', 'the picker saved its stale preview as a manual override');
        }
        finally {
            await browser.close();
        }
    });
});
