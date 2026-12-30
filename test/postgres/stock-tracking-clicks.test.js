"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-386 (estimate 166 s)
/**
 * LOT-SERIAL-2: one company, clicked in a real browser. Five serials and a lot
 * of twenty come in; two serials and seven of the lot are sold; one serial and
 * three of the lot come back; one serial and five of the lot go back to the
 * supplier; a count finds what the books say. "Where did this number go"
 * shows all of it, and the stock and its value agree.
 *
 * The orders, the customer's return (it has no page of its own) and the count
 * are saved as records, the way the editor and the assistant save them.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const ns = 'northstar.app';
(0, node_test_1.default)('LOT-SERIAL-2 clicks', { timeout: 600_000 }, async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const w = await (0, tracked_stock_world_js_1.trackedStockWorld)(f);
        const drill = await w.item('unit', 'Drill');
        const paint = await w.item('batch', 'Paint');
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        });
        try {
            const context = await browser.newContext();
            await context.addCookies([
                {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: f.app.baseUrl,
                },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(10_000);
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            const input = (name) => page.locator(`[name="${ns}:input.${name}"]`);
            const start = (action) => page
                .locator(`button[data-action-id="${ns}:action.${action}"]`)
                .first()
                .click();
            const reviewAndConfirm = async () => {
                await page
                    .locator('button[name="taskStage"][value="prepare"]')
                    .last()
                    .click();
                const confirm = page.locator('button[name="taskStage"][value="confirm"]');
                await confirm.waitFor({ timeout: 15_000 }).catch(async () => {
                    strict_1.default.fail(`nothing to confirm: ${(await said()).slice(-1500)}`);
                });
                const review = await said();
                await confirm.click();
                // The page answers once every row of the Task has run.
                await confirm.waitFor({ state: 'detached', timeout: 60_000 });
                return review;
            };
            const order = await w.buy([
                [drill, '5', '40'],
                [paint, '20', '3'],
            ]);
            const [drills, paints] = order.lines;
            await t.test('LOT-SERIAL-2 clicks: the switch is not a colleague’s to turn on', async () => {
                await page.goto(`${f.app.baseUrl}/?customize=stock-tracking`);
                strict_1.default.match(await said(), /Only the owner can turn this on/u);
                strict_1.default.equal(await page.getByRole('button', { name: /Turn on/u }).count(), 0);
            });
            await t.test('LOT-SERIAL-2 clicks: receive', async () => {
                await page.goto(w.purchasePage(order.orderId));
                await start('receive_lines_known');
                await input('receive_lines_location').selectOption(f.location);
                await input('receive_lines_currency')
                    .fill('CAD')
                    .catch(async () => {
                    await input('receive_lines_currency').selectOption('CAD');
                });
                await input(`receive_lines_quantity@${drills}`).fill('5');
                await input(`receive_lines_cost@${drills}`).fill('40');
                await input(`receive_lines_numbers@${drills}`).fill('S-1\nS-2\nS-3\nS-4\nS-5');
                await input(`receive_lines_quantity@${paints}`).fill('20');
                await input(`receive_lines_cost@${paints}`).fill('3');
                await input(`receive_lines_numbers@${paints}`).fill('L-1');
                strict_1.default.match(await reviewAndConfirm(), /S-3/u);
                strict_1.default.deepEqual(await w.stock(drill), {
                    'S-1': '1',
                    'S-2': '1',
                    'S-3': '1',
                    'S-4': '1',
                    'S-5': '1',
                });
                strict_1.default.deepEqual(await w.stock(paint), { 'L-1': '20' });
            });
            const sale = await w.sell([
                [drill, '2'],
                [paint, '7'],
            ]);
            const [sold, soldPaint] = sale.lines;
            await t.test('LOT-SERIAL-2 clicks: sell what is chosen from the stock at that place', async () => {
                await page.goto(w.salesPage(sale.orderId));
                await start('ship_lines');
                await input('ship_lines_location').selectOption(f.location);
                await input('ship_lines_reference_kind').selectOption({ index: 1 });
                await page
                    .locator('button[name="taskStage"][value="prepare"]')
                    .last()
                    .click();
                await input(`ship_lines_numbers@${sold}~S-1`).waitFor();
                await input(`ship_lines_quantity@${sold}`).fill('2');
                await input(`ship_lines_numbers@${sold}~S-1`).check();
                await input(`ship_lines_numbers@${sold}~S-2`).check();
                await input(`ship_lines_quantity@${soldPaint}`).fill('7');
                await input(`ship_lines_numbers@${soldPaint}~L-1`).fill('7');
                await reviewAndConfirm();
                strict_1.default.deepEqual(await w.stock(drill), {
                    'S-3': '1',
                    'S-4': '1',
                    'S-5': '1',
                });
                strict_1.default.deepEqual(await w.stock(paint), { 'L-1': '13' });
            });
            const shipped = await w.lastShipment(sale.orderId);
            const left = await w.movementsOf(shipped.shipmentId);
            const comesBack = async (number, item, quantity, orderLine) => {
                const from = left.find((row) => row.number === number);
                const header = await f.create('shipment', {
                    state: `${ns}:option.shipment_state_draft`,
                    kind: `${ns}:option.shipment_kind_correction`,
                    effective_at: new Date().toISOString(),
                    location_id: f.location,
                    reason_code: 'CORRECT',
                    reason_narrative: 'Came back',
                }, { order: sale.orderId, supersedes: shipped.shipmentId });
                await f.create('shipment_line', {
                    line_number: '1',
                    item_id: item,
                    quantity,
                    unit_id: 'EA',
                    reversal_of_movement_id: from.id,
                    tracking_number: number,
                }, {
                    shipment: header.recordId,
                    order_line: orderLine,
                    reservation: shipped.reservations.get(from.line),
                });
                await w.operate('shipment_post', header);
            };
            await comesBack('S-1', drill, '1', sold);
            await comesBack('L-1', paint, '3', soldPaint);
            await t.test('LOT-SERIAL-2 clicks: send back to the supplier', async () => {
                await page.goto(w.purchasePage(order.orderId));
                const receipts = `${ns}:dataset.purchasing_receipts`;
                const html = await page.content();
                const receiptId = new RegExp(`select%3A[^"]*purchasing_receipts=([0-9a-f-]{36})|name="select:${receipts}" value="([^"]+)"`, 'u').exec(html);
                await page.goto(w.purchasePage(order.orderId, (receiptId?.[1] ?? receiptId?.[2])));
                await start('return_to_supplier');
                const row = (number) => page.locator('[data-task-row]').filter({ hasText: number });
                const quantity = (number) => row(number).locator('input[name*="return_to_supplier_quantity@"]');
                await quantity('S-5').fill('1');
                await quantity('L-1').fill('5');
                await input('return_to_supplier_reason').fill('Dented');
                await reviewAndConfirm();
                strict_1.default.deepEqual(await w.stock(drill), {
                    'S-1': '1',
                    'S-3': '1',
                    'S-4': '1',
                });
                strict_1.default.deepEqual(await w.stock(paint), { 'L-1': '11' });
            });
            await w.count(f.location, async (lines) => new Map(lines.map((line) => [line.id, line.expected])));
            await t.test('LOT-SERIAL-2 clicks: where did this number go shows every movement, its document and its people', async () => {
                const item = new URL(f.app.baseUrl);
                item.searchParams.set('surface', `${ns}:surface.item_detail`);
                item.searchParams.set('record', paint);
                await page.goto(item.href);
                await page
                    .getByRole('link', { name: 'Where did a number go' })
                    .click();
                await page.getByLabel('Lot or serial number').fill('l-1');
                await page.getByRole('button', { name: 'Find' }).click();
                const rows = async () => (await page
                    .locator('[data-stock-number-trace] tbody tr')
                    .allInnerTexts()).map((row) => row.split('\t').map((cell) => cell.trim()));
                const lot = await rows();
                strict_1.default.deepEqual(lot.map((row) => [row[1], row[2]]), [
                    ['Received from the supplier', '+20'],
                    ['Shipped', '-7'],
                    ['Shipment came back', '+3'],
                    ['Sent back to the supplier', '-5'],
                    ['Counted', '+0'],
                ], await said());
                strict_1.default.match(await said(), /On hand now: 11 at/u);
                strict_1.default.ok(lot[0][6], 'the supplier is named');
                strict_1.default.ok(lot[1][6], 'the customer is named');
                await page.goto(`${f.app.baseUrl}/?stockNumber=S-1&item=${drill}`);
                strict_1.default.deepEqual((await rows()).map((row) => [row[1], row[2]]), [
                    ['Received from the supplier', '+1'],
                    ['Shipped', '-1'],
                    ['Shipment came back', '+1'],
                    ['Counted', '+0'],
                ]);
                await page
                    .locator('[data-stock-number-trace] tbody tr a')
                    .nth(1)
                    .click();
                strict_1.default.match(await said(), /order/iu);
                await page.goto(`${f.app.baseUrl}/?stockNumber=S-99&item=${drill}`);
                strict_1.default.match(await said(), /No stock ever moved under S-99 for this item/u);
            });
            await t.test('LOT-SERIAL-2 clicks: the value agrees', async () => {
                const value = new URL(f.app.baseUrl);
                value.searchParams.set('surface', `${ns}:surface.inventory_value_list`);
                await page.goto(value.href);
                const text = await said();
                strict_1.default.match(text, /Drill/u);
                // Three drills at 40 and eleven of the lot at 3.
                strict_1.default.match(text, /120\.00/u, text.slice(0, 1500));
                strict_1.default.match(text, /33\.00/u, text.slice(0, 1500));
            });
        }
        finally {
            await browser.close();
        }
    });
});
