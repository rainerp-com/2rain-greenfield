/**
 * BATCH-301: one test that asks every word that batches 293 to 301 closed, in the
 * program: with nothing opened, and where everything that can be opened is. The
 * database is asked the same words in `test/postgres/closed-words-301.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  everyKindOpened,
  openedKinds,
  partWaits,
  readyFormMember,
  staffReviewAdmits,
  STAFF_KINDS_AFTER_OWN_REVIEW,
  STAFF_KINDS_OPENABLE,
  STAFF_PARTS_OPENABLE,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  CLOSED_KINDS_301,
  CLOSED_PARTS_301,
  CLOSED_TICKS_301,
  inASet,
  roleWith,
} from '../helpers/closed-words-301.js';

const everything = [
  ...STAFF_KINDS_OPENABLE,
  ...STAFF_KINDS_AFTER_OWN_REVIEW,
  ...STAFF_PARTS_OPENABLE,
];
/** The two ways a change gets in: its kinds were opened, or ready forms write
 * every member of the set; and no part of it waits. */
const admits = (change: unknown, opened: readonly string[]) => {
  const kinds = openedKinds(opened);
  const { patches } = change as { patches?: readonly unknown[] };
  return (
    !partWaits(change, kinds) &&
    (everyKindOpened(change as never, kinds) ||
      (patches?.every((one) => readyFormMember(one as never)) ?? false))
  );
};

test('every closed word is refused alone and in a set, whatever was opened', () => {
  const taken = CLOSED_PARTS_301.flatMap(({ word, change }) =>
    [change, inASet(change)].flatMap((asked) =>
      [[], everything]
        .filter((opened) => admits(asked, opened))
        .map(
          (opened) =>
            `${String(change.kind)} ${word}, ${asked === change ? 'alone' : 'in a set'}, ${opened.length ? 'everything' : 'nothing'} opened`,
        ),
    ),
  );
  assert.deepEqual(taken, [], 'a closed word is let through');
  // The question tells apart: the same kinds without the word go in.
  for (const kind of new Set(
    CLOSED_PARTS_301.map(({ change }) => String(change.kind)),
  ))
    assert.ok(admits({ kind }, everything), kind);
});

test('every whole kind waits for a review of its own', () => {
  for (const kind of CLOSED_KINDS_301) {
    for (const channel of ['visualBuilder', 'conversationalAi'])
      assert.ok(!staffReviewAdmits({ channel, kind }, openedKinds([])), kind);
    assert.ok(!admits(inASet({ kind }), []), `${kind} in a set`);
    // PART-OPEN-1 had its own review: the owner's yes can open it, six parts by
    // name. Shut it is all the same, as asked above.
    const reviewed = kind === 'declareEnginePart';
    assert.equal(
      STAFF_KINDS_OPENABLE.includes(kind),
      reviewed,
      `${kind} can be opened`,
    );
    assert.equal(STAFF_KINDS_AFTER_OWN_REVIEW.includes(kind), !reviewed, kind);
  }
});

test('every box of a role waits for the yes of its own name', () => {
  for (const [tick, name] of Object.entries(CLOSED_TICKS_301)) {
    const others = everything.filter((one) => one !== name);
    assert.ok(partWaits(roleWith(tick), openedKinds(others)), tick);
    assert.ok(!partWaits(roleWith(tick), openedKinds([...others, name])), tick);
  }
});
