"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-579 (estimate 200 s)
/**
 * SHOP-STOCK-1 on PostgreSQL: an expiry date on a lot, by the pages a person
 * uses, over an owner-built record whose lines take stock. The lot that ends
 * first is offered first; an expired one leaves only on the taker's own yes
 * with a reason; another company and an item without dates behave as before.
 * And stock typed in more than seven days late says the last day possible.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const lot_press_js_1 = require("../helpers/lot-press.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const LOTS = (0, source_report_designs_js_1.lotsReport)();
(0, node_test_1.default)('SHOP-STOCK-1 expiry', { timeout: 600_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('shop-stock-expiry', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'shop-expiry', {
            before: [LOTS, (0, lot_press_js_1.lotButtons)()],
        });
        try {
            const scope = {
                tenantId: w.app.runtime.identity.tenantId,
                environmentId: w.app.runtime.identity.environmentId,
            };
            const owner = await (0, daily_stock_world_js_1.managerIsOwner)(w, pool, scope);
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, owner, agent_world_js_1.COMPANY);
            const make = (0, tracked_documents_js_1.itemsOf)(w);
            const day = async (after) => (await pool.query(`SELECT (north_star_internal.inventory_business_period($1,clock_timestamp())+$2::int)::text AS day`, [scope.tenantId, after])).rows[0].day;
            const [yesterday, soon, later] = [
                await day(-1),
                await day(20),
                await day(80),
            ];
            const at = (item) => `${w.app.baseUrl}/?${new URLSearchParams({ lotExpiry: '', company: agent_world_js_1.COMPANY, ...(item && { item }) }).toString()}`;
            const open = async (url, cookie = line_stock_world_js_1.MANAGER.headers.cookie) => {
                const response = await fetch(url, { headers: { cookie } });
                return { status: response.status, html: await response.text() };
            };
            const press = async (url, form) => {
                const response = await fetch(url, {
                    method: 'POST',
                    redirect: 'manual',
                    headers: { ...line_stock_world_js_1.MANAGER.headers, origin: w.app.baseUrl },
                    body: new URLSearchParams(form),
                });
                return { status: response.status, html: await response.text() };
            };
            const lot = (0, lot_press_js_1.lotPress)(w.app.baseUrl);
            const flour = await make('batch', 'FLOUR');
            await (0, tracked_documents_js_1.comesIn)(w.world, flour, w.van, [
                ['Y', '8'],
                ['Z', '4'],
                ['X', '5'],
            ]);
            const orderPage = (recordId) => `${w.app.baseUrl}/?${new URLSearchParams({
                surface: `${line_stock_world_js_1.NS}surface.custom_repair_order_detail`,
                record: recordId,
                [`${line_stock_world_js_1.NS}parameter.custom_repair_order_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
            }).toString()}`;
            /** What the boxes of Take start with, by lot, in the order shown. */
            const boxes = async (qty) => {
                const order = await w.order(`RP-${(0, node_crypto_1.randomUUID)().slice(0, 6)}`, [
                    { description: 'Flour', qty, item: flour },
                ]);
                const { html } = await press(orderPage(order.recordId), {
                    compositionAction: `${line_stock_world_js_1.NS}action.${line_stock_world_js_1.TAKE}`,
                });
                return [
                    ...html.matchAll(/<input[^>]*name="take-quantity\.[^"~]*~([^"]+)"[^>]*>/gu),
                ].map(([input, lot]) => [
                    lot,
                    /value="([^"]*)"/u.exec(input)?.[1] ?? '',
                ]);
            };
            const takes = async (lots) => {
                const total = lots.reduce((sum, [, q]) => sum + Number(q), 0);
                const order = await w.order(`RP-${(0, node_crypto_1.randomUUID)().slice(0, 6)}`, [
                    { description: 'Flour', qty: String(total), item: flour },
                ]);
                w.succeeded(await w.take(order.recordId, {
                    recordId: order.recordId,
                    quantities: lots.map(([trackingNumber, quantity]) => ({
                        lineId: order.lineIds[0],
                        quantity,
                        trackingNumber,
                    })),
                }));
                const [slip] = await w.slips(order.recordId);
                return () => w.review(slip.id).then((review) => w.post(review));
            };
            await t.test('closed: no page, no date, and the lots are offered as before', async () => {
                strict_1.default.equal((await open(at())).status, 403);
                strict_1.default.equal((await press(at(flour), { act: 'on' })).status, 403);
                strict_1.default.deepEqual(await boxes('7'), [
                    ['X', ''],
                    ['Y', ''],
                    ['Z', ''],
                ]);
            });
            await (0, daily_stock_world_js_1.openDailyStock)(pool, scope, ['lotExpiry']);
            await t.test('the owner turns it on for one item, a lot gets its date, and 7 is 5 of X and 2 of Y', async () => {
                // Open here, and still nothing until the owner adds it.
                strict_1.default.match((await lot(flour, { act: 'date', lot: 'X', expires: soon })).html, /have no expiry date in any company of yours/u);
                strict_1.default.equal((await press(at(flour), { act: 'on' })).status, 303);
                for (const [name, expires] of [
                    ['X', soon],
                    ['Y', later],
                ])
                    strict_1.default.equal((await lot(flour, { act: 'date', lot: name, expires })).given, true);
                const shown = (0, tracked_stock_world_js_1.words)((await open(at(flour))).html);
                strict_1.default.match(shown, new RegExp(`X 5 at [^.]*?${soon}`, 'u'));
                strict_1.default.match(shown, /Kim Specimen/u);
                strict_1.default.deepEqual(await boxes('7'), [
                    ['X', '5'],
                    ['Y', '2'],
                    ['Z', ''],
                ]);
                // More than the dated lots hold: the rest is the person's choice.
                strict_1.default.deepEqual(await boxes('15'), [
                    ['X', '5'],
                    ['Y', '8'],
                    ['Z', ''],
                ]);
            });
            await t.test('two lines of one item share a lot: 4 of X, then 1 of X and 2 of Y, and never more than is there', async () => {
                const order = await w.order('RP-TWO', [
                    { description: 'Flour', qty: '4', item: flour },
                    { description: 'More flour', qty: '3', item: flour },
                ]);
                const [first, second] = order.lineIds;
                const { html } = await press(orderPage(order.recordId), {
                    compositionAction: `${line_stock_world_js_1.NS}action.${line_stock_world_js_1.TAKE}`,
                });
                const start = (line, lot) => new RegExp(`<input[^>]*name="take-quantity\\.${line}~${lot}"[^>]*>`, 'u')
                    .exec(html)?.[0]
                    .match(/value="([^"]*)"/u)?.[1] ?? '';
                strict_1.default.deepEqual([first, second].map((line) => [
                    start(line, 'X'),
                    start(line, 'Y'),
                ]), [
                    ['4', ''],
                    ['1', '2'],
                ]);
                const take = (of) => w.take(order.recordId, {
                    recordId: order.recordId,
                    quantities: of.map(([lineId, trackingNumber, quantity]) => ({
                        lineId,
                        trackingNumber,
                        quantity,
                    })),
                });
                strict_1.default.match(await (0, tracked_documents_js_1.refused)(take([
                    [first, 'X', '4'],
                    [second, 'X', '3'],
                ])), /only 5 of X is on hand where this line takes from, and with the lines before it 7 would be taken/u);
                strict_1.default.equal((await w.slips(order.recordId)).length, 0);
            });
            await t.test('the list names what ends within the days asked, and no undated lot', async () => {
                const within = async (days) => (0, source_report_designs_js_1.reportRows)((await open((0, source_report_designs_js_1.sourceReportUrl)(w.app.baseUrl, LOTS, source_report_designs_js_1.STOCK_LIST, agent_world_js_1.COMPANY, {
                    days: String(days),
                }))).html).flatMap((row) => (row[3] ? [row[3]] : []));
                strict_1.default.deepEqual(await within(19), []);
                strict_1.default.deepEqual(await within(20), ['X']);
                strict_1.default.deepEqual(await within(90), ['X', 'Y']);
            });
            await t.test('an expired lot is offered last and leaves only on a yes with a reason, once', async () => {
                const good = await takes([['X', '1']]);
                strict_1.default.equal((await good()).outcome, 'succeeded');
                strict_1.default.equal((await lot(flour, {
                    act: 'date',
                    lot: 'X',
                    expires: yesterday,
                    reason: 'Read wrong on the box',
                })).given, true);
                strict_1.default.deepEqual(await boxes('7'), [
                    ['Y', '7'],
                    ['Z', ''],
                    ['X', ''],
                ]);
                // More than the good lots hold: the expired one stays empty.
                strict_1.default.deepEqual(await boxes('10'), [
                    ['Y', '8'],
                    ['Z', ''],
                    ['X', ''],
                ]);
                const confirm = await takes([['X', '2']]);
                const why = await (0, tracked_documents_js_1.refused)(confirm());
                strict_1.default.match(why, /INVENTORY_LOT_EXPIRED/u);
                strict_1.default.match(why, new RegExp(`Lot X expired on ${yesterday}, so nothing was taken`, 'u'));
                const yes = (form) => lot(flour, {
                    act: 'allow',
                    lot: 'X',
                    quantity: '2',
                    reason: 'Tested, good for animal feed',
                    ...form,
                });
                strict_1.default.match((await yes({ reason: ' ' })).html, /Fill in “Why”/u);
                strict_1.default.match((await yes({ reason: 'ok' })).html, /Say why/u);
                strict_1.default.match((await w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => w.app.runtime.dailyStock.allow(view, {
                    company: agent_world_js_1.COMPANY,
                    itemId: flour,
                    lot: 'X',
                    expires: soon,
                    quantity: '2',
                    reason: 'Tested, good for animal feed',
                    form: (0, node_crypto_1.randomUUID)(),
                }))) ?? 'the yes was given', /has another date now, or it is not expired/u);
                // A yes for less than is taken does not open it.
                strict_1.default.equal((await yes({ quantity: '1' })).given, true);
                strict_1.default.match(await (0, tracked_documents_js_1.refused)(confirm()), /INVENTORY_LOT_EXPIRED/u);
                strict_1.default.equal((await yes({})).given, true);
                strict_1.default.equal((await confirm()).outcome, 'succeeded');
                // It is used up: the same again is asked again.
                const second = await takes([['X', '2']]);
                strict_1.default.match(await (0, tracked_documents_js_1.refused)(second()), /INVENTORY_LOT_EXPIRED/u);
                const page = (0, tracked_stock_world_js_1.words)((await open(at(flour))).html);
                strict_1.default.match(page, /Kim Specimen .*Tested, good for animal feed 2 on \d{4}-\d{2}-\d{2}/u);
            });
            await t.test('a slip prepared while the lot was good is asked about on the day it is confirmed', async () => {
                const milk = await make('batch', 'MILK');
                await (0, tracked_documents_js_1.comesIn)(w.world, milk, w.van, [['W', '2']], new Date(Date.now() - 5 * 86_400_000).toISOString());
                strict_1.default.equal((await press(at(milk), { act: 'on' })).status, 303);
                strict_1.default.equal((await lot(milk, {
                    act: 'date',
                    lot: 'W',
                    expires: yesterday,
                })).given, true);
                const order = await w.order('RP-AGED', [
                    { description: 'Milk', qty: '2', item: milk },
                ]);
                w.succeeded(await w.take(order.recordId, {
                    recordId: order.recordId,
                    quantities: [
                        {
                            lineId: order.lineIds[0],
                            quantity: '2',
                            trackingNumber: 'W',
                        },
                    ],
                }));
                const [slip] = await w.slips(order.recordId);
                // Prepared three days ago; the lot was good to yesterday.
                await w.ageSlip(slip.id, 3);
                const confirm = async () => w.post(await w.review(slip.id));
                strict_1.default.match(await (0, tracked_documents_js_1.refused)(confirm()), /INVENTORY_LOT_EXPIRED/u);
                // With the yes it goes, and the yes is kept with the day it left.
                strict_1.default.equal((await lot(milk, {
                    act: 'allow',
                    lot: 'W',
                    quantity: '2',
                    reason: 'For the pigs',
                })).given, true);
                strict_1.default.equal((await confirm()).outcome, 'succeeded');
                strict_1.default.match((0, tracked_stock_world_js_1.words)((await open(at(milk))).html), new RegExp(`For the pigs 2 on ${await day(0)}`, 'u'));
            });
            await t.test('off again: everything is as before, and the dates are kept', async () => {
                strict_1.default.equal((await press(at(flour), { act: 'off' })).status, 303);
                const confirm = await takes([['X', '1']]);
                strict_1.default.equal((await confirm()).outcome, 'succeeded');
                strict_1.default.deepEqual((await boxes('3')).map(([lot]) => lot), ['X', 'Y', 'Z']);
                strict_1.default.equal((await press(at(flour), { act: 'on' })).status, 303);
                strict_1.default.deepEqual((await boxes('3')).map(([lot]) => lot), ['Y', 'Z', 'X']);
            });
            await t.test('SHOP-STOCK-1 late: eight days late is refused with the last day possible', async () => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const effective = new Date(Date.now() - 8 * 86_400_000);
                await w.world.create('inventory_transaction', {
                    actor_id: 'fixture',
                    effective_at: effective.toISOString(),
                    recorded_at: new Date().toISOString(),
                    reason_code: 'SETUP',
                    reason_narrative: 'Found the slip later',
                    source_id: recordId,
                    source_type: 'inventoryTransaction',
                    state: `${line_stock_world_js_1.NS}option.inventory_transaction_state_draft`,
                    type: `${line_stock_world_js_1.NS}option.inventory_transaction_type_adjustment`,
                }, {}, recordId);
                await w.world.create('inventory_transaction_line', {
                    item_id: w.item,
                    to_location_id: w.van,
                    line_number: '1',
                    quantity: '1',
                    unit_id: w.baseUnit,
                }, { transaction: recordId });
                const why = async () => {
                    const failure = await w.world
                        .invoke('inventory_transaction_post', {
                        recordId,
                        expectedRevision: 1,
                    })
                        .catch((error) => error);
                    return (0, plain_refusals_js_1.plainRefusalSentence)(failure) ?? String(failure);
                };
                strict_1.default.match(await why(), new RegExp(`at most 7 days late, .*The last day possible today is ${await day(-7)}\\.`, 'u'));
                // Closed through three days ago: that day is not named any more.
                const lock = `${line_stock_world_js_1.NS}entity.inventory_period_lock`;
                await pool.query(`UPDATE ${w.table(lock)} SET ${w.column(lock, `${line_stock_world_js_1.NS}field.inventory_period_lock_closed_through`)} =
                 (SELECT min(at)-interval '1 millisecond' FROM generate_series(date_trunc('minute',clock_timestamp())-interval '6 days',clock_timestamp(),interval '1 minute') at
                   WHERE north_star_internal.inventory_business_period($1,at)::text=$2)`, [scope.tenantId, await day(-2)]);
                strict_1.default.match(await why(), new RegExp(`The last day possible today is ${await day(-2)}, because the books are closed before it`, 'u'));
                // A slip: nobody types its day. The limit is set to today only.
                const tea = await make('none', 'TEA');
                const inAt = new Date(Date.now() - 2 * 86_400_000).toISOString();
                const came = (0, node_crypto_1.randomUUID)();
                await w.world.create('inventory_transaction', {
                    actor_id: 'fixture',
                    effective_at: inAt,
                    recorded_at: new Date().toISOString(),
                    reason_code: 'SETUP',
                    reason_narrative: 'Came earlier',
                    source_id: came,
                    source_type: 'inventoryTransaction',
                    state: `${line_stock_world_js_1.NS}option.inventory_transaction_state_draft`,
                    type: `${line_stock_world_js_1.NS}option.inventory_transaction_type_adjustment`,
                }, {}, came);
                await w.world.create('inventory_transaction_line', {
                    item_id: tea,
                    to_location_id: w.van,
                    line_number: '1',
                    quantity: '1',
                    unit_id: 'EA',
                }, { transaction: came });
                await pool.query(`UPDATE ${w.table(lock)} SET ${w.column(lock, `${line_stock_world_js_1.NS}field.inventory_period_lock_closed_through`)} = NULL`);
                w.succeeded((await w.world.invoke('inventory_transaction_post', {
                    recordId: came,
                    expectedRevision: 1,
                })));
                const order = await w.order('RP-LATE', [
                    { description: 'Tea', qty: '1', item: tea },
                ]);
                w.succeeded(await w.take(order.recordId));
                const [slip] = await w.slips(order.recordId);
                await w.ageSlip(slip.id, 1);
                await pool.query('UPDATE platform.inventory_posting_configurations SET maximum_backdate_days = 0');
                const failure = await w.review(slip.id).then((review) => w.post(review).catch((error) => error), (error) => error);
                strict_1.default.match((0, plain_refusals_js_1.plainRefusalSentence)(failure) ?? String(failure), new RegExp(`This was prepared on ${await day(-1)}, .*Discard it and prepare it again today`, 'u'));
            });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
