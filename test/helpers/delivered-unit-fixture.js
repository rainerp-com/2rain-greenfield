"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.deliveredUnitRelease = exports.deliveredUnitAuthored = exports.jobTypes = exports.roundCompleteOp = exports.roundId = exports.dispatchCompleteOp = exports.dispatchId = exports.pickupCompleteOp = exports.completeOp = void 0;
exports.withJobs = withJobs;
/**
 * DELIVER-UNIT-1: the stocked unit of UNIT-STOCK-1 and, on top, two record
 * types an owner makes: a Delivery whose Complete also hands the Visit's unit
 * over, and a Pickup whose Complete also takes it back. Every piece goes
 * through the Customize members; the unit's stock link is that fixture's.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
const linked_step_fixture_js_1 = require("./linked-step-fixture.js");
Object.defineProperty(exports, "completeOp", { enumerable: true, get: function () { return linked_step_fixture_js_1.completeOp; } });
Object.defineProperty(exports, "pickupCompleteOp", { enumerable: true, get: function () { return linked_step_fixture_js_1.pickupCompleteOp; } });
const unit_stock_fixture_js_1 = require("./unit-stock-fixture.js");
const deliveryPatches = () => [
    {
        kind: 'addRecordType',
        label: 'Delivery',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: linked_step_fixture_js_1.deliveryId, label: 'Visit', target: booking_rule_fixture_js_1.visitId },
    {
        kind: 'declareLifecycle',
        entity: linked_step_fixture_js_1.deliveryId,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
        transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
    },
    {
        kind: 'addLinkedStep',
        entity: linked_step_fixture_js_1.deliveryId,
        action: 'Complete',
        link: linked_step_fixture_js_1.deliveryVisit,
        operation: linked_step_fixture_js_1.handOverOp,
    },
];
/**
 * A Dispatch, on a Visit whose lines also take stock: its Complete hands the
 * unit over, prepares the slip of those lines and takes it, all in one press.
 */
exports.dispatchId = 'northstar.app:entity.custom_dispatch';
const dispatchVisit = 'northstar.app:relation.custom_dispatch_visit';
exports.dispatchCompleteOp = 'northstar.app:operation.custom_dispatch_action_complete';
const MAKE_SLIP = 'northstar.app:operation.custom_visit_lines_stock_draft_take';
const TAKE_SLIP = 'northstar.app:operation.custom_visit_lines_stock_slip_take';
const dispatchPatches = () => [
    {
        kind: 'addRecordType',
        label: 'Dispatch',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: exports.dispatchId, label: 'Visit', target: booking_rule_fixture_js_1.visitId },
    {
        kind: 'declareLifecycle',
        entity: exports.dispatchId,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
        transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
    },
    ...[
        { operation: linked_step_fixture_js_1.handOverOp },
        { operation: MAKE_SLIP },
        { operation: TAKE_SLIP, madeBy: MAKE_SLIP },
    ].map((step) => ({
        kind: 'addLinkedStep',
        entity: exports.dispatchId,
        action: 'Complete',
        link: dispatchVisit,
        ...step,
    })),
];
/** A Round, whose Complete hands over the units of two Visits. */
exports.roundId = 'northstar.app:entity.custom_round';
exports.roundCompleteOp = 'northstar.app:operation.custom_round_action_complete';
const roundPatches = () => [
    {
        kind: 'addRecordType',
        label: 'Round',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text' }],
    },
    ...['First', 'Second'].map((label) => ({
        kind: 'addLink',
        entity: exports.roundId,
        label,
        target: booking_rule_fixture_js_1.visitId,
    })),
    {
        kind: 'declareLifecycle',
        entity: exports.roundId,
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Completed', role: 'success' }],
        transitions: [{ from: 'Open', to: 'Completed', label: 'Complete' }],
    },
    ...['first', 'second'].map((link) => ({
        kind: 'addLinkedStep',
        entity: exports.roundId,
        action: 'Complete',
        link: `northstar.app:relation.custom_round_${link}`,
        operation: linked_step_fixture_js_1.handOverOp,
    })),
];
/** Both job types without their steps. */
const jobTypes = () => [
    ...deliveryPatches().slice(0, -1),
    ...(0, linked_step_fixture_js_1.pickupPatches)(),
];
exports.jobTypes = jobTypes;
/** Both jobs and their steps, on any application with that booking. */
function withJobs(app, dispatch = false) {
    const result = (0, index_js_2.applyCustomizationPatches)(app, [
        ...deliveryPatches(),
        ...(0, linked_step_fixture_js_1.pickupPatches)(),
        (0, linked_step_fixture_js_1.returnStep)(),
        ...(dispatch ? [...dispatchPatches(), ...roundPatches()] : []),
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 900));
    const authored = result.authored;
    authored.package = app.package;
    if (!dispatch)
        return authored;
    // A unit that is down cannot be booked.
    const blocked = (0, index_js_2.applyCustomizationPatches)(authored, [
        (0, index_js_2.draftResourceBlock)((0, booking_rules_js_1.bookingRuleTargets)((0, index_js_1.normalizeApplicationPackage)(authored)), booking_rule_fixture_js_1.bookingRuleDrafts.RB01),
    ]);
    strict_1.default.equal(blocked.status, 'applied', JSON.stringify(blocked));
    const whole = blocked.authored;
    whole.package = app.package;
    strict_1.default.ok(whole.operations.some((op) => op.booking?.resourceBlocks));
    return whole;
}
/** The first test release: the Visit also takes parts on its own lines, and
 * books a spare that is no stock. */
const deliveredUnitAuthored = () => withJobs((0, unit_stock_fixture_js_1.unitStockDefinition)(true, true, true), true);
exports.deliveredUnitAuthored = deliveredUnitAuthored;
const deliveredUnitRelease = () => (0, unit_stock_fixture_js_1.unitStockRelease)((0, exports.deliveredUnitAuthored)());
exports.deliveredUnitRelease = deliveredUnitRelease;
