"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-541 (estimate 230 s)
/**
 * MADE-PLAN-1 clicked in a real browser: from the list “Plan for
 * made parts” a job and an order drafted, the job opened on its own
 * page, and its planned cost there. By hand: 4 frames of 3 parts are 12; 5 on
 * hand and 2 on the way leave 5; 12 at 2.00 are planned at 24.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const agent_world_js_1 = require("../agent/agent-world.js");
const buying_orders_pages_js_1 = require("../helpers/buying-orders-pages.js");
const made_plan_js_1 = require("../helpers/made-plan.js");
const made_plan_world_js_1 = require("../helpers/made-plan-world.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
(0, node_test_1.default)('MADE-PLAN-1 clicks: from the plan to two drafts, and a job’s planned cost', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('made-plan-clicks', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordService)(...(0, buying_orders_pages_js_1.withBuyingList)((0, made_plan_js_1.withoutPlan)(), made_plan_js_1.PLANNING_DAYS, 'plan'), 'made-plan-clicks', connection, pool);
        let browser;
        try {
            await w.publish(made_plan_js_1.KEEPING);
            await (0, part_for_record_books_js_1.partForRecordBooks)(w, pool);
            const m = (0, made_plan_world_js_1.madeSteps)(w);
            const frame = await w.item('FRAME', { lead_time_days: '5' });
            const part = await w.item('PART', {
                lead_time_days: '10',
                standard_cost_cad: '2',
            });
            await m.partsList('Frame parts', frame, [[part, '3']], {
                usual_one: true,
            });
            const order = await w.order('Order 1', [
                { item: part, quantity: '7', rate: '2' },
            ]);
            await w.receive(await w.arrival('Truck 1', order.recordId, [
                { item: part, quantity: '5', origin: order.lines[0], cost: '2' },
            ]));
            await m.sale('Sale 1', [[frame, '4']], (0, part_for_record_designs_js_1.companyDay)(30));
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
                surface: `${part_for_record_designs_js_1.ns}surface.custom_plan_for_made_parts_list`,
                [`${part_for_record_designs_js_1.ns}parameter.${part_for_record_designs_js_1.ORDER}_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
            }).toString()}`);
            const main = tab.locator('main');
            strict_1.default.equal(await o.heading(), 'Plan for made parts');
            const row = main.locator('tr', { hasText: 'PART · Sample PART' });
            strict_1.default.match((await row.innerText()).replace(/\s+/gu, ' '), new RegExp(`Buy 5 EA 12 EA 5 EA 0 EA 2 EA — 0 EA ${(0, part_for_record_designs_js_1.companyDay)(15)}`, 'u'));
            if (process.env.MADE_PLAN_SHOTS)
                await tab.screenshot({
                    path: `${process.env.MADE_PLAN_SHOTS}-plan.png`,
                    fullPage: true,
                });
            for (const item of ['FRAME', 'PART'])
                await main
                    .getByRole('checkbox', {
                    name: new RegExp(`Sample ${item}$`, 'u'),
                })
                    .check();
            await o.press('Make the drafts');
            strict_1.default.equal(await o.heading(), 'Make the drafts');
            const field = (label) => main.getByLabel(label, { exact: true });
            strict_1.default.equal(await field('Quantity, Sample FRAME').inputValue(), '4');
            strict_1.default.equal(await field('Quantity, Sample PART').inputValue(), '5');
            await field('Make at').selectOption({ label: 'MAIN' });
            await o.press('Read what will happen');
            // Five parts at the last price, 2.00.
            await o.press('Confirm: Make the drafts, CAD 10.00');
            strict_1.default.match(await o.text(), /Done: 2 rows/u);
            await main
                .getByRole('link', {
                name: `Sample FRAME ${(0, part_for_record_designs_js_1.companyDay)()}`,
                exact: true,
            })
                .click();
            strict_1.default.equal(await o.heading(), `Sample FRAME ${(0, part_for_record_designs_js_1.companyDay)()}`);
            strict_1.default.match(await o.text(), /No plan was kept: it is not opened yet/u);
            // Opened on its own page: the plan of its cost is kept.
            const job = o.address();
            await o.press('Open');
            await o.press('Confirm Open');
            await o.visit(job);
            strict_1.default.match(await o.text(), /PART · Sample PART 12 CAD 24\.00 0 CAD 0\.00 CAD 24\.00 less/u);
            if (process.env.MADE_PLAN_SHOTS)
                await tab.screenshot({
                    path: `${process.env.MADE_PLAN_SHOTS}-cost.png`,
                    fullPage: true,
                });
            // Taken off, it is shown nowhere; what was kept stays stored.
            await w.publish({
                kind: made_plan_js_1.KEEPING.kind,
                entity: made_plan_js_1.KEEPING.entity,
                keeping: 'no',
            });
            await o.visit(job);
            strict_1.default.doesNotMatch(await o.text(), /Planned and actual cost/u);
            const { rows } = await pool.query('SELECT count(*)::int AS kept FROM platform.cost_plans');
            strict_1.default.deepEqual(rows, [{ kept: 1 }]);
            const plan = await (0, buying_orders_pages_js_1.buyingPages)(w, pool, 'plan').open();
            strict_1.default.doesNotMatch(plan.html, /name="tick_/u);
        }
        finally {
            await browser?.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
