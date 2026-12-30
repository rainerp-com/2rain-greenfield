"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.manyMakersDesign = exports.PRESS = exports.makeJob = exports.makeJobs = exports.linkedTypes = exports.LINKED = exports.raiseRequest = exports.REQUEST = exports.bill = exports.HOURS = exports.billCosts = exports.costsTable = exports.COSTS = void 0;
exports.designed = designed;
/**
 * MANY-MAKERS-1 test fixture: a work order with a second table of costs
 * beside its Lines, both billed onto one invoice type by two buttons. Test
 * cases only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const docgen_fixture_js_1 = require("./docgen-fixture.js");
const NS = 'northstar.app:';
const b = docgen_fixture_js_1.DOCGEN_BILL;
const f = b.field;
exports.COSTS = {
    table: `${NS}entity.custom_work_order_costs`,
    parent: `${NS}relation.custom_work_order_costs_parent`,
    operation: `${NS}operation.custom_work_order_invoice_from_work_order_costs_generate`,
    press: 'custom_work_order_invoice_from_work_order_costs_generate',
};
/** The work order's second table: what was spent on it, each with an amount. */
const costsTable = () => ({
    kind: 'addLineTable',
    entity: b.order,
    label: 'Costs',
    fields: [
        { label: 'What', type: 'text' },
        {
            label: 'Amount',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
    ],
});
exports.costsTable = costsTable;
/** "Bill costs": the second button, onto the same type of invoice. */
const billCosts = (overrides = {}, lines = {}) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Bill costs',
    source: b.order,
    target: {
        kind: 'bill',
        document: b.invoice,
        counterparty: b.orderClient,
        currency: { fieldId: f('work_order_currency') },
        lines: {
            kind: 'relation',
            relation: exports.COSTS.parent,
            amount: f('work_order_costs_amount'),
            role: { roleId: 'northstar.ledger:role.revenue' },
            taxCode: { code: 'TEST-GST' },
            copy: [{ from: f('work_order_costs_what'), to: f('invoice_lines_item') }],
            lock: 'notIssued',
            ...lines,
        },
        earned: { kind: 'pressDay' },
    },
    ...overrides,
});
exports.billCosts = billCosts;
/** The hours of a work order: 3 at 90.00 is 270.00, worked out by the line. */
exports.HOURS = {
    table: `${NS}entity.custom_work_order_hours`,
    parent: `${NS}relation.custom_work_order_hours_parent`,
};
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const hoursTable = () => [
    // An amount a line works out reads a currency nobody changes afterwards.
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: b.order,
        value: { kind: 'createOnly', fieldId: f('work_order_currency') },
    },
    {
        kind: 'addLineTable',
        entity: b.order,
        label: 'Hours',
        fields: [
            { label: 'Work', type: 'text' },
            { label: 'Worked', type: 'decimal', scale: 2 },
            { label: 'Rate', ...money },
            { label: 'Amount', ...money },
        ],
    },
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: exports.HOURS.table,
        value: {
            kind: 'derived',
            fieldId: f('work_order_hours_amount'),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: { kind: 'field', fieldId: f('work_order_hours_worked') },
                right: { kind: 'field', fieldId: f('work_order_hours_rate') },
            },
        },
    },
];
const bill = (label, table, words, kind = 'invoice') => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: b.order,
    target: {
        kind: 'bill',
        document: `${NS}entity.custom_${kind}`,
        counterparty: b.orderClient,
        currency: { fieldId: f('work_order_currency') },
        lines: {
            kind: 'relation',
            relation: `${NS}relation.custom_work_order_${table}_parent`,
            amount: f(`work_order_${table}_amount`),
            copy: [
                {
                    from: f(`work_order_${table}_${words}`),
                    to: f(`${kind}_lines_item`),
                },
            ],
        },
        earned: { kind: 'pressDay' },
    },
});
exports.bill = bill;
/** The request a work order raises, twice: from its hours and its costs. */
exports.REQUEST = {
    entity: `${NS}entity.custom_supply_request`,
    lines: `${NS}entity.custom_supply_request_lines`,
    backLink: `${NS}relation.custom_supply_request_work_order`,
};
const requestTypes = () => [
    {
        kind: 'addRecordType',
        label: 'Supply request',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'addLink',
        entity: exports.REQUEST.entity,
        label: 'Work order',
        target: b.order,
        required: false,
    },
    {
        kind: 'addLineTable',
        entity: exports.REQUEST.entity,
        label: 'Lines',
        fields: [{ label: 'What', type: 'text' }],
    },
];
const raiseRequest = (label, table, words) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: b.order,
    target: {
        kind: 'create',
        entity: exports.REQUEST.entity,
        backLink: exports.REQUEST.backLink,
        header: [{ from: f('work_order_name'), to: f('supply_request_name') }],
        lines: {
            from: `${NS}relation.custom_work_order_${table}_parent`,
            to: `${NS}relation.custom_supply_request_lines_parent`,
            map: [
                {
                    from: f(`work_order_${table}_${words}`),
                    to: f('supply_request_lines_what'),
                },
            ],
        },
        repeat: 'once',
    },
});
exports.raiseRequest = raiseRequest;
/** A second type of invoice, the first one's design under another name. */
const finalInvoice = () => JSON.parse(JSON.stringify((0, docgen_fixture_js_1.docgenBillTypes)().patches.filter((patch) => patch.entity === b.invoice ||
    patch.label === 'Invoice'))
    .replaceAll('custom_invoice', 'custom_final_invoice')
    .replaceAll('"Invoice"', '"Final invoice"')
    .replaceAll('"FN"', '"FF"'));
