/**
 * BLOCKS-PROOF-1: what a company cannot set up today, each with the words it is
 * refused in. Nothing is skipped: the cure turns the test over.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billedInRule,
  clockedInRule,
  countsByLink,
  formulaOf,
  itemNeedsItem,
  queryReadsTotal,
  sameOrder,
  stepsOfMove,
  stockSteps,
  takeBackElsewhere,
  askedOf,
  sumOfSums,
  sumOfWorkedOut,
  totalSays,
  transferPosted,
} from '../helpers/blocks-proof-refused.js';
import { NOT_THESE, SERVICE } from '../helpers/blocks-proof-service.js';

test('(a) an item cannot name the item it needs', () => {
  assert.match(
    itemNeedsItem(),
    /A link on Item is optional and points to a record type you built\./u,
  );
});
test('(a) no rule asks that the line it goes with is on the same order', () => {
  assert.match(
    sameOrder(),
    /These links of Things do not lead to records of one type, so they cannot be compared\./u,
  );
});
test('(a) a total does not count by an empty link', () => {
  assert.match(
    countsByLink(),
    /No field northstar\.app:relation\.custom_orders_lines_goes_with to filter on\./u,
  );
});
test('(b) no step of a company’s own record moves goods between two places', () => {
  assert.deepEqual(stepsOfMove(), []);
});
test('(b) a move cannot wait until the transfer it names is posted', () => {
  assert.match(
    transferPosted(),
    /Moves has no link \S+custom_moves_sent_by\S+ to a record type with stages\./u,
  );
});
test('(d), (e) a sale and a repair take the thing out of stock, and put it back', () => {
  // Offered by the form, whether or not the press can do it: "Set it aside",
  // "Let it go" and "Give up" also move the pump (blocks-proof-hire (e)).
  assert.deepEqual(stockSteps(), [
    [
      ['Take pumps from stock', ['Set it aside', 'Hand over', 'Take back']],
      ['Take back Set it aside', ['Let it go']],
      ['Take back Let it go', ['Set it aside']],
      ['Take back Hand over', ['Take back']],
      ['Take from stock', []],
    ],
    [
      ['Take pumps from stock', ['Give up']],
      ['Take back Give up', ['Try again']],
      ['Take from stock', []],
    ],
  ]);
});
test('(d) taking back is not offered on an action that leads to a stage of its own', () => {
  assert.deepEqual(takeBackElsewhere(), []);
});
test('(d) what was billed is shown, and no rule can read it', () => {
  assert.deepEqual(billedInRule(), {
    shown: 'taken',
    offered: 0,
    said: 'A rule cannot read “Billed so far”: billing does not lock the record. Show it on the page instead.',
  });
});
test('(c) a rule before an action is offered no clocked hours', () => {
  const { offered, said } = clockedInRule();
  assert.equal(offered, 0);
  assert.match(said, /Choose a field on this record type\./u);
});
for (const step of NOT_THESE)
  test(`(g) ${step.name}`, () => {
    assert.ok(askedOf(SERVICE, step).includes(step.says));
  });
test('(i), (k) the formula form does not name a total that is worked out', () => {
  assert.match(
    String(formulaOf('part', '=[Cost so far] * 2')),
    /There is no field named “Cost so far”\./u,
  );
  assert.match(
    String(formulaOf('cask', '=[Hours] * 2')),
    /There is no field named “Hours”\./u,
  );
});
test('(i), (k) a total adds up no figure that is worked out, and no total of a total', () => {
  assert.equal(
    totalSays(sumOfWorkedOut),
    'A total sums a derived value or a required stored decimal of its lines.',
  );
  assert.equal(
    totalSays(sumOfSums),
    'A total of totals reads a total of the records it counts.',
  );
});
test('(i), (k) a query reads no total of a record', () => {
  assert.match(
    String(queryReadsTotal()),
    /hours reads a field or link that “Casks” does not show/u,
  );
});
