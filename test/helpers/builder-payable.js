"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.supplierDocument = supplierDocument;
exports.incomingRequest = incomingRequest;
exports.payableApplication = payableApplication;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const ns = 'northstar.app:';
const party = ns + 'entity.party';
const entity = (local) => ns + 'entity.custom_' + local;
const relation = (local) => ns + 'relation.custom_' + local;
const field = (local) => ns + 'field.custom_' + local;
const role = (local) => 'northstar.ledger:role.' + local;
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
function supplierDocument(bill) {
    const local = bill ? 'supplier_bill' : 'supplier_payment';
    const label = bill ? 'Supplier bill' : 'Supplier payment';
    const record = entity(local);
    const account = role(bill ? 'expense' : 'cash');
    return [
        {
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
                { label: 'Number', type: 'text' },
                { label: 'Document date', type: 'date' },
                ...(!bill ? [{ label: 'Amount', ...money }] : []),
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
            target: party,
            required: true,
        },
        ...(bill
            ? [
                {
                    kind: 'addLineTable',
                    entity: record,
                    label: 'Lines',
                    fields: [
                        { label: 'Item', type: 'text' },
                        { label: 'Amount', ...money },
                    ],
                },
            ]
            : []),
        {
            ...(0, open_item_fixture_js_1.declareItem)(local, bill ? 'debit' : 'credit', bill
                ? {
                    lines: {
                        relation: relation(local + '_lines_parent'),
                        amountField: field(local + '_lines_amount'),
                    },
                }
                : { amountField: field(local + '_amount') }, 'payable'),
            documentDateField: field(local + '_document_date'),
            numbering: { prefix: bill ? 'SB' : 'SP' },
        },
        {
            kind: 'declareOpenItemPosting',
            entity: record,
            defaultRoleId: account,
            allowedRoleIds: [account],
        },
    ];
}
function incomingRequest(progressLabel) {
    return (0, index_js_2.draftLinkedDocument)(customization_fixture_js_1.firstPartyAuthored, ns + 'entity.location', 'Incoming requests', progressLabel ? 'exactDecimal' : 'number', {
        linesLabel: 'Entries',
        valueLabel: 'Expected',
        columns: [
            { label: 'Unit rate', format: 'exactDecimal' },
            { label: 'Discount', format: 'money' },
            { label: 'Amount', format: 'money' },
        ],
        headerReference: { label: 'Supplier', target: party },
        reference: { label: 'Material', target: ns + 'entity.item' },
        stock: 'supply',
        ...(progressLabel && { progressLabel }),
    });
}
// These are owner declarations. The fixture installs the compiled result
// with test permissions so the gateway can execute it in an empty company.
function payableApplication() {
    const change = (patch) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(patch));
    const source = change(incomingRequest());
    const allocation = entity('supplier_allocation');
    const setup = [
        source,
        change({ kind: 'changeSet', patches: supplierDocument(true) }),
        change({ kind: 'changeSet', patches: supplierDocument(false) }),
        change({
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Supplier allocation',
                    companyOwnership: 'entityOwned',
                    fields: [
                        { label: 'Name', type: 'text' },
                        { label: 'Amount', type: 'decimal', scale: 2 },
                    ],
                },
                {
                    kind: 'addLink',
                    entity: allocation,
                    label: 'Payment',
                    target: entity('supplier_payment'),
                    required: true,
                },
                {
                    kind: 'addLink',
                    entity: allocation,
                    label: 'Bill',
                    target: entity('supplier_bill'),
                    required: true,
                },
                {
                    kind: 'declareOpenItemApplication',
                    entity: allocation,
                    source: relation('supplier_allocation_payment'),
                    target: relation('supplier_allocation_bill'),
                    amountField: field('supplier_allocation_amount'),
                },
            ],
        }),
    ];
    const prepare = (chain) => {
        const result = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, chain, undefined, true);
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result.status === 'applied' ? null : result));
        return result.authored;
    };
    const authored = prepare(setup);
    const choices = (0, document_generation_draft_js_1.lineBillingTargets)((0, index_js_1.normalizeApplicationPackage)(authored)).filter((t) => t.source === entity('incoming_requests'));
    strict_1.default.deepEqual(choices, [], 'v1 currently excludes supplier bills');
    // Check the compiler-side refusal independently of the picker. No
    // generated bill or compensating source conversion is installed here.
    const attempted = change({
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Draft supplier bill',
        source: entity('incoming_requests'),
        target: {
            kind: 'bill',
            document: entity('supplier_bill'),
            counterparty: relation('incoming_requests_supplier'),
            currency: { fieldId: field('incoming_requests_currency') },
            lines: {
                kind: 'relation',
                relation: relation('incoming_requests_lines_parent'),
                amount: field('incoming_requests_lines_amount'),
            },
            earned: { kind: 'pressDay' },
        },
    });
    const result = (0, index_js_2.applyCustomizationPatches)(customization_fixture_js_1.firstPartyAuthored, [...setup, attempted], undefined, true);
    strict_1.default.equal(result.status, 'refused');
    strict_1.default.equal(result.message, 'Choose an invoice type: a receivable with lines.');
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored));
}
