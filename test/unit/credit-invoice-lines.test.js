"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CREDIT-PART-1: a customer credit that takes back lines of one invoice, made
 * by the Customize form's builder: it reverses the invoice's own account, its
 * links are required, approval rebuilds it whole, and an invoice whose tax or
 * accounts it could not take back exactly is refused.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const open_item_js_1 = require("../../packages/canonical-model/src/open-item.js");
const document_tax_js_1 = require("../../packages/canonical-model/src/document-tax.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const line_account_design_js_1 = require("../helpers/line-account-design.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const ns = 'northstar.app:';
const recorded = (input) => {
    const parsed = (0, index_js_2.parseCustomizationPatch)(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed).slice(0, 600));
    return (0, index_js_2.preparePatchForRecording)(parsed.patch);
};
const apply = (authored, patch) => {
    const result = (0, index_js_2.applyCustomizationPatches)(authored, [patch], undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result).slice(0, 600));
    return result.authored;
};
const base = apply(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8')), recorded((0, index_js_2.draftLinkedDocument)(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8')), ns + 'entity.location', 'Dispatch orders', 'exactDecimal', {
    linesLabel: 'Entries',
    valueLabel: 'Requested',
    stock: 'demandAndTake',
    reference: { label: 'Goods', target: ns + 'entity.item' },
    headerReference: { label: 'Buyer', target: ns + 'entity.party' },
    columns: [{ label: 'Gross', format: 'money' }],
    invoice: { label: 'Customer bill', prefix: 'CB', amountLabel: 'Gross' },
})));
const refusal = (authored, change) => {
    const result = (0, index_js_2.applyCustomizationPatches)(authored, [recorded(change)], undefined, true);
    strict_1.default.notEqual(result.status, 'applied', 'it was applied');
    return JSON.stringify(result);
};
const intent = {
    target: ns + 'entity.custom_customer_bill',
    applicationLabel: 'Use bill credit',
    prefix: 'CN',
    creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
};
const change = () => recorded((0, index_js_2.draftSettlement)(base, 'Bill credit', intent));
const bind = (authored) => (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(structuredClone(authored)));
(0, node_test_1.default)('a line credit reverses the invoice’s own account and is bound to its lines', () => {
    const credited = apply(base, change());
    const result = bind(credited);
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    const issue = result.binding.operations.get(ns + 'operation.custom_bill_credit_action_issue');
    strict_1.default.ok(issue?.bindingVersion === 'openItem.issue/v2');
    strict_1.default.deepEqual(issue.item.posting?.counterRole.allowedRoleIds, [
        'northstar.ledger:role.revenue',
    ]);
    strict_1.default.equal(issue.item.credits?.invoice.entityId, intent.target, 'the credit names no invoice');
    strict_1.default.equal(issue.item.credits?.creditors.length, 1);
    const voided = result.binding.operations.get(ns + 'operation.custom_customer_bill_action_void');
    strict_1.default.ok(voided?.bindingVersion === 'openItem.void/v1');
    strict_1.default.equal(voided.creditors?.[0]?.entityId, ns + 'entity.custom_bill_credit', 'the invoice could be voided under a live credit');
    // The shipped stock lines name lots and serials, a later reader (155).
    const floors = (authored) => (0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)((0, without_line_numbers_js_1.withoutLineNumbers)(authored)));
    strict_1.default.equal(floors(credited)[0], open_item_js_1.CREDIT_QUANTITY_OPERATION_READER);
    strict_1.default.equal(issue.item.credits?.quantityFieldId, ns + 'field.custom_bill_credit_lines_quantity');
    // One proposed before its lines had a quantity is rebuilt as it was.
    const earlier = recorded((0, index_js_2.draftSettlement)(base, 'Bill credit', { ...intent, creditQuantity: false }));
    const rebuilt = (patch) => (0, index_js_2.matchesLinkedDocument)(base, (0, index_js_2.pinCompiledPostings)(patch, (0, index_js_1.normalizeApplicationPackage)(apply(base, patch))));
    strict_1.default.ok(rebuilt(earlier), 'an earlier credit note is not rebuilt');
    strict_1.default.ok(rebuilt(change()));
    strict_1.default.equal(floors(apply(base, earlier))[0], open_item_js_1.CREDIT_LINES_OPERATION_READER);
    strict_1.default.notEqual(floors(base)[0], open_item_js_1.CREDIT_LINES_OPERATION_READER);
});
(0, node_test_1.default)('BATCH-257: a line credit that also states its sending binds with both, under the later reader', () => {
    const sent = (authored) => {
        const credited = structuredClone(authored);
        const credit = credited.openItems.find(({ entityId }) => entityId === ns + 'entity.custom_bill_credit');
        credit.sending = 'marked';
        const result = bind(credited);
        strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
        const issue = result.binding.operations.get(ns + 'operation.custom_bill_credit_action_issue');
        strict_1.default.ok(issue?.bindingVersion === 'openItem.issue/v2');
        strict_1.default.equal(issue.item.sending, 'marked');
        strict_1.default.equal(issue.item.credits?.invoice.entityId, intent.target);
        return (0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)((0, without_line_numbers_js_1.withoutLineNumbers)(credited)))[0];
    };
    const earlier = recorded((0, index_js_2.draftSettlement)(base, 'Bill credit', { ...intent, creditQuantity: false }));
    strict_1.default.equal(sent(apply(base, earlier)), open_item_js_1.DOCUMENT_SENDING_OPERATION_READER);
    // BILL-TAKEN-1: with a quantity on its lines that reader is the later one.
    strict_1.default.equal(sent(apply(base, change())), open_item_js_1.CREDIT_QUANTITY_OPERATION_READER);
    strict_1.default.ok(open_item_js_1.CREDIT_QUANTITY_OPERATION_READER > open_item_js_1.DOCUMENT_SENDING_OPERATION_READER);
});
(0, node_test_1.default)('a typed credit counts with the line credits of its invoice, money received does not', () => {
    const typed = recorded((0, index_js_2.draftSettlement)(base, 'Goodwill credit', {
        ...intent,
        applicationLabel: 'Use goodwill',
        prefix: 'GC',
        creditRole: 'northstar.ledger:role.revenue',
    }));
    const receipt = recorded((0, index_js_2.draftSettlement)(base, 'Customer receipt', {
        target: intent.target,
        applicationLabel: 'Payment allocation',
        prefix: 'RC',
    }));
    const before = apply(apply(base, typed), receipt);
    const applyOf = (authored, type) => {
        const result = bind(authored);
        strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
        const issue = result.binding.operations.get(ns + 'operation.custom_bill_credit_action_issue');
        const binding = result.binding.operations.get(ns + 'operation.' + type + '_create');
        strict_1.default.ok(binding?.bindingVersion === 'openItem.apply/v1');
        return {
            binding,
            credits: issue?.bindingVersion === 'openItem.issue/v2'
                ? issue.item.credits
                : undefined,
        };
    };
    strict_1.default.equal(applyOf(before, 'custom_use_goodwill').binding.creditors, undefined, 'a design without a line credit changed');
    const after = apply(before, change());
    const { binding, credits } = applyOf(after, 'custom_use_goodwill');
    strict_1.default.equal(binding.creditors?.length, 1);
    strict_1.default.deepEqual(credits?.uses.map((use) => use.credit.entityId).sort(), [ns + 'entity.custom_bill_credit', ns + 'entity.custom_goodwill_credit'], 'the invoice’s other credit notes are not counted');
    strict_1.default.deepEqual(binding.creditUses, credits?.uses);
    strict_1.default.equal(applyOf(after, 'custom_payment_allocation').binding.creditors, undefined, 'a payment was counted as a credit');
});
(0, node_test_1.default)('approval rebuilds a line credit whole', () => {
    const patch = change();
    const reviewed = (0, index_js_2.pinCompiledPostings)(patch, (0, index_js_1.normalizeApplicationPackage)(apply(base, patch)));
    strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(base, reviewed), true);
    const loose = structuredClone(reviewed);
    delete loose.patches.find((p) => p.kind === 'declareOpenItem').creditsLines;
    strict_1.default.equal((0, index_js_2.matchesLinkedDocument)(base, loose), false, 'a credit without the invoice’s limit passed as reviewed');
});
(0, node_test_1.default)('an invoice and its line credit have sales tax together or not at all', () => {
    const tax = (entity) => recorded({ kind: 'declareDocumentTax', schemaVersion: 'v6', entity });
    const credit = ns + 'entity.custom_bill_credit';
    const both = (app) => {
        const result = bind(app);
        strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
        const issue = (id) => {
            const found = result.binding.operations.get(ns + 'operation.' + id + '_action_issue');
            strict_1.default.ok(found?.bindingVersion === 'openItem.issue/v2');
            return found.tax;
        };
        strict_1.default.ok(issue('custom_customer_bill')?.lineTaxCodeFieldId);
        const own = issue('custom_bill_credit');
        strict_1.default.equal(own?.fromInvoice, true);
        strict_1.default.equal(own?.lineTaxCodeFieldId, undefined);
        return app;
    };
    // Taxed first: the form's builder makes the credit with the tax beside it.
    const taxed = apply(base, tax(intent.target));
    const drafted = (0, index_js_2.draftSettlement)(taxed, 'Bill credit', intent);
    strict_1.default.ok(drafted, 'no line credit is offered for a taxed invoice');
    both(apply(taxed, recorded(drafted)));
    // Credited first: one of the two alone is refused, both together are bound.
    const credited = apply(base, change());
    for (const one of [intent.target, credit]) {
        const result = bind(apply(credited, tax(one)));
        strict_1.default.ok(result.status === 'refused', 'an invoice was taxed without the credit of its lines');
        strict_1.default.match(result.message, /have sales tax together or not at all/u);
    }
    const app = both(apply(apply(credited, tax(intent.target)), tax(credit)));
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(app)).includes(document_tax_js_1.DOCUMENT_TAX_CREDIT_OPERATION_READER), 'a runtime that does not know a taxed line credit would serve it');
    // Its tax is the invoice's: it can declare none of its own.
    strict_1.default.equal((0, index_js_2.applyCustomizationPatches)(credited, [
        recorded({
            kind: 'declareDocumentTax',
            schemaVersion: 'v6',
            entity: credit,
            taxPoint: true,
        }),
    ]).status, 'unsupported');
});
(0, node_test_1.default)('what is left to credit is said in words, naming no record', () => {
    strict_1.default.equal((0, open_item_capability_executor_js_1.creditLineRefusal)(new Error('openItemPost.creditOverLine: CAD 5.00 6.00')), 'Only CAD 5.00 of an invoice line is left to credit, and this credit takes 6.00 of it. Lower the amount, or void an earlier credit first.');
    for (const [refusal, words] of [
        ['creditOverInvoice: CAD 0 100.00', /only CAD 0 is left to credit/u],
        ['creditUseOverInvoice: CAD 40.00 40.01', /would use 40\.01/u],
        ['creditAccountRetired: 4000 Sales', /account 4000 Sales, which is no/u],
        ['creditInvoiceAccounts', /booked on more than one account/u],
        ['creditOtherPrice', /issued at another price.*Send the goods back/u],
    ]) {
        const said = (0, open_item_capability_executor_js_1.creditLineRefusal)(new Error('openItemPost.' + refusal));
        strict_1.default.match(said ?? '', words);
        strict_1.default.ok(said.length <= 600, 'too long for a page to show');
    }
    strict_1.default.equal((0, open_item_capability_executor_js_1.creditLineRefusal)(new Error('openItemPost.other')), undefined);
});
(0, node_test_1.default)('a credit paid back or held for a record is on no invoice', () => {
    const goodwill = ns + 'entity.custom_goodwill_credit';
    let app = apply(base, recorded((0, index_js_2.draftSettlement)(base, 'Goodwill credit', {
        ...intent,
        applicationLabel: 'Use goodwill',
        prefix: 'GC',
        creditRole: 'northstar.ledger:role.revenue',
    })));
    for (const [label, prefix, heldFor] of [
        ['Paid back', 'PB', undefined],
        ['Kept apart', 'KA', ns + 'entity.custom_dispatch_orders'],
    ]) {
        const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(app, label, {
            credit: goodwill,
            applicationLabel: label + ' use',
            prefix,
            ...(heldFor && { heldFor }),
        });
        strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        app = apply(app, recorded(drafted.change));
    }
    const result = bind(app);
    strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
    const used = new Map();
    for (const operation of result.binding.operations.values())
        if (operation.bindingVersion === 'openItem.apply/v1' &&
            operation.source.entityId === goodwill)
            used.set(operation.target.entityId, (0, open_item_js_1.creditUsedFor)(operation.target));
    strict_1.default.deepEqual([...used].sort(), [
        [intent.target, 'invoice'],
        [ns + 'entity.custom_kept_apart', 'held'],
        [ns + 'entity.custom_paid_back', 'paidBack'],
    ]);
});
(0, node_test_1.default)('a refused press on held money says a figure changed only when one did', () => {
    const said = (key) => (0, surface_runtime_js_1.heldUseRefusal)(new Error('openItem.' + key));
    for (const key of [
        'recordChanged',
        'recordMissing',
        'exceedsBalance',
        'targetNotOpen',
    ])
        strict_1.default.match(said(key) ?? '', /^The held money or the document changed/u);
    for (const key of ['policyChanged', 'approvalRequired']) {
        strict_1.default.match(said(key) ?? '', /^What you are allowed to do was changed/u);
        strict_1.default.doesNotMatch(said(key), /held money or the document changed/u);
    }
    strict_1.default.doesNotMatch(said('figureMissing') ?? 'changed', /changed/u);
    for (const key of ['recordChanged', 'policyChanged', 'figureMissing'])
        strict_1.default.match(said(key), /Nothing was done\./u);
    strict_1.default.equal((0, surface_runtime_js_1.heldUseRefusal)(new Error('something else broke')), null);
});
(0, node_test_1.default)('CREDIT-LINE-ACCOUNT-1: lines that choose their account are credited line by line, for a customer and a supplier', () => {
    const income = 'northstar.ledger:role.other_income';
    const revenue = 'northstar.ledger:role.revenue';
    const costs = [
        'northstar.ledger:role.expense',
        'northstar.ledger:role.other_expense',
    ];
    for (const [direction, type, label, roles, own, link] of [
        [
            'receivable',
            'custom_mixed',
            'Mixed',
            [income, revenue],
            revenue,
            'invoice',
        ],
        ['payable', 'custom_costs', 'Costs', costs, costs[0], 'bill'],
    ]) {
        const patches = (0, linked_document_draft_js_1.openDocument)(`${ns}entity.${type}`, label, ns + 'entity.party', 'MX', 'debit', direction);
        const app = apply(base, recorded({
            kind: 'changeSet',
            patches: [
                ...patches.slice(0, -1),
                {
                    ...patches.at(-1),
                    allowedRoleIds: roles,
                    lineChoosesAccount: true,
                },
            ],
        }));
        const target = (0, linked_document_draft_js_1.staffSettlementTargets)(app, (0, linked_document_draft_js_1.staffLineReferenceTargets)(app)).find((one) => one.target === `${ns}entity.${type}`);
        strict_1.default.equal(target?.lineCredit?.chosen, true, 'the form does not know');
        const patch = recorded((0, index_js_2.draftSettlement)(app, 'Less', {
            target: `${ns}entity.${type}`,
            applicationLabel: 'Less used',
            prefix: 'LS',
            creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
        }));
        // BATCH-276: said in the change itself, by which the real sign-in holds it back.
        const unsaid = structuredClone(patch);
        const opens = unsaid.patches.find((one) => one.creditsLines).creditsLines;
        strict_1.default.equal(opens.eachAccount, true, 'the change does not say it');
        delete opens.eachAccount;
        strict_1.default.match(refusal(app, unsaid), /Say that each line lowers the account it was billed to/u);
        const credited = apply(app, patch);
        strict_1.default.ok((0, index_js_2.matchesLinkedDocument)(app, (0, index_js_2.pinCompiledPostings)(patch, (0, index_js_1.normalizeApplicationPackage)(credited))), 'approval does not rebuild it');
        const result = bind(credited);
        strict_1.default.ok(result.status === 'bound', JSON.stringify(result));
        const issue = result.binding.operations.get(ns + 'operation.custom_less_action_issue');
        strict_1.default.ok(issue?.bindingVersion === 'openItem.issue/v2');
        // The credit has no choice of its own: the invoice's entry is the answer.
        strict_1.default.deepEqual(issue.item.posting?.counterRole.allowedRoleIds, [own]);
        strict_1.default.equal(issue.item.posting?.counterRole.lineRoleFieldId, undefined);
        strict_1.default.equal(issue.item.credits?.invoiceRelationId, `${ns}relation.custom_less_${link}`);
        strict_1.default.match((0, index_js_2.renderReleaseDiff)({
            from: app,
            to: credited,
            storage: [],
            diff: { changes: [] },
        }).text, /Each line of “?Less”? lowers the account that the .* line it takes back was billed to/u);
    }
});
(0, node_test_1.default)('BATCH-276: a credit on one account may not say that each line has its own', () => {
    const said = structuredClone(change());
    const opens = said.patches.find((one) => one.creditsLines).creditsLines;
    strict_1.default.equal(opens.eachAccount, undefined);
    opens.eachAccount = true;
    strict_1.default.match(refusal(base, said), /lines that all went to one account/u);
});
(0, node_test_1.default)('CREDIT-LINE-ACCOUNT-1: a refusal about a supplier’s bill speaks of a bill and a supplier', () => {
    const said = (key) => (0, open_item_capability_executor_js_1.creditLineRefusal)(new Error('openItemPost.' + key), 'payable');
    strict_1.default.equal(said('creditPartyDiffers'), 'The bill belongs to another supplier. A credit goes to the supplier who billed.');
    strict_1.default.match(said('creditOverLine: CAD 1.00 2.00'), /of a bill line is left/u);
    strict_1.default.match(said('creditAssetLine: #7'), /takes back a bill line that was booked as a fixed asset\..* It is asset #7 in the register: withdraw that asset first\. .*void the bill and enter it again/u);
    strict_1.default.doesNotMatch(said('creditAssetLine: '), /register/u);
    strict_1.default.ok(said('creditAssetLine: #7').length <= 600);
    strict_1.default.match(said('creditAssetLine: ask'), /It may be in the asset register: ask whoever keeps it\./u);
    strict_1.default.match(said('creditAssetLine: disposed'), /The bill of a sold or scrapped asset is put right by the bookkeeper\. The other lines/u);
    strict_1.default.doesNotMatch(said('creditAssetLine: disposed'), /withdraw|void/u);
    // A name somebody typed stays as it was typed.
    strict_1.default.match(said('creditAccountRetired: 6000 Late invoice fees'), /^The bill was booked on account 6000 Late invoice fees, which/u);
});
(0, node_test_1.default)('CREDIT-LINE-ACCOUNT-1: shares onto a bill whose lines choose their account ask that account', () => {
    // The design's own step asks the form's offers and fails without the account.
    strict_1.default.doesNotThrow(() => (0, three_in_one_setup_js_1.composeSteps)([line_account_design_js_1.sold, line_account_design_js_1.projects, line_account_design_js_1.inShares]));
});