exports.LINKED = {
    project: `${NS}entity.custom_project`,
    phase: `${NS}entity.custom_phase`,
    phaseProject: `${NS}relation.custom_phase_project`,
    job: `${NS}entity.custom_job`,
    jobPhase: `${NS}relation.custom_job_phase`,
    jobProject: `${NS}relation.custom_job_project`,
    approved: `${NS}state.custom_phase_approved`,
    operation: `${NS}operation.custom_project_job_generate`,
};
/** A project, its phases with tasks, and the job made for a phase. */
const linkedTypes = () => [
    {
        kind: 'addRecordType',
        label: 'Project',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Site', type: 'text' },
        ],
    },
    {
        kind: 'addRecordType',
        label: 'Phase',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Scope', type: 'text' },
        ],
    },
    {
        kind: 'addLink',
        entity: exports.LINKED.phase,
        label: 'Project',
        target: exports.LINKED.project,
        required: false,
    },
    {
        kind: 'declareLifecycle',
        entity: exports.LINKED.phase,
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Approved' }, { label: 'Dropped' }],
        transitions: [
            { label: 'Approve', from: 'Planned', to: 'Approved' },
            { label: 'Drop', from: 'Approved', to: 'Dropped' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: exports.LINKED.phase,
        label: 'Tasks',
        fields: [{ label: 'What', type: 'text' }],
    },
    {
        kind: 'addRecordType',
        label: 'Job',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Site', type: 'text' },
        ],
    },
    {
        kind: 'addLink',
        entity: exports.LINKED.job,
        label: 'Phase',
        target: exports.LINKED.phase,
        required: false,
    },
    {
        kind: 'addLink',
        entity: exports.LINKED.job,
        label: 'Project',
        target: exports.LINKED.project,
        required: false,
    },
    {
        kind: 'addLineTable',
        entity: exports.LINKED.job,
        label: 'Steps',
        fields: [{ label: 'What', type: 'text' }],
    },
];
exports.linkedTypes = linkedTypes;
/** "Make jobs" on a project: one for each approved phase that has none. */
const makeJobs = (target = {}, more = {}) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make jobs',
    source: exports.LINKED.project,
    target: {
        kind: 'create',
        entity: exports.LINKED.job,
        backLink: exports.LINKED.jobPhase,
        header: [
            { from: f('phase_name'), to: f('job_name') },
            { from: f('project_site'), to: f('job_site') },
            { from: exports.LINKED.phaseProject, to: exports.LINKED.jobProject },
        ],
        perLinked: { link: exports.LINKED.phaseProject, states: [exports.LINKED.approved] },
        repeat: 'once',
        ...target,
    },
    ...more,
});
exports.makeJobs = makeJobs;
/** The button on a phase itself, which copies its tasks. */
const makeJob = () => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make job',
    source: exports.LINKED.phase,
    target: {
        kind: 'create',
        entity: exports.LINKED.job,
        backLink: exports.LINKED.jobPhase,
        header: [{ from: f('phase_name'), to: f('job_name') }],
        lines: {
            from: `${NS}relation.custom_phase_lines_parent`,
            to: `${NS}relation.custom_job_lines_parent`,
            map: [{ from: f('phase_lines_what'), to: f('job_lines_what') }],
        },
        repeat: 'once',
    },
});
exports.makeJob = makeJob;
/** The IDs in the order the buttons are added: the second carries its table. */
exports.PRESS = {
    hours: 'custom_work_order_invoice_generate',
    costs: exports.COSTS.press,
    finalHours: 'custom_work_order_final_invoice_generate',
    requestHours: 'custom_work_order_supply_request_generate',
    requestCosts: 'custom_work_order_supply_request_from_work_order_costs_generate',
};
/** Everything `many-makers.test.ts` presses, in the order it is designed. */
const manyMakersDesign = () => [
    {
        kind: 'changeSet',
        patches: [
            ...(0, docgen_fixture_js_1.docgenBillTypes)().patches,
            ...finalInvoice(),
            ...[b.invoice, `${NS}entity.custom_final_invoice`].map((entity) => ({
                kind: 'declareOpenItemPosting',
                entity,
                defaultRoleId: 'northstar.ledger:role.revenue',
                allowedRoleIds: ['northstar.ledger:role.revenue'],
            })),
        ],
    },
    { kind: 'changeSet', patches: [...hoursTable(), (0, exports.costsTable)()] },
    { kind: 'changeSet', patches: requestTypes() },
    (0, exports.bill)('Bill hours', 'hours', 'work'),
    (0, exports.bill)('Bill costs', 'costs', 'what'),
    // A design from before a line's second button was refused.
    (0, exports.bill)('Bill hours at the end', 'hours', 'work', 'final_invoice'),
    (0, exports.raiseRequest)('Request help', 'hours', 'work'),
    (0, exports.raiseRequest)('Request goods', 'costs', 'what'),
];
exports.manyMakersDesign = manyMakersDesign;
/** The design as the service records it, each change against the last. */
function designed(members, from = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'))) {
    let authored = from;
    for (const member of members) {
        const outcome = customization.applyCustomizationPatches(authored, [
            customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(member), authored),
        ]);
        strict_1.default.ok(outcome.status === 'applied', JSON.stringify(outcome));
        authored = outcome.authored;
    }
    return authored;
}
