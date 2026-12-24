/**
 * LINKED-STEP-MOVE slice 1a (docs/design-notes/LINKED-STEP-MOVE.md, Status
 * AMENDED): the Customize member writes a move step, the compiler admits it
 * by M1-M11 with their sentences, the approver's preview sentence, the pure
 * parts of the step (outcome, refusal map), the page's lines, and the
 * architecture of B's run (the by-hand functions, amendment 1).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { mergedSteps } from '../../packages/canonical-model/src/merged-steps.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  linkedMoveLine,
  stateLabelFromId,
} from '../../apps/web/src/linked-step-review.js';
import {
  compiledLinkedSteps,
  declaresLinkedMove,
  LINKED_STEP_MOVE_OPERATION_READER,
  postingOperationReaderFloors,
  ReviewedLinkedSteps,
} from '../../packages/canonical-model/src/index.js';
import { linkedStepProblem } from '../../packages/compiler/src/linked-step-admission.js';
import {
  applyCustomizationPatches,
  compileInSandbox,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  draftLinkedStep,
  linkedStepTargets,
} from '../../packages/customization/src/linked-step.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  LinkedStepRefusalError,
  linkedMoveOutcome,
  refusalForMoveCode,
  runLinkedMove,
  type LinkedMoveHooks,
} from '../../packages/postgres-provider/src/linked-step-runner.js';
import { linkedStepFailureDetails } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { completeOp } from '../helpers/linked-step-fixture.js';
import {
  deliveryId,
  deliveryVisit,
  linkedMoveAuthored,
  linkedMoveChain,
  linkedMoveRelease,
  moveStepId,
  returnOrderOp,
  sendOutOp,
  visitId,
} from '../helpers/linked-move-fixture.js';
import { linkedStepBase } from '../helpers/linked-step-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const machineOf = (d: Row, entity: string) =>
  (d.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === entity,
  )!;
const completeTransition = (d: Row) =>
  (machineOf(d, deliveryId).transitions as Row[])[0]!;
const sendOutTransition = (d: Row) =>
  (machineOf(d, visitId).transitions as Row[]).find(
    (t) => t.label === 'Send out',
  )!;

test('addLinkedStep naming a move writes a move step (operationKind, .move id) and rides its rung', () => {
  const d = linkedMoveAuthored();
  assert.deepEqual(completeTransition(d).linkedSteps, [
    {
      kind: 'linkedStep',
      operationId: sendOutOp,
      relationId: deliveryVisit,
      schemaVersion: 'v6',
      stepId: moveStepId,
      time: 'confirmation',
      whenLinkEmpty: 'stop',
      operationKind: 'move',
    },
  ]);
  assert.ok(declaresLinkedMove(mergedSteps(d)));
  const compiled = compiledLinkedSteps(d as never);
  assert.equal(compiled.problem, null);
  assert.deepEqual(compiled.moves.get(completeOp), [
    {
      operationId: sendOutOp,
      relationId: deliveryVisit,
      stepId: moveStepId,
      targetEntityId: visitId,
      time: 'confirmation',
      whenLinkEmpty: 'stop',
      operationKind: 'move',
    },
  ]);
  assert.ok(
    postingOperationReaderFloors(d).includes(LINKED_STEP_MOVE_OPERATION_READER),
  );
  const release = parseCompiledApplication(linkedMoveRelease()).application;
  const text = release.compiled.stagedArtifacts
    .map((artifact) => Buffer.from(artifact.canonicalBytes).toString())
    .join('\n');
  assert.match(text, /"operationKind":"move"/u);
  assert.match(text, /"kind":"linkedStepWitness"/u);
});

test('LINKED-MOVE-REDO-1: the Customize form and the assistant list the move and draft the same member', () => {
  const base = linkedStepBase();
  const { before, step } = linkedMoveChain(base);
  const ready = applyCustomizationPatches(base, before);
  assert.equal(ready.status, 'applied', JSON.stringify(ready).slice(0, 400));
  const targets = linkedStepTargets(ready.authored);
  const delivery = targets.find((t) => t.entityId === deliveryId);
  assert.ok(delivery, JSON.stringify(targets));
  const offered = delivery.steps.filter((s) => s.link === deliveryVisit);
  // Both Visit moves a person confirms are listed, beside any booking step.
  assert.ok(offered.some((s) => s.operation === sendOutOp));
  assert.ok(offered.some((s) => s.operation === returnOrderOp));
  // The screen form and the drafter turn the listed choice into the same
  // member the patch names, and it applies to the same definition.
  const member = draftLinkedStep(targets, {
    kind: 'addLinkedStep',
    entity: deliveryId,
    action: 'Complete',
    link: deliveryVisit,
    operation: sendOutOp,
  });
  assert.deepEqual(member, step);
  const applied = applyCustomizationPatches(base, [
    ...before,
    member as CustomizationPatch,
  ]);
  assert.equal(applied.status, 'applied');
  assert.equal(compiledLinkedSteps(applied.authored as never).problem, null);
  // LINKED-STEP-MOVE-2 (M2 lifted): a Visit move that needs an approval is
  // offered, and the choice says so.
  const approved = applyCustomizationPatches(base, [
    ...before,
    {
      kind: 'requireApproval',
      entity: visitId,
      action: 'Send out',
    } as CustomizationPatch,
  ]);
  assert.equal(approved.status, 'applied');
  assert.deepEqual(
    linkedStepTargets(approved.authored)
      .flatMap((t) => t.steps)
      .filter((s) => s.operation === sendOutOp)
      .map((s) => s.needsApproval),
    [true],
  );
  assert.ok(
    offered.every((s) => s.needsApproval === undefined),
    'a move with no approval was said to need one',
  );
});

test('the reviewed token carries ids, a revision and an outcome only; kinds do not mix', () => {
  const move = {
    stepId: moveStepId,
    targetRecordId: '76100000-0000-4000-8000-000000000001',
    targetRevision: 2,
    expect: 'move',
  };
  assert.ok(ReviewedLinkedSteps.safeParse([move]).success);
  assert.ok(
    !ReviewedLinkedSteps.safeParse([{ ...move, fromStateId: 'x' }]).success,
  );
  assert.ok(
    !ReviewedLinkedSteps.safeParse([{ ...move, expect: 'handOver' }]).success,
  );
});

// ------------------------------------------------------------ admission

function problemOf(
  mutate: (d: Row) => void,
  progress: readonly string[] = [],
): string | undefined {
  const d = structuredClone(linkedMoveAuthored());
  mutate(d);
  return linkedStepProblem(d as never, undefined, {
    progressOperationIds: new Set(progress),
    revision: d,
  })?.rule;
}

test('admission M1-M4: a move a person confirms on the linked type, with or without its own approval, no values, no step of its own', () => {
  assert.equal(
    problemOf((d) => {
      sendOutTransition(d).approval = {
        kind: 'moveApproval',
        decider: {
          kind: 'permissionReference',
          schemaVersion: 'v6',
          targetId: 'x',
        },
        schemaVersion: 'v6',
      };
    }),
    // Admitted past M2 (LINKED-STEP-MOVE-2); the next rule needs storage,
    // which this helper does not pass.
    'A linked step needs stored record types.',
  );
  assert.equal(
    problemOf((d) => {
      sendOutTransition(d).argumentFields = [
        {
          kind: 'fieldReference',
          schemaVersion: 'v6',
          targetId: `${NS}:field.custom_visit_driver_note`,
        },
      ];
    }),
    'A move that asks for values cannot be a linked step yet.',
  );
  assert.equal(
    problemOf((d) => {
      const op = (d.operations as Row[]).find(
        (o) => o.operationId === sendOutOp,
      )!;
      op.confirmation = 'none';
    }),
    'A linked step does a move a person confirms on the linked record type.',
  );
  // A move step naming the delivery's own move: not on the linked type.
  assert.equal(
    problemOf((d) => {
      (completeTransition(d).linkedSteps as Row[])[0]!.operationId = completeOp;
    }),
    'A linked step does a move a person confirms on the linked record type.',
  );
  // M4: B's move carries a linked step itself.
  assert.equal(
    problemOf((d) => {
      sendOutTransition(d).linkedSteps = [
        {
          ...(completeTransition(d).linkedSteps as Row[])[0],
          stepId: `${NS}:linkedstep.other`,
        },
      ];
    }),
    'A linked step cannot do a move that has a linked step itself.',
  );
});

test('admission M7-M11 (amendments 2, 6, 10): progress, the 0127 keys, Decide moves, stepped Decide moves, customer-linked types', () => {
  assert.equal(
    problemOf(() => undefined, [sendOutOp]),
    'A move that records progress cannot be a linked step yet.',
  );
  for (const key of [
    'booking',
    'changeApproval',
    'stagedChangeWriter',
    'custody',
    'stockBinding',
    'documentPosting',
  ])
    assert.equal(
      problemOf((d) => {
        (d.operations as Row[]).find((o) => o.operationId === sendOutOp)![key] =
          {};
      }),
      'A move that also books, posts, stages or moves stock cannot be a linked step.',
      key,
    );
  const decide = (approve: string, entity: string) => (d: Row) => {
    d.customerLinks = [
      {
        entityId: entity,
        purpose: {
          kind: 'decide',
          approveOperationId: approve,
          declineOperationId: returnOrderOp,
        },
      },
    ];
  };
  // M10: the stepped move itself is a customer's Decide move.
  assert.equal(
    problemOf(decide(completeOp, deliveryId)),
    'A move that does a linked step is pressed by a person only.',
  );
  // M9: the target move is a customer's Decide move.
  assert.equal(
    problemOf(decide(sendOutOp, visitId)),
    'A move a customer decides on a link cannot be a linked step.',
  );
  // M11 (MQ6 default): customers sign on the linked type.
  assert.equal(
    problemOf((d) => {
      d.customerLinks = [{ entityId: visitId, purpose: { kind: 'sign' } }];
    }),
    'A linked step cannot move a record type customers sign or decide on, yet.',
  );
  // M10: a capability declaring the stepped move's edge.
  assert.equal(
    problemOf((d) => {
      (d.operations as Row[]).push({
        operationId: `${NS}:operation.other_capability`,
        lifecycle: 'active',
        confirmation: 'humanRequired',
        effect: {
          kind: 'registeredCapabilityEffect',
          capability: { targetId: 'x' },
          transitions: [
            { targetId: completeTransition(d).transitionId as string },
          ],
        },
      });
    }),
    'A move that does a linked step is pressed by a person only.',
  );
});

test('the approver reads the move preview sentence and the standing line', async () => {
  const authoredPath = resolve('apps/web/release/app.authored.json');
  const base = linkedStepBase();
  const { before, step } = linkedMoveChain(base);
  const compiled = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: [...before, step],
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
      'When a person moves a Delivery to Completed, that same confirmation also moves the Visit it links to from Reserved to Out (Send out), with the same checks as pressing Send out. If the visit was already Out when the person reviewed, the delivery moves and both records say so. If the visit cannot be moved — it is not Reserved, its own checks refuse, or the person may not send out it — the delivery does not move. Rules on this move see the visit before it is moved.',
    ),
    lines.join('\n'),
  );
});

test('a move step applied twice is refused; remove: true takes it off', () => {
  const base = linkedStepBase();
  const { before, step } = linkedMoveChain(base);
  const twice = applyCustomizationPatches(base, [...before, step, step]);
  assert.equal(twice.status, 'unsupported');
  const removed = applyCustomizationPatches(base, [
    ...before,
    step,
    {
      kind: 'addLinkedStep',
      entity: deliveryId,
      action: 'Complete',
      remove: true,
    } as CustomizationPatch,
  ]);
  assert.equal(removed.status, 'applied');
  assert.equal(
    'linkedSteps' in
      completeTransition((removed as { authored: Row }).authored),
    false,
  );
});

// ------------------------------------------------------------ the step

test("B's state names the outcome; B's by-hand refusals map to the step's reasons and never return", () => {
  const target = {
    definition: {
      effect: {
        fromStateId: 'reserved',
        toStateId: 'out',
      },
    },
  } as never;
  assert.equal(linkedMoveOutcome(target, 'reserved'), 'move');
  assert.equal(linkedMoveOutcome(target, 'out'), 'alreadyMoved');
  assert.equal(linkedMoveOutcome(target, 'returned'), 'wrongState');
  assert.equal(linkedMoveOutcome(target, null), 'wrongState');
  assert.equal(refusalForMoveCode('MODULE_REVISION_CONFLICT'), 'stale');
  assert.equal(
    refusalForMoveCode('MODULE_MUTATION_PRECONDITION_FAILED'),
    'stale',
  );
  assert.equal(
    refusalForMoveCode('MODULE_OPERATION_PRECONDITION_REFUSED'),
    'stale',
  );
  assert.equal(refusalForMoveCode('MODULE_TRANSITION_GUARD_REFUSED'), 'rule');
  assert.equal(refusalForMoveCode('LINE_STOCK_SLIP_WAITING'), 'rule');
  // Amendment 12: B's declared by-hand refusals that name no rule.
  assert.equal(
    refusalForMoveCode('MODULE_MOVE_APPROVAL_REQUIRED'),
    'needsApproval',
  );
  assert.equal(refusalForMoveCode('MODULE_RECORD_NOT_FOUND'), 'refused');
  // Fix round 1 item 1: anything else is no business refusal.
  assert.equal(refusalForMoveCode('MODULE_PROVIDER_FAILURE'), null);
  assert.equal(refusalForMoveCode(null), null);
});

/**
 * Fix round 1: `runLinkedMove` over a scripted client. A (delivery `a1`, in
 * company `c1`) links to B (visit `b1`, revision 3, in `c1`, Reserved); the
 * review said "move" at revision 3. Each scene changes one fact.
 */
