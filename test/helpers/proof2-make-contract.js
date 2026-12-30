"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIMITED_STEPS = exports.WORKED_OUT = exports.paper = exports.workHours = exports.CONTRACT_STEPS = exports.COUNTED = exports.QUOTE_PAPER = exports.HELD = exports.PAYMENT = exports.BILL = exports.WORK_TASK = exports.SECTION_TASK = exports.PRICE = exports.WORK = exports.SECTION = exports.DEAL = void 0;
/**
 * PROOF-2, SCENARIOS-MAKE.md: work agreed with a customer in sections, each
 * billed up to a percent with its share of a deposit, extras asked and
 * answered, and work orders made from the sections. Every change is drafted by
 * the functions of Customize's forms. Nothing here is known to the program
 * (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.DEAL = 'custom_projects';
exports.SECTION = 'custom_sections';
exports.WORK = 'custom_work_orders';
exports.PRICE = `${exports.SECTION}_lines`;
exports.SECTION_TASK = `${exports.SECTION}_tasks`;
exports.WORK_TASK = `${exports.WORK}_lines`;
exports.BILL = 'custom_bill';
exports.PAYMENT = 'custom_payments';
exports.HELD = 'custom_deposits_held';
exports.QUOTE_PAPER = `${proof_names_js_1.N}template.custom_quote_paper`;
const named = { label: 'Name', type: 'text', required: true };
const fixed = { kind: 'fixed', code: 'CAD' };
const stored = { kind: 'stored', fieldLabel: 'Currency' };
const state = (type, ...labels) => labels.map((one) => `${proof_names_js_1.N}state.${type}_${one.toLowerCase().replaceAll(' ', '_')}`);
const stages = (type, labels, moves) => ({
    kind: 'declareLifecycle',
    entity: (0, proof_names_js_1.entity)(type),
    initial: labels[0][0],
    states: labels.map(([label, role, locked]) => ({
        label,
        ...(role && { role }),
        ...(locked && { locked }),
    })),
    transitions: moves.map(([label, from, to, cancels]) => ({
        label,
        from,
        to,
        ...(cancels && { cancels }),
    })),
});
const editable = (type, editableIn) => ({
    kind: 'extendLifecycle',
    entity: (0, proof_names_js_1.entity)(type),
    states: [],
    transitions: [],
    editableIn,
});
const waits = (type, action, requires) => ({
    name: `${type} ${action} waits: ${JSON.stringify(requires).slice(0, 90)}`,
    draft: () => ({
        kind: 'guardMove',
        entity: (0, proof_names_js_1.entity)(type),
        action,
        requires,
    }),
});
const total = (type, label, through, of, more = {}) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_names_js_1.entity)(type),
    value: {
        kind: 'total',
        label,
        relationId: (0, proof_names_js_1.relation)(through),
        operator: 'sum',
        aggregandFieldId: (0, proof_names_js_1.field)(of),
        ...more,
    },
});
const tasks = (type, label, more = []) => ({
    kind: 'addLineTable',
    entity: (0, proof_names_js_1.entity)(type),
    label,
    fields: [
        { label: 'Task', type: 'text', required: true },
        { label: 'Planned', type: 'decimal', scale: 2 },
        { label: 'Person', type: 'text' },
        { label: 'Note', type: 'text' },
        ...more,
    ],
});
const LIVE_WORK = ['New', 'In progress', 'Finished'];
exports.COUNTED = [
    'Part of the job',
    'Approved',
    'Ready',
    'In work',
    'Done',
    'Billed',
];
exports.CONTRACT_STEPS = [
    {
        name: 'Projects',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Projects', [
                named,
                { label: 'Currency', type: 'currency', required: true },
                { label: 'Total on paper', type: 'money', currency: fixed },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.DEAL), 'Customer', (0, proof_names_js_1.entity)('party')),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.DEAL),
                label: 'On paper',
                fields: [
                    { label: 'Section', type: 'text', required: true },
                    { label: 'Price', type: 'money', currency: fixed },
                ],
            },
            stages(exports.DEAL, [
                ['Quote'],
                ['Agreed', 'inProgress'],
                ['Closed', 'success'],
                ['Cancelled', 'blocked'],
            ], [
                ['Agree', 'Quote', 'Agreed'],
                ['Back to quote', 'Agreed', 'Quote'],
                ['Close', 'Agreed', 'Closed'],
                ['Reopen', 'Closed', 'Agreed'],
                ['Cancel', 'Quote', 'Cancelled', true],
            ]),
        ]),
    },
    {
        name: 'Sections with their price and their tasks',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Sections', [
                named,
                { label: 'Currency', type: 'currency', required: true },
                // Added up on the project. An amount billed in shares is in the
                // record's own currency and is not added up over two steps ("A total
                // of totals adds fixed-currency amounts only."), so it is typed twice.
                { label: 'Price', type: 'decimal', scale: 2, required: true },
                { label: 'Answer', type: 'text' },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.SECTION), 'Project', (0, proof_names_js_1.entity)(exports.DEAL)),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.SECTION), 'Customer', (0, proof_names_js_1.entity)('party')),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.SECTION),
                label: 'Billing',
                fields: [
                    { label: 'Work', type: 'text' },
                    {
                        label: 'Agreed',
                        type: 'money',
                        currency: stored,
                        required: true,
                    },
                    { label: 'Deposit', type: 'money', currency: stored },
                ],
            },
            tasks(exports.SECTION, 'Tasks'),
            stages(exports.SECTION, [
                ['New'],
                ['Part of the job', 'success'],
                ['Waiting', 'attention'],
                ['Approved', 'success'],
                ['Declined', 'blocked'],
                ['Ready', 'attention'],
                ['In work', 'inProgress'],
                ['Done', 'success'],
                ['Billed', 'success'],
            ], [
                ['Include', 'New', 'Part of the job'],
                ['Ask', 'New', 'Waiting'],
                ['Approve', 'Waiting', 'Approved'],
                ['Back to waiting', 'Approved', 'Waiting'],
                ['Decline', 'Waiting', 'Declined'],
                ['Drop', 'Approved', 'Declined'],
                ['Ask again', 'Declined', 'Waiting'],
                ['Start work', 'Part of the job', 'In work'],
                ['Start the extra', 'Approved', 'In work'],
                ['Take back the start', 'In work', 'Part of the job'],
                ['Finish', 'In work', 'Done'],
                ['Ready to start', 'Part of the job', 'Ready'],
                ['Start what is ready', 'Ready', 'In work'],
                ['Work again', 'Done', 'In work'],
                ['All billed', 'Done', 'Billed'],
                ['Bill again', 'Billed', 'Done'],
            ]),
            editable(exports.SECTION, ['New', 'Part of the job', 'Waiting', 'Approved']),
        ]),
    },
    {
        name: 'What a project comes to',
        draft: () => total(exports.DEAL, 'Agreed price', `${exports.SECTION}_project`, `${exports.SECTION}_price`, {
            stages: exports.COUNTED,
        }),
    },
    {
        name: 'Work orders',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Work orders', [named, { label: 'Reason', type: 'text' }]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.WORK), 'Section', (0, proof_names_js_1.entity)(exports.SECTION), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.WORK), 'Project', (0, proof_names_js_1.entity)(exports.DEAL), false),
            // A step moves a record of another type only, so what follows a
            // section is named on its work order.
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.WORK), 'Next', (0, proof_names_js_1.entity)(exports.SECTION), false),
            tasks(exports.WORK, 'Tasks', [
                { label: 'Status', type: 'choice', options: ['Open', 'Done'] },
            ]),
            // One work order may hold the tasks of two sections.
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.WORK_TASK), 'Section', (0, proof_names_js_1.entity)(exports.SECTION), false),
            stages(exports.WORK, [
                ['New'],
                ['In progress', 'inProgress'],
                ['Finished', 'success'],
                ['Cancelled', 'blocked'],
            ], [
                ['Start', 'New', 'In progress'],
                ['Finish', 'In progress', 'Finished'],
                ['Finish before the next', 'In progress', 'Finished'],
                ['Cancel', 'New', 'Cancelled', true],
                ['Stop', 'In progress', 'Cancelled', true],
                ['Reopen', 'Finished', 'In progress'],
            ]),
            editable(exports.WORK, ['New', 'In progress']),
        ]),
    },
    {
        name: 'A press makes the work order of every section',
        draft: () => ({
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Make work orders',
            source: (0, proof_names_js_1.entity)(exports.DEAL),
            gate: { states: state(exports.DEAL, 'Agreed') },
            target: {
                kind: 'create',
                entity: (0, proof_names_js_1.entity)(exports.WORK),
                backLink: (0, proof_names_js_1.relation)(`${exports.WORK}_section`),
                header: [
                    { from: (0, proof_names_js_1.field)(`${exports.SECTION}_name`), to: (0, proof_names_js_1.field)(`${exports.WORK}_name`) },
                    {
                        from: (0, proof_names_js_1.relation)(`${exports.SECTION}_project`),
                        to: (0, proof_names_js_1.relation)(`${exports.WORK}_project`),
                    },
                ],
                perLinked: {
                    link: (0, proof_names_js_1.relation)(`${exports.SECTION}_project`),
                    states: state(exports.SECTION, 'Part of the job', 'Approved'),
                },
                repeat: 'once',
            },
        }),
    },
    {
        name: 'A press on one section makes its work order with its tasks',
        draft: () => ({
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Make work order',
            source: (0, proof_names_js_1.entity)(exports.SECTION),
            gate: { states: state(exports.SECTION, 'Part of the job', 'Approved', 'Ready') },
            target: {
                kind: 'create',
                entity: (0, proof_names_js_1.entity)(exports.WORK),
                backLink: (0, proof_names_js_1.relation)(`${exports.WORK}_section`),
                header: [
                    { from: (0, proof_names_js_1.field)(`${exports.SECTION}_name`), to: (0, proof_names_js_1.field)(`${exports.WORK}_name`) },
                    {
                        from: (0, proof_names_js_1.relation)(`${exports.SECTION}_project`),
                        to: (0, proof_names_js_1.relation)(`${exports.WORK}_project`),
                    },
                ],
                lines: {
                    from: (0, proof_names_js_1.relation)(`${exports.SECTION_TASK}_parent`),
                    to: (0, proof_names_js_1.relation)(`${exports.WORK_TASK}_parent`),
                    map: ['task', 'planned', 'person', 'note'].map((one) => ({
                        from: (0, proof_names_js_1.field)(`${exports.SECTION_TASK}_${one}`),
                        to: (0, proof_names_js_1.field)(`${exports.WORK_TASK}_${one}`),
                    })),
                },
                repeat: 'once',
            },
        }),
    },
    {
        name: 'People clock in on a task of a work order',
        draft: (authored) => (0, index_js_1.timeEntriesChange)(authored, { entityId: (0, proof_names_js_1.entity)(exports.WORK_TASK) }),
    },
    {
        name: 'Bills',
        draft: () => (0, three_in_one_setup_js_1.set)((0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(exports.BILL), 'Bill', (0, proof_names_js_1.entity)('party'), 'B')),
    },
    {
        name: 'A section is billed up to a percent, less its deposit',
        draft: (authored) => {
            const offers = (0, index_js_1.shareBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(exports.SECTION) &&
                one.document === (0, proof_names_js_1.entity)(exports.BILL) &&
                one.amount === (0, proof_names_js_1.field)(`${exports.PRICE}_agreed`) &&
                one.share?.deposit === (0, proof_names_js_1.field)(`${exports.PRICE}_deposit`));
            strict_1.default.equal(offers.length, 1, 'one way to bill a section in shares');
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill up to', {}, undefined, state(exports.SECTION, 'In work', 'Done')).member;
        },
    },
    {
        name: 'Payments',
        draft: (authored) => (0, index_js_1.draftSettlement)(authored, 'Payments', {
            target: (0, proof_names_js_1.entity)(exports.BILL),
            applicationLabel: 'Payment uses',
            prefix: 'P',
        }),
    },
    {
        name: 'Deposits held for a project',
        draft: (authored) => {
            const made = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(authored, 'Deposits held', {
                credit: (0, proof_names_js_1.entity)(exports.PAYMENT),
                applicationLabel: 'Deposit uses',
                prefix: 'D',
                heldFor: (0, proof_names_js_1.entity)(exports.DEAL),
            });
            strict_1.default.equal(made.status, 'drafted', JSON.stringify(made));
            return made.change;
        },
    },
    waits(exports.SECTION, 'Include', {
        kind: 'linkedIn',
        link: (0, proof_names_js_1.relation)(`${exports.SECTION}_project`),
        states: ['Quote'],
    }),
    waits(exports.SECTION, 'Approve', {
        kind: 'textGiven',
        field: (0, proof_names_js_1.field)(`${exports.SECTION}_answer`),
    }),
    // Asked of both ways into "In work".
    waits(exports.SECTION, 'Start work', {
        kind: 'linkedHereIn',
        link: (0, proof_names_js_1.relation)(`${exports.WORK}_section`),
        states: LIVE_WORK,
    }),
    ...['Drop', 'Take back the start'].map((action) => waits(exports.SECTION, action, {
        kind: 'linkedHereIn',
        link: (0, proof_names_js_1.relation)(`${exports.WORK}_section`),
        states: ['Cancelled'],
        whenNone: 'allow',
    })),
    waits(exports.DEAL, 'Close', {
        kind: 'linkedHereIn',
        link: (0, proof_names_js_1.relation)(`${exports.SECTION}_project`),
        states: ['Billed', 'Declined'],
    }),
    waits(exports.DEAL, 'Back to quote', {
        kind: 'linkedHereIn',
        link: (0, proof_names_js_1.relation)(`${exports.WORK}_project`),
        states: ['Cancelled'],
        whenNone: 'allow',
    }),
    waits(exports.DEAL, 'Back to quote', {
        kind: 'linkedHereIn',
        link: (0, proof_names_js_1.relation)(`${exports.HELD}_held_for`),
        states: ['Void'],
        whenNone: 'allow',
    }),
    waits(exports.WORK, 'Finish', {
        kind: 'linesIn',
        lines: (0, proof_names_js_1.relation)(`${exports.WORK_TASK}_parent`),
        field: (0, proof_names_js_1.field)(`${exports.WORK_TASK}_status`),
        answers: ['Done'],
    }),
    ...['Cancel', 'Stop'].map((action) => waits(exports.WORK, action, { kind: 'textGiven', field: (0, proof_names_js_1.field)(`${exports.WORK}_reason`) })),
    // What follows a finished section becomes ready; a person starts it.
    {
        name: 'A finished work order makes the next section ready',
        draft: () => ({
            kind: 'addLinkedStep',
            entity: (0, proof_names_js_1.entity)(exports.WORK),
            action: 'Finish before the next',
            link: (0, proof_names_js_1.relation)(`${exports.WORK}_next`),
            operation: `${proof_names_js_1.N}operation.${exports.SECTION}_action_ready_to_start`,
        }),
    },
    {
        name: 'What was agreed stays',
        draft: () => ({
            kind: 'declareKeptWhile',
            entity: (0, proof_names_js_1.entity)(exports.SECTION),
            link: (0, proof_names_js_1.relation)(`${exports.SECTION}_project`),
            linkedStates: state(exports.DEAL, 'Agreed', 'Closed'),
            states: state(exports.SECTION, ...exports.COUNTED),
            actions: ['approve', 'back_to_waiting', 'drop'].map((one) => `${proof_names_js_1.N}transition.${exports.SECTION}_${one}`),
        }),
    },
    {
        name: 'A quote on paper',
        draft: () => (0, exports.paper)(exports.QUOTE_PAPER),
    },
];
/** Refused in words while a button makes the tasks of a work order. */
exports.workHours = {
    name: 'Hours of a task and of its work order',
    draft: () => (0, three_in_one_setup_js_1.set)([
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(exports.WORK_TASK),
            value: {
                kind: 'total',
                label: 'Hours',
                source: { kind: 'timeEntries' },
                operator: 'sum',
                scale: 2,
            },
        },
        total(exports.WORK, 'Hours', `${exports.WORK_TASK}_parent`, `${exports.WORK_TASK}_hours`),
    ]),
};
/**
 * The customer's paper. It prints what is stored on the record and on its own
 * lines, so a person types both again; `more` asks for the figure the project
 * works out, or for the sections themselves, and is refused.
 */
