/**
 * BILL-FIRST-1: what a supplier sent, its order, the arrival and the bill in one
 * press, set up in Customize alone; and the lists that could never finish, which
 * are refused where they are designed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { linkedStepTargets } from '../../packages/customization/src/index.js';
import { stepListSentences } from '../../packages/customization/src/step-list-words.js';
import type { step } from '../helpers/bill-first-design.js';
import {
  application,
  BOOK_IT,
  billFirstDesign,
  bookIt,
  id,
  R,
} from '../helpers/bill-first-design.js';
import { changed } from '../helpers/part-for-record-designs.js';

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
  // Whoever approves it is not told that the bill cannot stand beside its goods.
  const words = stepListSentences(base as never, design as never).join(' ');
  assert.match(words, /“Book it” on a Reed papers does 9 steps/u);
  assert.doesNotMatch(words, /journal entr/u);
});

test('no action takes back one that moved goods by a document', () => {
  const design = changed(bookIt(base), {
    kind: 'extendLifecycle',
    entity: id('entity', R.paper),
    states: [],
    transitions: [{ label: 'Undo all', from: 'Booked', to: 'Checked' }],
  });
  const offered = linkedStepTargets(design).find(
    ({ entityId }) => entityId === id('entity', R.paper),
  )!;
  assert.doesNotMatch(JSON.stringify(offered), /Take back Book it/u);
  // Nor does the compiler take it, whoever drafts it.
  assert.throws(
    () =>
      application(
        changed(design, {
          kind: 'addLinkedStep',
          entity: id('entity', R.paper),
          action: 'Undo all',
          operation: id('operation', `${R.paper}_action_book_it`),
          undoes: `northstar.app:transition.${R.paper}_book_it`,
        }),
      ),
    /does not take back|void the bill, then send the goods back/u,
  );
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