function moveScene(
  change: {
    readonly aTarget?: string;
    readonly bCompany?: string;
    readonly bRevision?: number;
    readonly bState?: string;
    readonly lockedEpoch?: string;
    readonly run?: () => Promise<never>;
  } = {},
) {
  const calls: string[] = [];
  let onWriteClient = false;
  const storage = {
    entities: [
      {
        entityId: 'app:entity.delivery',
        physicalTableName: 'delivery',
        legalEntity: { column: 'legal_entity_id' },
        recordIdentity: { column: 'record_id' },
        optimisticRevision: { column: 'revision' },
        archive: { archivedAtColumn: 'archived_at' },
      },
      {
        entityId: 'app:entity.visit',
        physicalTableName: 'visit',
        columns: [{ canonicalFieldId: 'app:field.state', physicalName: 'st' }],
        legalEntity: { column: 'legal_entity_id' },
        recordIdentity: { column: 'record_id' },
        optimisticRevision: { column: 'revision' },
        archive: { archivedAtColumn: 'archived_at' },
      },
    ],
    relations: [
      {
        relationId: 'app:relation.delivery_visit',
        sourceEntityId: 'app:entity.delivery',
        targetEntityId: 'app:entity.visit',
        relationColumn: { physicalName: 'visit' },
      },
    ],
  };
  const client = {
    query: async (sql: string, values: unknown[] = []) => {
      if (sql.includes('north_star_module."delivery"'))
        return {
          rows: [
            { revision: '1', company: 'c1', target: change.aTarget ?? 'b1' },
          ],
        };
      if (sql.includes('north_star_module."visit"')) {
        calls.push(`readB:${values[0] as string}`);
        return {
          rows: [
            {
              revision: String(change.bRevision ?? 3),
              company: change.bCompany ?? 'c1',
              state: change.bState ?? 'reserved',
            },
          ],
        };
      }
      // BOOKING-EDGES-1: asked as the runtime login whether a booking of A
      // exchanged the record it links to: none did, so it is that one still.
      if (sql.includes('current_user')) return { rows: [{ role: 'runtime' }] };
      if (sql.includes('record_holds_of'))
        return {
          rows: [{ holds: { holders: [], had: false, now: values[2] } }],
        };
      throw new Error(`unexpected SQL ${sql}`);
    },
  };
  const target = {
    stepId: 'app:linkedstep.complete.move',
    definition: {
      operationId: 'app:operation.send_out',
      effect: {
        entity: { targetId: 'app:entity.visit' },
        stateFieldId: 'app:field.state',
        fromStateId: 'reserved',
        toStateId: 'out',
      },
    },
    readBackDefinition: {},
  };
  const step = {
    stepId: target.stepId,
    operationKind: 'move',
    operationId: target.definition.operationId,
    relationId: 'app:relation.delivery_visit',
    targetEntityId: 'app:entity.visit',
  };
  const request = {
    input: { recordId: 'a1', expectedRevision: 1 },
    idempotencyKey: 'k1',
    view: {
      release: { releaseId: 'r1' },
      projections: {
        operation: {
          payload: {
            kind: 'operationCatalogPayload',
            operations: [],
            schemaVersion: 'northstar.operation-catalog-payload/v0-provisional',
          },
        },
      },
    },
    linkedMoveTargets: [target],
    authorizeLinkedMove: async () => {
      calls.push(onWriteClient ? 'decide:writeClient' : 'decide:elsewhere');
      return 'allow' as const;
    },
  };
  const hooks: LinkedMoveHooks = {
    lockedEpoch: async () => {
      calls.push('lockEpoch');
      return change.lockedEpoch ?? 'p1';
    },
    onWriteClient: async (decide) => {
      onWriteClient = true;
      try {
        return await decide();
      } finally {
        onWriteClient = false;
      }
    },
    run: async (_target, recordId, expectedRevision, company) => {
      calls.push(`run:${recordId}@${expectedRevision}:${company}`);
      if (change.run) return change.run();
      return { change: { changeDocumentId: 'cd-b' } } as never;
    },
  };
  const go = () =>
    runLinkedMove(
      client as never,
      storage as never,
      request as never,
      {
        operationId: 'app:operation.complete',
        effect: { entity: { targetId: 'app:entity.delivery' } },
      } as never,
      step as never,
      {
        stepId: step.stepId,
        targetRecordId: 'b1',
        targetRevision: 3,
        expect: 'move',
      },
      'c1',
      'p1',
      hooks,
      (run) => run(),
    );
  return { calls, go };
}
const refusedFor = (reason: string) => (error: unknown) => {
  assert.ok(error instanceof LinkedStepRefusalError, String(error));
  assert.equal(error.details.reason, reason);
  return true;
};

