/**
 * ONE-DOOR-1 (b), without a database: what is approved includes the step, the
 * words each person reads, and what the design refuses.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { approvalArgumentsDigest } from '../../packages/postgres-provider/src/move-approval.js';
import {
  compiledLinkedSteps,
  LINKED_STEP_APPROVAL_OPERATION_READER,
} from '../../packages/canonical-model/src/linked-step.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { moveApprovalProblem } from '../../packages/compiler/src/move-approvals.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  draftLinkedStep,
  linkedStepSentence,
  linkedStepTargets,
} from '../../packages/customization/src/linked-step.js';
import {
  approvalSentences,
  type DiffDefinition,
} from '../../packages/customization/src/render.js';
import {
  approvalStepRefusal,
  approvalStepSentence,
} from '../../packages/runtime/src/approval-linked-step.js';
import { withoutHiddenValues } from '../../packages/runtime/src/record-approvals.js';
import {
  deliveryId,
  linkedMoveAuthored,
  linkedMoveChain,
} from '../helpers/linked-move-fixture.js';
import { completeOp, linkedStepBase } from '../helpers/linked-step-fixture.js';
import {
  approveComplete,
  oneDoorRelease,
} from '../helpers/one-door-fixture.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
const step = {
  operationId: `${NS}:operation.custom_visit_action_send_out`,
  relationId: `${NS}:relation.custom_delivery_visit`,
  stepId: `${NS}:linkedstep.custom_delivery_complete.move`,
  targetEntityId: `${NS}:entity.custom_visit`,
  time: 'confirmation',
  whenLinkEmpty: 'stop',
  operationKind: 'move',
} as const;

test('the compiled step is part of what is approved; a move without one keeps its bytes', () => {
  const input = { recordId: 'a', expectedRevision: 3 };
  const plain = approvalArgumentsDigest('move', input);
  // Pinned: the digest every approval stored before this packet carries.
  assert.equal(
    plain,
    '28cea75aa4b9403a17321414b859d90e7d6bf216b4b0176aa96b2c9a4a8675fa',
  );
  const covered = approvalArgumentsDigest('move', input, undefined, [step]);
  assert.notEqual(covered, plain, 'the step is not bound');
  // The presser's own review of the linked record is not the approver's.
  assert.equal(
    approvalArgumentsDigest(
      'move',
      { ...input, linkedSteps: [{ stepId: step.stepId, targetRevision: 7 }] },
      undefined,
      [step],
    ),
    covered,
  );
  for (const other of [
    { ...step, operationId: `${NS}:operation.other` },
    { ...step, relationId: `${NS}:relation.other` },
  ])
    assert.notEqual(
      approvalArgumentsDigest('move', input, undefined, [other]),
      covered,
    );
  // On a move with no step the key is unknown and stays visible.
  assert.notEqual(
    approvalArgumentsDigest('move', { ...input, linkedSteps: [] }),
    plain,
  );
});

test('approval and step compile together, whichever is put on first, and ask for their own reader', () => {
  const base = linkedStepBase();
  const { before, step: patch } = linkedMoveChain(base);
  for (const patches of [
    [...before, patch, approveComplete],
    [...before, approveComplete, patch],
  ]) {
    const applied = applyCustomizationPatches(base, patches);
    assert.equal(
      applied.status,
      'applied',
      JSON.stringify(applied).slice(0, 400),
    );
    if (applied.status !== 'applied') return;
    const compiled = compiledLinkedSteps(applied.authored as never);
    assert.equal(compiled.problem, null);
    assert.ok(compiled.moves.has(completeOp));
    assert.ok(
      postingOperationReaderFloors(applied.authored as never).includes(
        LINKED_STEP_APPROVAL_OPERATION_READER,
      ),
    );
  }
  assert.ok(
    !postingOperationReaderFloors(linkedMoveAuthored() as never).includes(
      LINKED_STEP_APPROVAL_OPERATION_READER,
    ),
    'a design without both asks for a newer reader',
  );
  const text = parseCompiledApplication(oneDoorRelease())
    .application.compiled.stagedArtifacts.map((artifact) =>
      Buffer.from(artifact.canonicalBytes).toString(),
    )
    .join('\n');
  assert.match(text, /"kind":"moveApprovalRefusal"/u);
  assert.match(text, /"kind":"linkedStepWitness"/u);
});

test('the form and the assistant offer an approved action, and every text says what its approval covers', () => {
  const base = linkedStepBase();
  const { before, step: patch } = linkedMoveChain(base);
  const ready = applyCustomizationPatches(base, [...before, approveComplete]);
  assert.equal(ready.status, 'applied');
  if (ready.status !== 'applied') return;
  const target = linkedStepTargets(ready.authored).find(
    ({ entityId }) => entityId === deliveryId,
  )!;
  const move = target.moves.find(({ action }) => action === 'Complete')!;
  assert.equal(move.needsApproval, true);
  const choice = target.steps.find(
    ({ operation }) => operation === step.operationId,
  )!;
  const { kind, entity, action, link, operation } = patch as unknown as Record<
    string,
    string
  >;
  assert.deepEqual(
    draftLinkedStep([target], { kind, entity, action, link, operation }),
    patch,
  );
  const words =
    'The approval of Complete on a Delivery covers this step too: whoever approves reads both, and a person who may not read the Visit cannot approve it. An approval given before the step was added does not count.';
  assert.ok(linkedStepSentence(target, move, choice).endsWith(words));
  const definition = (patches: readonly CustomizationPatch[]) => {
    const applied = applyCustomizationPatches(base, [...before, ...patches]);
    assert.equal(applied.status, 'applied');
    return (applied as { authored: Row }).authored as unknown as DiffDefinition;
  };
  const both = definition([approveComplete, patch]);
  // Whichever half the change adds, its reviewer reads the sentence, once.
  for (const from of [definition([approveComplete]), definition([patch])])
    assert.deepEqual(
      approvalSentences(from, both).filter((line) => line === words),
      [words],
    );
  assert.ok(!approvalSentences(both, both).includes(words));
});

test('a named approver whose role may not read the linked record is refused at compile', () => {
  const problem = (reads: readonly string[]) => {
    const authored = linkedMoveAuthored([approveComplete]) as unknown as {
      staffRoles?: Row[];
      stateMachines: { entity: { targetId: string }; transitions: Row[] }[];
    };
    authored.staffRoles = [
      ...(authored.staffRoles ?? []),
      {
        roleKey: 'checker',
        label: 'Checker',
        applicationPermissions: [
          `${NS}:permission.custom_delivery_approve_complete`,
          `${NS}:permission.custom_delivery_read`,
          ...reads,
        ].sort(),
        manageStaff: false,
      },
    ];
    const complete = authored.stateMachines.find(
      ({ entity }) => entity.targetId === deliveryId,
    )!.transitions[0]!;
    complete.approval = {
      ...(complete.approval as Row),
      approver: { kind: 'role', roleKey: 'checker' },
    };
    return moveApprovalProblem(normalizeApplicationPackage(authored as never))
      ?.rule;
  };
  assert.match(
    problem([]) ?? '(accepted)',
    /The staff role “Checker” is named as the approver of “Delivery” but may not .*custom_visit_read.*, so nobody could approve/u,
  );
  assert.equal(problem([`${NS}:permission.custom_visit_read`]), undefined);
});

test('the approver reads the step in words, and never a name they may not read', () => {
  const words = {
    target: 'Visit',
    state: (id: string) => id.split('_').at(-1)!,
  };
  const operations = [
    {
      operationId: step.operationId,
      label: 'Send out',
      effect: {
        kind: 'transitionStateEffect',
        fromStateId: 'visit_Reserved',
        toStateId: 'visit_Out',
      },
    },
  ] as never;
  const design = {
    operationId: step.operationId,
    targetEntityId: step.targetEntityId,
  };
  assert.match(
    approvalStepSentence(
      { ...design, access: 'read', targetRecordId: 'id', name: 'V-7' },
      operations,
      words,
    ),
    /^This action also does “Send out” on Visit V-7, from Reserved to Out,/u,
  );
  // BATCH-262: who has a booked record afterwards is a part of the yes.
  const after = (does: 'takes' | 'keeps' | 'lets') =>
    approvalStepSentence(
      { ...design, access: 'read', targetRecordId: 'id', name: 'V-7', does },
      operations,
      words,
    );
  assert.match(
    after('takes'),
    /After it this record has Visit V-7, and nobody/u,
  );
  assert.match(
    after('keeps'),
    /After it this record still has Visit V-7, and/u,
  );
  assert.match(
    after('lets'),
    /After it this record no longer has Visit V-7\./u,
  );
  // Even handed one, a text for a person who may not read it holds no name.
  const hidden = approvalStepSentence(
    { ...design, access: 'policy', targetRecordId: 'id-7', name: 'V-7' },
    operations,
    words,
  );
  assert.match(hidden, /on a linked Visit that you may not read\./u);
  assert.doesNotMatch(hidden, /V-7|id-7/u);
  assert.match(
    approvalStepSentence({ ...design, access: 'empty' }, operations, words),
    /It is linked to none now, so the action stops until it is/u,
  );
  assert.equal(approvalStepRefusal([{ access: 'read' }]), null);
  assert.equal(approvalStepRefusal(undefined), null);
  assert.match(approvalStepRefusal([{ access: 'policy' }])!, /may not read/u);
  assert.match(
    approvalStepRefusal([{ access: 'unavailable' }])!,
    /could not be read just now/u,
  );
  // A record the reader may not read carries no step either.
  assert.equal(
    withoutHiddenValues({
      valuesHidden: true,
      input: null,
      linkedSteps: [{ ...design, access: 'read' }],
    } as never).linkedSteps,
    undefined,
  );
});
