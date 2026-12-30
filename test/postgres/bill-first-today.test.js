"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-750 (estimate 200 s)
/**
 * BILL-FIRST-1, before anything was built: what stands today, on made-up record
 * types. The supplier's paper leads to the order, the arrival and the bill by
 * the company's own buttons, in several presses; an arrival may be a week late;
 * and goods that came without an order stand as owed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_first_design_js_1 = require("../helpers/bill-first-design.js");
const bill_first_world_js_1 = require("../helpers/bill-first-world.js");
(0, node_test_1.default)('BILL-FIRST-1: what stands today', async (t) => {
    await (0, bill_first_world_js_1.withBillFirst)('bill-first-today', (0, bill_first_design_js_1.looseArrivals)((0, bill_first_design_js_1.billFirstDesign)()), async (w) => {
        await w.books.enable(w.operation.receive);
        const loose = (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.D.arrival}_action_receive_stock`);
        await w.books.enable(loose);
        const came = (0, bill_first_world_js_1.ago)(4);
        const dated = (0, bill_first_world_js_1.dayOf)((0, bill_first_world_js_1.ago)(1));
        await t.test('from the paper to the books, press by press', async () => {
            const paper = await w.paper(await w.item('REED'), { dated });
            const order = await w.make(bill_first_design_js_1.R.paper, paper, bill_first_design_js_1.R.order);
            await w.move(bill_first_design_js_1.R.order, order, 'open');
            const arrival = await w.make(bill_first_design_js_1.R.order, order, bill_first_design_js_1.R.arrival);
            await w.edit(bill_first_design_js_1.R.arrival, arrival, { received_at: (0, bill_first_world_js_1.instantOf)(came) });
            await w.move(bill_first_design_js_1.R.arrival, arrival, 'mark_ready');
            await w.confirm(arrival, w.operation.receive);
            const bill = await w.make(bill_first_design_js_1.R.arrival, arrival, bill_first_design_js_1.R.bill);
            await w.edit(bill_first_design_js_1.R.bill, bill, { document_date: dated });
            await w.confirm(bill, w.operation.issue);
            strict_1.default.deepEqual(await w.journal(), [
                `${(0, bill_first_world_js_1.dayOf)(came)}: inventory_asset 12000, accrued_liability -12000`,
                `${dated}: accrued_liability 12000, payable -12000`,
            ]);
            await w.agree('press by press');
        });
        await t.test('an arrival is taken in seven days late, not eight', async () => {
            for (const [days, words] of [
                [8, /exceeds the 7 day backdate window|more than 7 days/u],
                [7, null],
            ]) {
                const paper = await w.paper(await w.item(`LATE${String(days)}`));
                const order = await w.make(bill_first_design_js_1.R.paper, paper, bill_first_design_js_1.R.order);
                await w.move(bill_first_design_js_1.R.order, order, 'open');
                const arrival = await w.make(bill_first_design_js_1.R.order, order, bill_first_design_js_1.R.arrival);
                await w.edit(bill_first_design_js_1.R.arrival, arrival, {
                    received_at: (0, bill_first_world_js_1.instantOf)((0, bill_first_world_js_1.ago)(days)),
                });
                await w.move(bill_first_design_js_1.R.arrival, arrival, 'mark_ready');
                const confirmed = w.confirm(arrival, w.operation.receive);
                if (words)
                    await strict_1.default.rejects(confirmed, words);
                else
                    await confirmed;
            }
        });
        await t.test('goods without an order stand as owed', async () => {
            const before = await w.journal();
            const item = await w.item('LOOSE');
            const arrival = await w.create(bill_first_design_js_1.D.arrival, { name: 'Loose', currency: 'CAD', received_at: (0, bill_first_world_js_1.instantOf)(came) }, {
                location: w.location,
                paper: await w.paper(item),
                supplier: w.supplierId,
            });
            await w.create(`${bill_first_design_js_1.D.arrival}_lines`, {
                line_number: '1',
                description: 'Reeds',
                received: '10',
                unit: 'EA',
                unit_cost: '12',
                amount: '120',
            }, { parent: arrival, product: item, stock_location: w.location });
            await w.move(bill_first_design_js_1.D.arrival, arrival, 'mark_ready');
            await w.confirm(arrival, loose);
            strict_1.default.deepEqual((await w.journal()).slice(before.length), [
                `${(0, bill_first_world_js_1.dayOf)(came)}: inventory_asset 12000, accrued_liability -12000`,
            ]);
        });
    });
});
