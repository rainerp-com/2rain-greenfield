/**
 * BATCH-262, join review: a step that leaves the linked record where it is can
 * be confirmed like any other (BOOKING-EDGES-1's outcomes beside STEPS-1's
 * catalogue), and two records that would wait for each other for good are
 * found wherever the step on the unit stands in the list.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ReviewedLinkedAction,
  ReviewedLinkedMove,
  ReviewedLinkedStep,
} from '../../packages/canonical-model/src/linked-step.js';
import { mutualWaits } from '../../packages/canonical-model/src/record-hold.js';
import { prepareLinkedSteps } from '../../packages/postgres-provider/src/linked-step-runner.js';

type Row = Record<string, unknown>;
const uuid = (n: number) =>
  `76000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;

/** Every outcome a review can promise, by the family of the step it is of. */
const PROMISED = {
  booking: ReviewedLinkedStep.shape.expect.options,
  move: ReviewedLinkedMove.shape.expect.options,
  action: [...ReviewedLinkedAction.shape.expect.values],
} as const;
type Family = keyof typeof PROMISED;

async function confirmed(of: Family, promised: Family, expect: string) {
  const stepId = 'northstar.app:linkedstep.one';
  const compiled = {
    operationId: 'northstar.app:operation.one',
    relationId: 'northstar.app:relation.one',
    stepId,
    targetEntityId: 'northstar.app:entity.one',
    time: 'confirmation',
    whenLinkEmpty: 'stop',
    ...(of === 'booking' ? {} : { operationKind: of }),
  };
  const reviewed = {
    stepId,
    targetRecordId: uuid(1),
    targetRevision: 3,
    expect,
    ...(promised === 'booking'
      ? { bookingId: uuid(2), bookingRevision: 2 }
      : {}),
  };
  try {
    const plan = await prepareLinkedSteps(
      {
        verify: () => uuid(3),
        reviewedInput: () => ({ linkedSteps: [reviewed] }),
      } as never,
      {
        channel: 'UI',
        confirmationGrant: 'token',
        idempotencyKey: uuid(4),
        input: { recordId: uuid(5) },
      } as never,
      {
        operationId: 'northstar.app:operation.press',
        effect: { linkedSteps: [compiled] },
      } as never,
      {
        actor: { executionPrincipal: { kind: 'HUMAN', principalId: uuid(6) } },
      } as never,
      { mode: 'rehearsal', attemptId: uuid(7) },
    );
    return plan.steps.length === 1 ? 'taken' : 'lost';
  } catch (error) {
    return (error as { reason?: string }).reason ?? String(error);
  }
}

test('whatever a review promises of a step can be confirmed, and only of a step of its own family', async () => {
  const families = Object.keys(PROMISED) as Family[];
  let asked = 0;
  for (const promised of families)
    for (const expect of PROMISED[promised])
      for (const of of families) {
        asked += 1;
        assert.equal(
          await confirmed(of, promised, expect),
          of === promised ? 'taken' : 'stale',
          `“${expect}”, promised of a ${promised} step, on a ${of} step`,
        );
      }
  assert.ok(asked >= 33, String(asked));
});

/** A repair with a unit and an order; `Finish` does two moves, in this order. */
function repair(finish: readonly Row[], waits: string) {
  const machine = (
    of: string,
    edges: readonly (readonly [string, string, string, Row?])[],
  ) => ({
    machineId: `t.x:machine.${of}`,
    entity: { targetId: of },
    initialState: { targetId: edges[0]![1] },
    states: [...new Set(edges.flatMap(([, from, to]) => [from, to]))].map(
      (stateId) => ({ stateId, label: stateId }),
    ),
    transitions: edges.map(([name, from, to, extra]) => ({
      transitionId: `${of}.${name}`,
      label: name,
      fromState: { targetId: from },
      toState: { targetId: to },
      ...extra,
    })),
  });
  const types = {
    Repair: [
      ['Take', 'Open', 'Working', { linkedSteps: [over('unit', 'Unit.Send')] }],
      [
        'Ready',
        'Working',
        'Ready',
        {
          conditions: [
            {
              kind: 'linkedIn',
              relationId: 'unit',
              stateIds: [waits],
              otherwise: 'refuse',
            },
          ],
        },
      ],
      ['Finish', 'Ready', 'Finished', { linkedSteps: finish }],
    ],
    Unit: [
      ['Send', 'Free', 'In repair'],
      ['Check', 'In repair', 'Checked'],
      ['Back', 'In repair', 'Free'],
    ],
    Order: [['Close', 'Running', 'Done']],
  } as Record<string, (readonly [string, string, string, Row?])[]>;
  return {
    entities: Object.keys(types).map((entityId) => ({
      entityId,
      label: entityId,
      companyOwnership: 'entityOwned',
    })),
    queries: Object.keys(types).map((of) => ({
      queryId: `get.${of}`,
      queryType: 'get',
      tier: 'q0',
      sourceEntity: { targetId: of },
    })),
    relations: ['Unit', 'Order'].map((to) => ({
      relationId: to.toLowerCase(),
      cardinality: 'manyToOne',
      sourceEntity: { targetId: 'Repair' },
      targetEntity: { targetId: to },
    })),
    stateMachines: Object.entries(types).map(([of, edges]) =>
      machine(of, edges),
    ),
    operations: [
      ...Object.entries(types).flatMap(([of, edges]) =>
        edges.map(([name]) => ({
          operationId: `${of}.${name}`,
          effect: { transition: { targetId: `${of}.${name}` } },
        })),
      ),
      {
        operationId: 'book',
        booking: {
          resourceEntity: 'Unit',
          resourceBlocks: {
            fieldId: 't.x:derived_state_field.machine.Unit',
            values: ['In repair', 'Checked'],
          },
        },
      },
    ],
  };
}
const over = (relationId: string, operationId: string, more: Row = {}) => ({
  operationKind: 'move',
  relationId,
  operationId,
  ...more,
});

test('two records that wait for each other for good are refused wherever the step on the unit stands in the list', () => {
  const [order, back] = [
    over('order', 'Order.Close'),
    over('unit', 'Unit.Back'),
  ];
  const problem = (finish: readonly Row[], waits = 'Free') =>
    mutualWaits(repair(finish, waits))[0]?.rule ?? 'accepted';
  const dead =
    /^“Ready” on Repair waits until the linked Unit is Free, but the linked step of “Finish” on Repair is what lets the Unit go from In repair\./u;
  assert.match(problem([back]), dead);
  assert.match(problem([back, order]), dead);
  assert.match(
    problem([order, back]),
    dead,
    'a repair that nobody can ever finish is accepted',
  );
  // It lets go also where it stays undone, so this is what it waits for too.
  assert.match(problem([order, { ...back, whenRefused: 'goOn' }]), dead);
  // A wait that can end is nobody’s dead end.
  for (const finish of [[back], [back, order], [order, back]])
    assert.equal(problem(finish, 'Checked'), 'accepted');
});
