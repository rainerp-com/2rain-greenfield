/**
 * STEPS-1 (b), (d): an action does a short list of steps. What a list may be,
 * what is stored, what an older runtime may not read, and the words the owner,
 * the approver of the design and the assistant read.
 */
import assert from 'node:assert/strict';
import { mergedSteps } from '../../packages/canonical-model/src/merged-steps.js';
import { test } from 'node:test';

import {
  compiledLinkedSteps,
  declaresStepList,
  LINKED_STEP_LIST_OPERATION_READER,
} from '../../packages/canonical-model/src/linked-step.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import {
  draftLinkedStep,
  draftLinkedStepRemoval,
  linkedStepRemovals,
  linkedStepSentence,
  linkedStepTargets,
} from '../../packages/customization/src/linked-step.js';
import {
  goesOnSentence,
  stepListSentences,
} from '../../packages/customization/src/step-list-words.js';
import {
  linkedStepSummary,
  type LinkedMoveNames,
} from '../../apps/web/src/linked-step-review.js';
import { sendOutOp } from '../helpers/linked-move-fixture.js';
import {
  deliveryId,
  deliveryVisit,
  handOverOp,
  linkedStepAuthored,
  linkedStepBase,
} from '../helpers/linked-step-fixture.js';
import {
  completeOf,
  hostId,
  hostLink,
  jobId,
  startJobOp,
  step,
  stepListAuthored,
  stepListBefore,
  stepListRelease,
} from '../helpers/step-list-fixture.js';

type Row = Record<string, unknown>;
const jobLink = hostLink('delivery', 'job');
const problemOf = (...steps: Parameters<typeof step>[]) =>
  compiledLinkedSteps(
    stepListAuthored(steps.map((each) => step(...each))) as never,
  ).problem?.rule;

test('a list keeps the owner’s order, its first step keeps its ID, and rides rung 191', () => {
  const authored = stepListAuthored();
  const compiled = compiledLinkedSteps(authored as never);
  assert.equal(compiled.problem, null);
  assert.deepEqual(
    compiled.moves
      .get(completeOf('delivery'))!
      .map((s) => [s.stepId.split('.').slice(2).join('.'), s.operationId]),
    [
      ['custom_delivery_complete', handOverOp],
      ['custom_delivery_complete.2.move', sendOutOp],
      ['custom_delivery_complete.3.move', startJobOp],
    ],
  );
  assert.ok(
    postingOperationReaderFloors(authored as never).includes(
      LINKED_STEP_LIST_OPERATION_READER,
    ),
    'an older runtime would read a design with a list',
  );
  assert.ok(stepListRelease());
  assert.equal(declaresStepList(mergedSteps(authored)), true);
  assert.equal(
    declaresStepList(mergedSteps(linkedStepAuthored())),
    false,
    'one step stored as before asks for nothing new',
  );
});

test('a list is refused in words where it could never be carried out', () => {
  assert.equal(
    problemOf(
      [deliveryId, deliveryVisit, sendOutOp],
      [deliveryId, deliveryVisit, handOverOp],
    ),
    'A list of steps hands over or takes back before it moves the same linked record.',
  );
  assert.equal(
    problemOf(
      [deliveryId, deliveryVisit, sendOutOp],
      [
        deliveryId,
        deliveryVisit,
        'northstar.app:operation.custom_visit_action_return_order',
      ],
    ),
    'A list of steps moves a linked record only once.',
  );
  assert.equal(
    problemOf([deliveryId, deliveryVisit, handOverOp, 'goOn']),
    'Only a move of a linked record may stay undone when it is refused.',
  );
  const twice = applyCustomizationPatches(linkedStepBase(), [
    ...stepListBefore(),
    step(deliveryId, jobLink, startJobOp),
    step(deliveryId, jobLink, startJobOp),
  ]);
  assert.equal(twice.status, 'unsupported');
  // The compiler says the same of a design that did not come from the form.
  const forged = stepListAuthored([step(deliveryId, jobLink, startJobOp)]);
  const transition = (forged.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === deliveryId,
  )!.transitions as Row[];
  const [only] = transition[0]!.linkedSteps as Row[];
  transition[0]!.linkedSteps = [
    only,
    { ...only, stepId: `${String(only!.stepId)}.x` },
  ];
  assert.equal(
    compiledLinkedSteps(forged as never).problem?.rule,
    'A list of steps does the same action on the same record only once.',
  );
});

test('taking one step off a list names it, and the others stay', () => {
  const base = linkedStepBase();
  const before = [
    ...stepListBefore(base),
    step(deliveryId, deliveryVisit, handOverOp),
    step(deliveryId, jobLink, startJobOp),
  ];
  const off = (which: Row) =>
    applyCustomizationPatches(base, [
      ...before,
      {
        kind: 'addLinkedStep',
        entity: deliveryId,
        action: 'Complete',
        remove: true,
        ...which,
      } as never,
    ]);
  assert.notEqual(off({}).status, 'applied', 'which one was not asked');
  const left = off({ link: deliveryVisit, operation: handOverOp });
  assert.equal(left.status, 'applied', JSON.stringify(left).slice(0, 300));
  const authored = (left as { authored: Row }).authored;
  assert.deepEqual(
    compiledLinkedSteps(authored as never)
      .moves.get(completeOf('delivery'))!
      .map((s) => s.operationId),
    [startJobOp],
  );
  const whole = applyCustomizationPatches(base, before);
  const removals = linkedStepRemovals((whole as { authored: Row }).authored);
  assert.throws(
    () =>
      draftLinkedStepRemoval(removals, {
        kind: 'addLinkedStep',
        entity: deliveryId,
        action: 'Complete',
        remove: true,
      }),
    /Complete does 2 steps\. Say which one to take off: Hand over Rental unit on the Visit, Start on the Job\./u,
  );
  assert.deepEqual(
    draftLinkedStepRemoval(removals, {
      kind: 'addLinkedStep',
      entity: deliveryId,
      action: 'Complete',
      remove: true,
      link: jobLink,
      operation: startJobOp,
    }),
    {
      kind: 'addLinkedStep',
      entity: deliveryId,
      action: 'Complete',
      remove: true,
      link: jobLink,
      operation: startJobOp,
    },
  );
});

