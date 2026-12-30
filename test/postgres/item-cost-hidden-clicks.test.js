"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-293 (estimate 108 s)
/**
 * COST-HIDDEN-1, clicked: a buyer who may not read supplier bills opens the
 * Items list, an item and its form in a real browser and never meets the
 * standard cost; a purchase line they add still starts from it. A person who
 * holds every read sees it on the same pages.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const ns = 'northstar.app';
const FIGURES = /7\.31|5\.19/u;
(0, node_test_1.default)('a buyer without the cost reads clicks through items and a purchase order', { timeout: 240_000 }, async () => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        await f.invoke('item_update', {
            recordId: item_cost_people_js_1.ITEM,
            expectedRevision: 2,
            patch: { [item_cost_people_js_1.costField]: '7.31' },
        });
        const principalId = await f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => view.principalId);
        const give = await (0, item_cost_people_js_1.rolesOf)(f.pool, f.app.runtime.identity, principalId);
        const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)(test_1.chromium.executablePath()) ? {} : { channel: 'chrome' });
        try {
            const page = await browser.newPage();
            page.setDefaultTimeout(15_000);
            const note = page.locator('[data-withheld-fields]');
            const openItem = async () => {
                await page.goto(f.app.baseUrl + '/');
                await page.goto(`${f.app.baseUrl}/?surface=${encodeURIComponent(`${ns}:surface.item_list`)}`);
                const list = await page.content();
                await page.locator(`[data-record-id="${item_cost_people_js_1.ITEM}"] a`).first().click();
                await (0, test_1.expect)(page.getByRole('heading', { name: 'Field notebook' }).first()).toBeVisible();
                return { list, item: await page.content() };
            };
            // Every read: the figure is on the list and on the item.
            await give({ company: null });
            const whole = await openItem();
            strict_1.default.match(whole.list, /7\.31/u);
            strict_1.default.match(whole.item, /7\.31/u);
            await (0, test_1.expect)(note).toHaveCount(0);
            // Without supplier bills: on neither, and the page says so once.
            await give({ company: null, without: ['vendor_bill_read'] });
            const { list, item } = await openItem();
            for (const html of [list, item])
                strict_1.default.doesNotMatch(html, FIGURES);
            await (0, test_1.expect)(note).toHaveCount(1);
            await (0, test_1.expect)(note).toContainText('not shown to you');
            // The form changes the name and leaves the figure alone.
            await page.getByRole('link', { name: 'Edit', exact: true }).click();
            await (0, test_1.expect)(note).toHaveCount(1);
            strict_1.default.doesNotMatch(await page.content(), FIGURES);
            await page
                .getByLabel('Name', { exact: false })
                .first()
                .fill('Field notebook, ruled');
            await page
                .getByRole('button', { name: 'Save', exact: true })
                .first()
                .click();
            await (0, test_1.expect)(page.locator('main')).toContainText('Field notebook, ruled');
            strict_1.default.doesNotMatch(await page.content(), FIGURES);
            // A purchase line starts from it: this person writes its price.
            await page.goto(`${f.app.baseUrl}/?surface=${encodeURIComponent(`${ns}:surface.purchase_order_list`)}`);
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
            await pick('Vendor', 'Alpine', 'Alpine Office Supply');
            await pick('Line 1 product', 'OFF-100', 'Field notebook, ruled');
            await (0, test_1.expect)(page.getByLabel('Line 1 unit cost', { exact: true })).toHaveValue('7.31');
            // Nothing was lost: with every read the figure is there again.
            await give({ company: null });
            strict_1.default.match((await openItem()).item, /7\.31/u);
        }
        finally {
            await browser.close();
        }
    }, 'demo', 0, 0, (0, item_cost_people_js_1.applicationShowingCosts)());
});
