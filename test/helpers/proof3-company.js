"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROLES = exports.HIRING_STEPS = exports.BUILDING_STEPS = exports.REPAIR_STEPS = exports.TECHNICIAN = exports.OFFICE = exports.mixed = exports.MIXED_CREDIT = exports.MIXED = exports.PAPER = exports.JOB_TASK = exports.drawn = exports.SECTION_KIT = exports.NO_SALE = exports.SALE_BOXES = exports.REVENUE = exports.OTHER_INCOME = exports.TASK = exports.STATION = exports.DECISION = exports.REPORT = exports.KIND = exports.KIT = exports.READY = exports.SALE = exports.ESTIMATE = exports.TAXED = exports.SECTION_TASK = exports.SECTION = exports.COST = exports.BILL = void 0;
/**
 * PROOF-3: one company that repairs, hires out and builds, in one application:
 * the jobs, hires and sections of PROOF-2 beside each other, with what its
 * scenarios left untried. Drafts only, by the functions of Customize's forms;
 * no database. Every word and figure is a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const document_generation_js_1 = require("../../packages/customization/src/document-generation.js");
const field_member_draft_js_1 = require("../../packages/customization/src/field-member-draft.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const exchange_asks_steps_js_1 = require("./exchange-asks-steps.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
const proof_hire_stock_steps_js_1 = require("./proof-hire-stock-steps.js");
const proof_names_js_1 = require("./proof-names.js");
const proof2_hire_money_steps_js_1 = require("./proof2-hire-money-steps.js");
const proof2_hire_stock_steps_js_1 = require("./proof2-hire-stock-steps.js");
const proof2_make_contract_js_1 = require("./proof2-make-contract.js");
Object.defineProperty(exports, "BILL", { enumerable: true, get: function () { return proof2_make_contract_js_1.BILL; } });
Object.defineProperty(exports, "SECTION", { enumerable: true, get: function () { return proof2_make_contract_js_1.SECTION; } });
Object.defineProperty(exports, "SECTION_TASK", { enumerable: true, get: function () { return proof2_make_contract_js_1.SECTION_TASK; } });
const proof2_repair_stock_steps_js_1 = require("./proof2-repair-stock-steps.js");
Object.defineProperty(exports, "COST", { enumerable: true, get: function () { return proof2_repair_stock_steps_js_1.COST; } });
Object.defineProperty(exports, "TAXED", { enumerable: true, get: function () { return proof2_repair_stock_steps_js_1.TAXED; } });
const proof3_paper_js_1 = require("./proof3-paper.js");
const returned_unit_setup_js_1 = require("./returned-unit-setup.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const work_plan_shop_js_1 = require("./work-plan-shop.js");
exports.ESTIMATE = 'custom_estimates';
exports.SALE = 'custom_sales_orders';
exports.READY = 'custom_ready_sections';
exports.KIT = `${exports.READY}_kit`;
exports.KIND = 'custom_kinds';
exports.REPORT = 'custom_reports';
exports.DECISION = 'custom_decisions';
exports.STATION = 'custom_station';
exports.TASK = 'custom_shop_task';
exports.OTHER_INCOME = 'northstar.ledger:role.other_income';
exports.REVENUE = 'northstar.ledger:role.revenue';
const V = 'v6';
const named = { label: 'Name', type: 'text', required: true };
const number = (label, scale, more = {}) => ({
    label,
    type: 'decimal',
    scale,
    ...more,
});
const addField = (type, one) => ({
    kind: 'addField',
    entity: (0, proof_names_js_1.entity)(type),
    field: one,
});
const f = (name) => ({ kind: 'field', fieldId: (0, proof_names_js_1.field)(name) });
const lit = (value) => ({ kind: 'decimalLiteral', value });
const math = (operator, left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
});
const derived = (type, name, expression) => ({
    kind: 'addDerivedValue',
    schemaVersion: V,
    entity: (0, proof_names_js_1.entity)(type),
    value: { kind: 'derived', fieldId: (0, proof_names_js_1.field)(`${type}_${name}`), expression },
});
/** An amount is worked out only in a currency that cannot change. */
const keepsCurrency = (type) => ({
    kind: 'addDerivedValue',
    schemaVersion: V,
    entity: (0, proof_names_js_1.entity)(type),
    value: { kind: 'createOnly', fieldId: (0, proof_names_js_1.field)(`${type}_currency`) },
});
/** (a) An estimate a person accepts or refuses; a yes makes the job. */
const estimates = [
    {
        name: 'Estimates',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Estimates', [
                named,
                { label: 'Currency', type: 'currency', required: true },
                { label: 'Reason', type: 'text' },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.ESTIMATE), 'Customer', (0, proof_names_js_1.entity)('party')),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.ESTIMATE),
                initial: 'Draft',
                states: [
                    { label: 'Draft' },
                    { label: 'Accepted', role: 'success' },
                    { label: 'Refused', role: 'blocked' },
                ],
                transitions: [
                    { label: 'Accept', from: 'Draft', to: 'Accepted' },
                    { label: 'Refuse', from: 'Draft', to: 'Refused' },
                ],
            },
        ]),
    },
];
/** (b) What an owner writes on a customer, and asks when a sale opens. */
const customers = {
    name: 'A customer can have ended, and may only hire',
    draft: () => (0, three_in_one_setup_js_1.set)(['No longer active', 'Hires only'].map((label) => addField('party', { label, type: 'yesNo' }))),
};
exports.SALE_BOXES = ['on_hold', 'no_longer_active', 'hires_only'];
/** One rule with one sentence: a rule goes live alone, and each time takes as
 * long as the whole company. */
