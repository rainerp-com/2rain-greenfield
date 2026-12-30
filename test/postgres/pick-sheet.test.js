"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-701 (estimate 260 s)
/**
 * PICK-LIST-1 on PostgreSQL: one list for the day over the kinds of record a
 * company chose. A distributor's orders and its kits to build; by place and
 * item, the older order first; a box of twelve; two companies; and who may not
 * see all of it reads a sentence and no part of the list.
 * Lots, many lines, rights and the second company: pick-sheet-lots.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pick_sheet_read_js_1 = require("../../packages/postgres-provider/src/pick-sheet-read.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const pick_sheet_world_js_1 = require("../helpers/pick-sheet-world.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
(0, node_test_1.default)('PICK-LIST-1 the list of the day', { timeout: 900_000 }, async (t) => {
    await (0, pick_sheet_world_js_1.withPickSheet)('pick-sheet', async ({ w, pool, runtimePool, succeeded, EA, base, scope, south, item, goods, make, move, page, day, STAGES, KITS, }) => {
        const filter = await goods('FILTER', '5');
        const belt = await goods('BELT', '10');
        // The younger number is made first: the older order goes first, not the
        // one whose name or day comes first.
        const first = await make('repair_order', 'Order 101', pick_sheet_world_js_1.MONDAY, [
            [filter, '4'],
            [belt, '2'],
        ]);
        await make('repair_order', 'Order 100b', pick_sheet_world_js_1.MONDAY, [[filter, '3']]);
        const off = await make('repair_order', 'Order 103', pick_sheet_world_js_1.MONDAY, [
            [filter, '9'],
        ]);
        await move('repair_order', 'cancel', off.recordId);
        await make('repair_order', 'Order 104', pick_sheet_world_js_1.MONDAY, [[filter, '6']], south);
        await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['pickList']);
        await t.test('the database itself lets nobody but the owner choose', async () => {
            strict_1.default.match((await w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => (0, pick_sheet_read_js_1.pickSheetRead)(runtimePool, w.app.runtime.queryGateway).setSource(view, agent_world_js_1.COMPANY, {
                entityId: (0, line_stock_fixture_js_1.ent)('repair_order'),
                stages: STAGES.stages,
                dayField: STAGES.by,
                unitPlaces: {},
            }, true))) ?? 'changed', /^Only the owner can change this/u);
        });
        await t.test('nobody but the owner chooses; nobody else opens the page', async () => {
            const open = await (0, daily_stock_world_js_1.choosePicks)(base, (0, line_stock_fixture_js_1.ent)('repair_order'), STAGES);
            strict_1.default.equal(open.status, 403, 'not the owner yet');
            strict_1.default.match((0, tracked_stock_world_js_1.words)((await page(day)).html), /Nobody has said yet which records take something from stock/u);
            const owner = await (0, daily_stock_world_js_1.managerIsOwner)(w, pool, scope);
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, owner, agent_world_js_1.COMPANY);
            const html = await (await fetch((0, daily_stock_world_js_1.toTakeUrl)(base), line_stock_world_js_1.MANAGER)).text();
            const form = html
                .split('data-pick-source="')
                .find((part) => part.startsWith((0, line_stock_fixture_js_1.ent)('repair_order')));
            strict_1.default.match((0, tracked_stock_world_js_1.words)(form), /Open.*Parts used.*Done/u);
            // Marked as cancelled by the design: never offered.
            strict_1.default.doesNotMatch(form.split('</form>')[0], /_cancelled/u);
            const cancelled = await (0, daily_stock_world_js_1.choosePicks)(base, (0, line_stock_fixture_js_1.ent)('repair_order'), {
                ...STAGES,
                stages: [`${line_stock_world_js_1.NS}state.custom_repair_order_cancelled`],
            });
            strict_1.default.equal(cancelled.status, 422);
            strict_1.default.equal((await (0, daily_stock_world_js_1.choosePicks)(base, (0, line_stock_fixture_js_1.ent)('repair_order'), STAGES)).status, 303);
        });
        await t.test('Monday, North: 7 needed, 5 there, 2 short: 101 takes 4, the younger 1 of 3', async () => {
            const { html, status } = await page({ ...day, place: 'North' });
            strict_1.default.equal(status, 200);
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)(html), [
                ['North', 'BELT (BELT)', `2 ${EA}`, '10', '0', 'Order 101 takes 2'],
                [
                    'North',
                    'FILTER (FILTER)',
                    `7 ${EA}`,
                    '5',
                    '2',
                    'Order 100b takes 1 of 3; Order 101 takes 4',
                ],
            ]);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(html), /Made \d{4}-\d\d-\d\d \d\d:\d\d/u);
            const main = html.slice(html.indexOf('<main'));
            strict_1.default.doesNotMatch((0, tracked_stock_world_js_1.words)(main), /103|CAD|USD|cost/iu);
            // Order 104 lies in South: a choice there is, and no row.
            strict_1.default.doesNotMatch((0, tracked_stock_world_js_1.words)(main.split('data-source-report>')[1]), /104|South/u);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(main), /Only what was chosen is listed/u);
        });
        await t.test('all places: South stands apart', async () => {
            const rows = (0, daily_stock_world_js_1.sheetRows)((await page(day)).html);
            strict_1.default.deepEqual(rows.at(-1), [
                'South',
                'FILTER (FILTER)',
                `6 ${EA}`,
                '0',
                '6',
                'Order 104 takes 0 of 6',
            ]);
        });
        await t.test('reading and printing write nothing and hold nothing', async () => {
            const written = async () => (await pool.query(`SELECT (SELECT count(*) FROM platform.trust_business_change_documents)::text
                          ||'/'||(SELECT count(*) FROM platform.pick_list_sources)::text AS n`)).rows[0].n;
            const before = await written();
            const { html } = await page(day);
            // The part to print holds the figures and no form.
            strict_1.default.match(html, /<div class="packing-document" data-source-report>/u);
            strict_1.default.doesNotMatch(html.split('data-source-report>')[1].split('</div>')[0], /<form/u);
            strict_1.default.equal((0, daily_stock_world_js_1.sheetRows)(html).length, 3);
            strict_1.default.equal(await written(), before);
        });
        await t.test('a part that was taken is needed no more; a kit brings its parts beside the orders', async () => {
            succeeded(await w.take(first.recordId, {
                recordId: first.recordId,
                quantities: [{ lineId: first.lineIds[0], quantity: '3' }],
            }));
            const [slip] = await w.slips(first.recordId);
            // Prepared and not confirmed: it lies on the shelf and is picked.
            strict_1.default.equal((0, daily_stock_world_js_1.sheetRows)((await page({ ...day, place: 'North' })).html)[1][2], `7 ${EA}`);
            succeeded((await w.post(await w.review(slip.id))));
            const kits = await make('kit_build', 'Kit 7', pick_sheet_world_js_1.MONDAY, [
                [filter, '2'],
                [belt, '4'],
            ]);
            // Not chosen: kits are on no list.
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page({ ...day, place: 'North' })).html)[1], [
                'North',
                'FILTER (FILTER)',
                `4 ${EA}`,
                '2',
                '2',
                'Order 100b takes 1 of 3; Order 101 takes 1',
            ]);
            strict_1.default.equal((await (0, daily_stock_world_js_1.choosePicks)(base, (0, line_stock_fixture_js_1.ent)('kit_build'), KITS)).status, 303);
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page({ ...day, place: 'North' })).html).map((row) => row.slice(1)), [
                [
                    'BELT (BELT)',
                    `6 ${EA}`,
                    '10',
                    '0',
                    'Kit 7 takes 4 (Take is not offered in its stage); Order 101 takes 2',
                ],
                [
                    'FILTER (FILTER)',
                    `6 ${EA}`,
                    '2',
                    '4',
                    'Kit 7 takes 0 of 2 (Take is not offered in its stage); Order 100b takes 1 of 3; Order 101 takes 1',
                ],
            ]);
            // A stage that was not chosen is not on it.
            await move('kit_build', 'parts_used', kits.recordId);
            strict_1.default.equal((0, daily_stock_world_js_1.sheetRows)((await page({ ...day, place: 'North' })).html)[0][5], 'Order 101 takes 2');
        });
        await t.test('several days; without a day and with an earlier one are counted in words', async () => {
            const bulb = await goods('BULB', '3');
            await make('repair_order', 'Order 105', pick_sheet_world_js_1.TUESDAY, [[bulb, '1']]);
            await make('repair_order', 'Order 106', null, [[bulb, '1']]);
            const at = { from: pick_sheet_world_js_1.TUESDAY, to: '2027-05-05', place: 'North' };
            const { html } = await page(at);
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)(html).map((row) => row.slice(1)), [
                [
                    'BULB (BULB)',
                    `1 ${EA}`,
                    '3',
                    '0',
                    `Order 105 ${pick_sheet_world_js_1.TUESDAY} takes 1`,
                ],
            ]);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(html), /1 record has no day/u);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(html), /3 records have an earlier day/u);
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page({ ...at, undated: '1' })).html).map((row) => row[5]), [`Order 105 ${pick_sheet_world_js_1.TUESDAY} takes 1; Order 106 takes 1`]);
        });
        await t.test('what is held for the younger is its own; a line without a place is on every shop’s list', async () => {
            const JUNE = '2027-06-01';
            const asked = { from: JUNE, to: JUNE };
            const seal = await goods('SEAL', '5');
            await make('repair_order', 'Order 107', JUNE, [[seal, '4']]);
            const kit = await make('kit_build', 'Kit 8', JUNE, [[seal, '3']]);
            await move('kit_build', 'parts_used', kit.recordId);
            await (0, daily_stock_world_js_1.choosePicks)(base, (0, line_stock_fixture_js_1.ent)('kit_build'), {
                ...KITS,
                stages: [...KITS.stages, `${line_stock_world_js_1.NS}state.custom_kit_build_parts_used`],
            });
            const nut = await item('none', 'NUT');
            await make('repair_order', 'Order 109', JUNE, [[nut, '2']], null);
            const lost = [
                '',
                'NUT (NUT)',
                `2 ${EA}`,
                'Not known',
                'Not known',
                'Order 109 needs 2',
            ];
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page({ ...asked, place: 'North' })).html), [
                [
                    'North',
                    'SEAL (SEAL)',
                    `7 ${EA}`,
                    '5',
                    '2',
                    'Kit 8 takes 3; Order 107 takes 2 of 4',
                ],
                lost,
            ]);
            const { html } = await page({ ...asked, place: 'South' });
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)(html), [lost]);
        });
        await t.test('a unit spelled another way is counted, and Take’s warning stays', async () => {
            const JULY = '2027-07-01';
            const cap = await goods('CAP', '5');
            await make('repair_order', 'Order 110', JULY, [
                [cap, '4', EA.toLowerCase()],
            ]);
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page({ from: JULY, to: JULY })).html).map((row) => row.slice(3)), [
                [
                    '5',
                    '0',
                    `Order 110 takes 4 (change the line to ${EA} before it is taken)`,
                ],
            ]);
        });
    });
});
