"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-534 (estimate 227 s)
/**
 * READ-RIGHT-1: whoever approves must be able to read what they approve. A
 * Visit has lines whose edits need an approval while it is Out, and a calendar
 * that shows its bookings. The calendar's own query answers with the bookings
 * right; it is never taken for the right to read the Visit.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const approval_cards_js_1 = require("../helpers/approval-cards.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const linked_move_fixture_js_1 = require("../helpers/linked-move-fixture.js");
const read_right_fixture_js_1 = require("../helpers/read-right-fixture.js");
/** Distinctive, so no ID, digest or style on the page can hold it. */
const PROPOSED = '8300471';
const PROPOSED_SHOWN = /8300471/u;
const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
async function openWorld() {
    const { world } = await (0, booking_slot_ui_world_js_1.visitWorld)('read-right', (0, read_right_fixture_js_1.readRightRelease)());
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    admin.on('error', () => undefined);
    const [tenantId, environmentId, buyerId] = await world.runtime.entry.run(buyer, async (v) => [v.tenantId, v.environmentId, v.principalId]);
    const managerId = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (v) => v.principalId);
    const giveTo = async (principalId, ...grants) => {
        const roleId = (0, node_crypto_1.randomUUID)();
        await admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
       VALUES ($1,$2,$3,$4)`, [tenantId, environmentId, roleId, `rr-${roleId.slice(0, 8)}`]);
        for (const [permission, resource] of grants)
            await admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, roleId, permission, resource]);
        await admin.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
       VALUES ($1,$2,$3,$4,$5,$6)`, [tenantId, environmentId, (0, node_crypto_1.randomUUID)(), principalId, roleId, agent_world_js_1.COMPANY]);
        return roleId;
    };
    const takeFromAll = (permission) => admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [permission]);
    // The demo's shared roles hold both rights: from here on each person has
    // exactly what a test gives them.
    await takeFromAll(read_right_fixture_js_1.VISIT_READ);
    await takeFromAll(read_right_fixture_js_1.VISIT_BOOKINGS);
    await giveTo(managerId, [read_right_fixture_js_1.VISIT_READ, linked_move_fixture_js_1.visitId]);
    await giveTo(buyerId, [read_right_fixture_js_1.APPROVE_LINES, linked_move_fixture_js_1.visitId], [`${agent_world_js_1.NS}:permission.custom_visit_lines_update`, read_right_fixture_js_1.visitLinesId], [`${agent_world_js_1.NS}:permission.custom_visit_lines_read`, read_right_fixture_js_1.visitLinesId]);
    const approvals = world.runtime.recordApprovals;
    /** A Visit that is Out, its line of 3, and a request to make that PROPOSED. */
    const proposed = async (name) => {
        const visit = await world.create('custom_visit', {
            name,
            driver_note: 'Gate 1',
        });
        const line = await world.create('custom_visit_lines', { line_number: '1', item: 'Pump', quantity: '3' }, { parent: visit.recordId });
        await world.invoke('custom_visit_action_send_out', {
            recordId: visit.recordId,
            expectedRevision: visit.revision,
        });
        const approvalId = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => approvals.submit(view, read_right_fixture_js_1.lineUpdateOp, {
            recordId: line.recordId,
            expectedRevision: line.revision,
            patch: { [read_right_fixture_js_1.lineQuantity]: PROPOSED },
        }, agent_world_js_1.COMPANY));
        return { approvalId, lineId: line.recordId };
    };
    const worklist = (approvalId) => world.runtime.entry.run(buyer, async (view) => {
        const requests = (await approvals.worklist(view)).filter((request) => request.approvalId === approvalId);
        return {
            request: requests[0],
            ...(await (0, approval_cards_js_1.answerCard)(world.runtime, view, approvalId, agent_world_js_1.COMPANY)),
        };
    });
    const decide = (approvalId, decision) => world.runtime.entry.run(buyer, (view) => approvals.decide(view, approvalId, decision, 'Checked'));
    const status = async (approvalId) => (await admin.query('SELECT status FROM platform.record_move_approvals WHERE approval_id=$1', [approvalId])).rows[0]?.status;
    const quantity = async (lineId) => Number((await world.read('custom_visit_lines', lineId)).values[read_right_fixture_js_1.lineQuantity]);
    return {
        world,
        admin,
        buyerId: buyerId,
        giveTo,
        takeFromAll,
        proposed,
        worklist,
        decide,
        status,
        quantity,
    };
}
let shared;
const opened = () => (shared ??= openWorld());
(0, node_test_1.after)(async () => {
    if (!shared)
        return;
    const w = await shared;
    await w.admin.end();
    await w.world.close().catch(() => undefined);
});
(0, node_test_1.default)('R1: a person with the bookings right but no right to read the visit does not see the proposed change', async () => {
    const w = await opened();
    await w.giveTo(w.buyerId, [read_right_fixture_js_1.VISIT_BOOKINGS, linked_move_fixture_js_1.visitId]);
    const { approvalId } = await w.proposed('R1');
    const { request, html, approve, sendBack } = await w.worklist(approvalId);
    strict_1.default.ok(request, 'the request still waits on their list');
    strict_1.default.ok(!JSON.stringify(request).includes(PROPOSED), 'the proposed values were given to a person who may not read the visit');
    strict_1.default.doesNotMatch(html, PROPOSED_SHOWN);
    strict_1.default.equal(request.valuesHidden, true);
    strict_1.default.equal(request.readRefused, 'policy');
    // It is no row of any list: the list says how many wait, and nothing else of
    // them (`approval-answers.test.ts`), so there is no act on it either.
    strict_1.default.doesNotMatch(html, /Requested by|What was asked/u);
    strict_1.default.deepEqual([approve, sendBack], [false, false]);
});
(0, node_test_1.default)('R2: their direct request to approve it is refused, and the request waits', async () => {
    const w = await opened();
    await w.giveTo(w.buyerId, [read_right_fixture_js_1.VISIT_BOOKINGS, linked_move_fixture_js_1.visitId]);
    const { approvalId, lineId } = await w.proposed('R2');
    const outcome = await w.decide(approvalId, 'APPROVED');
    strict_1.default.equal(await w.status(approvalId), 'PENDING', 'approved by a person who may not read the visit');
    strict_1.default.equal(await w.quantity(lineId), 3);
    strict_1.default.equal(outcome, 'readRequired');
});
(0, node_test_1.default)('R3: a person who may read the visit but not its bookings sees the change and approves it', async () => {
    const w = await opened();
    await w.takeFromAll(read_right_fixture_js_1.VISIT_BOOKINGS);
    await w.giveTo(w.buyerId, [read_right_fixture_js_1.VISIT_READ, linked_move_fixture_js_1.visitId]);
    const { approvalId, lineId } = await w.proposed('R3');
    const { request, html, approve } = await w.worklist(approvalId);
    strict_1.default.equal(request?.valuesHidden, undefined);
    strict_1.default.match(html, PROPOSED_SHOWN);
    strict_1.default.equal(approve, true);
    strict_1.default.equal(await w.decide(approvalId, 'APPROVED'), 'decided');
    strict_1.default.equal(await w.quantity(lineId), Number(PROPOSED));
});
