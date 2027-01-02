/** START-1: what is decided about a clock and a failed run without a database. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { CompanyCodeNoRoom } from '../../packages/postgres-provider/src/company-code-place.js';
import {
  calendarRecurrenceProblem,
  describeCalendarRecurrence,
} from '../../packages/canonical-model/src/calendar-recurrence.js';
import {
  clockPayload,
  clockView,
  clockViewTargets,
  clockViewProblem,
} from '../../packages/canonical-model/src/clock-start.js';
import { VIEWER_OPERAND_IDS } from '../../packages/canonical-model/src/surface-presentation-schema.js';
import {
  RUN_ENDS,
  begunForGone,
  runEnd,
} from '../../packages/canonical-model/src/run-ends.js';
import {
  passes,
  WorkflowTryLater,
} from '../../packages/postgres-provider/src/workflow-execution.js';
import { CLOCK_SOURCE } from '../../packages/canonical-model/src/clock-source.js';
import { buttonOffers } from '../../packages/canonical-model/src/step-catalog.js';
import { workflowTriggerDrafterLines } from '../../packages/canonical-model/src/workflow-trigger-events.js';
import {
  ERRAND,
  ERRAND_VIEW,
  errandDesign,
  tallyType,
} from '../helpers/workflow-clock-designs.js';
import { flowRelease } from '../helpers/workflow-flow-world.js';
import { linksWithoutRecord } from '../../packages/postgres-provider/src/workflow-sdk.js';

test('the last working day of the month is said in words, and a day of no week is refused', () => {
  const rule = (lastOf: readonly number[]) => ({
    pattern: { kind: 'monthly', day: { lastOf }, everyMonths: 1 },
    at: '17:00',
    start: '2027-01-01',
  });
  assert.match(describeCalendarRecurrence(rule([1, 2, 3, 4, 5]))!, /last/u);
  assert.equal(calendarRecurrenceProblem(rule([5])), null);
  for (const wrong of [[], [0], [8], [1, 1]])
    assert.ok(calendarRecurrenceProblem(rule(wrong)), String(wrong));
});

test('a payload names what is started, and never more than is known', () => {
  const starts = { kind: 'workflow', id: 'morning' };
  assert.deepEqual(clockPayload({ starts, overlap: 'wait', more: 1 }), {
    starts,
    overlap: 'wait',
  });
  for (const wrong of [
    null,
    {},
    { starts },
    { starts, overlap: 'twice' },
    { starts: { kind: 'workflow' }, overlap: 'skip' },
  ])
    assert.equal(clockPayload(wrong), null);
});

test('a view that depends on who looks is no view for a clock', () => {
  const view = (value: unknown) =>
    ({ viewId: 'v', filters: [{ field: 'f', value }] }) as never;
  assert.equal(clockViewProblem(view('open')), null);
  assert.match(clockViewProblem(view(VIEWER_OPERAND_IDS[0]))!, /nobody looks/u);
  assert.equal(clockView({ surfaces: [], queries: [] }, 'e', 'v'), null);
});

test('the assistant is told which saved views a clock may look with, and to make one first where there is none', () => {
  const { authored } = flowRelease([tallyType, ...errandDesign]);
  const views = clockViewTargets(authored).filter(
    ({ recordTypeId }) => recordTypeId === ERRAND,
  );
  assert.deepEqual(views, [
    { recordTypeId: ERRAND, viewId: ERRAND_VIEW, label: 'Not reported' },
  ]);
  const said = (more: typeof views) =>
    workflowTriggerDrafterLines([], [], [], [], [], false, more).join('\n');
  assert.ok(
    said(views).includes(
      `${ERRAND_VIEW} ("Not reported", recordTypeId ${ERRAND})`,
    ),
  );
  assert.match(said([]), /has to be made first/u);
});

test('a workflow that no record begins links what it makes to none, and is told so when it is drafted', () => {
  const grants = { operations: ['make'], queries: [] };
  const example = (relations?: object, kind = 'operation') => [
    { effects: [{ call: { kind, input: { values: {}, relations } } }] },
  ];
  const operation = (required: boolean) =>
    [
      {
        operationId: 'make',
        inputContract: { relationInputs: [{ relationId: 'r', required }] },
      },
    ] as never;
  const clock = { kind: 'clock', triggerVersion: 'v1' };
  const said = (
    trigger: unknown,
    examples = example({ r: 'x' }),
    required = false,
  ) => linksWithoutRecord({ trigger, grants }, examples, operation(required));
  assert.match(said(clock)!, /cannot be linked to a record/u);
  assert.match(said(clock, example(), true)!, /cannot be linked/u);
  assert.equal(said(clock, example()), null);
  assert.match(
    said(clock, example({ r: 'x' }, 'requestApproval'))!,
    /after a yes or without one/u,
  );
  assert.equal(said(clock, example({ r: 'x' }, 'propose')), null);
  assert.equal(said({ ...clock, each: { viewId: 'v' } }), null);
  assert.equal(said({ kind: 'recordCreated' }), null);
  assert.equal(said('goodsReceiptPosted'), null);
});

test('what passes by itself is a closed list, wherever it stands in the fault', () => {
  const fault = (code: string) => Object.assign(new Error('no'), { code });
  for (const code of [
    '08006',
    '40001',
    '40P01',
    '53300',
    '55P03',
    '57P01',
    'ECONNRESET',
  ])
    assert.equal(passes(new Error('step', { cause: fault(code) })), true, code);
  assert.equal(passes(new WorkflowTryLater('busy')), true);
  // Ten looks without a room would else end every run of a company.
  assert.equal(passes(new CompanyCodeNoRoom()), true);
  assert.equal(passes(new Error('Connection terminated unexpectedly')), true);
  // A statement that takes too long would take too long again.
  for (const code of ['57014', '23505', 'P0001', '42P01'])
    assert.equal(passes(fault(code)), false, code);
  assert.equal(passes(new Error('a plain fault')), false);
  assert.equal(passes('no error at all'), false);
});

test('every reason has its words; one that nobody listed is told, and goes on for nobody', () => {
  for (const [reason, { words, goesOn, told }] of Object.entries(RUN_ENDS)) {
    assert.match(words, /\.$/u, reason);
    assert.ok(told || !goesOn, reason);
  }
  assert.deepEqual(
    ['QUANTITY_BELOW_ZERO', 'changed-call', 'something-new'].map((reason) => {
      const { told, goesOn } = runEnd(reason);
      return [told, goesOn];
    }),
    [
      [true, true],
      [true, false],
      [true, false],
    ],
  );
  assert.match(begunForGone('Eve'), /Eve, .*made twice/u);
});

test('a role can be taken away on the list of clocks also after the last workflow is gone', () => {
  const list = { list: { source: { sourceId: CLOCK_SOURCE } } };
  const offered = (design: object, act: 'giveWorkflowRole' | 'setClock') =>
    [...buttonOffers(design).values()]
      .flat()
      .some(({ entry }) => entry.kind === act);
  assert.equal(offered({ surfaces: [list] }, 'giveWorkflowRole'), true);
  // There is nothing to set a clock for, and without the list no place for it.
  assert.equal(offered({ surfaces: [list] }, 'setClock'), false);
  assert.equal(offered({ surfaces: [] }, 'giveWorkflowRole'), false);
  assert.equal(offered({ workflows: [{}] }, 'giveWorkflowRole'), true);
});
