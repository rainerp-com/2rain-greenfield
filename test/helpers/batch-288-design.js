"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MONEY_USE = exports.CREDIT_USE = exports.MONEY_IN = exports.PAID_USE = exports.PAID_OUT = void 0;
exports.togetherDesign = togetherDesign;
/**
 * BATCH-288: one company with all three changes of its costs. Its suppliers'
 * papers come first and bear a tax of which a part is not claimed back; its jobs
 * make goods out of what came, with the hours of a worker; it bills, it pays and
 * it is paid. Made in Customize only; no runtime code knows one of these names.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const bill_first_design_js_1 = require("./bill-first-design.js");
const made_cost_designs_js_1 = require("./made-cost-designs.js");
const part_for_record_bills_js_1 = require("./part-for-record-bills.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
exports.PAID_OUT = 'custom_loose_payments';
exports.PAID_USE = 'custom_loose_payment_uses';
exports.MONEY_IN = 'custom_job_money';
exports.CREDIT_USE = 'custom_loose_credit_uses';
exports.MONEY_USE = 'custom_job_money_uses';
const settles = (authored, label, target, uses, prefix) => {
    const change = (0, index_js_1.draftSettlement)(authored, label, {
        target: (0, bill_first_design_js_1.id)('entity', target),
        applicationLabel: uses,
        prefix,
    });
    strict_1.default.ok(change, label);
    return (0, part_for_record_designs_js_1.changed)(authored, change);
};
/** What “Book it” does with goods that came without an order. */
const BOOKED = [
    { operation: (0, bill_first_design_js_1.makes)(bill_first_design_js_1.R.paper, bill_first_design_js_1.D.arrival) },
    {
        operation: `${bill_first_design_js_1.D.arrival}_update`,
        madeBy: (0, bill_first_design_js_1.makes)(bill_first_design_js_1.R.paper, bill_first_design_js_1.D.arrival),
        set: `${bill_first_design_js_1.D.arrival}_received_at`,
        day: `${bill_first_design_js_1.R.paper}_came_on`,
    },
    {
        operation: `${bill_first_design_js_1.D.arrival}_action_mark_ready`,
        madeBy: (0, bill_first_design_js_1.makes)(bill_first_design_js_1.R.paper, bill_first_design_js_1.D.arrival),
    },
    {
        operation: `${bill_first_design_js_1.D.arrival}_action_receive_stock`,
        madeBy: (0, bill_first_design_js_1.makes)(bill_first_design_js_1.R.paper, bill_first_design_js_1.D.arrival),
    },
    { operation: (0, bill_first_design_js_1.makes)(bill_first_design_js_1.D.arrival, bill_first_design_js_1.D.bill), madeBy: (0, bill_first_design_js_1.makes)(bill_first_design_js_1.R.paper, bill_first_design_js_1.D.arrival) },
    {
        operation: `${bill_first_design_js_1.D.bill}_update`,
        madeBy: (0, bill_first_design_js_1.makes)(bill_first_design_js_1.D.arrival, bill_first_design_js_1.D.bill),
        set: `${bill_first_design_js_1.D.bill}_document_date`,
        day: `${bill_first_design_js_1.R.paper}_dated`,
    },
    { operation: `${bill_first_design_js_1.D.bill}_action_issue`, madeBy: (0, bill_first_design_js_1.makes)(bill_first_design_js_1.D.arrival, bill_first_design_js_1.D.bill) },
];
function togetherDesign() {
    let design = (0, bill_first_design_js_1.looseReturns)((0, bill_first_design_js_1.looseBills)((0, bill_first_design_js_1.looseArrivals)((0, bill_first_design_js_1.papers)((0, part_for_record_bills_js_1.withCreditAndInvoice)((0, made_cost_designs_js_1.madeCostDesign)()), true), true)));
    design = (0, part_for_record_designs_js_1.changed)(design, {
        kind: 'declareStockCosts',
        entity: (0, bill_first_design_js_1.id)('entity', bill_first_design_js_1.D.bill),
        billPrice: true,
    });
    // The bill of goods, and one for work done outside, both bear sales tax.
    for (const bill of [bill_first_design_js_1.D.bill, part_for_record_bills_js_1.OUTSIDE]) {
        const targets = (0, index_js_1.salesTaxTargets)(design);
        const target = targets.find(({ invoice }) => invoice === (0, bill_first_design_js_1.id)('entity', bill));
        strict_1.default.ok(target, `the tax form does not offer ${bill}`);
        design = (0, part_for_record_designs_js_1.changed)(design, (0, index_js_1.draftSalesTax)(targets, {
            invoice: target.invoice,
            otherCredits: target.otherCredits.map((one) => one.entity),
            printedLimit: '2',
        }));
    }
    for (const patch of [
        (0, bill_first_design_js_1.link)(bill_first_design_js_1.D.bill, 'Arrival', bill_first_design_js_1.D.arrival, false),
        (0, bill_first_design_js_1.make)('Make the arrival at once', bill_first_design_js_1.R.paper, bill_first_design_js_1.D.arrival, 'paper', {
            fields: bill_first_design_js_1.PLAIN,
            links: [
                ['location', 'location'],
                ['supplier', 'supplier'],
            ],
        }, {
            fields: [
                ['description', 'description'],
                ['quantity', 'received'],
                ['unit', 'unit'],
                ['unit_price', 'unit_cost'],
                ['amount', 'amount'],
                ['tax_code', 'tax_code'],
            ],
            links: [
                ['product', 'product'],
                ['place', 'stock_location'],
            ],
        }, 'received_at'),
        (0, bill_first_design_js_1.make)('Make its bill', bill_first_design_js_1.D.arrival, bill_first_design_js_1.D.bill, 'arrival', { fields: bill_first_design_js_1.PLAIN, links: [['supplier', 'supplier']] }, {
            back: 'delivery',
            fields: [
                ['received', 'billed'],
                ['unit', 'unit'],
                ['unit_cost', 'price'],
                ['amount', 'amount'],
                ['tax_code', 'tax_code'],
            ],
            links: [['product', 'product']],
        }, undefined, 'eachPress'),
    ])
        design = (0, part_for_record_designs_js_1.changed)(design, patch);
    design = (0, bill_first_design_js_1.bookIt)(design, BOOKED);
    design = settles(design, 'Loose payments', bill_first_design_js_1.D.bill, 'Loose payment uses', 'LP');
    return settles(design, 'Job money', part_for_record_bills_js_1.JOB_INVOICE, 'Job money uses', 'JM');
}
