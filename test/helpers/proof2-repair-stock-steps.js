"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOCK_JOB_STEPS = exports.voidReason = exports.otherCosts = exports.billsOnComplete = exports.WORK = exports.costList = exports.due = exports.withTax = exports.taxed = exports.TAXED = exports.hours = exports.ordered = exports.CLOSED = exports.OUTSIDE = exports.ARRIVAL = exports.ORDER = exports.COST = exports.CHECK = exports.TASK = void 0;
/**
 * PROOF-2, SCENARIOS-REPAIR.md: the jobs of `proof-jobs.ts` with what the
 * stock and finishing scenarios ask for beside them: parts are held when a job
 * opens and ordered for its lines, tasks and a checklist stand before
 * Complete, a job is closed early or opened again with a reason, other costs
 * have a list of their own, and another shop's bill names its job. Every
 * change is drafted by the function of its Customize form (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const document_generation_js_1 = require("../../packages/customization/src/document-generation.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.TASK = 'custom_job_tasks';
exports.CHECK = `${proof_jobs_js_1.JOB}_checklist`;
exports.COST = `${proof_jobs_js_1.JOB}_other_costs`;
exports.ORDER = 'custom_purchase_orders';
exports.ARRIVAL = 'custom_goods_receipts';
exports.OUTSIDE = 'custom_outside_bill';
exports.CLOSED = 'Closed';
const guard = (type, action, requires, message) => ({
    name: `${type} ${action} waits: ${String(requires.kind)}`,
    draft: () => ({
        kind: 'guardMove',
        entity: (0, proof_names_js_1.entity)(type),
        action,
        requires,
        ...(message && { message }),
    }),
});
const held = {
    name: 'An open job holds its parts',
    draft: () => ({
        kind: 'extendLifecycle',
        entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
        states: [{ label: 'Closed early', role: 'success' }],
        transitions: [
            { label: 'Close anyway', from: 'Completed', to: 'Closed early' },
            { label: 'Open again', from: 'Closed early', to: 'Open' },
            { label: 'Back to draft', from: 'Open', to: 'Draft' },
        ],
        editableIn: ['Completed'],
        stock: {
            lines: (0, proof_names_js_1.relation)(`${proof_jobs_js_1.JOB}_lines_parent`),
            moves: [
                { action: 'Open', does: 'holds' },
                { action: 'Open again', does: 'holds' },
                { action: 'Close', does: 'releases' },
                { action: 'Close completed', does: 'releases' },
                { action: 'Close anyway', does: 'releases' },
                { action: 'Cancel', does: 'releases' },
                { action: 'Back to draft', does: 'releases' },
            ],
            takeIn: ['Open'],
        },
    }),
};
const reason = {
    name: 'A job says why it was closed early or opened again',
    draft: () => (0, three_in_one_setup_js_1.set)([
        {
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            field: { label: 'Reason', type: 'text' },
        },
        {
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.BILL),
            field: { label: 'Why void', type: 'text' },
        },
    ]),
};
exports.ordered = {
    name: 'Parts are ordered for a line of a job',
    draft: (authored) => {
        const made = (0, index_js_1.draftRecordAdditions)(authored, (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB), {
            orderedOn: { recordType: (0, proof_names_js_1.entity)(exports.ORDER), expected: true },
        });
        strict_1.default.ok(made, 'the box is not offered');
        return made;
    },
};
const tasks = {
    name: 'Tasks and a checklist',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Job tasks', [
            { label: 'Name', type: 'text', required: true },
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.TASK), 'Job', (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB)),
        {
            kind: 'declareLifecycle',
            entity: (0, proof_names_js_1.entity)(exports.TASK),
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
            transitions: [
                { label: 'Finish', from: 'Open', to: 'Done' },
                { label: 'Open again', from: 'Done', to: 'Open' },
            ],
        },
        {
            kind: 'addLineTable',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            label: 'Checklist',
            fields: [
                { label: 'Question', type: 'text', required: true },
                { label: 'Answer', type: 'choice', options: ['Good', 'Bad'] },
            ],
        },
    ]),
};
const outside = {
    name: 'The bill of another shop names its job',
    draft: () => {
        const patches = [
            ...(0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(exports.OUTSIDE), 'Outside bill', (0, proof_names_js_1.entity)('party'), 'OB', 'debit', 'payable'),
        ];
        const posting = patches.pop();
        return (0, three_in_one_setup_js_1.set)([
            ...patches,
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${exports.OUTSIDE}_lines`), 'Job', (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB), false),
            { ...posting, costObjectLink: (0, proof_names_js_1.relation)(`${exports.OUTSIDE}_lines_job`) },
        ]);
    },
};
/** S23: typed and clocked hours, side by side and together. */
exports.hours = {
    name: 'The hours of a job, typed and clocked',
    draft: () => (0, three_in_one_setup_js_1.set)([
        {
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            field: { label: 'Typed hours', type: 'decimal', scale: 2 },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            value: {
                kind: 'total',
                label: 'Clocked hours',
                source: { kind: 'timeEntries' },
                operator: 'sum',
                scale: 4,
            },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            value: {
                kind: 'derivedTotal',
                label: 'Hours in all',
                expression: {
                    kind: 'arithmetic',
                    operator: 'add',
                    left: { kind: 'field', fieldId: (0, proof_names_js_1.field)(`${proof_jobs_js_1.JOB}_typed_hours`) },
                    right: { kind: 'value', label: 'Clocked hours' },
                },
                absentAs: [{ fieldId: (0, proof_names_js_1.field)(`${proof_jobs_js_1.JOB}_typed_hours`), value: '0' }],
                scale: 4,
            },
        },
    ]),
};
exports.TAXED = 'custom_taxed_bill';
/** S15: another kind of invoice, whose lines name a tax code. */
exports.taxed = {
    name: 'A taxed bill',
    draft: () => (0, three_in_one_setup_js_1.set)([...(0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(exports.TAXED), 'Taxed bill', (0, proof_names_js_1.entity)('party'), 'TB')]),
};
exports.withTax = {
    name: 'Its tax',
    draft: () => ({
        kind: 'declareDocumentTax',
        schemaVersion: 'v6',
        entity: (0, proof_names_js_1.entity)(exports.TAXED),
    }),
};
/** S37: 14 days to pay, from the day on the invoice. */
exports.due = {
    name: 'An invoice says when it is due',
    draft: () => (0, three_in_one_setup_js_1.set)([
        {
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.BILL),
            field: { label: 'Due on', type: 'date' },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.BILL),
            value: {
                kind: 'derived',
                fieldId: (0, proof_names_js_1.field)(`${proof_jobs_js_1.BILL}_due_on`),
                expression: {
                    kind: 'shift',
                    unit: 'days',
                    from: { kind: 'field', fieldId: (0, proof_names_js_1.field)(`${proof_jobs_js_1.BILL}_document_date`) },
                    amount: { kind: 'decimalLiteral', value: '14' },
                },
            },
        },
    ]),
};
exports.costList = {
    name: 'A job has a list of other costs',
    draft: () => ({
        kind: 'addLineTable',
        entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
        label: 'Other costs',
        fields: [
            { label: 'Cost', type: 'text', required: true },
            { label: 'Paid', type: 'decimal', scale: 2, required: true },
            {
                label: 'Sold at',
                type: 'money',
                currency: { kind: 'stored', fieldId: (0, proof_names_js_1.field)(`${proof_jobs_js_1.JOB}_currency`) },
                required: true,
            },
            { label: 'Billed on', type: 'date' },
        ],
    }),
};
/** MARKUP-1: what a cost is sold at is worked out. Each kind of line is a list
 * of its own, with its own percentage and its own button: travel and freight
 * at 30 %, work another shop does at 20 %. That work costs what it was ordered
 * at, and stands on the job from the order on. */