test('fix round 1: the reviewed move runs on the reviewed B, at the reviewed revision, decided on the write client', async () => {
  const { calls, go } = moveScene();
  const run = await go();
  assert.equal(run.outcome, 'moved');
  assert.deepEqual(calls, [
    'readB:b1',
    'lockEpoch',
    'decide:writeClient',
    'run:b1@3:c1',
  ]);
});

test('fix round 1 item 1: a deadlock or an unknown error in B keeps its identity; a declared refusal is the step reason', async () => {
  const deadlock = Object.assign(new Error('deadlock detected'), {
    code: 'MODULE_PROVIDER_FAILURE',
    providerMetadata: { sqlstate: '40P01' },
  });
  await assert.rejects(
    moveScene({ run: () => Promise.reject(deadlock) }).go(),
    (error: unknown) => error === deadlock,
  );
  const serialization = Object.assign(new Error('could not serialize'), {
    code: '40001',
  });
  await assert.rejects(
    moveScene({ run: () => Promise.reject(serialization) }).go(),
    (error: unknown) => error === serialization,
  );
  const bug = new TypeError('x is undefined');
  await assert.rejects(
    moveScene({ run: () => Promise.reject(bug) }).go(),
    (error: unknown) => error === bug,
  );
  await assert.rejects(
    moveScene({
      run: () =>
        Promise.reject(
          Object.assign(new Error('changed'), {
            code: 'MODULE_REVISION_CONFLICT',
          }),
        ),
    }).go(),
    refusedFor('stale'),
  );
});

