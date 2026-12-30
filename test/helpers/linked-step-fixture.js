"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.returnStep = exports.pickupPatches = exports.returnStepId = exports.returnOp = exports.pickupCompleteOp = exports.pickupVisit = exports.pickupId = exports.linkedStepId = exports.handOverOp = exports.completeOp = exports.deliveryVisit = exports.deliveryId = void 0;
exports.linkedStepBase = linkedStepBase;
exports.linkedStepChain = linkedStepChain;
exports.linkedStepAuthored = linkedStepAuthored;
exports.linkedStepRelease = linkedStepRelease;
exports.linkedReturnAuthored = linkedReturnAuthored;
exports.linkedReturnRelease = linkedReturnRelease;
/**
 * LINKED-STEP S1: the Visit -> Equipment booking release (booking-rule
 * fixture) plus a tracked role "Rental unit" on Visit, a company-owned
 * "Delivery" record type linked to its Visit, a Delivery lifecycle Open ->
 * Completed ("Complete"), and the linked step: completing a Delivery also does
 * Hand over on the Visit's rental booking. Every piece goes through the
 * Customize members.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const id = (local) => `northstar.app:${local}`;
exports.deliveryId = id('entity.custom_delivery');
exports.deliveryVisit = id('relation.custom_delivery_visit');
exports.completeOp = id('operation.custom_delivery_action_complete');
exports.handOverOp = id('operation.custom_visit_rental_start');
exports.linkedStepId = id('linkedstep.custom_delivery_complete');
function linkedStepBase() {
    return JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
}
/** The chain before the step, and the step itself. */
function linkedStepChain(base = linkedStepBase()) {
    const chain = (0, booking_rule_fixture_js_1.bookingRuleChain)(base);
    const applied = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(applied.status, 'applied');
    const a = applied.authored;
    const slot = (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(a), (0, index_js_1.bookingOwnerTargets)(a), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: booking_rule_fixture_js_1.visitId,
            resourceEntityId: booking_rule_fixture_js_1.equipmentId,
            role: 'rental',
            roleLabel: 'Rental unit',
            fulfilment: 'tracked',
            maxBackdateDays: 1,
        },
    }, [chain.at(-2)]);
    const before = [
        ...chain,
        slot,
        {
            kind: 'addRecordType',
            label: 'Delivery',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        },
        {
            kind: 'addLink',
            entity: exports.deliveryId,
            label: 'Visit',
            target: booking_rule_fixture_js_1.visitId,
        },
        {
            kind: 'declareLifecycle',
            entity: exports.deliveryId,
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
            transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
        },
    ];
    const step = {
        kind: 'addLinkedStep',
        entity: exports.deliveryId,
        action: 'Complete',
        link: exports.deliveryVisit,
        operation: exports.handOverOp,
    };
    return { before, step };
}
function linkedStepAuthored(extra = []) {
    const base = linkedStepBase();
    const { before, step } = linkedStepChain(base);
    const result = (0, index_js_1.applyCustomizationPatches)(base, [...before, step, ...extra]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 800));
    const authored = result.authored;
    authored.package = base.package;
    return authored;
}
let fixture;
/** The compiled release with the step (cached per process). */
function linkedStepRelease() {
    if (!fixture) {
        const authored = linkedStepAuthored();
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
// ------------------------------------------------------------ S2 Return
/**
 * LINKED-STEP S2: a company-owned "Pickup" record type linked to its Visit,
 * a Pickup lifecycle Open -> Completed ("Complete"), and the second linked
 * step: completing a Pickup also does Return on the Visit's rental booking.
 * Built beside S1's Delivery (whose Complete hands over), every piece through
 * the Customize members.
 */
exports.pickupId = id('entity.custom_pickup');
exports.pickupVisit = id('relation.custom_pickup_visit');
exports.pickupCompleteOp = id('operation.custom_pickup_action_complete');
exports.returnOp = id('operation.custom_visit_rental_return');
exports.returnStepId = id('linkedstep.custom_pickup_complete');
/** The Pickup type, its link and lifecycle (before the step). */
const pickupPatches = () => [
    {
        kind: 'addRecordType',
        label: 'Pickup',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: exports.pickupId, label: 'Visit', target: booking_rule_fixture_js_1.visitId },
    {
        kind: 'declareLifecycle',
        entity: exports.pickupId,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
        transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
    },
];
exports.pickupPatches = pickupPatches;
/** The Return step, as the owner types it. */
const returnStep = () => ({
    kind: 'addLinkedStep',
    entity: exports.pickupId,
    action: 'Complete',
    link: exports.pickupVisit,
    operation: exports.returnOp,
});
exports.returnStep = returnStep;
function linkedReturnAuthored() {
    return linkedStepAuthored([...(0, exports.pickupPatches)(), (0, exports.returnStep)()]);
}
let returnFixture;
/** The compiled release with both steps (cached per process). */
function linkedReturnRelease() {
    if (!returnFixture) {
        const authored = linkedReturnAuthored();
        returnFixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return returnFixture;
}
