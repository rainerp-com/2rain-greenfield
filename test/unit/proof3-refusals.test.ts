/**
 * PROOF-3: what no form of Customize gives the company of the long run today,
 * each with the words it is refused in. Nothing is skipped: the cure turns the
 * test over.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  asksPhoto,
  asksPrice,
  copiesPrice,
  oneAccount,
  ownTypes,
  readsBill,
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
test('(c) an owner may ask for a price before an extra is sent for a yes', () => {
  assert.equal(asksPrice(), 'applied');
});
test('(h) a rule that asks for a photo is taken; A GAP: the form of a rule lists no photo field', () => {
  const { taken, listed } = asksPhoto();
  assert.equal(taken, 'applied');
  assert.ok(listed.includes('Name') && !listed.includes('Photos'));
});
test('(i) a link to read a bill can be set up for 24 hours; A GAP: not for days', () => {
  const { purpose, maximumLifetimeHours } = readsBill();
  assert.deepEqual([purpose.kind, maximumLifetimeHours], ['view', 24]);
  assert.throws(
    () => readsBill(14),
    /A link to read, to send files or to sign lasts at most 24 hours\./u,
  );
});
test('an application holds more than 55 record types of the owner beside the shipped ones (APP-SIZE-1)', () => {
  assert.equal(ownTypes(56), 'applied');
  // One change holds 100 members; 150 types stand in app-size-limits.test.ts.
  assert.equal(ownTypes(100), 'applied');
});