test('Company (amendment 4): B in another company than the one A moved in is unavailable, never moved', async () => {
  const { calls, go } = moveScene({ bCompany: 'c2' });
  await assert.rejects(go(), refusedFor('unavailable'));
  assert.ok(!calls.some((c) => c.startsWith('run:')), calls.join());
});

test("Epoch lock (amendment 8a): the policy epoch is locked before the decision and must be A's; else try again, never moved", async () => {
  const { calls, go } = moveScene({ lockedEpoch: 'p2' });
  await assert.rejects(go(), refusedFor('tryAgain'));
  assert.deepEqual(calls, ['readB:b1', 'lockEpoch']);
});

test('Found by the link: A linked to another B than the reviewed one is stale, and the other B is never read or moved', async () => {
  const { calls, go } = moveScene({ aTarget: 'b2' });
  await assert.rejects(go(), refusedFor('stale'));
  assert.deepEqual(calls, []);
});

test("fix round 1 item 4 (amendment 14): a refused step names its step, reason and linked operation for A's attempt", () => {
  assert.deepEqual(
    linkedStepFailureDetails(
      new LinkedStepRefusalError(
        'rule',
        'app:linkedstep.complete.move',
        'MODULE_TRANSITION_GUARD_REFUSED',
        { operationId: 'app:operation.send_out', message: 'A note.' },
      ),
    ),
    {
      linkedStepId: 'app:linkedstep.complete.move',
      linkedStepReason: 'rule',
      linkedOperationId: 'app:operation.send_out',
      linkedStepCode: 'MODULE_TRANSITION_GUARD_REFUSED',
    },
  );
  assert.equal(linkedStepFailureDetails(new Error('other')), undefined);
});

