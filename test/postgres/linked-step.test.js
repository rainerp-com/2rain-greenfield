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
// postgres-suite: postgres-470 (estimate 280 s)
/**
 * LINKED-STEP S1 (docs/design-notes/LINKED-STEP.md, Status AMENDED 2, §12):
 * completing a Delivery, confirmed by a person, also does Hand over on the
 * booking of the Visit it links to -- one confirmation, one transaction, the
 * existing issuer attest and the existing booking_apply match. T-numbers are
 * the note's.
 */
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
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
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const board_js_1 = require("../../apps/web/src/board.js");
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const semantic_operation_gateway_js_2 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const key = (n) => `76000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function openWorld(name) {
    const opened = await (0, booking_slot_ui_world_js_1.visitWorld)(name, (0, linked_step_fixture_js_1.linkedStepRelease)());
    const admin = new pg_1.default.Pool({ connectionString: opened.world.databaseUrl });
    // The harness may stop the container before this file's after hook runs;
    // an idle client's termination then is not a test failure.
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
    // The harness's own after hook may already have released the container
    // (and with it this world's database); then there is nothing to close.
    await w.world.close().catch(() => undefined);
});
let scenes = 0;
async function scene(name, booking, own) {
    const { world, unit, admin } = own ?? (await (shared ??= openWorld('linked-step')));
    scenes += 1;
    await admin.query('UPDATE public.booking_test_clock SET instant=$1', [
        '2031-03-04T00:00:00Z',
    ]);
    const u7 = await unit(`U-${String(scenes)}`);
    const visit = await world.create('custom_visit', { name: `Order ${name}` });
    const invoke = async (verb, args) => (await world.invoke(`custom_visit_rental_${verb}`, {
        recordId: visit.recordId,
        expectedRevision: (await world.read('custom_visit', visit.recordId))
            .revision,
        arguments: args,
    })).capabilityResult;
    let held = null;
    if (booking !== 'none') {
        held = await invoke('hold', {
            resourceId: u7.recordId,
            quantity: '1',
            interval: (0, booking_slot_ui_world_js_1.interval)('09:00', '17:00'),
        });
        if (booking === 'confirmed')
            held = await invoke('confirm', {
                bookingId: held.bookingId,
                bookingRevision: held.revision,
            });
    }
    const agreed = held
        ? (await admin.query('SELECT lower(agreed_interval), upper(agreed_interval) FROM platform.booking_commitments WHERE booking_id=$1', [held.bookingId])).rows[0]
        : {
            lower: new Date('2031-03-04T09:00:00Z'),
            upper: new Date('2031-03-04T17:00:00Z'),
        };
    const clock = (minutesFromStart) => admin.query('UPDATE public.booking_test_clock SET instant=$1', [
        new Date(agreed.lower.getTime() + minutesFromStart * 60_000),
    ]);
    await clock(60);
    const delivery = await world.create('custom_delivery', { name: 'D-33' }, { visit: visit.recordId });
    const review = (recordId = delivery.recordId, channel = 'UI') => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, channel), linked_step_fixture_js_1.completeOp, recordId, agent_world_js_1.COMPANY));
    const confirm = (prepared, idempotencyKey = (0, node_crypto_1.randomUUID)()) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: linked_step_fixture_js_1.completeOp,
        input: prepared.input ?? null,
        idempotencyKey,
        confirmationGrant: prepared.grant ?? null,
    }, world.runtime.operationMediation.issueInvocation(view, 'UI')));
    const bookingRow = async () => held
        ? (await admin.query('SELECT state, revision FROM platform.booking_commitments WHERE booking_id=$1', [held.bookingId])).rows[0]
        : null;
    const deliveryRevision = async () => (await world.read('custom_delivery', delivery.recordId)).revision;
    const runs = async () => (await admin.query('SELECT outcome, b_record, booking_request_key, handed_over_by, human_id, parent_request_key FROM platform.linked_step_runs WHERE b_record=$1 ORDER BY created_at', [visit.recordId])).rows;
    const handOvers = async () => held
        ? Number((await admin.query("SELECT count(*)::text AS n FROM platform.booking_history WHERE booking_id=$1 AND after_fact->>'state'='inUse' AND before_fact->>'state' IN ('confirmed','noShow')", [held.bookingId])).rows[0].n)
        : 0;
    const occurrences = async () => Number((await admin.query("SELECT count(*)::text AS n FROM platform.record_creation_occurrences WHERE kind='transitioned' AND record_id=$1", [delivery.recordId])).rows[0].n);
    const manualHandOver = async () => {
        const row = (await bookingRow());
        return invoke('start', {
            bookingId: held.bookingId,
            bookingRevision: row.revision,
            effectiveAt: null,
            reason: null,
        });
    };
    return {
        world,
        admin,
        held,
        visit,
        delivery,
        invoke,
        review,
        confirm,
        clock,
        bookingRow,
        deliveryRevision,
        runs,
        handOvers,
        u7,
        occurrences,
        manualHandOver,
        async close() {
            await clock(60);
        },
    };
}
async function within(name, booking, body) {
    const s = await scene(name, booking);
    try {
        await body(s);
    }
    catch (error) {
        // The spec reporter prints details only at the end; a timed-out job never
        // reaches it, so each failure is also printed where it happens.
        console.log(`LINKED-STEP-FAIL ${name}`, error);
        throw error;
    }
    finally {
        await s.close();
    }
}
const refusedWith = (reason) => (error) => {
    strict_1.default.equal(error.code, 'MODULE_LINKED_STEP_REFUSED', String(error));
    strict_1.default.equal(error.details?.reason, reason, String(error));
    return true;
};
(0, node_test_1.default)('T1: one confirmation completes the delivery and hands the unit over; both records are audited', async () => {
    await within('linked-step-t1', 'confirmed', async (s) => {
        // Late in the booked hours, so a time sent from the step would be a
        // back-date the engine accepts with a reason -- and P5 sees it.
        await s.clock(7 * 60);
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.lines[0].outcome, 'handOver');
        // Note §4: the line can name the unit and B; who is recorded is the viewer.
        strict_1.default.equal(prepared.review.lines[0].resourceRecordId, s.u7.recordId);
        strict_1.default.ok('viewerName' in prepared.review.lines[0]);
        strict_1.default.ok(prepared.grant, 'a reviewed move had no grant');
        // P11: the token stays under the envelope cap and carries no sentence.
        strict_1.default.ok(prepared.grant.length < 4096);
        strict_1.default.deepEqual(Object.keys(prepared.input).sort(), [
            'expectedRevision',
            'linkedSteps',
            'recordId',
        ]);
        strict_1.default.deepEqual(Object.keys(prepared.input.linkedSteps[0]).sort(), [
            'bookingId',
            'bookingRevision',
            'expect',
            'stepId',
            'targetRecordId',
            'targetRevision',
        ]);
        const before = await s.deliveryRevision();
        const result = await s.confirm(prepared, key(1));
        strict_1.default.equal(result.outcome, 'succeeded');
        strict_1.default.equal(await s.deliveryRevision(), before + 1);
        strict_1.default.equal((await s.bookingRow()).state, 'inUse');
        strict_1.default.equal(await s.handOvers(), 1);
        strict_1.default.equal(await s.occurrences(), 1);
        const runs = await s.runs();
        strict_1.default.equal(runs.length, 1, 'the linked step wrote no audit join row');
        strict_1.default.equal(runs[0].outcome, 'handedOver');
        strict_1.default.equal(runs[0].b_record, s.visit.recordId);
        strict_1.default.equal(runs[0].parent_request_key, key(1));
        strict_1.default.ok(runs[0].booking_request_key);
        strict_1.default.equal(runs[0].handed_over_by, runs[0].human_id);
        // P5: no time was sent; the engine recorded its own confirmation instant.
        const hist = (await s.admin.query("SELECT effective_at, recorded_at FROM platform.booking_history WHERE booking_id=$1 AND after_fact->>'state'='inUse'", [s.held.bookingId])).rows[0];
        const clock = (await s.admin.query('SELECT instant FROM public.booking_test_clock')).rows[0].instant;
        strict_1.default.equal(hist.effective_at.getTime(), clock.getTime(), 'the hand-over was not recorded at the confirmation moment');
        // Owner ruling "recorded AND shown on both records". A: its change
        // document carries the step's outcome beside the move.
        const changes = (await s.admin.query('SELECT changes FROM platform.trust_business_change_documents WHERE change_document_id=$1', [result.trust.changeDocumentId])).rows[0].changes;
        const entry = changes.find((c) => c.fieldId === (0, module_runtime_interpreter_js_1.auditFieldId)(linked_step_fixture_js_1.linkedStepId));
        strict_1.default.ok(entry, "A's change document does not carry the linked step");
        strict_1.default.equal(entry.newState.value?.outcome, 'handedOver');
        strict_1.default.equal(entry.newState.value?.targetRecordId, s.visit.recordId);
        strict_1.default.equal(entry.newState.value?.handedOverBy, runs[0].handed_over_by);
        // B: its page shows the run, read under B's own read permission.
        const shown = await s.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => {
            const surfaces = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces;
            const gateways = {
                queryGateway: s.world.runtime.queryGateway,
                operationGateway: s.world.runtime.operationGateway,
            };
            return {
                runs: await s.world.runtime.operationGateway.readLinkedStepRuns(view, linked_step_fixture_js_1.handOverOp, s.visit.recordId),
                html: await (0, record_part_pages_js_1.linkedStepsHtml)(view, booking_rule_fixture_js_1.visitId, s.visit.recordId, agent_world_js_1.COMPANY, gateways),
                visitName: await (0, surface_runtime_js_1.recordDisplayName)(view, surfaces, gateways, booking_rule_fixture_js_1.visitId, s.visit.recordId, agent_world_js_1.COMPANY),
            };
        });
        strict_1.default.equal(shown.runs.length, 1, "B's read shows no linked run");
        strict_1.default.equal(shown.runs[0].aRecord, s.delivery.recordId);
        strict_1.default.equal(shown.runs[0].outcome, 'handedOver');
        strict_1.default.match(shown.html, /data-known="northstar\.presses:source\.linked_steps"/u);
        // D2: the line names who handed over (or says "someone"), never nobody.
        const who = shown.runs[0].handedOverByName ?? 'someone';
        strict_1.default.ok(shown.html.includes(`Handed over by ${who} at `), `B's line does not name who handed over (${who}): ${shown.html}`);
        strict_1.default.match(shown.html, /Handed over by [^<]+ at [^<]*, from Delivery D-33\./u);
        strict_1.default.equal(shown.visitName, 'Order linked-step-t1');
        // T7: a replay of the same key returns the receipt; nothing runs twice.
        const replay = await s.confirm(prepared, key(1));
        strict_1.default.equal(replay.outcome, 'succeeded');
        strict_1.default.equal(replay.trust?.changeDocumentId, result.trust?.changeDocumentId);
        strict_1.default.equal(await s.handOvers(), 1);
        strict_1.default.equal((await s.runs()).length, 1);
        // After a commit the token is dead: A's revision has moved.
        await strict_1.default.rejects(s.confirm(prepared, key(2)));
        strict_1.default.equal(await s.handOvers(), 1);
    });
});
(0, node_test_1.default)('T2: an empty link stops the move; the review returns no token', async () => {
    await within('linked-step-t2', 'confirmed', async (s) => {
        const lone = await s.world.create('custom_delivery', { name: 'D-34' });
        const prepared = await s.review(lone.recordId);
        strict_1.default.equal(prepared.review.lines[0].outcome, 'linkEmpty');
        strict_1.default.equal(prepared.grant, undefined);
        strict_1.default.equal(prepared.input, undefined);
    });
});
(0, node_test_1.default)('T3: already out and reviewed so -> the delivery completes, nothing is handed over again, both records say who and when', async () => {
    await within('linked-step-t3', 'confirmed', async (s) => {
        await s.manualHandOver();
        const out = await s.bookingRow();
        const prepared = await s.review();
        const line = prepared.review.lines[0];
        strict_1.default.equal(line.outcome, 'alreadyOut');
        strict_1.default.ok(line.handedOverAt && line.handedOverBy);
        const result = await s.confirm(prepared, key(3));
        strict_1.default.equal(result.outcome, 'succeeded');
        strict_1.default.deepEqual(await s.bookingRow(), out, 'the booking moved again');
        strict_1.default.equal(await s.handOvers(), 1);
        const runs = await s.runs();
        strict_1.default.equal(runs.length, 1);
        strict_1.default.equal(runs[0].outcome, 'alreadyOut');
        strict_1.default.equal(runs[0].booking_request_key, null);
        strict_1.default.equal(runs[0].handed_over_by, line.handedOverBy);
    });
});
(0, node_test_1.default)('T3c, T10b: reviewed already out, then the booking or the visit changed -> stale, nothing recorded', async () => {
    await within('linked-step-t3c', 'confirmed', async (s) => {
        await s.manualHandOver();
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.lines[0].outcome, 'alreadyOut');
        // A change of hours while out moves the booking revision (as a swap does).
        const row = (await s.bookingRow());
        await s.invoke('change_interval', {
            bookingId: s.held.bookingId,
            bookingRevision: row.revision,
            interval: (0, booking_slot_ui_world_js_1.interval)('09:00', '18:00'),
        });
        const before = await s.deliveryRevision();
        await strict_1.default.rejects(s.confirm(prepared, key(16)), refusedWith('stale'));
        strict_1.default.equal(await s.deliveryRevision(), before, 'the delivery completed as already out over a booking that changed after its review');
        strict_1.default.equal((await s.runs()).length, 0);
    });
    await within('linked-step-t10b', 'confirmed', async (s) => {
        await s.manualHandOver();
        const prepared = await s.review();
        await s.world.invoke('custom_visit_update', {
            recordId: s.visit.recordId,
            expectedRevision: (await s.world.read('custom_visit', s.visit.recordId))
                .revision,
            patch: { [`${agent_world_js_1.NS}:field.custom_visit_name`]: 'Order A2' },
        });
        const before = await s.deliveryRevision();
        await strict_1.default.rejects(s.confirm(prepared, key(17)), refusedWith('stale'));
        strict_1.default.equal(await s.deliveryRevision(), before, 'the delivery completed over a visit that changed after its review');
    });
});
(0, node_test_1.default)('T3b, T10: handed over, or changed, after a review that showed "will mark Out" -> stale, the delivery is unchanged', async () => {
    await within('linked-step-t3b', 'confirmed', async (s) => {
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.lines[0].outcome, 'handOver');
        await s.manualHandOver();
        const before = await s.deliveryRevision();
        await strict_1.default.rejects(s.confirm(prepared, key(4)), refusedWith('stale'));
        strict_1.default.equal(await s.deliveryRevision(), before, 'the delivery completed over a hand-over made after its review');
        strict_1.default.equal((await s.runs()).length, 0);
        strict_1.default.equal(await s.occurrences(), 0);
    });
    await within('linked-step-t10', 'confirmed', async (s) => {
        const prepared = await s.review();
        const row = (await s.bookingRow());
        await s.invoke('change_interval', {
            bookingId: s.held.bookingId,
            bookingRevision: row.revision,
            interval: (0, booking_slot_ui_world_js_1.interval)('09:00', '18:00'),
        });
        await strict_1.default.rejects(s.confirm(prepared, key(5)), refusedWith('stale'));
        strict_1.default.equal(await s.handOvers(), 0);
        strict_1.default.equal((await s.bookingRow()).state, 'confirmed');
    });
});
(0, node_test_1.default)('T4-T6b, T18: cancelled, held, not started and ended stop the move with distinct reasons', async () => {
    await within('linked-step-t5', 'hold', async (s) => {
        strict_1.default.equal((await s.review()).review.lines[0].outcome, 'notConfirmed');
    });
    await within('linked-step-t18', 'none', async (s) => {
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.lines[0].outcome, 'noBooking');
        strict_1.default.equal(prepared.review.lines[0].latestState, null);
        strict_1.default.equal(prepared.grant, undefined);
    });
    await within('linked-step-t6', 'confirmed', async (s) => {
        await s.clock(-30);
        const early = await s.review();
        strict_1.default.equal(early.review.lines[0].outcome, 'notStarted');
        strict_1.default.equal(early.grant, undefined);
        await s.clock(8 * 60 + 1);
        strict_1.default.equal((await s.review()).review.lines[0].outcome, 'ended');
        // A review inside the hours, then a confirm after they ended: the move
        // rolls back with the step (T13), and succeeds once the cause clears
        // with the same token and key, or a fresh key.
        await s.clock(60);
        const prepared = await s.review();
        await s.clock(8 * 60 + 1);
        const before = await s.deliveryRevision();
        const attempt = await s.confirm(prepared, key(6)).then(() => null, (error) => error);
        // P2: the half state is observed first -- the delivery must not have
        // moved while its unit was not handed over.
        strict_1.default.equal(await s.deliveryRevision(), before, 'half state: the delivery completed while its unit was not handed over');
        strict_1.default.ok(attempt, 'the confirm after the hours ended succeeded');
        refusedWith('ended')(attempt);
        strict_1.default.equal(await s.occurrences(), 0);
        strict_1.default.equal((await s.runs()).length, 0);
        strict_1.default.equal(await s.handOvers(), 0);
        await s.clock(60);
        strict_1.default.equal((await s.confirm(prepared, key(6))).outcome, 'succeeded');
        strict_1.default.equal(await s.handOvers(), 1);
    });
    await within('linked-step-t13', 'confirmed', async (s) => {
        const prepared = await s.review();
        await s.clock(8 * 60 + 1);
        await strict_1.default.rejects(s.confirm(prepared, key(7)), refusedWith('ended'));
        await s.clock(60);
        strict_1.default.equal((await s.confirm(prepared, key(8))).outcome, 'succeeded');
        strict_1.default.equal(await s.handOvers(), 1);
    });
    await within('linked-step-t4', 'confirmed', async (s) => {
        const row = (await s.bookingRow());
        await s.invoke('cancel', {
            bookingId: s.held.bookingId,
            bookingRevision: row.revision,
            reason: null,
        });
        const line = (await s.review()).review.lines[0];
        strict_1.default.equal(line.outcome, 'noBooking');
        strict_1.default.equal(line.latestState, 'cancelled');
    });
});
(0, node_test_1.default)('T8: two people confirm at once; one wins, the other loses on the delivery revision', async () => {
    await within('linked-step-t8', 'confirmed', async (s) => {
        const first = await s.review();
        const second = await s.review();
        const results = await Promise.allSettled([
            s.confirm(first, key(9)),
            s.confirm(second, key(10)),
        ]);
        strict_1.default.equal(results.filter((r) => r.status === 'fulfilled').length, 1, JSON.stringify(results.map((r) => r.status)));
        strict_1.default.equal(await s.handOvers(), 1);
        strict_1.default.equal((await s.runs()).length, 1);
    });
});
(0, node_test_1.default)('T9: a manual Hand over racing a Complete never leaves a half state and never hangs', async () => {
    await within('linked-step-t9', 'confirmed', async (s) => {
        const prepared = await s.review();
        const before = await s.deliveryRevision();
        const results = await Promise.allSettled([
            s.confirm(prepared, key(11)),
            s.manualHandOver(),
        ]);
        const completed = (await s.deliveryRevision()) === before + 1;
        strict_1.default.equal((await s.bookingRow()).state, 'inUse');
        strict_1.default.equal(await s.handOvers(), 1);
        strict_1.default.equal((await s.runs()).length, completed ? 1 : 0);
        // Whichever commits first, the other is refused on a moved revision.
        strict_1.default.equal(results.filter((r) => r.status === 'fulfilled').length, 1, JSON.stringify(results.map((r) => r.status)));
    });
});
(0, node_test_1.default)('T11, T12: no ordinary grant, no workflow, no assistant can confirm a move with a step', async () => {
    await within('linked-step-t11', 'confirmed', async (s) => {
        const input = {
            recordId: s.delivery.recordId,
            expectedRevision: await s.deliveryRevision(),
        };
        await strict_1.default.rejects(s.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => s.world.runtime.operationMediation.issueConfirmationGrant(view, linked_step_fixture_js_1.completeOp, input)), semantic_operation_gateway_js_1.SemanticOperationConfirmationRequiredError, 'an ordinary grant was minted for a move with a linked step');
        await strict_1.default.rejects(s.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => s.world.runtime.operationMediation.issueOrdinaryGrant(view, linked_step_fixture_js_1.completeOp, input)), semantic_operation_gateway_js_1.SemanticOperationConfirmationRequiredError);
        // The gateway refuses a confirm without the reviewed token.
        await strict_1.default.rejects(s.confirm({ review: null, input }, key(12)));
        // T12: the assistant cannot review it either.
        await strict_1.default.rejects(s.review(s.delivery.recordId, 'AGENT'));
        // An allow-list (UI only): the system channel is refused as well.
        await strict_1.default.rejects(s.review(s.delivery.recordId, 'SYSTEM'));
        strict_1.default.equal(await s.handOvers(), 0);
        strict_1.default.equal((await s.runs()).length, 0);
    });
});
const revoke = (admin) => admin.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [`${agent_world_js_1.NS}:permission.custom_visit_update`]);
(0, node_test_1.default)('T14: Hand over permission on the visit is required on the already-out and the hand-over branch (R4); the review says so up front', async () => {
    // Revoking a grant changes the whole world, so these scenes take their own.
    const own = await openWorld('linked-step-t14');
    try {
        const out = await scene('t14b', 'confirmed', own);
        const handOver = await scene('t14', 'confirmed', own);
        await out.manualHandOver();
        const outReview = await out.review();
        strict_1.default.equal(outReview.review.lines[0].outcome, 'alreadyOut');
        const handOverReview = await handOver.review();
        strict_1.default.equal(handOverReview.review.lines[0].outcome, 'handOver');
        await revoke(own.admin);
        // Both branches are attempted before anything is asserted, so a missing
        // check on either one is seen (controls 11 and 12).
        const problems = [];
        const reasonOf = (error) => error.details?.reason ??
            String(error);
        // Control 11: the hand-over branch.
        await handOver.confirm(handOverReview, key(14)).then(() => problems.push('hand-over branch completed'), (error) => {
            if (reasonOf(error) !== 'permission')
                problems.push(`hand-over branch refused as ${reasonOf(error)}`);
        });
        if ((await handOver.handOvers()) !== 0)
            problems.push('hand-over branch handed over');
        // Control 12: the already-out branch.
        const before = await out.deliveryRevision();
        await out.confirm(outReview, key(13)).then(() => problems.push('already-out branch completed'), (error) => {
            if (reasonOf(error) !== 'permission')
                problems.push(`already-out branch refused as ${reasonOf(error)}`);
        });
        if ((await out.deliveryRevision()) !== before)
            problems.push('already-out branch moved the delivery');
        strict_1.default.deepEqual(problems, [], `Hand over permission was not required: ${problems.join(' | ')}`);
        strict_1.default.equal((await out.runs()).length, 0);
        strict_1.default.equal((await handOver.review()).review.lines[0].outcome, 'permission', 'the review offered Hand over to a person without the permission');
        strict_1.default.equal(await handOver.handOvers(), 0);
    }
    catch (error) {
        console.log('LINKED-STEP-FAIL t14', error);
        throw error;
    }
    finally {
        await own.admin.end();
        await own.world.close();
    }
});
(0, node_test_1.default)('T16: a review of one booking does not complete over another booking in that role', async () => {
    await within('linked-step-t16', 'confirmed', async (s) => {
        const prepared = await s.review();
        const row = (await s.bookingRow());
        await s.invoke('cancel', {
            bookingId: s.held.bookingId,
            bookingRevision: row.revision,
            reason: null,
        });
        const u8 = await s.world.create('custom_equipment', {
            name: 'U-8',
            status: `${agent_world_js_1.NS}:option.custom_equipment_status_ready`,
            zone: 'East',
        });
        // A hold is refused for hours already started: hold before them, then
        // hand over inside them.
        await s.clock(-120);
        const held = await s.invoke('hold', {
            resourceId: u8.recordId,
            quantity: '1',
            interval: (0, booking_slot_ui_world_js_1.interval)('09:00', '17:00'),
        });
        const confirmed = await s.invoke('confirm', {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
        });
        await s.clock(60);
        await s.invoke('start', {
            bookingId: confirmed.bookingId,
            bookingRevision: confirmed.revision,
            effectiveAt: null,
            reason: null,
        });
        await strict_1.default.rejects(s.confirm(prepared, key(15)), refusedWith('stale'));
        strict_1.default.equal((await s.runs()).length, 0);
    });
});
(0, node_test_1.default)('T17: the release-verification witness passed at activation (the step is in the released catalog)', async () => {
    await within('linked-step-t17', 'none', async (s) => {
        // Activation ran release verification, including the linkedStepWitness
        // scenario; this world is serving that release. A visit with no booking
        // reviews to no token, and nothing was booked for it.
        const rows = (await s.admin.query('SELECT count(*)::text AS n FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key) WHERE o.record_id=$1', [s.visit.recordId])).rows[0];
        strict_1.default.equal(rows.n, '0');
        strict_1.default.equal((await s.runs()).length, 0);
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.lines[0].stepId, linked_step_fixture_js_1.linkedStepId);
    });
});
(0, node_test_1.default)('T19: an imported in-use booking (no hand-over row) is refused at review with its own sentence; no token', async () => {
    await within('linked-step-t19', 'confirmed', async (s) => {
        await s.manualHandOver();
        // A booking brought in by recordExisting in use has one history row with
        // no prior state: nothing says who handed it over or when. The fixture
        // makes the hand-over row read that way (triggers off, admin only).
        const c = await s.admin.connect();
        try {
            await c.query('BEGIN');
            await c.query('SET LOCAL session_replication_role = replica');
            await c.query("UPDATE platform.booking_history SET before_fact=NULL WHERE booking_id=$1 AND after_fact->>'state'='inUse'", [s.held.bookingId]);
            await c.query('COMMIT');
        }
        finally {
            c.release();
        }
        const prepared = await s.review();
        strict_1.default.equal(prepared.review.lines[0].outcome, 'notRecorded');
        strict_1.default.equal(prepared.grant, undefined, 'a token was issued for it');
        strict_1.default.equal(prepared.input, undefined);
        strict_1.default.equal((await s.runs()).length, 0);
    });
});
(0, node_test_1.default)('A6: the board shows a move with a linked step as a link to the record page, never drops it silently', async () => {
    await within('linked-step-board', 'confirmed', async (s) => {
        const html = await s.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (view) => {
            const surfaces = (0, surface_contract_js_1.readCompiledSurfaceManifest)(view).surfaces;
            const page = surfaces.find((surface) => {
                try {
                    return (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, surface).operations.some((op) => op.operationId === linked_step_fixture_js_1.completeOp);
                }
                catch {
                    return false;
                }
            });
            strict_1.default.ok(page, 'no page offers Complete');
            const binding = (0, surface_contract_js_1.readCompiledSurfaceDataBinding)(view, page);
            const move = (0, semantic_operation_gateway_js_2.parsePinnedOperationCatalog)(view.projections.operation.payload).find((op) => op.operationId === linked_step_fixture_js_1.completeOp);
            strict_1.default.equal(move.effect.kind, 'transitionStateEffect');
            const effect = move.effect;
            const title = `${agent_world_js_1.NS}:field.custom_delivery_name`;
            const revisionId = (0, node_crypto_1.randomUUID)();
            const row = {
                recordId: s.delivery.recordId,
                entityId: linked_step_fixture_js_1.deliveryId,
                archived: false,
                revision: await s.deliveryRevision(),
                values: { [effect.stateFieldId]: effect.fromStateId, [title]: 'D-33' },
            };
            const board = await (0, board_js_1.boardSlots)({
                view,
                surface: { label: 'Deliveries board' },
                owner: {
                    dataSourceQueryId: 'list',
                    list: {
                        columns: [],
                        views: [{ viewId: 'all', label: 'All' }],
                        filters: [],
                        defaultSort: [],
                    },
                },
                record: page,
                board: {
                    revisionId,
                    body: {
                        grouping: {
                            state: { fieldId: effect.stateFieldId },
                            moves: [
                                {
                                    operationId: linked_step_fixture_js_1.completeOp,
                                    transitionId: 'complete',
                                    fromStateId: effect.fromStateId,
                                    toStateId: effect.toStateId,
                                },
                            ],
                        },
                        listQuery: { queryId: 'list' },
                        title: { fieldId: title },
                        facts: [],
                    },
                },
                stages: [
                    { stateId: effect.fromStateId, label: 'Open' },
                    { stateId: effect.toStateId, label: 'Completed' },
                ],
                moveLabel: () => 'Complete',
                factLabel: () => '',
                // The record page's binding carries Complete; a board reads a list,
                // so it pages more than the record page's single row.
                binding: {
                    ...binding,
                    query: { ...binding.query, maximumResultCount: 50 },
                },
                url: new URL('http://localhost/?view=all'),
                scope: {},
                company: agent_world_js_1.COMPANY,
                gateways: {
                    queryGateway: {
                        previewEligibility: async () => 'eligible',
                        invoke: async () => ({
                            outcome: 'exact',
                            records: [row],
                            boardCoverage: { revisionId, scanLimitReached: false },
                        }),
                    },
                    operationGateway: s.world.runtime.operationGateway,
                },
            });
            return board.columns;
        });
        strict_1.default.match(html, /<a data-linked-step-door href="[^"]+">Open D-33 to Complete; this also does a step on the record it links to<\/a>/u, 'the board dropped the move with a linked step');
        // It is a way to the review, not a one-click move.
        strict_1.default.doesNotMatch(html, /Move card/u);
    });
});
