"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.JOB_STEPS = exports.CREDIT = exports.RATE = exports.CHARGE = exports.BILL = exports.PART_LINE = exports.JOB = void 0;
/**
 * PROOF-1, SCENARIOS-REPAIR.md and the work of SCENARIOS-MAKE.md: jobs whose
 * lines take parts from stock at cost, whose people clock time, and whose
 * parts and hours are billed onto one invoice; separate charges are collected
 * onto it too. Every change is drafted by the function of its Customize form.
 *
 * Jobs, parts and charges are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const collect_draft_js_1 = require("../../packages/customization/src/collect-draft.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.JOB = 'custom_jobs';
exports.PART_LINE = `${exports.JOB}_lines`;
exports.BILL = 'custom_job_invoice';
exports.CHARGE = 'custom_charges';
exports.RATE = 'custom_billing_rates';
exports.CREDIT = 'custom_credit_notes';
const named = { label: 'Name', type: 'text', required: true };
const drafted = (value, what) => {
    strict_1.default.ok(value, `${what}: the form refused these choices`);
    return value;
};
exports.JOB_STEPS = [
    // Purchase orders and goods receipts, by the shipped starter.
    ...three_in_one_setup_js_1.STEPS.slice(0, 2),
    {
        name: 'Jobs',
        draft: (authored) => drafted((0, index_js_1.draftLinkedDocument)(authored, (0, proof_names_js_1.entity)('location'), 'Jobs', 'exactDecimal', {
            linesLabel: 'Parts',
            valueLabel: 'Needed',
            columns: [
                { label: 'Price', format: 'money' },
                { label: 'Charge', format: 'money' },
            ],
            headerReference: { target: (0, proof_names_js_1.entity)('party'), label: 'Customer' },
            reference: { target: (0, proof_names_js_1.entity)('item'), label: 'Product' },
            stock: 'demandAndTakeWithCost',
            partReturns: true,
            recordCost: true,
            timeEntries: true,
            invoice: {
                label: 'Job invoice',
                amountLabel: 'Charge',
                priceLabel: 'Price',
                prefix: 'JI',
            },
        }), 'Jobs'),
    },
    {
        name: 'Pay rates',
        draft: () => ({
            kind: 'declareLabourCost',
            entity: (0, proof_names_js_1.entity)(exports.JOB),
            worker: (0, proof_names_js_1.entity)('party'),
        }),
    },
    {
        name: 'What an hour of each person is sold at',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Billing rates', [
                named,
                { label: 'Rate per hour', type: 'decimal', scale: 2, required: true },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.RATE), 'Person', (0, proof_names_js_1.entity)('party')),
        ]),
    },
    {
        name: 'Bill time',
        draft: (authored) => {
            const [offer] = (0, index_js_1.timeBillingTargets)(authored);
            strict_1.default.ok(offer, 'no way to bill the time of a job');
            const rate = offer.rates.find(({ id }) => JSON.parse(id).person === (0, proof_names_js_1.relation)(`${exports.RATE}_person`));
            strict_1.default.ok(rate);
            return (0, index_js_1.draftTimeBilling)([offer], 'Bill time', {
                mapping: offer.mapping,
                rate: rate.id,
                rounding: 'exact',
                detail: 'entry',
            });
        },
    },
    {
        name: 'Charges',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Charges', [
                named,
                { label: 'Currency', type: 'currency', required: true },
                { label: 'Quantity', type: 'decimal', scale: 2, required: true },
                { label: 'Amount', type: 'decimal', scale: 2, required: true },
                { label: 'Charged on', type: 'date' },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.CHARGE), 'Customer', (0, proof_names_js_1.entity)('party')),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.CHARGE), 'Job', (0, proof_names_js_1.entity)(exports.JOB), false),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.CHARGE),
                initial: 'Draft',
                states: [{ label: 'Draft' }, { label: 'Ready', role: 'success' }],
                transitions: [
                    { label: 'Make ready', from: 'Draft', to: 'Ready' },
                    { label: 'Take back', from: 'Ready', to: 'Draft' },
                ],
            },
        ]),
    },
    {
        name: 'A job is completed, reopened, and changed while it is open',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(exports.JOB),
            states: [{ label: 'Completed', role: 'success' }],
            transitions: [
                { label: 'Complete', from: 'Open', to: 'Completed' },
                { label: 'Reopen', from: 'Completed', to: 'Open' },
                { label: 'Close completed', from: 'Completed', to: 'Closed' },
            ],
            editableIn: ['Open'],
        }),
    },
    ...[
        ['Complete', 'clocksStopped'],
        ['Close completed', 'partsTaken'],
        // JOB-RIGHT-1: no job is cancelled while its parts are out.
        ['Cancel', 'partsBack'],
    ].map(([action, kind]) => ({
        name: `${action} waits: ${kind}`,
        draft: () => ({
            kind: 'guardMove',
            entity: (0, proof_names_js_1.entity)(exports.JOB),
            action,
            requires: { kind },
        }),
    })),
    {
        name: 'An invoice says from when to when it collects',
        draft: () => (0, three_in_one_setup_js_1.set)(['Period from', 'Period to'].map((label) => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(exports.BILL),
            field: { label, type: 'date' },
        }))),
    },
    {
        name: 'Collect charges',
        draft: (authored) => (0, collect_draft_js_1.draftCollect)((0, collect_draft_js_1.collectTargets)(authored), 'Collect charges', {
            invoice: (0, proof_names_js_1.entity)(exports.BILL),
            period: {
                from: (0, proof_names_js_1.field)(`${exports.BILL}_period_from`),
                to: (0, proof_names_js_1.field)(`${exports.BILL}_period_to`),
            },
            sources: [
                {
                    entity: (0, proof_names_js_1.entity)(exports.CHARGE),
                    counterparty: (0, proof_names_js_1.relation)(`${exports.CHARGE}_customer`),
                    currency: { fieldId: (0, proof_names_js_1.field)(`${exports.CHARGE}_currency`) },
                    states: [`${proof_names_js_1.N}state.${exports.CHARGE}_ready`],
                    earned: (0, proof_names_js_1.field)(`${exports.CHARGE}_charged_on`),
                    quantity: { fieldId: (0, proof_names_js_1.field)(`${exports.CHARGE}_quantity`) },
                    price: { fieldId: (0, proof_names_js_1.field)(`${exports.CHARGE}_amount`) },
                },
            ],
        }),
    },
    {
        name: 'Payments',
        draft: (authored) => drafted((0, index_js_1.draftSettlement)(authored, 'Job payments', {
            target: (0, proof_names_js_1.entity)(exports.BILL),
            applicationLabel: 'Job payment uses',
            prefix: 'JP',
        }), 'Payments'),
    },
    ...[
        ['Deposits held', 'Deposit uses', 'HD', (0, proof_names_js_1.entity)(exports.JOB)],
        ['Money given back', 'Refund uses', 'RF', undefined],
    ].map(([label, applicationLabel, prefix, heldFor]) => ({
        name: label,
        draft: (authored) => {
            const made = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(authored, label, {
                credit: (0, proof_names_js_1.entity)('custom_job_payments'),
                applicationLabel,
                prefix,
                ...(heldFor && { heldFor }),
            });
            strict_1.default.equal(made.status, 'drafted', label);
            return made.change;
        },
    })),
    {
        name: 'Credit notes, line by line',
        draft: (authored) => drafted((0, index_js_1.draftSettlement)(authored, 'Credit notes', {
            target: (0, proof_names_js_1.entity)(exports.BILL),
            applicationLabel: 'Credit uses',
            prefix: 'CN',
            creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
        }), 'Credit notes'),
    },
    {
        name: 'A filled-in credit for billed goods that came back',
        draft: (authored) => drafted((0, index_js_1.draftRecordAdditions)(authored, (0, proof_names_js_1.entity)(exports.JOB), { returnCredit: true }), 'Credit for what came back'),
    },
];
