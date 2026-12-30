"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-747 (estimate 200 s)
/**
 * BILL-FIRST-1 on PostgreSQL: a company says itself how many days back stock may
 * be dated, for all of its record types and for one. The posting kernel asks it
 * of the release the press is pinned to. A closed month stays the wall.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const refusal_sentences_js_1 = require("../../packages/runtime/src/refusal-sentences.js");
const bill_first_design_js_1 = require("../helpers/bill-first-design.js");
const bill_first_world_js_1 = require("../helpers/bill-first-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const back = (entity, days) => ({
    kind: 'declareFarDates',
    entity,
    of: 'stockBack',
    days,
});
(0, node_test_1.default)('BILL-FIRST-1: how many days back stock may be dated', async (t) => {
    const design = [
        back((0, bill_first_design_js_1.id)('entity', 'legal_entity'), '30'),
        back((0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.D.arrival), '3'),
    ].reduce(part_for_record_designs_js_1.changed, (0, bill_first_design_js_1.looseArrivals)((0, bill_first_design_js_1.billFirstDesign)()));
    await (0, bill_first_world_js_1.withBillFirst)('bill-first-days-back', design, async (w) => {
        const loose = (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.D.arrival}_action_receive_stock`);
        await w.books.enable(w.operation.receive);
        await w.books.enable(loose);
        /** The arrival of an order, or one without, ready and dated that far back. */
        const ready = async (days, without = false) => {
            const item = await w.item(`${without ? 'L' : 'A'}${String(days)}`);
            const paper = await w.paper(item);
            const at = { received_at: (0, bill_first_world_js_1.instantOf)((0, bill_first_world_js_1.ago)(days)) };
            if (without) {
                const arrival = await w.create(bill_first_design_js_1.D.arrival, { name: 'Loose', currency: 'CAD', ...at }, { location: w.location, paper, supplier: w.supplierId });
                await w.create(`${bill_first_design_js_1.D.arrival}_lines`, {
                    line_number: '1',
                    description: 'Reeds',
                    received: '10',
                    unit: 'EA',
                    unit_cost: '12',
                    amount: '120',
                }, { parent: arrival, product: item, stock_location: w.location });
                await w.move(bill_first_design_js_1.D.arrival, arrival, 'mark_ready');
                return arrival;
            }
            const order = await w.make(bill_first_design_js_1.R.paper, paper, bill_first_design_js_1.R.order);
            await w.move(bill_first_design_js_1.R.order, order, 'open');
            const arrival = await w.make(bill_first_design_js_1.R.order, order, bill_first_design_js_1.R.arrival);
            await w.edit(bill_first_design_js_1.R.arrival, arrival, at);
            await w.move(bill_first_design_js_1.R.arrival, arrival, 'mark_ready');
            return arrival;
        };
        const refused = async (arrival, op, words) => {
            const before = await w.journal();
            await strict_1.default.rejects(w.confirm(arrival, op), (error) => {
                strict_1.default.match((0, refusal_sentences_js_1.lateStockSentence)(error) ?? String(error), words);
                return true;
            });
            strict_1.default.deepEqual(await w.journal(), before, 'something was posted');
        };
        await t.test('the limit of the company, for a type without one', async () => {
            await w.confirm(await ready(30), w.operation.receive);
            strict_1.default.deepEqual((await w.journal()).at(-1), `${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(30))}: inventory_asset 12000, accrued_liability -12000`);
            await refused(await ready(31), w.operation.receive, new RegExp(`at most 30 days late, and this is for ${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(31))}\\. The last day possible today is ${(0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(30))}\\.`, 'u'));
        });
        await t.test('the limit of one type counts before it', async () => {
            await w.confirm(await ready(3, true), loose);
            await refused(await ready(4, true), loose, /at most 3 days late/u);
        });
        await t.test('a closed month stays closed inside the limit', async () => {
            const arrival = await ready(20);
            const { rowCount } = await w.pool.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', (0, bill_first_design_js_1.id)('entity', 'inventory_period_lock'))}
            SET ${(0, storage_js_1.physicalNameFor)('column', (0, bill_first_design_js_1.id)('field', 'inventory_period_lock_closed_through'))}=$1 WHERE legal_entity_id=$2`, [(0, bill_first_world_js_1.ago)(15), w.company]);
            strict_1.default.equal(rowCount, 1);
            await refused(arrival, w.operation.receive, /PERIOD_CLOSED|closed/iu);
            await w.confirm(await ready(14), w.operation.receive);
        });
        await w.agree('at the end');
    });
});
