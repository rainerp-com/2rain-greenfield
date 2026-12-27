/**
 * STEPS-1 (c): the engine actions of the catalogue as steps: which are
 * offered and where, what a design with one may not say, the words the owner,
 * the approver and the person read, and what the step sends.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  capabilityInserts,
  CAPABILITY_INSERTS,
} from '../../packages/canonical-model/src/capability-inserts.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  compiledLinkedSteps,
  linkableAction,
  LINKED_STEP_LIST_OPERATION_READER,
} from '../../packages/canonical-model/src/linked-step.js';
import {
  applyCustomizationPatches,
  draftLinkedStep,
  draftTimeEntries,
  linkedStepTargets,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { linkedStepSentence } from '../../packages/customization/src/linked-step.js';
import {
  actionInput,
  joinedStepNotes,
} from '../../packages/runtime/src/step-actions.js';
import { approvalStepSentence } from '../../packages/runtime/src/approval-linked-step.js';
import {
  stepActionLine,
  stepActionRefusal,
  type StepActionNames,
} from '../../apps/web/src/step-actions.js';
import {
  applyChain,
  ent,
  fld,
  hostChange,
  lineStockMember,
  op,
  rel,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
const REPAIR = ent('repair_order');
const FOLLOW = ent('follow_up');
const VISIT = ent('visit');
const TAKE = op('repair_order_lines_stock_draft_take');
const MAKE = op('repair_order_follow_up_generate');

let built: Row | undefined;
/** A Repair order that takes stock, is clocked on and makes a Follow up. */
function world(): Row {
  if (built) return built;
  const first = applyChain([hostChange()]);
  assert.equal(first.status, 'applied');
  const clock = draftTimeEntries(
    (first as { authored: Row }).authored as never,
    { entityId: REPAIR },
  );
  const result = applyChain([
    hostChange(),
    lineStockMember({ noun: 'parts' }, {}),
    ...clock,
    {
      kind: 'addRecordType',
      label: 'Follow up',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: FOLLOW, label: 'Job', target: REPAIR },
    {
      kind: 'addRecordType',
      label: 'Visit',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text' }],
    },
    { kind: 'addLink', entity: VISIT, label: 'Job', target: REPAIR },
    {
      kind: 'declareLifecycle',
      entity: VISIT,
      initial: 'Planned',
      states: [{ label: 'Planned' }, { label: 'Started' }],
      transitions: [{ from: 'Planned', to: 'Started', label: 'Start' }],
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make follow up',
      source: REPAIR,
      gate: { states: ['northstar.app:state.custom_repair_order_parts_used'] },
      target: {
        kind: 'create',
        entity: FOLLOW,
        backLink: rel('follow_up_job'),
        header: [{ from: fld('repair_order_name'), to: fld('follow_up_name') }],
        repeat: 'once',
      },
    },
  ]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 600));
  return (built = (result as { authored: Row }).authored);
}
const clockIn = () =>
  (world().operations as Row[]).find(
    (operation) =>
      (operation.timeClock as Row | undefined)?.operation === 'clockIn',
  )!.operationId as string;
const withSteps = (...patches: Row[]) =>
  applyCustomizationPatches(
    world(),
    patches.map((patch) => ({
      kind: 'addLinkedStep',
      ...patch,
    })) as unknown as CustomizationPatch[],
  );
const compiled = (result: ReturnType<typeof withSteps>) => {
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 400));
  return compiledLinkedSteps((result as { authored: Row }).authored as never);
};