test('the page says what the move step does, or why not, with a way forward (amendment 13)', () => {
  const names = {
    step: 'Send out',
    target: 'Rental order',
    targetName: 'RO-104',
    state: (stateId: string | null | undefined) =>
      stateLabelFromId(stateId, `${NS}:entity.custom_visit`),
  };
  const line = (outcome: string, currentStateId: string | null = null) =>
    linkedMoveLine(
      {
        kind: 'move',
        stepId: moveStepId,
        operationId: sendOutOp,
        targetEntityId: visitId,
        targetRecordId: 'r',
        outcome: outcome as never,
        fromStateId: `${NS}:state.custom_visit_reserved`,
        toStateId: `${NS}:state.custom_visit_out`,
        currentStateId,
      },
      names,
    );
  assert.equal(
    line('move'),
    "This will also move Rental order RO-104 from Reserved to Out (Send out), with the same checks as pressing Send out. Send out's own checks run when you confirm.",
  );
  assert.equal(
    line('alreadyMoved'),
    'Rental order RO-104 was already Out. Confirming records that; it is not moved again.',
  );
  assert.equal(
    line('wrongState', `${NS}:state.custom_visit_returned`),
    "Rental order RO-104 is Returned, so it can't be moved to Out (Send out). Move it back to Reserved first, or ask whoever manages Customize to change this step.",
  );
  assert.equal(line('permission'), "You can't send out rental orders.");
  assert.equal(
    linkedMoveLine(
      {
        kind: 'move',
        stepId: moveStepId,
        operationId: sendOutOp,
        targetEntityId: visitId,
        targetRecordId: null,
        outcome: 'unavailable',
      },
      { ...names, targetName: null },
    ),
    "The linked rental order can't be found.",
  );
});

