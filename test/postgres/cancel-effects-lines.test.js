"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-406 (estimate 174 s)
/**
 * CANCEL-EFFECTS-1 review fixes on PostgreSQL, on a Visit whose line table
 * "Items" owns a booking role of its own ("Item unit"; Customize offers a
 * line table as a booking owner) and whose second cancelling move, Void
 * (Order -> Voided), needs a staff approval:
 * - ruling 6 / review M1.3: a line's open booking blocks Drop as the visit's
 *   own booking does (the one read, migration 0205, reads the record's lines);
 * - ruling 5 / review B2: the person pressing Drop on the record page sees
 *   the refusal's sentence, not the generic "cannot yet present" page;
 * - ruling 5: the same for the press after an approved request (Void), and
 *   the decision survives the refusal: once the booking is cancelled the
 *   same approval moves the visit.
 *
 * Controls (test/evidence/CANCEL-EFFECTS-1.expected-red.json):
 * cancel-effects-line-booking-ignored, cancel-effects-page-generic.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const cancel_effects_fixture_js_1 = require("../helpers/cancel-effects-fixture.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const STATE_FIELD = `${agent_world_js_1.NS}:derived_state_field.machine.custom_visit`;
const VOIDED = `${agent_world_js_1.NS}:state.custom_visit_voided`;
const VOID = `${agent_world_js_1.NS}:operation.custom_visit_action_void`;
const VOID_DECIDER = `${agent_world_js_1.NS}:permission.custom_visit_approve_void`;
const stateOf = async (w, recordId) => (await w.read('custom_visit', recordId)).values[STATE_FIELD];
const move = async (w, recordId, name) => {
    try {
        await w.invoke(`custom_visit_action_${name}`, {
            recordId,
            expectedRevision: (await w.read('custom_visit', recordId)).revision,
        });
        return 'succeeded';
    }
    catch (error) {
        const e = error;
        return `${String(e.code)}: ${String(e.message)}`;
    }
};
const live = (admin, recordId) => admin
    .query(`SELECT c.state FROM platform.booking_commitments c
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`, [recordId])
    .then((r) => r.rows.map((row) => row.state));
/** The record page, and a press of one of its move buttons as a form post. */
function recordPage(w, recordId) {
    const pageUrl = '/?' +
        new URLSearchParams({ surface: booking_slot_ui_world_js_1.PAGE, record: recordId, [booking_slot_ui_world_js_1.SCOPE]: agent_world_js_1.COMPANY });
    const gateways = {
        queryGateway: w.runtime.queryGateway,
        operationGateway: w.runtime.operationGateway,
        operationMediation: w.runtime.operationMediation,
    };
    const hidden = (html) => Object.fromEntries(Array.from(html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu), (m) => [m[1], m[2].replaceAll('&quot;', '"')]));
    return async (label) => {
        const page = await w.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, pageUrl, gateways));
        strict_1.default.equal(page.statusCode, 200);
        const form = Array.from(page.html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu), (m) => m[1]).find((f) => new RegExp(`>\\s*${label}\\s*</button>`, 'u').test(f));
        strict_1.default.ok(form, `the record page offers ${label}`);
        const fields = hidden(form);
        const button = new RegExp(`<button[^>]*\\bname="([^"]+)"[^>]*\\bvalue="([^"]*)"[^>]*>\\s*${label}\\s*</button>`, 'u').exec(form);
        if (button)
            fields[button[1]] = button[2];
        const press = (input) => w.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, pageUrl, input, gateways));
        let answer = await press(fields);
        // A move a person confirms: confirm, as the page asks.
        if (answer.statusCode === 200 && /name="confirm/u.test(answer.html))
            answer = await press(hidden(answer.html));
        return answer;
    };
}
const SENTENCE = (move, listed) => `<p data-move-refusal-sentence>${move} cannot go ahead while this record has an open booking: ${listed}. Cancel or return the booking first, then ${move} again. Nothing was changed.</p>`;
(0, node_test_1.default)('CANCEL-EFFECTS-1 review fixes: line bookings, the page sentence, the approved request', async (t) => {
    const { world: w, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('cancel-effects-lines', (0, cancel_effects_fixture_js_1.cancellingLinesRelease)());
    const admin = new pg_1.default.Pool({ connectionString: w.databaseUrl });
    try {
        const u1 = await unit('U-1');
        const u2 = await unit('U-2');
        const u3 = await unit('U-3');
        const at = async (name, steps) => {
            const v = await w.create('custom_visit', { name });
            for (const step of steps)
                strict_1.default.equal(await move(w, v.recordId, step), 'succeeded', step);
            return v.recordId;
        };
        await t.test("a line's open booking blocks Drop by its role's name; once cancelled, Drop goes ahead", async () => {
            const v = await w.create('custom_visit', { name: 'Visit L' });
            const line = await w.create('custom_visit_lines', { name: 'Generator', line_number: '1' }, { parent: v.recordId });
            for (const step of ['accept', 'sign'])
                strict_1.default.equal(await move(w, v.recordId, step), 'succeeded', step);
            const held = (await w.invoke('custom_visit_lines_item_unit_hold', {
                recordId: line.recordId,
                expectedRevision: (await w.read('custom_visit_lines', line.recordId)).revision,
                arguments: {
                    resourceId: u1.recordId,
                    quantity: '1',
                    interval: (0, booking_slot_ui_world_js_1.interval)('09:00', '12:00'),
                },
            })).capabilityResult;
            strict_1.default.deepEqual(await live(admin, line.recordId), ['hold']);
            strict_1.default.equal(await move(w, v.recordId, 'drop'), 'MODULE_MOVE_BOOKINGS_OPEN: Drop cannot go ahead while this record has an open booking: Item unit (held). Cancel or return the booking first, then Drop again. Nothing was changed.');
            strict_1.default.equal(await stateOf(w, v.recordId), (0, cancel_effects_fixture_js_1.CANCEL_STATE)('contract'));
            await w.invoke('custom_visit_lines_item_unit_cancel', {
                recordId: line.recordId,
                expectedRevision: (await w.read('custom_visit_lines', line.recordId))
                    .revision,
                arguments: {
                    bookingId: held.bookingId,
                    bookingRevision: held.revision,
                    reason: null,
                },
            });
            strict_1.default.equal(await move(w, v.recordId, 'drop'), 'succeeded');
            strict_1.default.equal(await stateOf(w, v.recordId), (0, cancel_effects_fixture_js_1.CANCEL_STATE)('dropped'));
        });
        await t.test('pressing Drop on the record page shows the sentence, with the code as reference', async () => {
            const v = await at('Visit P', ['accept', 'sign']);
            await (0, booking_slot_ui_world_js_1.hold)(w, await w.read('custom_visit', v), u2.recordId, '13:00', '14:00');
            const answer = await recordPage(w, v)('Drop');
            strict_1.default.equal(answer.statusCode, 422, answer.html.slice(0, 2000));
            strict_1.default.ok(answer.html.includes(SENTENCE('Drop', 'Equipment (held)')), answer.html.slice(0, 4000));
            strict_1.default.match(answer.html, /Reference: <code>MODULE_MOVE_BOOKINGS_OPEN<\/code>/u);
            strict_1.default.ok(!answer.html.includes('cannot yet present in plain language'));
            strict_1.default.equal(await stateOf(w, v), (0, cancel_effects_fixture_js_1.CANCEL_STATE)('contract'));
        });
        await t.test('the press after an approved request shows the sentence too; the approval survives and moves the visit once the booking is cancelled', async () => {
            const v = await at('Visit R', ['accept']);
            const held = await (0, booking_slot_ui_world_js_1.hold)(w, await w.read('custom_visit', v), u3.recordId, '15:00', '16:00');
            const [tenantId, environmentId, managerId] = await w.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => [view.tenantId, view.environmentId, view.principalId]);
            const contextFor = (principalId) => new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId,
                environmentId,
                principalId,
            })).enter({});
            // A second person holding the Void approval in this company.
            const approver = (0, node_crypto_1.randomUUID)();
            const roleId = (0, node_crypto_1.randomUUID)();
            await admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
           VALUES ($1, $2, $3, $4)`, [tenantId, environmentId, roleId, `ce-${roleId.slice(0, 8)}`]);
            await admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
           VALUES ($1, $2, $3, $4, $5)`, [
                tenantId,
                environmentId,
                roleId,
                VOID_DECIDER,
                `${agent_world_js_1.NS}:entity.custom_visit`,
            ]);
            await admin.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
           VALUES ($1, $2, $3, $4, $5, $6)`, [tenantId, environmentId, (0, node_crypto_1.randomUUID)(), approver, roleId, agent_world_js_1.COMPANY]);
            // The approval service runs on the unprivileged runtime login.
            const runtimeUrl = new URL(w.databaseUrl);
            runtimeUrl.username = 'north_star_runtime';
            const runtimePool = new pg_1.default.Pool({
                connectionString: runtimeUrl.toString(),
                max: 2,
            });
            try {
                const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(runtimePool);
                const asked = await w.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => approvals.request(view, await contextFor(managerId), {
                    operationId: VOID,
                    recordId: v,
                    expectedRevision: (await w.read('custom_visit', v)).revision,
                }));
                const approvalId = String(asked);
                strict_1.default.match(approvalId, /^[0-9a-f-]{36}$/u);
                strict_1.default.equal(await w.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => approvals.decide(view, await contextFor(approver), {
                    operationId: VOID,
                    recordId: v,
                    approvalId,
                    decision: 'APPROVED',
                })), 'decided');
            }
            finally {
                await runtimePool.end();
            }
            const press = recordPage(w, v);
            const refused = await press('Void');
            strict_1.default.equal(refused.statusCode, 422, refused.html.slice(0, 2000));
            strict_1.default.ok(refused.html.includes(SENTENCE('Void', 'Equipment (held)')), refused.html.slice(0, 4000));
            strict_1.default.equal(await stateOf(w, v), (0, cancel_effects_fixture_js_1.CANCEL_STATE)('order'));
            // The person cancels the booking; the same approval then voids.
            await (0, booking_slot_ui_world_js_1.verb)(w, 'cancel', v, held.bookingId, held.revision);
            const voided = await press('Void');
            strict_1.default.notEqual(voided.statusCode, 422, voided.html.slice(0, 2000));
            strict_1.default.equal(await stateOf(w, v), VOIDED);
        });
    }
    finally {
        await admin.end();
        await w.close();
    }
});
