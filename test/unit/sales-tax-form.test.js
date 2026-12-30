"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SALES-TAX-T3A: the ready form's catalog, the one change it drafts, and what
 * it says. No rate, place or "taxed or not" is in any of it: a tax code is a
 * word a person types.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const customize_sales_tax_form_js_1 = require("../../apps/web/src/customize-sales-tax-form.js");
const document_tax_refusals_js_1 = require("../../apps/web/src/document-tax-refusals.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const ns = 'northstar.app:';
const BILL = ns + 'entity.custom_customer_bill';
const CREDIT = ns + 'entity.custom_bill_credit';
const GOODWILL = ns + 'entity.custom_goodwill';
const apply = (authored, change) => {
    const parsed = (0, index_js_2.parseCustomizationPatch)(change);
    strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed).slice(0, 600));
    const result = (0, index_js_2.applyCustomizationPatches)(authored, [(0, index_js_2.preparePatchForRecording)(parsed.patch)], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
    return result.authored;
};
const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
const sold = apply(shipped, (0, index_js_2.draftLinkedDocument)(shipped, ns + 'entity.location', 'Dispatch orders', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    stock: 'demandAndTake',
    reference: { label: 'Goods', target: ns + 'entity.item' },
    headerReference: { label: 'Buyer', target: ns + 'entity.party' },
    columns: [{ label: 'Gross', format: 'money' }],
    invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
}));
const credit = (label, creditRole, prefix) => ({
    target: BILL,
    applicationLabel: 'Use ' + label,
    prefix,
    creditRole: creditRole,
});
const base = (() => {
    const lined = apply(sold, (0, index_js_2.draftSettlement)(sold, 'Bill credit', credit('bill credit', record_members_js_1.CREDIT_INVOICE_LINES, 'CN')));
    return apply(lined, (0, index_js_2.draftSettlement)(lined, 'Goodwill', credit('goodwill', 'northstar.ledger:role.revenue', 'GW')));
})();
const [target] = (0, index_js_2.salesTaxTargets)(base);
(0, node_test_1.default)('the form offers an invoice with every credit of its lines, and the others to tick', () => {
    strict_1.default.equal((0, index_js_2.salesTaxTargets)(shipped).length, 0, 'a company without the part');
    strict_1.default.equal((0, customize_sales_tax_form_js_1.salesTaxForms)((0, index_js_2.salesTaxTargets)(shipped)), '');
    strict_1.default.equal(target.invoice, BILL);
    strict_1.default.deepEqual(target.lineCredits.map((one) => one.entity), [CREDIT]);
    strict_1.default.deepEqual(target.otherCredits.map((one) => one.entity), [GOODWILL]);
    strict_1.default.equal(target.makers.length, 1, 'the button that bills its lines');
});
(0, node_test_1.default)('one change turns on the invoice and the credit of its lines; the others only when ticked', () => {
    const entities = (change) => {
        const { kind, patches } = change;
        strict_1.default.equal(kind, 'changeSet');
        return patches.map((one) => [one.entity, one.taxPoint]);
    };
    strict_1.default.deepEqual(entities((0, index_js_2.draftSalesTax)([target], { invoice: BILL })), [
        [BILL, undefined],
        [CREDIT, undefined],
    ]);
    const ticked = { invoice: BILL, otherCredits: [GOODWILL] };
    strict_1.default.deepEqual(entities((0, index_js_2.draftSalesTax)([target], ticked)), [
        [BILL, undefined],
        [CREDIT, undefined],
        [GOODWILL, true],
    ]);
    strict_1.default.match((0, index_js_2.salesTaxSentences)(target, { invoice: BILL }).join(' '), /“Goodwill” stays without sales tax: it gives back no tax\./u);
    strict_1.default.throws(() => (0, index_js_2.draftSalesTax)([target], { invoice: BILL, otherCredits: [CREDIT] }), /Choose credit notes of Customer bill/u);
});
(0, node_test_1.default)('a button takes the code typed for it, now or later, and never another', () => {
    const { maker } = target.makers[0];
    const codeOf = (app) => JSON.stringify(app.documentGenerations.map((g) => g.target.lines?.taxCode));
    strict_1.default.throws(() => (0, index_js_2.draftSalesTax)([target], { invoice: BILL, codes: { [maker]: 'x 1' } }), /“x 1” is not a tax code/u);
    const named = apply(base, (0, index_js_2.draftSalesTax)([target], { invoice: BILL, codes: { [maker]: 'X1' } }));
    strict_1.default.match(codeOf(named), /\{"code":"X1"\}/u);
    strict_1.default.deepEqual((0, index_js_2.salesTaxTargets)(named), [], 'nothing is left to ask');
    // Left blank first: the form then asks only for the codes, and says so.
    const blank = apply(base, (0, index_js_2.draftSalesTax)([target], { invoice: BILL }));
    strict_1.default.doesNotMatch(codeOf(blank), /code/u);
    const [later] = (0, index_js_2.salesTaxTargets)(blank);
    strict_1.default.equal(later.on, true);
    strict_1.default.match((0, customize_sales_tax_form_js_1.salesTaxForms)([later]), /Tax codes on Customer bill/u);
    strict_1.default.throws(() => (0, index_js_2.draftSalesTax)([later], { invoice: BILL }), /Type a tax code/u);
    const change = (0, index_js_2.draftSalesTax)([later], {
        invoice: BILL,
        codes: { [maker]: 'X1' },
    });
    const after = apply(blank, change);
    strict_1.default.match(codeOf(after), /\{"code":"X1"\}/u);
    // Whoever approves reads which button takes which code.
    const { text } = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, index_js_1.normalizeApplicationPackage)(structuredClone(blank)),
        to: (0, index_js_1.normalizeApplicationPackage)(structuredClone(after)),
        storage: [],
    });
    strict_1.default.match(text, /The button “.+” drafts its lines on “Customer bill” with tax code X1\./u);
    // An answer somebody gave is never replaced.
    const again = (0, index_js_2.applyCustomizationPatches)(after, [
        (0, index_js_2.preparePatchForRecording)((0, index_js_2.parseCustomizationPatch)(change).patch),
    ]);
    strict_1.default.ok(again.status === 'refused');
    strict_1.default.match(again.message, /already names a tax code/u);
});
(0, node_test_1.default)('the lines without a code are named, and every refusal is a sentence', () => {
    strict_1.default.equal((0, open_item_capability_executor_js_1.linesWithoutTaxCode)([{ name: 'Cleaning' }], 3), '“Cleaning” has no tax code. Type a tax code on that line, then issue it again. Nothing was issued.');
    strict_1.default.match((0, open_item_capability_executor_js_1.linesWithoutTaxCode)([{ number: '2' }, { name: 'Rent' }, {}], 3), /^Line 2, “Rent” and 1 more line have no tax code\. Type a tax code on each/u);
    strict_1.default.match((0, open_item_capability_executor_js_1.linesWithoutTaxCode)([{}], 1), /^Its line has no tax code/u);
    strict_1.default.match((0, open_item_capability_executor_js_1.linesWithoutTaxCode)([{}, {}], 5), /^2 of its 5 lines have no tax code/u);
    for (const reason of [
        'tax.codeUnavailable',
        'tax.noVersionInForce',
        'tax.companyNotRegistered',
        'ledger.unmappedRole: northstar.ledger:role.tax_payable tax-a',
    ]) {
        const said = (0, document_tax_refusals_js_1.documentTaxRefusal)(new Error(reason));
        strict_1.default.match(said ?? '', /Nothing was issued\.$/u, reason);
        strict_1.default.doesNotMatch(said, /tax-a|northstar|tax\.[a-z]/u);
    }
    strict_1.default.equal((0, document_tax_refusals_js_1.documentTaxRefusal)(new Error('tax.other')), null);
});