exports.NO_SALE = 'This customer is on hold, is no longer active, or may only hire.';
const saleRule = (0, proof_hire_stock_steps_js_1.rule)('sale_customer', exports.SALE, ['action_open'], 'name', exports.NO_SALE, {
    schemaVersion: V,
    kind: 'all',
    terms: [
        (0, proof_hire_stock_steps_js_1.required)((0, proof_names_js_1.field)(`${exports.SALE}_name`)),
        ...exports.SALE_BOXES.map((box) => ({
            schemaVersion: V,
            kind: 'comparison',
            operator: 'equal',
            left: {
                schemaVersion: V,
                kind: 'path',
                relationIds: [(0, proof_names_js_1.relation)(`${exports.SALE}_customer`)],
                fieldId: (0, proof_names_js_1.field)(`custom_party_${box}`),
            },
            right: {
                schemaVersion: V,
                kind: 'literal',
                scalar: { kind: 'boolean', value: false },
            },
        })),
    ],
});
/** (c) A ready-made section, and a section that starts from one. */
exports.SECTION_KIT = `${proof2_make_contract_js_1.SECTION}_kit`;
const inCurrency = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
});
/** No amount is copied from a ready-made kit ("Fill cannot write a money ...
 * field"), so a section has prices of its own that a person types. */
