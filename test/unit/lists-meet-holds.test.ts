/**
 * BATCH-262, STEPS-1 beside the pieces it met here, without a database: what
 * a list of steps may not be since a record it opens (GREEN-TAG-1), a stored
 * hold (BOOKING-EDGES-1), a stage in which nothing is billed
 * (BILL-LINES-STAGE-1) and lines that were taken (BILL-TAKEN-1) exist.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  compiledLinkedSteps,
  linkableAction,
  linkableMove,
} from '../../packages/canonical-model/src/linked-step.js';
import { doneByOwnStep } from '../../packages/canonical-model/src/move-condition.js';
import {
  firstMovesOf,
  LIST_AND_OPENED_RECORD,
  openedRecordsProblem,
} from '../../packages/canonical-model/src/opened-record.js';
import {
  customizationTargets,
  draftLinkedStep,
  draftOpenedRecord,
  type CustomizationTargets,
} from '../../packages/customization/src/index.js';
import { draftStepOff } from '../../packages/customization/src/ai-draft.js';
import { saySteps } from '../../packages/customization/src/booking-rules.js';
import { stepOf } from '../../packages/postgres-provider/src/record-holds.js';
import { DOCGEN_BILL } from '../helpers/docgen-fixture.js';
import { linkedStepBase } from '../helpers/linked-step-fixture.js';
import { composeReturnedUnit } from '../helpers/returned-unit-setup.js';
import { edgesBefore, ORDER } from '../helpers/step-edges-fixture.js';
import { normalized, relation, TYPES } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const ref = (targetId: string) => ({
  kind: 'canonicalReference',
  schemaVersion: 'v6',
  targetId,
});
const movesOf = (revision: Row) =>
  (revision.stateMachines as Row[]).flatMap(
    (machine) => machine.transitions as Row[],
  );

let orders: Row | undefined;
/** The work order whose lines a button bills; it names no stages. */
const world = () =>
  structuredClone((orders ??= edgesBefore(linkedStepBase()))) as Row;
const billOf = (revision: Row) =>
  (revision.documentGenerations as Row[]).find(
    (one) => one.operationId === DOCGEN_BILL.operation,
  )! as Row & { target: { lines: Row }; gateStateIds?: string[] };

test('“cancel, then bill the lines” is refused in the design: a cancelled record is not billed', () => {
  const problem = (cancels: boolean, chosen = false, wayBack = false) => {
    const revision = world();
    const bill = billOf(revision);
    delete bill.gateStateIds;
    const move = movesOf(revision).find(
      (one) =>
        one.label === 'Close' &&
        String(one.transitionId).includes('work_order'),
    )!;
    const to = (move.toState as Row).targetId as string;
    // The stage is an end, and every action into it cancels the order.
    for (const machine of revision.stateMachines as Row[])
      machine.transitions = (machine.transitions as Row[]).filter(
        (one) =>
          (one.fromState as Row | undefined)?.targetId !== to &&
          (one === move || (one.toState as Row | undefined)?.targetId !== to),
      );
    if (wayBack)
      (
        (revision.stateMachines as Row[]).find((one) =>
          (one.transitions as Row[]).includes(move),
        )!.transitions as Row[]
      ).push({
        ...move,
        transitionId: `${String(move.transitionId)}_back`,
        fromState: move.toState,
        toState: move.fromState,
        meaning: undefined,
        linkedSteps: undefined,
      });
    if (cancels) move.meaning = 'cancels';
    else delete move.meaning;
    if (chosen) bill.gateStateIds = [to];
    move.linkedSteps = [
      {
        kind: 'linkedStep',
        schemaVersion: 'v6',
        stepId: 'northstar.app:linkedstep.cancel_then_bill',
        operationId: DOCGEN_BILL.operation,
        operationKind: 'action',
        time: 'confirmation',
        whenLinkEmpty: 'stop',
      },
    ];
    return compiledLinkedSteps(revision as never).problem?.rule;
  };
  assert.equal(
    problem(true),
    'This step’s button does not work in the stage the action leads to.',
    'a bill that can never be drafted is accepted',
  );
  assert.equal(problem(false), undefined, 'a finished order is billed');
  assert.equal(problem(true, true), undefined, 'the owner chose that stage');
  // The press bills nothing there; the design was accepted before, and is.
  assert.equal(
    problem(true, false, true),
    undefined,
    'a recorded change to a stage with a way back is refused now',
  );
});