test('the form offers each engine action once, on the record itself or through a link, and only after a move its button works after', () => {
  const targets = linkedStepTargets(world());
  const own = targets.find(({ entityId }) => entityId === REPAIR)!;
  const offered = (steps: typeof own.steps) =>
    steps
      .filter(({ acts }) => acts)
      .map(({ acts, link, onlyAfter }) => [acts, link ?? null, onlyAfter]);
  assert.deepEqual(offered(own.steps).sort(), [
    ['clockIn', null, undefined],
    ['clockOut', null, undefined],
    ['makeRecord', null, ['Parts used']],
    ['makeSlip', null, undefined],
  ]);
  const visit = targets.find(({ entityId }) => entityId === VISIT)!;
  assert.deepEqual(
    offered(visit.steps)
      .map(([acts, link]) => [acts, link])
      .sort(),
    ['clockIn', 'clockOut', 'makeRecord', 'makeSlip'].map((acts) => [
      acts,
      rel('visit_job'),
    ]),
  );
  const draft = (action: string) =>
    draftLinkedStep(targets, {
      kind: 'addLinkedStep',
      entity: REPAIR,
      action,
      operation: MAKE,
    });
  assert.deepEqual(draft('Parts used'), {
    kind: 'addLinkedStep',
    entity: REPAIR,
    action: 'Parts used',
    operation: MAKE,
  });
  assert.throws(
    () => draft('Done'),
    /does not work in the stage Done leads to\. It works after Parts used\./u,
  );
  const move = own.moves.find(({ action }) => action === 'Parts used')!;
  assert.match(
    linkedStepSentence(
      own,
      move,
      own.steps.find(({ operation }) => operation === MAKE)!,
    ),
    /^When a person confirms “Parts used” on a Repair order, the same confirmation also does “Make follow up” on the Repair order itself\. It makes the new record as that button does\. The person reads what it drafts before they confirm\. .*nothing of the action happens\.$/u,
  );
});

test('what is stored: an action step without a link acts on the record itself, after the moves, and asks for rung 191', () => {
  const result = withSteps(
    { entity: REPAIR, action: 'Parts used', operation: TAKE },
    { entity: REPAIR, action: 'Parts used', operation: MAKE },
  );
  const { moves, problem } = compiled(result);
  assert.equal(problem, null);
  const steps = moves.get(op('repair_order_action_parts_used'))!;
  assert.deepEqual(
    steps.map((step) => [
      step.operationId,
      step.operationKind,
      step.relationId,
      step.targetEntityId,
    ]),
    [
      [TAKE, 'action', undefined, REPAIR],
      [MAKE, 'action', undefined, REPAIR],
    ],
  );
  assert.ok(
    postingOperationReaderFloors(
      (result as { authored: Row }).authored as never,
    ).includes(LINKED_STEP_LIST_OPERATION_READER),
  );
});

test('a design is refused in words where the button could not work; a draft may come from a record the list moved', () => {
  assert.equal(
    compiled(withSteps({ entity: REPAIR, action: 'Done', operation: MAKE }))
      .problem?.rule,
    'This step’s button does not work in the stage the action leads to.',
  );
  assert.equal(
    compiled(
      withSteps(
        {
          entity: VISIT,
          action: 'Start',
          link: rel('visit_job'),
          operation: op('repair_order_action_parts_used'),
        },
        {
          entity: VISIT,
          action: 'Start',
          link: rel('visit_job'),
          operation: MAKE,
        },
      ),
    ).problem,
    null,
    'a draft from the stage the list moves the job to is refused',
  );
  // “Start the visit: move the job to In progress and clock me in.”
  const start = withSteps(
    {
      entity: VISIT,
      action: 'Start',
      link: rel('visit_job'),
      operation: clockIn(),
    },
    {
      entity: VISIT,
      action: 'Start',
      link: rel('visit_job'),
      operation: op('repair_order_action_parts_used'),
    },
  );
  const list = compiled(start);
  assert.equal(list.problem, null);
  assert.deepEqual(
    list.moves
      .get(op('visit_action_start'))!
      .map(({ operationKind }) => operationKind),
    ['move', 'action'],
    'a move added later runs before the clock',
  );
  // No other engine action is a step: posting, issuing and putting back.
  const linkable = (world().operations as Row[]).filter(
    ({ operationId, effect }) =>
      (effect as Row).kind === 'registeredCapabilityEffect' &&
      linkableAction(world() as never, String(operationId), REPAIR)?.kind,
  );
  assert.deepEqual(
    linkable.map(({ operationId }) => operationId).sort(),
    [TAKE, MAKE, clockIn(), clockIn().replace('_in', '_out')].sort(),
  );
});