const kitTable = (type, prices = []) => [
    {
        kind: 'addLineTable',
        entity: (0, proof_names_js_1.entity)(type),
        label: 'Kit',
        fields: [
            { label: 'What', type: 'text', required: true },
            number('Quantity', 2, { required: true }),
            ...prices,
        ],
    },
    (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${type}_kit`), 'Product', (0, proof_names_js_1.entity)('item')),
];
/** The first table of a record type is its lines. */
const OF_READY = { tasks: `${exports.READY}_lines`, kit: exports.KIT };
const fill = (sourceLink, table, columns, links = []) => ({
    kind: 'declareLineFill',
    schemaVersion: V,
    recordType: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION),
    lines: (0, proof_names_js_1.relation)(`${proof2_make_contract_js_1.SECTION}_${table}_parent`),
    sourceLink: (0, proof_names_js_1.relation)(`${proof2_make_contract_js_1.SECTION}_${sourceLink}`),
    sourceLines: (0, proof_names_js_1.relation)(`${OF_READY[table]}_parent`),
    quantity: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.SECTION}_how_many`),
    map: [
        ...columns.map(([name, scaled]) => ({
            from: (0, proof_names_js_1.field)(`${OF_READY[table]}_${name}`),
            to: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.SECTION}_${table}_${name}`),
            scaled,
        })),
        ...links.map((name) => ({
            from: (0, proof_names_js_1.relation)(`${OF_READY[table]}_${name}`),
            to: (0, proof_names_js_1.relation)(`${proof2_make_contract_js_1.SECTION}_${table}_${name}`),
            scaled: false,
        })),
    ],
    states: [`${proof_names_js_1.N}state.${proof2_make_contract_js_1.SECTION}_new`],
});
const starts = (name) => ({
    name: `A section starts with the ${name.replaceAll('_', ' ')} of the ready-made one`,
    draft: () => ({
        kind: 'declareStartingValue',
        entity: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION),
        fieldId: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.SECTION}_${name}`),
        from: `${(0, proof_names_js_1.relation)(`${proof2_make_contract_js_1.SECTION}_ready_made`)} ${(0, proof_names_js_1.field)(`${exports.READY}_${name}`)}`,
    }),
});
const HEADER = [
    number('Crew', 0),
    number('Days', 0),
    { label: 'Machine', type: 'text' },
    number('Outside cost', 2),
];
const ready = [
    {
        name: 'Ready-made sections',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Ready sections', [named, ...HEADER]),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.READY),
                label: 'Tasks',
                fields: [
                    { label: 'Task', type: 'text', required: true },
                    number('Planned', 2),
                ],
            },
            ...kitTable(exports.READY),
        ]),
    },
    {
        name: 'A section is made from a ready-made one',
        draft: () => (0, three_in_one_setup_js_1.set)([
            ...HEADER.map((one) => addField(proof2_make_contract_js_1.SECTION, one)),
            addField(proof2_make_contract_js_1.SECTION, number('How many', 0)),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION), 'Ready made', (0, proof_names_js_1.entity)(exports.READY), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION), 'Kit of', (0, proof_names_js_1.entity)(exports.READY), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION), 'Location', (0, proof_names_js_1.entity)('location'), false),
            ...kitTable(proof2_make_contract_js_1.SECTION, ['Price', 'Charge'].map(inCurrency)),
        ]),
    },
    ...['crew', 'days', 'machine', 'outside_cost'].map(starts),
    {
        name: 'Its tasks come from the ready-made one',
        draft: () => fill('ready_made', 'tasks', [
            ['line_number', false],
            ['task', false],
            ['planned', true],
        ]),
    },
    {
        name: 'Its kit comes from the ready-made one',
        draft: () => fill('kit_of', 'kit', [
            ['line_number', false],
            ['what', false],
            ['quantity', true],
        ], ['product']),
    },
    {
        name: 'A section makes a job that needs its kit',
        draft: () => ({
            kind: 'declareDocumentGeneration',
            schemaVersion: V,
            label: 'Make job',
            source: (0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION),
            target: {
                kind: 'create',
                entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
                backLink: (0, proof_names_js_1.relation)(`${proof_jobs_js_1.JOB}_section`),
                header: [
                    { from: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.SECTION}_name`), to: (0, proof_names_js_1.field)(`${proof_jobs_js_1.JOB}_name`) },
                    { from: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.SECTION}_currency`), to: (0, proof_names_js_1.field)(`${proof_jobs_js_1.JOB}_currency`) },
                    {
                        from: (0, proof_names_js_1.relation)(`${proof2_make_contract_js_1.SECTION}_customer`),
                        to: (0, proof_names_js_1.relation)(`${proof_jobs_js_1.JOB}_customer`),
                    },
                    {
                        from: (0, proof_names_js_1.relation)(`${proof2_make_contract_js_1.SECTION}_location`),
                        to: (0, proof_names_js_1.relation)(`${proof_jobs_js_1.JOB}_location`),
                    },
                ],
                lines: {
                    from: (0, proof_names_js_1.relation)(`${exports.SECTION_KIT}_parent`),
                    to: (0, proof_names_js_1.relation)(`${proof_jobs_js_1.JOB}_lines_parent`),
                    map: [
                        ...[
                            ['what', 'description'],
                            ['quantity', 'needed'],
                            ['price', 'price'],
                            ['charge', 'charge'],
                        ].map(([from, to]) => ({
                            from: (0, proof_names_js_1.field)(`${exports.SECTION_KIT}_${from}`),
                            to: (0, proof_names_js_1.field)(`${proof_jobs_js_1.JOB}_lines_${to}`),
                        })),
                        {
                            from: (0, proof_names_js_1.relation)(`${exports.SECTION_KIT}_product`),
                            to: (0, proof_names_js_1.relation)(`${proof_jobs_js_1.JOB}_lines_product`),
                        },
                    ],
                },
                repeat: 'once',
            },
        }),
    },
];
const jobOfSection = {
    name: 'A job says which section it is for',
    draft: () => (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof_jobs_js_1.JOB), 'Section', (0, proof_names_js_1.entity)(proof2_make_contract_js_1.SECTION), false),
};
/** (d) The plan: tasks of the shop on a station. */
const SHOP = {
    work: 'Shop task',
    resource: 'Station',
    stages: {
        quoted: 'Quote',
        agreed: 'Ordered',
        started: 'In progress',
        done: 'Finished',
        none: 'Cancelled',
    },
};
/** The plan's own surface, as its form made it; read by the plan's page. */
exports.drawn = {};
const plan = [
    {
        name: 'The plan of the shop',
        draft: (authored) => {
            const made = (0, work_plan_shop_js_1.shopWithPlan)(authored, SHOP, { clock: true });
            exports.drawn.revision = made.revision;
            return (0, three_in_one_setup_js_1.set)(made.chain.flatMap((one) => one.kind === 'changeSet'
                ? one.patches
                : [one]));
        },
    },
    {
        name: 'A finished task is opened again',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(exports.TASK),
            states: [],
            transitions: [
                { label: 'Open again', from: 'Finished', to: 'In progress' },
            ],
        }),
    },
];
/** (e) People clock on a task of a job, beside the clock of the job itself. */
exports.JOB_TASK = 'custom_job_tasks';
const taskClock = {
    name: 'People clock in on a task of a job',
    draft: (authored) => (0, index_js_1.timeEntriesChange)(authored, { entityId: (0, proof_names_js_1.entity)(exports.JOB_TASK) }),
};
/** (f) What an agreed hire leads to, and where it is signed. */
/** OPENED-FILLS-1: while a task of a job is open, time goes on the task. */
const timeOnTasks = {
    name: 'Time on a job goes on its open tasks',
    draft: () => ({
        kind: 'declareClockStages',
        entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
        of: (0, proof_names_js_1.entity)(exports.JOB_TASK),
        states: [`${proof_names_js_1.N}state.${exports.JOB_TASK}_open`],
    }),
};
exports.PAPER = `${proof_names_js_1.N}template.custom_hire_paper`;
/** Who reads or signs is a contact named by a link made for it. */
const contact = (type, label) => ({
    ...(0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(type), label, (0, proof_names_js_1.entity)('party'), false),
    recipientScope: 'tenantShared',
});
const agreed = [
    (0, returned_unit_setup_js_1.opening)({
        from: proof_hire_stock_steps_js_1.HIRE,
        // OPENED-FILLS-1: at Agree nothing is booked, so the check named no pump.
        action: /^Confirm/u,
        opens: proof_hire_stock_steps_js_1.CHECK,
        copies: { Name: 'Name' },
    }),
    {
        name: 'The customer signs the hire',
        draft: () => (0, three_in_one_setup_js_1.set)([
            contact(proof_hire_stock_steps_js_1.HIRE, 'Signer'),
            (0, proof3_paper_js_1.paper)(proof_hire_stock_steps_js_1.HIRE, 'Hire contract', [['Hire', (0, proof_names_js_1.field)(`${proof_hire_stock_steps_js_1.HIRE}_name`)]]),
            {
                kind: 'addDocumentField',
                schemaVersion: 'northstar.document-field/v1',
                type: 'signature',
                entityId: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.HIRE),
                fieldId: (0, proof_names_js_1.field)(`${proof_hire_stock_steps_js_1.HIRE}_customer_signature`),
                label: 'Customer signature',
                source: {
                    kind: 'template',
                    templateId: `${proof_names_js_1.N}template.${proof_hire_stock_steps_js_1.HIRE}_paper`,
                },
                consent: {
                    consentId: `${proof_names_js_1.N}consent.${proof_hire_stock_steps_js_1.HIRE}`,
                    revision: 1,
                    locale: 'en-CA',
                    title: 'Hire consent',
                    text: 'By typing my name and pressing Sign I agree to the attached document.',
                },
                order: 'sequential',
                signers: [
                    {
                        position: 1,
                        roleId: `${proof_names_js_1.N}signer.${proof_hire_stock_steps_js_1.HIRE}_customer`,
                        label: 'Customer',
                        party: {
                            kind: 'contact',
                            relationId: (0, proof_names_js_1.relation)(`${proof_hire_stock_steps_js_1.HIRE}_signer`),
                        },
                        capacityLabel: 'Customer',
                    },
                ],
                completion: { kind: 'none' },
            },
        ]),
    },
];
/** (g) A technician reports, the office decides who pays. */
const breakdown = [
    {
        name: 'Kinds of pumps',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Kinds', [named]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP), 'Kind', (0, proof_names_js_1.entity)(exports.KIND), false),
        ]),
    },
    // EXCHANGE-ASKS-1: what this company wants to know of an exchange.
    (0, exchange_asks_steps_js_1.exchangeStep)({ sameLink: (0, proof_names_js_1.relation)(`${proof_hire_stock_steps_js_1.PUMP}_kind`), askReason: true }),
    {
        name: 'A report of a technician, and what the office decides on it',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Reports', [
                named,
                { label: 'Rent', type: 'text' },
                { label: 'What happened', type: 'text' },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.REPORT), 'Hire', (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.HIRE)),
            (0, three_in_one_setup_js_1.recordType)('Decisions', [named, { label: 'Rent', type: 'text' }]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.DECISION), 'Report', (0, proof_names_js_1.entity)(exports.REPORT)),
        ]),
    },
    {
        name: 'A decision starts as the report says',
        draft: () => ({
            kind: 'declareStartingValue',
            entity: (0, proof_names_js_1.entity)(exports.DECISION),
            fieldId: (0, proof_names_js_1.field)(`${exports.DECISION}_rent`),
            from: `${(0, proof_names_js_1.relation)(`${exports.DECISION}_report`)} ${(0, proof_names_js_1.field)(`${exports.REPORT}_rent`)}`,
        }),
    },
];
/** (h) A check asks for photos. */
const photos = {
    name: 'A check has photos',
    draft: () => (0, three_in_one_setup_js_1.set)((0, field_member_draft_js_1.documentFieldMembers)((0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.CHECK), 'Photos', {
        maxCount: 2,
        accepted: 'images',
    })),
};
/** (i) Other costs by quantity and price. */
const costs = {
    name: 'Another cost is so many times a price',
    draft: () => (0, three_in_one_setup_js_1.set)([
        {
            kind: 'addLineTable',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            label: 'Other costs',
            fields: [
                { label: 'Cost', type: 'text', required: true },
                number('Paid', 2, { required: true }),
                number('Quantity', 2),
                ...['Price each', 'Sold at'].map((label) => ({
                    label,
                    type: 'money',
                    currency: { kind: 'stored', fieldId: (0, proof_names_js_1.field)(`${proof_jobs_js_1.JOB}_currency`) },
                })),
            ],
        },
        keepsCurrency(proof_jobs_js_1.JOB),
        derived(proof2_repair_stock_steps_js_1.COST, 'sold_at', math('multiply', f(`${proof2_repair_stock_steps_js_1.COST}_quantity`), f(`${proof2_repair_stock_steps_js_1.COST}_price_each`))),
    ]),
};
/** Two amounts stand on such a cost; the owner picks the one worked out. */
const billsCosts = {
    name: 'Other costs are billed onto the job invoice',
    draft: (authored) => {
        const offers = (0, index_js_1.lineBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB) &&
            one.document === (0, proof_names_js_1.entity)(proof_jobs_js_1.BILL) &&
            one.amount === (0, proof_names_js_1.field)(`${proof2_repair_stock_steps_js_1.COST}_sold_at`) &&
            !one.share);
        strict_1.default.equal(offers.length, 1, 'one way to bill another cost');
        const { member } = (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill costs');
        // Its IDs are given beside the first button's, as Save gives them.
        const taken = new Set(authored.operations.map(({ operationId }) => operationId));
        return {
            ...member,
            ids: (0, document_generation_js_1.deriveGenerationIds)(member, (id) => taken.has(id)),
        };
    },
};
/** A line of the taxed bill: its full price less a percent. */
const lessTen = {
    name: 'A line less a percent',
    draft: () => {
        const line = `${proof2_repair_stock_steps_js_1.TAXED}_lines`;
        return (0, three_in_one_setup_js_1.set)([
            addField(line, {
                label: 'Full price',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            }),
            addField(line, number('Percent off', 2)),
            derived(line, 'amount', math('divide', math('multiply', f(`${line}_full_price`), math('subtract', lit('100'), f(`${line}_percent_off`))), lit('100'))),
        ]);
    },
};
const lined = (type, label, prefix, posts) => {
    const patches = (0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(type), label, (0, proof_names_js_1.entity)('party'), prefix);
    return (0, three_in_one_setup_js_1.set)([...patches.slice(0, -1), { ...patches.at(-1), ...posts }]);
};
/** The bill of the sections has an income account of its own. A bill whose
 * lines choose between two is not offered for shares (`proof3-refusals`). */
