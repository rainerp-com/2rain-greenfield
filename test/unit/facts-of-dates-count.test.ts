/**
 * FACTS-OF-DATES-1: months, weeks and days between two moments are the price
 * block's own. A generator and a van are test cases only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  countBetweenDates,
  countBetweenMoments,
} from '../../packages/canonical-model/src/civil-calendar.js';
import { civilDayNumber } from '../../packages/canonical-model/src/date-maths.js';
import { BillingCalendar } from '../../packages/domain/src/billing/calendar.js';
import { pricingWindows } from '../../packages/domain/src/billing/occurrences.js';

const ZONE = 'America/Toronto';
const dates = (from: string, to: string) => {
  const count = countBetweenDates(civilDayNumber(from)!, civilDayNumber(to)!);
  return count && [count.months, count.weeks, count.days];
};
const moments = (from: string, to: string, zone = ZONE) => {
  const count = countBetweenMoments(Date.parse(from), Date.parse(to), zone);
  return count && [count.months, count.weeks, count.days];
};

test('3 June to 20 July is 1 month, 2 weeks and 3 days: 264 hours, 280 used, 16 over', () => {
  const count = dates('2026-06-03', '2026-07-20')!;
  assert.deepEqual(count, [1, 2, 3]);
  const [months, weeks, days] = count as [number, number, number];
  const allowed = months * 160 + weeks * 40 + days * 8;
  assert.equal(allowed, 264);
  assert.equal(280 - allowed, 16);
});

test('months go by the calendar, the 31st is held to a shorter month, a leap day counts', () => {
  assert.deepEqual(dates('2026-06-03', '2026-06-03'), [0, 0, 0]);
  assert.deepEqual(dates('2026-06-03', '2026-07-02'), [0, 4, 1]);
  assert.deepEqual(dates('2026-06-03', '2026-07-03'), [1, 0, 0]);
  assert.deepEqual(dates('2026-01-31', '2026-02-28'), [1, 0, 0]);
  assert.deepEqual(dates('2028-01-31', '2028-02-28'), [0, 4, 0]);
  assert.deepEqual(dates('2028-01-31', '2028-02-29'), [1, 0, 0]);
  assert.deepEqual(dates('2026-01-31', '2026-03-31'), [2, 0, 0]);
  assert.deepEqual(dates('2025-06-03', '2027-07-11'), [25, 1, 1]);
  assert.equal(dates('2026-07-20', '2026-06-03'), null);
});

test('a started day is a day, and the clocks change nothing', () => {
  // 09:00 to 09:00 and to 09:05, summer time in Toronto.
  assert.deepEqual(
    moments('2026-06-03T13:00:00Z', '2026-07-20T13:00:00Z'),
    [1, 2, 3],
  );
  assert.deepEqual(
    moments('2026-06-03T13:00:00Z', '2026-07-20T13:05:00Z'),
    [1, 2, 4],
  );
  // Over both nights the clocks change: 09:00 stays 09:00.
  assert.deepEqual(
    moments('2026-03-07T14:00:00Z', '2026-03-08T13:00:00Z'),
    [0, 0, 1],
  );
  assert.deepEqual(
    moments('2026-10-31T13:00:00Z', '2026-11-01T14:00:00Z'),
    [0, 0, 1],
  );
  assert.deepEqual(
    moments('2026-10-31T13:00:00Z', '2026-11-01T14:01:00Z'),
    [0, 0, 2],
  );
  assert.deepEqual(
    moments('2026-06-03T13:00:00Z', '2026-06-03T13:00:00Z'),
    [0, 0, 0],
  );
  assert.equal(moments('2026-06-03T13:00:00Z', '2026-06-03T12:59:00Z'), null);
});

test('the count is the price block’s: its month and week windows close on the same days', () => {
  const starts = [
    '2026-01-31T15:00:00Z',
    '2026-02-28T06:30:00Z',
    '2026-06-03T14:00:00Z',
    '2026-10-20T04:59:00Z',
    '2027-12-31T23:10:00Z',
  ];
  let compared = 0;
  for (const zone of [ZONE, 'UTC', 'Europe/Berlin', 'Australia/Lord_Howe'])
    for (const text of starts) {
      const start = Date.parse(text);
      for (let day = 0; day <= 400; day += 1)
        for (const minutes of [0, 7 * 60 + 13]) {
          const end = start + day * 86_400_000 + minutes * 60_000;
          const count = countBetweenMoments(start, end, zone)!;
          // The price block charges by windows of a month, then of a week.
          const calendar = new BillingCalendar(start, zone);
          const months = pricingWindows(calendar, 'month', end, end);
          const whole = months.filter((w) => w.end === w.fullEnd).length;
          const rest = months.at(-1);
          const from = rest && rest.end !== rest.fullEnd ? rest.day : null;
          let left = 0;
          if (from !== null) while (calendar.day(from + left) < end) left += 1;
          // Its last window may be a month by a started day: a whole one.
          const full =
            from !== null && from + left === rest!.next ? whole + 1 : whole;
          assert.deepEqual(
            [count.months, count.weeks * 7 + count.days],
            [full, full > whole ? 0 : left],
            `${zone} ${text} +${String(day)}d${String(minutes)}m`,
          );
          compared += 1;
        }
    }
  assert.equal(compared, 16_040);
});