const paper = (templateId, more = []) => ({
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId,
    revisionId: templateId.replace(':template.', ':revision.') + '_1',
    previousRevisionId: null,
    entityId: (0, proof_names_js_1.entity)(exports.DEAL),
    label: 'Quote',
    documentKind: 'quote',
    headerQueryId: `${proof_names_js_1.N}query.${exports.DEAL}_get`,
    identityFieldId: (0, proof_names_js_1.field)(`${exports.DEAL}_name`),
    currencyFieldId: null,
    format: {
        locale: 'en-CA',
        timeZone: proof_names_js_1.ZONE,
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
    },
    layout: [
        { kind: 'heading', text: 'Quote' },
        { kind: 'field', label: 'Project', fieldId: (0, proof_names_js_1.field)(`${exports.DEAL}_name`) },
        { kind: 'field', label: 'Total', fieldId: (0, proof_names_js_1.field)(`${exports.DEAL}_total_on_paper`) },
        {
            kind: 'table',
            label: 'Sections',
            queryId: `${proof_names_js_1.N}query.${exports.DEAL}_lines_list`,
            parentRelationId: (0, proof_names_js_1.relation)(`${exports.DEAL}_lines_parent`),
            currencyFieldId: null,
            columns: [
                { fieldId: (0, proof_names_js_1.field)(`${exports.DEAL}_lines_section`), label: 'Section' },
                { fieldId: (0, proof_names_js_1.field)(`${exports.DEAL}_lines_price`), label: 'Price' },
            ],
        },
        ...more,
    ],
    pageNumbers: true,
});
exports.paper = paper;
/** What the paper of scenario 10 would print by itself. */
exports.WORKED_OUT = {
    total: {
        kind: 'field',
        label: 'Total',
        fieldId: (0, proof_names_js_1.field)(`${exports.DEAL}_agreed_price`),
    },
    sections: {
        kind: 'table',
        label: 'Sections',
        queryId: `${proof_names_js_1.N}query.${exports.SECTION}_list`,
        parentRelationId: (0, proof_names_js_1.relation)(`${exports.SECTION}_project`),
        currencyFieldId: null,
        columns: [{ fieldId: (0, proof_names_js_1.field)(`${exports.SECTION}_name`), label: 'Section' }],
    },
};
/** 35: a section joins its job only within the customer's credit limit, or by a
 * second move with a reason. */
