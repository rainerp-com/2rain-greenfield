"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pairedDocuments = pairedDocuments;
/**
 * STOCK-SPEED-1: documents of a company whose supplier also delivers straight
 * to the customer (an arrival and a slip in one act). Goods come to the shelf,
 * are taken for a job, put back and sent back, and some presses are refused;
 * every stock statement is compared with its text from before the repair.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const direct_delivery_designs_js_1 = require("./direct-delivery-designs.js");
const direct_delivery_world_js_1 = require("./direct-delivery-world.js");
const part_for_record_books_js_1 = require("./part-for-record-books.js");
const part_for_record_world_js_1 = require("./part-for-record-world.js");
const postgres_js_1 = require("./postgres.js");
const stock_speed_answers_js_1 = require("./stock-speed-answers.js");
/** `books`: the company keeps its stock in the books. */
async function pairedDocuments(slug, books) {
    // Before the first connection: each keeps the `query` it began with.
    const twins = (0, stock_speed_answers_js_1.answersBeforeAndNow)();
    await (0, postgres_js_1.withEphemeralPostgres)(slug, async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)((0, part_for_record_books_js_1.withBills)((0, direct_delivery_designs_js_1.withDirect)()), slug, connection, pool);
        try {
            const d = (0, direct_delivery_world_js_1.directSteps)(w, pool);
            const deliver = async (name, item, count) => {
                const job = await d.job(name, Array.from({ length: count }, () => [item, '2', true]));
                const order = await w.order(name, job.lines.map((line) => ({
                    item,
                    quantity: '2',
                    for: line,
                    rate: '80',
                })));
                const truck = await w.arrival(name, order.recordId, order.lines.map((origin, k) => ({
                    item,
                    quantity: '2',
                    origin,
                    // Thirds of a cent, so that a share that is off would show.
                    cost: `${String(10 + k)}.3333`,
                })), w.now(0));
                return { job, order, truck };
            };
            const shelf = async (name, item, cost) => {
                const order = await w.order(name, [
                    { item, quantity: '9', rate: '7' },
                ]);
                const truck = await w.arrival(name, order.recordId, [
                    {
                        item,
                        quantity: '9',
                        origin: order.lines[0],
                        cost,
                    },
                ]);
                return { order, truck };
            };
            const round = async (name) => {
                const item = await w.item(`${name}-A`);
                const goods = await shelf(`${name} shelf`, item, '7.77');
                await w.receive(goods.truck);
                strict_1.default.match(await (0, direct_delivery_world_js_1.refusal)(w.tryReceive(goods.truck)), /./u, 'the same truck came twice');
                // More than came, then some of it.
                const sent = async (quantity) => (0, direct_delivery_world_js_1.refusal)(w
                    .sendBack(goods.truck, [goods.order.lines[0]], [quantity])
                    .then((id) => w.trySent(id)));
                strict_1.default.doesNotMatch(await sent('99'), /"succeeded"/u);
                strict_1.default.match(await sent('3'), /"succeeded"/u);
                const job = await d.job(`${name} job`, [[item, '4', false]]);
                const slip = await w.takeSlip(job.recordId);
                await w.confirmTake(slip);
                await w.posted(direct_delivery_world_js_1.STOCK.returnOperationId, w.succeeded(await w.press(direct_delivery_world_js_1.STOCK.putBackOperationId, { recordId: slip })).recordId);
                strict_1.default.equal(await d.onHand(item), 6);
                const direct = await deliver(`${name} straight`, await w.item(`${name}-B`), 3);
                await d.confirm(direct_delivery_world_js_1.RECEIVE, await d.review(direct_delivery_world_js_1.RECEIVE, direct.truck));
                twins.same();
                return direct;
            };
            const kept = books ? await (0, direct_delivery_world_js_1.directBooks)(w, pool) : undefined;
            const direct = await round(books ? 'BOOKS' : 'PLAIN');
            const back = await w.sendBack(direct.truck, direct.order.lines, direct.order.lines.map(() => '2'), w.now(0));
            await d.confirm(direct_delivery_world_js_1.SEND_BACK, await d.review(direct_delivery_world_js_1.SEND_BACK, back));
            if (kept) {
                strict_1.default.ok(Object.keys(await kept.ledger()).length);
                const [row] = await (0, direct_delivery_world_js_1.stockDifference)(w, pool);
                strict_1.default.equal(row.first, null);
            }
            twins.same({
                basis: 6,
                book: books ? 10 : 6,
                check: 8,
                finish: 8,
                constraints: 1,
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME).finally(() => twins.stop());
}
