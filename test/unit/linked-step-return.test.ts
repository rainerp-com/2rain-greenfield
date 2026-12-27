/**
 * LINKED-STEP S2 (docs/design-notes/LINKED-STEP.md §11 S2, rulings Q8, R1-R4):
 * Return is the second linkable operation on the same member. Completing a
 * Pickup, confirmed by a person, also does Return on the booking of the Visit
 * it links to. Here: the member and admission, rung 108, the preview, the
 * outcome the booking state gives, the one command (no quantity, no time),
 * the writer's compares, and the page's lines. The engine, billing and the
 * start guard are pinned in test/postgres/linked-step-return.test.ts.
 */
import { OPERATION_CATALOG_PAYLOAD_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';

import { mergedSteps } from '../../packages/canonical-model/src/merged-steps.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  linkedStepLine,
  linkedStepRunLine,
} from '../../apps/web/src/linked-step-review.js';
import {
  compiledLinkedSteps,
  declaresLinkedReturn,
  LINKED_STEP_OPERATION_READER,
  LINKED_STEP_RETURN_OPERATION_READER,
  postingOperationReaderFloors,
} from '../../packages/canonical-model/src/index.js';
import {
  compileInSandbox,
  serializeRelease,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  LinkedStepRefusalError,
  linkedStepBooking,
  linkedStepOutcome,
  prepareLinkedSteps,
  runLinkedSteps,
  type LinkedStepState,
} from '../../packages/postgres-provider/src/linked-step-runner.js';
import {
  linkedReturnAuthored,
  linkedStepAuthored,
  linkedStepBase,
  linkedStepChain,
  pickupCompleteOp,
  pickupId,
  pickupPatches,
  pickupVisit,
  returnOp,
  returnStep,
  returnStepId,
} from '../helpers/linked-step-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const visit = `${NS}:entity.custom_visit`;
const u = (n: number) =>
  `76000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// ------------------------------------------------------------ the member

test('S2: addLinkedStep takes Return on the same member; the move compiles its step and rides rung 108', () => {
  const d = linkedReturnAuthored();
  const machine = (d.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === pickupId,
  )!;
  assert.deepEqual((machine.transitions as Row[])[0]!.linkedSteps, [
    {
      kind: 'linkedStep',
      operationId: returnOp,
      relationId: pickupVisit,
      schemaVersion: 'v6',
      stepId: returnStepId,
      time: 'confirmation',
      whenLinkEmpty: 'stop',
    },
  ]);
  const compiled = compiledLinkedSteps(d as never);
  assert.equal(compiled.problem, null);
  assert.deepEqual(compiled.moves.get(pickupCompleteOp), [
    {
      operationId: returnOp,
      relationId: pickupVisit,
      stepId: returnStepId,
      targetEntityId: visit,
      time: 'confirmation',
      whenLinkEmpty: 'stop',
    },
  ]);
  // A runtime at rung 103 reads Hand over only; a Return step asks for 108.
  assert.ok(declaresLinkedReturn(mergedSteps(d)));
  assert.ok(
    postingOperationReaderFloors(d).every(
      (floor) => floor >= LINKED_STEP_RETURN_OPERATION_READER,
    ),
  );
  const handOverOnly = linkedStepAuthored();
  assert.equal(declaresLinkedReturn(mergedSteps(handOverOnly)), false);
  assert.ok(LINKED_STEP_RETURN_OPERATION_READER > LINKED_STEP_OPERATION_READER);
});

test('S2 admission: only Hand over or Return on a unit or pool role; a class Return is refused by name', () => {
  const refusal = (mutate: (d: Row) => void) => {
    const d = structuredClone(linkedReturnAuthored());
    mutate(d);
    return compiledLinkedSteps(d as never).problem?.rule;
  };
  const step = (d: Row) =>
    (
      (
        (d.stateMachines as Row[]).find(
          (m) => (m.entity as Row).targetId === pickupId,
        )!.transitions as Row[]
      )[0]!.linkedSteps as Row[]
    )[0]!;
  assert.equal(
    refusal((d) => {
      step(d).operationId = `${NS}:operation.custom_visit_rental_hold`;
    }),
    'A linked step does Hand over or Return on a unit or pool booking of the linked record type.',
  );
  assert.equal(
    refusal((d) => {
      const op = (d.operations as Row[]).find(
        (o) => o.operationId === returnOp,
      )!;
      (op.booking as Row).kind = 'class';
    }),
    'A linked step cannot hand over or return a class booking.',
  );
  // Any other fulfilment command (pause, swap, ...) is not linkable.
  assert.equal(
    refusal((d) => {
      const op = (d.operations as Row[]).find(
        (o) => o.operationId === returnOp,
      )!;
      (op.booking as Row).operation = 'pause';
    }),
    'A linked step does Hand over or Return on a unit or pool booking of the linked record type.',
  );
});

test('S2: the approver reads the Return preview sentence and the standing line', async () => {
  const authoredPath = resolve('apps/web/release/app.authored.json');
  const base = linkedStepBase();
  const { before, step } = linkedStepChain(base);
  const compiled = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: [...before, step, ...pickupPatches(), returnStep()],
    tip: serializeRelease(
      parseCompiledApplication(
        readCompiledRelease(
          resolve('apps/web/release/app.compiled'),
        ) as unknown,
      ).application,
    ),
  });
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled).slice(0, 1500),
  );
  const lines = (
    compiled as {
      steps: readonly { rendered: { lines: readonly string[] } }[];
    }
  ).steps.at(-1)!.rendered.lines;
  assert.ok(
    lines.includes(
      "When a person moves a Pickup to Completed, that same confirmation also returns the Equipment on the Visit it links to (Return), all of it that is out, recorded when they confirm. If the person's review showed it already returned on that visit's booking, and nothing changed before they confirm, the pickup completes and both records say who returned it and when. If it cannot be returned — it is not out, or there is no booking — the pickup does not move.",
    ),
    lines.join('\n'),
  );
  assert.ok(
    lines.includes(
      'A person confirms; no workflow or assistant can do this step on its own.',
    ),
  );
});

// ------------------------------------------------------------ the step

const live = {
  bookingId: u(20),
  state: 'inUse' as const,
  kind: 'unit',
  revision: 3,
  resourceId: u(30),
  agreed: { start: '2031-03-04T09:00:00Z', end: '2031-03-04T17:00:00Z' },
  handedOverAt: '2031-03-04T09:12:00Z',
  handedOverBy: u(50),
};
const returned = {
  bookingId: u(20),
  state: 'returned',
  revision: 4,
  resourceId: u(30),
  returnedAt: '2031-03-04T15:00:00Z',
  returnedBy: u(51),
  returnedByName: 'Kim',
};
const state = (over: Partial<LinkedStepState> = {}): LinkedStepState => ({
  ownerCompany: u(10),
  ownerRevision: 3,
  mayHandOver: true,
  operation: 'return',
  now: '2031-03-04T16:00:00Z',
  latestState: null,
  latest: null,
  live,
  ...over,
});

test('S2: the booking state gives one Return outcome; already returned only with its return row; permission on every branch', () => {
  assert.equal(linkedStepOutcome(state()), 'return');
  // Return has no hours check: after the booked hours the unit still comes back.
  assert.equal(
    linkedStepOutcome(state({ now: '2031-03-05T09:00:00Z' })),
    'return',
  );
  // An imported in-use booking (no hand-over row) can still be returned.
  assert.equal(
    linkedStepOutcome(
      state({ live: { ...live, handedOverAt: null, handedOverBy: null } }),
    ),
    'return',
  );
  for (const held of ['hold', 'confirmed'] as const)
    assert.equal(
      linkedStepOutcome(state({ live: { ...live, state: held } })),
      'notOut',
    );
  const none = { live: null, latestState: 'returned' };
  assert.equal(
    linkedStepOutcome(state({ ...none, latest: returned })),
    'alreadyReturned',
  );
  assert.deepEqual(linkedStepBooking(state({ ...none, latest: returned })), {
    bookingId: u(20),
    revision: 4,
    outcome: 'alreadyReturned',
  });
  // No return row (an imported returned booking): nobody to name, no booking.
  assert.equal(
    linkedStepOutcome(
      state({
        ...none,
        latest: { ...returned, returnedAt: null, returnedBy: null },
      }),
    ),
    'noBooking',
  );
  assert.equal(
    linkedStepOutcome(
      state({
        live: null,
        latestState: 'cancelled',
        latest: { ...returned, state: 'cancelled' },
      }),
    ),
    'noBooking',
  );
  assert.equal(linkedStepOutcome(state({ live: null })), 'noBooking');
  // R4: the Return permission, on both branches.
  assert.equal(linkedStepOutcome(state({ mayHandOver: false })), 'permission');
  assert.equal(
    linkedStepOutcome(state({ ...none, latest: returned, mayHandOver: false })),
    'permission',
  );
  // S1 is unchanged when the role is Hand over.
  assert.equal(
    linkedStepOutcome(state({ operation: 'start', live })),
    'alreadyOut',
  );
});

const compiledStep = {
  operationId: returnOp,
  relationId: pickupVisit,
  stepId: returnStepId,
  targetEntityId: visit,
  time: 'confirmation' as const,
  whenLinkEmpty: 'stop' as const,
};
const moveDefinition = {
  operationId: pickupCompleteOp,
  effect: {
    kind: 'transitionStateEffect',
    entity: { targetId: pickupId },
    linkedSteps: [compiledStep],
  },
} as never;
const reviewed = (expect: 'return' | 'alreadyReturned', revision: number) => ({
  stepId: returnStepId,
  targetRecordId: u(40),
  targetRevision: 3,
  bookingId: u(20),
  bookingRevision: revision,
  expect,
});

test('S2: the Return command is built once, with no quantity, time or reason; already returned attests nothing (R3)', async () => {
  const attested: unknown[][] = [];
  const authority = (expect: 'return' | 'alreadyReturned') => ({
    verify: () => u(1),
    reviewedInput: () => ({
      linkedSteps: [reviewed(expect, expect === 'return' ? 3 : 4)],
    }),
    approvalPool: {
      query: async (_text: string, values: unknown[]) => {
        attested.push(values);
        return { rows: [] };
      },
    },
  });
  const request = {
    input: { recordId: u(41) },
    idempotencyKey: u(60),
    channel: 'UI',
    confirmationGrant: 'token',
    context: { tenantId: u(2), environmentId: u(3), principalId: u(50) },
    view: {
      release: { releaseId: 'r' },
      pointer: { fence: 1 },
      // DELIVER-UNIT-1: a release in which this role moves no stock.
      projections: {
        operation: {
          payload: {
            kind: 'operationCatalogPayload',
            schemaVersion: OPERATION_CATALOG_PAYLOAD_VERSION,
            operations: [],
          },
        },
      },
    },
  } as never;
  const actor = {
    actor: { executionPrincipal: { kind: 'HUMAN', principalId: u(50) } },
  } as never;
  const plan = await prepareLinkedSteps(
    authority('return') as never,
    request,
    moveDefinition,
    actor,
  );
  assert.equal(attested.length, 1);
  // Q8: no returnedQuantity -- the engine returns what is out.
  assert.deepEqual(plan.steps[0]!.command, {
    bookingId: u(20),
    bookingRevision: 3,
    recordId: u(40),
    expectedOwnerRevision: 3,
    expectedRevision: 3,
  });
  // The same bytes go to the attest and, later, to booking_apply.
  assert.equal(attested[0]![7], returnOp);
  assert.deepEqual(attested[0]![9], plan.steps[0]!.command);
  const done = await prepareLinkedSteps(
    authority('alreadyReturned') as never,
    request,
    moveDefinition,
    actor,
  );
  assert.equal(attested.length, 1, 'an already-returned step attested a grant');
  assert.equal(done.steps[0]!.command, undefined);
});

/** A scripted client: the state read says one thing; the writer records. */
function scripted(read: LinkedStepState) {
  const calls: { text: string; values: unknown[] }[] = [];
  const client = {
    query: async (text: string, values: unknown[] = []) => {
      calls.push({ text, values });
      if (text.includes('booking_linked_state'))
        return { rows: [{ state: read }] };
      if (text.includes('record_linked_step_run'))
        return {
          rows: [
            {
              result: {
                handedOverBy: u(51),
                handedOverAt: '2031-03-04T15:00:00Z',
              },
            },
          ],
        };
      if (text.includes('booking_apply')) return { rows: [{ result: {} }] };
      return {
        rows: [{ revision: '2', company: u(10), target: u(40) }],
      };
    },
  };
  return { client: client as never, calls };
}
const storageOf = {
  entities: [
    {
      entityId: pickupId,
      physicalTableName: 'custom_pickup',
      legalEntity: { column: 'legal_entity_id' },
      recordIdentity: { column: 'record_id' },
      optimisticRevision: { column: 'revision' },
      archive: { archivedAtColumn: 'archived_at' },
    },
  ],
  relations: [
    {
      relationId: pickupVisit,
      sourceEntityId: pickupId,
      targetEntityId: visit,
      relationColumn: { physicalName: 'custom_pickup_visit' },
    },
  ],
};
const run = (
  client: never,
  expect: 'return' | 'alreadyReturned',
  revision: number,
) =>
  runLinkedSteps(
    client,
    storageOf as never,
    {
      input: { recordId: u(41) },
      idempotencyKey: u(60),
      channel: 'UI',
      view: {
        release: { releaseId: 'r' },
        pointer: { fence: 1 },
        // DELIVER-UNIT-1: a release in which this role moves no stock.
        projections: {
          operation: {
            payload: {
              kind: 'operationCatalogPayload',
              schemaVersion: OPERATION_CATALOG_PAYLOAD_VERSION,
              operations: [],
            },
          },
        },
      },
    } as never,
    moveDefinition,
    {
      human: u(50),
      steps: [
        {
          compiled: compiledStep,
          reviewed: reviewed(expect, revision),
          ...(expect === 'return'
            ? {
                requestKey: u(70),
                grantId: u(71),
                command: { bookingId: u(20) },
              }
            : {}),
        },
      ],
    },
    u(10),
    { actor: {}, requestId: 'q' } as never,
    'p',
    (body) => body(),
  );

test('S2 writer: Return applies and records "returned"; reviewed already returned records without the engine; a Return made after a "will return" review is stale', async () => {
  const out = scripted(state());
  const runs = await run(out.client, 'return', 3);
  assert.equal(runs[0]!.outcome, 'returned');
  assert.ok(out.calls.some((c) => c.text.includes('booking_apply')));
  const join = out.calls.find((c) =>
    c.text.includes('record_linked_step_run'),
  )!;
  assert.equal(join.values[6], 'returned');

  const back = scripted(
    state({ live: null, latestState: 'returned', latest: returned }),
  );
  const done = await run(back.client, 'alreadyReturned', 4);
  assert.equal(done[0]!.outcome, 'alreadyReturned');
  assert.equal(
    back.calls.some((c) => c.text.includes('booking_apply')),
    false,
    'an already-returned step called the engine',
  );

  // R1: reviewed "will return" (revision 3); returned by hand since (revision 4).
  const raced = scripted(
    state({ live: null, latestState: 'returned', latest: returned }),
  );
  await assert.rejects(run(raced.client, 'return', 3), (error: unknown) => {
    assert.ok(error instanceof LinkedStepRefusalError, String(error));
    assert.equal(error.reason, 'stale');
    return true;
  });
  assert.equal(
    raced.calls.some(
      (c) =>
        c.text.includes('booking_apply') ||
        c.text.includes('record_linked_step_run'),
    ),
    false,
  );

  // R4: the Return permission is required on the already-returned branch.
  const barred = scripted(
    state({
      live: null,
      latestState: 'returned',
      latest: returned,
      mayHandOver: false,
    }),
  );
  await assert.rejects(
    run(barred.client, 'alreadyReturned', 4),
    (error: unknown) => {
      assert.ok(error instanceof LinkedStepRefusalError, String(error));
      assert.equal(error.reason, 'permission');
      return true;
    },
  );
});

test('S2 page: will return, already returned, not out and no permission read apart; B shows who returned and from which pickup', () => {
  const names = {
    step: 'return rental unit',
    target: 'Visit',
    targetName: 'Order A',
    unitName: 'U-7',
    unitRole: 'equipment',
    zone: 'America/Toronto',
    source: 'pickup',
    move: 'complete',
  };
  const line = (outcome: string, extra: Row = {}) =>
    linkedStepLine(
      {
        stepId: returnStepId,
        operationId: returnOp,
        targetEntityId: visit,
        targetRecordId: u(40),
        operation: 'return',
        outcome: outcome as never,
        ...extra,
      },
      names,
    );
  assert.equal(
    line('return', { viewerName: 'Sam' }),
    'This will also return rental unit U-7 on Visit Order A (all of it that is out), recorded as Sam when you confirm.',
  );
  assert.equal(
    line('alreadyReturned', {
      returnedByName: 'Kim',
      returnedAt: '2031-03-04T15:00:00Z',
    }),
    'U-7 was already returned on Visit Order A by Kim at 4 March 2031, 10:00. Confirming records that, as you; nothing is returned again.',
  );
  assert.equal(
    line('notOut'),
    "U-7 isn't out on Visit Order A yet, so there is nothing to return.",
  );
  assert.equal(line('permission'), "You can't return on visits.");
  assert.equal(
    line('noBooking', { latestState: 'returned' }),
    'The booking on Visit Order A was returned, and no return was recorded.',
  );
  assert.equal(line('refused'), 'Visit Order A could not be returned.');
  const run = {
    stepId: returnStepId,
    aRecord: u(41),
    aOperation: pickupCompleteOp,
    bRecord: u(40),
    handedOverBy: u(51),
    handedOverByName: 'Kim',
    handedOverAt: '2031-03-04T15:00:00Z',
    humanId: u(50),
    humanName: 'Sam',
    createdAt: '2031-03-04T16:00:00Z',
  };
  assert.equal(
    linkedStepRunLine(
      { ...run, outcome: 'returned' },
      'Pickup P-1',
      'Complete',
      'America/Toronto',
    ),
    'Returned by Kim at 4 March 2031, 10:00, from Pickup P-1.',
  );
  assert.equal(
    linkedStepRunLine(
      { ...run, outcome: 'alreadyReturned' },
      'Pickup P-1',
      'Complete',
      'America/Toronto',
    ),
    'Pickup P-1 (Complete) on 4 March 2031, 11:00; already returned by Kim at 4 March 2031, 10:00.',
  );
});
