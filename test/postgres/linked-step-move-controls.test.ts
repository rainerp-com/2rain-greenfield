// postgres-suite: postgres-215 (estimate 254 s)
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
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';
import pg from 'pg';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type LinkedStepPreview,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import {
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { compileWorkflowBody } from '../../packages/postgres-provider/src/workflow-compile.js';
import { PostgresWorkflowConsumer } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import { storeWorkflowBundle } from '../../packages/postgres-provider/src/workflow-bundle.js';
import { generateWorkflowSdk } from '../../packages/postgres-provider/src/workflow-sdk.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { RecordTransitionedTriggerSchema } from '../../packages/canonical-model/src/schemas.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { manager, visitWorld } from '../helpers/booking-slot-ui-world.js';
import { completeOp } from '../helpers/linked-step-fixture.js';
import { sendOutMessage, visitId } from '../helpers/linked-move-fixture.js';
import {
  closeOp,
  errandCloseOp,
  linkedMoveControlsRelease,
  routeMessage,
} from '../helpers/linked-move-controls-fixture.js';

type Prepared = {
  readonly review: LinkedStepPreview;
  readonly input?: Record<string, ImmutableJsonValue>;
  readonly grant?: string;
};
const RESERVED = `${NS}:state.custom_visit_reserved`;
const OUT = `${NS}:state.custom_visit_out`;
const VISIT_STATE = `${NS}:derived_state_field.machine.custom_visit`;
const PLANNED = `${NS}:state.custom_trip_lines_planned`;
const DONE = `${NS}:state.custom_trip_lines_done`;
const STOP_STATE = `${NS}:derived_state_field.machine.custom_trip_lines`;

type Shared = Awaited<ReturnType<typeof openWorld>>;
async function openWorld() {
  const opened = await visitWorld(
    'linked-move-controls',
    linkedMoveControlsRelease(),
  );
  const admin = new pg.Pool({ connectionString: opened.world.databaseUrl });
  admin.on('error', () => undefined);
  return { ...opened, admin };
}
let shared: Promise<Shared> | undefined;
const world = async () => (await (shared ??= openWorld())).world;
after(async () => {
  if (!shared) return;
  const w = await shared;
  await w.admin.end();
  await w.world.close().catch(() => undefined);
});

/** Review A's move (operation `op`, record `recordId`), then confirm it. */
async function stepped(op: string, recordId: string) {
  const w = await world();
  const prepared = (await w.runtime.entry.run(manager, (view) =>
    w.runtime.operationGateway.prepareMoveReview(
      view,
      w.runtime.operationMediation.issueInvocation(view, 'UI'),
      op,
      recordId,
      COMPANY,
    ),
  )) as Prepared;
  const confirm = () =>
    w.runtime.entry.run(manager, (view) =>
      w.runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId: op,
          input: prepared.input ?? null,
          idempotencyKey: randomUUID(),
          confirmationGrant: prepared.grant ?? null,
        },
        w.runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
  return { prepared, confirm };
}
/** The outcome of a press: `moved`, or the refusal's code and message. */
async function outcomeOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
    return 'moved';
  } catch (error) {
    const e = error as {
      code?: string;
      message?: string;
      details?: { reason?: string; message?: string };
    };
    return `refused: ${String(e.details?.message ?? e.message)}`;
  }
}
const byHand = async (local: string, recordId: string) => {
  const w = await world();
  return w.invoke(local, {
    recordId,
    expectedRevision: (
      await w.read(local.replace(/_action_.*$/u, ''), recordId)
    ).revision,
  });
};
const stateOf = async (local: string, recordId: string, field: string) =>
  (await (await world()).read(local, recordId)).values[field] as string;

// ------------------------------------------------------------- C1

/** A visit linked to a Route (driver or none) and a delivery linked to it. */
async function routeScene(name: string, driver: string | null) {
  const w = await world();
  const route = await w.create(
    'custom_route',
    driver === null ? { name: `R-${name}` } : { name: `R-${name}`, driver },
  );
  const visit = (label: string) =>
    w.create(
      'custom_visit',
      { name: `Order ${name} ${label}`, driver_note: 'Gate 3' },
      { route: route.recordId },
    );
  const stepVisit = await visit('step');
  const handVisit = await visit('hand');
  const delivery = await w.create(
    'custom_delivery',
    { name: `D-${name}` },
    { visit: stepVisit.recordId },
  );
  return { stepVisit, handVisit, delivery };
}

