/**
 * BILL-FIRST-1: what a supplier sent, its order, the arrival and the bill in one
 * press, set up in Customize alone; and the lists that could never finish, which
 * are refused where they are designed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { linkedStepTargets } from '../../packages/customization/src/index.js';
import type { step } from '../helpers/bill-first-design.js';
import {
  application,
  BOOK_IT,
  billFirstDesign,
  bookIt,
  id,
  R,
} from '../helpers/bill-first-design.js';

type Row = Record<string, unknown>;
const base = billFirstDesign();
const listOf = (design: object, label = 'Book it') =>
  (design as { stateMachines: { transitions: Row[] }[] }).stateMachines
    .flatMap(({ transitions }) => transitions)
    .find((one) => one.label === label)!.linkedSteps as Row[];

test('the nine steps of “Book it” are chosen one after another, and compile', () => {
  const design = bookIt(base);
  const steps = listOf(design);
  assert.deepEqual(
    steps.map(({ operationId }) => operationId),
    BOOK_IT.map(({ operation }) => id('operation', operation)),
  );
  const { compiled } = application(design);
  assert.ok(compiled);
});

test('lists that could never finish are refused in the form', () => {
  const refused = (
    steps: readonly Parameters<typeof step>[3][],
    words: RegExp,
  ) => assert.throws(() => bookIt(base, steps), words);
  const [order, open, arrival, day, ready, receive, bill, , issue] = BOOK_IT;
  // Not moved to the stage in which its button works.
  refused(
    [order, open, arrival, { ...open, operation: `${R.order}_action_open` }],
    /already does|only once/u,
  );
  // The day after the goods are in, and a second arrival out of one.
  refused([order, open, arrival, ready, receive, receive], /already does/u);
  refused([arrival], /Add that step first|Choose one of the listed steps/u);
  // Its day is put before what needs it, wherever it is added.
  assert.deepEqual(
    listOf(bookIt(base, [order, open, arrival, ready, receive, day])).map(
      ({ operationId }) => operationId,
    ),
    [order, open, arrival, day, ready, receive].map(({ operation }) =>
      id('operation', operation),
    ),
  );
  void [bill, issue];
});

test('nothing of it is offered on a record that is not made', () => {
  const targets = linkedStepTargets(base).find(
    ({ entityId }) => entityId === id('entity', R.paper),
  )!;
  assert.equal(targets.posts, undefined);
});
