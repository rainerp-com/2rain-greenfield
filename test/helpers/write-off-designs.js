"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.neverPaid = exports.takenBack = exports.mooringPayment = exports.mooringInvoice = exports.LOST = exports.PAID = exports.MOORING = void 0;
/**
 * BOOKS-GAPS-1: a harbour's own invoices, the way its members pay them, and the
 * credit note that writes off what will never be paid, each made by the function
 * the form in Customize calls. No line of the program knows these types.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const monthly_books_designs_js_1 = require("./monthly-books-designs.js");
exports.MOORING = 'custom_mooring_invoice';
exports.PAID = 'custom_mooring_payment';
exports.LOST = 'custom_never_paid';
const entity = (local) => `${monthly_books_designs_js_1.NS}:entity.${local}`;
const mooringInvoice = () => ({
    kind: 'changeSet',
    patches: (0, linked_document_draft_js_1.openDocument)(entity(exports.MOORING), 'Mooring invoice', `${monthly_books_designs_js_1.NS}:entity.party`, 'MI'),
});
exports.mooringInvoice = mooringInvoice;
const settled = (chain, label, more) => {
    const change = (0, linked_document_draft_js_1.draftSettlement)((0, monthly_books_designs_js_1.booksAuthored)(chain), label, {
        target: entity(exports.MOORING),
        ...more,
    });
    strict_1.default.ok(change, `${label} is not offered`);
    return change;
};
const mooringPayment = (chain) => settled(chain, 'Mooring payment', {
    applicationLabel: 'Payment use',
    prefix: 'MP',
    goesTo: 'bank',
});
exports.mooringPayment = mooringPayment;
/** What was billed and is taken back: less income. */
const takenBack = (chain) => settled(chain, 'Berth credit', {
    applicationLabel: 'Berth credit use',
    prefix: 'BC',
    creditRole: 'northstar.ledger:role.revenue',
});
exports.takenBack = takenBack;
/** “Written off”: every such credit says which account it is. */
const neverPaid = (chain, creditRole = 'northstar.openitem:credit.written_off') => settled(chain, 'Never paid', {
    applicationLabel: 'Never paid use',
    prefix: 'NP',
    creditRole,
});
exports.neverPaid = neverPaid;
