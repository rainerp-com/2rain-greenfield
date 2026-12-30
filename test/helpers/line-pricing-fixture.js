"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.change = exports.PRICED_KINDS = exports.field = exports.relation = exports.entity = exports.party = exports.ns = void 0;
exports.pricedDocument = pricedDocument;
exports.pricingChange = pricingChange;
exports.pricedChanges = pricedChanges;
exports.pricedAuthored = pricedAuthored;
exports.pricedApplication = pricedApplication;
exports.unpricedApplication = unpricedApplication;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
/**
 * BILLING-RULES-REDO-1: two owner-built documents with priced lines, built
 * only from Customize changes: a supplier bill (purchase, payable) and a
 * customer invoice (sale, receivable). Each line computes its amount from
 * quantity x unit price with the three pricing rules. Nothing here is built
 * in; the document names are examples.
 */
exports.ns = 'northstar.app:';
exports.party = exports.ns + 'entity.party';
const entity = (local) => exports.ns + 'entity.custom_' + local;
exports.entity = entity;
const relation = (local) => exports.ns + 'relation.custom_' + local;
exports.relation = relation;
const field = (local) => exports.ns + 'field.custom_' + local;
exports.field = field;
const role = (local) => 'northstar.ledger:role.' + local;
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
exports.PRICED_KINDS = [
    'priced_bill',
    'priced_invoice',
];
const linesOf = (record) => ({
    kind: 'addLineTable',
    entity: record,
    label: 'Lines',
    fields: [
        { label: 'Item', type: 'text' },
        { label: 'Quantity', type: 'decimal', scale: 3 },
        { label: 'Unit price', ...money },
        { label: 'Percent off', type: 'decimal', scale: 2 },
        { label: 'Amount off', ...money },
        { label: 'No charge', type: 'yesNo' },
        { label: 'Amount', ...money },
    ],
});
/** The document type and its lines (no pricing yet). */
function pricedDocument(kind) {
    const bill = kind === 'priced_bill';
    const record = (0, exports.entity)(kind);
    const account = role(bill ? 'expense' : 'revenue');
    // Fix lane: an order is a document that is neither issued nor posted (no
    // open item, no lifecycle): its priced lines are only ever saved.
    if (kind === 'priced_order')
        return [
            {
                kind: 'addRecordType',
                label: 'Priced order',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Currency', type: 'currency', required: true },
                ],
            },
            { kind: 'addLink', entity: record, label: 'Account', target: exports.party },
            linesOf(record),
            // Money on its lines reads the order's currency, fixed at creation.
            {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: record,
                value: { kind: 'createOnly', fieldId: (0, exports.field)(`${kind}_currency`) },
            },
        ];
    return [
        {
            kind: 'addRecordType',
            label: bill ? 'Priced bill' : 'Priced invoice',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
                { label: 'Number', type: 'text' },
                { label: 'Document date', type: 'date' },
                ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
                    label,
                    ...money,
                })),
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: record,
            initial: 'Draft',
            states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })),
            transitions: [
                { label: 'Issue', from: 'Draft', to: 'Open' },
                { label: 'Void', from: 'Open', to: 'Void' },
            ],
        },
        {
            kind: 'addLink',
            entity: record,
            label: 'Account',
            target: exports.party,
            required: true,
        },
        linesOf(record),
        {
            ...(0, open_item_fixture_js_1.declareItem)(kind, 'debit', {
                lines: {
                    relation: (0, exports.relation)(kind + '_lines_parent'),
                    amountField: (0, exports.field)(kind + '_lines_amount'),
                },
            }, bill ? 'payable' : 'receivable'),
            documentDateField: (0, exports.field)(kind + '_document_date'),
            numbering: { prefix: bill ? 'PB' : 'PI' },
        },
        {
            kind: 'declareOpenItemPosting',
            entity: record,
            defaultRoleId: account,
            allowedRoleIds: [account],
        },
    ];
}
const line = (kind, name) => (0, exports.field)(`${kind}_lines_${name}`);
/** The Customize change that prices a document's lines (all three rules). */
function pricingChange(kind, pricing = {
    noChargeFieldId: line(kind, 'no_charge'),
    percentOffFieldId: line(kind, 'percent_off'),
    amountOffFieldId: line(kind, 'amount_off'),
}) {
    return {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, exports.entity)(`${kind}_lines`),
        value: {
            kind: 'derived',
            fieldId: line(kind, 'amount'),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: line(kind, 'quantity') },
                right: { kind: 'field', fieldId: line(kind, 'unit_price') },
            },
            pricing,
        },
    };
}
const change = (patch) => (0, index_js_1.preparePatchForRecording)(index_js_1.CustomizationPatchSchema.parse(patch));
exports.change = change;
/** The owner's changes, in the order Customize records them. */
function pricedChanges(kinds = exports.PRICED_KINDS) {
    return kinds.flatMap((kind) => [
        (0, exports.change)({ kind: 'changeSet', patches: pricedDocument(kind) }),
        (0, exports.change)(pricingChange(kind)),
    ]);
}
function pricedAuthored(kinds = exports.PRICED_KINDS) {
    const result = (0, index_js_1.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, pricedChanges(kinds), undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return result.authored;
}
// The fixture installs the compiled result with test permissions so the
// gateway can execute it in an empty company.
function pricedApplication(kinds = exports.PRICED_KINDS) {
    const authored = pricedAuthored(kinds);
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored));
}
/**
 * The same documents before the owner prices them: the starting release of
 * the Customize-path test, which drafts, approves and activates
 * `pricingChange` through the Customize service.
 */
function unpricedApplication(kinds = exports.PRICED_KINDS) {
    const result = (0, index_js_1.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, kinds.map((kind) => (0, exports.change)({ kind: 'changeSet', patches: pricedDocument(kind) })), undefined, true);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status === 'applied' ? null : result));
    return (0, line_totals_fixture_js_1.rentalApplication)(result.authored, (0, index_js_1.customPermissionBindings)(result.authored));
}
