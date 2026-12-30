/**
 * OUTSIDE-1: what a press that was made as a step of another action says to a
 * person who may not read the invoices: each sentence its own, and no amount.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BY_HAND_UNSEEN,
  OVER_BILLED_UNSEEN,
} from '../../packages/customization/src/rate-price-words.js';
import { pressedWords } from '../../packages/postgres-provider/src/billing-generate.js';

const TOO_MUCH = 'Billed CAD 60.00 more than the time costs.';
const BY_HAND = 'CAD 40.00 is left: bill CAD 40.00 by hand.';
const none = { overBilled: undefined, byHand: undefined, minimum: undefined };

test('something still to be billed by hand is called that, and not too much billed', () => {
  assert.deepEqual(pressedWords({ ...none, byHand: BY_HAND }, null), [
    { text: BY_HAND, plain: BY_HAND_UNSEEN },
  ]);
  assert.match(BY_HAND_UNSEEN, /still to be done by hand/u);
  assert.deepEqual(pressedWords({ ...none, overBilled: TOO_MUCH }, null), [
    { text: TOO_MUCH, plain: OVER_BILLED_UNSEEN },
  ]);
});

test('both are said, a line by its name only to who may read it, and no amount beside', () => {
  const minimum = 'That minimum is not charged.';
  const said = pressedWords(
    { overBilled: TOO_MUCH, byHand: BY_HAND, minimum },
    'Unit 1',
  );
  assert.deepEqual(
    said.map(({ text }) => text),
    [`Unit 1: ${TOO_MUCH}`, `Unit 1: ${BY_HAND}`, `Unit 1: ${minimum}`],
  );
  assert.deepEqual(
    said.map(({ plain }) => plain),
    [OVER_BILLED_UNSEEN, BY_HAND_UNSEEN, minimum],
  );
  for (const { plain } of said) assert.doesNotMatch(plain, /\d|Unit 1/u);
  assert.deepEqual(pressedWords(none, 'Unit 1'), []);
});
