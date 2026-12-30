"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FIGURES_RULE = exports.FIGURES_SETUP = exports.LIBRARY = exports.ERRANDS = exports.OUTSIDE = exports.MATERIALS = exports.TASKS = exports.SECTIONS = exports.JOBS = void 0;
/**
 * JOB-RIGHT-1, round 1: Sections whose Amount is made of their Tasks, and Jobs
 * made of Sections, so that an action of a task reaches the price of the job.
 * Test words only: no runtime code knows them.
 */
const proof_names_js_1 = require("./proof-names.js");
exports.JOBS = 'custom_jobs';
exports.SECTIONS = 'custom_sections';
exports.TASKS = `${exports.SECTIONS}_lines`;
exports.MATERIALS = `${exports.SECTIONS}_materials`;
exports.OUTSIDE = `${exports.SECTIONS}_outside_work`;
exports.ERRANDS = 'custom_errands';
exports.LIBRARY = 'custom_library';
const state = (local) => `${proof_names_js_1.N}state.${local}`;
const KEPT_STAGES = ['Included', 'Seen', 'Aside'];
const type = (label, extra = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...extra],
});
const number = (label) => ({
    label,
    type: 'exactDecimal',
    precision: 20,
    scale: 2,
});
const decimal = (label, scale) => ({
    label,
    type: 'decimal',
    scale,
});
const link = (from, label, to) => ({
    kind: 'addLink',
    entity: (0, proof_names_js_1.entity)(from),
    target: (0, proof_names_js_1.entity)(to),
    label,
    required: false,
});
const value = (of, more) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_names_js_1.entity)(of),
    value: more,
});
const own = (fieldId) => ({ kind: 'field', fieldId: (0, proof_names_js_1.field)(fieldId) });
const set = (patches) => ({ kind: 'changeSet', patches });
const types = () => set([
    type('Jobs'),
    {
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(exports.JOBS),
        initial: 'Quote',
        states: [
            { label: 'Quote' },
            { label: 'Agreed', role: 'inProgress' },
            { label: 'Closed', role: 'success' },
        ],
        transitions: [
            { label: 'Agree', from: 'Quote', to: 'Agreed' },
            { label: 'Back to quote', from: 'Agreed', to: 'Quote' },
            { label: 'Close', from: 'Agreed', to: 'Closed' },
        ],
    },
    type('Library'),
    {
        kind: 'addLineTable',
        entity: (0, proof_names_js_1.entity)(exports.LIBRARY),
        label: 'Tasks',
        fields: [
            { label: 'Task', type: 'text', required: true },
            { ...number('Hours'), required: true },
        ],
    },
    type('Sections', [
        decimal('Rate', 2),
        decimal('Amount', 2),
        decimal('Times', 0),
    ]),
    link(exports.SECTIONS, 'Job', exports.JOBS),
    link(exports.SECTIONS, 'Library', exports.LIBRARY),
    {
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(exports.SECTIONS),
        initial: 'New',
        states: [
            { label: 'New' },
            { label: 'Included', role: 'success' },
            { label: 'Seen', role: 'success' },
            { label: 'Aside', role: 'attention' },
        ],
        transitions: [
            { label: 'Include', from: 'New', to: 'Included' },
            { label: 'Approve', from: 'New', to: 'Included' },
            { label: 'Withdraw', from: 'Included', to: 'New' },
            { label: 'Look over', from: 'Included', to: 'Seen' },
            { label: 'Look again', from: 'Seen', to: 'Included' },
            { label: 'Set aside', from: 'Included', to: 'Aside' },
            { label: 'Count again', from: 'Aside', to: 'Included' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: (0, proof_names_js_1.entity)(exports.SECTIONS),
        label: 'Tasks',
        fields: [
            { label: 'Task', type: 'text', required: true },
            { ...number('Hours'), required: true },
            number('Extra'),
            number('Amount'),
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(exports.TASKS),
        initial: 'Planned',
        states: [
            { label: 'Planned' },
            { label: 'Done', role: 'success' },
            { label: 'Dropped', role: 'blocked' },
        ],
        transitions: [
            { label: 'Finish', from: 'Planned', to: 'Done' },
            { label: 'Finish with an extra', from: 'Planned', to: 'Done' },
            { label: 'Not finished', from: 'Done', to: 'Planned' },
            { label: 'Drop', from: 'Planned', to: 'Dropped' },
            { label: 'Take up again', from: 'Dropped', to: 'Planned' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: (0, proof_names_js_1.entity)(exports.SECTIONS),
        label: 'Materials',
        fields: [
            { label: 'Task', type: 'text', required: true },
            { ...number('Hours'), required: true },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(exports.MATERIALS),
        initial: 'Needed',
        states: [{ label: 'Needed' }, { label: 'Skipped', role: 'blocked' }],
        transitions: [
            { label: 'Skip', from: 'Needed', to: 'Skipped' },
            { label: 'Need again', from: 'Skipped', to: 'Needed' },
        ],
    },
    {
        kind: 'addLineTable',
        entity: (0, proof_names_js_1.entity)(exports.SECTIONS),
        label: 'Outside work',
        fields: [
            { label: 'Task', type: 'text', required: true },
            {
                label: 'Cost',
                type: 'money',
                currency: { kind: 'fixed', code: 'CAD' },
                required: true,
            },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(exports.OUTSIDE),
        initial: 'Needed',
        states: [{ label: 'Needed' }, { label: 'Skipped', role: 'blocked' }],
        transitions: [
            { label: 'Skip', from: 'Needed', to: 'Skipped' },
            { label: 'Need again', from: 'Skipped', to: 'Needed' },
        ],
    },
    type('Errands'),
    link(exports.ERRANDS, 'Section', exports.SECTIONS),
    {
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(exports.ERRANDS),
        initial: 'Open',
        states: [
            { label: 'Open' },
            { label: 'Not needed', role: 'blocked' },
            { label: 'Ready', role: 'success' },
        ],
        transitions: [
            { label: 'Give up', from: 'Open', to: 'Not needed' },
            { label: 'Check', from: 'Open', to: 'Ready' },
        ],
    },
    // The program lets no other record move a line whose own record has stages.
    ...[
        ['Give up', 'set_aside'],
        ['Check', 'look_over'],
    ].map(([action, does]) => ({
        kind: 'addLinkedStep',
        entity: (0, proof_names_js_1.entity)(exports.ERRANDS),
        action,
        link: (0, proof_names_js_1.relation)(`${exports.ERRANDS}_section`),
        operation: `${proof_names_js_1.N}operation.${exports.SECTIONS}_action_${does}`,
    })),
]);
const editable = (of, editableIn) => ({
    kind: 'extendLifecycle',
    entity: (0, proof_names_js_1.entity)(of),
    states: [],
    transitions: [],
    editableIn,
});
const times = (left, right) => ({
    kind: 'arithmetic',
    operator: 'multiply',
    left,
    right,
});
const figures = () => set([
    value(exports.TASKS, {
        kind: 'derived',
        fieldId: (0, proof_names_js_1.field)(`${exports.TASKS}_amount`),
        expression: {
            kind: 'round',
            operand: {
                kind: 'arithmetic',
                operator: 'add',
                left: times(own(`${exports.TASKS}_hours`), {
                    kind: 'path',
                    relationIds: [(0, proof_names_js_1.relation)(`${exports.TASKS}_parent`)],
                    fieldId: (0, proof_names_js_1.field)(`${exports.SECTIONS}_rate`),
                }),
                right: own(`${exports.TASKS}_extra`),
            },
            scale: 2,
            rounding: 'halfAwayFromZero',
        },
        absentAs: ['extra'].map((one) => ({
            fieldId: (0, proof_names_js_1.field)(`${exports.TASKS}_${one}`),
            value: '0',
        })),
    }),
    value(exports.SECTIONS, {
        kind: 'total',
        label: 'Tasks to do and done',
        relationId: (0, proof_names_js_1.relation)(`${exports.TASKS}_parent`),
        operator: 'sum',
        aggregandFieldId: (0, proof_names_js_1.field)(`${exports.TASKS}_amount`),
        stages: ['Planned', 'Done'],
    }),
    value(exports.SECTIONS, {
        kind: 'derived',
        fieldId: (0, proof_names_js_1.field)(`${exports.SECTIONS}_amount`),
        expression: { kind: 'value', label: 'Tasks to do and done' },
    }),
    // Progress: the job does not take it, and it is no money.
    value(exports.SECTIONS, {
        kind: 'total',
        label: 'Hours done',
        relationId: (0, proof_names_js_1.relation)(`${exports.TASKS}_parent`),
        operator: 'sum',
        aggregandFieldId: (0, proof_names_js_1.field)(`${exports.TASKS}_hours`),
        stages: ['Done'],
    }),
    // Money the job does not take.
    value(exports.SECTIONS, {
        kind: 'total',
        label: 'Outside cost',
        relationId: (0, proof_names_js_1.relation)(`${exports.OUTSIDE}_parent`),
        operator: 'sum',
        aggregandFieldId: (0, proof_names_js_1.field)(`${exports.OUTSIDE}_cost`),
        stages: ['Needed'],
    }),
    value(exports.SECTIONS, {
        kind: 'total',
        label: 'Materials needed',
        relationId: (0, proof_names_js_1.relation)(`${exports.MATERIALS}_parent`),
        operator: 'sum',
        aggregandFieldId: (0, proof_names_js_1.field)(`${exports.MATERIALS}_hours`),
        stages: ['Needed'],
    }),
    value(exports.JOBS, {
        kind: 'total',
        label: 'Price',
        relationId: (0, proof_names_js_1.relation)(`${exports.SECTIONS}_job`),
        operator: 'sum',
        aggregandFieldId: (0, proof_names_js_1.field)(`${exports.SECTIONS}_amount`),
        stages: ['Included', 'Seen'],
    }),
]);
/** An approval put on and taken off again leaves an action that asks a value. */
const asks = (of, action, asked) => [true, false].map((required) => ({
    kind: 'requireApproval',
    entity: (0, proof_names_js_1.entity)(of),
    action,
    ...(required ? { argumentFields: [(0, proof_names_js_1.field)(asked)] } : { required }),
}));
exports.FIGURES_SETUP = [
    { name: 'Jobs, sections and tasks with stages', draft: types },
    ...asks(exports.SECTIONS, 'Approve', `${exports.SECTIONS}_rate`).map((patch, at) => ({
        name: `An approved section gets its rate ${String(at)}`,
        draft: () => patch,
    })),
    ...asks(exports.TASKS, 'Finish with an extra', `${exports.TASKS}_extra`).map((patch, at) => ({
        name: `A task finished with an extra ${String(at)}`,
        draft: () => patch,
    })),
    {
        name: 'A section can be edited after it is included',
        draft: () => editable(exports.SECTIONS, KEPT_STAGES),
    },
    { name: 'What a task, a section and a job come to', draft: figures },
    {
        name: 'A section filled from the library',
        draft: () => ({
            kind: 'declareLineFill',
            schemaVersion: 'v6',
            recordType: (0, proof_names_js_1.entity)(exports.SECTIONS),
            lines: (0, proof_names_js_1.relation)(`${exports.MATERIALS}_parent`),
            sourceLink: (0, proof_names_js_1.relation)(`${exports.SECTIONS}_library`),
            sourceLines: (0, proof_names_js_1.relation)(`${exports.LIBRARY}_lines_parent`),
            quantity: (0, proof_names_js_1.field)(`${exports.SECTIONS}_times`),
            map: ['line_number', 'task', 'hours'].map((name) => ({
                from: (0, proof_names_js_1.field)(`${exports.LIBRARY}_lines_${name}`),
                to: (0, proof_names_js_1.field)(`${exports.MATERIALS}_${name}`),
                scaled: false,
            })),
            states: ['new', 'included'].map((one) => state(`${exports.SECTIONS}_${one}`)),
            mode: 'append',
        }),
    },
];
exports.FIGURES_RULE = {
    name: 'What was agreed stays, but for what is approved or withdrawn',
    draft: () => ({
        kind: 'declareKeptWhile',
        entity: (0, proof_names_js_1.entity)(exports.SECTIONS),
        link: (0, proof_names_js_1.relation)(`${exports.SECTIONS}_job`),
        linkedStates: ['agreed', 'closed'].map((one) => state(`${exports.JOBS}_${one}`)),
        states: KEPT_STAGES.map((one) => state(`${exports.SECTIONS}_${one.toLowerCase()}`)),
        actions: ['approve', 'withdraw'].map((one) => `${proof_names_js_1.N}transition.${exports.SECTIONS}_${one}`),
    }),
};
