"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-565 (estimate 230 s)
/**
 * SHOP-STOCK-1 on PostgreSQL: the pick list over an owner's orders whose lines take
 * stock. By place, of a day or of ticked records, with what is short; read
 * only; by the reader's own rights. Booked units: shop-stock-pick-units.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const pick_sheet_read_js_1 = require("../../packages/postgres-provider/src/pick-sheet-read.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const lot_press_js_1 = require("../helpers/lot-press.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const ORDERS = `${line_stock_world_js_1.NS}entity.custom_repair_order`;
(0, node_test_1.default)('SHOP-STOCK-1 pick list', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('shop-stock-pick', async ({ connection, pool }) => {
        const line = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'shop-pick', {
            lineStock: false,
            before: [daily_stock_world_js_1.PICKS, (0, lot_press_js_1.lotButtons)()],
        });
        try {
            const { world } = line;
            const scope = {
                tenantId: line.app.runtime.identity.tenantId,
                environmentId: line.app.runtime.identity.environmentId,
            };
            await line.ship({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addField',
                        entity: ORDERS,
                        field: { label: 'Needed by', type: 'date' },
                    },
                    {
                        kind: 'addField',
                        entity: `${ORDERS}_lines`,
                        field: { label: 'Unit', type: 'text' },
                    },
                    // BATCH-271: only a cancelling action leads back to Open, where
                    // every new order stands: all of them are still on the list.
                    {
                        kind: 'extendLifecycle',
                        entity: ORDERS,
                        states: [],
                        transitions: [],
                        meanings: [{ action: 'Reopen', cancels: true }],
                    },
                ],
            });
            await line.ship((0, line_stock_fixture_js_1.lineStockMember)({ noun: 'parts', unit: true }));
            await line.reloadPlan();
            const page = async (asked, cookie = line_stock_world_js_1.MANAGER.headers.cookie) => {
                const response = await fetch((0, daily_stock_world_js_1.pickListUrl)(line.app.baseUrl, asked), {
                    headers: { cookie },
                });
                return { status: response.status, html: await response.text() };
            };
            const settings = async () => (await fetch((0, daily_stock_world_js_1.toTakeUrl)(line.app.baseUrl), line_stock_world_js_1.MANAGER)).status;
            const STAGES = {
                stages: [
                    `${line_stock_world_js_1.NS}state.custom_repair_order_open`,
                    `${line_stock_world_js_1.NS}state.custom_repair_order_parts_used`,
                ],
                by: `${line_stock_world_js_1.NS}field.custom_repair_order_needed_by`,
            };
            const needed = async (recordId, day) => line.succeeded(await world.invoke('custom_repair_order_update', {
                recordId,
                expectedRevision: (await world.read('custom_repair_order', recordId)).revision,
                patch: { [`${line_stock_world_js_1.NS}field.custom_repair_order_needed_by`]: day },
            }));
            let paint = '';
            const DAY = '2027-05-04';
            const bolt = await line.stockItem('BOLT', '6');
            const van = (await world.read('location', line.van)).values;
            const place = `${String(van[`${line_stock_world_js_1.NS}field.location_name`])} (${String(van[`${line_stock_world_js_1.NS}field.location_code`])})`;
            const job = async (name, qty, item, day = DAY) => {
                const made = await line.order(name, [
                    { description: 'Part', qty, item },
                    { description: 'Work', qty: '2', item: line.labour },
                ]);
                await needed(made.recordId, day);
                return made;
            };
            const one = await job('Job 1', '4', bolt);
            const two = await job('Job 2', '5', bolt);
            await job('Job 3', '1', bolt, '2027-05-05');
            const NOBODY = /Nobody has said yet which records take something from stock/u;
            await t.test('nothing is there until it is opened and the owner says what counts', async () => {
                strict_1.default.equal(await settings(), 403);
                strict_1.default.match((0, tracked_stock_world_js_1.words)((await page()).html), NOBODY);
                await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['pickList']);
                strict_1.default.equal(await settings(), 403, 'opened, and not the owner');
                const owner = await (0, daily_stock_world_js_1.managerIsOwner)(line, pool, scope);
                await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, owner, agent_world_js_1.COMPANY);
                strict_1.default.equal(await settings(), 200);
                strict_1.default.match((0, tracked_stock_world_js_1.words)((await page()).html), NOBODY);
                strict_1.default.equal((await (0, daily_stock_world_js_1.choosePicks)(line.app.baseUrl, ORDERS, STAGES)).status, 303);
                strict_1.default.equal((await page()).status, 200);
                // A colleague in the same company, once it is chosen there.
                const ownerIs = (held) => pool.query(`UPDATE platform.current_policy_memberships m SET revoked_at=CASE WHEN $3 THEN NULL ELSE clock_timestamp() END
                 FROM platform.current_policy_roles r
                 WHERE (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id) AND r.role_key='staff-owner' AND (m.tenant_id,m.principal_id)=($1,$2)`, [scope.tenantId, owner, held]);
                await ownerIs(false);
                const seen = await settings();
                await ownerIs(true);
                strict_1.default.equal(seen, 403, 'a colleague opened the owner’s page');
                strict_1.default.equal(await settings(), 200);
            });
            const of = (on) => ({ from: on, to: on });
            const day = of(DAY);
            await t.test('of a day: 6 here, 4 and 5 wanted, 3 short on the second', async () => {
                const { html } = await page(day);
                strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)(html), [
                    [
                        place,
                        'BOLT (BOLT)',
                        `9 ${line.baseUnit}`,
                        '6',
                        '3',
                        'Job 1 takes 4; Job 2 takes 2 of 5',
                    ],
                ]);
                strict_1.default.match((0, tracked_stock_world_js_1.words)(html), /1 item is short\./u);
                // A name opens its record: its own buttons take the goods.
                strict_1.default.match(html, new RegExp(`<a href="[^"]*${one.recordId}[^"]*">Job 1</a>`, 'u'));
            });
            await t.test('of one record: its own line, with the share it has on the whole list', async () => {
                const { html } = await page({ ...day, record: two.recordId });
                strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)(html).map((row) => [row[2], row[4], row[5]]), [[`5 ${line.baseUnit}`, '3', 'Job 2 takes 2 of 5']]);
            });
            await t.test('the file has the same rows', async () => {
                const { html } = await page(day);
                const href = /<a download href="([^"]+)"/u
                    .exec(html)[1]
                    .replaceAll('&amp;', '&');
                const file = await (await fetch(new URL(href, line.app.baseUrl), line_stock_world_js_1.MANAGER)).text();
                strict_1.default.deepEqual(file
                    .split('\r\n')
                    .slice(1, 4)
                    .map((one) => one
                    .split(',')
                    .map((cell) => cell.slice(1, -1))
                    .filter((_, at) => [0, 5, 7, 10, 13, 16].includes(at))), [
                    ['Row', 'BOLT (BOLT)', 'Job 1', '4', '4', '0'],
                    ['Row', 'BOLT (BOLT)', 'Job 2', '5', '2', '3'],
                    ['Sum', 'BOLT (BOLT)', '', '9', '6', '3'],
                ]);
            });
            await t.test('what was taken is not listed again; the list itself wrote nothing', async () => {
                const before = await line.onHand(bolt);
                await page(day);
                strict_1.default.equal(await line.onHand(bolt), before);
                line.succeeded(await line.take(one.recordId, {
                    recordId: one.recordId,
                    quantities: [{ lineId: one.lineIds[0], quantity: '3' }],
                }));
                const [slip] = await line.slips(one.recordId);
                line.succeeded((await line.post(await line.review(slip.id))));
                strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page(day)).html).map((row) => row.slice(2)), [
                    [
                        `6 ${line.baseUnit}`,
                        '3',
                        '3',
                        'Job 1 takes 1; Job 2 takes 2 of 5',
                    ],
                ]);
            });
            await t.test('lots with a date: the one that ends first, once', async () => {
                await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['lotExpiry']);
                paint = await (0, tracked_documents_js_1.itemsOf)(line)('batch', 'PAINT');
                await (0, tracked_documents_js_1.comesIn)(world, paint, line.van, [
                    ['Y', '8'],
                    ['X', '5'],
                ]);
                const expiry = `${line.app.baseUrl}/?${new URLSearchParams({ lotExpiry: '', company: agent_world_js_1.COMPANY, item: paint }).toString()}`;
                strict_1.default.equal((await fetch(expiry, {
                    method: 'POST',
                    redirect: 'manual',
                    headers: { ...line_stock_world_js_1.MANAGER.headers, origin: line.app.baseUrl },
                    body: new URLSearchParams({ act: 'on' }),
                })).status, 303);
                for (const [lot, expires] of [
                    ['X', '2098-01-31'],
                    ['Y', '2098-03-31'],
                ])
                    strict_1.default.ok((await (0, lot_press_js_1.lotPress)(line.app.baseUrl)(paint, {
                        act: 'date',
                        lot,
                        expires,
                    })).given, lot);
                await job('Job 4', '4', paint, '2027-05-06');
                await job('Job 5', '3', paint, '2027-05-06');
                strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page(of('2027-05-06'))).html).map((row) => row[5]), [
                    'Job 4 takes 4 (4 of X, expires 2098-01-31); Job 5 takes 3 (1 of X, expires 2098-01-31, 2 of Y, expires 2098-03-31)',
                ]);
            });
            await t.test('what is past its date is not counted as here', async () => {
                const { rows } = await pool.query(`SELECT item_id::text AS id,(north_star_internal.inventory_business_period(tenant_id,clock_timestamp())-1)::text AS day
           FROM platform.stock_lot_dates LIMIT 1`);
                const { id, day: yesterday } = rows[0];
                const dated = await (0, lot_press_js_1.lotPress)(line.app.baseUrl)(id, {
                    act: 'date',
                    lot: 'Y',
                    expires: yesterday,
                    reason: 'Read wrong on the box',
                });
                strict_1.default.ok(dated.given);
                // 5 of X are left: 4 for the first, 1 of 3 for the second.
                strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page(of('2027-05-06'))).html).map((row) => row.slice(2)), [
                    [
                        `7 ${line.baseUnit}`,
                        '5',
                        '2',
                        'Job 4 takes 4 (4 of X, expires 2098-01-31); Job 5 takes 1 of 3 (1 of X, expires 2098-01-31)',
                    ],
                ]);
            });
            /** The list as somebody without the right to one of the lists. */
            const without = async (denied, day) => {
                const runtimePool = new pg_1.default.Pool({
                    host: String(connection.host),
                    port: Number(connection.port),
                    database: String(connection.database),
                    user: 'north_star_runtime',
                });
                try {
                    return await line.app.runtime.entry.run(line_stock_world_js_1.MANAGER, async (view) => {
                        const { queryGateway } = line.app.runtime;
                        const read = (0, pick_sheet_read_js_1.pickSheetRead)(runtimePool, {
                            invoke: (...asked) => asked[1].queryId === `${line_stock_world_js_1.NS}query.${denied}`
                                ? Promise.reject(new semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError(asked[1].queryId, asked[0]))
                                : queryGateway.invoke(...asked),
                            previewEligibility: (...asked) => asked[1] === `${line_stock_world_js_1.NS}query.${denied}`
                                ? Promise.resolve('denied')
                                : queryGateway.previewEligibility(...asked),
                            previewOwnRecordsOnly: queryGateway.previewOwnRecordsOnly.bind(queryGateway),
                            previewWithheldFields: queryGateway.previewWithheldFields.bind(queryGateway),
                        });
                        const asked = { ...of(day), undated: false };
                        // Another company's list holds nothing of this one.
                        strict_1.default.match(JSON.stringify(await read.sheet(view, (0, node_crypto_1.randomUUID)(), asked)), NOBODY);
                        return read.sheet(view, agent_world_js_1.COMPANY, asked);
                    });
                }
                finally {
                    await runtimePool.end();
                }
            };
            await t.test('who may not read what the figures rest on is told so, and no figure', async () => {
                for (const [denied, why] of [
                    ['reservation_list', /you may not see all of the stock/u],
                    ['custom_repair_order_lines_list', /you may not read all/u],
                ]) {
                    const list = await without(denied, DAY);
                    strict_1.default.ok('withheld' in list, denied);
                    strict_1.default.match(list.withheld, why);
                    strict_1.default.doesNotMatch(list.withheld, /Job|BOLT|Nothing is/u);
                }
            });
            await t.test('who may not see movements gets no figure of an item with lots', async () => {
                const lots = await without('inventory_movement_list', '2027-05-06');
                strict_1.default.ok('withheld' in lots, 'a figure was told of an item with lots');
                // Of an item without lots nothing can be expired.
                const bolts = await without('inventory_movement_list', DAY);
                strict_1.default.ok('groups' in bolts);
                strict_1.default.deepEqual(bolts.groups.flatMap(({ items }) => items.map(({ needed, there, short }) => [needed, there, short])), [['6', '3', '3']]);
            });
            await t.test('2 boxes of an item counted in pieces: not known, and no lot is given to them', async () => {
                const boxes = await job('Job 6', '2', paint, '2027-05-07');
                const lineId = boxes.lineIds[0];
                line.succeeded(await world.invoke('custom_repair_order_lines_update', {
                    recordId: lineId,
                    expectedRevision: (await world.read('custom_repair_order_lines', lineId)).revision,
                    patch: { [`${line_stock_world_js_1.NS}field.custom_repair_order_lines_unit`]: 'BOX' },
                }));
                const that = of('2027-05-07');
                const alone = (await page(that)).html;
                const boxed = [
                    place,
                    'PAINT (PAINT)',
                    '2 BOX',
                    'Not known',
                    'Not known',
                    'Job 6 needs 2 (change the line to EA before it is taken)',
                ];
                strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)(alone), [boxed]);
                strict_1.default.doesNotMatch((0, tracked_stock_world_js_1.words)(alone), /Nothing is short/u);
                // The boxes take nothing away from the line after them.
                await job('Job 7', '5', paint, '2027-05-07');
                strict_1.default.deepEqual((0, daily_stock_world_js_1.sheetRows)((await page(that)).html), [
                    [
                        place,
                        'PAINT (PAINT)',
                        `5 ${line.baseUnit}`,
                        '5',
                        '0',
                        'Job 7 takes 5 (5 of X, expires 2098-01-31)',
                    ],
                    boxed,
                ]);
            });
            await t.test('taken off again: nobody has said', async () => {
                strict_1.default.equal((await (0, daily_stock_world_js_1.choosePicks)(line.app.baseUrl, ORDERS, null)).status, 303);
                strict_1.default.match((0, tracked_stock_world_js_1.words)((await page(day)).html), NOBODY);
                await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['pickList'], false);
                strict_1.default.equal(await settings(), 403);
            });
        }
        finally {
            await line.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
