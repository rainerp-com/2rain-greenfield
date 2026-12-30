"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-547 (estimate 233 s)
/**
 * BUY-FROM-LIST-1 in Chromium: a buyer opens the list “What to order”, ticks two
 * items, presses “Order”, reads one order, changes a quantity and a price, confirms, and opens
 * the draft from the page that names it. Clicked from the list to the draft.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const agent_world_js_1 = require("../agent/agent-world.js");
const buying_orders_js_1 = require("../helpers/buying-orders.js");
const buying_orders_pages_js_1 = require("../helpers/buying-orders-pages.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('BUY-FROM-LIST-1: from the list to the draft by clicking', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('buying-orders-clicks', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(...(0, buying_orders_pages_js_1.withBuyingList)((0, part_for_record_designs_js_1.withoutOrderingFor)(), buying_orders_js_1.BUYING), 'buying-orders-clicks', connection, pool);
        let browser;
        try {
            const stored = (0, buying_orders_pages_js_1.buyingPages)(w, pool);
            const nut = await w.item('NUT', { reorder_point: '10' });
            const pin = await w.item('PIN', { reorder_point: '6' });
            await w.item('CAP', { reorder_point: '2' });
            await w.order('Order 1', [
                { item: nut, quantity: '7', rate: '2.5' },
                { item: pin, quantity: '1', rate: '4' },
            ]);
            const installed = [
                test_1.chromium.executablePath(),
                '/opt/pw-browsers/chromium',
                '/usr/bin/google-chrome',
            ].find((path) => (0, node_fs_1.existsSync)(path));
            browser = await test_1.chromium.launch({
                ...(installed ? { executablePath: installed } : {}),
            });
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
            ]);
            const tab = await context.newPage();
            const o = (0, owner_clicks_js_1.ownerClicks)(tab, w.origin, w.origin);
            await o.visit(`${w.origin}/?${new URLSearchParams({
                surface: `${part_for_record_designs_js_1.ns}surface.custom_what_to_order_list`,
                [`${part_for_record_designs_js_1.ns}parameter.${part_for_record_designs_js_1.ORDER}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
            }).toString()}`);
            const main = tab.locator('main');
            strict_1.default.equal(await o.heading(), 'What to order');
            for (const item of ['NUT', 'PIN'])
                await main
                    .getByRole('checkbox', {
                    name: new RegExp(`Sample ${item}$`, 'u'),
                })
                    .check();
            await o.press('Order');
            strict_1.default.equal(await o.heading(), 'Order');
            const field = (label) => main.getByLabel(label, { exact: true });
            strict_1.default.equal(await field('Quantity, Sample NUT').inputValue(), '3');
            strict_1.default.equal(await field('Price of one, Sample NUT').inputValue(), '2.5');
            strict_1.default.equal(await field('Quantity, Sample PIN').inputValue(), '5');
            await o.press('Read what will happen');
            // 7.50 and 20.00.
            strict_1.default.match(await o.text(), /CAD 27\.50/u);
            await o.press('Change the answers');
            await field('Quantity, Sample NUT').fill('12');
            await field('Price of one, Sample NUT').fill('2.25');
            await o.press('Read what will happen');
            strict_1.default.match(await o.text(), /CAD 47\.00/u);
            if (process.env.BUYING_SHOTS)
                await tab.screenshot({
                    path: process.env.BUYING_SHOTS,
                    fullPage: true,
                });
            await o.press('Confirm: Order, CAD 47.00');
            strict_1.default.match(await o.text(), /Done: 2 rows/u);
            const name = `Supplier A ${(0, part_for_record_designs_js_1.companyDay)()}`;
            await main.getByRole('link', { name, exact: true }).click();
            strict_1.default.equal(await o.heading(), name);
            strict_1.default.match(await o.text(), /Draft/u);
            strict_1.default.deepEqual((await stored.stored(nut))
                .filter((l) => l.name === name)
                .map((l) => [l.quantity, l.price, l.amount, l.state]), [['12', '2.25', '27.00', 'draft']]);
            // The list knows of it at once.
            const now = await stored.open();
            strict_1.default.equal(stored.row(now, 'NUT')['On drafts already'], `12 EA on ${name}`);
            strict_1.default.equal(stored.row(now, 'CAP')['To order'], '2 EA');
        }
        finally {
            await browser?.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
