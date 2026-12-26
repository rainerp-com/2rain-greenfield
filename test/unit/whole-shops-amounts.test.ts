/**
 * WHOLE-SHOPS-1, on the price engine alone: the two amounts of its hire that
 * a slip would make wrong. 100.00 a day, 400.00 a week, 1,000.00 for 28 days,
 * billed at least every 28 days and as soon as that price is the cheapest.
 * `whole-shop-rental.test.ts` runs the same hire by clicking; it is too long
 * to run twice for a control, so the controls stand on this file.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { at, DAY, HOUR, review, type Use } from '../helpers/rate-start.js';

const start = at('2026-05-04T10:00');
const hire = (back = Infinity): Use => ({
  prices: { day: 100, week: 400, fourWeek: 1000 },
  agreed: start,
  out: start,
  back,
  schedule: 'days28Reached',
});

test('fifteen days cost 900.00 and are not billed; the sixteenth makes 1,000.00 the cheapest', () => {
  assert.equal(
    review(hire(), start + 15 * DAY).status,
    'notDue',
    'billed before 28 days is cheapest',
  );
  const due = review(hire(), start + 15 * DAY + HOUR);
  assert.ok(due.status === 'due', 'not billed once 28 days is the cheapest');
  assert.equal(due.quote.lines[0]!.differenceCents, '100000');
});

test('back on day 33: 1,400.00 in all, less the 1,000.00 already billed', () => {
  const first = review(hire(), start + 16 * DAY);
  assert.ok(first.status === 'due');
  const line = first.quote.lines[0]!;
  const back = start + 32 * DAY + HOUR;
  const last = review(hire(back), back + HOUR, {
    cents: 100000n,
    occurrence: line.occurrence,
    periodStart: first.cycle!.end,
    pins: first.quote.terms,
  });
  assert.ok(last.status === 'due');
  const [rest] = last.quote.lines;
  assert.deepEqual(
    [rest!.entitlementCents, rest!.differenceCents],
    ['140000', '40000'],
    'the last invoice is not 1,400.00 less the 1,000.00 billed',
  );
});
