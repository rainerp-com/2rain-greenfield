"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-590 (estimate 90 s)
/**
 * HISTORY-1, clicked in a real browser: a person corrects a price on its own
 * form, a second person puts it back, and the record's page says who, when,
 * from what to what; a person without the cost reads opens an item and is told
 * that something is left out, never the figure.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const change_history_world_js_1 = require("../helpers/change-history-world.js");
const item_cost_people_js_1 = require("../helpers/item-cost-people.js");
(0, node_test_1.default)('two people change a price by clicking and both read who did it', { timeout: 240_000 }, async () => {
    await (0, change_history_world_js_1.withHistoryWorld)(async (w) => {
        const order = await w.add('custom_order', {
            name: 'Rope order',
            currency: 'CAD',
            price: '85',
        });
        const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)(test_1.chromium.executablePath()) ? {} : { channel: 'chrome' });
        const open = async (actor) => {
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
        const setPrice = async (page, price) => {
            await page.goto(`${w.f.app.baseUrl}/?surface=${encodeURIComponent(`${change_history_fixture_js_1.NS}:surface.custom_order_list`)}`);
            await page
                .locator(`[data-record-id="${order.recordId}"] a`)
                .first()
                .click();
            await page.getByRole('link', { name: 'Edit', exact: true }).click();
            await page.getByLabel('Price', { exact: false }).first().fill(price);
            const main = page.locator('main');
            const save = main.getByRole('button', { name: /^Save/u }).first();
            await save.click().catch(async (error) => {
                throw new Error(`no Save among: ${(await main.getByRole('button').allTextContents()).join(' | ')}`, { cause: error });
            });
            await (0, test_1.expect)(page.locator('[data-known="northstar.history:source.changes"]')).toBeVisible();
        };
        const cells = (page) => page
            .locator('[data-known="northstar.history:source.changes"] tr[data-known-row]')
            .evaluateAll((rows) => rows.map((row) => [...row.children].slice(1).map((cell) => cell.textContent ?? '')));
        try {
            const anna = await open('buyer');
            await setPrice(anna, '90.00');
            const ben = await open('manager');
            await setPrice(ben, '85.00');
            strict_1.default.deepEqual(await cells(ben), [
                [change_history_world_js_1.PEOPLE.manager, 'Price', '90.00 CAD', '85.00 CAD'],
                [change_history_world_js_1.PEOPLE.buyer, 'Price', '85.00 CAD', '90.00 CAD'],
                [change_history_world_js_1.PEOPLE.buyer, 'Created', '', ''],
            ]);
            // The other person, on opening it again, reads the same.
            await anna.reload();
            strict_1.default.deepEqual(await cells(anna), await cells(ben));
            await (0, test_1.expect)(ben.locator('a[data-way-on]:has-text("Show older changes")')).toHaveCount(0);
            // More than one page of changes: the older ones are one click away.
            let at = await w.edit('custom_order', { recordId: order.recordId, revision: 3 }, { name: 'Rope order 0' }, 'buyer');
            for (let n = 1; n <= 25; n++)
                at = await w.edit('custom_order', at, { name: `Rope order ${String(n)}` }, 'buyer');
            await ben.reload();
            await (0, test_1.expect)(ben.locator('[data-known="northstar.history:source.changes"] tr[data-known-row]')).toHaveCount(25);
            await ben
                .locator('a[data-way-on]:has-text("Show older changes")')
                .click();
            await (0, test_1.expect)(ben.locator('[data-known="northstar.history:source.changes"] tr[data-known-row]')).toHaveCount(29);
            await (0, test_1.expect)(ben
                .locator('[data-known="northstar.history:source.changes"] tr[data-known-row]')
                .last()).toContainText('Created');
            // An item's cost, changed, is told to nobody without the cost reads.
            await w.edit('item', { recordId: item_cost_people_js_1.ITEM, revision: 2 }, { standard_cost_cad: '7.31' }, 'manager');
            const give = await w.rolesFor('buyer');
            await give({ company: null, without: ['vendor_bill_read'] });
            const item = `${w.f.app.baseUrl}/?surface=${encodeURIComponent(`${change_history_fixture_js_1.NS}:surface.item_detail`)}&record=${item_cost_people_js_1.ITEM}`;
            await anna.goto(item);
            const panel = anna.locator('[data-known="northstar.history:source.changes"]');
            await (0, test_1.expect)(panel).toContainText('Something is left out');
            strict_1.default.doesNotMatch(await anna.content(), /7\.31/u);
            await give({ company: null });
            await anna.reload();
            await (0, test_1.expect)(panel).toContainText('7.31');
            await (0, test_1.expect)(panel).not.toContainText('Something is left out');
        }
        finally {
            await browser.close();
        }
    });
});