test('the form and the assistant offer a further step, and only a move may stay undone', () => {
  const targets = linkedStepTargets(
    stepListAuthored([step(deliveryId, deliveryVisit, handOverOp)]),
  );
  const target = targets.find((t) => t.entityId === deliveryId)!;
  assert.deepEqual(target.moves[0]!.does, [
    {
      link: deliveryVisit,
      operation: handOverOp,
      words: 'Hand over Rental unit on the Visit',
      facts: {
        link: deliveryVisit,
        operation: handOverOp,
        family: 'booking',
      },
    },
  ]);
  const draft = (more: Row) =>
    draftLinkedStep(targets, {
      kind: 'addLinkedStep',
      entity: deliveryId,
      action: 'Complete',
      ...more,
    });
  assert.throws(
    () => draft({ link: deliveryVisit, operation: handOverOp }),
    /already does Hand over/u,
  );
  const member = draft({
    link: jobLink,
    operation: startJobOp,
    whenRefused: 'goOn',
  });
  assert.equal(member.whenRefused, 'goOn');
  const sentence = linkedStepSentence(
    target,
    target.moves[0]!,
    target.steps.find((s) => s.operation === startJobOp)!,
    false,
    'goOn',
  );
  assert.match(
    sentence,
    /does 2 steps in this order: 1\. Hand over Rental unit on the Visit; 2\. Start on the Job \(may stay undone\)\. Everything else is done together, or none of it\./u,
  );
  assert.ok(sentence.includes(goesOnSentence('Delivery', 'Job', 'Start')));
  assert.throws(
    () =>
      draftLinkedStep(linkedStepTargets(stepListAuthored([])), {
        kind: 'addLinkedStep',
        entity: deliveryId,
        action: 'Complete',
        link: deliveryVisit,
        operation: handOverOp,
        whenRefused: 'goOn',
      }),
    /only a move of a linked record may stay undone/u,
  );
});

test('whoever approves the design reads the whole list, also when only its order changed', () => {
  const list = (...steps: Parameters<typeof step>[]) =>
    stepListAuthored(steps.map((each) => step(...each))) as never;
  const one: Parameters<typeof step> = [
    hostId('check'),
    hostLink('check', 'job'),
    startJobOp,
    'goOn',
  ];
  const two: Parameters<typeof step> = [
    hostId('check'),
    hostLink('check', 'visit'),
    sendOutOp,
  ];
  assert.deepEqual(stepListSentences(list(one), list(one, two)), [
    '“Complete” on a Check does 2 steps in this order: 1. “Start” on the Job its “Job” link names (may stay undone); 2. “Send out” on the Visit its “Visit” link names. Everything else is done together, or none of it.',
  ]);
  assert.deepEqual(stepListSentences(list(one, two), list(one, two)), []);
  assert.match(
    stepListSentences(list(one, two), list(two, one))[0]!,
    /1\. “Send out”.*2\. “Start”/u,
  );
  assert.ok(jobId);
});

test('the review numbers the steps in the order they run, and says what stays undone', () => {
  const names = (target: string, stepLabel: string): LinkedMoveNames => ({
    step: stepLabel,
    target,
    targetName: 'X-1',
    state: (state) => String(state ?? 'unknown'),
  });
  const line = {
    kind: 'move',
    operationId: startJobOp,
    targetEntityId: jobId,
    targetRecordId: 'j',
    fromStateId: 'Waiting',
    toStateId: 'Started',
  } as const;
  const review = {
    recordId: 'r',
    expectedRevision: 1,
    lines: [],
    order: ['b', 'a'],
    moveLines: [
      { ...line, stepId: 'a', outcome: 'move', currentStateId: 'Waiting' },
      {
        ...line,
        stepId: 'b',
        outcome: 'wrongState',
        currentStateId: 'Started',
        whenRefused: 'goOn',
      },
    ],
    linkedSteps: [],
  } as const;
  const { text } = linkedStepSummary(
    review,
    () => assert.fail('no booking line'),
    () => names('Job', 'Start'),
  );
  assert.match(
    text,
    /^1\. Job X-1 will not be moved to Started \(Start\): it is Started\. This action goes on without that step\. 2\. This will also move Job X-1 .* Everything else is done together, or none of it\.$/u,
  );
  // Without such a step it is the whole list.
  assert.match(
    linkedStepSummary(
      {
        ...review,
        moveLines: [
          review.moveLines[0],
          { ...review.moveLines[0], stepId: 'b' },
        ],
      },
      () => assert.fail('no booking line'),
      () => names('Job', 'Start'),
    ).text,
    / All of it is done together, or none of it\.$/u,
  );
});