test('every engine action of the catalogue says in the one table what it writes', () => {
  const pkg = normalizeApplicationPackage(
    structuredClone(world()) as never,
  ) as never as {
    readonly operations: readonly {
      readonly operationId: string;
      readonly effect: { readonly capability?: { readonly targetId: string } };
    }[];
  };
  for (const id of [TAKE, MAKE, clockIn()]) {
    const operation = pkg.operations.find((o) => o.operationId === id)!;
    assert.ok(
      Object.hasOwn(CAPABILITY_INSERTS, operation.effect.capability!.targetId),
    );
    assert.notEqual(
      capabilityInserts(operation as never, pkg as never).kind,
      'unknown',
      `${id} writes nobody knows what`,
    );
  }
});

const names = (kind: StepActionNames['kind'], more = {}): StepActionNames => ({
  kind,
  step: 'Take',
  target: 'this repair order',
  made: 'Slip',
  typeLabel: 'Repair order',
  zone: 'America/Toronto',
  ...more,
});
const line = {
  kind: 'action',
  stepId: 's',
  operationId: TAKE,
  targetEntityId: REPAIR,
  targetRecordId: 'r',
} as const;

test('the person reads what each step does or why it stops, and never a key', () => {
  const says = (kind: StepActionNames['kind'], more = {}) =>
    stepActionLine({ ...line, outcome: 'run', ...more }, names(kind));
  assert.match(
    says('makeSlip'),
    /Nothing leaves stock until a person confirms/u,
  );
  assert.match(says('billLines'), /The draft is not issued\./u);
  assert.match(
    says('clockOut', { clockedInAt: '2031-03-04T09:00:00Z' }),
    /clocked in since 4 March 2031, 04:00, without a note/u,
  );
  assert.match(
    stepActionLine({ ...line, outcome: 'permission' }, names('makeSlip')),
    /You can't use Take/u,
  );
  assert.match(
    stepActionRefusal(new Error('worker.notLinked'), names('clockIn')),
    /not linked to a worker/u,
  );
  assert.equal(
    stepActionRefusal(new Error('some.internalKey'), names('makeRecord')),
    'Take cannot be done now. Open the record and choose Take there to see why.',
  );
});

test('the approver is told that the step is covered and its figures are not', () => {
  const told = approvalStepSentence(
    {
      operationId: MAKE,
      targetEntityId: REPAIR,
      access: 'read',
      acts: true,
      own: true,
    },
    [{ operationId: MAKE, label: 'Make follow up' }] as never,
    { target: 'Repair order', state: String },
  );
  assert.match(told, /“Make follow up” on this record itself/u);
  assert.match(told, /covers this step, but not its figures/u);
});

test('a step sends the record and nothing a person would have typed; its notes keep who may read them', () => {
  const reviewed = {
    stepId: 's',
    targetRecordId: 'r',
    targetRevision: 3,
    expect: 'run',
  } as const;
  assert.deepEqual(actionInput('makeSlip', reviewed, 4), { recordId: 'r' });
  assert.deepEqual(actionInput('makeRecord', reviewed, 4), {
    recordId: 'r',
    expectedRevision: 4,
  });
  assert.equal(actionInput('clockOut', reviewed, 4), null);
  assert.deepEqual(
    joinedStepNotes(undefined, [
      {
        label: 'Bill lines',
        result: {
          drafted: 0,
          notes: ['Line 1 of 40.00 is billed already.'],
          noteReads: [{ plain: 'A line was left out.', about: ['x'] }],
        },
      },
    ]),
    {
      notes: [
        '“Bill lines” was done with it: nothing new was drafted.',
        'Line 1 of 40.00 is billed already.',
      ],
      noteReads: [
        {
          plain: '“Bill lines” was done with it: nothing new was drafted.',
          about: [],
        },
        { plain: 'A line was left out.', about: ['x'] },
      ],
    },
  );
});
