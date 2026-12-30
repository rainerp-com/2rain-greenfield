"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.oneDoorPatches = exports.approveComplete = void 0;
exports.oneDoorRelease = oneDoorRelease;
/**
 * ONE-DOOR-1 (b): the LINKED-STEP-MOVE world where the FIRST record's action
 * needs an approval. Completing a Delivery needs one and also does Send out on
 * its Visit; completing a Pickup needs one and also hands over the unit booked
 * on its Visit. Every piece goes through the Customize members.
 */
const apply_js_1 = require("../../packages/customization/src/apply.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const linked_move_fixture_js_1 = require("./linked-move-fixture.js");
const linked_step_fixture_js_1 = require("./linked-step-fixture.js");
exports.approveComplete = {
    kind: 'requireApproval',
    entity: linked_move_fixture_js_1.deliveryId,
    action: 'Complete',
};
/** The approval of Complete put on after its step, and before it. */
const oneDoorPatches = () => [
    exports.approveComplete,
    ...(0, linked_step_fixture_js_1.pickupPatches)(),
    { ...exports.approveComplete, entity: linked_step_fixture_js_1.pickupId },
    {
        kind: 'addLinkedStep',
        entity: linked_step_fixture_js_1.pickupId,
        action: 'Complete',
        link: linked_step_fixture_js_1.pickupVisit,
        operation: linked_step_fixture_js_1.handOverOp,
    },
];
exports.oneDoorPatches = oneDoorPatches;
let fixture;
/** The compiled release (cached per process). */
function oneDoorRelease() {
    if (!fixture) {
        const authored = (0, linked_move_fixture_js_1.linkedMoveAuthored)((0, exports.oneDoorPatches)());
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
