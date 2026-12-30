"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SALES-TAX-T7A without a database: what the form offers for a supplier's
 * bill, what the change says, and what the compiler refuses.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const customize_sales_tax_form_js_1 = require("../../apps/web/src/customize-sales-tax-form.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const supplier_tax_design_js_1 = require("../helpers/supplier-tax-design.js");
const NS = 'northstar.app:';
const BILL = `${NS}entity.custom_supplier_bills`;
const CREDIT = `${NS}entity.custom_supplier_credit`;
const PLAIN = `${NS}entity.custom_agreed_credit`;
const design = (0, supplier_tax_design_js_1.supplierTaxApplication)();
const taxes = design.authored.documentTaxes;
const of = (entityId) => taxes.find((tax) => tax.entityId === entityId);
(0, node_test_1.default)('the form turns a supplier bill and the credit for its goods on together', () => {
    strict_1.default.deepEqual([design.target.supplier, design.target.lineCredits.map((c) => c.entity)], [true, [CREDIT]]);
    strict_1.default.deepEqual(design.target.otherCredits.map((c) => c.entity), [PLAIN]);
    const bill = of(BILL);
    strict_1.default.equal(bill.printedTaxLimitMinor, 2);
    strict_1.default.match(String(bill.printedTaxFieldId), /_tax_as_printed$/u);
    strict_1.default.equal(of(CREDIT).lineTaxCodeFieldId, undefined);
    strict_1.default.equal(of(CREDIT).printedTaxFieldId, undefined);
    strict_1.default.ok(of(PLAIN).taxPointFieldId);
    const said = design.says.join(' ');
    strict_1.default.match(said, /only a tax claimed back in full can be on such a bill/u);
    strict_1.default.match(said, /differs from ours by at most 2 cents/u);
    strict_1.default.match(said, /gives back the tax the bill was issued with, never more/u);
    const html = (0, customize_sales_tax_form_js_1.salesTaxForms)([design.target]);
    strict_1.default.match(html, /name="taxPrintedLimit"/u);
    strict_1.default.match(html, /Ask your accountant which limit to use/u);
    strict_1.default.doesNotMatch(html, /value="\d/u, 'the form suggests a limit');
});
(0, node_test_1.default)('a limit is a whole number of cents, and only a supplier bill has one', () => {
    for (const printedLimit of ['1.5', '-1', '12345', 'two'])
        strict_1.default.throws(() => (0, index_js_2.draftSalesTax)([design.target], { invoice: BILL, printedLimit }), /whole number/u, printedLimit);
    const invoice = Object.fromEntries(Object.entries(design.target).filter(([key]) => key !== 'supplier'));
    strict_1.default.throws(() => (0, index_js_2.draftSalesTax)([invoice], { invoice: BILL, printedLimit: '2' }), /Only a supplier bill/u);
    const blank = (0, index_js_2.draftSalesTax)([design.target], { invoice: BILL });
    strict_1.default.equal(blank.patches[0].printedTax, undefined, 'a limit was chosen');
});
(0, node_test_1.default)('a printed tax has no place on a credit for goods sent back', () => {
    const change = {
        kind: 'declareDocumentTax',
        schemaVersion: 'v6',
        entity: CREDIT,
        printedTax: { limitCents: 2 },
    };
    const refused = (0, index_js_2.applyCustomizationPatches)(design.before, [change]);
    strict_1.default.match(JSON.stringify(refused), /the bill's own/u);
});
(0, node_test_1.default)('the journal names a tax on its lines, once', () => {
    const post = design.authored.operations.find((o) => o.documentPosting?.handTax);
    const { header, handTax } = post.documentPosting;
    strict_1.default.equal(header.entity, supplier_tax_design_js_1.JOURNAL);
    strict_1.default.match(String(handTax.taxFieldId), /custom_bookkeeping_draft_line_tax$/u);
    const again = (0, index_js_2.applyCustomizationPatches)(design.authored, [
        { kind: 'declareJournalTax', entity: supplier_tax_design_js_1.JOURNAL },
    ]);
    strict_1.default.match(JSON.stringify(again), /CUSTOMIZE_JOURNAL_TAX_INVALID/u);
});
(0, node_test_1.default)('a bill has no tax without the credit for its goods', () => {
    const alone = (0, index_js_2.applyCustomizationPatches)(design.before, [
        {
            kind: 'declareDocumentTax',
            schemaVersion: 'v6',
            entity: BILL,
        },
    ]);
    strict_1.default.ok(alone.status === 'applied', JSON.stringify(alone).slice(0, 500));
    const bound = (0, open_item_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(structuredClone(alone.authored)));
    strict_1.default.match(bound.status === 'refused' ? bound.message : bound.status, /have sales tax together or not at all/u);
});
(0, node_test_1.default)('the limit is added and changed after tax is on, under the same review', () => {
    const apply = (from, change) => {
        const done = (0, index_js_2.applyCustomizationPatches)(from, [change]);
        strict_1.default.ok(done.status === 'applied', JSON.stringify(done).slice(0, 600));
        return done.authored;
    };
    const plain = apply(design.before, (0, index_js_2.draftSalesTax)([design.target], {
        invoice: BILL,
        otherCredits: [PLAIN],
    }));
    let now = plain;
    for (const [printedLimit, says, before] of [
        ['3', /until now it could not be typed/u, undefined],
        ['5', /until now 3/u, 3],
    ]) {
        const targets = (0, index_js_2.salesTaxTargets)(now);
        const target = targets.find((one) => one.invoice === BILL);
        strict_1.default.equal(target.printedLimit, before);
        strict_1.default.match((0, customize_sales_tax_form_js_1.salesTaxForms)([target]), /name="taxPrintedLimit"/u);
        const choice = { invoice: BILL, printedLimit };
        strict_1.default.match((0, index_js_2.salesTaxSentences)(target, choice).join(' '), says);
        now = apply(now, (0, index_js_2.draftSalesTax)(targets, choice));
        for (const entity of [BILL, PLAIN])
            strict_1.default.equal(now.documentTaxes.find((tax) => tax.entityId === entity)
                .printedTaxLimitMinor, Number(printedLimit));
        strict_1.default.throws(() => (0, index_js_2.draftSalesTax)((0, index_js_2.salesTaxTargets)(now), choice), /may differ by \d cents already/u);
    }
    (0, index_js_1.normalizeApplicationPackage)(structuredClone(now));
});
