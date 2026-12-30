"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.lineTotals = exports.lineTypes = exports.total = exports.patch = exports.JOB_ALL = exports.JOB_LINES = exports.JOB_OWN = exports.TASK_HOURS = exports.TASK_PARENT = exports.VISIT = exports.TOOL_ID = exports.TASK_ID = exports.JOB_ID = exports.CHECK = exports.TOOL = exports.TASK = exports.JOB = void 0;
exports.applied = applied;
exports.withClocks = withClocks;
exports.lineHostChain = lineHostChain;
exports.lineHostAuthored = lineHostAuthored;
exports.lineHostRelease = lineHostRelease;
/**
 * LINE-HOST-1: a compiled platform release on the first-party app plus a Job
 * whose lines are Tasks. People clock on the job and on each task, keep a
 * work log on a task and book a Tool on a task. The job adds up its own hours,
 * the hours of its tasks, and both. The task belongs to a test case only: no
 * runtime code knows these words.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const time_totals_fixture_js_1 = require("./time-totals-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const NS = 'northstar.app';
const at = (local) => `${NS}:${local}`;
exports.JOB = 'custom_job';
exports.TASK = 'custom_job_lines';
exports.TOOL = 'custom_tool';
exports.CHECK = 'custom_tool_lines';
exports.JOB_ID = at(`entity.${exports.JOB}`);
exports.TASK_ID = at(`entity.${exports.TASK}`);
exports.TOOL_ID = at(`entity.${exports.TOOL}`);
exports.VISIT = 'custom_visit';
exports.TASK_PARENT = at(`relation.${exports.TASK}_parent`);
exports.TASK_HOURS = at(`field.${exports.TASK}_actual_hours`);
exports.JOB_OWN = at(`field.${exports.JOB}_own_hours`);
exports.JOB_LINES = at(`field.${exports.JOB}_hours_on_tasks`);
exports.JOB_ALL = at(`field.${exports.JOB}_all_hours`);
const patch = (value) => index_js_1.CustomizationPatchSchema.parse(value);
exports.patch = patch;
const total = (entity, value, kind = 'total') => (0, exports.patch)({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value: { kind, ...value },
});
exports.total = total;
/** The job with its lines, and the tool a task may book. */
exports.lineTypes = [
    (0, exports.patch)({
        kind: 'addRecordType',
        label: 'Job',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }),
    (0, exports.patch)({
        kind: 'addLineTable',
        entity: exports.JOB_ID,
        label: 'Tasks',
        fields: [{ label: 'Description', type: 'text', required: true }],
    }),
    (0, exports.patch)({
        kind: 'declareLifecycle',
        entity: exports.JOB_ID,
        initial: 'Open',
        states: [
            { label: 'Open' },
            { label: 'Closed', role: 'success' },
            { label: 'Paused' },
        ],
        transitions: [
            { label: 'Close', from: 'Open', to: 'Closed' },
            { label: 'Pause', from: 'Open', to: 'Paused' },
            { label: 'Resume', from: 'Paused', to: 'Open' },
        ],
    }),
    (0, exports.patch)({
        kind: 'declareLifecycle',
        entity: exports.TASK_ID,
        initial: 'To do',
        states: [{ label: 'To do' }, { label: 'Doing', role: 'inProgress' }],
        transitions: [{ label: 'Start', from: 'To do', to: 'Doing' }],
    }),
    (0, exports.patch)({
        kind: 'addRecordType',
        label: 'Tool',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }),
    // Lines without any block: their page is the plain one.
    (0, exports.patch)({
        kind: 'addLineTable',
        entity: exports.TOOL_ID,
        label: 'Checks',
        fields: [{ label: 'What to check', type: 'text', required: true }],
    }),
];
/** Hours of the task, of the job, of the job's tasks, and both together. */
exports.lineTotals = [
    (0, exports.total)(exports.TASK_ID, {
        label: 'Actual hours',
        showOn: ['page'],
        source: { kind: 'timeEntries' },
    }),
    (0, exports.total)(exports.JOB_ID, {
        label: 'Own hours',
        showOn: ['page'],
        source: { kind: 'timeEntries' },
    }),
    (0, exports.total)(exports.JOB_ID, {
        label: 'Hours on tasks',
        showOn: ['page', 'list'],
        relationId: exports.TASK_PARENT,
        aggregandFieldId: exports.TASK_HOURS,
    }),
    (0, exports.total)(exports.JOB_ID, {
        label: 'All hours',
        showOn: ['page'],
        scale: 2,
        expression: {
            kind: 'arithmetic',
            operator: 'add',
            left: { kind: 'value', label: 'Own hours' },
            right: { kind: 'value', label: 'Hours on tasks' },
        },
    }, 'derivedTotal'),
];
function applied(base, chain) {
    const result = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
    return result.authored;
}
/** `chain` and the clocks on these types, each drafted as Customize does. */
function withClocks(base, chain, entityIds) {
    const out = [...chain];
    for (const entityId of entityIds) {
        const drafted = (0, index_js_1.draftTimeEntries)(applied(base, out), { entityId }, out);
        out.push(drafted.length === 1
            ? drafted[0]
            : { kind: 'changeSet', patches: [...drafted] });
    }
    return out;
}
function lineHostChain(base) {
    const chain = withClocks(base, exports.lineTypes, [exports.TASK_ID, exports.JOB_ID]);
    chain.push((0, index_js_1.draftWorkLog)(applied(base, chain), { entityId: exports.TASK_ID, categories: null, writers: 'permitted' }, chain), ...exports.lineTotals);
    // STEPS-1: an action of the line clocks in the person who presses it.
    chain.push((0, exports.patch)({
        kind: 'addLinkedStep',
        entity: exports.TASK_ID,
        action: 'Start',
        operation: at(`operation.${exports.TASK}_clock_in`),
    }));
    // The same over a link: a visit clocks its person in on the task it names.
    chain.push((0, exports.patch)({
        kind: 'addRecordType',
        label: 'Visit',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    }), (0, exports.patch)({
        kind: 'addLink',
        entity: at(`entity.${exports.VISIT}`),
        label: 'Task',
        target: exports.TASK_ID,
        required: false,
    }), (0, exports.patch)({
        kind: 'declareLifecycle',
        entity: at(`entity.${exports.VISIT}`),
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Under way' }],
        transitions: [{ label: 'Go', from: 'Planned', to: 'Under way' }],
    }), (0, exports.patch)({
        kind: 'addLinkedStep',
        entity: at(`entity.${exports.VISIT}`),
        action: 'Go',
        link: at(`relation.${exports.VISIT}_task`),
        operation: at(`operation.${exports.TASK}_clock_in`),
    }));
    // GREEN-TAG-1: the job pauses only when nobody is clocked in on it.
    chain.push((0, exports.patch)({
        kind: 'guardMove',
        entity: exports.JOB_ID,
        action: 'Pause',
        requires: { kind: 'clocksStopped' },
    }));
    const authored = applied(base, chain);
    const resources = (0, index_js_1.bookableResourceTargets)(authored);
    const resource = (0, index_js_1.draftBookableResource)(resources, {
        kind: 'declareBookableResource',
        bookableResource: { action: 'declare', entityId: exports.TOOL_ID },
    });
    chain.push(resource);
    chain.push((0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(authored), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: exports.TASK_ID,
            resourceEntityId: exports.TOOL_ID,
            role: 'tool',
            roleLabel: 'Tool',
            writePermission: at(`permission.${exports.TASK}_update`),
            fulfilment: 'tracked',
            maxBackdateDays: 31,
        },
    }, [resource]));
    return chain;
}
function lineHostAuthored(base = (0, time_totals_fixture_js_1.readApp)()) {
    const authored = applied(base, lineHostChain(base));
    authored.package = base.package;
    return authored;
}
let fixture;
/** The compiled release with the clocked lines. */
function lineHostRelease() {
    if (!fixture) {
        const authored = lineHostAuthored();
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
