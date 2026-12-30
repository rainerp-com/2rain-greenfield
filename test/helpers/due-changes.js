"use strict";
/**
 * SERVICE-DUE-1 test fixture (rule 17: a test case only, no business word in
 * code): a machine with plan lines ("what, how often"), jobs that do them,
 * and a small Reading record. The job and the reading both read the machine's
 * Hours. A second rule is due on the machine itself, by time only.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.dueChain = exports.engineDue = exports.checkDue = exports.serviceDue = exports.createJob = exports.plainReading = exports.jobReading = exports.DUE = exports.DUE_NS = void 0;
exports.dueTypes = dueTypes;
exports.DUE_NS = 'northstar.app';
const id = (kind, local) => `${exports.DUE_NS}:${kind}.custom_${local}`;
exports.DUE = {
    machine: id('entity', 'machine'),
    plan: id('entity', 'plan'),
    job: id('entity', 'job'),
    reading: id('entity', 'reading'),
    field: (local) => id('field', local),
    relation: (local) => id('relation', local),
    state: (local) => id('state', local),
    button: id('operation', 'plan_job_generate'),
    service: 'Service',
    yearly: 'Yearly check',
};
const type = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...fields],
});
const link = (entity, label, target) => ({
    kind: 'addLink',
    entity,
    label,
    target,
    required: false,
});
function dueTypes() {
    return [
        type('Machine', [{ label: 'Last checked', type: 'date' }]),
        type('Plan', [
            { label: 'Months', type: 'number' },
            { label: 'Every hours', type: 'decimal', scale: 1 },
            { label: 'Last done', type: 'date' },
            { label: 'Last hours', type: 'decimal', scale: 1 },
        ]),
        type('Job', [
            { label: 'Done on', type: 'date' },
            { label: 'Hours', type: 'decimal', scale: 1 },
            { label: 'Reason', type: 'text' },
            { label: 'New meter', type: 'yesNo' },
        ]),
        type('Reading', [
            { label: 'Read on', type: 'date' },
            { label: 'Hours', type: 'decimal', scale: 1 },
            { label: 'Reason', type: 'text' },
            { label: 'New meter', type: 'yesNo' },
        ]),
        link(exports.DUE.plan, 'Machine', exports.DUE.machine),
        link(exports.DUE.job, 'Plan', exports.DUE.plan),
        link(exports.DUE.job, 'Machine', exports.DUE.machine),
        link(exports.DUE.reading, 'Machine', exports.DUE.machine),
        {
            kind: 'declareLifecycle',
            entity: exports.DUE.job,
            initial: 'Open',
            states: [
                { label: 'Open' },
                { label: 'Working' },
                { label: 'Done', role: 'success' },
                { label: 'Cancelled' },
            ],
            transitions: [
                { label: 'Start', from: 'Open', to: 'Working' },
                { label: 'Finish', from: 'Working', to: 'Done' },
                { label: 'Cancel', from: 'Open', to: 'Cancelled' },
            ],
        },
    ];
}
const jobReading = () => ({
    kind: 'addMeterReading',
    entity: exports.DUE.job,
    meter: 'Hours',
    link: exports.DUE.relation('job_machine'),
    dayField: exports.DUE.field('job_done_on'),
    readingField: exports.DUE.field('job_hours'),
    reasonField: exports.DUE.field('job_reason'),
    newMeterField: exports.DUE.field('job_new_meter'),
});
exports.jobReading = jobReading;
const plainReading = () => ({
    kind: 'addMeterReading',
    entity: exports.DUE.reading,
    meter: 'Hours',
    link: exports.DUE.relation('reading_machine'),
    dayField: exports.DUE.field('reading_read_on'),
    readingField: exports.DUE.field('reading_hours'),
    reasonField: exports.DUE.field('reading_reason'),
    newMeterField: exports.DUE.field('reading_new_meter'),
});
exports.plainReading = plainReading;
const createJob = (repeat = 'eachPress') => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Create job',
    source: exports.DUE.plan,
    target: {
        kind: 'create',
        entity: exports.DUE.job,
        backLink: exports.DUE.relation('job_plan'),
        header: [
            { from: exports.DUE.field('plan_name'), to: exports.DUE.field('job_name') },
            { from: exports.DUE.relation('plan_machine'), to: exports.DUE.relation('job_machine') },
        ],
        repeat,
    },
});
exports.createJob = createJob;
/** Every so many hours or months, as each plan line says. */
const serviceDue = (extra = {}) => ({
    kind: 'declareDue',
    entity: exports.DUE.plan,
    followUp: exports.DUE.relation('job_plan'),
    label: exports.DUE.service,
    about: exports.DUE.relation('plan_machine'),
    everyField: exports.DUE.field('plan_months'),
    unit: 'month',
    soonDays: '14',
    meter: 'Hours',
    useField: exports.DUE.field('plan_every_hours'),
    useSoon: '25',
    doneStates: [exports.DUE.state('job_done')],
    doneDay: exports.DUE.field('job_done_on'),
    startDay: exports.DUE.field('plan_last_done'),
    startReading: exports.DUE.field('plan_last_hours'),
    ...extra,
});
exports.serviceDue = serviceDue;
/** A machine itself, every so many days or hours, said as numbers. */
const checkDue = () => ({
    kind: 'declareDue',
    entity: exports.DUE.machine,
    followUp: exports.DUE.relation('job_machine'),
    label: exports.DUE.yearly,
    every: '365',
    unit: 'day',
    soonDays: '30',
    meter: 'Hours',
    useAmount: '500.5',
    useSoon: '10',
    doneStates: [exports.DUE.state('job_done')],
    doneDay: exports.DUE.field('job_done_on'),
    startDay: exports.DUE.field('machine_last_checked'),
});
exports.checkDue = checkDue;
/** A machine that is due by the hours of its engine, a record of its own. */
const engineDue = () => [
    {
        kind: 'changeSet',
        patches: [
            type('Engine', []),
            type('Overhaul', [
                { label: 'Done on', type: 'date' },
                { label: 'Engine hours', type: 'decimal', scale: 1 },
                { label: 'Reason', type: 'text' },
            ]),
            link(exports.DUE.machine, 'Engine', id('entity', 'engine')),
            link(id('entity', 'overhaul'), 'Machine', exports.DUE.machine),
            link(id('entity', 'overhaul'), 'Engine', id('entity', 'engine')),
            {
                kind: 'declareLifecycle',
                entity: id('entity', 'overhaul'),
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
                transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
            },
        ],
    },
    {
        kind: 'addMeterReading',
        entity: id('entity', 'overhaul'),
        meter: 'Hours',
        link: exports.DUE.relation('overhaul_engine'),
        dayField: exports.DUE.field('overhaul_done_on'),
        readingField: exports.DUE.field('overhaul_engine_hours'),
        reasonField: exports.DUE.field('overhaul_reason'),
    },
    {
        kind: 'declareDue',
        entity: exports.DUE.machine,
        followUp: exports.DUE.relation('overhaul_machine'),
        label: 'Engine overhaul',
        about: exports.DUE.relation('machine_engine'),
        meter: 'Hours',
        useAmount: '250',
        useSoon: '25',
        doneStates: [exports.DUE.state('overhaul_done')],
        doneDay: exports.DUE.field('overhaul_done_on'),
    },
];
exports.engineDue = engineDue;
/** Types, readings, the button, then the rule; each its own change. */
const dueChain = () => [
    { kind: 'changeSet', patches: dueTypes() },
    { kind: 'changeSet', patches: [(0, exports.jobReading)(), (0, exports.plainReading)()] },
    (0, exports.createJob)(),
    (0, exports.serviceDue)(),
];
exports.dueChain = dueChain;
