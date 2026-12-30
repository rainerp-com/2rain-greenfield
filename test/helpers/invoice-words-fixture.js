"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SET_PRODUCT = exports.reminderButton = exports.invoiceTemplate = exports.invoiceWordsTypes = exports.TEMPLATE = exports.entity = exports.relation = exports.field = exports.id = exports.NS = void 0;
exports.wordsAuthored = wordsAuthored;
exports.billButton = billButton;
exports.withSerial = withSerial;
exports.collectButton = collectButton;
exports.invoiceWordsApplication = invoiceWordsApplication;
/**
 * INVOICE-WORDS-1: an application with an order whose lines name a product,
 * and an invoice, all made of Customize changes. "Bill lines" is drafted by
 * the function the Customize form and the assistant call, with the words it
 * suggests; "Old order" has the same button as it was drafted before the form
 * offered words. Orders, products and invoices are test words only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const collect_draft_js_1 = require("../../packages/customization/src/collect-draft.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const priced_supply_fixture_js_1 = require("./priced-supply-fixture.js");
exports.NS = 'northstar.app:';
const id = (kind, local) => `${exports.NS}${kind}.${local}`;
exports.id = id;
const field = (local) => (0, exports.id)('field', `custom_${local}`);
exports.field = field;
const relation = (local) => (0, exports.id)('relation', `custom_${local}`);
exports.relation = relation;
const entity = (local) => (0, exports.id)('entity', `custom_${local}`);
exports.entity = entity;
const state = (local) => (0, exports.id)('state', `custom_${local}`);
const stored = { kind: 'stored', fieldLabel: 'Currency' };
/** An order type whose lines name a product. */
const order = (local, label, more = []) => [
    {
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
        ],
    },
    {
        kind: 'addLink',
        entity: (0, exports.entity)(local),
        label: 'Client',
        target: (0, exports.entity)('client'),
        required: true,
    },
    {
        kind: 'addLineTable',
        entity: (0, exports.entity)(local),
        label: 'Lines',
        fields: [
            { label: 'Description', type: 'text' },
            { label: 'Quantity', type: 'exactDecimal', precision: 12, scale: 2 },
            { label: 'Amount', type: 'money', currency: stored },
            { label: 'Serial', type: 'text' },
            { label: 'Site note', type: 'text' },
            { label: 'Urgent', type: 'yesNo' },
            ...more,
        ],
    },
    {
        kind: 'addLink',
        entity: (0, exports.entity)(`${local}_lines`),
        label: 'Product',
        target: (0, exports.entity)('product'),
    },
];
/** A record type that is billed by the hour, each record one line. */
const collected = (label) => {
    const local = label.toLowerCase();
    return [
        {
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
                { label: 'Hours', type: 'decimal', scale: 2 },
                { label: 'Rate', type: 'decimal', scale: 2 },
                { label: 'Done on', type: 'date' },
            ],
        },
        {
            kind: 'addLink',
            entity: (0, exports.entity)(local),
            label: 'Client',
            target: (0, exports.entity)('client'),
            required: true,
        },
        {
            kind: 'declareLifecycle',
            entity: (0, exports.entity)(local),
            initial: 'Planned',
            states: [{ label: 'Planned' }, { label: 'Done' }, { label: 'Checked' }],
            transitions: [
                { label: 'Finish', from: 'Planned', to: 'Done' },
                { label: 'Check', from: 'Done', to: 'Checked' },
                { label: 'Reopen', from: 'Done', to: 'Planned' },
            ],
        },
    ];
};
exports.TEMPLATE = (0, exports.id)('template', 'custom_invoice_pdf');
const invoiceWordsTypes = () => [
    {
        kind: 'addRecordType',
        label: 'Client',
        companyOwnership: 'tenantShared',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addRecordType',
        label: 'Product',
        companyOwnership: 'tenantShared',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Code', type: 'text', required: true, unique: 'everywhere' },
        ],
    },
    {
        kind: 'addRecordType',
        label: 'Invoice',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Number', type: 'text' },
            { label: 'Customer PO', type: 'text' },
            { label: 'Document date', type: 'date' },
            { label: 'Period from', type: 'date' },
            { label: 'Period to', type: 'date' },
            ...['Subtotal', 'Total', 'Applied', 'Balance'].map((label) => ({
                label,
                type: 'money',
                currency: stored,
            })),
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: (0, exports.entity)('invoice'),
        initial: 'Draft',
        states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })),
        transitions: [
            { label: 'Issue', from: 'Draft', to: 'Open' },
            { label: 'Void', from: 'Open', to: 'Void' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: (0, exports.entity)('invoice'),
        label: 'Lines',
        fields: [
            { label: 'Item', type: 'text' },
            { label: 'Amount', type: 'money', currency: stored },
            { label: 'Serial', type: 'text' },
            { label: 'Remark', type: 'text' },
        ],
    },
    {
        kind: 'addLink',
        entity: (0, exports.entity)('invoice'),
        label: 'Client',
        target: (0, exports.entity)('client'),
        required: true,
    },
    {
        kind: 'declareOpenItem',
        entity: (0, exports.entity)('invoice'),
        direction: 'receivable',
        side: 'debit',
        counterparty: (0, exports.relation)('invoice_client'),
        currencyField: (0, exports.field)('invoice_currency'),
        numberField: (0, exports.field)('invoice_number'),
        documentDateField: (0, exports.field)('invoice_document_date'),
        subtotalField: (0, exports.field)('invoice_subtotal'),
        totalField: (0, exports.field)('invoice_total'),
        appliedField: (0, exports.field)('invoice_applied'),
        balanceField: (0, exports.field)('invoice_balance'),
        lines: {
            relation: (0, exports.relation)('invoice_lines_parent'),
            amountField: (0, exports.field)('invoice_lines_amount'),
        },
        states: {
            draft: state('invoice_draft'),
            open: state('invoice_open'),
            partiallySettled: state('invoice_partially_settled'),
            settled: state('invoice_settled'),
            void: state('invoice_void'),
        },
        issue: (0, exports.id)('transition', 'custom_invoice_issue'),
        void: (0, exports.id)('transition', 'custom_invoice_void'),
        numbering: { prefix: 'IN' },
    },
    {
        kind: 'declareOpenItemPosting',
        entity: (0, exports.entity)('invoice'),
        defaultRoleId: 'northstar.ledger:role.revenue',
        allowedRoleIds: ['northstar.ledger:role.revenue'],
    },
    // Records collected onto an invoice, one line each: a visit says its name
    // there, a trip nothing.
    ...['Visit', 'Trip'].flatMap((label) => collected(label)),
    {
        kind: 'addRecordType',
        label: 'Reminder',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addLink',
        entity: (0, exports.entity)('reminder'),
        label: 'Invoice',
        target: (0, exports.entity)('invoice'),
        required: true,
    },
    ...order('order', 'Order'),
    ...order('old_order', 'Old order', [
        { label: 'Wanted on', type: 'date' },
        { label: 'Colour', type: 'choice', options: ['Red', 'Blue'] },
    ]),
    {
        kind: 'declareLifecycle',
        entity: (0, exports.entity)('old_order_lines'),
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Packed' }],
        transitions: [{ label: 'Pack', from: 'Planned', to: 'Packed' }],
    },
];
exports.invoiceWordsTypes = invoiceWordsTypes;
/** The PDF of an invoice: its lines, as they are stored. */
const invoiceTemplate = () => ({
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId: exports.TEMPLATE,
    revisionId: (0, exports.id)('revision', 'custom_invoice_pdf_1'),
    previousRevisionId: null,
    entityId: (0, exports.entity)('invoice'),
    label: 'Invoice',
    documentKind: 'workOrder',
    headerQueryId: (0, exports.id)('query', 'custom_invoice_get'),
    identityFieldId: (0, exports.field)('invoice_name'),
    currencyFieldId: (0, exports.field)('invoice_currency'),
    format: {
        locale: 'en-CA',
        timeZone: 'America/Edmonton',
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
    },
    layout: [
        { kind: 'heading', text: 'Invoice' },
        {
            kind: 'table',
            label: 'Lines',
            queryId: (0, exports.id)('query', 'custom_invoice_lines_list'),
            parentRelationId: (0, exports.relation)('invoice_lines_parent'),
            currencyFieldId: null,
            columns: [{ fieldId: (0, exports.field)('invoice_lines_item'), label: 'Item' }],
        },
    ],
    pageNumbers: true,
});
exports.invoiceTemplate = invoiceTemplate;
/** The types before any button, as the form's catalog reads them. */
function wordsAuthored(members = []) {
    const result = (0, priced_supply_fixture_js_1.applyTo)(customization_fixture_js_1.firstPartyAuthored, [
        ...(0, exports.invoiceWordsTypes)(),
        ...members,
    ]);
    if (result.status !== 'applied')
        throw new Error(JSON.stringify(result));
    return result.authored;
}
/** "Bill lines" of one order type, as the Customize form drafts it. */
function billButton(source, words) {
    const targets = (0, index_js_1.lineBillingTargets)(wordsAuthored()).filter((t) => t.source === (0, exports.entity)(source) && t.document === (0, exports.entity)('invoice'));
    strict_1.default.equal(targets.length, 1, JSON.stringify(targets.length));
    return (0, index_js_1.draftLineBilling)(targets, (0, index_js_1.lineBillingKey)(targets[0]), 'Bill lines', {}, undefined, undefined, words);
}
/** The same button, copying the serial number of each line as well. */
function withSerial(button) {
    const member = structuredClone(button.member);
    member.target.lines.copy = [
        { from: (0, exports.field)('order_lines_serial'), to: (0, exports.field)('invoice_lines_serial') },
    ];
    return member;
}
/** A button that reads the name of an invoice. */
const reminderButton = () => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Raise reminder',
    source: (0, exports.entity)('invoice'),
    target: {
        kind: 'create',
        entity: (0, exports.entity)('reminder'),
        backLink: (0, exports.relation)('reminder_invoice'),
        header: [{ from: (0, exports.field)('invoice_name'), to: (0, exports.field)('reminder_name') }],
        repeat: 'eachPress',
    },
});
exports.reminderButton = reminderButton;
/** "Collect visits" on a draft invoice, as the Customize form drafts it. */
function collectButton(words) {
    return (0, collect_draft_js_1.draftCollect)((0, collect_draft_js_1.collectTargets)(wordsAuthored()), 'Collect visits', {
        invoice: (0, exports.entity)('invoice'),
        period: {
            from: (0, exports.field)('invoice_period_from'),
            to: (0, exports.field)('invoice_period_to'),
        },
        sources: ['visit', 'trip'].map((local) => ({
            entity: (0, exports.entity)(local),
            counterparty: (0, exports.relation)(`${local}_client`),
            currency: { fieldId: (0, exports.field)(`${local}_currency`) },
            states: [state(`${local}_done`), state(`${local}_checked`)],
            earned: (0, exports.field)(`${local}_done_on`),
            quantity: { fieldId: (0, exports.field)(`${local}_hours`) },
            price: { fieldId: (0, exports.field)(`${local}_rate`) },
            ...((words === null || local === 'trip') && { words: null }),
        })),
    });
}
/**
 * Another product on a trip, as a person's own change with its history.
 * Customize makes no such action (and a line table can have none), so it is
 * written by hand, a copy of the update's grant and read, as in
 * `link-set-fixture.ts`.
 */
