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
// postgres-suite: postgres-473 (estimate 202 s)
/**
 * ONE-DOOR-1 (b): an action that needs an approval may also do a linked step.
 * Completing a Delivery needs an approval and sends its Visit out; completing
 * a Pickup needs one and hands over the unit booked on its Visit. What is
 * approved is the record as it is and the step; the approver reads the step
 * and must be able to read the other record; nothing moves alone.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const move_approval_js_1 = require("../../packages/postgres-provider/src/move-approval.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const approval_cards_js_1 = require("../helpers/approval-cards.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const linked_move_fixture_js_1 = require("../helpers/linked-move-fixture.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const one_door_fixture_js_1 = require("../helpers/one-door-fixture.js");
const COMPLETE = {
    custom_delivery: linked_step_fixture_js_1.completeOp,
    custom_pickup: linked_step_fixture_js_1.pickupCompleteOp,
};
const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const VISIT_READ = `${agent_world_js_1.NS}:permission.custom_visit_read`;
const stateField = (local) => `${agent_world_js_1.NS}:derived_state_field.machine.${local}`;
async function openWorld() {
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('one-door', (0, one_door_fixture_js_1.oneDoorRelease)());
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    admin.on('error', () => undefined);
    await admin.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
    await admin.query("INSERT INTO public.booking_test_clock VALUES ('2031-03-04T00:00:00Z')");
    await admin.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
    const [tenantId, environmentId, buyerId] = await world.runtime.entry.run(buyer, async (v) => [v.tenantId, v.environmentId, v.principalId]);
    const managerId = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (v) => v.principalId);
    /** Gives one person a role of their own holding these rights. */
    const giveTo = async (principalId, ...grants) => {
        const roleId = (0, node_crypto_1.randomUUID)();
        await admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
       VALUES ($1,$2,$3,$4)`, [tenantId, environmentId, roleId, `od-${roleId.slice(0, 8)}`]);
        for (const [permission, resource] of grants)
            await admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, roleId, permission, resource]);
        await admin.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
       VALUES ($1,$2,$3,$4,$5,$6)`, [tenantId, environmentId, (0, node_crypto_1.randomUUID)(), principalId, roleId, agent_world_js_1.COMPANY]);
    };
    const give = (...grants) => giveTo(buyerId, ...grants);
    // The demo's shared roles let both people read every custom record: the
    // first keeps that right through a role of their own, the second loses it.
    await admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [VISIT_READ]);
    await giveTo(managerId, [VISIT_READ, linked_move_fixture_js_1.visitId]);
    // The approver: may approve both actions and read their records. Whether
    // they may read a Visit is what O5 turns on.
    await give([`${agent_world_js_1.NS}:permission.custom_delivery_approve_complete`, linked_move_fixture_js_1.deliveryId], [`${agent_world_js_1.NS}:permission.custom_delivery_read`, linked_move_fixture_js_1.deliveryId], [`${agent_world_js_1.NS}:permission.custom_pickup_approve_complete`, linked_step_fixture_js_1.pickupId], [`${agent_world_js_1.NS}:permission.custom_pickup_read`, linked_step_fixture_js_1.pickupId]);
    const approvals = world.runtime.recordApprovals;
    const visit = async (name, note = 'Gate 1') => (await world.create('custom_visit', {
        name,
        ...(note === null ? {} : { driver_note: note }),
    })).recordId;
    const source = async (kind, name, visitRecord) => (await world.create(kind, { name }, { visit: visitRecord })).recordId;
    const ask = async (kind, recordId) => {
        const expectedRevision = (await world.read(kind, recordId)).revision;
        return world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => approvals.submit(view, COMPLETE[kind], { recordId, expectedRevision }, agent_world_js_1.COMPANY));
    };
    const decide = (approvalId, decision) => world.runtime.entry.run(buyer, (view) => approvals.decide(view, approvalId, decision, 'Checked'));
    const approve = async (kind, recordId) => {
        const approvalId = await ask(kind, recordId);
        strict_1.default.equal(await decide(approvalId, 'APPROVED'), 'decided');
        return approvalId;
    };
    /** What the second person's Record approvals page says, and its facts. */
    const worklist = (approvalId) => world.runtime.entry.run(buyer, async (view) => {
        const requests = (await approvals.worklist(view)).filter((request) => request.approvalId === approvalId);
        return {
            request: requests[0],
            ...(await (0, approval_cards_js_1.answerCard)(world.runtime, view, approvalId, agent_world_js_1.COMPANY)),
        };
    });
    const status = async (approvalId) => (await admin.query('SELECT status FROM platform.record_move_approvals WHERE approval_id=$1', [approvalId])).rows[0]?.status;
    const review = (kind, recordId) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, 'UI'), COMPLETE[kind], recordId, agent_world_js_1.COMPANY));
    /** Confirms; a refusal comes back as a value, so the records are read first. */
    const confirm = async (kind, prepared) => {
        try {
            await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: COMPLETE[kind],
                input: prepared.input ?? null,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: prepared.grant ?? null,
            }, world.runtime.operationMediation.issueInvocation(view, 'UI')));
            return 'done';
        }
        catch (error) {
            const { code, details } = error;
            return `${String(code)}${details?.reason ? `:${details.reason}` : ''}`;
        }
    };
    const states = async (kind, recordId, visitRecord) => Promise.all([
        [kind, recordId],
        ['custom_visit', visitRecord],
    ].map(async ([local, id]) => String((await world.read(local, id)).values[stateField(local)])
        .split('_')
        .at(-1)));
    return {
        world,
        unit,
        admin,
        give,
        visit,
        source,
        ask,
        decide,
        approve,
        worklist,
        status,
        review,
        confirm,
        states,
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
const D = 'custom_delivery';
const UNMOVED = ['open', 'reserved'];
const BOTH = ['completed', 'out'];
let readsVisits = false;
/** From here on the approver may read Visits. */
const letReadVisits = async (w) => {
    if (!readsVisits)
        await w.give([VISIT_READ, linked_move_fixture_js_1.visitId]);
    readsVisits = true;
};
(0, node_test_1.default)('O5: an approver who may not read the visit is told that there is one, without its name, and cannot approve; they may decline', async () => {
    const w = await opened();
    strict_1.default.equal(readsVisits, false, 'this test runs first');
    const visit = await w.visit('Secret-O5');
    const delivery = await w.source(D, 'D-O5', visit);
    strict_1.default.equal(await w.world.runtime.entry.run(buyer, (view) => (0, surface_runtime_js_1.recordDisplayName)(view, (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces, w.world.runtime, linked_move_fixture_js_1.visitId, visit, agent_world_js_1.COMPANY)), null, 'the approver may read the visit after all');
    const asked = await w.ask(D, delivery);
    const outcome = await w.decide(asked, 'APPROVED');
    strict_1.default.equal(await w.status(asked), 'PENDING', 'approved by a person who may not read the visit');
    strict_1.default.equal(outcome, 'linkedReadRequired');
    const { request, html, approve, sendBack } = await w.worklist(asked);
    strict_1.default.ok(request, 'the request is on the approver’s list');
    strict_1.default.deepEqual(request.linkedSteps, [
        {
            operationId: `${agent_world_js_1.NS}:operation.custom_visit_action_send_out`,
            targetEntityId: linked_move_fixture_js_1.visitId,
            access: 'policy',
        },
    ]);
    strict_1.default.ok(!html.includes('Secret-O5') && !html.includes(visit));
    strict_1.default.match(html, /This action also does “Send out” on a linked Visit that you may not read\./u);
    strict_1.default.match(html, /This action also changes a linked record that you may not read, so you cannot approve it\./u);
    strict_1.default.deepEqual([approve, sendBack], [false, true]);
    strict_1.default.equal(await w.decide(asked, 'DECLINED'), 'decided');
    strict_1.default.deepEqual(await w.states(D, delivery, visit), UNMOVED);
});
(0, node_test_1.default)('O1: with no approval the review gives no button; approved, one confirmation moves both and uses the approval up', async () => {
    const w = await opened();
    await letReadVisits(w);
    const visit = await w.visit('O1');
    const delivery = await w.source(D, 'D-O1', visit);
    const without = await w.review(D, delivery);
    strict_1.default.equal(without.review.needsApproval, true);
    strict_1.default.equal(without.grant, undefined);
    strict_1.default.equal(without.review.linkedSteps, undefined);
    const asked = await w.ask(D, delivery);
    const { html } = await w.worklist(asked);
    strict_1.default.match(html, /This action also does “Send out” on Visit O1, from Reserved to Out, in the same confirmation: both are done, or neither\. Your approval covers this step\./u);
    strict_1.default.equal(await w.decide(asked, 'APPROVED'), 'decided');
    // Reviewing, even twice, uses nothing up.
    strict_1.default.equal((await w.review(D, delivery)).review.needsApproval, undefined);
    const prepared = await w.review(D, delivery);
    strict_1.default.equal(await w.status(asked), 'APPROVED');
    strict_1.default.equal(await w.confirm(D, prepared), 'done');
    strict_1.default.deepEqual(await w.states(D, delivery, visit), BOTH);
    strict_1.default.equal(await w.status(asked), 'CONSUMED');
});
(0, node_test_1.default)('O2: an approval given before the step existed does not run it', async () => {
    const w = await opened();
    await letReadVisits(w);
    const visit = await w.visit('O2');
    const delivery = await w.source(D, 'D-O2', visit);
    const asked = await w.approve(D, delivery);
    const prepared = await w.review(D, delivery);
    strict_1.default.ok(prepared.grant);
    // The approval as the release before the step stored it: the same record,
    // action and answers, nothing said of a step. That release's own number
    // stops it too; here only the step can.
    const client = await w.admin.connect();
    try {
        await client.query('BEGIN');
        await client.query('SET LOCAL session_replication_role = replica');
        const changed = await client.query('UPDATE platform.record_move_approvals SET arguments_digest=$1 WHERE approval_id=$2', [(0, move_approval_js_1.approvalArgumentsDigest)('move', { recordId: delivery }), asked]);
        strict_1.default.equal(changed.rowCount, 1);
        await client.query('COMMIT');
    }
    finally {
        client.release();
    }
    const outcome = await w.confirm(D, prepared);
    strict_1.default.deepEqual(await w.states(D, delivery, visit), UNMOVED, 'an approval that says nothing of the step ran it');
    strict_1.default.equal(outcome, 'MODULE_MOVE_APPROVAL_REQUIRED');
    strict_1.default.equal(await w.status(asked), 'APPROVED');
    strict_1.default.equal((await w.review(D, delivery)).review.needsApproval, true);
});
(0, node_test_1.default)('O3: the visit refuses -> neither record moves and the approval is kept', async () => {
    const w = await opened();
    await letReadVisits(w);
    const visit = await w.visit('O3', null);
    const delivery = await w.source(D, 'D-O3', visit);
    const asked = await w.approve(D, delivery);
    const outcome = await w.confirm(D, await w.review(D, delivery));
    strict_1.default.deepEqual(await w.states(D, delivery, visit), UNMOVED, 'one half was done');
    strict_1.default.equal(await w.status(asked), 'APPROVED');
    strict_1.default.equal(outcome, 'MODULE_LINKED_STEP_REFUSED:rule');
});
(0, node_test_1.default)('O4: the delivery changed after it was approved -> the approval does not count', async () => {
    const w = await opened();
    await letReadVisits(w);
    const visit = await w.visit('O4');
    const delivery = await w.source(D, 'D-O4', visit);
    await w.approve(D, delivery);
    await w.world.invoke('custom_delivery_update', {
        recordId: delivery,
        expectedRevision: (await w.world.read(D, delivery)).revision,
        patch: { [`${agent_world_js_1.NS}:field.custom_delivery_name`]: 'D-O4 changed' },
    });
    const prepared = await w.review(D, delivery);
    strict_1.default.equal(prepared.review.needsApproval, true);
    strict_1.default.equal(prepared.grant, undefined);
});
(0, node_test_1.default)('O6: on the delivery page the person asks for the approval, reads the step, and after the yes confirms both', async () => {
    const w = await opened();
    await letReadVisits(w);
    const visit = await w.visit('O6');
    const delivery = await w.source(D, 'D-O6', visit);
    const url = `/?surface=${encodeURIComponent(`${agent_world_js_1.NS}:surface.custom_delivery_detail`)}&record=${delivery}&${encodeURIComponent(`${agent_world_js_1.NS}:parameter.custom_delivery_get_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`;
    const { queryGateway, operationGateway, operationMediation } = w.world.runtime;
    const gateways = {
        queryGateway,
        operationGateway,
        operationMediation,
        recordApprovals: w.world.runtime.recordApprovals,
    };
    const hidden = (html) => Object.fromEntries(Array.from(html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu), (m) => [m[1], m[2].replaceAll('&quot;', '"')]));
    const press = (fields) => w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, fields, gateways));
    const page = (actor) => w.world.runtime.entry.run(actor, (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url, gateways));
    const pressComplete = async () => {
        const form = Array.from((await page(booking_slot_ui_world_js_1.manager)).html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu), (m) => m[1]).find((f) => />\s*Complete\s*<\/button>/u.test(f));
        strict_1.default.ok(form, 'the delivery page offers Complete');
        const fields = hidden(form);
        const button = /<button[^>]*\bname="([^"]+)"[^>]*\bvalue="([^"]*)"[^>]*>\s*Complete\s*<\/button>/u.exec(form);
        if (button)
            fields[button[1]] = button[2];
        return press(fields);
    };
    const ask = await pressComplete();
    strict_1.default.match(ask.html, /<h1>Complete needs an approval<\/h1>/u, ask.html);
    strict_1.default.match(ask.html, /The approval also covers its linked step\. This will also move Visit O6 from Reserved to Out \(Send out\)/u);
    strict_1.default.ok(!ask.html.includes('name="confirmationGrant"'));
    const asked = await press(hidden(ask.html));
    strict_1.default.match(asked.html, /<h1>Approval asked for<\/h1>/u, asked.html);
    strict_1.default.match((await pressComplete()).html, /<h1>Complete is waiting for approval<\/h1>/u);
    // The approver reads the step on the record's own page too.
    const rail = (await page(buyer)).html;
    strict_1.default.match(rail, /This action also does “Send out” on Visit O6, from Reserved to Out/u);
    const request = (await w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => w.world.runtime.recordApprovals.history(view, {
        entityId: linked_move_fixture_js_1.deliveryId,
        recordId: delivery,
        companyId: agent_world_js_1.COMPANY,
    }))).at(-1);
    strict_1.default.equal(await w.decide(request.approvalId, 'APPROVED'), 'decided');
    const shown = await pressComplete();
    strict_1.default.match(shown.html, /This will also move Visit O6 from Reserved to Out/u);
    strict_1.default.deepEqual(await w.states(D, delivery, visit), UNMOVED);
    const done = await press(hidden(shown.html));
    strict_1.default.ok(done.statusCode < 400, done.html);
    strict_1.default.deepEqual(await w.states(D, delivery, visit), BOTH);
});
(0, node_test_1.default)('O8: with an approval too, a pickup hands over the unit booked on its visit, once', async () => {
    const w = await opened();
    await letReadVisits(w);
    const unit = await w.world.create('custom_equipment', {
        name: 'U-O8',
        status: (0, booking_rule_fixture_js_1.statusValue)('ready'),
        zone: 'East',
    });
    const visit = await w.visit('O8');
    const rental = async (verb, args) => (await w.world.invoke(`custom_visit_rental_${verb}`, {
        recordId: visit,
        expectedRevision: (await w.world.read('custom_visit', visit)).revision,
        arguments: args,
    })).capabilityResult;
    const held = await rental('hold', {
        resourceId: unit.recordId,
        quantity: '1',
        interval: (0, booking_slot_ui_world_js_1.interval)('09:00', '17:00'),
    });
    const booked = await rental('confirm', {
        bookingId: held.bookingId,
        bookingRevision: held.revision,
    });
    await w.admin.query(`UPDATE public.booking_test_clock SET instant =
       (SELECT lower(agreed_interval) + interval '1 hour'
          FROM platform.booking_commitments WHERE booking_id=$1)`, [booked.bookingId]);
    const pickup = await w.source('custom_pickup', 'P-O8', visit);
    const bookingState = async () => (await w.admin.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [booked.bookingId])).rows[0].state;
    strict_1.default.equal((await w.review('custom_pickup', pickup)).review.needsApproval, true);
    const asked = await w.approve('custom_pickup', pickup);
    const prepared = await w.review('custom_pickup', pickup);
    strict_1.default.equal(prepared.review.lines[0]?.outcome, 'handOver');
    strict_1.default.equal(await w.confirm('custom_pickup', prepared), 'done');
    strict_1.default.equal(await bookingState(), 'inUse');
    strict_1.default.equal(await w.status(asked), 'CONSUMED');
});
// Last: it takes the right away from everybody.
(0, node_test_1.default)('O7: without the right to send the visit out nothing moves, and the approval is kept', async () => {
    const w = await opened();
    await letReadVisits(w);
    const visit = await w.visit('O7');
    const delivery = await w.source(D, 'D-O7', visit);
    const asked = await w.approve(D, delivery);
    const prepared = await w.review(D, delivery);
    strict_1.default.ok(prepared.grant);
    await w.admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [`${agent_world_js_1.NS}:permission.custom_visit_action_send_out`]);
    const outcome = await w.confirm(D, prepared);
    strict_1.default.deepEqual(await w.states(D, delivery, visit), UNMOVED, 'moved without the second permission');
    strict_1.default.match(outcome, /^MODULE_LINKED_STEP_REFUSED:(?:permission|tryAgain)$/u);
    const again = await w.review(D, delivery);
    strict_1.default.equal(again.review.moveLines?.[0]?.outcome, 'permission');
    strict_1.default.equal(again.grant, undefined);
    strict_1.default.equal(await w.status(asked), 'APPROVED');
});
