/**
 * STEPS-2 (a): a step that sets a field: where it stands in a list, what it
 * may set, which designs are refused in words, and what the owner, the
 * approver and the person read.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  compiledLinkedSteps,
  LINKED_STEP_FIELD_OPERATION_READER,
} from '../../packages/canonical-model/src/linked-step.js';
import {
  applyCustomizationPatches,
  draftLinkedStep,
  linkedStepTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  draftLinkedStepRemoval,
  linkedStepRemovals,
  linkedStepSentence,
} from '../../packages/customization/src/linked-step.js';
import {
  actionInput,
  reviewedValueStands,
} from '../../packages/runtime/src/step-actions.js';
import { approvalStepSentence } from '../../packages/runtime/src/approval-linked-step.js';
import { stepActionLine } from '../../apps/web/src/step-actions.js';
import {
  CREW,
  EDIT,
  EDIT_JOB,
  fieldOf,
  fieldStepBefore,
  fieldSteps,
  fixed,
  LINK,
  opOf,
  stepOf,
  TICKET,
  today,
  withFieldSteps,
} from '../helpers/step-field-fixture.js';

type Row = Record<string, unknown>;
const closedOn = fieldOf('ticket_closed_on');
const authored = (steps?: readonly CustomizationPatch[]) => {
  const result = withFieldSteps(steps);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
  return (result as { authored: Row }).authored;
};
const problemOf = (...steps: CustomizationPatch[]) =>
  compiledLinkedSteps(authored(steps) as never).problem?.rule;
const setsClosedOn = stepOf('Close', { operation: EDIT, ...today(closedOn) });
const target = (design: unknown = fieldStepBefore()) =>
  linkedStepTargets(design).find(({ entityId }) => entityId === TICKET)!;

test('fields are set first, wherever the owner adds them, and an older runtime refuses the design', () => {
  const design = authored();
  const { problem, moves } = compiledLinkedSteps(design as never);
  assert.equal(problem, null);
  assert.deepEqual(
    moves
      .get(opOf('ticket_action_close'))!
      .map((s) => s.setField?.fieldId ?? s.operationId),
    [closedOn, fieldOf('job_crew'), opOf('job_action_start')],
  );
  assert.ok(
    postingOperationReaderFloors(design as never).includes(
      LINKED_STEP_FIELD_OPERATION_READER,
    ),
    'an older runtime would read a design that sets a field',
  );
  const plain = authored([
    stepOf('Close', { link: LINK, operation: opOf('job_action_start') }),
  ]);
  assert.ok(
    !postingOperationReaderFloors(plain as never).includes(
      LINKED_STEP_FIELD_OPERATION_READER,
    ),
  );
});

test('a step sets no amount, no quantity and no value that does not fit', () => {
  const sets = (more: Row) =>
    problemOf(stepOf('Close', { link: LINK, operation: EDIT_JOB, ...more }));
  assert.match(sets(fixed(fieldOf('job_hours'), '8'))!, /never an amount/u);
  assert.match(sets(today(fieldOf('job_crew')))!, /Crew is not a date/u);
  assert.match(sets({})!, /names the field and its value/u);
  for (const wrong of ['2026-02-30', 'soon'])
    assert.match(
      problemOf(
        stepOf('Close', { operation: EDIT, ...fixed(closedOn, wrong) }),
      )!,
      /cannot set Closed on to this value/u,
    );
  assert.match(
    problemOf(
      stepOf('Close', {
        operation: EDIT,
        ...fixed(fieldOf('ticket_outcome'), 'Skipped'),
      }),
    )!,
    /cannot set Outcome/u,
  );
  assert.match(
    problemOf(
      stepOf('Close', {
        link: LINK,
        operation: opOf('job_action_start'),
        ...today(closedOn),
      }),
    )!,
    /Only a step that edits a record sets a field/u,
  );
});

test('a list that could never be carried out is refused in words', () => {
  const twice = withFieldSteps([setsClosedOn, setsClosedOn]);
  assert.equal(twice.status, 'unsupported');
  // The approval covers the ticket as it is; the field would change it first.
  assert.match(
    problemOf(
      {
        kind: 'requireApproval',
        entity: TICKET,
        action: 'Close',
      } as CustomizationPatch,
      setsClosedOn,
    )!,
    /needs an approval cannot also set a field of its own record/u,
  );
  const crew = stepOf('Close', {
    link: LINK,
    operation: EDIT_JOB,
    ...fixed(fieldOf('job_crew'), CREW),
  });
  assert.match(
    problemOf(
      {
        kind: 'requireApproval',
        entity: 'northstar.app:entity.custom_job',
        action: 'Start',
      } as CustomizationPatch,
      crew,
      stepOf('Close', { link: LINK, operation: opOf('job_action_start') }),
    )!,
    /the approval would no longer fit/u,
  );
  // A design that did not come from the form is held to the same order.
  const design = structuredClone(authored());
  const close = (design.stateMachines as Row[])
    .flatMap((machine) => machine.transitions as Row[])
    .find((move) => move.label === 'Close' && move.linkedSteps)!;
  close.linkedSteps = (close.linkedSteps as Row[]).toReversed();
  assert.match(
    compiledLinkedSteps(design as never).problem!.rule,
    /sets fields first/u,
  );
});

test('the form and the assistant offer the fields, draft the same step, say it in words and take it off again', () => {
  const offered = target().sets!;
  assert.deepEqual(
    offered.map(({ linkLabel, fields }) => [
      linkLabel,
      fields!.map(({ label }) => label),
    ]),
    [
      ['', ['Name', 'Closed on', 'Checked', 'Outcome']],
      ['Job', ['Name', 'Crew']],
    ],
  );
  const choice = {
    kind: 'addLinkedStep',
    entity: TICKET,
    action: 'Close',
    operation: EDIT,
  };
  assert.throws(
    () => draftLinkedStep([target()], choice),
    /Say which field the step sets/u,
  );
  const step = draftLinkedStep([target()], { ...choice, ...today(closedOn) });
  assert.deepEqual(step, { ...choice, ...today(closedOn) });
  const sentence = linkedStepSentence(
    target(),
    target().moves.find(({ action }) => action === 'Close')!,
    offered[0]!,
    false,
    undefined,
    step.setField,
  );
  assert.match(
    sentence,
    /also does “Set Closed on to the day the person confirms” on the Ticket itself/u,
  );
  assert.match(sentence, /written first, before the action/u);

  const design = authored();
  const removals = linkedStepRemovals(design).filter(
    ({ action }) => action === 'Close',
  );
  assert.deepEqual(
    removals.map(({ operationLabel }) => operationLabel),
    [
      'Set Closed on to the day the person confirms',
      `Set Crew to “${CREW}”`,
      'Start',
    ],
  );
  const { fieldId } = removals[0]!;
  const off = applyCustomizationPatches(design, [
    draftLinkedStepRemoval(removals, {
      ...choice,
      remove: true,
      fieldId,
    }) as CustomizationPatch,
  ]);
  assert.equal(off.status, 'applied');
  assert.deepEqual(
    linkedStepRemovals((off as { authored: Row }).authored)
      .filter(({ action }) => action === 'Close')
      .map(({ operationLabel }) => operationLabel),
    [`Set Crew to “${CREW}”`, 'Start'],
  );
  assert.equal(fieldSteps(fieldStepBefore()).length, 6);
});

test('the step sends the value that was read, and the page and the approver read it', () => {
  const set = {
    setField: { fieldId: closedOn, value: { kind: 'today' } },
  } as const;
  const told = {
    stepId: 'northstar.app:linkedstep.custom_ticket_close',
    targetRecordId: 'r',
    targetRevision: 4,
    expect: 'run',
    value: '2026-12-23',
  } as const;
  assert.deepEqual(actionInput('setField', told, 5, set), {
    recordId: 'r',
    expectedRevision: 5,
    patch: { [closedOn]: '2026-12-23' },
  });
  assert.equal(reviewedValueStands(set, '2026-12-23'), true);
  assert.equal(reviewedValueStands(set, undefined), false);
  assert.equal(reviewedValueStands({}, 'x'), false);
  assert.equal(
    reviewedValueStands(fixed(closedOn, '2026-01-01') as never, '2026-01-02'),
    false,
    'another value than the owner chose',
  );
  const names = {
    kind: 'setField',
    step: 'Edit',
    target: 'this ticket',
    made: null,
    typeLabel: 'Ticket',
    sets: { field: 'Closed on', value: '2026-12-23 (today)' },
  } as const;
  const line = {
    kind: 'action',
    stepId: told.stepId,
    operationId: EDIT,
    targetEntityId: TICKET,
    targetRecordId: 'r',
  } as const;
  assert.equal(
    stepActionLine({ ...line, outcome: 'run' }, names),
    'This will also set Closed on on this ticket to 2026-12-23 (today), before everything else.',
  );
  assert.match(
    stepActionLine({ ...line, outcome: 'refused' }, names),
    /has no calendar yet/u,
  );
  assert.equal(
    approvalStepSentence(
      {
        operationId: EDIT_JOB,
        targetEntityId: 'northstar.app:entity.custom_job',
        access: 'read',
        acts: true,
        targetRecordId: 'r',
        name: 'J-1',
        setField: {
          fieldId: 'f',
          value: { kind: 'fixed', value: CREW },
        },
      },
      [],
      { target: 'Job', state: String, field: () => 'Crew' },
    ),
    `This action also does “Set Crew to ${CREW}” on Job J-1, in the same confirmation: both are done, or neither. Your approval covers this step and its value.`,
  );
});