test('C1: a rule on Send out that reads a linked record decides the stepped move exactly as the by-hand press (guard read set, amendment 1a)', async () => {
  const seen: Record<string, { stepped: string; byHand: string }> = {};
  for (const [name, driver] of [
    ['filled', 'Sam'],
    ['empty', null],
  ] as const) {
    const s = await routeScene(`c1-${name}`, driver);
    const { prepared, confirm } = await stepped(
      completeOp,
      s.delivery.recordId,
    );
    assert.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
    seen[name] = {
      stepped: await outcomeOf(confirm),
      byHand: await outcomeOf(() =>
        byHand('custom_visit_action_send_out', s.handVisit.recordId),
      ),
    };
    // Nothing half-done: the visit is Out exactly when the press moved.
    assert.equal(
      await stateOf('custom_visit', s.stepVisit.recordId, VISIT_STATE),
      seen[name].stepped === 'moved' ? OUT : RESERVED,
    );
  }
  assert.deepEqual(
    seen.filled,
    { stepped: 'moved', byHand: 'moved' },
    'the stepped move did not read the linked record as the by-hand press does',
  );
  assert.deepEqual(seen.empty, {
    stepped: `refused: ${routeMessage}`,
    byHand: seen.empty!.byHand,
  });
  assert.match(seen.empty!.byHand, /^refused: /u);
  assert.notEqual(routeMessage, sendOutMessage);
});

// ------------------------------------------------------------- C2

/**
 * Close a Trip. Its update precondition (Status is not closed) holds on the
 * prior and the projected image alike, so no press can close it; the row is
 * planted, as a header closed by any other path would be. The guard is what
 * is under test, not how the header got there.
 */
async function closeTrip(recordId: string) {
  const { admin } = await (shared ??= openWorld());
  const tables = (
    await admin.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name='record_id'",
    )
  ).rows;
  for (const { table_name } of tables) {
    const row = (
      await admin
        .query<Record<string, unknown>>(
          `SELECT * FROM north_star_module."${table_name}" WHERE record_id=$1`,
          [recordId],
        )
        .catch(() => ({ rows: [] }))
    ).rows[0];
    const column = row && Object.keys(row).find((key) => row[key] === 'open');
    if (!column) continue;
    await admin.query(
      `UPDATE north_star_module."${table_name}" SET "${column}"='closed' WHERE record_id=$1`,
      [recordId],
    );
    return;
  }
  throw new Error('the trip row was not found');
}

/** A Trip (open, or closed after its stops are added) with two stops; a
 * Dispatch linked to the first, whose Close also does Finish on it. */
async function tripScene(name: string, closed: boolean) {
  const w = await world();
  const trip = await w.create('custom_trip', {
    name: `Trip ${name}`,
    status: 'open',
  });
  const stop = (line: number) =>
    w.create(
      'custom_trip_lines',
      { line_number: String(line), description: `${name} ${String(line)}` },
      { parent: trip.recordId },
    );
  const stepStop = await stop(1);
  const handStop = await stop(2);
  const dispatch = await w.create(
    'custom_dispatch',
    { name: `Dispatch ${name}` },
    { stop: stepStop.recordId },
  );
  if (closed) await closeTrip(trip.recordId);
  return { stepStop, handStop, dispatch };
}

test('C2: a line B is moved under its header guard exactly as by hand -- a closed Trip refuses the stepped Finish, an open one lets it through (parent guards, amendment 1b)', async () => {
  const seen: Record<string, { stepped: string; byHand: string }> = {};
  for (const [name, closed] of [
    ['open', false],
    ['closed', true],
  ] as const) {
    const s = await tripScene(`c2-${name}`, closed);
    const { prepared, confirm } = await stepped(closeOp, s.dispatch.recordId);
    // The review reads B's own state only; the header guard runs at confirm.
    assert.equal(
      prepared.review.moveLines?.[0]?.outcome,
      'move',
      JSON.stringify(prepared.review),
    );
    assert.equal(
      prepared.review.moveLines?.[0]?.fromStateId,
      PLANNED,
      JSON.stringify(prepared.review),
    );
    seen[name] = {
      stepped: await outcomeOf(confirm),
      byHand: await outcomeOf(() =>
        byHand('custom_trip_lines_action_finish', s.handStop.recordId),
      ),
    };
    assert.equal(
      await stateOf('custom_trip_lines', s.stepStop.recordId, STOP_STATE),
      seen[name].stepped === 'moved' ? DONE : PLANNED,
    );
  }
  assert.deepEqual(seen.open, { stepped: 'moved', byHand: 'moved' });
  assert.match(seen.closed!.byHand, /^refused: /u, seen.closed!.byHand);
  assert.notEqual(
    seen.closed!.stepped,
    'moved',
    'the stepped move ignored the header guard the by-hand press obeys',
  );
});

// ------------------------------------------- CALCULATIONS-JOINT-1

test('CALCULATIONS-JOINT-1: a stepped move of a line refreshes the total its header stores, as the by-hand move does', async () => {
  const w = await world();
  const round = await w.create('custom_round', { name: 'Round' });
  const call = (line: number, hours: string) =>
    w.create(
      'custom_round_lines',
      { line_number: String(line), description: `Call ${line}`, hours },
      { parent: round.recordId },
    );
  const handCall = await call(1, '2');
  const stepCall = await call(2, '3');
  const errand = await w.create(
    'custom_errand',
    { name: 'Errand' },
    { call: stepCall.recordId },
  );
  const hoursDone = async () =>
    Number(
      (await w.read('custom_round', round.recordId)).values[
        `${NS}:field.custom_round_hours_done`
      ] ?? 0,
    );
  assert.equal(await hoursDone(), 0);
  await byHand('custom_round_lines_action_finish', handCall.recordId);
  assert.equal(await hoursDone(), 2, 'the by-hand move left the total stale');
  const { confirm } = await stepped(errandCloseOp, errand.recordId);
  await confirm();
  assert.equal(
    await hoursDone(),
    5,
    'a stepped move of a line left the total its header stores stale',
  );
});

