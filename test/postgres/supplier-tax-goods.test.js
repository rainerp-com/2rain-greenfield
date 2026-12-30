"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-404 (estimate 170 s)
/**
 * SALES-TAX-T7A on PostgreSQL: a bill for goods that were received, with tax
 * claimed in full. The goods keep their cost, the tax stands apart, a void
 * gives back exactly. Tax that is not claimed goes into the goods. Every rate
 * is invented (helpers/supplier-tax-world).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const supplier_credit_world_js_1 = require("../helpers/supplier-credit-world.js");
const supplier_tax_design_js_1 = require("../helpers/supplier-tax-design.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
(0, node_test_1.default)('SALES-TAX-T7A: received goods billed with tax', { timeout: 900_000 }, async (t) => {
    await (0, supplier_credit_world_js_1.withSupplierCredit)('supplier-tax-goods', async (w) => {
        const { op, taxes, bought, draft, moved, back, credit, refused } = await (0, supplier_tax_world_js_1.supplierTaxShop)(w);
        await t.test('10 at 5.00 with tax A: the goods stay at 50.00, A paid 5.00, owed 55.00', async () => {
            const lot = await bought('10', '5');
            const bill = await draft(lot, '10', '5', '50', 'ONLY-A');
            const issue = await moved(() => w.confirm(bill, op.issueBill));
            strict_1.default.deepEqual(issue, { accrued_liability: 5000, payable: -5500, tax_recoverable: 500 }, 'the tax did not stand apart from the goods');
            await w.agree('after the bill');
            strict_1.default.deepEqual(await taxes.entries(bill), [
                ['issue', '1300 tax-a D 500', '2000 C 5500', '2100 D 5000'],
            ]);
            const undone = await moved(() => w.voidIt(supplier_credit_world_js_1.T.bill, bill));
            strict_1.default.deepEqual(undone, {
                accrued_liability: -5000,
                payable: 5500,
                tax_recoverable: -500,
            });
            await w.agree('after the void');
            // The arrival waits again, and the same bill can be entered anew.
            await w.confirm(await draft(lot, '10', '5', '50', 'ONLY-A'), op.issueBill);
            await w.agree('billed again');
        });
        await t.test('the supplier prints 5.01: owed 55.01, the goods unchanged', async () => {
            const lot = await bought('10', '5');
            const bill = await draft(lot, '10', '5', '50', 'ONLY-A', 'Tax A 5.01');
            strict_1.default.deepEqual(await moved(() => w.confirm(bill, op.issueBill)), {
                accrued_liability: 5000,
                payable: -5501,
                tax_recoverable: 501,
            });
            await w.agree('printed');
            // All of it back: the credit gives the printed cent back too.
            const sent = await back(lot, '10');
            strict_1.default.deepEqual(await moved(async () => w.confirm(await credit(sent, '10', '50'), op.issueCredit)), {
                accrued_liability: -5000,
                payable: 5501,
                tax_recoverable: -501,
            }, 'the printed cent stayed behind');
            await w.agree('all credited');
        });
        await t.test('a code without tax, and a bill without a code', async () => {
            const lot = await bought('2', '5');
            strict_1.default.match(await refused(w.review(await draft(lot, '2', '5', '10', undefined), op.issueBill)), /lineTaxCodeMissing|has no tax code/u);
            strict_1.default.deepEqual(await moved(async () => w.confirm(await draft(lot, '2', '5', '10', 'NONE'), op.issueBill)), { accrued_liability: 1000, payable: -1000 });
        });
        await t.test('tax that is not claimed in full goes into the goods', async () => {
            // TAX-IN-COST-1, on a design that never chose another price.
            for (const [code, claimed, cost] of [
                ['BOTH', 500, 200],
                ['ONLY-H', 250, 250],
                ['ONLY-N', 0, 500],
            ]) {
                const lot = await bought('10', '5');
                const bill = await draft(lot, '10', '5', '50', code);
                const legs = {
                    accrued_liability: 5000,
                    inventory_asset: cost,
                    payable: -(5000 + claimed + cost),
                    ...(claimed && { tax_recoverable: claimed }),
                };
                strict_1.default.deepEqual(await moved(() => w.confirm(bill, op.issueBill)), legs, code);
                await w.agree(code);
                strict_1.default.deepEqual(await moved(() => w.voidIt(supplier_credit_world_js_1.T.bill, bill)), Object.fromEntries(Object.entries(legs).map(([k, v]) => [k, -v])));
                await w.agree(`${code}, void`);
            }
            // A part of an arrival still wants the design's choice.
            const lot = await bought('10', '5');
            strict_1.default.equal(await refused(w.review(await draft(lot, '6', '5', '30', 'BOTH'), op.issueBill)), 'openItemPost.stockLineExpense: northstar.ledger:role.expense');
        });
    }, true, (0, supplier_tax_design_js_1.supplierTaxApplication)());
});
