/** DEMAND-1: what is likely to come, worked out by hand. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  expectedFrom,
  pastOf,
  timeAfter,
  timeOf,
  whyExpected,
} from '../../packages/canonical-model/src/expected-need.js';
import { exactUnits } from '../../packages/canonical-model/src/buying-orders.js';

const units = (all: readonly number[]) => all.map((n) => exactUnits(String(n)));
const LAST_YEAR = [40, 42, 60, 95, 120, 130, 110, 95, 80, 70, 58, 50];
const THIS_YEAR = [44, 46, 63, 99, 125, 138];

test('last year and 5 % more is least wrong, and says how wrong each was', () => {
  const found = expectedFrom(
    units([...LAST_YEAR, ...THIS_YEAR]),
    'month',
    3,
    0,
  );
  assert.ok(!('short' in found));
  assert.deepEqual(found.method, { kind: 'lastYear', percent: 5 });
  assert.equal(found.held, 6);
  // July to September of last year, and 5 % more: 115.5, 99.75, 84.
  assert.deepEqual(
    found.ahead.map(({ likely }) => likely),
    ['116', '100', '84'],
  );
  // The largest miss was two, in January: 44 came, 42 was said.
  assert.deepEqual(found.ahead[2], { low: '82', likely: '84', high: '86' });
  const why = whyExpected(found, 'month');
  assert.match(
    why,
    /^Same month last year and 5 % more\. The least wrong of 11 ways on the last 6 months, which none of them had seen: by 1\.2 a month\./u,
  );
  assert.match(why, /Average of the last year: wrong by 34\.8 a month\./u);
});

test('no method has seen the months it is judged by', () => {
  // Were the held-back months part of the average, its miss would be smaller.
  const flat = [...Array<number>(12).fill(10), ...Array<number>(6).fill(40)];
  const found = expectedFrom(units(flat), 'month', 1, 0);
  assert.ok(!('short' in found));
  const average = found.tried.find(({ method }) => method.kind === 'average')!;
  assert.equal(average.missed, exactUnits('180'));
});

test('a straight rise is gone on with, and never below none', () => {
  const rise = expectedFrom(units([10, 20, 30, 40, 50, 60]), 'week', 2, 2);
  assert.ok(!('short' in rise));
  assert.equal(rise.method.kind, 'line');
  assert.deepEqual(rise.ahead, [
    { low: '70', likely: '70', high: '70' },
    { low: '80', likely: '80', high: '80' },
  ]);
  const fall = expectedFrom(units([50, 40, 30, 20, 10, 0]), 'week', 2, 2);
  assert.ok(!('short' in fall));
  assert.deepEqual(
    fall.ahead.map(({ likely }) => likely),
    ['0', '0'],
  );
});

test('at a tie the simpler one: the same every week is an average', () => {
  const same = expectedFrom(units([5, 5, 5, 5, 5, 5, 5]), 'week', 1, 0);
  assert.ok(!('short' in same));
  assert.equal(same.method.kind, 'average');
});

test('too little history is an answer', () => {
  const found = expectedFrom(units([5, 5, 5, 5, 5]), 'month', 3, 0);
  assert.deepEqual(found, { short: true, times: 5, filled: 5 });
  assert.equal(
    whyExpected(found, 'month'),
    'Too little history: 5 whole months, 5 of them with anything in them. 6 are needed, 4 of them filled.',
  );
  // Long enough, but almost nothing in it.
  assert.ok(
    'short' in
      expectedFrom(units([1, 0, 0, 0, 0, 1, 0, 0, 1, 0]), 'week', 1, 2),
  );
});

test('weeks begin on Monday, a month is a month, and an empty one is none', () => {
  assert.equal(timeOf('2027-01-03', 'week'), '2026-12-28');
  assert.equal(timeOf('2026-12-28', 'week'), '2026-12-28');
  assert.equal(timeAfter('2026-12-28', 'week'), '2027-01-04');
  assert.equal(timeOf('2028-02-29', 'month'), '2028-02-01');
  assert.equal(timeAfter('2026-11-01', 'month', 3), '2027-02-01');
  // The running month, and what is not there yet, is no past.
  assert.deepEqual(
    pastOf(
      new Map([
        ['2026-09-01', '0'],
        ['2026-10-01', '3'],
        ['2026-12-01', '4'],
        ['2027-01-01', '100'],
      ]),
      'month',
      '2027-01-01',
    ),
    units([3, 0, 4]),
  );
  // It began on the 12th of October: that month is no whole one.
  assert.deepEqual(
    pastOf(
      new Map([
        ['2026-10-01', '3'],
        ['2026-12-01', '4'],
      ]),
      'month',
      '2027-01-01',
      '2026-10-12',
    ),
    units([0, 4]),
  );
});

test('two a year keep their decimals', () => {
  const slow = expectedFrom(
    units([1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1]),
    'month',
    2,
    2,
  );
  assert.ok(!('short' in slow));
  const average = expectedFrom(units([1, 0, 1, 0, 1, 1, 0]), 'week', 1, 2);
  assert.ok(!('short' in average));
  assert.notEqual(average.ahead[0]!.likely, '1');
});
