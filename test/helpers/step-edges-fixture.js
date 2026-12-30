"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.step = exports.ORDER = exports.jobMessage = exports.JOB = exports.edge = void 0;
exports.buttonOf = buttonOf;
exports.edgesBefore = edgesBefore;
exports.edgeSteps = edgeSteps;
exports.stepEdgesRelease = stepEdgesRelease;
/**
 * STEPS-1, review round 1: one installed release with the lists of steps the
 * review found at the edges. Every piece goes through the Customize members;
 * the words are of the tests only.
 *   Trip        End      1. Return the unit on the Visit, 2. Close the Visit,
 *                        3. clock out of the Job
 *   Trip        Leave    clock in on the Job
 *   Work order  Finish   1. Start the Job, if it can, 2. bill the lines
 *   Work order  Close    1. Make order docket, 2. Make job docket on the Job
 *   Request     Forward  1. Raise purchase, 2. Raise sale (two number
 *               Reverse  1. Raise sale, 2. Raise purchase   sequences)
 *   Round       Complete 1. Start the First job, 2. Start the Second job
 *   Swap        Complete 1. Start the First job, 2. Pause the Second job
 *   Load        Post     1. Start the Job, if it can, 2. make a Docket; Post
 *                        counts its lines against the Plan's
 *   Errand      Complete 1. Finish the Call, 2. make a Docket from its Tour,
 *                        which stores the hours of its finished Calls
 *   Handoff     Complete 1. Approve the Order, 2. bill the Order's lines
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
const docgen_fixture_js_1 = require("./docgen-fixture.js");
const linked_step_fixture_js_1 = require("./linked-step-fixture.js");
const id = (kind, local) => `northstar.app:${kind}.custom_${local}`;
exports.edge = {
    entity: (local) => id('entity', local),
    op: (local) => id('operation', local),
    rel: (local) => id('relation', local),
    field: (local) => id('field', local),
};
const { entity, op, rel, field } = exports.edge;
exports.JOB = entity('job');
exports.jobMessage = 'Name a crew before the job starts.';
exports.ORDER = docgen_fixture_js_1.DOCGEN_BILL.order;
const type = (label, ...more) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }, ...more],
});
const link = (from, label, target, more = {}) => ({
    kind: 'addLink',
    entity: from,
    label,
    target,
    ...more,
});
const open = (host) => ({
    kind: 'declareLifecycle',
    entity: host,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
    transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
});
const step = (host, action, operation, through, whenRefused) => ({
    kind: 'addLinkedStep',
    entity: host,
    action,
    operation,
    ...(through ? { link: through } : {}),
    ...(whenRefused ? { whenRefused } : {}),
});
exports.step = step;
const docket = (label, source, name, backLink) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source,
    target: {
        kind: 'create',
        entity: entity('docket'),
        backLink,
        header: [{ from: field(name), to: field('docket_name') }],
        repeat: 'eachPress',
    },
});
/** Only the frozen design has numbered orders of the application's own. */
const raisesOrders = (design) => design.entities.some(({ entityId }) => entityId === 'northstar.app:entity.purchase_order');
/** One of those, from a Request. */
const raise = (label, order, party) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: entity('request'),
    target: {
        kind: 'create',
        entity: `northstar.app:entity.${order}`,
        header: [
            {
                from: field(`request_${party}`),
                to: `northstar.app:field.${order}_${party}_party_id`,
            },
            {
                from: field('request_currency'),
                to: `northstar.app:field.${order}_currency`,
            },
        ],
        repeat: 'once',
    },
});
/** The operation a drafted button got, by its label. */
function buttonOf(authored, label) {
    const found = authored.operations.find((operation) => operation.label === label);
    strict_1.default.ok(found, `there is no button ${label}`);
    return String(found.operationId);
}
/** Everything but the steps. */
function edgesBefore(base) {
    const apply = (from, patches) => {
        const result = (0, index_js_1.applyCustomizationPatches)(from, patches);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
        return result.authored;
    };
    const bill = (0, docgen_fixture_js_1.billWorkOrder)();
    const target = bill.target;
    const { role, taxCode, ...billed } = target.lines;
    void role;
    void taxCode;
    const types = apply(base, [
        ...(0, linked_step_fixture_js_1.linkedStepChain)(base).before,
        {
            kind: 'declareLifecycle',
            entity: booking_rule_fixture_js_1.visitId,
            initial: 'Reserved',
            states: [{ label: 'Reserved' }, { label: 'Closed', role: 'success' }],
            transitions: [
                { from: 'Reserved', to: 'Closed', label: 'Close', cancels: true },
            ],
        },
        type('Job', { label: 'Crew', type: 'text' }),
        {
            kind: 'declareLifecycle',
            entity: exports.JOB,
            initial: 'Waiting',
            states: [{ label: 'Waiting' }, { label: 'Started' }],
            transitions: [
                { from: 'Waiting', to: 'Started', label: 'Start' },
                { from: 'Started', to: 'Waiting', label: 'Pause' },
            ],
        },
        {
            kind: 'addValidation',
            rule: {
                kind: 'validationRule',
                schemaVersion: 'v6',
                ruleId: 'northstar.app:rule.custom_job_start_crew',
                targetId: exports.JOB,
                boundOperationIds: [op('job_action_start')],
                trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
                absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
                effect: 'refuse',
                existingRecords: 'grandfather',
                message: exports.jobMessage,
                fieldAnchors: [field('job_crew')],
                predicate: {
                    schemaVersion: 'v6',
                    kind: 'required',
                    operand: {
                        schemaVersion: 'v6',
                        kind: 'field',
                        fieldId: field('job_crew'),
                        select: 'value',
                    },
                },
            },
        },
        type('Docket'),
        type('Follow up'),
        // An order may also be approved, which does no step of its own.
        ...(0, docgen_fixture_js_1.docgenBillTypes)().patches.map((patch) => patch.kind === 'declareLifecycle' && patch.entity === exports.ORDER
            ? {
                ...patch,
                transitions: [
                    ...(patch.transitions ??
                        []),
                    { from: 'Open', to: 'Done', label: 'Approve' },
                ],
            }
            : patch),
        type('Tour', { label: 'Note', type: 'text' }, { label: 'Hours done', type: 'decimal', scale: 2 }),
        {
            kind: 'addLineTable',
            entity: entity('tour'),
            label: 'Calls',
            fields: [
                { label: 'Address', type: 'text' },
                { label: 'Hours', type: 'decimal', scale: 2, required: true },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: entity('tour_lines'),
            initial: 'Planned',
            states: [{ label: 'Planned' }, { label: 'Done' }],
            transitions: [{ from: 'Planned', to: 'Done', label: 'Finish' }],
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: entity('tour'),
            value: {
                kind: 'total',
                label: 'Hours of calls done',
                relationId: rel('tour_lines_parent'),
                operator: 'sum',
                aggregandFieldId: field('tour_lines_hours'),
                stages: ['Done'],
            },
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: entity('tour'),
            value: {
                kind: 'derived',
                fieldId: field('tour_hours_done'),
                expression: { kind: 'value', label: 'Hours of calls done' },
            },
        },
        type('Errand'),
        link(entity('errand'), 'Call', entity('tour_lines')),
        link(entity('errand'), 'Tour', entity('tour')),
        open(entity('errand')),
        type('Handoff'),
        link(entity('handoff'), 'Order', exports.ORDER),
        open(entity('handoff')),
        link(exports.ORDER, 'Job', exports.JOB),
        type('Trip'),
        link(entity('trip'), 'Visit', booking_rule_fixture_js_1.visitId),
        link(entity('trip'), 'Job', exports.JOB),
        {
            kind: 'declareLifecycle',
            entity: entity('trip'),
            initial: 'Planned',
            states: [
                { label: 'Planned' },
                { label: 'Away' },
                { label: 'Ended', role: 'success' },
            ],
            transitions: [
                { from: 'Planned', to: 'Away', label: 'Leave' },
                { from: 'Away', to: 'Ended', label: 'End' },
            ],
        },
        ...['Round', 'Swap'].flatMap((label) => {
            const host = entity(label.toLowerCase());
            return [
                type(label),
                link(host, 'First job', exports.JOB),
                link(host, 'Second job', exports.JOB),
                open(host),
            ];
        }),
        ...['Plan', 'Load'].flatMap((label) => [
            type(label),
            {
                kind: 'addLineTable',
                entity: entity(label.toLowerCase()),
                label: 'Lines',
                fields: [
                    { label: 'Pieces', type: 'decimal', scale: 2, required: true },
                    { label: 'Unit', type: 'text', required: true },
                ],
            },
        ]),
        link(entity('load_lines'), 'Ordered', entity('plan_lines'), {
            required: true,
        }),
        link(entity('load'), 'Job', exports.JOB),
        link(entity('docket'), 'Order', exports.ORDER),
        link(entity('docket'), 'Load', entity('load')),
        link(entity('docket'), 'Job', exports.JOB),
        link(entity('docket'), 'Tour', entity('tour')),
        type('Request', { label: 'Supplier', type: 'text', required: true }, { label: 'Customer', type: 'text', required: true }, { label: 'Currency', type: 'text', required: true }),
        {
            kind: 'declareLifecycle',
            entity: entity('request'),
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Onward' }, { label: 'Back' }],
            transitions: [
                { from: 'Open', to: 'Onward', label: 'Forward' },
                { from: 'Open', to: 'Back', label: 'Reverse' },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: entity('load'),
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Counted' }],
            transitions: [
                { label: 'Post', from: 'Draft', to: 'Counted' },
                { label: 'Reopen', from: 'Counted', to: 'Draft' },
            ],
            progress: {
                sourceLink: rel('load_lines_ordered'),
                quantity: field('load_lines_pieces'),
                unit: field('load_lines_unit'),
                apply: 'Post',
                undo: 'Reopen',
                cap: {
                    kind: 'stored',
                    quantity: field('plan_lines_pieces'),
                    unit: field('plan_lines_unit'),
                },
            },
        },
    ]);
    const timed = apply(types, (0, index_js_1.draftTimeEntries)(types, { entityId: exports.JOB }));
    return apply(timed, [
        { ...bill, target: { ...target, lines: billed } },
        docket('Make order docket', exports.ORDER, 'work_order_name', rel('docket_order')),
        docket('Make job docket', exports.JOB, 'job_name', rel('docket_job')),
        docket('Make tour docket', entity('tour'), 'tour_name', rel('docket_tour')),
        ...(raisesOrders(base)
            ? [
                raise('Raise purchase', 'purchase_order', 'supplier'),
                raise('Raise sale', 'sales_order', 'customer'),
            ]
            : []),
        docket('Make load docket', entity('load'), 'load_name', rel('docket_load')),
    ]);
}
function edgeSteps(before) {
    const clock = (verb) => String(before.operations.find((operation) => operation.timeClock?.operation === verb).operationId);
    const start = op('job_action_start');
    const [trip, round, swap, load] = ['trip', 'round', 'swap', 'load'].map(entity);
    return [
        (0, exports.step)(trip, 'Leave', clock('clockIn'), rel('trip_job')),
        (0, exports.step)(trip, 'End', linked_step_fixture_js_1.returnOp, rel('trip_visit')),
        (0, exports.step)(trip, 'End', op('visit_action_close'), rel('trip_visit')),
        (0, exports.step)(trip, 'End', clock('clockOut'), rel('trip_job')),
        (0, exports.step)(exports.ORDER, 'Finish', start, rel('work_order_job'), 'goOn'),
        (0, exports.step)(exports.ORDER, 'Finish', docgen_fixture_js_1.DOCGEN_BILL.operation),
        (0, exports.step)(exports.ORDER, 'Close', buttonOf(before, 'Make order docket')),
        (0, exports.step)(exports.ORDER, 'Close', buttonOf(before, 'Make job docket'), rel('work_order_job')),
        ...(raisesOrders(before) ? ['Forward', 'Reverse'] : []).flatMap((action) => {
            const both = ['Raise purchase', 'Raise sale'].map((label) => (0, exports.step)(entity('request'), action, buttonOf(before, label)));
            return action === 'Forward' ? both : both.reverse();
        }),
        (0, exports.step)(round, 'Complete', start, rel('round_first_job')),
        (0, exports.step)(round, 'Complete', start, rel('round_second_job')),
        (0, exports.step)(swap, 'Complete', start, rel('swap_first_job')),
        (0, exports.step)(swap, 'Complete', op('job_action_pause'), rel('swap_second_job')),
        (0, exports.step)(load, 'Post', start, rel('load_job'), 'goOn'),
        (0, exports.step)(load, 'Post', buttonOf(before, 'Make load docket')),
        (0, exports.step)(entity('errand'), 'Complete', op('tour_lines_action_finish'), rel('errand_call')),
        (0, exports.step)(entity('errand'), 'Complete', buttonOf(before, 'Make tour docket'), rel('errand_tour')),
        (0, exports.step)(entity('handoff'), 'Complete', op('work_order_action_approve'), rel('handoff_order')),
        (0, exports.step)(entity('handoff'), 'Complete', docgen_fixture_js_1.DOCGEN_BILL.operation, rel('handoff_order')),
    ];
}
let fixture;
/** The compiled release (cached per process). */
function stepEdgesRelease() {
    if (fixture)
        return fixture;
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const before = edgesBefore(base);
    const result = (0, index_js_1.applyCustomizationPatches)(before, edgeSteps(before));
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
    const authored = result.authored;
    authored.package = base.package;
    return (fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored)));
}
