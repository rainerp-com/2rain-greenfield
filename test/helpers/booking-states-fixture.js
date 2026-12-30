"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.POOL = exports.POOL_SLOT = exports.TYPE_ENTITY = exports.openAgain = exports.limitTo = exports.lifecycle = exports.MOVE = exports.STATE = exports.SLOT = void 0;
exports.applied = applied;
exports.statesFixture = statesFixture;
exports.bookingStatesRelease = bookingStatesRelease;
exports.bookingStatesKindsRelease = bookingStatesKindsRelease;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const booking_rule_fixture_js_1 = require("./booking-rule-fixture.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const id = (local) => 'northstar.app:' + local;
exports.SLOT = id('slot.custom_visit_equipment');
const STATE = (s) => id('state.custom_visit_' + s);
exports.STATE = STATE;
const MOVE = (verb) => `custom_visit_action_${verb}`;
exports.MOVE = MOVE;
exports.lifecycle = {
    kind: 'declareLifecycle',
    entity: booking_rule_fixture_js_1.visitId,
    initial: 'Quote',
    states: ['Quote', 'Order', 'Contract'].map((label) => ({ label })),
    transitions: [
        ['Accept', 'Quote', 'Order'],
        ['Sign', 'Order', 'Contract'],
        ['Reopen', 'Contract', 'Quote'],
    ].map(([label, from, to]) => ({ label, from, to })),
};
function applied(base, chain) {
    const result = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result.status === 'applied' ? null : result).slice(0, 600));
    return result.authored;
}
const limitTo = (authored, states) => (0, index_js_1.draftBookingStates)((0, index_js_1.bookingStatesTargets)(authored), {
    kind: 'limitBookingStates',
    bookingStates: { action: 'limit', slotId: exports.SLOT, states: [...states] },
});
exports.limitTo = limitTo;
const openAgain = (authored) => (0, index_js_1.draftBookingStates)((0, index_js_1.bookingStatesTargets)(authored), {
    kind: 'limitBookingStates',
    bookingStates: { action: 'open', slotId: exports.SLOT },
});
exports.openAgain = openAgain;
/** The role and the lifecycle; then the limit to Contract. */
function statesFixture(base) {
    const chain = [...(0, booking_rule_fixture_js_1.bookingRuleChain)(base), exports.lifecycle];
    const typed = applied(base, chain);
    const [limit] = (0, exports.limitTo)(typed, ['Contract']);
    return { chain, typed, limit: limit };
}
const appBase = () => JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
let fixture;
/** The released Visit/Equipment application with the Contract-only limit. */
function bookingStatesRelease() {
    if (!fixture) {
        const base = appBase();
        const { chain, limit } = statesFixture(base);
        const authored = applied(base, [...chain, limit]);
        authored.package = base.package;
        fixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return fixture;
}
/**
 * Fix round 1: a class role and a pool role on the same Visit, each limited to
 * Contract like the unit role. The class (Equipment type, members Equipment)
 * is declared through Customize; Customize declares no pool role yet, so the
 * pool role's Hold, Confirm and Cancel are authored as dispatch-definition.ts
 * authors one (the unit role's commands, kind pool, their own slot).
 */
exports.TYPE_ENTITY = id('entity.custom_equipment_type');
exports.POOL_SLOT = id('slot.custom_visit_equipment_pool');
const POOL = (verb) => `custom_visit_equipment_pool_${verb}`;
exports.POOL = POOL;
function withPoolRole(authored) {
    const operations = authored.operations;
    for (const verb of ['hold', 'confirm', 'cancel']) {
        const unit = operations.find((o) => o.booking?.slotId === exports.SLOT &&
            o.booking.operation === verb);
        operations.push({
            ...structuredClone(unit),
            operationId: id('operation.' + (0, exports.POOL)(verb)),
            label: { hold: 'Hold', confirm: 'Confirm', cancel: 'Cancel' }[verb] +
                ' Equipment pool',
            booking: {
                ...structuredClone(unit.booking),
                kind: 'pool',
                slotId: exports.POOL_SLOT,
                slotRevision: id('revision.custom_visit_equipment_pool'),
                declarationRevision: id('revision.custom_equipment_pool'),
            },
        });
    }
    return authored;
}
let kindsFixture;
/** The released Visit with the class and pool roles, both limited to Contract. */
function bookingStatesKindsRelease() {
    if (!kindsFixture) {
        const base = appBase();
        const { chain } = statesFixture(base);
        const typeRecord = {
            kind: 'addRecordType',
            label: 'Equipment type',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        };
        const typed = applied(base, [...chain, typeRecord]);
        const cls = (0, index_js_1.draftBookingClass)((0, index_js_1.customizationTargets)(typed).bookingClasses, {
            kind: 'declareBookingClass',
            bookingClass: {
                action: 'declare',
                resource: { entityId: exports.TYPE_ENTITY },
                member: { entityId: booking_rule_fixture_js_1.equipmentId },
                owner: { entityId: booking_rule_fixture_js_1.visitId },
            },
        });
        const classed = withPoolRole(applied(base, [...chain, typeRecord, cls]));
        const targets = (0, index_js_1.bookingStatesTargets)(classed).filter((t) => t.slotId !== exports.SLOT);
        strict_1.default.deepEqual(targets.map((t) => t.roleLabel).sort(), [
            'Equipment pool',
            'Equipment type',
        ]);
        let authored = classed;
        for (const t of targets) {
            const [limit] = (0, index_js_1.draftBookingStates)(targets, {
                kind: 'limitBookingStates',
                bookingStates: {
                    action: 'limit',
                    slotId: t.slotId,
                    states: ['Contract'],
                },
            });
            const result = (0, index_js_1.applyCustomizationPatches)(authored, [limit]);
            strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
            authored = result.authored;
        }
        authored.package = base.package;
        kindsFixture = (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
    }
    return kindsFixture;
}
