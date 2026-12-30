/**
 * BANK-RULES-1: what two rows a person booked the same way have in common. Every
 * text and amount is invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  learnCondition,
  type LearntRow,
} from '../../packages/canonical-model/src/row-rule-learn.js';

const row = (
  day: string | null,
  cents: number | null,
  text: string,
  more: Partial<LearntRow> = {},
): LearntRow => ({
  day,
  cents: cents === null ? null : BigInt(cents),
  currency: cents === null ? null : 'CAD',
  texts: { words: text },
  ...more,
});

test('the rent of two months: its words, its amount, its week, once a month', () => {
  assert.deepEqual(
    learnCondition([
      row('2026-04-02', -85_000, 'RENT UNIT 4 0402'),
      row('2026-05-04', -85_000, 'RENT UNIT 4 0504'),
    ]),
    {
      words: { columnId: 'words', words: 'RENT UNIT' },
      direction: 'out',
      currency: 'CAD',
      cents: 85_000n,
      days: { first: 1, last: 7 },
      once: 'month',
    },
  );
});

test('another amount, two in one month, another week: that part is not said', () => {
  const learnt = learnCondition([
    row('2026-05-04', -4_010, 'Fuel stop 12'),
    row('2026-05-20', -6_125, 'Harbour fuel stop'),
  ])!;
  assert.equal(learnt.words.words, 'fuel stop');
  assert.equal(learnt.cents, undefined);
  assert.equal(learnt.days, undefined);
  assert.equal(learnt.once, undefined);
  const late = learnCondition([
    row('2026-01-31', 500, 'Interest'),
    row('2026-02-28', 500, 'Interest'),
  ])!;
  assert.deepEqual(late.days, { first: 22, last: 31 });
  assert.equal(late.direction, 'in');
});

test('nothing in common, or money that came back: nothing is said', () => {
  const april = row('2026-04-02', -85_000, 'RENT');
  for (const other of [
    row('2026-05-02', -85_000, 'INSURANCE'),
    row('2026-05-02', 85_000, 'RENT'),
    row('2026-05-02', -85_000, 'RENT', { currency: 'USD' }),
    row('2026-05-02', -85_000, 'CURRENT'),
  ])
    assert.equal(learnCondition([april, other]), null);
  assert.equal(learnCondition([april]), null);
  // One word of many is shared with half the shops of the town.
  assert.equal(
    learnCondition([
      row('2026-04-02', -500, 'ROPE SHOP'),
      row('2026-05-02', -500, 'CHEESE SHOP'),
    ]),
    null,
  );
  // Numbers, or two letters, tell nothing.
  assert.equal(
    learnCondition([row(null, null, '4471 AB'), row(null, null, '4471 AB')]),
    null,
  );
});

test('a row without an amount or a day goes by its words alone', () => {
  assert.deepEqual(
    learnCondition([
      row(null, null, 'North pier, cleat loose'),
      row(null, null, 'Cleat loose at the slip'),
    ]),
    { words: { columnId: 'words', words: 'cleat loose' } },
  );
});