const LIMIT_STEPS = [
    {
        name: 'Why a section goes over the limit',
        draft: () => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(exports.SECTION),
            field: { label: 'Why over the limit', type: 'text' },
        }),
    },
    {
        name: 'A section let through over the limit',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(exports.SECTION),
            states: [],
            transitions: [
                {
                    label: 'Include over the limit',
                    from: 'New',
                    to: 'Part of the job',
                },
            ],
        }),
    },
];
const WITHIN_LIMIT = waits(exports.SECTION, 'Include', {
    kind: 'creditLimit',
    customer: (0, proof_names_js_1.relation)(`${exports.SECTION}_customer`),
    limit: (0, proof_names_js_1.field)('party_credit_limit'),
    amount: {
        field: (0, proof_names_js_1.field)(`${exports.PRICE}_agreed`),
        lines: (0, proof_names_js_1.relation)(`${exports.PRICE}_parent`),
    },
    agreed: exports.COUNTED,
    letThrough: {
        action: 'Include over the limit',
        reason: (0, proof_names_js_1.field)(`${exports.SECTION}_why_over_the_limit`),
    },
});
/** The second move stands before the older rules of "Include", which then hold
 * for both. */
exports.LIMITED_STEPS = [
    ...exports.CONTRACT_STEPS.flatMap((step) => step.name === 'Sections with their price and their tasks'
        ? [step, ...LIMIT_STEPS]
        : [step]),
    WITHIN_LIMIT,
];
