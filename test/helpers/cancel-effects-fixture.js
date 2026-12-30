"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.linesLifecycle = exports.LINES = exports.cancellingLifecycle = exports.CANCEL_MOVE = exports.CANCEL_STATE = void 0;
exports.cancellingAuthored = cancellingAuthored;
exports.cancellingBookingRelease = cancellingBookingRelease;
exports.cancellingLinesAuthored = cancellingLinesAuthored;
exports.cancellingLinesRelease = cancellingLinesRelease;
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
const booking_states_fixture_js_1 = require("./booking-states-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const id = (local) => 'northstar.app:' + local;
const CANCEL_STATE = (s) => id('state.custom_visit_' + s);
exports.CANCEL_STATE = CANCEL_STATE;
const CANCEL_MOVE = (verb) => `custom_visit_action_${verb}`;
exports.CANCEL_MOVE = CANCEL_MOVE;
exports.cancellingLifecycle = {
    kind: 'declareLifecycle',
    entity: booking_rule_fixture_js_1.visitId,
    initial: 'Quote',
    states: ['Quote', 'Order', 'Contract', 'Dropped'].map((label) => ({
        label,
    })),
    transitions: [
        { label: 'Accept', from: 'Quote', to: 'Order' },
        { label: 'Sign', from: 'Order', to: 'Contract' },
        { label: 'Reopen', from: 'Contract', to: 'Quote' },
        { label: 'Drop', from: 'Contract', to: 'Dropped', cancels: true },
    ],
};
const appBase = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
/** The authored Visit/Equipment application with the cancelling Drop. */
function cancellingAuthored(base = appBase()) {
    return (0, booking_states_fixture_js_1.applied)(base, [...(0, booking_rule_fixture_js_1.bookingRuleChain)(base), exports.cancellingLifecycle]);
}
let fixture;
/** The released application (one compile per process). */
function cancellingBookingRelease() {
    if (!fixture) {
        const base = appBase();
        const authored = cancellingAuthored(base);
        authored.package = base.package;
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
/**
 * CANCEL-EFFECTS-1 review fixes: the same Visit with a line table "Items"
 * whose lines own a booking role of their own ("Item unit", a line table can
 * own a role: Customize offers it), and a second cancelling move, Void
 * (Order -> Voided), that needs a staff approval, so the approved request's
 * press is driven on the page. Drop stays without an approval.
 */
exports.LINES = id('entity.custom_visit_lines');
exports.linesLifecycle = {
    ...exports.cancellingLifecycle,
    states: ['Quote', 'Order', 'Contract', 'Dropped', 'Voided'].map((label) => ({
        label,
    })),
    transitions: [
        ...exports.cancellingLifecycle.transitions,
        { label: 'Void', from: 'Order', to: 'Voided', cancels: true },
    ],
};
function cancellingLinesAuthored(base = appBase()) {
    const chain = (0, booking_rule_fixture_js_1.bookingRuleChain)(base);
    const lined = [
        ...chain,
        {
            kind: 'addLineTable',
            entity: booking_rule_fixture_js_1.visitId,
            label: 'Items',
            fields: [{ label: 'Name', type: 'text' }],
        },
    ];
    const a = (0, booking_states_fixture_js_1.applied)(base, lined);
    const slot = (0, index_js_1.draftBookingSlot)((0, index_js_1.bookableResourceTargets)(a), (0, index_js_1.bookingOwnerTargets)(a), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: exports.LINES,
            resourceEntityId: id('entity.custom_equipment'),
            role: 'item_unit',
            roleLabel: 'Item unit',
        },
    }, [chain.at(-2)]);
    return (0, booking_states_fixture_js_1.applied)(base, [
        ...lined,
        slot,
        exports.linesLifecycle,
        { kind: 'requireApproval', entity: booking_rule_fixture_js_1.visitId, action: 'Void' },
    ]);
}
let linesFixture;
function cancellingLinesRelease() {
    if (!linesFixture) {
        const base = appBase();
        const authored = cancellingLinesAuthored(base);
        authored.package = base.package;
        linesFixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return linesFixture;
}
