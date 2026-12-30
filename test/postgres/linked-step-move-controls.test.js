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
// postgres-suite: postgres-379 (estimate 317 s)
/**
 * LINKED-STEP-TESTS-1: the three controls the LINKED-STEP-MOVE-S1 review
 * named (C1, C2, C12) and its confirm found not built. Each one shows a
 * stepped move doing what pressing the move by hand does:
 *
 * C1 (amendment 1a): a rule bound to Send out that reads a linked Route's
 *    Driver needs the guard read set; the stepped confirm passes and refuses
 *    exactly where the by-hand press does.
 * C2 (amendment 1b): B is a line (a Trip's Stop) whose header's update
 *    precondition is its parent guard; a closed Trip refuses the stepped
 *    Finish as it refuses the by-hand Finish, an open one lets both through.
 * C12 (review item 2): a workflow on "Visit moved Reserved -> Out" starts
 *    exactly once after a stepped confirm, and once after a by-hand press.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const workflow_gateway_js_1 = require("../../packages/postgres-provider/src/workflow-gateway.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const linked_move_fixture_js_1 = require("../helpers/linked-move-fixture.js");
const linked_move_controls_fixture_js_1 = require("../helpers/linked-move-controls-fixture.js");
const RESERVED = `${agent_world_js_1.NS}:state.custom_visit_reserved`;
const OUT = `${agent_world_js_1.NS}:state.custom_visit_out`;
const VISIT_STATE = `${agent_world_js_1.NS}:derived_state_field.machine.custom_visit`;
const PLANNED = `${agent_world_js_1.NS}:state.custom_trip_lines_planned`;
const DONE = `${agent_world_js_1.NS}:state.custom_trip_lines_done`;
const STOP_STATE = `${agent_world_js_1.NS}:derived_state_field.machine.custom_trip_lines`;
async function openWorld() {
    const opened = await (0, booking_slot_ui_world_js_1.visitWorld)('linked-move-controls', (0, linked_move_controls_fixture_js_1.linkedMoveControlsRelease)());
    const admin = new pg_1.default.Pool({ connectionString: opened.world.databaseUrl });
    admin.on('error', () => undefined);
    return { ...opened, admin };
}
let shared;
const world = async () => (await (shared ??= openWorld())).world;
(0, node_test_1.after)(async () => {
    if (!shared)
        return;
    const w = await shared;
    await w.admin.end();
    await w.world.close().catch(() => undefined);
});
/** Review A's move (operation `op`, record `recordId`), then confirm it. */
async function stepped(op, recordId) {
    const w = await world();
    const prepared = (await w.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => w.runtime.operationGateway.prepareMoveReview(view, w.runtime.operationMediation.issueInvocation(view, 'UI'), op, recordId, agent_world_js_1.COMPANY)));
    const confirm = () => w.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => w.runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: op,
        input: prepared.input ?? null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        confirmationGrant: prepared.grant ?? null,
    }, w.runtime.operationMediation.issueInvocation(view, 'UI')));
    return { prepared, confirm };
}
/** The outcome of a press: `moved`, or the refusal's code and message. */
async function outcomeOf(run) {
    try {
        await run();
        return 'moved';
    }
    catch (error) {
        const e = error;
        return `refused: ${String(e.details?.message ?? e.message)}`;
    }
}
const byHand = async (local, recordId) => {
    const w = await world();
    return w.invoke(local, {
        recordId,
        expectedRevision: (await w.read(local.replace(/_action_.*$/u, ''), recordId)).revision,
    });
};
const stateOf = async (local, recordId, field) => (await (await world()).read(local, recordId)).values[field];
// ------------------------------------------------------------- C1
/** A visit linked to a Route (driver or none) and a delivery linked to it. */
async function routeScene(name, driver) {
    const w = await world();
    const route = await w.create('custom_route', driver === null ? { name: `R-${name}` } : { name: `R-${name}`, driver });
    const visit = (label) => w.create('custom_visit', { name: `Order ${name} ${label}`, driver_note: 'Gate 3' }, { route: route.recordId });
    const stepVisit = await visit('step');
    const handVisit = await visit('hand');
    const delivery = await w.create('custom_delivery', { name: `D-${name}` }, { visit: stepVisit.recordId });
    return { stepVisit, handVisit, delivery };
}
(0, node_test_1.default)('C1: a rule on Send out that reads a linked record decides the stepped move exactly as the by-hand press (guard read set, amendment 1a)', async () => {
    const seen = {};
    for (const [name, driver] of [
        ['filled', 'Sam'],
        ['empty', null],
    ]) {
        const s = await routeScene(`c1-${name}`, driver);
        const { prepared, confirm } = await stepped(linked_step_fixture_js_1.completeOp, s.delivery.recordId);
        strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
        seen[name] = {
            stepped: await outcomeOf(confirm),
            byHand: await outcomeOf(() => byHand('custom_visit_action_send_out', s.handVisit.recordId)),
        };
        // Nothing half-done: the visit is Out exactly when the press moved.
        strict_1.default.equal(await stateOf('custom_visit', s.stepVisit.recordId, VISIT_STATE), seen[name].stepped === 'moved' ? OUT : RESERVED);
    }
    strict_1.default.deepEqual(seen.filled, { stepped: 'moved', byHand: 'moved' }, 'the stepped move did not read the linked record as the by-hand press does');
    strict_1.default.deepEqual(seen.empty, {
        stepped: `refused: ${linked_move_controls_fixture_js_1.routeMessage}`,
        byHand: seen.empty.byHand,
    });
    strict_1.default.match(seen.empty.byHand, /^refused: /u);
    strict_1.default.notEqual(linked_move_controls_fixture_js_1.routeMessage, linked_move_fixture_js_1.sendOutMessage);
});
// ------------------------------------------------------------- C2
/**
 * Close a Trip. Its update precondition (Status is not closed) holds on the
 * prior and the projected image alike, so no press can close it; the row is
 * planted, as a header closed by any other path would be. The guard is what
 * is under test, not how the header got there.
 */