test('a button that bills lines, what was taken or clocked time is a step: not one that credits or collects', () => {
  const kindOf = (lines: string, target?: string) => {
    const revision = world();
    const bill = billOf(revision);
    bill.target.lines.kind = lines;
    if (target) (bill.target as Row).kind = target;
    return linkableAction(revision as never, DOCGEN_BILL.operation, ORDER)
      ?.kind;
  };
  assert.deepEqual(
    [
      kindOf('relation'),
      kindOf('taken'),
      kindOf('time'),
      kindOf('relation', 'credit'),
      kindOf('relation', 'collect'),
    ],
    ['billLines', 'billLines', 'billLines', null, null],
  );
});

test('an action that opens a record takes no draft and no clock into its list, by one sentence in the form and the compiler', () => {
  const revision = structuredClone(
    normalized(composeReturnedUnit().authored),
  ) as unknown as Row;
  assert.equal(openedRecordsProblem(revision as never), null);
  const opening = (revision.operations as Row[]).find(
    (one) => one.opens && (one.effect as Row).transition,
  )!;
  const id = ((opening.effect as Row).transition as Row).targetId;
  const move = movesOf(revision).find((one) => one.transitionId === id)!;
  const draft = {
    kind: 'linkedStep',
    operationId: 'northstar.app:operation.custom_any_button',
    operationKind: 'action',
  };
  move.linkedSteps = [...((move.linkedSteps as Row[]) ?? []), draft];
  assert.deepEqual(openedRecordsProblem(revision as never), {
    subject: opening.operationId,
    rule: LIST_AND_OPENED_RECORD,
  });
  // The form and the assistant say the same, whichever is asked first.
  const targets = customizationTargets(
    normalized(composeReturnedUnit().authored) as never,
  ) as CustomizationTargets;
  const host = targets.linkedSteps!.find(({ moves }) =>
    moves.some(({ opens }) => opens),
  );
  assert.ok(host, 'no listed move opens a record');
  const target = {
    ...host,
    steps: [
      {
        linkLabel: '',
        targetEntityId: host.entityId,
        targetLabel: host.label,
        operation: draft.operationId,
        operationLabel: 'Any button',
        acts: 'makeRecord' as const,
        facts: { operation: draft.operationId, family: 'action' as const },
      },
    ],
  };
  assert.throws(
    () =>
      draftLinkedStep([target], {
        kind: 'addLinkedStep',
        entity: host.entityId,
        action: host.moves.find(({ opens }) => opens)!.action,
        operation: draft.operationId,
      }),
    { message: LIST_AND_OPENED_RECORD },
  );
  const [first] = targets.openedRecords ?? [];
  assert.ok(first, 'no listed step can open a record');
  assert.throws(
    () =>
      draftOpenedRecord([{ ...first, engineStep: true }], first.operation, {
        record: first.opens.id,
        link: first.links[0]!.id,
      }),
    { message: LIST_AND_OPENED_RECORD },
  );
  // An opened record’s own first move: nobody would read what it drafts.
  const opened = (opening.opens as Row).entityId as string;
  const [own] = firstMovesOf(revision, opened);
  assert.ok(own, 'the opened record has no first move: this proves nothing');
  const made = (
    (
      (revision.operations as Row[]).find(
        (one) => one.operationId === own.operationId,
      )!.effect as Row
    ).transition as Row
  ).targetId;
  const refusesStep = (step: Row, says: string) => {
    movesOf(revision).find((one) => one.transitionId === made)!.linkedSteps = [
      step,
    ];
    assert.ok(
      !firstMovesOf(revision, opened).some(
        ({ operationId }) => operationId === own.operationId,
      ),
      says,
    );
  };
  refusesStep(draft, 'a first move that makes a draft is offered');
  // BATCH-263: nor what STEPS-2 lets a list do.
  refusesStep(
    { ...draft, madeBy: 'northstar.app:operation.custom_other_button' },
    'a first move that posts what it makes is offered',
  );
  refusesStep(
    {
      ...draft,
      setField: {
        fieldId: 'northstar.app:field.custom_any_day',
        value: { kind: 'today' },
      },
    },
    'a first move that sets a field is offered',
  );
});

