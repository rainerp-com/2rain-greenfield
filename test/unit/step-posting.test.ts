/**
 * STEPS-2 (b), (c): a step that posts what an earlier step of the same list
 * made: where it may stand, what is refused in words, what the yes binds, and
 * what the owner, the approver and the person read.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  compiledLinkedSteps,
  LINKED_STEP_FIELD_OPERATION_READER,
  LINKED_STEP_LIMIT,
} from '../../packages/canonical-model/src/linked-step.js';
import {
  applyCustomizationPatches,
  draftLinkedStep,
  linkedStepTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  draftLinkedStepRemoval,
  isChoice,
  linkedStepRemovals,
  linkedStepSentence,
  listedSteps,
} from '../../packages/customization/src/linked-step.js';
import { storedActionSentence } from '../../packages/customization/src/step-list-words.js';
import {
  figuresDigest,
  nothingToPost,
} from '../../packages/runtime/src/step-actions.js';
import { approvalArgumentsDigest } from '../../packages/postgres-provider/src/move-approval.js';
import { stepActionLine } from '../../apps/web/src/step-actions.js';
import {
  billOp,
  ISSUE,
  MAKE_SLIP,
  ORDER,
  orderStep,
  postingBefore,
  postingSteps,
  SLIP,
  TAKE_SLIP,
} from '../helpers/step-posting-fixture.js';

type Row = Record<string, unknown>;
const before = postingBefore();
const BILL = billOp(before);
const design = (steps: readonly CustomizationPatch[]): Row => {
  const result = applyCustomizationPatches(before, steps);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
  return (result as { authored: Row }).authored;
};
const finishOf = (authored: Row): Row =>
  (authored.stateMachines as Row[])
    .flatMap((machine) => machine.transitions as Row[])
    .find((move) => move.label === 'Finish')!;
/** The refusal of Finish with its stored steps changed by hand. */
const forged = (change: (steps: Row[]) => Row[]) => {
  const authored = structuredClone(design(postingSteps(before)));
  const finish = finishOf(authored);
  finish.linkedSteps = change(finish.linkedSteps as Row[]);
  return compiledLinkedSteps(authored as never).problem?.rule ?? '';
};

test('a posting step names the step that makes what it posts, in the owner’s order, and an older runtime refuses it', () => {
  const authored = design([
    orderStep('Finish', { operation: BILL }),
    orderStep('Finish', { operation: ISSUE, madeBy: BILL }),
  ]);
  const { problem, moves } = compiledLinkedSteps(authored as never);
  assert.equal(problem, null);
  const [bill, issue] = [...moves.values()][0]!;
  assert.equal(issue!.madeBy, bill!.stepId);
  assert.equal(issue!.relationId, undefined);
  assert.equal(issue!.targetEntityId, 'northstar.app:entity.custom_invoice');
  assert.ok(
    postingOperationReaderFloors(authored as never).includes(
      LINKED_STEP_FIELD_OPERATION_READER,
    ),
    'an older runtime would read a design that posts by a step',
  );
});

test('a posting step without what it posts is refused in words', () => {
  const orphan = applyCustomizationPatches(before, [
    orderStep('Finish', { operation: ISSUE, madeBy: BILL }),
  ]);
  assert.equal(orphan.status, 'refused');
  assert.match(JSON.stringify(orphan), /Add the step that makes it first/u);
  // Without a maker it would be Issue of nothing in particular.
  assert.match(
    forged((steps) =>
      steps.map((step) => {
        const { madeBy, ...rest } = step;
        void madeBy;
        return rest;
      }),
    ),
    /A step makes a slip, a record or an invoice draft/u,
  );
  // Posted before it is made.
  assert.match(
    forged((steps) => [steps[0]!, steps[2]!, steps[1]!, ...steps.slice(3)]),
    /takes from stock the slip that an earlier step/u,
  );
  // The invoice's Issue on the slip.
  assert.match(
    forged((steps) =>
      steps.map((step) =>
        step.operationId === ISSUE
          ? { ...step, madeBy: steps[1]!.stepId }
          : step,
      ),
    ),
    /with that record’s own action/u,
  );
  // A maker cannot leave while another step posts what it makes.
  const off = applyCustomizationPatches(design(postingSteps(before)), [
    orderStep('Finish', { operation: MAKE_SLIP, remove: true }),
  ]);
  assert.equal(off.status, 'unsupported');
  assert.match(JSON.stringify(off), /Take that step off first/u);
});