exports.WORK = `${proof_jobs_js_1.JOB}_outside_work`;
const inJobs = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldId: (0, proof_names_js_1.field)(`${proof_jobs_js_1.JOB}_currency`) },
});
const soldAt = (list, percent) => ({
    name: `${list} is sold at its cost plus ${percent} %`,
    draft: () => ({
        kind: 'declareStartingValue',
        entity: (0, proof_names_js_1.entity)(list),
        fieldId: (0, proof_names_js_1.field)(`${list}_sold_at`),
        from: `this ${(0, proof_names_js_1.field)(`${list}_paid`)}`,
        percent,
    }),
});
const pricedCosts = [
    {
        name: 'The currency of a job is fixed when it is made',
        draft: () => ({
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            value: { kind: 'createOnly', fieldId: (0, proof_names_js_1.field)(`${proof_jobs_js_1.JOB}_currency`) },
        }),
    },
    {
        name: 'A job has a list of other costs and one of outside work',
        draft: () => (0, three_in_one_setup_js_1.set)([
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
                label: 'Other costs',
                fields: [
                    { label: 'Cost', type: 'text', required: true },
                    inJobs('Paid'),
                    inJobs('Sold at'),
                ],
            },
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
                label: 'Outside work',
                fields: [
                    { label: 'Work', type: 'text', required: true },
                    inJobs('Paid'),
                    inJobs('Sold at'),
                ],
            },
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.WORK), 'Ordered as', (0, proof_names_js_1.entity)(`${exports.ORDER}_lines`), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${exports.ORDER}_lines`), 'For the job', (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB), false),
        ]),
    },
    {
        name: 'Ordered work costs what it was ordered at',
        draft: () => ({
            kind: 'declareStartingValue',
            entity: (0, proof_names_js_1.entity)(exports.WORK),
            fieldId: (0, proof_names_js_1.field)(`${exports.WORK}_paid`),
            from: `${(0, proof_names_js_1.relation)(`${exports.WORK}_ordered_as`)} ${(0, proof_names_js_1.field)(`${exports.ORDER}_lines_amount`)}`,
        }),
    },
    soldAt(exports.COST, '30'),
    soldAt(exports.WORK, '20'),
];
const orderedCounts = {
    name: 'What is ordered for a job counts until its bill comes',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${exports.OUTSIDE}_lines`), 'Ordered as', (0, proof_names_js_1.entity)(`${exports.ORDER}_lines`), false),
        {
            kind: 'declareOrderedCost',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            link: (0, proof_names_js_1.relation)(`${exports.ORDER}_lines_for_the_job`),
            amountField: (0, proof_names_js_1.field)(`${exports.ORDER}_lines_amount`),
            stages: [`${proof_names_js_1.N}state.${exports.ORDER}_open`],
        },
    ]),
};
exports.billsOnComplete = {
    name: 'One action completes and drafts the invoice',
    draft: (authored) => (0, index_js_1.draftLinkedStep)((0, index_js_1.linkedStepTargets)(authored), {
        kind: 'addLinkedStep',
        entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
        action: 'Complete',
        operation: `${proof_names_js_1.N}operation.${proof_jobs_js_1.JOB}_job_invoice_generate`,
    }),
};
/** S14: another list of a job billed by a button of its own. */
const billsList = (label, amount) => ({
    name: `${label}, onto the same invoice`,
    draft: (authored) => {
        const offers = (0, index_js_1.lineBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB) &&
            one.document === (0, proof_names_js_1.entity)(proof_jobs_js_1.BILL) &&
            (amount === undefined || one.amount === amount));
        strict_1.default.ok(offers.length, `no way to bill other costs: ${JSON.stringify((0, index_js_1.lineBillingTargets)(authored).map((o) => [o.source, o.document, o.amount]))}`);
        const { member } = (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), label, {}, undefined, 
        // Only while the job is worked on or done: never a Draft one.
        ['open', 'completed'].map((one) => `${proof_names_js_1.N}state.${proof_jobs_js_1.JOB}_${one}`));
        // Its IDs are given beside the first button's, as Save gives them.
        const taken = new Set(authored.operations.map(({ operationId }) => operationId));
        return {
            ...member,
            ids: (0, document_generation_js_1.deriveGenerationIds)(member, (id) => taken.has(id)),
        };
    },
});
exports.otherCosts = billsList('Bill costs');
exports.voidReason = guard(proof_jobs_js_1.BILL, 'Void', {
    kind: 'textGiven',
    field: (0, proof_names_js_1.field)(`${proof_jobs_js_1.BILL}_why_void`),
});
/** Its button comes before the one for clocked time: the other way round it is
 * refused ("Jobs already has a button that creates a Job invoice."). */
