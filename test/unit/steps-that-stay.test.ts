/**
 * BATCH-262, join review: a step that leaves the linked record where it is can
 * be confirmed like any other (BOOKING-EDGES-1's outcomes beside STEPS-1's
 * catalogue), and two records that would wait for each other for good are
 * found wherever the step on the unit stands in the list.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

import {
  ReviewedLinkedAction,
  ReviewedLinkedMove,
  ReviewedLinkedStep,
} from '../../packages/canonical-model/src/linked-step.js';
import { mutualWaits } from '../../packages/canonical-model/src/record-hold.js';
import {
  prepareLinkedSteps,
  refusalForMoveCode,
} from '../../packages/postgres-provider/src/linked-step-runner.js';
import {
  partRefusal,
  WORDED,
} from '../../packages/runtime/src/opened-record-run.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { moveRefusalOf } from '../../apps/web/src/validation-refusal.js';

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

/** Codes a linked move cannot be refused with, and why. */
const NEVER_A_STEP = {
  // BILL-CONTROL-1: only whoever answers a request is asked why.
  MODULE_MOVE_APPROVAL_REASON_REQUIRED: 'an answer to a request',
  MODULE_POSTING_RULE_REFUSED: 'a step past a posting rule is no design',
  MODULE_POSTED_VALUE_FROZEN: 'a step changes no field',
  MODULE_NAMED_RECORD_MERGED: 'a step names no record',
  MODULE_MERGE_STOCK_MOVED: 'a step restores nothing',
  MODULE_COMPANY_NOT_SET_UP: 'a step makes and restores nothing',
  ORDERED_FOR_EXTRA: 'a step writes no line',
  // DROP-SHIP-1.
  MODULE_DIRECT_ORDER_REFUSED: 'a step writes no line',
  MODULE_ARCHIVE_BOOKED: 'a step archives nothing',
  // LINES-FOLLOW-1.
  MODULE_LINK_SET_LINE: 'a step chooses no item',
  MODULE_LINK_SET_STATE: 'a step sets no link',
  MODULE_LINK_SET_TARGET_UNAVAILABLE: 'a step sets no link',
  // MADE-UNIT-1.
  MODULE_PIECE_STAYS: 'a finish and its undo are no steps of an action',
  MODULE_MOVE_APPROVAL_ASKED_BY_GIVER:
    'only whoever asks for an approval is told it, and a step asks for none',
  MODULE_MOVE_APPROVAL_NOT_NEEDED:
    'only whoever asks for an approval is told it, and a step asks for none',
  MODULE_STARTING_VALUE_REFUSED:
    'a step changes no field and no link, so nothing is looked up for it',
} as const;
/** Known to the page by a sentence of its catalogue, not by the message. */
const BY_CATALOGUE = [
  'LINE_STOCK_SLIP_WAITING',
  'LINE_STOCK_HOLD_REFUSED',
  'LINE_STOCK_DRAFT_REFUSED',
];

test('every refusal that carries a sentence is known to the opened record, to the linked step and to the page', () => {
  // Every code the engine is written with, asked one by one.
  const at = 'packages/postgres-provider/src/';
  const codes = new Set(
    readdirSync(at)
      .filter((file) => file.endsWith('.ts'))
      .flatMap((file) => [
        ...readFileSync(at + file, 'utf8').matchAll(
          /'((?:MODULE|LINE_STOCK|INVENTORY|ORDERED|DOCGEN)_[A-Z_]+)'/gu,
        ),
      ])
      .map((found) => found[1]!),
  );
  const said = 'The stock is short.';
  const refusal = (code: string) =>
    Object.assign(new Error(said), {
      name: 'ModuleRuntimeInterpreterError',
      code,
    });
  const page = [...codes].filter(
    (code) =>
      plainRefusalSentence(refusal(code)) === said ||
      moveRefusalOf(refusal(code))?.message === said,
  );
  const step = [...codes].filter((code) => refusalForMoveCode(code) === 'rule');
  assert.ok(page.length >= 8 && step.length >= 6, `${page} | ${step}`);
  for (const code of new Set([...page, ...step])) {
    assert.ok(WORDED.has(code), `an opened record does not know ${code}`);
    assert.equal(
      partRefusal('Return', 'Unit checks', 'add', refusal(code))?.message,
      `Return was not recorded, because it also opens a Unit checks record and that was refused. ${said} Nothing was changed.`,
    );
    assert.ok(
      refusalForMoveCode(code) !== null || code in NEVER_A_STEP,
      `a linked step does not know ${code}`,
    );
    assert.ok(
      page.includes(code) || BY_CATALOGUE.includes(code),
      `the page does not know ${code}`,
    );
  }
});