exports.SET_PRODUCT = 'custom_trip_set_product';
function withProductChange(authored) {
    const operations = authored.operations;
    const update = operations.find((one) => one.operationId === (0, exports.id)('operation', 'custom_trip_update'));
    strict_1.default.ok(update, 'the update of a trip');
    operations.push({
        ...update,
        operationId: (0, exports.id)('operation', exports.SET_PRODUCT),
        label: 'Set product',
        confirmation: 'humanRequired',
        effect: {
            entity: update.effect.entity,
            kind: 'setRelationEffect',
            relationId: (0, exports.relation)('trip_product'),
            schemaVersion: update.effect.schemaVersion,
        },
    });
}
function invoiceWordsApplication(more = [], 
/** With it no page of the application can be shown: operations only. */
{ productChange = false } = {}) {
    const authored = wordsAuthored([
        withSerial(billButton('order')),
        billButton('old_order', null).member,
        collectButton(),
        (0, exports.reminderButton)(),
        (0, exports.invoiceTemplate)(),
        ...(productChange
            ? [
                {
                    kind: 'addLink',
                    entity: (0, exports.entity)('trip'),
                    label: 'Product',
                    target: (0, exports.entity)('product'),
                },
            ]
            : []),
        ...more,
    ]);
    if (productChange)
        withProductChange(authored);
    return (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored));
}