test("amendment 1: B's run calls every listed by-hand function, in the by-hand order", () => {
  const source = readFileSync(
    'packages/postgres-provider/src/module-runtime-interpreter.ts',
    'utf8',
  );
  const start = source.indexOf('  async #runLinkedMove(');
  assert.ok(start > 0, '#runLinkedMove is missing');
  const end = source.indexOf('\n  }\n', start);
  const body = source.slice(start, end);
  const order = [
    'parseMutationInput(',
    'assertOperationSystemInputStorageContract(',
    'this.#authorizeValidationReads(',
    'withModuleRuntimeRole(',
    'lockTotalledParents(',
    'prepareMutationOnClient(',
    'this.#boundWriteInvariants(',
    'executeMutationOnClient(',
    'validateSelectionSources(',
    'refreshHeaderTotals(',
    'acceptedCommand(',
    'translateModuleProviderError(',
  ];
  let at = 0;
  for (const call of order) {
    const found = body.indexOf(call, at);
    assert.ok(found >= 0, `#runLinkedMove does not call ${call} in order`);
    at = found;
  }
  // Fix round 1 item 7: B's own input digest, never A's.
  assert.match(body, /inputDigest: digestOperationInput\(input\)/u);
  assert.doesNotMatch(body, /parent\.inputDigest/u);
  // Fix round 1 item 2: B's occurrence is named by B's own action.
  assert.match(
    body,
    /set_config\('north_star\.creation_action', \$1, true\)",\s*\[request\.definition\.operationId\]/u,
  );
  // Fix round 1 item 3: B's decision is made on this write's connection.
  assert.match(
    source,
    /onWriteClient: \(decide\) =>\s*withRecordCompanyPolicyClient\(\s*this\.pool,\s*client,/u,
  );
  assert.match(body, /parentGuards: parent\.parentGuards/u);
  assert.match(body, /readBackDefinition: target\.readBackDefinition/u);
  assert.match(body, /editCompany: company/u);
});
