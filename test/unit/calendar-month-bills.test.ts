/**
 * FORM-GAPS-1, pure: a rule billed by calendar month, as the owner's form
 * drafts it. The amounts are written out, and the bills of many hires are
 * compared with one bill at the end.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  at,
  DAY,
  HOUR,
  FOUR,
  inPieces,
  review,
  SETS,
  sum,
  total,
  type Prices,
} from '../helpers/rate-start.js';

const MONTH: Prices = { month: 1000 };
const DAILY: Prices = { day: 90 };
const CARD: Prices = { day: 90, week: 330, fourWeek: 840 };
const bills = (prices: Prices, from: string, to: string) =>
  inPieces({
    prices,
    agreed: at(from),
    out: at(from),
    back: at(to),
    schedule: 'calendarMonth',
  }).map((cents) => Number(cents) / 100);

test('31 January and one month: the end of February, in a plain and in a leap year', () => {
  // PRICE-DAYS-1: one day of January, and February by its own days.
  assert.deepEqual(
    bills(MONTH, '2027-01-31T09:00', '2027-02-28T09:00'),
    [32.26, 964.28],
  );
  assert.deepEqual(
    bills(MONTH, '2028-01-31T09:00', '2028-02-29T09:00'),
    [32.26, 965.52],
  );
  // An hour more begins the last day of February.
  assert.deepEqual(
    bills(MONTH, '2027-01-31T09:00', '2027-02-28T10:00'),
    [32.26, 1000],
  );
  assert.deepEqual(
    bills(MONTH, '2028-01-31T09:00', '2028-02-29T10:00'),
    [32.26, 1000],
  );
  // By the day: one started day in January, the rest in February.
  assert.deepEqual(bills(DAILY, '2027-01-31T09:00', '2027-02-28T09:00'), [
    90,
    27 * 90,
  ]);
  assert.deepEqual(bills(DAILY, '2028-01-31T09:00', '2028-02-29T09:00'), [
    90,
    28 * 90,
  ]);
});

test('a whole February has 28 days, 29 in a leap year, and one month price', () => {
  for (const [year, days] of [
    ['2027', 28],
    ['2028', 29],
  ] as const) {
    const [from, to] = [`${year}-02-01T00:00`, `${year}-03-01T00:00`];
    assert.deepEqual(bills(DAILY, from, to), [days * 90]);
    assert.deepEqual(bills(MONTH, from, to), [1000]);
    assert.deepEqual(bills(CARD, from, to), [days === 28 ? 840 : 930]);
  }
});

test('stopped in the middle of a month', () => {
  // PRICE-DAYS-1: 15 of the 31 days of March.
  assert.deepEqual(
    bills(MONTH, '2027-01-01T00:00', '2027-03-16T00:00'),
    [1000, 1000, 483.87],
  );
  assert.deepEqual(bills(DAILY, '2027-01-01T00:00', '2027-03-16T00:00'), [
    31 * 90,
    28 * 90,
    15 * 90,
  ]);
  // 17 of 31 days, all of February, 9 of 31 days.
  assert.deepEqual(
    bills(MONTH, '2027-01-15T09:00', '2027-03-10T09:00'),
    [548.39, 1000, 290.32],
  );
  // 11 started days in June, 22 in all.
  assert.deepEqual(
    bills(CARD, '2026-06-20T09:00', '2026-07-12T09:00'),
    [660, 180],
  );
});

test('the bills of the calendar months come to what one bill at the end charges', () => {
  let several = 0;
  for (const prices of [...SETS, MONTH, DAILY, CARD])
    for (const from of [
      '2028-01-31T09:00',
      '2027-01-31T00:00',
      '2026-02-25T22:40',
      '2026-10-20T09:00',
      '2026-12-31T23:30',
    ])
      for (const eachPeriod of [false, true])
        for (const days of [1, 6, 23, 30, 39, 58, 77, 100]) {
          const out = at(from);
          const use = {
            prices,
            eachPeriod,
            agreed: out,
            out,
            back: out + days * DAY + (days % 5) * HOUR,
          };
          const pieces = inPieces({ ...use, schedule: 'calendarMonth' });
          if (pieces.length > 1) several++;
          assert.equal(
            sum(pieces),
            total(use),
            `the calendar months do not add up to the whole: ${JSON.stringify(prices)}, ${String(days)} days from ${from}`,
          );
        }
  assert.ok(several > 300, String(several));
});

test('each bill after the first begins on the first of a month at midnight', () => {
  const out = at('2028-01-31T09:00');
  const use = {
    prices: FOUR,
    agreed: out,
    out,
    back: at('2028-04-10T09:00'),
    schedule: 'calendarMonth' as const,
  };
  const due = (asOf: string) => {
    const result = review(use, at(asOf));
    return result.status === 'due' ? result.cycle!.end : null;
  };
  assert.equal(due('2028-01-31T23:59'), null, 'billed before the month ended');
  assert.equal(
    due('2028-02-01T00:00'),
    new Date(at('2028-02-01T00:00')).toISOString(),
  );
});
