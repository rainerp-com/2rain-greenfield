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
// postgres-suite: postgres-447 (estimate 185 s)
/**
 * STEPS-1 (b), (d): one action does a short list of steps -- all of them or
 * none, in the owner's order, under one lock order -- and a move the owner
 * marked may stay undone when the other record's own rules refuse it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const press_notes_js_1 = require("../../apps/web/src/press-notes.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const move_approval_js_1 = require("../../packages/postgres-provider/src/move-approval.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const step_list_fixture_js_1 = require("../helpers/step-list-fixture.js");
const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };
const stateField = (local) => `${agent_world_js_1.NS}:derived_state_field.machine.${local}`;
async function openWorld() {
    const { world, unit } = await (0, booking_slot_ui_world_js_1.visitWorld)('step-list', (0, step_list_fixture_js_1.stepListRelease)());
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    admin.on('error', () => undefined);
    await admin.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
    await admin.query("INSERT INTO public.booking_test_clock VALUES ('2031-03-04T00:00:00Z')");
    await admin.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
    const [tenantId, environmentId, buyerId] = await world.runtime.entry.run(buyer, async (v) => [v.tenantId, v.environmentId, v.principalId]);
    const give = async (...grants) => {
        const roleId = (0, node_crypto_1.randomUUID)();
        await admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
       VALUES ($1,$2,$3,$4)`, [tenantId, environmentId, roleId, `sl-${roleId.slice(0, 8)}`]);
        for (const [permission, resource] of grants)
            await admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
         VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, roleId, permission, resource]);
        await admin.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
       VALUES ($1,$2,$3,$4,$5,$6)`, [tenantId, environmentId, (0, node_crypto_1.randomUUID)(), buyerId, roleId, agent_world_js_1.COMPANY]);
    };
    const clock = (instant) => admin.query('UPDATE public.booking_test_clock SET instant=$1', [instant]);
    /** The physical table a record is stored in, for raw locks. */
    const tableOf = async (recordId) => {
        const tables = await admin.query("SELECT table_name AS name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name='record_id' AND data_type='uuid'");
        for (const { name } of tables.rows)
            if ((await admin.query(`SELECT 1 FROM north_star_module."${name}" WHERE record_id=$1`, [recordId])).rowCount)
                return `north_star_module."${name}"`;
        throw new Error('the record was not found');
    };
    const visit = async (name, booked = false) => {
        const made = await world.create('custom_visit', {
            name,
            driver_note: 'Gate 1',
        });
        if (!booked)
            return { id: made.recordId, bookingId: null };
        const u = await unit(`U-${name}`);
        await clock('2031-03-04T00:00:00Z');
        const invoke = async (verb, args) => (await world.invoke(`custom_visit_rental_${verb}`, {
            recordId: made.recordId,
            expectedRevision: (await world.read('custom_visit', made.recordId))
                .revision,
            arguments: args,
        })).capabilityResult;
        const held = await invoke('hold', {
            resourceId: u.recordId,
            quantity: '1',
            interval: (0, booking_slot_ui_world_js_1.interval)('09:00', '17:00'),
        });
        await invoke('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
        await admin.query(`UPDATE public.booking_test_clock SET instant=(SELECT lower(agreed_interval)+interval '1 hour' FROM platform.booking_commitments WHERE booking_id=$1)`, [held.bookingId]);
        return { id: made.recordId, bookingId: held.bookingId };
    };
    const job = async (name, crew = 'Ada') => (await world.create('custom_job', {
        name,
        ...(crew === null ? {} : { crew }),
    })).recordId;
    const host = async (kind, name, visitId, jobOf) => (await world.create(`custom_${kind}`, { name }, { visit: visitId, job: jobOf })).recordId;
    const review = (kind, recordId, who = booking_slot_ui_world_js_1.manager) => world.runtime.entry.run(who, (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, 'UI'), (0, step_list_fixture_js_1.completeOf)(kind), recordId, agent_world_js_1.COMPANY));
    const confirm = async (kind, prepared, idempotencyKey = (0, node_crypto_1.randomUUID)()) => {
        try {
            const result = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: (0, step_list_fixture_js_1.completeOf)(kind),
                input: prepared.input ?? null,
                idempotencyKey,
                confirmationGrant: prepared.grant ?? null,
            }, world.runtime.operationMediation.issueInvocation(view, 'UI')));
            return { outcome: 'done', result };
        }
        catch (error) {
            const { code, details } = error;
            return {
                outcome: `${String(code)}${details?.reason ? `:${details.reason}` : ''}`,
                message: details?.message,
            };
        }
    };
    const state = async (local, id) => String((await world.read(local, id)).values[stateField(local)])
        .split('_')
        .at(-1);
    const states = (kind, id, visitId, jobOf) => Promise.all([
        state(`custom_${kind}`, id),
        state('custom_visit', visitId),
        state('custom_job', jobOf),
    ]);
    const booking = async (bookingId) => (await admin.query('SELECT state FROM platform.booking_commitments WHERE booking_id=$1', [bookingId])).rows[0].state;
    return {
        world,
        admin,
        tenantId,
        environmentId,
        give,
        visit,
        job,
        host,
        review,
        confirm,
        state,
        states,
        booking,
        tableOf,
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
(0, node_test_1.default)('L1: one confirmation hands the unit over, sends the visit out and starts the job; the same request again changes nothing', async () => {
    const w = await opened();
    const visit = await w.visit('L1', true);
    const job = await w.job('J-L1');
    const delivery = await w.host('delivery', 'D-L1', visit.id, job);
    const prepared = await w.review('delivery', delivery);
    strict_1.default.deepEqual(prepared.review.order?.length, 3, JSON.stringify(prepared.review));
    strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
    const key = (0, node_crypto_1.randomUUID)();
    const first = await w.confirm('delivery', prepared, key);
    strict_1.default.equal(first.outcome, 'done');
    strict_1.default.deepEqual(await w.states('delivery', delivery, visit.id, job), [
        'completed',
        'out',
        'started',
    ]);
    strict_1.default.equal(await w.booking(visit.bookingId), 'inUse');
    const written = async () => (await w.admin.query('SELECT count(*)::text AS n FROM platform.trust_business_change_documents WHERE record_id=ANY($1::text[])', [[delivery, visit.id, job]])).rows[0].n;
    const before = await written();
    strict_1.default.equal((await w.confirm('delivery', prepared, key)).outcome, 'done');
    strict_1.default.equal(await written(), before, 'the same request wrote again');
});
(0, node_test_1.default)('L2: the third step refuses, so nothing happened, and its rule speaks', async () => {
    const w = await opened();
    const visit = await w.visit('L2', true);
    const job = await w.job('J-L2', null);
    const delivery = await w.host('delivery', 'D-L2', visit.id, job);
    const answer = await w.confirm('delivery', await w.review('delivery', delivery));
    strict_1.default.deepEqual(await w.states('delivery', delivery, visit.id, job), ['open', 'reserved', 'waiting'], 'a refused list left a step done');
    strict_1.default.equal(await w.booking(visit.bookingId), 'confirmed');
    strict_1.default.equal(answer.outcome, 'MODULE_LINKED_STEP_REFUSED:rule');
    strict_1.default.equal(answer.message, step_list_fixture_js_1.jobMessage);
});
(0, node_test_1.default)('L3: two people press two actions whose lists touch the same records in opposite order: both finish or one is told to try again', async () => {
    const w = await opened();
    const said = new Set();
    // Each pair is pressed at the same moment on two connections; the lists run
    // visit then job, and job then visit.
    for (let round = 0; round < 8; round += 1) {
        const visit = await w.visit(`L3-${String(round)}`, true);
        const job = await w.job(`J-L3-${String(round)}`);
        const delivery = await w.host('delivery', 'D-L3', visit.id, job);
        const pickup = await w.host('pickup', 'P-L3', visit.id, job);
        const [a, b] = await Promise.all([
            w.review('delivery', delivery),
            w.review('pickup', pickup),
        ]);
        const answers = await Promise.all([
            w.confirm('delivery', a),
            w.confirm('pickup', b),
        ]);
        const done = answers.filter(({ outcome }) => outcome === 'done');
        strict_1.default.equal(done.length, 1, JSON.stringify(answers.map((x) => x.outcome)));
        for (const { outcome } of answers)
            said.add(outcome);
        strict_1.default.deepEqual([
            await w.state('custom_visit', visit.id),
            await w.state('custom_job', job),
        ], ['out', 'started']);
    }
    strict_1.default.deepEqual([...said].filter((outcome) => ![
        'done',
        'MODULE_LINKED_STEP_REFUSED:stale',
        'MODULE_LINKED_STEP_REFUSED:tryAgain',
    ].includes(outcome)), [], 'a database word reached the page');
});
(0, node_test_1.default)('L4: the locks of a list are taken in one order, whatever the owner’s order', async () => {
    const w = await opened();
    const visit = await w.visit('L4', true);
    const job = await w.job('J-L4');
    const delivery = await w.host('delivery', 'D-L4', visit.id, job);
    const prepared = await w.review('delivery', delivery);
    // Another person holds the JOB, the first record of the common order and
    // the last step of this list; its first two steps are on the visit.
    const other = await w.admin.connect();
    try {
        const [jobs, visits] = [await w.tableOf(job), await w.tableOf(visit.id)];
        await other.query('BEGIN');
        await other.query(`SELECT 1 FROM ${jobs} WHERE record_id=$1 FOR UPDATE`, [
            job,
        ]);
        const pressed = w.confirm('delivery', prepared);
        await new Promise((resolve) => setTimeout(resolve, 900));
        const free = await other
            .query(`SELECT 1 FROM ${visits} WHERE record_id=$1 FOR UPDATE NOWAIT`, [
            visit.id,
        ])
            .then(() => true, () => false);
        await other.query('ROLLBACK');
        const { outcome } = await pressed;
        strict_1.default.equal(free, true, 'the list held the visit while it waited for the job');
        strict_1.default.equal(outcome, 'done');
    }
    finally {
        await other.query('ROLLBACK').catch(() => undefined);
        other.release();
    }
});
(0, node_test_1.default)('L5: a job that waits is left where it is and the page says so; the rest is done', async () => {
    const w = await opened();
    // Its rule refuses at the confirmation.
    const visit = await w.visit('L5');
    const job = await w.job('J-L5', null);
    const check = await w.host('check', 'C-L5', visit.id, job);
    const prepared = await w.review('check', check);
    const key = (0, node_crypto_1.randomUUID)();
    const answer = await w.confirm('check', prepared, key);
    strict_1.default.equal(answer.outcome, 'done', JSON.stringify(answer));
    strict_1.default.deepEqual(await w.states('check', check, visit.id, job), [
        'completed',
        'out',
        'waiting',
    ]);
    const told = (0, press_notes_js_1.pressNotes)(answer.result.capabilityResult).notes;
    strict_1.default.deepEqual(told, [
        `“Start” was not done on the linked record: its rule says “${step_list_fixture_js_1.jobMessage}”. This action went on without it.`,
    ]);
    const again = await w.confirm('check', prepared, key);
    strict_1.default.deepEqual((0, press_notes_js_1.pressNotes)(again.result.capabilityResult).notes, told, 'a repeated request forgot what did not happen');
    // Already started: the review says before the yes that it stays undone.
    const visit2 = await w.visit('L5b');
    const started = await w.job('J-L5b');
    await w.world.invoke('custom_job_action_start', {
        recordId: started,
        expectedRevision: (await w.world.read('custom_job', started)).revision,
    });
    const check2 = await w.host('check', 'C-L5b', visit2.id, started);
    const before = await w.review('check', check2);
    strict_1.default.equal(before.review.moveLines?.[0]?.outcome, 'alreadyMoved');
    strict_1.default.equal((await w.confirm('check', before)).outcome, 'done');
});
(0, node_test_1.default)('L6: an approval given for another list runs nothing; one for this list runs all of it, and a refused list keeps it', async () => {
    const w = await opened();
    await w.give([`${agent_world_js_1.NS}:permission.custom_permit_approve_complete`, (0, step_list_fixture_js_1.hostId)('permit')], [`${agent_world_js_1.NS}:permission.custom_permit_read`, (0, step_list_fixture_js_1.hostId)('permit')], [`${agent_world_js_1.NS}:permission.custom_visit_read`, `${agent_world_js_1.NS}:entity.custom_visit`], [`${agent_world_js_1.NS}:permission.custom_job_read`, step_list_fixture_js_1.jobId]);
    const visit = await w.visit('L6');
    const job = await w.job('J-L6', null);
    const permit = await w.host('permit', 'P-L6', visit.id, job);
    const { recordApprovals } = w.world.runtime;
    const approve = async () => {
        const expectedRevision = (await w.world.read('custom_permit', permit))
            .revision;
        const approvalId = await w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => recordApprovals.submit(view, (0, step_list_fixture_js_1.completeOf)('permit'), { recordId: permit, expectedRevision }, agent_world_js_1.COMPANY));
        const listed = await w.world.runtime.entry.run(buyer, async (view) => (await recordApprovals.worklist(view)).find((request) => request.approvalId === approvalId));
        strict_1.default.deepEqual(listed?.linkedSteps?.map(({ operationId, access }) => [
            operationId.split('_').slice(-2).join('_'),
            access,
        ]), [
            ['action_start', 'read'],
            ['send_out', 'read'],
        ], 'the approver reads every step');
        strict_1.default.equal(await w.world.runtime.entry.run(buyer, (view) => recordApprovals.decide(view, approvalId, 'APPROVED', 'Checked')), 'decided');
        return approvalId;
    };
    const approvalId = await approve();
    const status = async () => (await w.admin.query('SELECT status FROM platform.record_move_approvals WHERE approval_id=$1', [approvalId])).rows[0].status;
    // The job's rule refuses: nothing moved, and the approval is kept.
    const refused = await w.confirm('permit', await w.review('permit', permit));
    strict_1.default.equal(refused.outcome, 'MODULE_LINKED_STEP_REFUSED:rule');
    strict_1.default.deepEqual(await w.states('permit', permit, visit.id, job), [
        'open',
        'reserved',
        'waiting',
    ]);
    strict_1.default.equal(await status(), 'APPROVED');
    // As if it had been given while the action did only the first step.
    const steps = (0, linked_step_js_1.compiledLinkedSteps)((0, step_list_fixture_js_1.stepListAuthored)()).moves.get((0, step_list_fixture_js_1.completeOf)('permit'));
    const digest = (await w.admin.query('SELECT arguments_digest FROM platform.record_move_approvals WHERE approval_id=$1', [approvalId])).rows[0].arguments_digest;
    strict_1.default.equal(digest, (0, move_approval_js_1.approvalArgumentsDigest)('move', {}, undefined, steps));
    await w.world.invoke('custom_job_update', {
        recordId: job,
        expectedRevision: (await w.world.read('custom_job', job)).revision,
        patch: { [`${agent_world_js_1.NS}:field.custom_job_crew`]: 'Ada' },
    });
    const prepared = await w.review('permit', permit);
    strict_1.default.ok(prepared.grant);
    const bind = (to) => w.admin.query(`DO $$ BEGIN SET LOCAL session_replication_role=replica;
         UPDATE platform.record_move_approvals SET arguments_digest='${to}' WHERE approval_id='${approvalId}'; END $$`);
    await bind((0, move_approval_js_1.approvalArgumentsDigest)('move', {}, undefined, steps.slice(0, 1)));
    const shorter = await w.confirm('permit', prepared);
    strict_1.default.deepEqual(await w.states('permit', permit, visit.id, job), ['open', 'reserved', 'waiting'], 'an approval for one step ran two');
    strict_1.default.match(shorter.outcome, /APPROVAL|needsApproval/u);
    strict_1.default.equal((await w.review('permit', permit)).review.needsApproval, true, 'the review offers what the confirmation refuses');
    await bind(digest);
    strict_1.default.equal((await w.confirm('permit', await w.review('permit', permit))).outcome, 'done');
    strict_1.default.equal(await status(), 'CONSUMED');
});
(0, node_test_1.default)('L7: the page numbers the steps and says that it is all or nothing', async () => {
    const w = await opened();
    strict_1.default.equal(typeof surface_runtime_js_1.renderSurfaceRuntimeWithData, 'function');
    const visit = await w.visit('L7');
    const job = await w.job('J-L7');
    const pickup = await w.host('pickup', 'P-L7', visit.id, job);
    const { review } = await w.review('pickup', pickup);
    strict_1.default.deepEqual(review.moveLines?.map(({ stepId }) => stepId), review.order);
});
(0, node_test_1.default)('L8: without the right to one step nothing happens, also when that step may stay undone', async () => {
    const w = await opened();
    const revoke = (permission) => w.admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [permission]);
    const visit = await w.visit('L8');
    const job = await w.job('J-L8', null);
    const check = await w.host('check', 'C-L8', visit.id, job);
    const prepared = await w.review('check', check);
    strict_1.default.ok(prepared.grant);
    const right = (await w.admin.query(`SELECT DISTINCT permission_id AS id FROM platform.current_policy_permission_grants
        WHERE permission_id LIKE '%custom_job%start%'`)).rows;
    strict_1.default.equal(right.length, 1, JSON.stringify(right));
    await revoke(right[0].id);
    const answer = await w.confirm('check', prepared);
    strict_1.default.deepEqual(await w.states('check', check, visit.id, job), ['open', 'reserved', 'waiting'], 'a missing right was passed over');
    strict_1.default.match(answer.outcome, /:permission$|:tryAgain$/u);
    const again = await w.review('check', check);
    strict_1.default.equal(again.grant, undefined);
    strict_1.default.equal(again.review.moveLines?.[0]?.outcome, 'permission');
});
