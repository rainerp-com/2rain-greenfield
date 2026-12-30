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
// postgres-suite: postgres-329 (estimate 348 s)
/**
 * LINKED-STEP S2 (docs/design-notes/LINKED-STEP.md §11 S2, §12 T19, rulings
 * Q8, R1-R4): completing a Pickup, confirmed by a person, also does Return on
 * the booking of the Visit it links to -- one confirmation, one transaction,
 * the existing issuer attest and the existing booking_apply match. Return is
 * the second linkable operation on the same member; no quantity is sent, so
 * the engine returns what is out, at the confirmation moment.
 *
 * The last case proves billing reads a Return made through the linked step
 * exactly as it reads the booking's own Return (BILLING-BINDINGS-1B2): the
 * bill stops at that time.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const billing_drafts_fixture_js_1 = require("../helpers/billing-drafts-fixture.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const key = (n) => `76000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function openWorld(name) {
    const opened = await (0, booking_slot_ui_world_js_1.visitWorld)(name, (0, linked_step_fixture_js_1.linkedReturnRelease)());
    const admin = new pg_1.default.Pool({ connectionString: opened.world.databaseUrl });
    admin.on('error', () => undefined);
    // The booking engine's clock (booking_now), moved by each scene.
    await admin.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
    await admin.query("INSERT INTO public.booking_test_clock VALUES ('2031-03-04T00:00:00Z')");
    await admin.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
    return { ...opened, admin };
}
let shared;
(0, node_test_1.after)(async () => {
    if (!shared)
        return;
    const w = await shared;
    await w.admin.end();
    await w.world.close().catch(() => undefined);
});
let scenes = 0;
/** A visit whose unit is held, confirmed and (unless `out` is false) handed
 * over by hand; a pickup linked to it. */
