"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.supplierTaxApplication = exports.JOURNAL = void 0;
/**
 * SALES-TAX-T7A: the finished supplier design (`supplier-credit-design`) with
 * the sales tax form pressed on its bills, which turns the credit for goods
 * sent back on in the same change, and "Tax on journal lines". A printed tax
 * may differ by 2 cents. Rates are entered by the tests and invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const combined_business_js_1 = require("./combined-business.js");
const supplier_credit_design_js_1 = require("./supplier-credit-design.js");
exports.JOURNAL = 'northstar.app:entity.bookkeeping_draft';
let made;
function build() {
    const { base, authored, patches, bills } = (0, supplier_credit_design_js_1.supplierCreditDesign)();
    const targets = (0, index_js_1.salesTaxTargets)(authored);
    const target = targets.find((one) => one.invoice === bills);
    strict_1.default.ok(target, 'the form offers the supplier bill');
    const choice = {
        invoice: bills,
        // The agreed credit names no goods: its code is typed by hand.
        otherCredits: target.otherCredits.map((one) => one.entity),
        printedLimit: '2',
    };
    const added = [
        (0, index_js_1.draftSalesTax)(targets, choice),
        { kind: 'declareJournalTax', entity: exports.JOURNAL },
    ].map((change) => {
        const parsed = (0, index_js_1.parseCustomizationPatch)(change);
        strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
        return parsed.patch;
    });
    const all = [...patches, ...added];
    const applied = (0, index_js_1.applyCustomizationPatches)(base, all, undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied).slice(0, 900));
    return {
        base,
        before: authored,
        authored: applied.authored,
        patches: all,
        added,
        bills,
        target,
        says: (0, index_js_1.salesTaxSentences)(target, choice),
        compiled: (0, combined_business_js_1.installableRelease)(all),
    };
}
/** The design as an installable release, made once in a process. */
const supplierTaxApplication = () => (made ??= build());
exports.supplierTaxApplication = supplierTaxApplication;