/** Charges, payments and deposits are PROOF-1's; without them the company is
 * installed in half the time. */
const KEPT = proof_jobs_js_1.JOB_STEPS.filter(({ name }) => ![
    'Charges',
    'An invoice says from when to when it collects',
    'Collect charges',
    'Payments',
    'Deposits held',
    'Money given back',
].includes(name));
const completed = KEPT.find(({ name }) => /^A job is completed/u.test(name));
const billsTime = KEPT.findIndex(({ name }) => name === 'Bill time');
exports.STOCK_JOB_STEPS = [
    ...KEPT.slice(0, billsTime),
    completed,
    ...pricedCosts,
    billsList('Bill costs', (0, proof_names_js_1.field)(`${exports.COST}_sold_at`)),
    billsList('Bill outside work', (0, proof_names_js_1.field)(`${exports.WORK}_sold_at`)),
    ...KEPT.slice(billsTime).filter((step) => step !== completed),
    held,
    reason,
    tasks,
    outside,
    orderedCounts,
    {
        name: 'What the parts of a job are planned to cost',
        draft: () => ({
            kind: 'declareCostPlan',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            keeping: 'whenOpened',
            stage: `${proof_names_js_1.N}state.${proof_jobs_js_1.JOB}_open`,
        }),
    },
    ...['Close anyway', 'Reopen'].map((action) => guard(proof_jobs_js_1.JOB, action, {
        kind: 'textGiven',
        field: (0, proof_names_js_1.field)(`${proof_jobs_js_1.JOB}_reason`),
    })),
    guard(proof_jobs_js_1.JOB, 'Close anyway', { kind: 'clocksStopped' }),
    guard(proof_jobs_js_1.JOB, 'Complete', {
        kind: 'linkedHereIn',
        link: (0, proof_names_js_1.relation)(`${exports.TASK}_job`),
        states: ['Done'],
        whenNone: 'allow',
        stays: true,
    }),
    guard(proof_jobs_js_1.JOB, 'Complete', {
        kind: 'linesIn',
        lines: (0, proof_names_js_1.relation)(`${exports.CHECK}_parent`),
        field: (0, proof_names_js_1.field)(`${exports.CHECK}_answer`),
        answers: ['Good'],
        whenNone: 'allow',
    }),
];
