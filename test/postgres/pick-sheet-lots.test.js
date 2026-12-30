"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-794 (estimate 260 s)
/**
 * PICK-LIST-1 on PostgreSQL, the second half of pick-sheet with a company of its
 * own: lots, 500 lines on a page, who may not see all of it, and two companies.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pick_sheet_read_js_1 = require("../../packages/postgres-provider/src/pick-sheet-read.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const lot_press_js_1 = require("../helpers/lot-press.js");
const pick_sheet_world_js_1 = require("../helpers/pick-sheet-world.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
(0, node_test_1.default)('PICK-LIST-1 lots, many lines, rights and two companies', { timeout: 900_000 }, async (t) => {
    await (0, pick_sheet_world_js_1.withPickSheet)('pick-sheet-lots', async ({ w, pool, runtimePool, world, succeeded, EA, base, scope, north, item, goods, make, page, day, STAGES, KITS, }) => {
        await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['pickList']);
        const owner = await (0, daily_stock_world_js_1.managerIsOwner)(w, pool, scope);
        await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, owner, agent_world_js_1.COMPANY);
        for (const [type, choice] of [
            ['repair_order', STAGES],
            ['kit_build', KITS],
        ])
            strict_1.default.equal((await (0, daily_stock_world_js_1.choosePicks)(base, (0, line_stock_fixture_js_1.ent)(type), choice)).status, 303);
        // Something is needed on Monday and on Tuesday, by an order and a kit.
        const filter = await goods('FILTER', '5');
        await make('repair_order', 'Order 101', pick_sheet_world_js_1.MONDAY, [[filter, '4']]);
        await make('kit_build', 'Kit 7', pick_sheet_world_js_1.MONDAY, [[filter, '2']]);
        await make('repair_order', 'Order 105', pick_sheet_world_js_1.TUESDAY, [[filter, '1']]);
        await t.test('lots: the one a slip names stays, then the first to go', async () => {
            const paint = await item('batch', 'PAINT');
            await (0, tracked_documents_js_1.comesIn)(world, paint, north, [['Z-OLD', '2']], new Date(Date.now() - 86_400_000).toISOString());
            await (0, tracked_documents_js_1.comesIn)(world, paint, north, [
                ['A-NEW', '5'],
                ['B-NEW', '3'],
            ]);
            const WED = '2027-05-12';
            await make('repair_order', 'Job 1', WED, [[paint, '4']]);
            const two = await make('repair_order', 'Job 2', WED, [
                [paint, '3'],
            ]);
            succeeded(await w.take(two.recordId, {
                recordId: two.recordId,
                quantities: [
                    {
                        lineId: two.lineIds[0],
                        quantity: '3',
                        trackingNumber: 'B-NEW',
                    },
                ],
            }));
            const [row] = (0, daily_stock_world_js_1.sheetRows)((await page({ from: WED, to: WED })).html);
            // The oldest first, though another comes first by its name.
            strict_1.default.equal(row[5], 'Job 1 takes 4 (2 of Z-OLD, 2 of A-NEW); Job 2 takes 3 (3 of B-NEW, chosen)');
            // A lot past its day is not there, and nobody is sent to it.
            await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['lotExpiry']);
            const { rows } = await pool.query(`SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())-1)::text AS day`, [scope.tenantId]);
            const expiry = `${base}/?${new URLSearchParams({ lotExpiry: '', company: agent_world_js_1.COMPANY, item: paint }).toString()}`;
            strict_1.default.equal((await fetch(expiry, {
                method: 'POST',
                redirect: 'manual',
                headers: { ...line_stock_world_js_1.MANAGER.headers, origin: base },
                body: new URLSearchParams({ act: 'on' }),
            })).status, 303);
            const dated = async (lot, expires) => strict_1.default.ok((await (0, lot_press_js_1.lotPress)(base)(paint, { act: 'date', lot, expires }))
                .given, lot);
            await dated('Z-OLD', rows[0].day);
            await dated('A-NEW', '2098-01-31');
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page({ from: WED, to: WED })).html)[0].slice(2), [
                `7 ${EA}`,
                '8',
                '0',
                'Job 1 takes 4 (4 of A-NEW, expires 2098-01-31); Job 2 takes 3 (3 of B-NEW, chosen)',
            ]);
            // The chosen one ends too: it goes before nobody any more.
            await dated('B-NEW', rows[0].day);
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page({ from: WED, to: WED })).html)[0].slice(2), [
                `7 ${EA}`,
                '5',
                '2',
                'Job 1 takes 4 (4 of A-NEW, expires 2098-01-31); Job 2 takes 1 of 3 (3 of B-NEW, chosen, expired, 1 of A-NEW, expires 2098-01-31)',
            ]);
        });
        await t.test('500 open lines stand on one page, in seconds', async () => {
            const FAR = '2027-09-01';
            const many = [];
            // Every item followed by lot: each shelf reads its own lots.
            for (let n = 0; n < 50; n++) {
                many.push(await item('batch', `PART-${String(n)}`));
                await (0, tracked_documents_js_1.comesIn)(world, many[n], north, [[`P-${String(n)}`, '5']]);
            }
            for (let n = 0; n < 100; n++)
                await make('repair_order', `Large ${String(n)}`, FAR, [0, 1, 2, 3, 4].map((k) => [many[(n * 5 + k) % 50], '2']));
            const asked = { from: FAR, to: FAR };
            await page(asked);
            const started = performance.now();
            const rows = (0, daily_stock_world_js_1.sheetRows)((await page(asked)).html);
            const took = performance.now() - started;
            t.diagnostic(`500 lines: ${String(Math.round(took))} ms`);
            strict_1.default.equal(rows.length, 50);
            for (const row of rows)
                strict_1.default.deepEqual(row.slice(2, 5), [`20 ${EA}`, '5', '15']);
            strict_1.default.ok(took < 5_000, `500 lines took ${String(took)} ms`);
        });
        await t.test('who may not see all of it reads a sentence and no list', async () => {
            const as = (over) => w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, async (view) => {
                const { queryGateway } = w.app.runtime;
                const gateway = {
                    invoke: queryGateway.invoke.bind(queryGateway),
                    previewEligibility: queryGateway.previewEligibility.bind(queryGateway),
                    previewOwnRecordsOnly: queryGateway.previewOwnRecordsOnly.bind(queryGateway),
                    previewWithheldFields: queryGateway.previewWithheldFields.bind(queryGateway),
                    ...over,
                };
                const read = (0, pick_sheet_read_js_1.pickSheetRead)(runtimePool, gateway);
                return read.sheet(view, agent_world_js_1.COMPANY, {
                    from: pick_sheet_world_js_1.MONDAY,
                    to: pick_sheet_world_js_1.MONDAY,
                    undated: false,
                });
            });
            strict_1.default.ok('groups' in (await as({})));
            const { queryGateway } = w.app.runtime;
            const own = await as({
                previewOwnRecordsOnly: (_, queryId) => Promise.resolve(queryId.includes('custom_repair_order')),
            });
            strict_1.default.deepEqual(Object.keys(own), ['withheld']);
            strict_1.default.match(JSON.stringify(own), /only your own/u);
            for (const denied of [
                'reservation_list',
                'posted_stock_balance_list',
                'custom_repair_order_lines_list',
            ]) {
                const got = await as({
                    previewEligibility: (...asked) => asked[1] === `${line_stock_world_js_1.NS}query.${denied}`
                        ? Promise.resolve('denied')
                        : queryGateway.previewEligibility(...asked),
                    invoke: (...asked) => asked[1].queryId === `${line_stock_world_js_1.NS}query.${denied}`
                        ? Promise.reject(new semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError(asked[1].queryId, asked[0]))
                        : queryGateway.invoke(...asked),
                });
                strict_1.default.deepEqual(Object.keys(got), ['withheld'], denied);
            }
        });
        await t.test('a second company has its own choice, records and stock, and nothing of the first', async () => {
            const cog = await goods('COG', '4');
            const theirs = await make('repair_order', 'Theirs 1', pick_sheet_world_js_1.MONDAY, [
                [cog, '6'],
            ]);
            const before = (0, daily_stock_world_js_1.sheetRows)((await page({ from: pick_sheet_world_js_1.TUESDAY, to: pick_sheet_world_js_1.TUESDAY })).html);
            const beside = (0, node_crypto_1.randomUUID)();
            succeeded(await world.invoke('legal_entity_create', {
                recordId: beside,
                relations: {},
                values: {
                    [`${line_stock_world_js_1.NS}field.legal_entity_name`]: 'Second company',
                    [`${line_stock_world_js_1.NS}field.legal_entity_code`]: 'SECOND',
                    [`${line_stock_world_js_1.NS}field.legal_entity_is_default`]: false,
                    [`${line_stock_world_js_1.NS}field.legal_entity_status`]: `${line_stock_world_js_1.NS}option.legal_entity_status_active`,
                },
            }));
            // FIXTURE: one order and all of one item's stock are the second
            // company's from now on.
            const session = await pool.connect();
            try {
                await session.query('SET session_replication_role = replica');
                const ids = [theirs.recordId, ...theirs.lineIds];
                for (const type of ['repair_order', 'repair_order_lines'])
                    await session.query(`UPDATE ${w.table((0, line_stock_fixture_js_1.ent)(type))} SET legal_entity_id=$2 WHERE record_id=ANY($1::uuid[])`, [ids, beside]);
                for (const type of [
                    'inventory_movement',
                    'posted_stock_balance',
                ]) {
                    const stock = `${line_stock_world_js_1.NS}entity.${type}`;
                    strict_1.default.equal((await session.query(`UPDATE ${w.table(stock)} SET legal_entity_id=$2 WHERE ${w.column(stock, `${line_stock_world_js_1.NS}field.${type}_item_id`)}::text=$1`, [cog, beside])).rowCount, 1);
                }
            }
            finally {
                await session.query('RESET session_replication_role');
                session.release();
            }
            const sources = (company, actor = 'manager') => w.app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, (view) => (0, pick_sheet_read_js_1.pickSheetRead)(runtimePool, w.app.runtime.queryGateway).sources(view, company));
            strict_1.default.deepEqual(await sources(beside), []);
            strict_1.default.equal((await (0, daily_stock_world_js_1.choosePicks)(base, (0, line_stock_fixture_js_1.ent)('repair_order'), { stages: STAGES.stages }, { company: beside })).status, 303);
            strict_1.default.equal((await sources(agent_world_js_1.COMPANY)).length, 2);
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page({ ...day, company: beside })).html), [
                [
                    'North',
                    'COG (COG)',
                    `6 ${EA}`,
                    '4',
                    '2',
                    'Theirs 1 takes 4 of 6',
                ],
            ]);
            strict_1.default.doesNotMatch((await page(day)).html, /COG|Theirs/u);
            strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page({ from: pick_sheet_world_js_1.TUESDAY, to: pick_sheet_world_js_1.TUESDAY })).html), before);
            // Somebody who works in the second company alone.
            const buyer = await w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => Promise.resolve(view.principalId));
            await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$2 WHERE principal_id=$1', [buyer, beside]);
            strict_1.default.equal((await sources(beside, 'buyer')).length, 1);
            strict_1.default.deepEqual(await sources(agent_world_js_1.COMPANY, 'buyer'), []);
        });
        await t.test('taken off again: nobody has said', async () => {
            for (const type of ['repair_order', 'kit_build'])
                strict_1.default.equal((await (0, daily_stock_world_js_1.choosePicks)(base, (0, line_stock_fixture_js_1.ent)(type), null)).status, 303);
            strict_1.default.match((0, tracked_stock_world_js_1.words)((await page()).html), /Nobody has said yet which records take something from stock/u);
        });
    });
});
