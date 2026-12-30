"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stepListSteps = exports.step = exports.completeOf = exports.hostLink = exports.hostId = exports.HOSTS = exports.jobMessage = exports.jobCrew = exports.startJobOp = exports.jobId = void 0;
exports.stepListBefore = stepListBefore;
exports.stepListAuthored = stepListAuthored;
exports.stepListRelease = stepListRelease;
/**
 * STEPS-1 (b), (d): the LINKED-STEP-MOVE world with a Job (Waiting -> Started
 * "Start", Started -> Waiting "Pause", its rule needs a crew) and four record
 * types whose Complete does a list:
 *   Delivery  1. Hand over the unit on the Visit, 2. Send out the Visit, 3. Start the Job
 *   Pickup    1. Start the Job, 2. Send out the Visit (the opposite order)
 *   Check     1. Start the Job, if it can, 2. Send out the Visit
 *   Permit    as Pickup, after an approval of Complete
 * Every piece goes through the Customize members.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
const linked_move_fixture_js_1 = require("./linked-move-fixture.js");
const linked_step_fixture_js_1 = require("./linked-step-fixture.js");
const id = (local) => `northstar.app:${local}`;
exports.jobId = id('entity.custom_job');
exports.startJobOp = id('operation.custom_job_action_start');
exports.jobCrew = id('field.custom_job_crew');
exports.jobMessage = 'Name a crew before the job starts.';
exports.HOSTS = ['pickup', 'check', 'permit'];
const hostId = (host) => id(`entity.custom_${host}`);
exports.hostId = hostId;
const hostLink = (host, to) => id(`relation.custom_${host}_${to}`);
exports.hostLink = hostLink;
const completeOf = (host) => id(`operation.custom_${host}_action_complete`);
exports.completeOf = completeOf;
const open = (entity) => ({
    kind: 'declareLifecycle',
    entity,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
    transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
});
const step = (entity, link, operation, whenRefused) => ({
    kind: 'addLinkedStep',
    entity,
    action: 'Complete',
    link,
    operation,
    ...(whenRefused ? { whenRefused } : {}),
});
exports.step = step;
/** Everything but the steps. */
function stepListBefore(base = (0, linked_step_fixture_js_1.linkedStepBase)()) {
    return [
        ...(0, linked_move_fixture_js_1.linkedMoveChain)(base).before,
        {
            kind: 'addRecordType',
            label: 'Job',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text' },
                { label: 'Crew', type: 'text' },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: exports.jobId,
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
                ruleId: id('rule.custom_job_start_crew'),
                targetId: exports.jobId,
                boundOperationIds: [exports.startJobOp],
                trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: 'v6' },
                absence: { kind: 'validationThreeValued', schemaVersion: 'v6' },
                effect: 'refuse',
                existingRecords: 'grandfather',
                message: exports.jobMessage,
                fieldAnchors: [exports.jobCrew],
                predicate: {
                    schemaVersion: 'v6',
                    kind: 'required',
                    operand: {
                        schemaVersion: 'v6',
                        kind: 'field',
                        fieldId: exports.jobCrew,
                        select: 'value',
                    },
                },
            },
        },
        { kind: 'addLink', entity: linked_step_fixture_js_1.deliveryId, label: 'Job', target: exports.jobId },
        ...exports.HOSTS.flatMap((host) => [
            {
                kind: 'addRecordType',
                label: host[0].toUpperCase() + host.slice(1),
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
            },
            {
                kind: 'addLink',
                entity: (0, exports.hostId)(host),
                label: 'Visit',
                target: booking_rule_fixture_js_1.visitId,
            },
            { kind: 'addLink', entity: (0, exports.hostId)(host), label: 'Job', target: exports.jobId },
            open((0, exports.hostId)(host)),
        ]),
    ];
}
const stepListSteps = () => [
    (0, exports.step)(linked_step_fixture_js_1.deliveryId, linked_step_fixture_js_1.deliveryVisit, linked_step_fixture_js_1.handOverOp),
    (0, exports.step)(linked_step_fixture_js_1.deliveryId, linked_step_fixture_js_1.deliveryVisit, linked_move_fixture_js_1.sendOutOp),
    (0, exports.step)(linked_step_fixture_js_1.deliveryId, (0, exports.hostLink)('delivery', 'job'), exports.startJobOp),
    (0, exports.step)((0, exports.hostId)('pickup'), (0, exports.hostLink)('pickup', 'job'), exports.startJobOp),
    (0, exports.step)((0, exports.hostId)('pickup'), (0, exports.hostLink)('pickup', 'visit'), linked_move_fixture_js_1.sendOutOp),
    (0, exports.step)((0, exports.hostId)('check'), (0, exports.hostLink)('check', 'job'), exports.startJobOp, 'goOn'),
    (0, exports.step)((0, exports.hostId)('check'), (0, exports.hostLink)('check', 'visit'), linked_move_fixture_js_1.sendOutOp),
    {
        kind: 'requireApproval',
        entity: (0, exports.hostId)('permit'),
        action: 'Complete',
    },
    (0, exports.step)((0, exports.hostId)('permit'), (0, exports.hostLink)('permit', 'job'), exports.startJobOp),
    (0, exports.step)((0, exports.hostId)('permit'), (0, exports.hostLink)('permit', 'visit'), linked_move_fixture_js_1.sendOutOp),
];
exports.stepListSteps = stepListSteps;
function stepListAuthored(steps = (0, exports.stepListSteps)()) {
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const result = (0, index_js_1.applyCustomizationPatches)(base, [
        ...stepListBefore(base),
        ...steps,
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
    const authored = result.authored;
    authored.package = base.package;
    return authored;
}
let fixture;
/** The compiled release (cached per process). */
function stepListRelease() {
    if (!fixture) {
        const authored = stepListAuthored();
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
