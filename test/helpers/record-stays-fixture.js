"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.lineRule = exports.rule = exports.step = exports.total = exports.types = exports.states = exports.CHECK = exports.TASK = exports.JOB = exports.field = exports.relation = exports.entity = exports.NS = void 0;
/**
 * EVERY-LINKED-1: a job with tasks that link to it and checks as its lines,
 * and the rules that it closes only when all of them are done and stays so (a
 * test case only, rule 17).
 */
exports.NS = 'northstar.app';
const entity = (local) => `${exports.NS}:entity.${local}`;
exports.entity = entity;
const relation = (local) => `${exports.NS}:relation.${local}`;
exports.relation = relation;
const field = (local) => `${exports.NS}:field.${local}`;
exports.field = field;
exports.JOB = 'custom_job';
exports.TASK = 'custom_task';
exports.CHECK = `${exports.JOB}_lines`;
const states = (...labels) => labels.map((label) => ({ label }));
exports.states = states;
exports.types = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Job',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Notes', type: 'text' },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: (0, exports.entity)(exports.JOB),
            initial: 'Open',
            states: (0, exports.states)('Open', 'Closed', 'Invoiced', 'Dropped'),
            transitions: [
                { label: 'Close', from: 'Open', to: 'Closed' },
                { label: 'Invoice', from: 'Closed', to: 'Invoiced' },
                { label: 'Take back', from: 'Closed', to: 'Open' },
                { label: 'Drop', from: 'Open', to: 'Dropped' },
            ],
        },
        {
            kind: 'addLineTable',
            entity: (0, exports.entity)(exports.JOB),
            label: 'Checks',
            fields: [
                { label: 'Check', type: 'text' },
                { label: 'Minutes', type: 'decimal', scale: 0, required: true },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: (0, exports.entity)(exports.CHECK),
            initial: 'To do',
            states: (0, exports.states)('To do', 'Passed'),
            transitions: [
                { label: 'Pass', from: 'To do', to: 'Passed' },
                { label: 'Fail', from: 'Passed', to: 'To do' },
            ],
        },
        {
            kind: 'addRecordType',
            label: 'Task',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Notes', type: 'text' },
            ],
        },
        {
            kind: 'addLink',
            entity: (0, exports.entity)(exports.TASK),
            label: 'Job',
            target: (0, exports.entity)(exports.JOB),
            required: false,
        },
        {
            kind: 'declareLifecycle',
            entity: (0, exports.entity)(exports.TASK),
            initial: 'Planned',
            states: (0, exports.states)('Planned', 'Doing', 'Done'),
            transitions: [
                { label: 'Start', from: 'Planned', to: 'Doing' },
                { label: 'Finish', from: 'Doing', to: 'Done' },
                { label: 'Redo', from: 'Done', to: 'Planned' },
                { label: 'Reopen both', from: 'Done', to: 'Doing' },
            ],
        },
    ],
};
/** A total on the job, so saving a check also writes the job. */
exports.total = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, exports.entity)(exports.JOB),
    value: {
        kind: 'total',
        label: 'Minutes in all',
        relationId: (0, exports.relation)(`${exports.CHECK}_parent`),
        operator: 'sum',
        aggregandFieldId: (0, exports.field)(`${exports.CHECK}_minutes`),
    },
};
/** "Reopen both" also takes the job back; the rule comes after it. */
exports.step = {
    kind: 'addLinkedStep',
    entity: (0, exports.entity)(exports.TASK),
    action: 'Reopen both',
    link: (0, exports.relation)(`${exports.TASK}_job`),
    operation: `${exports.NS}:operation.${exports.JOB}_action_take_back`,
};
exports.rule = {
    kind: 'guardMove',
    entity: (0, exports.entity)(exports.JOB),
    action: 'Close',
    requires: {
        kind: 'linkedHereIn',
        link: (0, exports.relation)(`${exports.TASK}_job`),
        states: ['Done'],
        whenNone: 'allow',
        stays: true,
    },
};
exports.lineRule = {
    kind: 'guardMove',
    entity: (0, exports.entity)(exports.JOB),
    action: 'Close',
    requires: {
        kind: 'linesIn',
        lines: (0, exports.relation)(`${exports.CHECK}_parent`),
        field: `${exports.NS}:derived_state_field.machine.${exports.CHECK}`,
        answers: ['Passed'],
        whenNone: 'allow',
        stays: true,
    },
};