async function scene(name, out) {
    const { world, unit, admin } = await (shared ??= openWorld('linked-return'));
    scenes += 1;
    await admin.query('UPDATE public.booking_test_clock SET instant=$1', [
        '2031-03-04T00:00:00Z',
    ]);
    const u = await unit(`R-${String(scenes)}`);
    const visit = await world.create('custom_visit', { name: `Order ${name}` });
    const invoke = async (verb, args) => (await world.invoke(`custom_visit_rental_${verb}`, {
        recordId: visit.recordId,
        expectedRevision: (await world.read('custom_visit', visit.recordId))
            .revision,
        arguments: args,
    })).capabilityResult;
    let held = null;
    if (out !== 'none') {
        held = await invoke('hold', {
            resourceId: u.recordId,
            quantity: '1',
            interval: (0, booking_slot_ui_world_js_1.interval)('09:00', '17:00'),
        });
        held = await invoke('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
    }
    const agreed = held
        ? (await admin.query('SELECT lower(agreed_interval) FROM platform.booking_commitments WHERE booking_id=$1', [held.bookingId])).rows[0].lower
        : new Date('2031-03-04T09:00:00Z');
    const clock = (minutesFromStart) => admin.query('UPDATE public.booking_test_clock SET instant=$1', [
        new Date(agreed.getTime() + minutesFromStart * 60_000),
    ]);
    const bookingRow = async () => held
        ? (await admin.query('SELECT state, revision, out_quantity::text, lower(agreed_interval) AS start FROM platform.booking_commitments WHERE booking_id=$1', [held.bookingId])).rows[0]
        : null;
    await clock(30);
    if (out === 'out')
        held = await invoke('start', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
            effectiveAt: null,
            reason: null,
        });
    await clock(240);
    const pickup = await world.create('custom_pickup', { name: 'P-1' }, { visit: visit.recordId });
    const review = (channel = 'UI') => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, channel), linked_step_fixture_js_1.pickupCompleteOp, pickup.recordId, agent_world_js_1.COMPANY));
    const confirm = (prepared, idempotencyKey = (0, node_crypto_1.randomUUID)()) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: linked_step_fixture_js_1.pickupCompleteOp,
        input: prepared.input ?? null,
        idempotencyKey,
        confirmationGrant: prepared.grant ?? null,
    }, world.runtime.operationMediation.issueInvocation(view, 'UI')));
    const pickupRevision = async () => (await world.read('custom_pickup', pickup.recordId)).revision;
    const runs = async () => (await admin.query('SELECT outcome, booking_request_key, handed_over_by, handed_over_at, human_id FROM platform.linked_step_runs WHERE b_record=$1 ORDER BY created_at', [visit.recordId])).rows;
    const returns = async () => held
        ? Number((await admin.query("SELECT count(*)::text AS n FROM platform.booking_history WHERE booking_id=$1 AND after_fact->>'state'='returned' AND before_fact->>'state'='inUse'", [held.bookingId])).rows[0].n)
        : 0;
    const manualReturn = async () => {
        const row = (await bookingRow());
        return invoke('return', {
            bookingId: held.bookingId,
            bookingRevision: row.revision,
            reason: null,
        });
    };
    const now = async () => (await admin.query('SELECT instant FROM public.booking_test_clock')).rows[0].instant;
    return {
        world,
        admin,
        unit: u,
        held: () => held,
        visit,
        pickup,
        invoke,
        review,
        confirm,
        clock,
        bookingRow,
        pickupRevision,
        runs,
        returns,
        manualReturn,
        now,
    };
}
async function within(name, out, body) {
    const s = await scene(name, out);
    try {
        await body(s);
    }
    catch (error) {
        console.log(`LINKED-RETURN-FAIL ${name}`, error);
        throw error;
    }
}
const refusedWith = (reason) => (error) => {
    strict_1.default.equal(error.code, 'MODULE_LINKED_STEP_REFUSED', String(error));
    strict_1.default.equal(error.details?.reason, reason, String(error));
    return true;
};
(0, node_test_1.default)('T19: one confirmation completes the pickup and returns the unit, at the confirmation moment, all of it; both records are audited; the start stays put', async () => {
    await within('return-t19', 'out', async (s) => {
        const prepared = await s.review();
        const line = prepared.review.lines[0];
        strict_1.default.equal(line.outcome, 'return');
        strict_1.default.equal(line.operation, 'return');
        strict_1.default.ok(prepared.grant, 'a reviewed Return had no grant');
        strict_1.default.ok(prepared.grant.length < 4096);
        const before = await s.pickupRevision();
        const result = await s.confirm(prepared, key(1));
        strict_1.default.equal(result.outcome, 'succeeded');
        strict_1.default.equal(await s.pickupRevision(), before + 1);
        // "Test it yourself": the unit shows Returned, nothing is left out.
        const row = (await s.bookingRow());
        strict_1.default.equal(row.state, 'returned');
        strict_1.default.equal(row.out_quantity, null, 'a part of the unit was left out');
        strict_1.default.equal(await s.returns(), 1);
        // Q8 / P5: no quantity and no time were sent; the engine recorded its own
        // confirmation instant, so possession (and the bill) ends then.
        const hist = (await s.admin.query("SELECT effective_at FROM platform.booking_history WHERE booking_id=$1 AND after_fact->>'state'='returned'", [s.held().bookingId])).rows[0];
        strict_1.default.equal(hist.effective_at.getTime(), (await s.now()).getTime(), 'the return was not recorded at the confirmation moment');
        const legs = (await s.admin.query("SELECT DISTINCT ON (evidence_id) effective_end AS end FROM platform.booking_use_revisions WHERE booking_id=$1 AND evidence_kind='use' AND NOT voided ORDER BY evidence_id, revision DESC", [s.held().bookingId])).rows;
        strict_1.default.ok(legs.length > 0);
        for (const leg of legs)
            strict_1.default.equal(leg.end?.getTime(), (await s.now()).getTime(), 'the use leg did not close at the confirmation moment');
        const runs = await s.runs();
        strict_1.default.equal(runs.length, 1, 'the linked step wrote no audit join row');
        strict_1.default.equal(runs[0].outcome, 'returned');
        strict_1.default.ok(runs[0].booking_request_key);
        strict_1.default.equal(runs[0].handed_over_by, runs[0].human_id);
        // A's change document carries the step.
        const changes = (await s.admin.query('SELECT changes FROM platform.trust_business_change_documents WHERE change_document_id=$1', [result.trust.changeDocumentId])).rows[0].changes;
        const entry = changes.find((c) => c.fieldId === (0, module_runtime_interpreter_js_1.auditFieldId)(linked_step_fixture_js_1.returnStepId));
        strict_1.default.ok(entry, "A's change document does not carry the Return step");
        strict_1.default.equal(entry.newState.value?.outcome, 'returned');
        // B shows the run, under B's own read; the Hand over role shows nothing.
        const shown = await s.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => ({
            runs: await s.world.runtime.operationGateway.readLinkedStepRuns(view, linked_step_fixture_js_1.returnOp, s.visit.recordId),
            html: await (0, record_part_pages_js_1.linkedStepsHtml)(view, booking_rule_fixture_js_1.visitId, s.visit.recordId, agent_world_js_1.COMPANY, {
                queryGateway: s.world.runtime.queryGateway,
                operationGateway: s.world.runtime.operationGateway,
            }),
        }));
        strict_1.default.equal(shown.runs.length, 1);
        strict_1.default.equal(shown.runs[0].outcome, 'returned');
        strict_1.default.match(shown.html, /Returned by [^<]+ at [^<]*, from Pickup P-1\./u);
        strict_1.default.doesNotMatch(shown.html, /Handed over by/u);
        // A replay of the same key returns the receipt; nothing runs twice.
        const replay = await s.confirm(prepared, key(1));
        strict_1.default.equal(replay.outcome, 'succeeded');
        strict_1.default.equal(await s.returns(), 1);
        strict_1.default.equal((await s.runs()).length, 1);
        // BOOKING-START-GUARD: the start of a booking handed over and returned
        // through the step still cannot move (a returned booking is closed to
        // Change hours, and the guard's trigger stands behind it).
        const start = (await s.bookingRow()).start.getTime();
        const moved = await s
            .invoke('change_interval', {
            bookingId: s.held().bookingId,
            bookingRevision: (await s.bookingRow()).revision,
            interval: (0, booking_slot_ui_world_js_1.interval)('10:00', '17:00'),
        })
            .then(() => null, (error) => error);
        strict_1.default.ok(moved &&
            ['booking.closed', 'booking.startHandedOver'].includes(moved.message), `the start of a returned booking was offered a move: ${String(moved?.message)}`);
        strict_1.default.equal((await s.bookingRow()).start.getTime(), start);
        // The guard itself, below every writer: a direct update is refused too.
        await strict_1.default.rejects(s.admin.query("UPDATE platform.booking_commitments SET agreed_interval=tstzrange(lower(agreed_interval)+interval '1 hour',upper(agreed_interval),'[)') WHERE booking_id=$1", [s.held().bookingId]), /booking\.startHandedOver/u);
    });
});
(0, node_test_1.default)('T19b: returned by hand and reviewed so -> the pickup completes, nothing is returned again, both records say who and when', async () => {
    await within('return-t19b', 'out', async (s) => {
        await s.manualReturn();
        const returnedAt = await s.now();
        await s.clock(300);
        const prepared = await s.review();
        const line = prepared.review.lines[0];
        strict_1.default.equal(line.outcome, 'alreadyReturned');
        strict_1.default.equal(new Date(line.returnedAt).getTime(), returnedAt.getTime());
        strict_1.default.ok(line.returnedBy);
        const result = await s.confirm(prepared);
        strict_1.default.equal(result.outcome, 'succeeded');
        strict_1.default.equal(await s.returns(), 1, 'the unit was returned twice');
        const runs = await s.runs();
        strict_1.default.equal(runs.length, 1);
        strict_1.default.equal(runs[0].outcome, 'alreadyReturned');
        strict_1.default.equal(runs[0].booking_request_key, null);
        strict_1.default.equal(runs[0].handed_over_at.getTime(), returnedAt.getTime(), 'the join recorded another history row than the return');
    });
});
(0, node_test_1.default)('T19c: returned by hand after a review that showed "will return" -> stale, the pickup is unchanged, nothing recorded', async () => {
    await within('return-t19c', 'out', async (s) => {
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.lines[0].outcome, 'return');
        await s.manualReturn();
        const before = await s.pickupRevision();
        await strict_1.default.rejects(s.confirm(prepared), refusedWith('stale'));
        strict_1.default.equal(await s.pickupRevision(), before);
        strict_1.default.equal(await s.returns(), 1);
        strict_1.default.equal((await s.runs()).length, 0);
    });
});
(0, node_test_1.default)('T19d: not out yet, or no booking -> the review says so and gives no token; the assistant cannot review', async () => {
    await within('return-t19d', 'confirmed', async (s) => {
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.lines[0].outcome, 'notOut');
        strict_1.default.equal(prepared.grant, undefined);
        strict_1.default.equal(prepared.review.linkedSteps, undefined);
        strict_1.default.equal((await s.bookingRow()).state, 'confirmed');
        await strict_1.default.rejects(s.review('AGENT'));
    });
    await within('return-t19e', 'none', async (s) => {
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.lines[0].outcome, 'noBooking');
        strict_1.default.equal(prepared.grant, undefined);
    });
});
// Fix round 1: the booking a Return role reads when none is live is chosen by
// state before start, so a booking that never went out (cancelled) never hides
// a real return, whichever of the two starts later.
const onDay = (date) => ({
    kind: 'time',
    start: `${date}T09:00`,
    end: `${date}T17:00`,
});
(0, node_test_1.default)('T19h: a cancelled booking never hides a hand return, whether it starts after it or before the rebooking', async () => {
    const cancel = (s, b) => s.invoke('cancel', {
        bookingId: b.bookingId,
        bookingRevision: b.revision,
        reason: null,
    });
    const reviewedReturned = async (s, bookingId) => {
        const prepared = await s.review();
        const line = prepared.review.lines[0];
        strict_1.default.equal(line.outcome, 'alreadyReturned', 'a cancelled booking hid the return');
        strict_1.default.equal(prepared.review.linkedSteps?.[0]
            ?.bookingId, bookingId);
        strict_1.default.ok(prepared.grant);
        const result = await s.confirm(prepared);
        strict_1.default.equal(result.outcome, 'succeeded');
        const runs = await s.runs();
        strict_1.default.equal(runs.length, 1);
        strict_1.default.equal(runs[0].outcome, 'alreadyReturned');
        strict_1.default.equal(runs[0].booking_request_key, null);
    };
    // Returned by hand on the 4th; a later hold for the 10th, then cancelled.
    await within('return-t19g-later', 'out', async (s) => {
        const returned = s.held().bookingId;
        await s.manualReturn();
        await cancel(s, await s.invoke('hold', {
            resourceId: s.unit.recordId,
            quantity: '1',
            interval: onDay('2031-03-10'),
        }));
        await reviewedReturned(s, returned);
        strict_1.default.equal(await s.returns(), 1, 'the unit was returned twice');
    });
    // A hold for the 10th, cancelled; rebooked for the 4th, handed over and
    // returned by hand.
    await within('return-t19g-rebooked', 'none', async (s) => {
        await cancel(s, await s.invoke('hold', {
            resourceId: s.unit.recordId,
            quantity: '1',
            interval: onDay('2031-03-10'),
        }));
        let b = await s.invoke('hold', {
            resourceId: s.unit.recordId,
            quantity: '1',
            interval: (0, booking_slot_ui_world_js_1.interval)('09:00', '17:00'),
        });
        b = await s.invoke('confirm', {
            bookingId: b.bookingId,
            bookingRevision: b.revision,
        });
        const start = (await s.admin.query('SELECT lower(agreed_interval) FROM platform.booking_commitments WHERE booking_id=$1', [b.bookingId])).rows[0].lower;
        const at = (minutes) => s.admin.query('UPDATE public.booking_test_clock SET instant=$1', [
            new Date(start.getTime() + minutes * 60_000),
        ]);
        await at(30);
        b = await s.invoke('start', {
            bookingId: b.bookingId,
            bookingRevision: b.revision,
            effectiveAt: null,
            reason: null,
        });
        await at(240);
        await s.invoke('return', {
            bookingId: b.bookingId,
            bookingRevision: b.revision,
            reason: null,
        });
        await at(300);
        await reviewedReturned(s, b.bookingId);
    });
});
const revoke = (admin) => admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [`${agent_world_js_1.NS}:permission.custom_visit_update`]);
(0, node_test_1.default)('T19f: Return permission on the visit is required on the return and the already-returned branch (R4); the review says so up front', async () => {
    // Runs last in the shared world: revoking a grant changes the whole world.
    const back = await scene('return-t19f-back', 'out');
    const out = await scene('return-t19f', 'out');
    try {
        await back.manualReturn();
        const backReview = await back.review();
        strict_1.default.equal(backReview.review.lines[0].outcome, 'alreadyReturned');
        const outReview = await out.review();
        strict_1.default.equal(outReview.review.lines[0].outcome, 'return');
        await revoke(out.admin);
        const problems = [];
        const reasonOf = (error) => error.details?.reason ??
            String(error);
        await out.confirm(outReview).then(() => problems.push('return branch completed'), (error) => {
            if (reasonOf(error) !== 'permission')
                problems.push(`return branch refused as ${reasonOf(error)}`);
        });
        const before = await back.pickupRevision();
        await back.confirm(backReview).then(() => problems.push('already-returned branch completed'), (error) => {
            if (reasonOf(error) !== 'permission')
                problems.push(`already-returned branch refused as ${reasonOf(error)}`);
        });
        if ((await back.pickupRevision()) !== before)
            problems.push('already-returned branch moved the pickup');
        strict_1.default.deepEqual(problems, [], `Return permission was not required: ${problems.join(' | ')}`);
        strict_1.default.equal((await back.runs()).length, 0);
        strict_1.default.equal(await out.returns(), 0);
        strict_1.default.equal((await out.review()).review.lines[0].outcome, 'permission', 'the review offered Return to a person without the permission');
    }
    catch (error) {
        console.log('LINKED-RETURN-FAIL t19f', error);
        throw error;
    }
});
// ------------------------------------------------- billing reads the return
const HOUR = 3_600_000;
(0, node_test_1.default)("T19g: possession billing reads a Return made through the pickup exactly as the booking's own Return; the bill stops then", { timeout: 1_800_000 }, async () => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('linked-return-billing', { possession: { maxBackdateDays: 2, pickup: true } }, { daily: '30' }, async (w) => {
        await w.pool.query('CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)');
        await w.pool.query('INSERT INTO public.booking_test_clock VALUES (now())');
        await w.pool.query('CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$');
        const clock = (at) => w.pool.query('UPDATE public.booking_test_clock SET instant=$1', [
            new Date(at).toISOString(),
        ]);
        const midnight = async (days) => {
            const value = (0, billing_drafts_world_js_1.civil)(days, true);
            return (await w.pool.query('SELECT ($1::timestamp AT TIME ZONE $2) AS at', [value.civil, value.zone])).rows[0].at.getTime();
        };
        // Agreed 5 days, from 60 days ago; both units out at its start and
        // back 2 days later, at the same instant: one by the booking's own
        // Return, one by completing its pickup. Sixty days back keeps the
        // dates before America/Edmonton's November 2026 rule change, where
        // Node's and PostgreSQL's zone data can disagree (BILLING-BINDINGS-1B2
        // zone-data agreement), so the agreement and the booking name the
        // same midnights on any runner.
        const start = await midnight(-60);
        const end = await midnight(-55);
        const back = await midnight(-58);
        const rental = async (name) => {
            const s = await w.service(name, undefined, {
                starts: -60,
                ends: -55,
                midnight: true,
            });
            const unit = await s.equipment();
            await clock(start - HOUR);
            const held = await s.book('hold', {
                resourceId: unit,
                quantity: '1',
                interval: {
                    kind: 'time',
                    start: (0, billing_drafts_world_js_1.civil)(-60, true).civil,
                    end: (0, billing_drafts_world_js_1.civil)(-55, true).civil,
                },
            });
            const confirmed = await s.book('confirm', {
                bookingId: held.bookingId,
                bookingRevision: held.revision,
            });
            await clock(start);
            const out = await s.book('start', {
                bookingId: confirmed.bookingId,
                bookingRevision: confirmed.revision,
                reason: null,
            });
            return { s, out };
        };
        const byHand = await rental('Return by hand');
        const byPickup = await rental('Return by pickup');
        strict_1.default.ok(end > back);
        await clock(back);
        await byHand.s.book('return', {
            bookingId: byHand.out.bookingId,
            bookingRevision: byHand.out.revision,
            reason: null,
        });
        const pickup = await w.world.create('custom_pickup', { name: 'P-9' }, { agreement: byPickup.s.hire.recordId });
        const runtime = w.world.runtime;
        const prepared = (await runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => runtime.operationGateway.prepareMoveReview(view, runtime.operationMediation.issueInvocation(view, 'UI'), billing_drafts_fixture_js_1.PICKUP_COMPLETE, pickup.recordId, agent_world_js_1.COMPANY)));
        strict_1.default.equal(prepared.review.lines[0].outcome, 'return');
        strict_1.default.equal(prepared.review.lines[0].operationId, (0, billing_drafts_fixture_js_1.possessionOperation)('return'));
        const done = await runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId: billing_drafts_fixture_js_1.PICKUP_COMPLETE,
            input: prepared.input ?? null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: prepared.grant ?? null,
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
        strict_1.default.equal(done.outcome, 'succeeded');
        // Possession: the same legs, ending at the same instant.
        const legsByHand = await byHand.s.possession(byHand.out.bookingId);
        const legsByPickup = await byPickup.s.possession(byPickup.out.bookingId);
        strict_1.default.deepEqual(legsByPickup, legsByHand, 'the pickup Return left possession other than the booking Return');
        strict_1.default.equal(new Date(legsByPickup.at(-1).end).getTime(), back, 'possession did not end when the pickup was completed');
        // The bill: the same quote lines, then the same drafted charges.
        // Ids and the two names aside, the quotes are the same bytes.
        const quoteOf = async (recordId) => JSON.stringify((await w.readQuote(recordId)).quote.lines)
            .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gu, '<id>')
            .replace(/Return by (?:hand|pickup)/gu, '<name>');
        const quoted = await quoteOf(byHand.s.hire.recordId);
        strict_1.default.notEqual(quoted, '[]');
        strict_1.default.equal(await quoteOf(byPickup.s.hire.recordId), quoted, 'the bill read the pickup Return differently from the booking Return');
        await w.generate(byHand.s.hire.recordId);
        await w.generate(byPickup.s.hire.recordId);
        const amounts = async (s) => (await s.lines()).map((line) => line.amount);
        const billedByHand = await amounts(byHand.s);
        strict_1.default.deepEqual(billedByHand, ['60.00'], 'two days held bill 60.00');
        strict_1.default.deepEqual(await amounts(byPickup.s), billedByHand);
    });
});
