"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.backOn = exports.aheadOn = exports.OTHER = exports.PREPAID = exports.BACK = exports.AHEAD = void 0;
exports.supplierMoney = supplierMoney;
/**
 * BILL-CONTROL-1, point 3: money paid to a supplier before the bill, and money
 * the supplier pays back, as the Builder's own form drafts them on a company's
 * own payments. Every record type here is made in Customize.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const monthly_books_designs_js_1 = require("./monthly-books-designs.js");
exports.AHEAD = `${monthly_books_designs_js_1.NS}:entity.custom_early_money`;
exports.BACK = `${monthly_books_designs_js_1.NS}:entity.custom_returned_money`;
exports.PREPAID = 'northstar.ledger:role.prepaid_expense';
exports.OTHER = 'northstar.ledger:role.other_current_asset';
function drafted(design, label, applicationLabel, prefix, standsOn) {
    const made = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(design, label, {
        credit: monthly_books_designs_js_1.PAYMENT_TYPE,
        applicationLabel,
        prefix,
        ...(standsOn ? { standsOn } : { supplierPaysBack: true }),
    });
    strict_1.default.ok(made.status === 'drafted', JSON.stringify(made));
    return made.change;
}
const aheadOn = (design, role = exports.PREPAID) => drafted(design, 'Early money', 'Early use', 'EM', role);
exports.aheadOn = aheadOn;
const backOn = (design) => drafted(design, 'Returned money', 'Returned use', 'RM');
exports.backOn = backOn;
/** Bills and payments, money paid ahead on the named account, money back. */
function supplierMoney(role = exports.PREPAID) {
    const first = [(0, monthly_books_designs_js_1.supplierTypes)()];
    const second = [...first, (0, exports.aheadOn)((0, monthly_books_designs_js_1.booksAuthored)(first), role)];
    return [...second, (0, exports.backOn)((0, monthly_books_designs_js_1.booksAuthored)(second))];
}
