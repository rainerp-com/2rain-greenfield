"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.approveSendOut = exports.visitId = exports.deliveryVisit = exports.deliveryId = exports.sendOutMessage = exports.sendOutRule = exports.driverNote = exports.moveStepId = exports.returnOrderOp = exports.sendOutOp = void 0;
exports.linkedMoveChain = linkedMoveChain;
exports.linkedMoveAuthored = linkedMoveAuthored;
exports.linkedMoveApprovalRelease = linkedMoveApprovalRelease;
exports.linkedMoveRelease = linkedMoveRelease;
/**
 * LINKED-STEP-MOVE slice 1a: the LINKED-STEP S1 world (Visit with its rental
 * role, a company-owned Delivery linked to its Visit, Delivery Open ->
 * Completed "Complete") plus a Visit lifecycle Reserved -> Out ("Send out"),
 * Out -> Returned ("Return order"), a "Driver note" on Visit and a rule bound
 * to Send out that needs it. The step: completing a Delivery also does Send
 * out on the Visit it links to. Every piece goes through the Customize
 * members.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
Object.defineProperty(exports, "visitId", { enumerable: true, get: function () { return booking_rule_fixture_js_1.visitId; } });
const linked_step_fixture_js_1 = require("./linked-step-fixture.js");
Object.defineProperty(exports, "deliveryId", { enumerable: true, get: function () { return linked_step_fixture_js_1.deliveryId; } });
Object.defineProperty(exports, "deliveryVisit", { enumerable: true, get: function () { return linked_step_fixture_js_1.deliveryVisit; } });
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const v = 'v6';
const id = (local) => `northstar.app:${local}`;
exports.sendOutOp = id('operation.custom_visit_action_send_out');
exports.returnOrderOp = id('operation.custom_visit_action_return_order');
exports.moveStepId = id('linkedstep.custom_delivery_complete.move');
exports.driverNote = id('field.custom_visit_driver_note');
exports.sendOutRule = id('rule.custom_visit_send_out_note');
exports.sendOutMessage = 'A driver note is needed to send out.';
/** LINKED-STEP-MOVE-2: Send out runs only with its own approval. */
exports.approveSendOut = {
    kind: 'requireApproval',
    entity: booking_rule_fixture_js_1.visitId,
    action: 'Send out',
};
/** The patches before the step, and the step itself. */
function linkedMoveChain(base = (0, linked_step_fixture_js_1.linkedStepBase)()) {
    const { before } = (0, linked_step_fixture_js_1.linkedStepChain)(base);
    return {
        before: [
            ...before,
            {
                kind: 'addField',
                entity: booking_rule_fixture_js_1.visitId,
                field: { label: 'Driver note', type: 'text' },
            },
            {
                kind: 'declareLifecycle',
                entity: booking_rule_fixture_js_1.visitId,
                initial: 'Reserved',
                states: [
                    { label: 'Reserved' },
                    { label: 'Out' },
                    { label: 'Returned', role: 'success' },
                ],
                transitions: [
                    { from: 'Reserved', to: 'Out', label: 'Send out' },
                    { from: 'Out', to: 'Returned', label: 'Return order' },
                ],
            },
            {
                kind: 'addValidation',
                rule: {
                    kind: 'validationRule',
                    schemaVersion: v,
                    ruleId: exports.sendOutRule,
                    targetId: booking_rule_fixture_js_1.visitId,
                    boundOperationIds: [exports.sendOutOp],
                    trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: v },
                    absence: { kind: 'validationThreeValued', schemaVersion: v },
                    effect: 'refuse',
                    existingRecords: 'grandfather',
                    message: exports.sendOutMessage,
                    fieldAnchors: [exports.driverNote],
                    predicate: {
                        schemaVersion: v,
                        kind: 'required',
                        operand: {
                            schemaVersion: v,
                            kind: 'field',
                            fieldId: exports.driverNote,
                            select: 'value',
                        },
                    },
                },
            },
        ],
        step: {
            kind: 'addLinkedStep',
            entity: linked_step_fixture_js_1.deliveryId,
            action: 'Complete',
            link: linked_step_fixture_js_1.deliveryVisit,
            operation: exports.sendOutOp,
        },
    };
}
function linkedMoveAuthored(extra = []) {
    const base = (0, linked_step_fixture_js_1.linkedStepBase)();
    const { before, step } = linkedMoveChain(base);
    const result = (0, index_js_1.applyCustomizationPatches)(base, [...before, step, ...extra]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
    const authored = result.authored;
    authored.package = base.package;
    return authored;
}
let approvedFixture;
/** The same release where Send out needs its own approval. */
function linkedMoveApprovalRelease() {
    if (!approvedFixture) {
        const authored = linkedMoveAuthored([exports.approveSendOut]);
        approvedFixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return approvedFixture;
}
let fixture;
/** The compiled release with the move step (cached per process). */
function linkedMoveRelease() {
    if (!fixture) {
        const authored = linkedMoveAuthored();
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
