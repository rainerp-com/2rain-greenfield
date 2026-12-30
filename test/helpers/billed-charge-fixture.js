"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chargeChanges = exports.CHARGE = void 0;
exports.chargeTypes = chargeTypes;
exports.collectCharges = collectCharges;
const billable_fixture_js_1 = require("./billable-fixture.js");
/**
 * BILLED-CHARGE-1 test fixture (rule 17: a test case only, no business word in
 * runtime code). A Job raises one Charge (Qty x Rate, billable once Approved)
 * and its customer's Invoice collects it, beside the Time entries of
 * BILLABLE-SOURCES-1. A Charge can also be moved with values asked at the
 * move ("Adjust"), and by finishing a Visit that links to it. Charge has no
 * rule and no calculation: either would lock its row a second time and hide
 * what the control `bc1-write-does-not-wait-for-issue` takes away.
 */
const NS = 'northstar.app:';
const f = billable_fixture_js_1.BILLABLE.field;
exports.CHARGE = {
    job: `${NS}entity.custom_job`,
    jobClient: `${NS}relation.custom_job_client`,
    charge: `${NS}entity.custom_charge`,
    chargeClient: `${NS}relation.custom_charge_client`,
    chargeJob: `${NS}relation.custom_charge_job`,
    visit: `${NS}entity.custom_visit`,
    visitCharge: `${NS}relation.custom_visit_charge`,
    jobLines: `${NS}entity.custom_job_lines`,
    jobLinesParent: `${NS}relation.custom_job_lines_parent`,
};
const shared = [
    { label: 'Name', type: 'text', required: true },
    { label: 'Currency', type: 'currency', required: true },
    { label: 'Qty', type: 'decimal', scale: 2 },
    { label: 'Rate', type: 'decimal', scale: 2 },
    { label: 'Charged on', type: 'date' },
];
function chargeTypes() {
    return [
        {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Job',
                    companyOwnership: 'entityOwned',
                    fields: shared,
                },
                {
                    kind: 'addLink',
                    entity: exports.CHARGE.job,
                    label: 'Client',
                    target: billable_fixture_js_1.BILLABLE.client,
                    required: true,
                },
                {
                    kind: 'addRecordType',
                    label: 'Charge',
                    companyOwnership: 'entityOwned',
                    fields: [...shared, { label: 'Note', type: 'text' }],
                },
                {
                    kind: 'addLink',
                    entity: exports.CHARGE.charge,
                    label: 'Client',
                    target: billable_fixture_js_1.BILLABLE.client,
                    required: true,
                },
                {
                    kind: 'addLink',
                    entity: exports.CHARGE.charge,
                    label: 'Job',
                    target: exports.CHARGE.job,
                },
                {
                    kind: 'declareLifecycle',
                    entity: exports.CHARGE.charge,
                    initial: 'Open',
                    states: [
                        { label: 'Open' },
                        { label: 'Approved' },
                        { label: 'Checked' },
                        { label: 'Filed' },
                        { label: 'Stored' },
                    ],
                    transitions: [
                        { label: 'Approve', from: 'Open', to: 'Approved' },
                        { label: 'Take back', from: 'Approved', to: 'Open' },
                        { label: 'Check', from: 'Approved', to: 'Checked' },
                        { label: 'Adjust', from: 'Checked', to: 'Approved' },
                        { label: 'File', from: 'Checked', to: 'Filed' },
                        { label: 'Store', from: 'Filed', to: 'Stored' },
                    ],
                },
                {
                    kind: 'requireApproval',
                    entity: exports.CHARGE.charge,
                    action: 'Adjust',
                    argumentFields: [f('charge_rate'), f('charge_note')],
                },
                {
                    kind: 'requireApproval',
                    entity: exports.CHARGE.charge,
                    action: 'Adjust',
                    required: false,
                },
                {
                    kind: 'addRecordType',
                    label: 'Visit',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                {
                    kind: 'addLink',
                    entity: exports.CHARGE.visit,
                    label: 'Charge',
                    target: exports.CHARGE.charge,
                },
                {
                    kind: 'declareLifecycle',
                    entity: exports.CHARGE.visit,
                    initial: 'Planned',
                    states: [{ label: 'Planned' }, { label: 'Done' }],
                    transitions: [{ label: 'Finish', from: 'Planned', to: 'Done' }],
                },
            ],
        },
        {
            kind: 'addLinkedStep',
            entity: exports.CHARGE.visit,
            action: 'Finish',
            link: exports.CHARGE.visitCharge,
            operation: `${NS}operation.custom_charge_action_take_back`,
        },
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Raise charge',
            source: exports.CHARGE.job,
            target: {
                kind: 'create',
                entity: exports.CHARGE.charge,
                backLink: exports.CHARGE.chargeJob,
                header: [
                    ...['name', 'currency', 'qty', 'rate', 'charged_on'].map((name) => ({
                        from: f(`job_${name}`),
                        to: f(`charge_${name}`),
                    })),
                    { from: exports.CHARGE.jobClient, to: exports.CHARGE.chargeClient },
                ],
                repeat: 'once',
            },
        },
    ];
}
/** "Collect billable" on the invoice: Time entries and Charges. */
function collectCharges() {
    const base = (0, billable_fixture_js_1.collectBillable)();
    return {
        ...base,
        target: {
            ...base.target,
            sources: [
                base.target.sources[0],
                {
                    entity: exports.CHARGE.charge,
                    counterparty: exports.CHARGE.chargeClient,
                    currency: { fieldId: f('charge_currency') },
                    states: [
                        billable_fixture_js_1.BILLABLE.state('charge_approved'),
                        billable_fixture_js_1.BILLABLE.state('charge_checked'),
                    ],
                    earned: f('charge_charged_on'),
                    quantity: { fieldId: f('charge_qty') },
                    price: { fieldId: f('charge_rate') },
                    roleId: 'northstar.ledger:role.revenue',
                    copy: [{ from: f('charge_name'), to: f('invoice_lines_item') }],
                },
            ],
        },
    };
}
/** "Bill lines" on the Job, as Customize's form writes it: without a lock. */
const jobLines = () => [
    {
        kind: 'addLineTable',
        entity: exports.CHARGE.job,
        label: 'Lines',
        fields: [
            { label: 'Item', type: 'text' },
            { label: 'Done on', type: 'date' },
            {
                label: 'Amount',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
        ],
    },
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Bill lines',
        source: exports.CHARGE.job,
        target: {
            kind: 'bill',
            document: billable_fixture_js_1.BILLABLE.invoice,
            counterparty: exports.CHARGE.jobClient,
            currency: { fieldId: f('job_currency') },
            lines: {
                kind: 'relation',
                relation: exports.CHARGE.jobLinesParent,
                amount: f('job_lines_amount'),
                role: { roleId: 'northstar.ledger:role.revenue' },
                copy: [{ from: f('job_lines_item'), to: f('invoice_lines_item') }],
            },
            earned: { kind: 'field', fieldId: f('job_lines_done_on') },
        },
    },
];
const chargeChanges = () => [
    ...(0, billable_fixture_js_1.billableTypes)(),
    ...chargeTypes(),
    ...jobLines(),
    collectCharges(),
];
exports.chargeChanges = chargeChanges;
