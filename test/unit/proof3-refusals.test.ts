/**
 * PROOF-3: what no form of Customize gives the company of the long run today,
 * each with the words it is refused in. Nothing is skipped: the cure turns the
 * test over.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  copiesPrice,
  oneAccount,
  startsAs,
  twoAccounts,
} from '../helpers/proof3-refused.js';

test('(g) a text of a decision starts as the report says', () => {
  assert.equal(startsAs('text'), 'applied');
});
test('(g) TODAY WRONG: a yes/no that starts from another record ends in an error of the program, without a sentence', () => {
  // The form offers it: “Use a number, an amount in one currency, a date, a
  // yes/no or a text.” Expected: 'applied'.
  assert.match(startsAs('yesNo'), /Cannot read properties of undefined/u);
});
test('(c) A GAP: the price of a ready-made kit is not copied with its lines', () => {
  assert.match(
    copiesPrice(),
    /Fill cannot write a money, calculated, total, roll-up, tax or measured field, nor copy from a measured one: leave it out\./u,
  );
});
test('(i) a section is billed whole and in shares onto a bill with one income account of its own', () => {
  assert.deepEqual(oneAccount(), [1, 1]);
});
test('(i) TODAY WRONG: onto a bill whose lines choose between two accounts, shares are not offered', () => {
  // Expected: [1, 1], the account asked beside the choice as for a whole one.
  assert.deepEqual(twoAccounts(), [1, 0]);
});