const sectionBill = (step) => step.name === 'Bills'
    ? {
        name: step.name,
        draft: () => lined(proof2_make_contract_js_1.BILL, 'Bill', 'B', {
            defaultRoleId: exports.OTHER_INCOME,
            allowedRoleIds: [exports.OTHER_INCOME],
        }),
    }
    : step;
/** Another bill, whose lines choose one of two income accounts, and the only
 * credit note its form offers: against one account. */
exports.MIXED = 'custom_mixed_bill';
exports.MIXED_CREDIT = 'custom_mixed_credits';
exports.mixed = [
    {
        name: 'A bill of two accounts',
        draft: () => lined(exports.MIXED, 'Mixed bill', 'MB', {
            allowedRoleIds: [exports.OTHER_INCOME, exports.REVENUE],
            lineChoosesAccount: true,
        }),
    },
    {
        name: 'A credit of it, line by line',
        draft: (authored) => {
            const made = (0, index_js_1.draftSettlement)(authored, 'Mixed credits', {
                target: (0, proof_names_js_1.entity)(exports.MIXED),
                applicationLabel: 'Mixed credit uses',
                prefix: 'MC',
                // CREDIT-LINE-ACCOUNT-1: each line lowers the account it was billed to.
                creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
            });
            strict_1.default.ok(made, 'the credit is not offered');
            return made;
        },
    },
];
const readBill = {
    name: 'A bill on paper',
    draft: () => (0, three_in_one_setup_js_1.set)([
        contact(proof2_make_contract_js_1.BILL, 'Reader'),
        (0, proof3_paper_js_1.paper)(proof2_make_contract_js_1.BILL, 'Bill', [
            ['Bill', (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.BILL}_name`)],
            ['Total', (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.BILL}_total`)],
        ], {
            kind: 'table',
            label: 'Lines',
            queryId: `${proof_names_js_1.N}query.${proof2_make_contract_js_1.BILL}_lines_list`,
            parentRelationId: (0, proof_names_js_1.relation)(`${proof2_make_contract_js_1.BILL}_lines_parent`),
            currencyFieldId: null,
            columns: [
                { fieldId: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.BILL}_lines_item`), label: 'Item' },
                { fieldId: (0, proof_names_js_1.field)(`${proof2_make_contract_js_1.BILL}_lines_amount`), label: 'Amount' },
            ],
        }),
    ]),
};
/** (a) The two roles, by the words and IDs the role screen offers. */
const may = (type, ...what) => what.map((one) => `${proof_names_js_1.N}permission.${type}_${one}`);
const SHARED = ['legal_entity', 'party', 'item', 'location'].flatMap((one) => may(one, 'read'));
exports.OFFICE = {
    name: 'Office',
    permissions: [
        ...SHARED,
        ...may(exports.ESTIMATE, 'read', 'create', 'update', 'action_accept'),
        ...may(exports.ESTIMATE, 'action_refuse'),
        ...may(proof_jobs_js_1.JOB, 'read', 'create', 'update', 'action_open', 'action_complete'),
        ...may(`${proof_jobs_js_1.JOB}_lines`, 'read', 'create', 'update'),
        ...may(proof_jobs_js_1.JOB, 'time_entries'),
        ...may(proof_jobs_js_1.RATE, 'read'),
    ],
};
exports.TECHNICIAN = {
    name: 'Technician',
    permissions: [
        ...SHARED,
        ...may(exports.ESTIMATE, 'read'),
        ...may(proof_jobs_js_1.JOB, 'read', 'clock', 'time_entries', 'action_complete'),
        ...may(`${proof_jobs_js_1.JOB}_lines`, 'read'),
    ],
};
/**
 * An application holds 4 MiB of design, a change 100 members, and each change
 * is approved in one to two minutes here: what these days do not use is left
 * out, and the days that hire out have a company of their own, because one
 * company with everything took 25 minutes to go live; so have those that build.
 */
const NOT_NEEDED = /paper|What was agreed stays|What a project comes to|[Ww]ork order|^Payments$|^Deposits held|^Credit notes|^A filled-in credit|^The bill of another shop|says why it was closed|^The dates of a hire|^Down time|^The rent can stop|^The price rule|^Delivered |^Collected |^A collection job|^An invoice says|^Collect charges|^Repairs$|^Rule: |^Damaged opens/u;
const needed = (steps) => steps.filter(({ name }) => !/ waits: /u.test(name) && !NOT_NEEDED.test(name));
/** Without the lists nobody writes in here. */
const without = (step, table) => ({
    name: step.name,
    draft: (authored) => {
        const { patches } = step.draft(authored);
        return (0, three_in_one_setup_js_1.set)(patches.filter(({ label }) => label !== table));
    },
});
/** The costs of this company are its own (`costs`): what MARKUP-1 added to the
 * shared shop, prices made from a cost and ordered work, is proved there. */
const MARKED_UP = /^The currency of a job is fixed|^Ordered work costs|is sold at its cost plus|^Bill outside work|^What is ordered for a job counts|^What the parts of a job are planned/u;
const ownCosts = (step) => MARKED_UP.test(step.name)
    ? []
    : [
        step.name === 'A job has a list of other costs and one of outside work'
            ? costs
            : step.name === 'Bill costs, onto the same invoice'
                ? billsCosts
                : step.name === 'Tasks and a checklist'
                    ? without(step, 'Checklist')
                    : step,
    ];
const rest = proof_hire_stock_steps_js_1.RULE_STEPS.slice(proof_hire_stock_steps_js_1.STOCK_STEPS.length);
const onHold = rest.find(({ name }) => name === 'A customer can be on hold');
/** MOVE-IN-BOOKS-1: the pump's own place can be put right on a saved one. */
const keptLater = {
    name: 'Where a pump is kept may be changed later',
    draft: (authored) => (0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(authored), {
        action: 'linkStock',
        slotId: proof_hire_stock_steps_js_1.SLOT,
        item: (0, proof_names_js_1.relation)(`${proof_hire_stock_steps_js_1.PUMP}_stock_item`),
        location: (0, proof_names_js_1.relation)(`${proof_hire_stock_steps_js_1.PUMP}_kept_at`),
        outLocation: (0, proof_names_js_1.relation)(`${proof_hire_stock_steps_js_1.PUMP}_out_at`),
        placeChanges: true,
    })[0],
};
/** The shop: jobs with their parts, hours and costs. */
const SHOP_STEPS = [
    ...needed(proof2_repair_stock_steps_js_1.STOCK_JOB_STEPS).flatMap(ownCosts),
    proof2_repair_stock_steps_js_1.ordered,
    {
        name: 'Correct time',
        draft: () => ({ kind: 'declareTimeCorrections', entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB) }),
    },
];
const but = (steps, ...names) => {
    for (const name of names)
        strict_1.default.ok(steps.some((step) => step.name === name), name);
    return steps.filter(({ name }) => !names.includes(name));
};
/** What the days that repair, sell and bill use: one change of at most 100
 * members, and the one rule. */
exports.REPAIR_STEPS = [
    ...but(SHOP_STEPS, proof2_repair_stock_steps_js_1.ordered.name),
    ...estimates,
    onHold,
    customers,
    taskClock,
    timeOnTasks,
    proof2_repair_stock_steps_js_1.taxed,
    lessTen,
    proof2_repair_stock_steps_js_1.withTax,
    ...three_in_one_setup_js_1.STEPS.slice(4, 5),
    ...exports.mixed,
    saleRule,
];
/** What the days that build use, and the plan of the shop. */
exports.BUILDING_STEPS = [
    ...but(SHOP_STEPS, costs.name, billsCosts.name, 'Bill time'),
    ...needed(proof2_make_contract_js_1.CONTRACT_STEPS)
        .map(sectionBill)
        .map((step) => step.name === 'Projects' ? without(step, 'On paper') : step),
    jobOfSection,
    ...ready,
    ...plan,
    readBill,
];
/** What the days that hire out use: one change of at most 100 members. */
exports.HIRING_STEPS = [
    ...SHOP_STEPS,
    ...needed(proof2_hire_stock_steps_js_1.LATER_STEPS.filter((step) => !proof2_hire_money_steps_js_1.FEE_STEPS.includes(step))),
    keptLater,
    ...needed(rest.filter((step) => step !== onHold)),
    ...agreed,
    ...breakdown,
    photos,
];
/** Taken by the form of a role; not made live, because each would be a change
 * of its own, approved as long as the whole company. The test gives them. */
exports.ROLES = [(0, three_in_one_setup_js_1.role)(exports.OFFICE), (0, three_in_one_setup_js_1.role)(exports.TECHNICIAN)];