async function closeTrip(recordId) {
    const { admin } = await (shared ??= openWorld());
    const tables = (await admin.query("SELECT table_name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name='record_id'")).rows;
    for (const { table_name } of tables) {
        const row = (await admin
            .query(`SELECT * FROM north_star_module."${table_name}" WHERE record_id=$1`, [recordId])
            .catch(() => ({ rows: [] }))).rows[0];
        const column = row && Object.keys(row).find((key) => row[key] === 'open');
        if (!column)
            continue;
        await admin.query(`UPDATE north_star_module."${table_name}" SET "${column}"='closed' WHERE record_id=$1`, [recordId]);
        return;
    }
    throw new Error('the trip row was not found');
}
/** A Trip (open, or closed after its stops are added) with two stops; a
 * Dispatch linked to the first, whose Close also does Finish on it. */
async function tripScene(name, closed) {
    const w = await world();
    const trip = await w.create('custom_trip', {
        name: `Trip ${name}`,
        status: 'open',
    });
    const stop = (line) => w.create('custom_trip_lines', { line_number: String(line), description: `${name} ${String(line)}` }, { parent: trip.recordId });
    const stepStop = await stop(1);
    const handStop = await stop(2);
    const dispatch = await w.create('custom_dispatch', { name: `Dispatch ${name}` }, { stop: stepStop.recordId });
    if (closed)
        await closeTrip(trip.recordId);
    return { stepStop, handStop, dispatch };
}
(0, node_test_1.default)('C2: a line B is moved under its header guard exactly as by hand -- a closed Trip refuses the stepped Finish, an open one lets it through (parent guards, amendment 1b)', async () => {
    const seen = {};
    for (const [name, closed] of [
        ['open', false],
        ['closed', true],
    ]) {
        const s = await tripScene(`c2-${name}`, closed);
        const { prepared, confirm } = await stepped(linked_move_controls_fixture_js_1.closeOp, s.dispatch.recordId);
        // The review reads B's own state only; the header guard runs at confirm.
        strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'move', JSON.stringify(prepared.review));
        strict_1.default.equal(prepared.review.moveLines?.[0]?.fromStateId, PLANNED, JSON.stringify(prepared.review));
        seen[name] = {
            stepped: await outcomeOf(confirm),
            byHand: await outcomeOf(() => byHand('custom_trip_lines_action_finish', s.handStop.recordId)),
        };
        strict_1.default.equal(await stateOf('custom_trip_lines', s.stepStop.recordId, STOP_STATE), seen[name].stepped === 'moved' ? DONE : PLANNED);
    }
    strict_1.default.deepEqual(seen.open, { stepped: 'moved', byHand: 'moved' });
    strict_1.default.match(seen.closed.byHand, /^refused: /u, seen.closed.byHand);
    strict_1.default.notEqual(seen.closed.stepped, 'moved', 'the stepped move ignored the header guard the by-hand press obeys');
});
// ------------------------------------------- CALCULATIONS-JOINT-1
(0, node_test_1.default)('CALCULATIONS-JOINT-1: a stepped move of a line refreshes the total its header stores, as the by-hand move does', async () => {
    const w = await world();
    const round = await w.create('custom_round', { name: 'Round' });
    const call = (line, hours) => w.create('custom_round_lines', { line_number: String(line), description: `Call ${line}`, hours }, { parent: round.recordId });
    const handCall = await call(1, '2');
    const stepCall = await call(2, '3');
    const errand = await w.create('custom_errand', { name: 'Errand' }, { call: stepCall.recordId });
    const hoursDone = async () => Number((await w.read('custom_round', round.recordId)).values[`${agent_world_js_1.NS}:field.custom_round_hours_done`] ?? 0);
    strict_1.default.equal(await hoursDone(), 0);
    await byHand('custom_round_lines_action_finish', handCall.recordId);
    strict_1.default.equal(await hoursDone(), 2, 'the by-hand move left the total stale');
    const { confirm } = await stepped(linked_move_controls_fixture_js_1.errandCloseOp, errand.recordId);
    await confirm();
    strict_1.default.equal(await hoursDone(), 5, 'a stepped move of a line left the total its header stores stale');
});
// ------------------------------------------------------------- C12
const WORKFLOW = 'visit-sent-out';
/** Save a workflow on "Visit moved Reserved -> Out" (it does nothing). */
async function subscribeSendOut() {
    const w = await world();
    const { admin } = await (shared ??= openWorld());
    const { tenantId, environmentId } = w.runtime.identity;
    const approver = (await admin.query('SELECT approving_human_id FROM platform.release_approvals WHERE tenant_id=$1 AND environment_id=$2 AND approving_human_id IS NOT NULL LIMIT 1', [tenantId, environmentId])).rows[0].approving_human_id;
    const operator = await (0, composed_application_runtime_js_1.trustedContext)({
        ...w.runtime.identity,
        principalId: approver,
    });
    const trigger = schemas_js_1.RecordTransitionedTriggerSchema.parse({
        kind: 'recordTransitioned',
        triggerVersion: 'v1',
        recordTypeId: linked_move_fixture_js_1.visitId,
        toStateId: OUT,
        fromStateId: RESERVED,
    });
    const runtimePool = (0, composed_application_runtime_js_1.rolePool)(w.databaseUrl, 'north_star_runtime', 2);
    const customization = await (0, composition_root_js_1.openCustomizeService)({
        databaseUrl: w.databaseUrl,
        compiledApplication: w.compiledApplication,
        tenantSlug: w.tenantSlug,
    });
    try {
        const gateways = new workflow_gateway_js_1.PostgresWorkflowGateway(runtimePool, inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS);
        const grants = { queries: [], operations: [] };
        const sdk = (0, workflow_sdk_js_1.generateWorkflowSdk)(await gateways.loadView(operator), grants, undefined, undefined, trigger);
        const body = 'void event;';
        const bodyDigest = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, (client) => (0, workflow_bundle_js_1.storeWorkflowBundle)(client, operator, {
            body,
            executable: (0, workflow_compile_js_1.compileWorkflowBody)(body, sdk).executable,
            authoredBy: operator.principalId,
            fixtures: [
                {
                    event: {
                        type: 'recordTransitioned',
                        eventId: (0, node_crypto_1.randomUUID)(),
                        recordTypeId: linked_move_fixture_js_1.visitId,
                        recordId: (0, node_crypto_1.randomUUID)(),
                        fromStateId: RESERVED,
                        toStateId: OUT,
                        legalEntityId: agent_world_js_1.COMPANY,
                    },
                    effects: [],
                },
            ],
        }));
        const service = customization.service;
        const draft = await service.draft({
            kind: 'saveWorkflow',
            workflow: {
                schemaVersion: 'v6',
                workflowId: WORKFLOW,
                trigger,
                bodyDigest,
                grants,
            },
        }, 'conversationalAi');
        strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
        await service.approve(draft.patchId, draft.workflowReviewDigest);
        await service.activate(draft.patchId);
    }
    finally {
        await customization.close();
        await runtimePool.end();
    }
}
(0, node_test_1.default)('C12: a workflow on "Visit moved Reserved -> Out" starts exactly once after a stepped confirm, and once after a by-hand press (review item 2)', async () => {
    // Runs last in the shared world: it activates a workflow on the release.
    await subscribeSendOut();
    const w = await world();
    const { admin } = await (shared ??= openWorld());
    const s = await routeScene('c12', 'Sam');
    const { prepared, confirm } = await stepped(linked_step_fixture_js_1.completeOp, s.delivery.recordId);
    strict_1.default.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
    strict_1.default.equal((await confirm()).outcome, 'succeeded');
    await byHand('custom_visit_action_send_out', s.handVisit.recordId);
    for (const visit of [s.stepVisit, s.handVisit])
        strict_1.default.equal(await stateOf('custom_visit', visit.recordId, VISIT_STATE), OUT);
    const workerPool = (0, composed_application_runtime_js_1.rolePool)(w.databaseUrl, 'north_star_workflow_worker', 2);
    try {
        const consumer = new workflow_consumer_js_1.PostgresWorkflowConsumer(workerPool);
        const scope = {
            tenant_id: w.runtime.identity.tenantId,
            environment_id: w.runtime.identity.environmentId,
        };
        const claimed = await consumer.claim(scope);
        strict_1.default.equal(await consumer.claim(scope), 0, 'a second poll started more');
        const started = (await admin.query(`SELECT trigger_record_id::text, count(*)::int AS n FROM platform.workflow_instances
          WHERE workflow_id=$1 GROUP BY trigger_record_id`, [WORKFLOW])).rows;
        const runsOn = (recordId) => started.find((row) => row.trigger_record_id === recordId)?.n ?? 0;
        strict_1.default.deepEqual({
            stepped: runsOn(s.stepVisit.recordId),
            byHand: runsOn(s.handVisit.recordId),
            claimed,
        }, { stepped: 1, byHand: 1, claimed: 2 }, 'the workflow on the visit did not start exactly once per move');
    }
    finally {
        await workerPool.end();
    }
});
