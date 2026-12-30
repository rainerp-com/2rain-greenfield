"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withTaxInCost = exports.NOTE = void 0;
exports.taxInCostDesign = taxInCostDesign;
/**
 * TAX-IN-COST-1 on PostgreSQL: `withBillPrice`'s company with sales tax on its
 * supplier bills, and a paper nobody ships, "Zorbel note", for what a carrier or
 * a workshop charges: it bears tax, names a job and can add its cost to stock.
 * Tax A is 5 % and claimed back, tax B 7 % and not; both are invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const bill_price_design_js_1 = require("./bill-price-design.js");
const bill_price_world_js_1 = require("./bill-price-world.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const supplier_credit_world_js_1 = require("./supplier-credit-world.js");
const supplier_tax_design_js_1 = require("./supplier-tax-design.js");
const supplier_tax_world_js_1 = require("./supplier-tax-world.js");
exports.NOTE = 'custom_zorbel_note';
const NOTES = `northstar.app:entity.${exports.NOTE}`;
/** The purchase design with tax, its jobs making goods, and the Zorbel note. */
function taxInCostDesign() {
    const jobs = (0, part_for_record_designs_js_1.changed)((0, supplier_tax_design_js_1.supplierTaxApplication)().authored, (0, index_js_1.draftRecordAdditions)((0, supplier_tax_design_js_1.supplierTaxApplication)().authored, bill_price_design_js_1.JOBS, {
        recordCost: true,
    }));
    const making = (0, bill_price_design_js_1.makingDesign)((0, part_for_record_designs_js_1.changed)(jobs, {
        kind: 'declareStockCosts',
        entity: bill_price_design_js_1.BILLS,
        billPrice: true,
    }));
    const patches = [
        ...(0, index_js_1.openDocument)(NOTES, 'Zorbel note', 'northstar.app:entity.party', 'ZN', 'debit', 'payable'),
    ];
    const posting = patches.pop();
    const noted = (0, part_for_record_designs_js_1.changed)(making, {
        kind: 'changeSet',
        patches: [
            ...patches,
            {
                kind: 'addLink',
                entity: `${NOTES}_lines`,
                label: 'Job',
                target: bill_price_design_js_1.JOBS,
            },
            {
                ...posting,
                costObjectLink: `northstar.app:relation.${exports.NOTE}_lines_job`,
            },
        ],
    });
    const targets = (0, index_js_1.salesTaxTargets)(noted);
    const target = targets.find((one) => one.invoice === NOTES);
    strict_1.default.ok(target, 'the form does not offer the Zorbel note');
    const taxed = (0, part_for_record_designs_js_1.changed)(noted, (0, index_js_1.draftSalesTax)(targets, {
        invoice: NOTES,
        otherCredits: target.otherCredits.map((one) => one.entity),
        printedLimit: '2',
    }));
    return (0, part_for_record_designs_js_1.changed)(taxed, { kind: 'declareStockCosts', entity: NOTES });
}
const withTaxInCost = (slug, run) => (0, bill_price_world_js_1.withBillPrice)(slug, async (w) => run(await onTop(w)), (0, bill_price_design_js_1.billPriceApplication)(taxInCostDesign()));
exports.withTaxInCost = withTaxInCost;
async function onTop(w) {
    const shop = await (0, supplier_tax_world_js_1.supplierTaxShop)({
        ...w,
        // Both worlds open this account and this supplier: once is enough.
        account: (code, role) => w.account(code === '5100' ? '5101' : code, role === 'purchase_price_variance' ? 'other_expense' : role),
        supplier: (name) => name === 'ACME' ? Promise.resolve(w.supplierId) : w.supplier(name),
    });
    const { code } = shop.taxes;
    const rates = { [supplier_tax_world_js_1.TAX_A]: '5', [supplier_tax_world_js_1.TAX_B]: '7', [supplier_tax_world_js_1.TAX_H]: '7' };
    await code('A-AND-B', [supplier_tax_world_js_1.TAX_A, supplier_tax_world_js_1.TAX_B], undefined, rates);
    await code('JUST-A', [supplier_tax_world_js_1.TAX_A], undefined, rates);
    await code('JUST-B', [supplier_tax_world_js_1.TAX_B], undefined, rates);
    // The same 7 %, of which the company set that half is claimed.
    await code('A-AND-HALF', [supplier_tax_world_js_1.TAX_A, supplier_tax_world_js_1.TAX_H], undefined, rates);
    await code('JUST-HALF', [supplier_tax_world_js_1.TAX_H], undefined, rates);
    // One tax, claimed whole on what this code is for.
    await code('HALF-WHOLE', [supplier_tax_world_js_1.TAX_H], undefined, rates, { [supplier_tax_world_js_1.TAX_H]: '100' });
    // 5 % that is not claimed, as on a carrier's 50.00.
    await code('FIVE-NOT', [supplier_tax_world_js_1.TAX_B], undefined, { [supplier_tax_world_js_1.TAX_B]: '5' });
    /** A Zorbel note of one line, for a job when one is named, not issued. */
    const note = async (amount, tax, job) => {
        const id = await w.create(exports.NOTE, { name: 'Note', currency: 'CAD', document_date: (0, supplier_credit_world_js_1.dayOf)() }, { supplier: w.supplierId });
        await w.create(`${exports.NOTE}_lines`, {
            line_number: '1',
            item: 'northstar.ledger:role.expense',
            amount,
            tax_code: tax,
        }, { parent: id, ...(job && { job }) });
        return id;
    };
    const issueNote = `northstar.app:operation.${exports.NOTE}_action_issue`;
    /** The stock facts of one bill: whole, still here, and each part that is gone. */
    const facts = async (bill) => (await w.pool.query(`SELECT concat_ws(' ',a.amount_minor,s.stocked_minor) AS row FROM platform.stock_cost_additions a
           JOIN platform.stock_cost_shares s USING (tenant_id,environment_id,company_id,addition_id)
          WHERE a.source_record_id=$1 AND a.split='bill' ORDER BY a.recorded_at,a.amount_minor`, [bill])).rows.map(({ row }) => row);
    /** What the settlements of one bill keep: price and tax, each in cents. */
    const settled = async (bill) => (await w.pool.query(`SELECT concat_ws(' ',s.clearing_minor,s.price_variance_minor,s.tax_variance_minor) AS row FROM platform.bill_clearing_settlements s
           JOIN platform.bill_clearing_claims c USING (tenant_id,environment_id,company_id,claim_id)
          WHERE c.record_id=$1 AND s.reversal_of IS NULL ORDER BY s.clearing_minor DESC,s.bill_line_id`, [bill])).rows.map(({ row }) => row);
    return {
        ...w,
        taxes: shop.taxes,
        taxed: shop.draft,
        back: shop.back,
        credit: shop.credit,
        refused: shop.refused,
        note,
        issueNote,
        facts,
        settled,
        billType: supplier_credit_world_js_1.T.bill,
    };
}
