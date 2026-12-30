/**
 * DELIVER-UNIT-1: what a person reads before the yes to an action that also
 * hands over, or takes back, a unit that is stock: which unit, what moves and
 * from where, from when it counts, what stays, and why it cannot be done.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  linkedStepLine,
  linkedStepSummary,
  STOCK_UNSEEN,
  type LinkedStepNames,
} from '../../apps/web/src/linked-step-review.js';
import { undoAnswer } from '../../apps/web/src/engine-answers/presses.js';
import { drawnByDefault } from '../helpers/record-part-pages.js';
import type { LinkedStepReviewLine } from '../../packages/runtime/src/semantic-operation-gateway.js';

const id = (n: number) =>
  `76000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const record = (n: number) => ({
  entityId: 'northstar.app:entity.x',
  queryId: 'northstar.app:query.x_get',
  recordId: id(n),
});
const names: LinkedStepNames = {
  step: 'hand over rental unit',
  target: 'Visit',
  targetName: 'Order A',
  unitName: 'U-7',
  unitRole: 'vehicle',
  source: 'delivery',
  move: 'delivered',
  stock: { item: 'Loader', from: 'Yard', to: 'Out' },
};
const line = (
  over: Partial<LinkedStepReviewLine> = {},
): LinkedStepReviewLine => ({
  stepId: 'northstar.app:linkedstep.x',
  operationId: 'northstar.app:operation.x',
  targetEntityId: 'northstar.app:entity.visit',
  targetRecordId: id(1),
  outcome: 'handOver',
  operation: 'start',
  viewerName: 'Sam',
  stock: {
    operationId: 'northstar.app:operation.move',
    quantity: '1',
    unit: 'EA',
    item: record(2),
    from: record(3),
    to: record(4),
    number: 'SN-9',
  },
  moment: {
    now: '2031-03-04T16:12:00.000Z',
    zone: 'America/Edmonton',
    stated: null,
    lateDays: 3,
  },
  ...over,
});

test('the unit, its number, both places and the moment with day, time and zone', () => {
  assert.equal(
    linkedStepLine(line(), names),
    'This will also hand over rental unit U-7 on Visit Order A, recorded as Sam when you confirm. Stock: 1 EA of Loader, number SN-9, moves from Yard to Out. Handed over at the moment this is confirmed. It is now Tuesday 4 March 2031 at 10:12 (America/Edmonton). Its use starts then, and what is charged by its use counts from then. If it left earlier, state the time below before you confirm.',
  );
  assert.equal(
    linkedStepLine(
      line({
        outcome: 'return',
        operation: 'return',
        moment: {
          now: '2031-03-10T16:12:00.000Z',
          zone: 'America/Edmonton',
          stated: '2031-03-07T21:30:00.000Z',
          lateDays: 3,
        },
      }),
      { ...names, step: 'return rental unit' },
    ),
    'This will also return rental unit U-7 on Visit Order A (all of it that is out), recorded as Sam when you confirm. Stock: 1 EA of Loader, number SN-9, moves from Yard to Out. Came back on Friday 7 March 2031 at 15:30 (America/Edmonton). Its use ends then, and what is charged by its use stops then.',
  );
});

test('a unit that this does not hand over is named, and one that moves no stock says so', () => {
  assert.match(
    linkedStepLine(line(), { ...names, leaves: ['Trailer 2', null] }),
    /It does not hand over Trailer 2 and a unit you cannot see, also booked on Visit Order A: do that there\.$/u,
  );
  assert.match(
    linkedStepLine(
      line({ outcome: 'return', operation: 'return', stock: null }),
      names,
    ),
    /This moves no stock: the unit went out before its role moved stock, or as own equipment\./u,
  );
});

test('a place or an item the person may not see is told, and there is no yes', () => {
  const hidden = { ...names, stock: { item: 'Loader', from: null, to: 'Out' } };
  const review = {
    recordId: id(9),
    expectedRevision: 1,
    lines: [line()],
    linkedSteps: [],
  };
  assert.ok(linkedStepLine(line(), hidden).includes(STOCK_UNSEEN));
  assert.equal(linkedStepSummary(review, () => hidden).confirmable, false);
  assert.equal(linkedStepSummary(review, () => names).confirmable, true);
});

test('why it cannot leave: its state and who has it there, or the right that is missing', () => {
  assert.equal(
    linkedStepLine(line({ outcome: 'wrongState' }), {
      ...names,
      kept: { state: 'In repair', heldBy: ['Repair R-3', null] },
    }),
    "U-7 is In repair, so it can't be handed over: Repair R-3 and another record still hold it. Finish that first, or book another one on Visit Order A.",
  );
  assert.equal(
    linkedStepLine(
      line({
        outcome: 'permission',
        operation: 'return',
        opening: {
          entityId: 'northstar.app:entity.check',
          operationIds: [],
          moves: [],
          denied: true,
        },
      }),
      { ...names, opens: 'Check' },
    ),
    'The same confirmation would also open one Check record, and you may not add one. Nothing can be confirmed here. Ask whoever manages roles.',
  );
});

test('how to undo it names the record, what Return does there, and that this one stays', () => {
  const html = drawnByDefault([
    undoAnswer([
      {
        action: 'Delivered',
        posted: [{ kind: 'handedOver', type: 'Visit', name: 'Order A' }],
      },
    ])!,
  ]);
  assert.match(
    html,
    /Press Return on the Visit Order A: the unit comes back into stock where it left from, and its use ends there, which may be charged and may open a record\. This record stays as it is\./u,
  );
});

test('once the booked hours are over the page asks for the real time, in the zone it is typed in; a role that takes none is told what it was', () => {
  const over = (moment: { stated?: string; lateDays?: number | null }) =>
    linkedStepLine(
      line({
        outcome: 'ended',
        agreed: {
          start: '2031-03-04T15:00:00.000Z',
          end: '2031-03-05T00:00:00.000Z',
        },
        moment: { ...line().moment!, ...moment },
      }),
      names,
    );
  assert.equal(
    over({}),
    "The booked hours on Visit Order A ended at 2031-03-04 18:00 (America/Edmonton), and it is now later than that. If U-7 left within those hours, enter the time it really left below. If it did not, change the booking's hours on the visit first.",
  );
  assert.match(
    over({ stated: '2031-03-05T01:00:00.000Z' }),
    /and the time you entered is later than that\./u,
  );
  assert.match(
    over({ lateDays: null }),
    /change the booking's hours on the visit before handing over\./u,
  );
});
