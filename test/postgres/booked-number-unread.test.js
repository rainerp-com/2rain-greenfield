"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-168 (estimate 459 s)
/**
 * BOOKED-NUMBER-1, review round 1: what bookings keep is an addition to a list
 * of lot and serial numbers, never a condition for it. A bookable type with a
 * rule on which work may use a unit does not answer without a work record, and
 * every form that lists numbers still opens, for its item and for any other.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const booked_number_world_js_1 = require("../helpers/booked-number-world.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const tracked_stock_world_js_1 = require("../helpers/tracked-stock-world.js");
const UNREAD = /Bookings could not be checked here, so a number listed here may/u;
(0, node_test_1.default)('BOOKED-NUMBER-1 unread', { timeout: 900_000 }, async (t) => {
    await (0, booked_number_world_js_1.withBookedNumbers)('booked-number-unread', async (w) => {
        const { runtime, baseUrl } = w.line.app;
        const drill = await w.pages.item('unit', 'Drill');
        const paint = await w.pages.item('batch', 'Paint');
        for (const place of [w.yard, w.line.van]) {
            const at = place === w.yard ? 'D' : 'V';
            await (0, tracked_documents_js_1.comesIn)(w.world, drill, place, [
                [`${at}-1`, '1'],
                [`${at}-2`, '1'],
            ]);
            await (0, tracked_documents_js_1.comesIn)(w.world, paint, place, [[`P-${at}`, '9']]);
        }
        await w.book(await w.tool('D-2', drill), 'Smith');
        await w.book(await w.tool('V-2', drill, w.line.van), 'Smith');
        /** Calls of the read that says what bookings hold, while `run` runs. */
        const gateway = runtime.queryGateway;
        const invoke = gateway.invoke.bind(gateway);
        const asked = async (run) => {
            let reads = 0;
            gateway.invoke = (view, request) => {
                const { arguments: given } = request;
                if ('availability' in given)
                    reads += 1;
                return invoke(view, request);
            };
            try {
                await run();
            }
            finally {
                gateway.invoke = invoke;
            }
            return reads;
        };
        const ship = async (item, fill = {}) => {
            const sale = await w.pages.sell([[item, '1']]);
            return {
                line: sale.lines[0],
                ...(await w.pages.task(w.pages.salesPage(sale.orderId), 'ship_lines', {
                    ship_lines_location: w.yard,
                    ship_lines_reference_kind: `${line_stock_world_js_1.NS}option.shipment_shipping_reference_kind_tracking`,
                    [`ship_lines_quantity@${sale.lines[0]}`]: '1',
                    ...Object.fromEntries(Object.entries(fill).map(([number, value]) => [
                        `ship_lines_numbers@${sale.lines[0]}~${number}`,
                        value,
                    ])),
                })),
            };
        };
        await t.test('BOOKED-NUMBER-1 unread other: Paint, which nobody books, is listed and sold as ever', async () => {
            let review = '';
            const reads = await asked(async () => {
                ({ review } = await ship(paint));
            });
            strict_1.default.match(review, /~P-D"/u, 'the numbers of Paint are not listed');
            strict_1.default.doesNotMatch((0, tracked_stock_world_js_1.words)(review), UNREAD);
            strict_1.default.equal(reads, 0, 'the bookings of a type without Paint were read');
            await (await ship(paint, { 'P-D': '1' })).confirm();
            strict_1.default.deepEqual(await w.held(paint), { 'P-D': '8', 'P-V@out': '9' });
        });
        await t.test('BOOKED-NUMBER-1 unread ship: the numbers are listed, the page says bookings were not checked, D-2 is refused', async () => {
            const { review, line } = await ship(drill);
            strict_1.default.match(review, /~D-1"/u, 'the list of numbers failed');
            strict_1.default.match(review, /~D-2"/u);
            strict_1.default.match((0, tracked_stock_world_js_1.words)(review), UNREAD);
            strict_1.default.ok(line);
            const booked = await (await ship(drill, { 'D-2': '1' })).confirm();
            strict_1.default.match((0, tracked_stock_world_js_1.words)(booked), /Number D-2 is booked, or is out with somebody on a booking, so it is not free to take\. Nothing was moved\./u);
            await (await ship(drill, { 'D-1': '1' })).confirm();
            strict_1.default.deepEqual(await w.held(drill), {
                'D-2': '1',
                'V-1@out': '1',
                'V-2@out': '1',
            });
        });
        await t.test('BOOKED-NUMBER-1 unread forms: Take and Reserve open too', async () => {
            const job = await w.line.order('RP-1', [
                { description: 'Drill', qty: '1', item: drill },
                { description: 'Paint', qty: '1', item: paint },
                { description: 'Another', qty: '1', item: drill },
            ]);
            const at = w.pages.pageOf('custom_repair_order_detail', 'custom_repair_order_get', { record: job.recordId });
            const compositionAction = `${line_stock_world_js_1.NS}action.${line_stock_world_js_1.TAKE}`;
            let taken = { status: 0, html: '' };
            const reads = await asked(async () => {
                taken = await w.pages.page(at, { compositionAction });
            });
            strict_1.default.equal(taken.status, 200, 'Take does not open');
            strict_1.default.match(taken.html, new RegExp(`${job.lineIds[0]}~V-1`, 'u'));
            strict_1.default.match(taken.html, new RegExp(`${job.lineIds[1]}~P-V`, 'u'));
            strict_1.default.equal((0, tracked_stock_world_js_1.words)(taken.html).match(new RegExp(UNREAD, 'gu'))?.length, 2, 'only the lines whose bookings are unknown say so');
            strict_1.default.equal(reads, 1, 'bookings are read once for the page');
            for (const item of [drill, paint]) {
                const sale = await w.pages.sell([[item, '1']]);
                const { review } = await w.pages.task(w.pages.pageOf('sales_order_detail', 'commercial_order_get', {
                    record: sale.orderId,
                    dataset: `${line_stock_world_js_1.NS}dataset.fulfillment_lines`,
                    selected: sale.lines[0],
                    [`select:${line_stock_world_js_1.NS}dataset.fulfillment_lines`]: sale.lines[0],
                }), 'reserve_stock', { quantity: '1', location: w.yard });
                strict_1.default.match(review, /data-stock-numbers=/u, 'Reserve does not open');
                strict_1.default.match(review, item === paint ? />P-D \(/u : />D-2 \(/u);
                strict_1.default.equal(UNREAD.test((0, tracked_stock_world_js_1.words)(review)), item === drill);
            }
        });
        await t.test('BOOKED-NUMBER-1 unread loud: a lost connection or a mistake in the program is still an error', async () => {
            for (const fault of [
                Object.assign(new Error('terminating connection'), {
                    code: '57P01',
                }),
                new TypeError('booking.of is not a function'),
            ]) {
                gateway.invoke = (view, request) => {
                    if ('availability' in request.arguments)
                        throw fault;
                    return invoke(view, request);
                };
                try {
                    await strict_1.default.rejects(runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => runtime.stockNumbers.onHand(view, {
                        company: agent_world_js_1.COMPANY,
                        itemId: drill,
                        locationId: w.yard,
                    })), fault);
                }
                finally {
                    gateway.invoke = invoke;
                }
            }
        });
        await t.test('BOOKED-NUMBER-1 unread one number: the form where a unit gets its number says what two of the same do', async () => {
            const form = async (type) => (0, tracked_stock_world_js_1.words)(await (await fetch(`${baseUrl}/?${new URLSearchParams({ surface: `${line_stock_world_js_1.NS}surface.${type}_form`, [`${line_stock_world_js_1.NS}parameter.${type}_get_legal_entity_scope`]: agent_world_js_1.COMPANY }).toString()}`, line_stock_world_js_1.MANAGER)).text());
            strict_1.default.match(await form('custom_tool'), /“Name” is also the lot or serial number this record has in stock\. .* give no other record of that item the same one/u);
            strict_1.default.doesNotMatch(await form('custom_visit'), /serial number this/u);
        });
    }, { rule: true });
});
