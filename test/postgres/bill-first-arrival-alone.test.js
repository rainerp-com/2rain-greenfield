"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-744 (estimate 210 s)
/**
 * BILL-FIRST-1 on PostgreSQL: a supplier's bill compared with its arrival alone,
 * for goods that came without an order. The arrival's own supplier, item, unit,
 * currency and price stand in for the order's; such goods go back alone too.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_first_design_js_1 = require("../helpers/bill-first-design.js");
const bill_first_world_js_1 = require("../helpers/bill-first-world.js");
const bill_first_planted_js_1 = require("../helpers/bill-first-planted.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
(0, node_test_1.default)('BILL-FIRST-1: goods without an order, billed and sent back', async (t) => {
    const design = (0, part_for_record_designs_js_1.changed)((0, bill_first_design_js_1.looseReturns)((0, bill_first_design_js_1.looseBills)((0, bill_first_design_js_1.looseArrivals)((0, bill_first_design_js_1.billFirstDesign)()))), {
        kind: 'declareStockCosts',
        entity: (0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.D.bill),
        billPrice: true,
    });
    await (0, bill_first_world_js_1.withBillFirst)('bill-first-arrival-alone', design, async (w) => {
        const receive = (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.D.arrival}_action_receive_stock`);
        const issue = (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.D.bill}_action_issue`);
        const sendBack = (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.D.sent}_action_move_goods`);
        const credit = (0, bill_first_design_js_1.id)('operation', `${bill_first_design_js_1.D.credit}_action_issue`);
        await w.books.enable(receive);
        await w.books.enable(sendBack);
        await w.account('5100', 'purchase_price_variance');
        const came = (0, bill_first_world_js_1.ago)(4);
        const today = (0, bill_first_world_js_1.dayOf)();
        /** 10 at 12.00, received without an order. */
        const arrived = async (sku, supplier) => {
            const item = await w.item(sku);
            const arrival = await w.create(bill_first_design_js_1.D.arrival, { name: sku, currency: 'CAD', received_at: (0, bill_first_world_js_1.instantOf)(came) }, {
                location: w.location,
                paper: await w.paper(item),
                ...(supplier && { supplier }),
            });
            const line = await w.create(`${bill_first_design_js_1.D.arrival}_lines`, {
                line_number: '1',
                description: 'Reeds',
                received: '10',
                unit: 'EA',
                unit_cost: '12',
                amount: '120',
            }, { parent: arrival, product: item, stock_location: w.location });
            await w.move(bill_first_design_js_1.D.arrival, arrival, 'mark_ready');
            await w.confirm(arrival, receive);
            return { item, arrival, line };
        };
        const billed = async (of, { quantity = '10', price = '12', amount = '120', unit = 'EA' } = {}, supplier = w.supplierId) => {
            const bill = await w.create(bill_first_design_js_1.D.bill, { name: 'Bill', currency: 'CAD', document_date: today }, { supplier });
            await w.create(`${bill_first_design_js_1.D.bill}_lines`, { line_number: '1', billed: quantity, unit, price, amount }, { parent: bill, delivery: of.line, product: of.item });
            return bill;
        };
        /** What these steps wrote in the journal. */
        const wrote = async (run) => {
            const before = (await w.journal()).length;
            await run();
            return (await w.journal()).slice(before);
        };
        const refused = async (bill) => strict_1.default.deepEqual(await wrote(() => strict_1.default.rejects(w.confirm(bill, issue), /stockLineExpense/u)), [], 'something was posted');
        await t.test('the bill clears what the arrival owed', async () => {
            const of = await arrived('REED', w.supplierId);
            const bill = await billed(of);
            strict_1.default.deepEqual(await wrote(() => w.confirm(bill, issue)), [
                `${today}: accrued_liability 12000, payable -12000`,
            ]);
            await w.agree('billed');
            // Billed once only, and again after its void.
            await refused(await billed(of));
            strict_1.default.deepEqual(await wrote(() => w.voidIt(bill_first_design_js_1.D.bill, bill)), [
                `${today}: payable 12000, accrued_liability -12000`,
            ]);
            await w.confirm(await billed(of), issue);
            await w.agree('billed again');
        });
        await t.test('at another price, and in two parts', async () => {
            const of = await arrived('PRICE', w.supplierId);
            const part = await billed(of, {
                quantity: '6',
                price: '13',
                amount: '78',
            });
            strict_1.default.deepEqual(await wrote(() => w.confirm(part, issue)), [
                `${today}: accrued_liability 7200, inventory_asset 600, payable -7800`,
            ]);
            const rest = await billed(of, { quantity: '4', amount: '48' });
            strict_1.default.deepEqual(await wrote(() => w.confirm(rest, issue)), [
                `${today}: accrued_liability 4800, payable -4800`,
            ]);
            await w.agree('two parts');
        });
        await t.test('another supplier, none, or another unit', async () => {
            const of = await arrived('WHOSE', w.supplierId);
            await refused(await billed(of, {}, await w.supplier('OTHER')));
            await refused(await billed(of, { unit: 'BX' }));
            await refused(await billed(await arrived('NOBODY', null)));
            await w.confirm(await billed(of), issue);
        });
        await t.test('an arrival that an order counts is not alone', async () => {
            const of = await arrived('HIDDEN', w.supplierId);
            await (0, bill_first_planted_js_1.countedByAnOrder)(w, of);
            await refused(await billed(of));
        });
        /** Goods of one arrival sent back. */
        const sent = async (of, quantity) => {
            const back = await w.create(bill_first_design_js_1.D.sent, { name: 'Back', sent_back_at: (0, bill_first_world_js_1.instantOf)(new Date()) }, { arrival: of.arrival });
            const line = await w.create(`${bill_first_design_js_1.D.sent}_lines`, { line_number: '1', description: 'Broken', quantity, unit: 'EA' }, { parent: back, arrival_line: of.line });
            await w.move(bill_first_design_js_1.D.sent, back, 'mark_ready');
            return { back, line };
        };
        await t.test('2 of 10 go back before the bill, never 9 more', async () => {
            const of = await arrived('BACK', w.supplierId);
            const { back } = await sent(of, '2');
            strict_1.default.deepEqual(await wrote(() => w.confirm(back, sendBack)), [
                `${today}: accrued_liability 2400, inventory_asset -2400`,
            ]);
            const more = await sent(of, '9');
            strict_1.default.deepEqual(await wrote(() => strict_1.default.rejects(w.confirm(more.back, sendBack), /\b8\b/u)), []);
            await w.confirm(await billed(of, { quantity: '8', amount: '96' }), issue);
            await w.agree('sent back before the bill');
        });
        await t.test('2 of 10 go back after it, and are credited', async () => {
            const of = await arrived('CREDIT', w.supplierId);
            await w.confirm(await billed(of), issue);
            const { back, line } = await sent(of, '2');
            await w.confirm(back, sendBack);
            const owed = await w.agree('sent back after the bill');
            strict_1.default.equal(owed, '2400', '24.00 is expected as a credit');
            const note = await w.create(bill_first_design_js_1.D.credit, { name: 'Credit', currency: 'CAD', document_date: today }, { supplier: w.supplierId, goods_sent_back: back });
            await w.create(`${bill_first_design_js_1.D.credit}_lines`, { line_number: '1', quantity: '2', amount: '24' }, { parent: note, line_sent_back: line });
            strict_1.default.deepEqual(await wrote(() => w.confirm(note, credit)), [
                `${today}: payable 2400, accrued_liability -2400`,
            ]);
            strict_1.default.equal(await w.agree('credited'), '0');
        });
    });
});
