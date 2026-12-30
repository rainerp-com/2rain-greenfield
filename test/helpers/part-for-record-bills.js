"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withCreditAndInvoice = exports.JOB_INVOICE = exports.OUTSIDE_CREDIT = exports.OUTSIDE = exports.BILL = void 0;
exports.withBills = withBills;
/**
 * The designs of `part-for-record-books.ts`, apart from its database helpers,
 * so that a unit test reads a design without starting one.
 */
/**
 * PART-FOR-JOB-1: the same business with stock kept in its books: a bill for an
 * arrival, one for work done outside, and what each account holds.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
exports.BILL = 'custom_supplier_bill';
exports.OUTSIDE = 'custom_outside_bill';
exports.OUTSIDE_CREDIT = 'custom_outside_credit';
exports.JOB_INVOICE = 'custom_job_invoice';
/** The bill for an arrival, and one for work done outside, per job. */
function withBills(base) {
    const billed = (0, linked_document_draft_js_1.draftReceiptPayable)(base, 'Supplier bill', {
        target: (0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ARRIVAL}_lines`),
        account: (0, part_for_record_designs_js_1.entity)('party'),
        product: (0, part_for_record_designs_js_1.entity)('item'),
        prefix: 'SB',
        comparison: {
            orderAccountRelationId: (0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_supplier`),
            orderUnitPriceFieldId: (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_unit_rate`),
        },
    });
    strict_1.default.ok(billed, 'the bill of an arrival is not offered');
    return withJobLines((0, part_for_record_designs_js_1.changed)(base, billed), exports.OUTSIDE, (0, linked_document_draft_js_1.openDocument)((0, part_for_record_designs_js_1.entity)(exports.OUTSIDE), 'Outside bill', (0, part_for_record_designs_js_1.entity)('party'), 'OB', 'debit', 'payable'));
}
/** A money document whose lines name a job, and an order's line. */
const withJobLines = (base, type, document) => {
    const patches = [...document];
    const posting = patches.pop();
    return (0, part_for_record_designs_js_1.changed)(base, {
        kind: 'changeSet',
        patches: [
            ...patches,
            {
                kind: 'addLink',
                entity: (0, part_for_record_designs_js_1.entity)(`${type}_lines`),
                label: 'Job',
                target: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
            },
            {
                kind: 'addLink',
                entity: (0, part_for_record_designs_js_1.entity)(`${type}_lines`),
                label: 'Ordered as',
                target: (0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ORDER}_lines`),
            },
            { ...posting, costObjectLink: (0, part_for_record_designs_js_1.relation)(`${type}_lines_job`) },
        ],
    });
};
/** What takes a cost away again, and what a customer is billed, per job. */
const withCreditAndInvoice = (base) => withJobLines(withJobLines(base, exports.OUTSIDE_CREDIT, (0, linked_document_draft_js_1.openDocument)((0, part_for_record_designs_js_1.entity)(exports.OUTSIDE_CREDIT), 'Outside credit', (0, part_for_record_designs_js_1.entity)('party'), 'OC', 'credit', 'payable', 'northstar.ledger:role.expense')), exports.JOB_INVOICE, (0, linked_document_draft_js_1.openDocument)((0, part_for_record_designs_js_1.entity)(exports.JOB_INVOICE), 'Job invoice', (0, part_for_record_designs_js_1.entity)('party'), 'JI', 'debit', 'receivable'));
exports.withCreditAndInvoice = withCreditAndInvoice;
