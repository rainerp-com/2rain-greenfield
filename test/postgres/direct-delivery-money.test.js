"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-510 (estimate 220 s)
/**
 * DROP-SHIP-1 on PostgreSQL: what the supplier delivers straight to the
 * customer, in the books. By hand, with 5 of the same item on the shelf at
 * 50.00 all the while:
 *
 * | step                              | shelf | stock  | to be billed | cost of sales |
 * | 5 to the shelf at 50.00           |     5 | 250.00 |       250.00 |          0.00 |
 * | 1 of 2 delivered at 80.00         |     5 | 250.00 |       330.00 |         80.00 |
 * | the other one                     |     5 | 250.00 |       410.00 |        160.00 |
 * | the second delivery taken back    |     5 | 250.00 |       330.00 |         80.00 |
 * | delivered again                   |     5 | 250.00 |       410.00 |        160.00 |
 * | the supplier bills the first, 80  |     5 | 250.00 |       330.00 |        160.00 |
 * | 1 for another record, now closed  |     5 | 250.00 |       410.00 |        240.00 |
 * | the customer brings 1 of 2 back   |     6 | 330.00 |       410.00 |        160.00 |
 *
 * The two are billed to the customer at 120.00 each: 240.00, profit 80.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const postgres_js_1 = require("../helpers/postgres.js");
const direct_delivery_designs_js_1 = require("../helpers/direct-delivery-designs.js");
const direct_delivery_world_js_1 = require("../helpers/direct-delivery-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
(0, node_test_1.default)('DROP-SHIP-1: cost and delivery are one act, at the cost it came at', { timeout: 900_000 }, async () => {
    const sold = (0, direct_delivery_designs_js_1.withBilledLines)();
    const authored = (0, part_for_record_books_js_1.withBills)((0, part_for_record_designs_js_1.changed)(sold, (0, direct_delivery_designs_js_1.directChange)(sold)));
    await (0, postgres_js_1.withEphemeralPostgres)('direct-delivery-money', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'direct-delivery-money', connection, pool);
        try {
            const { ledger, issue } = await (0, direct_delivery_world_js_1.directBooks)(w, pool);
            const d = (0, direct_delivery_world_js_1.directSteps)(w, pool, '120');
            const item = await w.item('CRATE');
            const shelf = await w.order('Shelf', [
                { item, quantity: '5', rate: '50' },
            ]);
            await w.receive(await w.arrival('Shelf truck', shelf.recordId, [
                { item, quantity: '5', origin: shelf.lines[0], cost: '50' },
            ]));
            const start = { 1200: '250.00', 2100: '-250.00' };
            strict_1.default.deepEqual(await ledger(), start);
            const job = await d.job('Job 1', [[item, '2', true]]);
            strict_1.default.equal(await w.heldFor(job.lines[0]), 0, 'the shelf was held');
            const order = await w.order('Order 1', [
                { item, quantity: '2', for: job.lines[0], rate: '80' },
            ]);
            const truck = (name, at) => w.arrival(name, order.recordId, [{ item, quantity: '1', origin: order.lines[0], cost: '80' }], at);
            const first = await truck('Truck 1');
            const read = await d.review(direct_delivery_world_js_1.RECEIVE, first);
            strict_1.default.match(read.review.summary, /straight to the customer for Job 1\. .*nothing is in stock before or after/u);
            // Reading it did nothing.
            strict_1.default.deepEqual(await ledger(), start);
            strict_1.default.deepEqual(await d.slips(job.recordId), []);
            const key = crypto.randomUUID();
            const pressed = await d.confirm(direct_delivery_world_js_1.RECEIVE, read, key);
            strict_1.default.equal(pressed.outcome, 'succeeded', JSON.stringify(pressed));
            const one = { 1200: '250.00', 2100: '-330.00', 5000: '80.00' };
            strict_1.default.deepEqual(await ledger(), one, 'not at the cost it came at');
            strict_1.default.equal(await d.onHand(item), 5);
            strict_1.default.equal(await d.cost(job.recordId), '80.00');
            strict_1.default.deepEqual(await d.cents(item), [250, 80, -80], 'the goods left at another cost than they came at');
            const [, came, left] = await d.moved(item);
            strict_1.default.deepEqual([came.delta, left.delta, left.at], ['1', '-1', came.at], 'there is a moment at which the goods lay in stock');
            // The same press again does nothing new.
            const again = await d.confirm(direct_delivery_world_js_1.RECEIVE, read, key);
            strict_1.default.equal(again.outcome, 'succeeded', JSON.stringify(again));
            strict_1.default.deepEqual(await ledger(), one);
            strict_1.default.equal((await d.slips(job.recordId)).length, 1);
            const second = await truck('Truck 2');
            await d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, second));
            const both = { 1200: '250.00', 2100: '-410.00', 5000: '160.00' };
            strict_1.default.deepEqual(await ledger(), both);
            strict_1.default.equal(await d.cost(job.recordId), '160.00');
            // Taken back while nothing is billed, and delivered again.
            const back = await w.sendBack(second, [order.lines[0]], ['1']);
            const undo = await d.review(direct_delivery_world_js_1.SEND_BACK, back);
            strict_1.default.match(undo.review.summary, /takes the whole delivery back/u);
            strict_1.default.deepEqual(await ledger(), both);
            await d.confirm(direct_delivery_world_js_1.SEND_BACK, undo);
            strict_1.default.deepEqual(await ledger(), one, 'the undo is not exact');
            strict_1.default.equal(await d.onHand(item), 5);
            strict_1.default.equal(await d.cost(job.recordId), '80.00');
            const before = (await d.slips(job.recordId)).map(({ id }) => id);
            // After the goods went back: stock moves forward in time only.
            const third = await truck('Truck 3', w.now(0));
            await d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, third));
            strict_1.default.deepEqual(await ledger(), both);
            // The supplier's bill clears as for received goods.
            const [arrived] = await w.linesOf(part_for_record_designs_js_1.ARRIVAL, first);
            await issue(part_for_record_books_js_1.BILL, { description: 'Goods', billed: '1', price: '80', unit: 'EA' }, {
                request: order.lines[0],
                delivery: arrived,
                product: item,
            }, '80');
            const billed = {
                1200: '250.00',
                2000: '-80.00',
                2100: '-330.00',
                5000: '160.00',
            };
            strict_1.default.deepEqual(await ledger(), billed);
            strict_1.default.match(await (0, direct_delivery_world_js_1.refusal)(d.review(direct_delivery_world_js_1.SEND_BACK, await w.sendBack(first, [order.lines[0]], ['1']))), /The supplier’s bill for these goods is issued/u);
            strict_1.default.deepEqual(await ledger(), billed);
            // Two are delivered: two are billed to the customer, once.
            w.succeeded(await w.press(`${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_${direct_delivery_designs_js_1.CUSTOMER_BILL.replace('custom_', '')}_generate`, {
                recordId: job.recordId,
                expectedRevision: (await w.world.read(part_for_record_designs_js_1.JOB, job.recordId))
                    .revision,
            }));
            const { rows: [bill], } = await pool.query(`SELECT record_id::text AS id FROM ${w.table(`${part_for_record_designs_js_1.ns}entity.${direct_delivery_designs_js_1.CUSTOMER_BILL}`).name}
              WHERE archived_at IS NULL`);
            await d.change(direct_delivery_designs_js_1.CUSTOMER_BILL, bill.id, {
                [`${part_for_record_designs_js_1.ns}field.${direct_delivery_designs_js_1.CUSTOMER_BILL}_document_date`]: (0, part_for_record_designs_js_1.companyDay)(),
            });
            await w.posted(`${part_for_record_designs_js_1.ns}operation.${direct_delivery_designs_js_1.CUSTOMER_BILL}_action_issue`, bill.id);
            const sale = { ...billed, 1100: '240.00', 4000: '-240.00' };
            strict_1.default.deepEqual(await ledger(), sale);
            strict_1.default.equal(-Number(sale[4000]) - Number(sale[5000]), 80, 'the sale does not earn 80.00');
            strict_1.default.equal(await d.cost(job.recordId), '160.00');
            strict_1.default.match(await (0, direct_delivery_world_js_1.refusal)(d.review(direct_delivery_world_js_1.SEND_BACK, await w.sendBack(third, [order.lines[0]], ['1'], w.now(0)))), /An issued invoice bills these goods to the customer of Job 1/u);
            strict_1.default.deepEqual(await ledger(), sale);
            // No mark says that a closed job is over: it gets what was ordered.
            const closed = await d.job('Job 2', [[item, '1', true]]);
            const late = await w.order('Order 2', [
                { item, quantity: '1', for: closed.lines[0], rate: '80' },
            ]);
            const last = await w.arrival('Truck 4', late.recordId, [{ item, quantity: '1', origin: late.lines[0], cost: '80' }], w.now(0));
            await w.move(part_for_record_designs_js_1.JOB, closed.recordId, 'close');
            // Its order does not tell anybody to take the line off.
            strict_1.default.deepEqual(await d.purpose(late.recordId), {
                kind: 'delivered',
                needs: '1',
                coming: '1',
            });
            await d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, last));
            strict_1.default.deepEqual(await ledger(), {
                ...sale,
                2100: '-410.00',
                5000: '240.00',
            });
            // What the customer brings back lies on our shelf at its cost.
            const slip = (await d.slips(job.recordId)).find(({ id }) => !before.includes(id));
            await w.posted(direct_delivery_world_js_1.STOCK.returnOperationId, w.succeeded(await w.press(direct_delivery_world_js_1.STOCK.putBackOperationId, { recordId: slip.id })).recordId);
            strict_1.default.deepEqual(await ledger(), {
                ...sale,
                1200: '330.00',
                2100: '-410.00',
                5000: '160.00',
            });
            strict_1.default.equal(await d.onHand(item), 6);
            strict_1.default.deepEqual(await (0, direct_delivery_world_js_1.stockDifference)(w, pool), [
                { difference: '0', first: null },
            ]);
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
