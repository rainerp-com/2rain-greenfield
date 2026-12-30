"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-681 (estimate 150 s)
/**
 * BILL-PRICE-1: a supplier's bill at another price than the goods came in at.
 * 10 came in at 12.00 and the bill says 13.00: the 10.00 follow the goods, into
 * stock for what is still here and into cost of sales, on its job, for what is
 * gone. Every document is made as Customize makes it and confirmed as its page
 * confirms it; every expected cent is worked out here, never by the code.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_price_world_js_1 = require("../helpers/bill-price-world.js");
(0, node_test_1.default)('BILL-PRICE-1: the difference of a bill follows the goods', async (t) => {
    await (0, bill_price_world_js_1.withBillPrice)('bill-price', async (w) => {
        const { operation: op, changed, told } = w;
        await t.test('all 10 still here: 120.00 becomes 130.00', async () => {
            const item = await w.item('ALLHERE');
            const lot = await w.lot(item, '10', '12');
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 120.00', 'CAD 12']);
            let done;
            strict_1.default.deepEqual(await changed(async () => {
                done = await w.billed(lot, '10', '13');
            }), { accrued_liability: 12000, inventory_asset: 1000, payable: -13000 });
            strict_1.default.match(done.review.summary, /ALLHERE: 10 EA, received at CAD 12\.00 each, billed at CAD 13\.00\. The difference is CAD 10\.00 more: CAD 10\.00 goes to the goods still in stock\./u);
            strict_1.default.equal(await w.entriesOf(done.bill), 1, 'not one entry');
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 130.00', 'CAD 13']);
            strict_1.default.equal(await w.agree('all here'), '0');
        });
        await t.test('billed at 11.00: the same with the sign turned', async () => {
            const item = await w.item('CHEAPER');
            const lot = await w.lot(item, '10', '12');
            let said = '';
            strict_1.default.deepEqual(await changed(async () => {
                said = (await w.billed(lot, '10', '11')).review.summary;
            }), { accrued_liability: 12000, inventory_asset: -1000, payable: -11000 });
            strict_1.default.match(said, /billed at CAD 11\.00\. The difference is CAD 10\.00 less: CAD 10\.00 comes off the goods still in stock\./u);
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 110.00', 'CAD 11']);
            strict_1.default.equal(await w.agree('cheaper'), '0');
        });
        await t.test('5 of 20 are gone: 7.50 to stock, 2.50 to their job', async () => {
            const item = await w.item('SOMEGONE');
            await w.lot(item, '10', '12', new Date(Date.now() - 2 * 86_400_000));
            const lot = await w.lot(item, '10', '12');
            const job = await w.takeOut(item, '5');
            let said = '';
            strict_1.default.deepEqual(await changed(async () => {
                said = (await w.billed(lot, '10', '13')).review.summary;
            }), {
                accrued_liability: 12000,
                cost_of_sales: 250,
                inventory_asset: 750,
                payable: -13000,
            });
            strict_1.default.match(said, /The difference is CAD 10\.00 more: CAD 7\.50 goes to the goods still in stock, CAD 2\.50 goes to cost of sales, for goods already gone \(CAD 2\.50 on [^)]+\)\./u);
            strict_1.default.equal(await w.onRecord(job), 6250);
            strict_1.default.deepEqual(await told(item), ['15', 'CAD 187.50', 'CAD 12.5']);
            strict_1.default.equal(await w.agree('some gone'), '0');
        });
        await t.test('all gone, taken for a job: 10.00 on that job', async () => {
            const item = await w.item('ALLGONE');
            const lot = await w.lot(item, '10', '12');
            const job = await w.takeOut(item, '10');
            strict_1.default.equal(await w.onRecord(job), 12000);
            strict_1.default.deepEqual(await changed(() => w.billed(lot, '10', '13')), {
                accrued_liability: 12000,
                cost_of_sales: 1000,
                payable: -13000,
            });
            strict_1.default.equal(await w.onRecord(job), 13000);
            strict_1.default.deepEqual(await told(item), ['0', '0.00', null]);
            strict_1.default.equal(await w.agree('all gone'), '0');
        });
        await t.test('6 of the 10 billed: the difference of 6 only', async () => {
            const item = await w.item('APART');
            const lot = await w.lot(item, '10', '12');
            strict_1.default.deepEqual(await changed(() => w.billed(lot, '6', '13')), {
                accrued_liability: 7200,
                inventory_asset: 600,
                payable: -7800,
            });
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 126.00', 'CAD 12.6']);
            await w.agree('a part billed');
            // More than is left is refused, as today; the rest at its own price moves no stock.
            await strict_1.default.rejects(w.billed(lot, '5', '13'), /openItemPost\.stockLineExpense/u);
            strict_1.default.deepEqual(await changed(() => w.billed(lot, '4', '12')), {
                accrued_liability: 4800,
                payable: -4800,
            });
            strict_1.default.equal(await w.agree('the rest billed'), '0');
        });
        await t.test('goods moved since the review: shown and asked again', async () => {
            const item = await w.item('MOVED');
            const lot = await w.lot(item, '10', '12');
            const bill = await w.drafted(lot, '10', '13');
            const seen = await w.review(bill, op.issueBill);
            await w.takeOut(item, '4');
            const before = await w.balances();
            await strict_1.default.rejects(w.post(seen, op.issueBill), /previewChanged/u);
            strict_1.default.deepEqual(await w.balances(), before, 'something was posted');
            const again = await w.confirm(bill, op.issueBill);
            strict_1.default.match(again.summary, /CAD 6\.00 goes to the goods still in stock, CAD 4\.00 goes to cost of sales/u);
            strict_1.default.deepEqual(await told(item), ['6', 'CAD 78.00', 'CAD 13']);
        });
        await t.test('two lines of one arrival, one dearer and one cheaper', async () => {
            const item = await w.item('BOTHWAYS');
            const lot = await w.buy(w.supplierId, item, [
                { quantity: '1', cost: '1' },
                { quantity: '1', cost: '10' },
            ]);
            // 1.00 + 10.00 = 11.00; +11.50 and -10.00 leave 12.50.
            const bill = await w.draftBill(lot, [
                { quantity: '1', price: '12.5', amount: '12.5' },
                { quantity: '1', price: '0.01', amount: '0.01' },
            ]);
            strict_1.default.deepEqual(await changed(() => w.confirm(bill, op.issueBill)), {
                accrued_liability: 1100,
                inventory_asset: 151,
                payable: -1251,
            });
            strict_1.default.deepEqual(await told(item), ['2', 'CAD 12.51', 'CAD 6.255']);
            // Its book can still be read: a take leaves at the new average.
            const job = await w.takeOut(item, '2');
            strict_1.default.equal(await w.onRecord(job), 1251);
            strict_1.default.equal(await w.agree('both ways'), '0');
        });
        await t.test('the void takes all of it back in one entry', async () => {
            const item = await w.item('VOIDED');
            await w.lot(item, '10', '12', new Date(Date.now() - 2 * 86_400_000));
            const lot = await w.lot(item, '10', '12');
            const job = await w.takeOut(item, '5');
            const { bill } = await w.billed(lot, '10', '13');
            strict_1.default.deepEqual(await changed(() => w.voidIt('custom_supplier_bills', bill)), {
                accrued_liability: -12000,
                cost_of_sales: -250,
                inventory_asset: -750,
                payable: 13000,
            });
            strict_1.default.equal(await w.entriesOf(bill), 2);
            strict_1.default.equal(await w.onRecord(job), 6000);
            strict_1.default.deepEqual(await told(item), ['15', 'CAD 180.00', 'CAD 12']);
            strict_1.default.equal(await w.agree('voided'), '0');
            // The arrival can be billed again.
            await w.billed(lot, '10', '12');
            strict_1.default.equal(await w.agree('billed again'), '0');
        });
        await t.test('a void after goods left with a part is refused in words', async () => {
            const item = await w.item('LEFTSINCE');
            const lot = await w.lot(item, '10', '12');
            const { bill } = await w.billed(lot, '10', '13');
            const job = await w.takeOut(item, '4');
            strict_1.default.equal(await w.onRecord(job), 5200);
            const before = await w.balances();
            await strict_1.default.rejects(w.voidIt('custom_supplier_bills', bill), /Goods of an item on this bill left stock after it was issued and took their part of the difference in price, or of the tax that is not claimed back, with them, so the bill cannot be voided\. Take those goods back first\./u);
            strict_1.default.deepEqual(await w.balances(), before);
            // The way out it names: the goods come back, and the bill is void.
            await w.putBack(w.slipOf(job));
            await w.voidIt('custom_supplier_bills', bill);
            strict_1.default.deepEqual(await told(item), ['10', 'CAD 120.00', 'CAD 12']);
            strict_1.default.equal(await w.agree('void after the goods came back'), '0');
        });
        await t.test('of an arrival billed in part the rest goes back first', async () => {
            const item = await w.item('PARTBACK');
            const lot = await w.lot(item, '10', '12');
            await w.billed(lot, '6', '13');
            // 7 at once would be 4 not billed and 3 billed: said, with what to do.
            const seven = await w.draftReturn(lot, [{ quantity: '7' }]);
            await strict_1.default.rejects(w.review(seven.id, op.sendBack), /Only 4 of this line are not billed yet, and what is not billed goes back first\. Send back 4 on this return, and the rest of the 7, which is billed, on another return after it\./u);
            await w.dropReturn(seven);
            const four = await w.draftReturn(lot, [{ quantity: '4' }]);
            strict_1.default.deepEqual(await changed(() => w.confirm(four.id, op.sendBack)), {
                accrued_liability: 4800,
                inventory_asset: -4800,
            });
            strict_1.default.deepEqual(await told(item), ['6', 'CAD 78.00', 'CAD 13']);
            // Nothing is left to bill, and no credit is waited for.
            strict_1.default.equal(await w.agree('4 not billed went back'), '0');
            const three = await w.draftReturn(lot, [{ quantity: '3' }]);
            strict_1.default.deepEqual(await changed(() => w.confirm(three.id, op.sendBack)), {
                accrued_liability: 3900,
                inventory_asset: -3900,
            });
            strict_1.default.equal(await w.agree('then 3 billed'), '3900');
            await w.confirm(await w.draftCredit(w.supplierId, three, [
                { line: three.lines[0], quantity: '3', amount: '39' },
            ]), op.issueCredit);
            strict_1.default.equal(await w.agree('credited in part'), '0');
        });
        await t.test('goods sent back leave at 13.00, and the credit clears them', async () => {
            const item = await w.item('SENTBACK');
            const lot = await w.lot(item, '10', '12');
            const { bill } = await w.billed(lot, '10', '13');
            const sent = await w.draftReturn(lot, [{ quantity: '4' }]);
            const review = await w.review(sent.id, op.sendBack);
            strict_1.default.match(review.review.summary, /Send back 4 of 10 at the cost they were received at, or at the price of their bill where that is another, CAD 52\.00\..*SENTBACK: 6, worth CAD 78\.00/u);
            strict_1.default.doesNotMatch(review.review.summary, /cost added later/u);
            strict_1.default.deepEqual(await changed(() => w.confirm(sent.id, op.sendBack)), {
                accrued_liability: 5200,
                inventory_asset: -5200,
            });
            strict_1.default.deepEqual(await told(item), ['6', 'CAD 78.00', 'CAD 13']);
            strict_1.default.equal(await w.agree('sent back'), '5200');
            await strict_1.default.rejects(w.voidIt('custom_supplier_bills', bill), /Goods of this bill went back to the supplier/u);
            // The supplier credits 13.00 each: nothing is left for Price difference.
            strict_1.default.deepEqual(await changed(async () => w.confirm(await w.draftCredit(w.supplierId, sent, [
                { line: sent.lines[0], quantity: '4', amount: '52' },
            ]), op.issueCredit)), { accrued_liability: -5200, payable: 5200 });
            strict_1.default.equal(await w.agree('credited'), '0');
        });
    });
});
