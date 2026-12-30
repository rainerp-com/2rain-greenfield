"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BILLABLE = void 0;
exports.billableTypes = billableTypes;
exports.collectBillable = collectBillable;
exports.progressInvoiceType = progressInvoiceType;
exports.collectProgress = collectProgress;
/**
 * BILLABLE-SOURCES-1 test fixture (rule 17: a test case only, no business
 * word in runtime code). Three owner-built record types are billable onto one
 * invoice type: Time entry (Hours x Rate, billable once Approved), Part use
 * (Qty x the linked Part's Price, billable once Consumed) and Delivery (Qty x
 * Rate, billable once Delivered). The invoice carries a period (Period from,
 * Period to) and a "Collect billable" button.
 */
const NS = 'northstar.app:';
exports.BILLABLE = {
    client: `${NS}entity.custom_client`,
    part: `${NS}entity.custom_part`,
    invoice: `${NS}entity.custom_invoice`,
    invoiceLines: `${NS}entity.custom_invoice_lines`,
    invoiceLinesParent: `${NS}relation.custom_invoice_lines_parent`,
    invoiceClient: `${NS}relation.custom_invoice_client`,
    time: `${NS}entity.custom_time_entry`,
    timeClient: `${NS}relation.custom_time_entry_client`,
    use: `${NS}entity.custom_part_use`,
    useClient: `${NS}relation.custom_part_use_client`,
    usePart: `${NS}relation.custom_part_use_part`,
    delivery: `${NS}entity.custom_delivery`,
    deliveryClient: `${NS}relation.custom_delivery_client`,
    field: (local) => `${NS}field.custom_${local}`,
    state: (local) => `${NS}state.custom_${local}`,
    progress: `${NS}entity.custom_progress_invoice`,
    progressClient: `${NS}relation.custom_progress_invoice_client`,
    operation: `${NS}operation.custom_invoice_collect_generate`,
    permission: `${NS}permission.custom_invoice_collect_generate`,
};
const stored = { kind: 'stored', fieldLabel: 'Currency' };
/** A billable record type: name, currency, the client link and a lifecycle. */
function billableType(label, entity, fields, states, action) {
    return [
        {
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
                ...fields,
            ],
        },
        {
            kind: 'addLink',
            entity,
            label: 'Client',
            target: exports.BILLABLE.client,
            required: true,
        },
        {
            kind: 'declareLifecycle',
            entity,
            initial: states[0],
            states: [{ label: states[0] }, { label: states[1] }],
            transitions: [{ label: action, from: states[0], to: states[1] }],
        },
    ];
}
/**
 * An invoice type: a receivable with a period, lines (Item, Amount), a
 * client link and line-chosen posting. RATED-SOURCES-2 builds a second one
 * ("Progress invoice") to prove two invoice types collecting one record
 * type never take a record from each other's draft.
 */
function invoiceType(label, local, prefix) {
    const b = exports.BILLABLE;
    const f = b.field;
    const entity = `${NS}entity.custom_${local}`;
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
                { label: 'Period from', type: 'date' },
                { label: 'Period to', type: 'date' },
                { label: 'Subtotal', type: 'money', currency: stored },
                { label: 'Total', type: 'money', currency: stored },
                { label: 'Applied', type: 'money', currency: stored },
                { label: 'Balance', type: 'money', currency: stored },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity,
            initial: 'Draft',
            states: [
                { label: 'Draft' },
                { label: 'Open' },
                { label: 'Partially settled' },
                { label: 'Settled' },
                { label: 'Void' },
            ],
            transitions: [
                { label: 'Issue', from: 'Draft', to: 'Open' },
                { label: 'Void', from: 'Open', to: 'Void' },
            ],
        },
        {
            kind: 'addLineTable',
            entity,
            label: 'Lines',
            fields: [
                { label: 'Item', type: 'text' },
                { label: 'Amount', type: 'money', currency: stored },
            ],
        },
        {
            kind: 'addLink',
            entity,
            label: 'Client',
            target: b.client,
            required: true,
        },
        {
            kind: 'declareOpenItem',
            entity,
            direction: 'receivable',
            side: 'debit',
            counterparty: `${NS}relation.custom_${local}_client`,
            currencyField: f(`${local}_currency`),
            numberField: f(`${local}_number`),
            documentDateField: f(`${local}_document_date`),
            subtotalField: f(`${local}_subtotal`),
            totalField: f(`${local}_total`),
            appliedField: f(`${local}_applied`),
            balanceField: f(`${local}_balance`),
            lines: {
                relation: `${NS}relation.custom_${local}_lines_parent`,
                amountField: f(`${local}_lines_amount`),
            },
            states: {
                draft: b.state(`${local}_draft`),
                open: b.state(`${local}_open`),
                partiallySettled: b.state(`${local}_partially_settled`),
                settled: b.state(`${local}_settled`),
                void: b.state(`${local}_void`),
            },
            issue: `${NS}transition.custom_${local}_issue`,
            void: `${NS}transition.custom_${local}_void`,
            numbering: { prefix },
        },
        {
            kind: 'declareOpenItemPosting',
            entity,
            defaultRoleId: 'northstar.ledger:role.revenue',
            allowedRoleIds: [
                'northstar.ledger:role.revenue',
                'northstar.ledger:role.other_income',
            ],
            lineChoosesAccount: true,
        },
    ];
}
/**
 * Two change sets (a change set holds at most 16 members): the client, the
 * part and the invoice with its period and posting; then the three types.
 */
