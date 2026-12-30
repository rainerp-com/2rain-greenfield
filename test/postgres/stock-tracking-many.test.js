"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-345 (estimate 144 s)
/**
 * LOT-SERIAL-2, review round 1: 600 serials of one item at one place. A page
 * lists the first hundred, says how many there are, and any other is typed;
 * "not on hand" is said only of a number that was looked up and is not there.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const ns = 'northstar.app';
const COUNT = 600;
const serial = (index) => `M-${String(index).padStart(4, '0')}`;
(0, node_test_1.default)('LOT-SERIAL-2 many', { timeout: 600_000 }, async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const w = await (0, tracked_stock_world_js_1.trackedStockWorld)(f);
        const meter = await w.item('unit', 'Meter');
        const recordId = (0, node_crypto_1.randomUUID)();
        const document = await f.create('inventory_transaction', {
            type: `${ns}:option.inventory_transaction_type_adjustment`,
            state: `${ns}:option.inventory_transaction_state_draft`,
            reason_code: 'COUNTED',
            reason_narrative: 'Six hundred meters',
            source_type: 'inventoryTransaction',
            source_id: recordId,
            effective_at: new Date().toISOString(),
            recorded_at: new Date().toISOString(),
            actor_id: 'fixture',
        }, {}, true, recordId);
        for (let at = 0; at < COUNT; at += 8)
            await Promise.all(Array.from({ length: Math.min(8, COUNT - at) }, (_, step) => f.create('inventory_transaction_line', {
                line_number: String(at + step + 1),
                item_id: meter,
                to_location_id: f.location,
                quantity: '1',
                unit_id: 'EA',
                tracking_number: serial(at + step + 1),
            }, { transaction: recordId })));
        await w.operate('inventory_transaction_post', document);
        strict_1.default.equal(Object.keys(await w.stock(meter)).length, COUNT);
        const ship = async (fill) => {
            const order = await w.sell([[meter, '1']]);
            const line = order.lines[0];
            const started = performance.now();
            const task = await w.task(w.salesPage(order.orderId), 'ship_lines', {
                ship_lines_location: f.location,
                ship_lines_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
                [`ship_lines_quantity@${line}`]: '1',
                ...fill(line),
            });
            return { ...task, line, milliseconds: performance.now() - started };
        };
        await t.test('LOT-SERIAL-2 many: the list says how many there are, and number 550 is typed and shipped', async (inner) => {
            const run = await ship((line) => ({
                [`ship_lines_numbers@${line}`]: 'm-0550',
            }));
            strict_1.default.match((0, tracked_stock_world_js_1.words)(run.review), /M-0550/iu, (0, tracked_stock_world_js_1.words)(run.review).slice(-900));
            strict_1.default.doesNotMatch((0, tracked_stock_world_js_1.words)(run.review), /not on hand/u);
            await run.confirm();
            const left = await w.stock(meter);
            strict_1.default.equal(left[serial(550)], undefined, 'M-0550 did not leave');
            strict_1.default.equal(Object.keys(left).length, COUNT - 1);
            inner.diagnostic(`open and review over ${String(COUNT)} serials: ${run.milliseconds.toFixed(0)} ms`);
            const unknown = await ship((line) => ({
                [`ship_lines_numbers@${line}`]: 'M-0999',
            }));
            strict_1.default.match((0, tracked_stock_world_js_1.words)(unknown.review), /100 of the 599 numbers here are listed\. Type any other one\./u);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(unknown.review), /M-0999 is not on hand here/u);
        });
        await t.test('LOT-SERIAL-2 many: a number past the list is held, and is then kept for its order', async () => {
            const order = await w.sell([[meter, '1']]);
            const id = `${ns}:dataset.fulfillment_lines`;
            const at = new URL(w.salesPage(order.orderId));
            at.searchParams.set('dataset', id);
            at.searchParams.set('selected', order.lines[0]);
            at.searchParams.set(`select:${id}`, order.lines[0]);
            const held = await w.task(at.href, 'reserve_stock', {
                quantity: '1',
                location: f.location,
                reserve_number: serial(540),
            });
            strict_1.default.doesNotMatch((0, tracked_stock_world_js_1.words)(held.review), /not on hand/u);
            await held.confirm();
            const other = await ship((line) => ({
                [`ship_lines_numbers@${line}`]: serial(540),
            }));
            strict_1.default.match((0, tracked_stock_world_js_1.words)(other.review), /M-0540 is here, but it is kept for something else/u);
        });
    });
});
