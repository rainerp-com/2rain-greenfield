"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-78 (estimate 600 s)
/**
 * WAITING-STOCK-1 on PostgreSQL, round 2: the doors that write stock, each by
 * itself, in a business whose lines wait from Open on. Goods finished into
 * stock and goods taken in again serve the line that waits; goods set aside
 * serve nobody.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const part_for_record_books_js_1 = require("../helpers/part-for-record-books.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
const waiting_stock_steps_js_1 = require("../helpers/waiting-stock-steps.js");
const RETURN = `${part_for_record_designs_js_1.JOB}_lines_stock_return`;
(0, node_test_1.default)('WAITING-STOCK-1: finished, taken in again and set aside', { timeout: 900_000 }, async (t) => {
    const base = (0, part_for_record_designs_js_1.withGoodsBack)((0, finish_world_js_1.finishDesign)());
    const change = (0, index_js_1.draftRecordAdditions)(base, (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB), {
        partReturns: true,
    });
    await (0, postgres_js_1.withEphemeralPostgres)('waiting-stock-doors', async ({ connection, pool }) => {
        const w = await (0, finish_world_js_1.finishWorld)('waiting-stock-doors', connection, pool, (0, part_for_record_designs_js_1.withWaits)((0, part_for_record_designs_js_1.changed)(base, change), 'Open'));
        const { held } = (0, waiting_stock_steps_js_1.waitingSteps)(w);
        try {
            for (const type of [part_for_record_designs_js_1.SENT, part_for_record_designs_js_1.AGAIN])
                await w.books.enable(`${part_for_record_designs_js_1.ns}operation.${type}_action_move_goods`);
            await t.test('goods finished into stock', async () => {
                const [bolt, cart] = [await w.item('BOLT'), await w.item('CART')];
                await w.shelf([[bolt, '4', '2']]);
                const draft = await w.job('Offer for a cart', [[cart, '1']], true);
                const waits = await w.job('Waits for a cart', [[cart, '1']]);
                const made = await w.making('Makes 2', cart, '2', [[bolt, '4']]);
                await w.take(made.recordId);
                await w.posted(finish_world_js_1.IDS.finish, await w.finished(made.recordId, cart, '2'));
                strict_1.default.deepEqual(await held(draft, waits), [0, 1], 'what was made did not go to the open line that waits');
            });
            await t.test('goods taken in again', async () => {
                const cog = await w.item('COG');
                const o = await w.order('Cogs', [{ item: cog, quantity: '2' }]);
                const truck = await w.arrival('Cog truck', o.recordId, [
                    { item: cog, quantity: '2', origin: o.lines[0], cost: '4' },
                ]);
                await w.receive(truck);
                const [received] = await w.linesOf('custom_arrivals', truck);
                await w.issue(part_for_record_books_js_1.BILL, { description: 'Cogs', billed: '2', price: '4', unit: 'EA' }, { request: o.lines[0], delivery: received, product: cog }, '8');
                const sent = await w.sendBack(truck, o.lines, ['2']);
                await w.confirmSent(sent);
                const waits = await w.job('Waits for a cog', [[cog, '1']]);
                const { recordId } = await w.world.create(part_for_record_designs_js_1.AGAIN, { name: 'Again', taken_in_at: w.now() }, { return: sent });
                await w.world.create(`${part_for_record_designs_js_1.AGAIN}_lines`, {
                    line_number: '1',
                    description: 'Entry',
                    quantity: '2',
                    unit: 'EA',
                }, {
                    parent: recordId,
                    return_line: (await w.linesOf(part_for_record_designs_js_1.SENT, sent))[0],
                    order_line: o.lines[0],
                });
                await w.move(part_for_record_designs_js_1.AGAIN, recordId, 'mark_ready');
                await w.confirmAgain(recordId);
                strict_1.default.deepEqual(await held(waits), [1], 'goods taken in again did not go to the line that waits');
            });
            await t.test('goods set aside', async () => {
                const hose = await w.item('HOSE');
                const damaged = await w.made('location', {
                    code: 'DAMAGED',
                    name: 'Damaged bay',
                    type: `${part_for_record_designs_js_1.ns}option.warehouse`,
                    status: `${part_for_record_designs_js_1.ns}option.location_status_damaged`,
                });
                await w.shelf([[hose, '2', '3']]);
                const taker = await w.job('Takes', [[hose, '2']]);
                const slip = await w.take(taker.recordId);
                // Somebody planned to take a hose from the damaged bay itself.
                const { recordId: odd } = await w.world.create(part_for_record_designs_js_1.JOB, { name: 'From the damaged bay' }, { customer: w.customer, location: damaged });
                const { recordId: line } = await w.world.create(`${part_for_record_designs_js_1.JOB}_lines`, { line_number: '1', description: 'Part', needed: '1' }, { parent: odd, product: hose });
                await w.move(part_for_record_designs_js_1.JOB, odd, 'open');
                const [slipLine] = await w.linesOf(`${part_for_record_designs_js_1.JOB}_lines_stock_slip`, slip);
                const { recordId } = w.succeeded(await w.press(`${part_for_record_designs_js_1.ns}operation.${part_for_record_designs_js_1.JOB}_lines_stock_draft_put_back`, {
                    recordId: slip,
                    quantities: [{ lineId: slipLine, quantity: '1' }],
                    sendAgain: false,
                    place: damaged,
                }));
                await w.posted(`${part_for_record_designs_js_1.ns}operation.${RETURN}_put_back`, recordId);
                strict_1.default.equal(await w.heldFor(line), 0, 'what was set aside is held for a line');
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
