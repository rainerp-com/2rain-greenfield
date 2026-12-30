"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chargesTogether = exports.TOGETHER = void 0;
/**
 * BATCH-264 test fixture (rule 17: a test case only, no business word in
 * runtime code). Beside the time and its percentages of rate-hires.ts, a hire
 * has two tables of lines, each with a bill button of its own (MANY-MAKERS-1),
 * and its customer has charges that the invoice collects (BILLED-CHARGE-1):
 * four ways to one type of invoice.
 */
const NS = 'northstar.app:';
const HIRES = `${NS}entity.custom_hires`;
const INVOICE = `${NS}entity.custom_hire_invoice`;
const f = (local) => `${NS}field.custom_${local}`;
const r = (local) => `${NS}relation.custom_${local}`;
const money = {
    label: 'Amount',
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const table = (label) => ({
    kind: 'addLineTable',
    entity: HIRES,
    label,
    fields: [{ label: 'What', type: 'text' }, money],
});
const bill = (label, lines) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: HIRES,
    target: {
        kind: 'bill',
        document: INVOICE,
        counterparty: r('hires_customer'),
        currency: { fieldId: f('hires_currency') },
        lines: {
            kind: 'relation',
            relation: r(`hires_${lines}_parent`),
            amount: f(`hires_${lines}_amount`),
            copy: [
                { from: f(`hires_${lines}_what`), to: f('hire_invoice_lines_item') },
            ],
            lock: 'notIssued',
        },
        earned: { kind: 'pressDay' },
    },
});
/** The presses of these ways, by their operations' local names. */
exports.TOGETHER = {
    hours: 'custom_hires_hire_invoice_generate',
    costs: 'custom_hires_hire_invoice_from_hires_costs_generate',
    collect: 'custom_hire_invoice_collect_generate',
};
const chargesTogether = () => [
    {
        kind: 'changeSet',
        patches: [
            // The first table of a type is its Lines, whatever its label.
            table('Hours'),
            table('Costs'),
            ...['Period from', 'Period to'].map((label) => ({
                kind: 'addField',
                entity: INVOICE,
                field: { label, type: 'date' },
            })),
            {
                kind: 'addRecordType',
                label: 'Charge',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Currency', type: 'currency', required: true },
                    { label: 'Qty', type: 'decimal', scale: 2 },
                    { label: 'Rate', type: 'decimal', scale: 2 },
                    { label: 'Charged on', type: 'date' },
                    { label: 'Note', type: 'text' },
                ],
            },
            {
                kind: 'addLink',
                entity: `${NS}entity.custom_charge`,
                label: 'Customer',
                target: `${NS}entity.party`,
                required: true,
            },
            {
                kind: 'declareLifecycle',
                entity: `${NS}entity.custom_charge`,
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Approved' }],
                transitions: [{ label: 'Approve', from: 'Open', to: 'Approved' }],
            },
        ],
    },
    bill('Bill hours', 'lines'),
    bill('Bill costs', 'costs'),
    {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Collect charges',
        source: INVOICE,
        target: {
            kind: 'collect',
            period: {
                from: f('hire_invoice_period_from'),
                to: f('hire_invoice_period_to'),
            },
            sources: [
                {
                    entity: `${NS}entity.custom_charge`,
                    counterparty: r('charge_customer'),
                    currency: { fieldId: f('charge_currency') },
                    states: [`${NS}state.custom_charge_approved`],
                    earned: f('charge_charged_on'),
                    quantity: { fieldId: f('charge_qty') },
                    price: { fieldId: f('charge_rate') },
                    copy: [
                        { from: f('charge_name'), to: f('hire_invoice_lines_item') },
                    ],
                },
            ],
        },
    },
];
exports.chargesTogether = chargesTogether;
