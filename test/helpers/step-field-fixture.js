"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withFieldSteps = exports.fieldSteps = exports.fixed = exports.today = exports.stepOf = exports.fieldStepTypes = exports.CREW = exports.EDIT_JOB = exports.EDIT = exports.opOf = exports.fieldOf = exports.LINK = exports.JOB = exports.TICKET = void 0;
exports.optionOf = optionOf;
exports.fieldStepBefore = fieldStepBefore;
exports.fieldStepRelease = fieldStepRelease;
/**
 * STEPS-2 (a): one installed release whose actions set fields. Every piece
 * goes through the Customize members; the words are of the tests only.
 *   Ticket  Close   1. set Closed on (its own) to today, 2. set Crew of the Job
 *                   to "Night crew", 3. Start the Job. Close needs Closed on,
 *                   and Start needs a crew.
 *   Ticket  Park    set Checked (its own) to yes
 *   Ticket  Skip    1. set Outcome (its own) to "Skipped", 2. Finish the Job,
 *                   which only a started job allows
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const linked_step_fixture_js_1 = require("./linked-step-fixture.js");
const id = (kind, local) => `northstar.app:${kind}.custom_${local}`;
exports.TICKET = id('entity', 'ticket');
exports.JOB = id('entity', 'job');
exports.LINK = id('relation', 'ticket_job');
const fieldOf = (local) => id('field', local);
exports.fieldOf = fieldOf;
const opOf = (local) => id('operation', local);
exports.opOf = opOf;
exports.EDIT = (0, exports.opOf)('ticket_update');
exports.EDIT_JOB = (0, exports.opOf)('job_update');
exports.CREW = 'Night crew';
const needs = (entity, operation, field, message) => ({
    kind: 'addValidation',
    rule: {
        kind: 'validationRule',
        schemaVersion: 'v6',
        ruleId: `${operation.replace(':operation.', ':rule.')}_needs`,
        targetId: entity,
        boundOperationIds: [operation],
        trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
        absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message,
        fieldAnchors: [field],
        predicate: {
            schemaVersion: 'v6',
            kind: 'required',
            operand: {
                schemaVersion: 'v6',
                kind: 'field',
                fieldId: field,
                select: 'value',
            },
        },
    },
});
/** Everything but the steps. */
const fieldStepTypes = () => [
    {
        kind: 'addRecordType',
        label: 'Job',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Crew', type: 'text' },
            { label: 'Hours', type: 'number' },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: exports.JOB,
        initial: 'Waiting',
        states: [
            { label: 'Waiting' },
            { label: 'Started' },
            { label: 'Finished', role: 'success' },
        ],
        transitions: [
            { from: 'Waiting', to: 'Started', label: 'Start' },
            { from: 'Started', to: 'Finished', label: 'Finish' },
        ],
    },
    {
        kind: 'addRecordType',
        label: 'Ticket',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text' },
            { label: 'Closed on', type: 'date' },
            { label: 'Checked', type: 'yesNo' },
            {
                label: 'Outcome',
                type: 'choice',
                options: ['Repaired', 'Skipped'],
            },
        ],
    },
    { kind: 'addLink', entity: exports.TICKET, label: 'Job', target: exports.JOB },
    {
        kind: 'declareLifecycle',
        entity: exports.TICKET,
        initial: 'Open',
        states: [
            { label: 'Open' },
            { label: 'Closed', role: 'success' },
            { label: 'Parked' },
            { label: 'Skipped', role: 'success' },
        ],
        transitions: [
            { from: 'Open', to: 'Closed', label: 'Close' },
            { from: 'Open', to: 'Parked', label: 'Park' },
            { from: 'Open', to: 'Skipped', label: 'Skip' },
        ],
    },
    needs(exports.TICKET, (0, exports.opOf)('ticket_action_close'), (0, exports.fieldOf)('ticket_closed_on'), 'Say when it was closed.'),
    needs(exports.JOB, (0, exports.opOf)('job_action_start'), (0, exports.fieldOf)('job_crew'), 'Name a crew before the job starts.'),
];
exports.fieldStepTypes = fieldStepTypes;
const stepOf = (action, more) => ({
    kind: 'addLinkedStep',
    entity: exports.TICKET,
    action,
    ...more,
});
exports.stepOf = stepOf;
const today = (fieldId) => ({
    setField: { fieldId, value: { kind: 'today' } },
});
exports.today = today;
const fixed = (fieldId, value) => ({
    setField: { fieldId, value: { kind: 'fixed', value } },
});
exports.fixed = fixed;
/** The option of a choice, by its label. */
function optionOf(authored, fieldId, label) {
    const field = authored.fields.find((f) => f.fieldId === fieldId);
    const option = field.fieldType.options.find((one) => one.label === label);
    strict_1.default.ok(option, `${label} is no choice`);
    return option.optionId;
}
const fieldSteps = (before) => [
    // The move is added first: a field added later still runs before it.
    (0, exports.stepOf)('Close', { link: exports.LINK, operation: (0, exports.opOf)('job_action_start') }),
    (0, exports.stepOf)('Close', { operation: exports.EDIT, ...(0, exports.today)((0, exports.fieldOf)('ticket_closed_on')) }),
    (0, exports.stepOf)('Close', {
        link: exports.LINK,
        operation: exports.EDIT_JOB,
        ...(0, exports.fixed)((0, exports.fieldOf)('job_crew'), exports.CREW),
    }),
    (0, exports.stepOf)('Park', {
        operation: exports.EDIT,
        ...(0, exports.fixed)((0, exports.fieldOf)('ticket_checked'), true),
    }),
    (0, exports.stepOf)('Skip', {
        operation: exports.EDIT,
        ...(0, exports.fixed)((0, exports.fieldOf)('ticket_outcome'), optionOf(before, (0, exports.fieldOf)('ticket_outcome'), 'Skipped')),
    }),
    (0, exports.stepOf)('Skip', { link: exports.LINK, operation: (0, exports.opOf)('job_action_finish') }),
];
exports.fieldSteps = fieldSteps;
let before;
/** The authored design without a step. */
function fieldStepBefore() {
    if (before)
        return before;
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const result = (0, index_js_1.applyCustomizationPatches)(base, (0, exports.fieldStepTypes)());
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
    before = result.authored;
    before.package = base.package;
    return before;
}
/** The design with these steps, or the refusal in words. */
const withFieldSteps = (steps = (0, exports.fieldSteps)(fieldStepBefore())) => (0, index_js_1.applyCustomizationPatches)(fieldStepBefore(), steps);
exports.withFieldSteps = withFieldSteps;
let release;
function fieldStepRelease() {
    if (release)
        return release;
    const result = (0, exports.withFieldSteps)();
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
    const authored = result.authored;
    authored.package = fieldStepBefore().package;
    return (release = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, index_js_1.customPermissionBindings)(authored)));
}
