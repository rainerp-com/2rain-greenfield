"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-812 (estimate 200 s)
/**
 * NUMBERS-MANY-1 on the application's own pages: goods received with a first
 * number and how many, two hundred of them in one press, and numbers found in
 * a stock count, clicked in a real browser. All of a press goes in, or none.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const ns = 'northstar.app';
(0, node_test_1.default)('NUMBERS-MANY-1: received and counted with several numbers', { timeout: 900_000 }, async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const w = await (0, tracked_stock_world_js_1.trackedStockWorld)(f);
        const drill = await w.item('unit', 'Drill');
        const paint = await w.item('batch', 'Paint');
        const receive = async ([order, line], quantity, numbers, place = f.location) => w.task(w.purchasePage(order), 'receive_lines_known', {
            receive_lines_location: place,
            receive_lines_currency: 'CAD',
            [`receive_lines_quantity@${line}`]: quantity,
            [`receive_lines_cost@${line}`]: '40',
            ...Object.fromEntries(Object.entries(numbers).map(([name, value]) => [
                `receive_lines_numbers@${line}${name}`,
                value,
            ])),
        });
        const bought = async (item, quantity) => {
            const order = await w.buy([[item, quantity, '40']]);
            return [order.orderId, order.lines[0]];
        };
        await t.test('five from a first number; all or none', async () => {
            const five = await bought(drill, '5');
            const wrong = await receive(five, '5', {
                '+first': 'S-1',
                '+count': '4',
            });
            strict_1.default.match(wrong.review, /add up to 4, and the quantity is 5/u);
            // What was typed is still in its boxes, and not in the list as well.
            strict_1.default.match(wrong.review, /numbers@[^"]*\+first" value="S-1"/u);
            strict_1.default.doesNotMatch(wrong.review, />S-1\nS-2/u);
            const guess = await receive(five, '5', {
                '+first': 'S',
                '+count': '5',
            });
            strict_1.default.match(guess.review, /does not end in a digit/u);
            const right = await receive(five, '5', {
                '+first': 'S-1',
                '+count': '5',
            });
            for (const number of ['S-1', 'S-3', 'S-5'])
                strict_1.default.ok(right.review.includes(number), number);
            await right.confirm();
            const held = {
                'S-1': '1',
                'S-2': '1',
                'S-3': '1',
                'S-4': '1',
                'S-5': '1',
            };
            strict_1.default.deepEqual(await w.stock(drill), held);
            // One of them is there already: not one of the three goes in.
            const more = await bought(drill, '3');
            const clash = await receive(more, '3', {
                '+first': 'S-5',
                '+count': '3',
            });
            strict_1.default.match(clash.review, /Number S-5 is in stock already/u);
            strict_1.default.deepEqual(await w.stock(drill), held);
        });
        await t.test('two lots on one line', async () => {
            const cans = await bought(paint, '20');
            const lots = await receive(cans, '20', { '': 'L-1 = 12\nL-2 = 8' });
            await lots.confirm();
            strict_1.default.deepEqual(await w.stock(paint), { 'L-1': '12', 'L-2': '8' });
        });
        await t.test('two hundred in one press', async (one) => {
            const saw = await w.item('unit', 'Saw');
            const most = await bought(saw, '201');
            const over = await receive(most, '201', {
                '+first': 'W-001',
                '+count': '201',
            });
            strict_1.default.match(over.review, /at most 200 numbers in one press/u);
            const all = await receive(most, '200', {
                '+first': 'W-001',
                '+count': '200',
            });
            const from = node_perf_hooks_1.performance.now();
            await all.confirm();
            const seconds = (node_perf_hooks_1.performance.now() - from) / 1000;
            one.diagnostic(`received in ${seconds.toFixed(1)} s`);
            strict_1.default.equal(Object.keys(await w.stock(saw)).length, 200);
            strict_1.default.ok(seconds < 60, `${seconds.toFixed(1)} s`);
        });
        /** A count of the other place, started: every line it was given. */
        const started = async () => {
            const option = (name) => `${ns}:option.stock_count_${name}`;
            const header = await f.create('stock_count', {
                state: option('state_draft'),
                kind: option('kind_initial'),
                counted_at: new Date().toISOString(),
                location_id: tracked_stock_world_js_1.OTHER_PLACE,
                count_type: option('count_type_cycle'),
                counting_mode: option('counting_mode_open'),
                reason_code: 'CYCLE',
                reason_narrative: 'Counted',
            });
            await w.operate('stock_count_start', header);
            return header;
        };
        const posted = async (header) => {
            for (const [at, step] of ['review', 'post'].entries())
                await w.operate(`stock_count_${step}`, {
                    ...header,
                    revision: header.revision + 1 + at,
                });
        };
        /** The count's form in a browser: `type` fills it, then it is saved. */
        const onTheForm = async (count, type) => {
            const browser = await test_1.chromium.launch({
                ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                    ? { channel: 'chrome' }
                    : {}),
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
                page.setDefaultTimeout(20_000);
                const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
                await page.goto(w.pageOf('stock_count_detail', 'stock_count_get', {
                    record: count,
                    mode: 'edit',
                }));
                if (!(await page.locator('[data-several-numbers]').count()))
                    await page
                        .locator('main a, main button')
                        .filter({ hasText: /^\s*(Edit|Enter count|Enter counts)\s*$/u })
                        .first()
                        .click()
                        .catch(async () => strict_1.default.fail(`no form: ${(await said()).slice(0, 1200)}`));
                await type(page, said);
                await page
                    .locator('button[name="draftAction"][value="save"]')
                    .first()
                    .click();
                await page.waitForLoadState('load');
            }
            finally {
                await browser.close();
            }
        };
        await t.test('three found in a count', async () => {
            const jack = await w.item('unit', 'Jack');
            const header = await started();
            await f.create('stock_count_line', {
                line_number: '1',
                item_id: jack,
                unit_id: 'EA',
                expected_quantity: '0',
                counted_quantity: '0',
                variance_quantity: '0',
                physical_quantity: '3',
            }, { session: header.recordId });
            await onTheForm(header.recordId, async (page, said) => {
                await page.locator('[data-several-numbers] summary').first().click();
                await page.getByLabel('Line 1 numbers, first number').fill('J-08');
                await page.getByLabel('Line 1 numbers, how many').fill('3');
                await page
                    .getByRole('button', { name: 'List the numbers of line 1' })
                    .click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /3 numbers: J-08, J-09, J-10\./u);
            });
            await posted(header);
            strict_1.default.deepEqual(await w.stock(jack), {
                'J-08@other': '1',
                'J-09@other': '1',
                'J-10@other': '1',
            });
        });
        await t.test('one known and one found on one line', async () => {
            const hoist = await w.item('unit', 'Hoist');
            const two = await receive(await bought(hoist, '2'), '2', { '+first': 'K-1', '+count': '2' }, tracked_stock_world_js_1.OTHER_PLACE);
            await two.confirm();
            const header = await started();
            await onTheForm(header.recordId, async (page, said) => {
                // Every line counts one; the line of K-1 counts K-3 beside it.
                const rows = page.locator('tr[data-draft-line]');
                const known = page.locator('input[value="K-1"]');
                strict_1.default.equal(await known.count(), 1, await said());
                for (let at = 1; at <= (await rows.count()); at += 1)
                    await page
                        .getByLabel(`Line ${String(at)} physical count`, { exact: true })
                        .fill('1');
                const row = rows.filter({ has: known });
                const label = (await row
                    .getByLabel(/^Line \d+ physical count$/u)
                    .getAttribute('aria-label'));
                const line = /^Line \d+/u.exec(label)[0];
                await page.getByLabel(label, { exact: true }).fill('2');
                await row.locator('[data-several-numbers] summary').click();
                await page
                    .getByLabel(`${line} numbers`, { exact: true })
                    .fill('K-1\nK-3');
                await row
                    .getByRole('button', { name: /^List the numbers of line/u })
                    .click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /2 numbers: K-1, K-3\./u);
            });
            await posted(header);
            strict_1.default.deepEqual(await w.stock(hoist), {
                'K-1@other': '1',
                'K-2@other': '1',
                'K-3@other': '1',
            });
        });
    });
});
