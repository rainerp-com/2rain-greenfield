"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-513 (estimate 571 s)
/**
 * SHOP-STOCK-1, clicked in a real browser: the owner adds the pick list and
 * the expiry dates, types a date, reads the list for a day, opens the page to
 * print, takes with the record's own button from the lots it starts with, and
 * says yes to an expired lot before it leaves.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const lot_press_js_1 = require("../helpers/lot-press.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const LOTS = (0, source_report_designs_js_1.lotsReport)();
(0, node_test_1.default)('SHOP-STOCK-1 clicks', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('owner-clicks-shop-stock', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'shop-clicks', {
            before: [LOTS, daily_stock_world_js_1.PICKS, (0, lot_press_js_1.lotButtons)()],
        });
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        });
        try {
            const scope = {
                tenantId: w.app.runtime.identity.tenantId,
                environmentId: w.app.runtime.identity.environmentId,
            };
            const owner = await (0, daily_stock_world_js_1.managerIsOwner)(w, pool, scope);
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, owner, agent_world_js_1.COMPANY);
            await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['lotExpiry', 'pickList']);
            await w.ship({
                kind: 'addField',
                entity: `${line_stock_world_js_1.NS}entity.custom_repair_order`,
                field: { label: 'Needed by', type: 'date' },
            });
            const flour = await (0, tracked_documents_js_1.itemsOf)(w)('batch', 'FLOUR');
            await (0, tracked_documents_js_1.comesIn)(w.world, flour, w.van, [
                ['Y', '8'],
                ['X', '5'],
            ]);
            const order = async (name, qty) => {
                const made = await w.order(name, [
                    { description: 'Flour', qty, item: flour },
                ]);
                w.succeeded(await w.world.invoke('custom_repair_order_update', {
                    recordId: made.recordId,
                    expectedRevision: (await w.world.read('custom_repair_order', made.recordId)).revision,
                    patch: {
                        [`${line_stock_world_js_1.NS}field.custom_repair_order_needed_by`]: '2027-05-04',
                    },
                }));
                return made;
            };
            const first = await order('Order 1', '7');
            await order('Order 2', '9');
            const context = await browser.newContext();
            await context.addCookies([
                {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: w.app.baseUrl,
                },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(15_000);
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            const press = (name) => page.getByRole('button', { name }).first().click();
            /** A button on the page of the item: its two menus are opened first. */
            const onItem = async (name) => {
                await page.goto(`${w.app.baseUrl}${(0, lot_press_js_1.itemPage)(flour)}`);
                await page.locator('main').evaluate((main) => {
                    for (const one of main.querySelectorAll('details'))
                        one.open = true;
                });
                await page.locator('main').getByRole('button', { name }).click();
            };
            const yes = async (reads = /What happens/u) => {
                await press('Review');
                await page.locator('[data-step-review]').waitFor();
                strict_1.default.match(await said(), reads);
                await page.locator('[data-step-review] button').click();
                await page.locator('[data-step-done]').waitFor();
            };
            const field = (name) => page.locator(`[name="ask:${name}"]`);
            await t.test('dates are typed on the item’s own page', async () => {
                await page.goto(`${w.app.baseUrl}/?${new URLSearchParams({ surface: `${line_stock_world_js_1.NS}surface.item_detail`, record: flour }).toString()}`);
                await page
                    .getByRole('link', { name: 'Expiry dates of its lots' })
                    .click();
                await press('Turn on for this item');
                for (const [name, day] of [
                    ['X', '2034-01-31'],
                    ['Y', '2034-03-31'],
                ]) {
                    await onItem('Date of a lot');
                    await field('lot').selectOption({ value: name });
                    await field('expires').fill(day);
                    await yes(new RegExp(`no day ${day}`, 'u'));
                }
            });
            await t.test('the owner says what counts; the list of a day is read', async () => {
                strict_1.default.equal((await (0, daily_stock_world_js_1.choosePicks)(w.app.baseUrl, `${line_stock_world_js_1.NS}entity.custom_repair_order`, {
                    stages: [`${line_stock_world_js_1.NS}state.custom_repair_order_open`],
                    by: `${line_stock_world_js_1.NS}field.custom_repair_order_needed_by`,
                })).status, 303);
                await page.goto((0, daily_stock_world_js_1.pickListUrl)(w.app.baseUrl));
                await page.getByLabel('From').fill('2027-05-04');
                await page.getByLabel('Through').fill('2027-05-04');
                await press('Show');
                await page.locator('tr[data-report-line="sum"]').waitFor();
                const [row] = (0, daily_stock_world_js_1.sheetRows)(await page.content());
                strict_1.default.deepEqual(row.slice(2), [
                    `16 ${w.baseUnit}`,
                    '13',
                    '3',
                    'Order 1 takes 7 (5 of X, expires 2034-01-31, 2 of Y, expires 2034-03-31); Order 2 takes 6 of 9 (6 of Y, expires 2034-03-31)',
                ]);
            });
            await t.test('the record’s own button takes the lots it starts with', async () => {
                await page
                    .getByRole('link', { name: 'Order 1', exact: true })
                    .click();
                await page
                    .locator('details.composition-record-actions > summary')
                    .click();
                await page
                    .locator(`button[data-action-id="${line_stock_world_js_1.NS}action.${line_stock_world_js_1.TAKE}"]`)
                    .first()
                    .click();
                const box = (lot) => page.locator(`[name="take-quantity.${first.lineIds[0]}~${lot}"]`);
                await box('X').waitFor();
                strict_1.default.equal(await box('X').inputValue(), '5');
                strict_1.default.equal(await box('Y').inputValue(), '2');
                await page
                    .locator('button[name="taskStage"][value="prepare"]')
                    .last()
                    .click();
                const confirm = page.locator('button[name="taskStage"][value="confirm"]');
                await confirm.waitFor();
                await confirm.click();
                await confirm.waitFor({ state: 'detached', timeout: 60_000 });
                strict_1.default.equal((await w.slips(first.recordId)).length, 1);
            });
            await t.test('an expired lot leaves only after a yes with a reason', async () => {
                const { rows } = await pool.query(`SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())-1)::text AS day`, [scope.tenantId]);
                const yesterday = rows[0].day;
                // From the list to the item, and from the item to its lots.
                await page.goto((0, source_report_designs_js_1.sourceReportUrl)(w.app.baseUrl, LOTS, source_report_designs_js_1.STOCK_LIST, agent_world_js_1.COMPANY));
                await page.getByLabel('Within days').fill('3650');
                await press('Show');
                await page.getByRole('link', { name: 'FLOUR' }).first().click();
                await page
                    .getByRole('link', { name: 'Expiry dates of its lots' })
                    .click();
                const lots = page.url();
                await onItem('Date of a lot');
                await field('lot').selectOption({ value: 'X' });
                await field('expires').fill(yesterday);
                await field('reason').fill('Read wrong on the box');
                await yes();
                const [slip] = await w.slips(first.recordId);
                const post = async () => w.post(await w.review(slip.id));
                strict_1.default.match(await (0, tracked_documents_js_1.refused)(post()), /INVENTORY_LOT_EXPIRED/u);
                await onItem('Take an expired lot');
                await field('lot').selectOption({ value: 'X' });
                await field('quantity').fill('5');
                await field('reason').fill('Smelled and tested');
                await yes();
                strict_1.default.equal((await post()).outcome, 'succeeded');
                await page.goto(lots);
                strict_1.default.match(await said(), /Kim Specimen .* Smelled and tested 5 on \d{4}/u);
            });
            await t.test('LOT-EXPIRY-1: Post of a count asks the day of a lot it finds, in the dialog', async () => {
                const option = (one) => `${line_stock_world_js_1.NS}option.stock_count_${one}`;
                const count = await w.world.create('stock_count', {
                    state: option('state_draft'),
                    kind: option('kind_initial'),
                    counted_at: new Date().toISOString(),
                    location_id: w.van,
                    count_type: option('count_type_opening'),
                    counting_mode: option('counting_mode_open'),
                    reason_code: 'FOUND',
                    reason_narrative: 'Behind the shelf',
                });
                await w.world.create('stock_count_line', {
                    line_number: '1',
                    item_id: flour,
                    unit_id: 'EA',
                    expected_quantity: '0',
                    counted_quantity: '0',
                    variance_quantity: '0',
                    physical_quantity: '3',
                    tracking_number: 'Q',
                }, { session: count.recordId });
                for (const [index, step] of ['start', 'review'].entries())
                    w.succeeded(await w.world.invoke(`stock_count_${step}`, {
                        recordId: count.recordId,
                        expectedRevision: index + 1,
                    }));
                await page.goto(`${w.app.baseUrl}/?${new URLSearchParams({
                    surface: `${line_stock_world_js_1.NS}surface.stock_count_detail`,
                    record: count.recordId,
                    [`${line_stock_world_js_1.NS}parameter.stock_count_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                }).toString()}`);
                const more = page.locator('details.composition-record-actions > summary');
                const post = page
                    .locator(`button[data-action-id="${line_stock_world_js_1.NS}action.count_post"]`)
                    .first();
                if (!(await post.isVisible()))
                    await more.click();
                await post.click();
                const day = page.locator('input[data-arriving-lot="Q"]');
                const confirm = page.locator('button[name="taskStage"][value="confirm"]');
                const prepare = page.locator('button[name="taskStage"][value="prepare"]');
                await day.or(prepare.last()).first().waitFor();
                if (!(await day.isVisible()))
                    await prepare.last().click();
                await day.fill('2034-06-30');
                await confirm.click();
                await confirm.waitFor({ state: 'detached', timeout: 60_000 });
                const { rows } = await pool.query("SELECT expires_on::text AS day FROM platform.stock_lot_dates WHERE lot='Q'");
                strict_1.default.deepEqual(rows, [{ day: '2034-06-30' }]);
                // Which lots end soon is a report; the reader asks for other days.
                await page.goto((0, source_report_designs_js_1.sourceReportUrl)(w.app.baseUrl, LOTS, source_report_designs_js_1.STOCK_LIST, agent_world_js_1.COMPANY));
                await page.getByLabel('Within days').fill('3650');
                await press('Show');
                const row = page.locator('tr[data-report-line]', {
                    hasText: '2034-06-30',
                });
                strict_1.default.match((await row.innerText()).replace(/\s+/gu, ' '), /2034-06-30 Good FLOUR.*? Q .*?3 EA/u);
            });
        }
        finally {
            await browser.close();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
