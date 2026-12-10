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

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  linkedMoveLine,
  linkedMoveRunLine,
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
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  LinkedStepRefusalError,
  linkedMoveOutcome,
  refusalForMoveCode,
  runLinkedMove,
} from '../../packages/postgres-provider/src/linked-step-runner.js';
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

test('addLinkedStep naming a move writes a move step (operationKind, .move id) and rides rung 106', () => {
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
  assert.ok(declaresLinkedMove(d));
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

test('admission M1-M4: a move a person confirms on the linked type, no approval, no values, no step of its own', () => {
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
    'A move that needs an approval cannot be a linked step yet.',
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
        JSON.parse(
          readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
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
  assert.equal(refusalForMoveCode('LINE_STOCK_WAITING'), 'rule');
  // Amendment 12: the declared by-hand refusals that name no rule are
  // `refused`.
  assert.equal(refusalForMoveCode('MOVE_APPROVAL_REQUIRED'), 'refused');
  assert.equal(refusalForMoveCode('MODULE_RECORD_NOT_FOUND'), 'refused');
  // Fix round 1 item 1: anything undeclared is no business refusal at all.
  assert.equal(refusalForMoveCode('MODULE_PROVIDER_FAILURE'), null);
  assert.equal(refusalForMoveCode('40P01'), null);
  assert.equal(refusalForMoveCode(null), null);
});

/** A move step's run over a fake connection: A links B, B is in from-state. */
function fakeMoveRun(thrown: unknown) {
  const storage = {
    entities: [
      {
        entityId: 'a',
        physicalTableName: 'a_rows',
        legalEntity: { column: 'legal_entity_id' },
        recordIdentity: { column: 'record_id' },
        optimisticRevision: { column: 'revision' },
        archive: { archivedAtColumn: 'archived_at' },
      },
      {
        entityId: 'b',
        physicalTableName: 'b_rows',
        columns: [{ canonicalFieldId: 'b_state', physicalName: 'state' }],
        legalEntity: { column: 'legal_entity_id' },
        recordIdentity: { column: 'record_id' },
        optimisticRevision: { column: 'revision' },
        archive: { archivedAtColumn: 'archived_at' },
      },
    ],
    relations: [
      {
        relationId: 'a_b',
        sourceEntityId: 'a',
        targetEntityId: 'b',
        relationColumn: { physicalName: 'b_link' },
      },
    ],
  };
  const company = '00000000-0000-4000-8000-0000000000c0';
  const aId = '00000000-0000-4000-8000-0000000000a1';
  const bId = '00000000-0000-4000-8000-0000000000b1';
  const client = {
    query: async (sql: string) => {
      if (sql.includes('AS target'))
        return { rows: [{ revision: '2', company, target: bId }] };
      if (sql.includes('AS state'))
        return { rows: [{ revision: '5', company, state: 'reserved' }] };
      throw new Error(`unexpected query: ${sql}`);
    },
  };
  const step = {
    operationId: 'b_send_out',
    relationId: 'a_b',
    stepId: 'a.step:b_send_out.move',
    targetEntityId: 'b',
    time: 'confirmation',
    whenLinkEmpty: 'stop',
    operationKind: 'move',
  };
  const request = {
    input: { recordId: aId },
    idempotencyKey: '00000000-0000-4000-8000-0000000000d1',
    view: { release: { releaseId: '00000000-0000-4000-8000-0000000000e1' } },
    authorizeLinkedMove: async () => 'allow',
    linkedMoveTargets: [
      {
        stepId: step.stepId,
        definition: {
          operationId: 'b_send_out',
          effect: {
            entity: { targetId: 'b' },
            stateFieldId: 'b_state',
            fromStateId: 'reserved',
            toStateId: 'out',
          },
        },
      },
    ],
  };
  const reviewed = {
    stepId: step.stepId,
    targetRecordId: bId,
    targetRevision: 5,
    expect: 'move',
  };
  return runLinkedMove(
    client as never,
    storage as never,
    request as never,
    {
      operationId: 'a_complete',
      effect: { entity: { targetId: 'a' } },
    } as never,
    step as never,
    reviewed as never,
    company,
    'epoch-1',
    {
      lockedEpoch: async () => 'epoch-1',
      onWriteConnection: (decide) => decide(),
      run: async () => {
        throw thrown;
      },
    },
    (run) => run(),
  );
}

test("fix round 1 item 1: a deadlock or serialization failure in B's move propagates unchanged; only declared refusals become the step's", async () => {
  // The by-hand body translates a provider error and keeps its SQLSTATE,
  // which the idempotent write's retry reads; the step must not hide it.
  const deadlock = Object.assign(new Error('module provider rejected'), {
    code: 'MODULE_PROVIDER_FAILURE',
    providerMetadata: { sqlstate: '40P01' },
  });
  await assert.rejects(fakeMoveRun(deadlock), (error: unknown) => {
    assert.equal(
      error,
      deadlock,
      "a deadlock in B's move became a business refusal",
    );
    return true;
  });
  const serialization = Object.assign(new Error('could not serialize'), {
    code: '40001',
  });
  await assert.rejects(fakeMoveRun(serialization), (error: unknown) => {
    assert.equal(
      error,
      serialization,
      "a serialization failure in B's move became a business refusal",
    );
    return true;
  });
  const bug = new TypeError('undefined is not a function');
  await assert.rejects(fakeMoveRun(bug), (error: unknown) => {
    assert.equal(error, bug, "a bug in B's move became a business refusal");
    return true;
  });
  // A declared by-hand refusal is the step's refusal.
  await assert.rejects(
    fakeMoveRun(
      Object.assign(new Error('changed'), { code: 'MODULE_REVISION_CONFLICT' }),
    ),
    (error: unknown) => {
      assert.ok(error instanceof LinkedStepRefusalError, String(error));
      assert.equal(error.reason, 'stale');
      assert.equal(error.details.engineCode, 'MODULE_REVISION_CONFLICT');
      return true;
    },
  );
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
  assert.equal(
    linkedMoveRunLine(
      {
        stepId: moveStepId,
        aRecord: 'a',
        aOperation: completeOp,
        bRecord: 'b',
        bOperation: sendOutOp,
        outcome: 'moved',
        humanId: 'h',
        humanName: 'Sam',
        createdAt: '2031-03-04T10:15:00.000Z',
      },
      'Delivery DW-33',
      'Complete',
      'Send out',
    ),
    'Send out by Sam at 2031-03-04 10:15 UTC, from Delivery DW-33 (Complete).',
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
    'acceptedCommand(',
    'translateModuleProviderError(',
  ];
  let at = 0;
  for (const call of order) {
    const found = body.indexOf(call, at);
    assert.ok(found >= 0, `#runLinkedMove does not call ${call} in order`);
    at = found;
  }
  assert.match(body, /parentGuards: parent\.parentGuards/u);
  assert.match(body, /readBackDefinition: target\.readBackDefinition/u);
  assert.match(body, /editCompany: company/u);
  // Fix round 1 item 7: B's invocation digests B's own input, never A's.
  assert.match(
    body,
    /inputDigest: digestOperationInput\(\{ recordId, expectedRevision \}\)/u,
  );
  assert.doesNotMatch(body, /parent\.inputDigest/u);
});

test("fix round 1 items 3 and 8: B's decision is made on the write's connection; the writer gets the reviewed revision", () => {
  const runner = readFileSync(
    'packages/postgres-provider/src/linked-step-runner.ts',
    'utf8',
  );
  const start = runner.indexOf('export async function runLinkedMove(');
  const body = runner.slice(start, runner.indexOf('\n}\n', start));
  // Item 3: the gateway's decision runs inside `onWriteConnection`.
  assert.match(
    body,
    /await hooks\.onWriteConnection\(\(\) =>\s+authorize\(operationId, input, company, policyVersion\),?\s+\)/u,
  );
  // Item 8: the decision input and the writer both take the reviewed
  // revision, never B's live one.
  assert.match(body, /expectedRevision: reviewed\.targetRevision/u);
  assert.match(
    body,
    /hooks\.run\(\s+target,\s+a\.target,\s+reviewed\.targetRevision,/u,
  );
  assert.doesNotMatch(body, /expectedRevision: b\.revision/u);
  const interpreter = readFileSync(
    'packages/postgres-provider/src/module-runtime-interpreter.ts',
    'utf8',
  );
  assert.match(
    interpreter,
    /onWriteConnection: \(decide\) =>\s+withRecordCompanyPolicyClient\(\s+this\.pool,\s+client,\s+request\.context,\s+decide,\s+\)/u,
  );
});
