"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.startUndoRelease = exports.undos = exports.starts = exports.undo = exports.button = exports.type = exports.UNDO = exports.op = void 0;
/**
 * START-UNDO-1 test fixture (test cases only, no business word in code): three
 * trades on one part.
 *   Workshop: a Quote with Phases (2,400.00, 1,500.00, 700.00); "Start jobs"
 *             makes a Job for each, "Start job" on a Phase one with its tasks.
 *   Hire:     "Start hire" moves the Hire and makes a Delivery and a Pickup; a
 *             Delivery has a Check that follows it.
 *   Repair:   an Intake makes a Fix for each of its Faults (its lines).
 */
const record_follows_fixture_js_1 = require("./record-follows-fixture.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const entity = (local) => (0, record_follows_fixture_js_1.id)('entity', local);
const op = (local) => (0, record_follows_fixture_js_1.id)('operation', local);
exports.op = op;
exports.UNDO = {
    jobs: (0, exports.op)('quote_undo_quote_job_generate_generate'),
    job: (0, exports.op)('phase_undo_phase_job_generate_generate'),
    hire: (0, exports.op)('hire_undo_hire_action_start_hire_generate'),
    delivery: (0, exports.op)('hire_undo_hire_delivery_generate_generate'),
    check: (0, exports.op)('delivery_undo_delivery_check_generate_generate'),
    fixes: (0, exports.op)('intake_undo_intake_fix_generate_generate'),
};
const type = (label, fields = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
exports.type = type;
const link = (from, label, to) => ({
    kind: 'addLink',
    entity: entity(from),
    label,
    target: entity(to),
    required: false,
});
const life = (of, states, moves) => ({
    kind: 'declareLifecycle',
    entity: entity(of),
    initial: states[0].label,
    states,
    transitions: moves.map(([label, from, to, cancels]) => ({
        label,
        from,
        to,
        ...(cancels && { cancels }),
    })),
});
/** New, under way, done; cancelled from either of the first two. */
const work = (of) => life(of, [
    { label: 'New' },
    { label: 'Under way', role: 'inProgress' },
    { label: 'Done', role: 'success' },
    { label: 'Cancelled', role: 'blocked' },
], [
    ['Start', 'New', 'Under way'],
    ['Finish', 'Under way', 'Done'],
    ['Cancel', 'New', 'Cancelled', true],
    ['Stop', 'Under way', 'Cancelled', true],
]);
const button = (label, from, to, more = {}, named = from) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: entity(from),
    target: {
        kind: 'create',
        entity: entity(to),
        backLink: (0, record_follows_fixture_js_1.id)('relation', `${to}_${named}`),
        header: [
            { from: (0, record_follows_fixture_js_1.id)('field', `${named}_name`), to: (0, record_follows_fixture_js_1.id)('field', `${to}_name`) },
        ],
        repeat: 'once',
        ...more,
    },
});
exports.button = button;
const undo = (source, press, back, label = 'Undo this start') => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label,
    source: entity(source),
    target: {
        kind: 'takeBack',
        press: (0, exports.op)(press),
        ...(back && { back: (0, exports.op)(back) }),
    },
});
exports.undo = undo;
const step = (action, press) => ({
    kind: 'addLinkedStep',
    entity: entity('hire'),
    action,
    operation: (0, exports.op)(press),
});
/** Everything but the undo buttons. */
const starts = () => {
    const types = [
        (0, exports.type)('Quote'),
        life('quote', [{ label: 'Draft' }, { label: 'Agreed' }], [
            ['Agree', 'Draft', 'Agreed'],
            ['Back to draft', 'Agreed', 'Draft'],
        ]),
        (0, exports.type)('Phase', [{ label: 'Price', type: 'decimal', scale: 2 }]),
        link('phase', 'Quote', 'quote'),
        life('phase', [{ label: 'New' }, { label: 'Ready' }], [['Ready', 'New', 'Ready']]),
        {
            kind: 'addLineTable',
            entity: entity('phase'),
            label: 'Tasks',
            fields: [{ label: 'Task', type: 'text', required: true }],
        },
        (0, exports.type)('Job', [{ label: 'Note', type: 'text' }]),
        link('job', 'Phase', 'phase'),
        {
            kind: 'addLineTable',
            entity: entity('job'),
            label: 'Tasks',
            fields: [{ label: 'Task', type: 'text', required: true }],
        },
        work('job'),
        (0, exports.type)('Purchase'),
        link('purchase', 'Job', 'job'),
        (0, exports.type)('Hire'),
        life('hire', [{ label: 'Quote' }, { label: 'On hire' }, { label: 'Over' }], [
            ['Start hire', 'Quote', 'On hire'],
            ['Back to quote', 'On hire', 'Quote'],
            ['End', 'On hire', 'Over'],
        ]),
        (0, exports.type)('Delivery'),
        link('delivery', 'Hire', 'hire'),
        work('delivery'),
        (0, exports.type)('Pickup'),
        link('pickup', 'Hire', 'hire'),
        work('pickup'),
        (0, exports.type)('Check'),
        link('check', 'Delivery', 'delivery'),
        work('check'),
        (0, exports.type)('Intake'),
        {
            kind: 'addLineTable',
            entity: entity('intake'),
            label: 'Faults',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        (0, exports.type)('Fix'),
        link('fix', 'Intake', 'intake'),
        work('fix'),
        (0, exports.button)('Start jobs', 'quote', 'job', {
            backLink: (0, record_follows_fixture_js_1.id)('relation', 'job_phase'),
            header: [
                { from: (0, record_follows_fixture_js_1.id)('field', 'phase_name'), to: (0, record_follows_fixture_js_1.id)('field', 'job_name') },
            ],
            perLinked: {
                link: (0, record_follows_fixture_js_1.id)('relation', 'phase_quote'),
                states: [(0, record_follows_fixture_js_1.id)('state', 'phase_new'), (0, record_follows_fixture_js_1.id)('state', 'phase_ready')],
            },
        }),
        (0, exports.button)('Start job', 'phase', 'job', {
            lines: {
                from: (0, record_follows_fixture_js_1.id)('relation', 'phase_lines_parent'),
                to: (0, record_follows_fixture_js_1.id)('relation', 'job_lines_parent'),
                map: [
                    {
                        from: (0, record_follows_fixture_js_1.id)('field', 'phase_lines_task'),
                        to: (0, record_follows_fixture_js_1.id)('field', 'job_lines_task'),
                    },
                ],
            },
        }),
        (0, exports.button)('Plan delivery', 'hire', 'delivery'),
        (0, exports.button)('Plan pickup', 'hire', 'pickup'),
        (0, exports.button)('Plan check', 'delivery', 'check'),
        {
            kind: 'declareFollower',
            entity: entity('delivery'),
            madeBy: (0, exports.op)('delivery_check_generate'),
            stages: [(0, record_follows_fixture_js_1.id)('state', 'delivery_new')],
            callOff: [(0, exports.op)('check_action_cancel')],
        },
        step('Start hire', 'hire_delivery_generate'),
        step('Start hire', 'hire_pickup_generate'),
        (0, exports.button)('Fix each fault', 'intake', 'fix', {
            perLine: { relation: (0, record_follows_fixture_js_1.id)('relation', 'intake_lines_parent') },
            header: [
                { from: (0, record_follows_fixture_js_1.id)('field', 'intake_lines_name'), to: (0, record_follows_fixture_js_1.id)('field', 'fix_name') },
            ],
        }),
    ];
    const drawn = (0, record_follows_fixture_js_1.applyFollows)(types);
    if (drawn.status !== 'applied')
        throw new Error(JSON.stringify(drawn));
    return [
        ...types,
        ...(0, index_js_1.draftTimeEntries)(drawn.authored, {
            entityId: entity('job'),
        }),
    ];
};
exports.starts = starts;
const undos = () => [
    (0, exports.undo)('quote', 'quote_job_generate'),
    (0, exports.undo)('phase', 'phase_job_generate'),
    (0, exports.undo)('hire', 'hire_action_start_hire', 'hire_action_back_to_quote'),
    (0, exports.undo)('intake', 'intake_fix_generate'),
    // Buttons that also run as a step of "Start hire", and as what follows a
    // delivery.
    (0, exports.undo)('hire', 'hire_delivery_generate', undefined, 'Undo delivery'),
    (0, exports.undo)('delivery', 'delivery_check_generate', undefined, 'Undo check'),
];
exports.undos = undos;
const startUndoRelease = (more = []) => (0, record_follows_fixture_js_1.followsRelease)([...(0, exports.starts)(), ...(0, exports.undos)(), ...more]);
exports.startUndoRelease = startUndoRelease;
