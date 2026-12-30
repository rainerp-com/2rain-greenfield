"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-530 (estimate 256 s)
/**
 * LOT-SERIAL-2, review round 1. Take on a record an owner built: its drafted
 * slip is a stock line, so it fixes the item's Tracking; and every number at
 * the place is reached, however many there are.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const stock_tracking_screens_js_1 = require("../../packages/postgres-provider/src/stock-tracking-screens.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_speed_answers_js_1 = require("../helpers/stock-speed-answers.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const MANY = 130;
const serial = (index) => `T-${String(index).padStart(3, '0')}`;
(0, node_test_1.default)('LOT-SERIAL-2 take', { timeout: 600_000 }, async (t) => {
    // STOCK-SPEED-1: the stock functions as they stood say the same of numbers.
    const twins = (0, stock_speed_answers_js_1.answersBeforeAndNow)(false);
    await (0, postgres_js_1.withEphemeralPostgres)('stock-tracking-take', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'stock-tracking-take');
        twins.begin();
        try {
            const scope = {
                tenantId: w.app.runtime.identity.tenantId,
                environmentId: w.app.runtime.identity.environmentId,
            };
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
            const make = (0, tracked_documents_js_1.itemsOf)(w);
            const follow = async (item, mode) => {
                const { revision } = await w.world.read('item', item);
                return w.world.invoke('item_update', {
                    recordId: item,
                    expectedRevision: revision,
                    patch: {
                        [`${line_stock_world_js_1.NS}field.item_tracking`]: `${line_stock_world_js_1.NS}option.item_tracking_${mode}`,
                    },
                });
            };
            const note = (item) => w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, async (view) => {
                const { values } = await w.world.read('item', item);
                return w.app.runtime.stockTracking.itemNote(view, {
                    entityId: `${line_stock_world_js_1.NS}entity.item`,
                    recordId: item,
                    values,
                });
            });
            await t.test('LOT-SERIAL-2 take: a drafted slip of an owner-built document fixes Tracking', async () => {
                const item = await make('none', 'SLIP');
                strict_1.default.equal(await note(item), stock_tracking_screens_js_1.ITEM_TRACKING_NOTES.chooseFirst);
                const order = await w.order('RP-S', [
                    { description: 'Drafted', qty: '2', item },
                ]);
                w.succeeded(await w.world.invoke(line_stock_world_js_1.TAKE, { recordId: order.recordId }));
                strict_1.default.equal((await w.slips(order.recordId)).length, 1);
                strict_1.default.equal(await note(item), stock_tracking_screens_js_1.ITEM_TRACKING_NOTES.fixedNone);
                strict_1.default.match(await (0, tracked_documents_js_1.refused)(follow(item, 'batch')), /Tracking cannot change once the item has stock movements/u);
            });
            await t.test('LOT-SERIAL-2 take: a number past the list is typed and taken; an absent one is named', async () => {
                const item = await make('unit', 'METER');
                await (0, tracked_documents_js_1.comesIn)(w.world, item, w.van, Array.from({ length: MANY }, (_, index) => [
                    serial(index + 1),
                    '1',
                ]));
                const order = await w.order('RP-M', [
                    { description: 'Meters', qty: '2', item },
                ]);
                const line = order.lineIds[0];
                const at = `${w.app.baseUrl}/?${new URLSearchParams({
                    surface: `${line_stock_world_js_1.NS}surface.custom_repair_order_detail`,
                    record: order.recordId,
                    [`${line_stock_world_js_1.NS}parameter.custom_repair_order_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                }).toString()}`;
                const page = async (form) => (await fetch(at, {
                    method: 'POST',
                    headers: { ...line_stock_world_js_1.MANAGER.headers, origin: w.app.baseUrl },
                    body: new URLSearchParams(form),
                })).text();
                const hidden = (html, name) => {
                    const value = new RegExp(`name="${name}" value="([^"]*)"`, 'u').exec(html)?.[1];
                    strict_1.default.ok(value, `no ${name}: ${(0, tracked_stock_world_js_1.words)(html).slice(-900)}`);
                    return value;
                };
                const compositionAction = `${line_stock_world_js_1.NS}action.${line_stock_world_js_1.TAKE}`;
                const opened = await page({ compositionAction });
                strict_1.default.match((0, tracked_stock_world_js_1.words)(opened), /100 of the 130 numbers here are listed\. Type any other one\./u);
                const typed = {
                    compositionAction,
                    taskToken: hidden(opened, 'taskToken'),
                    taskStage: 'prepare',
                };
                const absent = await page({
                    ...typed,
                    [`take-number.${line}`]: 'T-999',
                });
                strict_1.default.match((0, tracked_stock_world_js_1.words)(absent), /T-999 is not on hand here/u);
                const review = await page({
                    ...typed,
                    [`take-quantity.${line}~${serial(1)}`]: '1',
                    [`take-number.${line}`]: 't-129',
                });
                await page({
                    ...typed,
                    taskStage: 'confirm',
                    preparedId: hidden(review, 'preparedId'),
                });
                const [slip] = await w.slips(order.recordId);
                strict_1.default.ok(slip, (0, tracked_stock_world_js_1.words)(review).slice(-900));
                const { review: slipReview } = await w.review(slip.id);
                strict_1.default.deepEqual(slipReview.rows
                    .map((row) => row.find((cell) => /^T-/iu.test(String(cell))))
                    .toSorted(), ['T-001', 't-129']);
                // Confirmed, both serials leave. Of a lot of 5 two slips of 4 are
                // prepared: the first leaves, the second is refused.
                const sent = await w.post(await w.review(slip.id));
                strict_1.default.equal(sent.outcome, 'succeeded', JSON.stringify(sent));
                const lot = await make('batch', 'GLUE');
                await (0, tracked_documents_js_1.comesIn)(w.world, lot, w.van, [
                    ['L-1', '5'],
                    ['L-2', '3'],
                ]);
                const prepared = [];
                for (const name of ['RP-L', 'RP-K']) {
                    const glue = await w.order(name, [
                        { description: 'Glue', qty: '4', item: lot },
                    ]);
                    w.succeeded(await w.world.invoke(line_stock_world_js_1.TAKE, {
                        recordId: glue.recordId,
                        quantities: [
                            {
                                lineId: glue.lineIds[0],
                                quantity: '4',
                                trackingNumber: 'L-1',
                            },
                        ],
                    }));
                    prepared.push((await w.slips(glue.recordId))[0].id);
                }
                const confirmed = (id) => (0, tracked_documents_js_1.refused)(w.review(id).then((read) => w.post(read)));
                strict_1.default.equal(await confirmed(prepared[0]), 'not refused');
                strict_1.default.notEqual(await confirmed(prepared[1]), 'not refused');
                // The assistant sends the same names and gets the same words.
                const second = await w.order('RP-N', [
                    { description: 'Meters', qty: '2', item },
                ]);
                strict_1.default.match(await (0, tracked_documents_js_1.refused)(w.world.invoke(line_stock_world_js_1.TAKE, {
                    recordId: second.recordId,
                    quantities: [
                        {
                            lineId: second.lineIds[0],
                            quantity: '1',
                            trackingNumber: 'T-999',
                        },
                    ],
                })), /Line 1: number T-999 is not on hand where this line takes from/u);
            });
            twins.same({ check: 2, finish: 2 });
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME).finally(() => twins.stop());
});