test('it is offered only where the action makes such a record; the words say whose right, which figures, and that nothing is sent', () => {
  const at = (authored: Row) =>
    linkedStepTargets(authored).find(({ entityId }) => entityId === ORDER)!;
  assert.equal(at(before).posts, undefined);
  const made = design([orderStep('Finish', { operation: BILL })]);
  const target = at(made);
  assert.deepEqual(
    target.posts!.map(({ operation, madeBy, acts }) => [
      operation,
      madeBy,
      acts,
    ]),
    [[ISSUE, BILL, 'issueBill']],
  );
  const choice = {
    kind: 'addLinkedStep',
    entity: ORDER,
    action: 'Finish',
    operation: ISSUE,
    madeBy: BILL,
  };
  const drafted = draftLinkedStep([target], choice);
  assert.deepEqual(drafted, choice);
  assert.throws(
    () => draftLinkedStep([target], { ...choice, action: 'Close' }),
    /Add that step first/u,
  );
  const sentence = linkedStepSentence(
    target,
    target.moves.find(({ action }) => action === 'Finish')!,
    listedSteps(target).find((step) => isChoice(step, drafted))!,
  );
  assert.match(
    sentence,
    /also does “Issue” on the Invoice that “Bill work order” makes/u,
  );
  assert.match(sentence, /separate right to issue/u);
  assert.match(sentence, /Nothing is sent to the customer/u);
  assert.match(sentence, /exactly those are posted/u);
  assert.match(sentence, /An automation never does it/u);
  const full = design(postingSteps(before));
  const finish = finishOf(full);
  const issue = (finish.linkedSteps as Row[]).at(-1)!;
  const machine = (full.stateMachines as Row[]).find((m) =>
    (m.transitions as Row[]).includes(finish),
  )!;
  assert.match(
    storedActionSentence(full as never, machine, finish, issue)!,
    /“Issue” on the Invoice that “Bill work order” makes/u,
  );
  const removals = linkedStepRemovals(full).filter(
    ({ action }) => action === 'Finish',
  );
  const member = draftLinkedStepRemoval(removals, { ...choice, remove: true });
  const off = applyCustomizationPatches(full, [member as CustomizationPatch]);
  assert.equal(off.status, 'applied');
  assert.equal(
    (finishOf((off as { authored: Row }).authored).linkedSteps as Row[]).length,
    4,
  );
  assert.equal(LINKED_STEP_LIMIT, 6);
});

test('the yes binds every figure, the day and the posted record, and nothing that only the press can know', () => {
  const figures = {
    summary: 'Issue stock effective 2026-12-23T10:00:00.000Z. Total CAD 5.00.',
    columns: ['Item', 'Quantity'],
    rows: [
      ['Filter', '2'],
      ['Belt', '1'],
    ],
  };
  const read = figuresDigest(figures, '2026-12-23', 'lines');
  assert.equal(
    figuresDigest(
      {
        ...figures,
        summary: figures.summary.replace('10:00:00.000Z', '10:07:31.120Z'),
        rows: figures.rows.toReversed(),
      },
      '2026-12-23',
      'lines',
    ),
    read,
    'the moment of the press, or the order of new records, is no change',
  );
  for (const [what, digest] of [
    [
      'total',
      figuresDigest(
        { ...figures, summary: figures.summary.replace('5.00', '6.00') },
        '2026-12-23',
        'lines',
      ),
    ],
    [
      'quantity',
      figuresDigest(
        { ...figures, rows: [['Filter', '3'], figures.rows[1]!] },
        '2026-12-23',
        'lines',
      ),
    ],
    ['day', figuresDigest(figures, '2026-12-24', 'lines')],
    ['posted record', figuresDigest(figures, '2026-12-23', 'other lines')],
  ])
    assert.notEqual(digest, read, `another ${what!} would be posted unread`);
});

test('an approval covers the figures of what is posted, and an approval of any other list keeps its bytes', () => {
  const step = {
    operationId: ISSUE,
    stepId: 'northstar.app:linkedstep.x.2',
    targetEntityId: SLIP,
    time: 'confirmation',
    whenLinkEmpty: 'stop',
    operationKind: 'action',
  } as const;
  const digest = (shown: string, madeBy?: string) =>
    approvalArgumentsDigest(
      'move',
      { recordId: 'r', linkedSteps: [{ stepId: step.stepId, shown }] },
      undefined,
      [{ ...step, ...(madeBy ? { madeBy } : {}) }],
    );
  assert.notEqual(
    digest('a', 'northstar.app:linkedstep.x'),
    digest('b', 'northstar.app:linkedstep.x'),
    'an approval would cover figures nobody read',
  );
  assert.equal(digest('a'), digest('b'));
});

test('the person reads the button’s own figures, or that there is nothing to post', () => {
  const line = {
    kind: 'action',
    stepId: 's',
    operationId: TAKE_SLIP,
    targetEntityId: SLIP,
    targetRecordId: null,
    madeBy: 'm',
  } as const;
  const names = {
    kind: 'issueBill',
    step: 'Issue',
    target: 'an invoice',
    made: null,
    typeLabel: 'Invoice',
  } as const;
  const said = stepActionLine(
    {
      ...line,
      outcome: 'run',
      figures: { summary: 'Total CAD 150.50.', columns: [], rows: [] },
    },
    names,
  );
  assert.match(said, /also issue the Invoice \(Issue\): Total CAD 150\.50\./u);
  assert.match(said, /Exactly these figures are issued, or nothing/u);
  assert.equal(
    stepActionLine(
      { ...line, outcome: 'rule', refusal: nothingToPost('issueBill', 0) },
      names,
    ),
    'There is no invoice to issue: nothing was billed.',
  );
});
