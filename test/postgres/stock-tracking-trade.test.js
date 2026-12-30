"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-311 (estimate 122 s)
/**
 * LOT-SERIAL-2: lot and serial numbers on the built-in purchase and sale, over
 * the application's own pages: received (several numbers on one order line),
 * sent back to the supplier, reserved, shipped and corrected.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const stock_number_trace_js_1 = require("../../packages/postgres-provider/src/stock-number-trace.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const order_entry_fixture_js_1 = require("../helpers/order-entry-fixture.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const ns = 'northstar.app';
(0, node_test_1.default)('LOT-SERIAL-2 trade', { timeout: 600_000 }, async (t) => {
    await (0, order_entry_fixture_js_1.withOrderEntryFixture)(async (f) => {
        const w = await (0, tracked_stock_world_js_1.trackedStockWorld)(f);
        const drill = await w.item('unit', 'Drill');
        const paint = await w.item('batch', 'Paint');
        const plain = await w.item('none', 'Rag');
        const order = await w.buy([
            [drill, '5', '40'],
            [paint, '20', '3'],
            [plain, '10', '1'],
        ]);
        const [drills, paints, plains] = order.lines;
        const receipt = (fill) => w.task(w.purchasePage(order.orderId), 'receive_lines_known', {
            receive_lines_location: f.location,
            receive_lines_currency: 'CAD',
            [`receive_lines_quantity@${drills}`]: '5',
            [`receive_lines_cost@${drills}`]: '40',
            [`receive_lines_quantity@${paints}`]: '20',
            [`receive_lines_cost@${paints}`]: '3',
            [`receive_lines_quantity@${plains}`]: '10',
            [`receive_lines_cost@${plains}`]: '1',
            ...fill,
        });
        await t.test('LOT-SERIAL-2 receive: a followed line without its numbers is not received', async () => {
            const without = await receipt({});
            strict_1.default.match((0, tracked_stock_world_js_1.words)(without.review), /serial number of each piece/u);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(without.review), /Give the lot number/u);
            const short = await receipt({
                [`receive_lines_numbers@${drills}`]: 'D-1\nD-2',
                [`receive_lines_numbers@${paints}`]: 'P-7',
            });
            strict_1.default.match((0, tracked_stock_world_js_1.words)(short.review), /add up to 2, and the quantity is 5/u);
            strict_1.default.deepEqual(await w.stock(drill), {});
        });
        await t.test('LOT-SERIAL-2 receive: several numbers on one line are several rows that add up', async () => {
            const run = await receipt({
                [`receive_lines_numbers@${drills}`]: 'D-1\nD-2\nD-3\nd-4\nD-5',
                [`receive_lines_numbers@${paints}`]: 'P-7 = 12\nP-8 = 8',
            });
            strict_1.default.match((0, tracked_stock_world_js_1.words)(run.review), /P-7/u);
            const done = await (0, pool_of_one_js_1.onPoolOfOne)('receiving serials and lots', () => run.confirm());
            strict_1.default.deepEqual(await w.stock(drill), { 'D-1': '1', 'D-2': '1', 'D-3': '1', 'D-4': '1', 'D-5': '1' }, (0, tracked_stock_world_js_1.words)(done).slice(0, 800));
            strict_1.default.deepEqual(await w.stock(paint), { 'P-7': '12', 'P-8': '8' });
            strict_1.default.deepEqual(await w.stock(plain), { '-': '10' });
        });
        const receipts = `${ns}:dataset.purchasing_receipts`;
        let firstReceipt = '';
        const receivedPage = async () => {
            const { html } = await w.page(w.purchasePage(order.orderId));
            const id = new RegExp(`name="select:${receipts}" value="([^"]+)"|select%3A[^"]*purchasing_receipts=([0-9a-f-]{36})`, 'u').exec(html);
            const receiptId = id?.[1] ?? id?.[2];
            strict_1.default.ok(receiptId, 'the order lists its receipt');
            return { at: w.purchasePage(order.orderId, receiptId), receiptId };
        };
        await t.test('LOT-SERIAL-2 supplier return: only what came in on the line and is still here', async () => {
            const { at, receiptId } = await receivedPage();
            firstReceipt = receiptId;
            const came = await w.movementsOf(receiptId);
            strict_1.default.equal(came.length, 8, 'five serials, two lots, one plain line');
            const open = await w.page(at);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(open.html), /D-3/u);
            const started = await w.page(at, {
                compositionAction: `${ns}:action.return_to_supplier`,
            });
            const rows = [
                ...started.html.matchAll(/return_to_supplier_quantity@([0-9a-f-]{36})/gu),
            ].map((match) => match[1]);
            strict_1.default.equal(new Set(rows).size, 8);
            const rowOf = (number) => {
                const at_ = started.html
                    .split('data-task-row="')
                    .find((part) => part.includes(`>${number}<`) || part.includes(` ${number}<`));
                strict_1.default.ok(at_, `no row for ${number}`);
                return at_.slice(0, 36);
            };
            const back = await w.task(at, 'return_to_supplier', {
                [`return_to_supplier_quantity@${rowOf('D-5')}`]: '1',
                [`return_to_supplier_quantity@${rowOf('P-8')}`]: '5',
                return_to_supplier_reason: 'Dented',
            });
            const done = await back.confirm();
            strict_1.default.deepEqual(await w.stock(drill), { 'D-1': '1', 'D-2': '1', 'D-3': '1', 'D-4': '1' }, (0, tracked_stock_world_js_1.words)(done).slice(0, 800));
            strict_1.default.deepEqual(await w.stock(paint), { 'P-7': '12', 'P-8': '3' });
        });
        const sale = await w.sell([
            [drill, '2'],
            [paint, '7'],
            [plain, '4'],
        ]);
        const [sold, soldPaint, soldPlain] = sale.lines;
        const ship = (fill) => w.task(w.salesPage(sale.orderId), 'ship_lines', {
            ship_lines_location: f.location,
            ship_lines_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
            ...fill,
        });
        await t.test('LOT-SERIAL-2 ship: the number is chosen from what is on hand at that place', async () => {
            const open = await ship({
                [`ship_lines_quantity@${sold}`]: '2',
                [`ship_lines_numbers@${sold}~D-1`]: '1',
                [`ship_lines_numbers@${sold}~D-5`]: '1',
                [`ship_lines_quantity@${soldPaint}`]: '7',
                [`ship_lines_numbers@${soldPaint}~P-8`]: '7',
            });
            strict_1.default.match(open.form, /ship_lines_numbers@[0-9a-f-]+~D-1/u);
            strict_1.default.doesNotMatch(open.form, /~D-5/u, 'what went back is not offered');
            strict_1.default.match((0, tracked_stock_world_js_1.words)(open.review), /D-5 is not on hand here/u);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(open.review), /Only 3 of P-8 can be taken here/u);
        });
        await t.test('LOT-SERIAL-2 ship: two serials and one lot from two', async () => {
            const run = await ship({
                [`ship_lines_quantity@${sold}`]: '2',
                [`ship_lines_numbers@${sold}~D-1`]: '1',
                [`ship_lines_numbers@${sold}~D-2`]: '1',
                [`ship_lines_quantity@${soldPaint}`]: '7',
                [`ship_lines_numbers@${soldPaint}~P-7`]: '5',
                [`ship_lines_numbers@${soldPaint}~P-8`]: '2',
                [`ship_lines_quantity@${soldPlain}`]: '4',
            });
            const done = await (0, pool_of_one_js_1.onPoolOfOne)('shipping serials and a lot', () => run.confirm());
            strict_1.default.deepEqual(await w.stock(drill), { 'D-3': '1', 'D-4': '1' }, (0, tracked_stock_world_js_1.words)(done).slice(0, 800));
            strict_1.default.deepEqual(await w.stock(paint), { 'P-7': '7', 'P-8': '1' });
            strict_1.default.deepEqual(await w.stock(plain), { '-': '6' });
        });
        await t.test('LOT-SERIAL-2 hold: a held number is not shipped or taken by another', async () => {
            const second = await w.sell([[drill, '1']]);
            const third = await w.sell([[drill, '1']]);
            const id = `${ns}:dataset.fulfillment_lines`;
            const at = new URL(w.salesPage(second.orderId));
            at.searchParams.set('dataset', id);
            at.searchParams.set('selected', second.lines[0]);
            at.searchParams.set(`select:${id}`, second.lines[0]);
            const none = await w.task(at.href, 'reserve_stock', {
                quantity: '1',
                location: f.location,
            });
            strict_1.default.match((0, tracked_stock_world_js_1.words)(none.review), /serial number of each piece/u);
            const held = await w.task(at.href, 'reserve_stock', {
                quantity: '1',
                location: f.location,
                reserve_number: 'D-3',
            });
            await held.confirm();
            // D-3 is kept: another order is offered D-4 only.
            const other = await w.task(w.salesPage(third.orderId), 'ship_lines', {
                ship_lines_location: f.location,
                ship_lines_reference_kind: `${ns}:option.shipment_shipping_reference_kind_tracking`,
                [`ship_lines_quantity@${third.lines[0]}`]: '1',
                [`ship_lines_numbers@${third.lines[0]}~D-3`]: '1',
            });
            strict_1.default.doesNotMatch(other.form, /~D-3/u);
            strict_1.default.match(other.form, /~D-4/u);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(other.review), /D-3 is here, but it is kept for something else/u);
        });
        // The sale's own shipment, read before any correction joins the order.
        let sent;
        const corrections = async () => {
            const shipped = (sent ??= await w.lastShipment(sale.orderId));
            const left = await w.movementsOf(shipped.shipmentId);
            const correction = async (kind, from, number, item, quantity, orderLine) => {
                const header = await f.create('shipment', {
                    state: `${ns}:option.shipment_state_draft`,
                    kind: `${ns}:option.shipment_kind_${kind}`,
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
                    ...(number === null ? {} : { tracking_number: number }),
                }, {
                    shipment: header.recordId,
                    order_line: orderLine,
                    reservation: shipped.reservations.get(from.line),
                });
                return header;
            };
            return { left, correction };
        };
        await t.test('LOT-SERIAL-2 shipment correction: only the number that left comes back', async () => {
            const { left, correction } = await corrections();
            const d1 = left.find((row) => row.number === 'D-1');
            const p7 = left.find((row) => row.number === 'P-7');
            await w.operate('shipment_post', await correction('correction', d1, 'd-1', drill, '1', sold));
            await w.operate('shipment_post', await correction('correction', p7, 'P-7', paint, '3', soldPaint));
            strict_1.default.deepEqual(await w.stock(drill), {
                'D-1': '1',
                'D-3': '1',
                'D-4': '1',
            });
            strict_1.default.deepEqual(await w.stock(paint), { 'P-7': '10', 'P-8': '1' });
        });
        await t.test('LOT-SERIAL-2 count: each number is counted on a line of its own', async () => {
            const counted = await w.count(f.location, async (lines) => {
                const mine = lines.filter((line) => [drill, paint].includes(line.item));
                strict_1.default.deepEqual(mine.map((line) => line.number).toSorted(), ['D-1', 'D-3', 'D-4', 'P-7', 'P-8'], 'Start lists every number that is on hand');
                return new Map(lines.map((line) => [
                    line.id,
                    // D-4 is missing; two of lot P-7 were spilt; the rest is right.
                    line.number === 'D-4'
                        ? '0'
                        : line.number === 'P-7'
                            ? '8'
                            : line.expected,
                ]));
            }, [
                // A serial nobody had on the books was found.
                { item: drill, number: 'D-77', physical: '1' },
            ]);
            strict_1.default.deepEqual(await w.stock(drill), {
                'D-1': '1',
                'D-3': '1',
                'D-77': '1',
            });
            strict_1.default.deepEqual(await w.stock(paint), { 'P-7': '8', 'P-8': '1' });
            const posted = await w.movementsOf(counted);
            strict_1.default.equal(posted.find((row) => row.number === 'D-1')?.quantity, '0', 'a serial found where it belongs moves nothing');
            await strict_1.default.rejects(w.count(f.location, async (lines) => new Map(lines.map((line) => [line.id, line.expected])), [{ item: drill, number: null, physical: '3' }]), (0, tracked_stock_world_js_1.trackingRefusal)('INVENTORY_TRACKING_NUMBER_REQUIRED'), 'a followed product was counted without its numbers');
        });
        await t.test('LOT-SERIAL-2 counter sale: the numbers handed over are the ones chosen', async () => {
            const over = await w.sell([
                [drill, '1'],
                [paint, '3'],
            ], false);
            const [one, three] = over.lines;
            const counter = (fill) => w.task(w.salesPage(over.orderId), 'counter_sale_account', {
                counter_location: f.location,
                [`counter_quantity@${one}`]: '1',
                [`counter_quantity@${three}`]: '3',
                ...fill,
            });
            const without = await counter({});
            strict_1.default.match((0, tracked_stock_world_js_1.words)(without.review), /serial number of each piece/u);
            const run = await counter({
                [`counter_numbers@${one}~D-77`]: '1',
                [`counter_numbers@${three}~P-7`]: '2',
                [`counter_numbers@${three}~P-8`]: '1',
            });
            const done = await run.confirm();
            strict_1.default.deepEqual(await w.stock(drill), { 'D-1': '1', 'D-3': '1' }, (0, tracked_stock_world_js_1.words)(done).slice(0, 800));
            strict_1.default.deepEqual(await w.stock(paint), { 'P-7': '6' });
        });
        await t.test('LOT-SERIAL-2 trace: only what the reader may see, and never a name they may not', async () => {
            const { queryGateway } = f.app.runtime;
            // The read runs only as the application's own database login.
            const { host, port, database } = f.pool.options;
            const runtimePool = new pg_1.default.Pool({
                host,
                port,
                database,
                user: 'north_star_runtime',
                max: 2,
            });
            runtimePool.on('error', () => undefined);
            t.after(() => runtimePool.end());
            const asked = { number: 'd-1', itemId: null, companies: [f.scope] };
            const traceWithout = (denied) => f.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, stock_number_trace_js_1.stockNumberTraceRead)(runtimePool, {
                ...queryGateway,
                invoke: ((v, request) => {
                    if (request.queryId.startsWith(`${ns}:query.${denied}_`))
                        throw new semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError(denied, v);
                    return queryGateway.invoke(v, request);
                }),
            })(view, asked));
            const whole = await traceWithout('nothing');
            strict_1.default.equal(whole.found.length, 1);
            const [first] = whole.found[0].movements;
            strict_1.default.equal(first.what, 'Received from the supplier');
            strict_1.default.ok(first.party?.open);
            const blind = await traceWithout('inventory_movement');
            strict_1.default.deepEqual(blind, {
                found: [],
                withheld: [f.scope],
                more: false,
            });
            const strangers = await traceWithout('party');
            strict_1.default.deepEqual(strangers.found[0].movements.flatMap((m) => m.party ? [[m.party.label, m.party.open]] : []), whole.found[0].movements.flatMap((m) => m.party ? [['a record you cannot open', false]] : []));
        });
        const adjusted = async (number, quantity) => {
            const adjustmentId = (0, node_crypto_1.randomUUID)();
            const adjustment = await f.create('inventory_transaction', {
                type: `${ns}:option.inventory_transaction_type_adjustment`,
                state: `${ns}:option.inventory_transaction_state_draft`,
                reason_code: 'SCRAP',
                reason_narrative: 'Found or taken',
                source_type: 'inventoryTransaction',
                source_id: adjustmentId,
                effective_at: new Date().toISOString(),
                recorded_at: new Date().toISOString(),
                actor_id: 'fixture',
            }, {}, true, adjustmentId);
            await f.create('inventory_transaction_line', {
                line_number: '1',
                item_id: drill,
                ...(quantity.startsWith('-')
                    ? { from_location_id: f.location }
                    : { to_location_id: f.location }),
                quantity,
                unit_id: 'EA',
                tracking_number: number,
            }, { transaction: adjustment.recordId });
            return adjustment;
        };
        // Two pieces nobody holds, so nothing below is refused for being short.
        for (const number of ['D-7', 'D-8'])
            await w.operate('inventory_transaction_post', await adjusted(number, '1'));
        // The refusals come last, each a step of its own: a number that got past
        // one would change what every later step finds.
        await t.test('LOT-SERIAL-2 supplier return: another number never goes back in its place', async () => {
            const came = await w.movementsOf(firstReceipt);
            // The same goods as another number: the reviewed number is the
            // movement's own, whatever a record says.
            const d4 = came.find((row) => row.number === 'D-4');
            const header = await f.create('goods_receipt', {
                state: `${ns}:option.goods_receipt_state_draft`,
                kind: `${ns}:option.goods_receipt_kind_supplier_return`,
                effective_at: new Date().toISOString(),
                location_id: f.location,
                reason_code: 'RETURN_TO_SUPPLIER',
                reason_narrative: 'Another number',
            }, { order: order.orderId, supersedes: firstReceipt });
            await f.create('goods_receipt_line', {
                line_number: '1',
                item_id: drill,
                quantity: '-1',
                unit_id: 'EA',
                cost_status: `${ns}:option.goods_receipt_line_cost_status_known`,
                unit_cost: '40',
                currency: 'CAD',
                reversal_of_movement_id: d4.id,
                tracking_number: 'D-8',
            }, { receipt: header.recordId, order_line: drills });
            await strict_1.default.rejects(w.operate('goods_receipt_return', header, 'manager'), (0, tracked_stock_world_js_1.trackingRefusal)('INVENTORY_TRACKING_NUMBER_NOT_THE_SAME'), 'another number went back in place of the one that came in');
        });
        await t.test('LOT-SERIAL-2 shipment correction: a number that never left never comes back', async () => {
            const { left, correction } = await corrections();
            const d2 = left.find((row) => row.number === 'D-2');
            await strict_1.default.rejects(w.operate('shipment_post', await correction('correction', d2, 'D-9', drill, '1', sold)), (0, tracked_stock_world_js_1.trackingRefusal)('INVENTORY_TRACKING_NUMBER_NOT_THE_SAME'), 'a serial that never left came back');
            await strict_1.default.rejects(w.operate('shipment_post', await correction('correction', d2, null, drill, '1', sold)), (0, tracked_stock_world_js_1.trackingRefusal)('INVENTORY_TRACKING_NUMBER_NOT_THE_SAME'), 'a serial came back without its number');
        });
        await t.test('LOT-SERIAL-2 hold: a held number is not taken by a door that offers nothing', async () => {
            // The kernel keeps it, whatever a form offered.
            const adjustment = await adjusted('D-3', '-1');
            await strict_1.default.rejects(w.operate('inventory_transaction_post', adjustment), (0, tracked_stock_world_js_1.trackingRefusal)('FULFILLMENT_RESERVATION_SHORTAGE'), 'a held serial was taken for something else');
        });
    });
});