// ------------------------------------------------------------- C12

const WORKFLOW = 'visit-sent-out';
/** Save a workflow on "Visit moved Reserved -> Out" (it does nothing). */
async function subscribeSendOut() {
  const w = await world();
  const { admin } = await (shared ??= openWorld());
  const { tenantId, environmentId } = w.runtime.identity;
  const approver = (
    await admin.query<{ approving_human_id: string }>(
      'SELECT approving_human_id FROM platform.release_approvals WHERE tenant_id=$1 AND environment_id=$2 AND approving_human_id IS NOT NULL LIMIT 1',
      [tenantId, environmentId],
    )
  ).rows[0]!.approving_human_id;
  const operator = await trustedContext({
    ...w.runtime.identity,
    principalId: approver,
  });
  const trigger = RecordTransitionedTriggerSchema.parse({
    kind: 'recordTransitioned',
    triggerVersion: 'v1',
    recordTypeId: visitId,
    toStateId: OUT,
    fromStateId: RESERVED,
  });
  const runtimePool = rolePool(w.databaseUrl, 'north_star_runtime', 2);
  const customization = await openCustomizeService({
    databaseUrl: w.databaseUrl,
    compiledApplication: w.compiledApplication,
    tenantSlug: w.tenantSlug,
  });
  try {
    const gateways = new PostgresWorkflowGateway(
      runtimePool,
      INVENTORY_WRITE_INVARIANTS,
    );
    const grants = { queries: [], operations: [] };
    const sdk = generateWorkflowSdk(
      await gateways.loadView(operator),
      grants,
      undefined,
      undefined,
      trigger,
    );
    const body = 'void event;';
    const bodyDigest = await withTrustedRequestTransaction(
      runtimePool,
      operator,
      (client) =>
        storeWorkflowBundle(client, operator, {
          body,
          executable: compileWorkflowBody(body, sdk).executable,
          authoredBy: operator.principalId,
          fixtures: [
            {
              event: {
                type: 'recordTransitioned',
                eventId: randomUUID(),
                recordTypeId: visitId,
                recordId: randomUUID(),
                fromStateId: RESERVED,
                toStateId: OUT,
                legalEntityId: COMPANY,
              },
              effects: [],
            } as never,
          ],
        }),
    );
    const service = customization.service;
    const draft = await service.draft(
      {
        kind: 'saveWorkflow',
        workflow: {
          schemaVersion: 'v6',
          workflowId: WORKFLOW,
          trigger,
          bodyDigest,
          grants,
        },
      } as never,
      'conversationalAi',
    );
    assert.ok(draft.status === 'drafted', JSON.stringify(draft));
    await service.approve(draft.patchId, draft.workflowReviewDigest);
    await service.activate(draft.patchId);
  } finally {
    await customization.close();
    await runtimePool.end();
  }
}

test('C12: a workflow on "Visit moved Reserved -> Out" starts exactly once after a stepped confirm, and once after a by-hand press (review item 2)', async () => {
  // Runs last in the shared world: it activates a workflow on the release.
  await subscribeSendOut();
  const w = await world();
  const { admin } = await (shared ??= openWorld());
  const s = await routeScene('c12', 'Sam');
  const { prepared, confirm } = await stepped(completeOp, s.delivery.recordId);
  assert.equal(prepared.review.moveLines?.[0]?.outcome, 'move');
  assert.equal((await confirm()).outcome, 'succeeded');
  await byHand('custom_visit_action_send_out', s.handVisit.recordId);
  for (const visit of [s.stepVisit, s.handVisit])
    assert.equal(
      await stateOf('custom_visit', visit.recordId, VISIT_STATE),
      OUT,
    );
  const workerPool = rolePool(w.databaseUrl, 'north_star_workflow_worker', 2);
  try {
    const consumer = new PostgresWorkflowConsumer(workerPool);
    const scope = {
      tenant_id: w.runtime.identity.tenantId,
      environment_id: w.runtime.identity.environmentId,
    };
    const claimed = await consumer.claim(scope);
    assert.equal(await consumer.claim(scope), 0, 'a second poll started more');
    const started = (
      await admin.query<{ trigger_record_id: string; n: number }>(
        `SELECT trigger_record_id::text, count(*)::int AS n FROM platform.workflow_instances
          WHERE workflow_id=$1 GROUP BY trigger_record_id`,
        [WORKFLOW],
      )
    ).rows;
    const runsOn = (recordId: string) =>
      started.find((row) => row.trigger_record_id === recordId)?.n ?? 0;
    assert.deepEqual(
      {
        stepped: runsOn(s.stepVisit.recordId),
        byHand: runsOn(s.handVisit.recordId),
        claimed,
      },
      { stepped: 1, byHand: 1, claimed: 2 },
      'the workflow on the visit did not start exactly once per move',
    );
  } finally {
    await workerPool.end();
  }
});