test('a step that may stay undone keeps no promise: the action’s own wait stands', () => {
  const [there, link] = [
    'northstar.app:state.job_started',
    'northstar.app:relation.visit_job',
  ];
  const revision = {
    operations: [
      {
        operationId: 'northstar.app:operation.job_start',
        effect: { transition: ref('northstar.app:transition.job_start') },
      },
    ],
    stateMachines: [
      {
        transitions: [
          {
            transitionId: 'northstar.app:transition.job_start',
            toState: ref(there),
          },
        ],
      },
    ],
  };
  const done = (more: Row) =>
    doneByOwnStep(
      revision,
      {
        linkedSteps: [
          {
            operationId: 'northstar.app:operation.job_start',
            operationKind: 'move',
            relationId: link,
            ...more,
          },
        ],
      },
      { kind: 'linkedIn', relationId: link, stateIds: [there] } as never,
    );
  assert.equal(done({}), true);
  assert.equal(
    done({ whenRefused: 'goOn' }),
    false,
    'a visit may be completed though its job never started',
  );
});

test('who has the unit after a list is said by the step that moves it, not by the first one over the link', () => {
  const catalog = structuredClone(
    normalized(composeReturnedUnit().authored).operations,
  ) as unknown as Row[];
  const link = relation(`${TYPES.job}_fleet_unit`);
  const stops = catalog.find(
    (one) => (one.booking as Row | undefined)?.resourceBlocks,
  )!;
  const block = (
    stops.booking as { resourceBlocks: { fieldId: string; values: string[] } }
  ).resourceBlocks;
  // The owner lists a second stage in which a unit cannot be booked.
  const paint = 'northstar.app:state.in_paint';
  block.values = [...block.values, paint];
  const effect = {
    kind: 'transitionStateEffect',
    entity: ref(String((stops.booking as Row).resourceEntity)),
    stateFieldId: block.fieldId,
    fromStateId: block.values[0],
    toStateId: paint,
  };
  const does = (steps: Row[]) =>
    stepOf(
      catalog as never,
      { effect: { linkedSteps: steps } } as never,
      link,
      effect as never,
    ).does;
  const move = { relationId: link, operationKind: 'move', keeps: true };
  assert.equal(does([move]), 'keeps');
  assert.equal(
    does([{ relationId: link }, move]),
    'keeps',
    'a hand-over before it lets the unit go',
  );
});

test('a move between stages that stop bookings promises no stage: the unit may stay where another record has it', () => {
  const revision = normalized(composeReturnedUnit().authored) as unknown as Row;
  const unit = `northstar.app:entity.${TYPES.unit}`;
  const leads = (action: string) =>
    linkableMove(
      revision as never,
      `northstar.app:operation.${TYPES.unit}_action_${action}`,
      unit,
    );
  assert.ok(leads('back_in_service'));
  assert.equal(leads('back_in_service')!.toStateId, undefined);
});

test('the owner’s word on who has the unit goes to the step that moves it, never to a hand-over over the same link', () => {
  const [entity, link] = [
    'northstar.app:entity.job',
    'northstar.app:relation.r',
  ];
  const steps: Row[] = [
    { relationId: link },
    { relationId: link, operationKind: 'move' },
  ];
  saySteps(
    {
      stateMachines: [
        {
          entity: ref(entity),
          transitions: [{ label: 'Start', linkedSteps: steps }],
        },
      ],
    },
    { entity, link, action: 'Start', keeps: true } as never,
  );
  assert.deepEqual(
    steps.map((one) => one.keeps),
    [undefined, true],
  );
});

test('the assistant takes off what was named: a step of the list, or the record an operation opens', () => {
  const at = { entityId: 'e', label: 'Job', action: 'Close' };
  const targets = {
    linkedStepRemovals: [
      {
        ...at,
        targetLabel: 'Job',
        operationLabel: 'Make docket',
        operation: 'docket',
        own: true as const,
      },
      {
        ...at,
        targetLabel: 'Unit',
        operationLabel: 'Back',
        link: 'unit',
        operation: 'back',
      },
    ],
    openedRecordRemovals: [{ ...at, operation: 'close', opensLabel: 'Check' }],
  };
  const off = (more: Row) => {
    const made: Row = draftStepOff(targets, {
      kind: 'addLinkedStep',
      entity: 'e',
      action: 'Close',
      remove: true,
      ...more,
    });
    return [made.link, made.operation];
  };
  assert.deepEqual(off({ operation: 'docket' }), [undefined, 'docket']);
  assert.deepEqual(off({ link: 'unit', operation: 'back' }), ['unit', 'back']);
  assert.deepEqual(off({ operation: 'close' }), [undefined, 'close']);
});
