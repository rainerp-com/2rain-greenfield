"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-498 (estimate 213 s)
/**
 * UNIT-DOWN-1 (docs/design-notes/UNIT-DOWN.md §1, slice 1): a unit put in repair
 * by a move a person confirms cannot be held or confirmed, a booking it already
 * had stays and is surfaced as a conflict, and the move out of repair makes it
 * bookable again. Built by the Customize members: the Visit -> Equipment role
 * (BOOKING-SLOT-1), then a lifecycle on Equipment, then a block on its state.
 * A replayed move never marks the unit twice.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const apply_js_1 = require("../../packages/customization/src/apply.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const stateField = (0, booking_rules_js_1.lifecycleStateField)(`${agent_world_js_1.NS}:machine.custom_equipment`);
const inRepair = `${agent_world_js_1.NS}:state.custom_equipment_in_repair`;
/** The role, then Equipment's lifecycle, then "a unit in repair cannot be booked". */
function repairRelease() {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const lifecycle = {
        kind: 'declareLifecycle',
        entity: booking_rule_fixture_js_1.equipmentId,
        initial: 'Ready',
        states: [{ label: 'Ready' }, { label: 'In repair' }],
        transitions: [
            { from: 'Ready', label: 'Send to repair', to: 'In repair' },
            { from: 'In repair', label: 'Repair done', to: 'Ready' },
        ],
    };
    const chain = [...(0, booking_rule_fixture_js_1.bookingRuleChain)(base), lifecycle];
    const before = (0, index_js_1.applyCustomizationPatches)(base, chain);
    strict_1.default.equal(before.status, 'applied');
    const block = (0, booking_rules_js_1.draftResourceBlock)((0, booking_rules_js_1.bookingRuleTargets)(before.authored), {
        kind: 'declareResourceBlock',
        resourceBlock: {
            action: 'declare',
            resourceEntity: booking_rule_fixture_js_1.equipmentId,
            fieldId: stateField,
            values: [inRepair],
        },
    });
    const result = (0, index_js_1.applyCustomizationPatches)(base, [
        ...chain,
        block,
    ]);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 600));
    const authored = result.authored;
    authored.package = base.package;
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
}
function availability(world, recordId, from, until) {
    return (0, booking_slot_ui_world_js_1.run)(world, async (view) => {
        const result = await world.runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${agent_world_js_1.NS}:query.custom_equipment_availability`,
            arguments: {
                recordId,
                [`${agent_world_js_1.NS}:parameter.custom_equipment_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                availability: { from, until },
            },
        });
        const answer = result.records[0].values[`${agent_world_js_1.NS}:metric.custom_equipment_availability`];
        return answer.resources.find((r) => r.recordId === recordId);
    });
}
(0, node_test_1.default)('a unit in repair cannot be held or confirmed, keeps and surfaces its booking, and is bookable again when the repair is done', async () => {
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('unit-down', repairRelease());
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    try {
        const u3 = await unit('U-3');
        const visit = (name) => world.create('custom_visit', { name });
        const a = await visit('Order A'), b = await visit('Order B'), c = await visit('Order C');
        // Thursday's booking on U-3, confirmed before the breakdown.
        const booked = await (0, booking_slot_ui_world_js_1.hold)(world, a, u3.recordId, '09:00', '12:00');
        await (0, booking_slot_ui_world_js_1.verb)(world, 'confirm', a.recordId, booked.bookingId, booked.revision);
        // Order C held U-3 for the afternoon and has not confirmed yet.
        const pending = await (0, booking_slot_ui_world_js_1.hold)(world, c, u3.recordId, '13:00', '15:00');
        // The workshop sends U-3 to repair: a person confirms the move. The
        // same request again (a retry with its key) is a replay, not a second move.
        const send = () => world.invoke('custom_equipment_action_send_to_repair', { recordId: u3.recordId, expectedRevision: u3.revision }, { idempotencyKey: '76000000-0000-4000-8000-000000000001' });
        await send();
        await send();
        const down = await world.read('custom_equipment', u3.recordId);
        strict_1.default.equal(down.revision, u3.revision + 1, 'the replay moved U-3 again');
        strict_1.default.equal(down.values[stateField], inRepair);
        // Hold is refused, and a retry of the refused hold is refused again.
        await strict_1.default.rejects((0, booking_slot_ui_world_js_1.hold)(world, b, u3.recordId, '16:00', '17:00'), {
            message: 'booking.resourceBlocked',
        });
        await strict_1.default.rejects((0, booking_slot_ui_world_js_1.hold)(world, b, u3.recordId, '16:00', '17:00'), {
            message: 'booking.resourceBlocked',
        });
        // Confirm of the earlier hold is refused (the 0090 trigger, hold -> confirmed).
        await strict_1.default.rejects((0, booking_slot_ui_world_js_1.verb)(world, 'confirm', c.recordId, pending.bookingId, pending.revision), { message: 'booking.resourceBlocked' });
        // The existing booking stays and reads as a conflict on the unit.
        const states = await admin.query('SELECT booking_id, state FROM platform.booking_commitments WHERE booking_id = ANY($1::uuid[]) ORDER BY booking_id', [[booked.bookingId, pending.bookingId]]);
        strict_1.default.deepEqual(Object.fromEntries(states.rows.map((r) => [r.booking_id, r.state])), { [booked.bookingId]: 'confirmed', [pending.bookingId]: 'hold' });
        strict_1.default.equal((await admin.query('SELECT 1 FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING (owner_key) WHERE o.record_id=$1', [b.recordId])).rowCount, 0, 'a refused hold left a booking');
        const surfaced = await availability(world, u3.recordId, `${booking_slot_ui_world_js_1.day}T00:00:00Z`, `${booking_slot_ui_world_js_1.day}T23:59:00Z`);
        strict_1.default.equal(surfaced.blocked, true);
        strict_1.default.equal(surfaced.conflict, true, 'the overlapping booking is not surfaced');
        // Repair done: U-3 is bookable again with no other edit.
        await world.invoke('custom_equipment_action_repair_done', {
            recordId: u3.recordId,
            expectedRevision: down.revision,
        });
        // Replaying the old "send to repair" request does not put it down again.
        await send();
        const ready = await world.read('custom_equipment', u3.recordId);
        strict_1.default.equal(ready.revision, down.revision + 1);
        strict_1.default.notEqual(ready.values[stateField], inRepair);
        const again = await (0, booking_slot_ui_world_js_1.hold)(world, b, u3.recordId, '16:00', '17:00');
        strict_1.default.equal(again.state, 'hold');
        const confirmed = await (0, booking_slot_ui_world_js_1.verb)(world, 'confirm', c.recordId, pending.bookingId, pending.revision);
        strict_1.default.equal(confirmed.capabilityResult.state, 'confirmed');
        const free = await availability(world, u3.recordId, `${booking_slot_ui_world_js_1.day}T00:00:00Z`, `${booking_slot_ui_world_js_1.day}T23:59:00Z`);
        strict_1.default.equal(free.blocked, false);
    }
    finally {
        await admin.end();
        await world.close();
    }
});
