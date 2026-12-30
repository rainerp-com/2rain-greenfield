"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.sharedJobsRelease = exports.OPENS = exports.HAS_IT = exports.LINKED_JOBS = exports.MAIN = void 0;
/**
 * OWN-NAMES-1: jobs of which a technician sees only their own (READ-SCOPE-1)
 * and that wait for other jobs. Test words only: no runtime code knows them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
const time_billing_fixture_js_1 = require("./time-billing-fixture.js");
const N = 'northstar.app:';
exports.MAIN = 'main_job';
const main = (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_${exports.MAIN}`);
const waits = (action, requires) => ({
    kind: 'guardMove',
    entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
    action,
    requires: { link: main, ...requires },
});
/** A job may belong to a main job; four actions look at the other one. */
exports.LINKED_JOBS = [
    {
        kind: 'addLink',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        label: 'Main job',
        target: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        required: false,
    },
    {
        kind: 'addLink',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        label: 'Customer',
        target: (0, role_reads_fixture_js_1.entity)('party'),
        required: false,
    },
    {
        kind: 'extendLifecycle',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        states: [{ label: 'Working' }, { label: 'Waiting' }],
        transitions: [
            { label: 'Start', from: 'Open', to: 'Working' },
            { label: 'Pause', from: 'Open', to: 'Waiting' },
        ],
    },
    waits('Finish', {
        kind: 'linkedHereIn',
        states: ['Done'],
        whenNone: 'allow',
    }),
    waits('Start', { kind: 'linkedIn', states: ['Done'] }),
    // Work under a main job is for whom that one is for.
    waits('Pause', {
        kind: 'linksAgree',
        theirs: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_customer`),
        own: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_customer`),
    }),
    // What was done stays as it was while its main job is worked on.
    {
        kind: 'declareKeptWhile',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        link: main,
        states: [`${N}state.${role_reads_fixture_js_1.JOB}_done`],
        linkedStates: [`${N}state.${role_reads_fixture_js_1.JOB}_waiting`],
        actions: [],
    },
];
const lifecycle = (type, states, moves) => ({
    kind: 'declareLifecycle',
    entity: (0, role_reads_fixture_js_1.entity)(type),
    initial: states[0],
    states: states.map((label) => ({ label })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
/** Who has it: a job that is finished has its machine. */
exports.HAS_IT = [
    lifecycle(role_reads_fixture_js_1.MACHINE, ['In the yard', 'Away'], [
        ['Hand out', 'In the yard', 'Away'],
        ['Take back', 'Away', 'In the yard'],
    ]),
    {
        kind: 'addLinkedStep',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        action: 'Finish',
        link: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_machine`),
        operation: `${N}operation.${role_reads_fixture_js_1.MACHINE}_action_hand_out`,
    },
];
/** Already opened: a visit's step opens a job. */
exports.OPENS = [
    lifecycle(role_reads_fixture_js_1.VISIT, ['Planned', 'Reported'], [['Report', 'Planned', 'Reported']]),
    {
        kind: 'addField',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT),
        field: { label: 'Value', type: 'decimal', scale: 2 },
    },
    {
        kind: 'addLink',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
        label: 'Visit',
        target: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT),
        required: false,
    },
    {
        kind: 'addLinkedStep',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT),
        action: 'Report',
        operation: `${N}operation.${role_reads_fixture_js_1.VISIT}_action_report`,
        opens: {
            entityId: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
            links: [{ relationId: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_visit`), to: 'record' }],
            header: [
                { to: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`), from: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.VISIT}_name`) },
                { to: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_value`), from: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.VISIT}_value`) },
            ],
        },
    },
];
const linkOfJobs = (label, target) => ({
    kind: 'addLink',
    entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
    label,
    target: (0, role_reads_fixture_js_1.entity)(target),
    required: false,
});
/** BATCH-287: the same jobs, of a type that all companies share; a person is
 * only warned where a job and its main job are not for the same customer. */
const sharedJobsRelease = (packageOf) => {
    const { authored, said } = (0, role_reads_fixture_js_1.shopOf)([
        {
            kind: 'addRecordType',
            label: 'Jobs',
            companyOwnership: 'tenantShared',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        linkOfJobs('Technician', 'party'),
        linkOfJobs('Main job', role_reads_fixture_js_1.JOB),
        linkOfJobs('Customer', 'party'),
        lifecycle(role_reads_fixture_js_1.JOB, ['Open', 'Waiting'], [['Pause', 'Open', 'Waiting']]),
    ], role_reads_fixture_js_1.technicianRole, {
        ...waits('Pause', {
            kind: 'linksAgree',
            theirs: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_customer`),
            own: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_customer`),
        }),
        otherwise: 'warn',
    }, role_reads_fixture_js_1.ownJobs);
    strict_1.default.equal(said, null);
    return (0, time_billing_fixture_js_1.releaseOf)({ ...authored, package: packageOf });
};
exports.sharedJobsRelease = sharedJobsRelease;