function billableTypes() {
    const b = exports.BILLABLE;
    const all = [
        {
            kind: 'addRecordType',
            label: 'Client',
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
            kind: 'addRecordType',
            label: 'Part',
            companyOwnership: 'tenantShared',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Price', type: 'decimal', scale: 2 },
            ],
        },
        ...invoiceType('Invoice', 'invoice', 'IN'),
        ...billableType('Time entry', b.time, [
            { label: 'Hours', type: 'decimal', scale: 2 },
            { label: 'Rate', type: 'decimal', scale: 2 },
            { label: 'Worked on', type: 'date' },
        ], ['Submitted', 'Approved'], 'Approve'),
        ...billableType('Part use', b.use, [
            { label: 'Qty', type: 'decimal', scale: 2 },
            { label: 'Used on', type: 'date' },
        ], ['Planned', 'Consumed'], 'Consume'),
        {
            kind: 'addLink',
            entity: b.use,
            label: 'Part',
            target: b.part,
            required: true,
        },
        ...billableType('Delivery', b.delivery, [
            { label: 'Qty', type: 'decimal', scale: 2 },
            { label: 'Rate', type: 'decimal', scale: 2 },
            { label: 'Delivered on', type: 'date' },
        ], ['Planned', 'Delivered'], 'Deliver'),
    ];
    const split = all.findIndex((m) => m.kind === 'addRecordType' && m.label === 'Time entry');
    return [
        { kind: 'changeSet', patches: all.slice(0, split) },
        { kind: 'changeSet', patches: all.slice(split) },
    ];
}
/** "Collect billable" on the invoice: time, parts and deliveries. */
function collectBillable(overrides = {}) {
    const b = exports.BILLABLE;
    const f = b.field;
    const revenue = 'northstar.ledger:role.revenue';
    return {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Collect billable',
        source: b.invoice,
        target: {
            kind: 'collect',
            period: { from: f('invoice_period_from'), to: f('invoice_period_to') },
            sources: [
                {
                    entity: b.time,
                    counterparty: b.timeClient,
                    currency: { fieldId: f('time_entry_currency') },
                    states: [b.state('time_entry_approved')],
                    earned: f('time_entry_worked_on'),
                    quantity: { fieldId: f('time_entry_hours') },
                    price: { fieldId: f('time_entry_rate') },
                    roleId: 'northstar.ledger:role.other_income',
                    copy: [{ from: f('time_entry_name'), to: f('invoice_lines_item') }],
                },
                {
                    entity: b.use,
                    counterparty: b.useClient,
                    currency: { fieldId: f('part_use_currency') },
                    states: [b.state('part_use_consumed')],
                    earned: f('part_use_used_on'),
                    quantity: { fieldId: f('part_use_qty') },
                    price: { via: b.usePart, fieldId: f('part_price') },
                    roleId: revenue,
                    copy: [{ from: f('part_use_name'), to: f('invoice_lines_item') }],
                },
                {
                    entity: b.delivery,
                    counterparty: b.deliveryClient,
                    currency: { fieldId: f('delivery_currency') },
                    states: [b.state('delivery_delivered')],
                    earned: f('delivery_delivered_on'),
                    quantity: { fieldId: f('delivery_qty') },
                    price: { fieldId: f('delivery_rate') },
                    roleId: revenue,
                    copy: [{ from: f('delivery_name'), to: f('invoice_lines_item') }],
                },
            ],
        },
        ...overrides,
    };
}
/**
 * RATED-SOURCES-2: a second invoice type, "Progress invoice", whose own
 * "Collect billable" button also collects Delivery (one record type billed
 * by two invoice types: a record is billed once across both).
 */
function progressInvoiceType() {
    return {
        kind: 'changeSet',
        patches: invoiceType('Progress invoice', 'progress_invoice', 'PI'),
    };
}
function collectProgress() {
    const b = exports.BILLABLE;
    const f = b.field;
    return {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Collect billable',
        source: b.progress,
        target: {
            kind: 'collect',
            period: {
                from: f('progress_invoice_period_from'),
                to: f('progress_invoice_period_to'),
            },
            sources: [
                {
                    entity: b.delivery,
                    counterparty: b.deliveryClient,
                    currency: { fieldId: f('delivery_currency') },
                    states: [b.state('delivery_delivered')],
                    earned: f('delivery_delivered_on'),
                    quantity: { fieldId: f('delivery_qty') },
                    price: { fieldId: f('delivery_rate') },
                    roleId: 'northstar.ledger:role.revenue',
                    copy: [
                        {
                            from: f('delivery_name'),
                            to: f('progress_invoice_lines_item'),
                        },
                    ],
                },
            ],
        },
    };
}
