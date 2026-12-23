/**
 * BILL-AT-CAP-1 beside RATE-START-1's review round 1 (2026-12-22): a corrected
 * hand-over opens the stretch at another moment, and its price was chosen
 * anew. A bill made early rests on that price being fixed. RATE-START-1 keeps
 * the billed prices (`pricedAt`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  at,
  DAY,
  review,
  type Prices,
  type Use,
} from '../helpers/rate-start.js';

test('a hand-over corrected after the early bill, a dearer price published in between: nothing is billed twice', () => {
  const agreed = at('2026-05-04T10:00');
  const hire: Use = {
    prices: { hour: 25, day: 100, week: 400, fourWeek: 1000 },
    agreed,
    out: agreed,
    back: Infinity,
    schedule: 'days28Reached',
  };
  const early = review(hire, agreed + 20 * DAY);
  assert.ok(early.status === 'due');
  const line = early.quote.lines[0]!;
  assert.equal(line.differenceCents, '100000');
  const prior = {
    cents: BigInt(line.differenceCents),
    occurrence: line.occurrence,
    periodStart: early.cycle!.end,
    pins: early.quote.terms,
    pricedAt: early.quote.pricedAt,
  };
  const dearer: Prices = { hour: 50, day: 200, week: 800, fourWeek: 2000 };
  for (const from of [agreed - 30 * DAY, agreed + DAY])
    for (const later of [10 * 60_000, 2 * DAY])
      for (const asOf of [21 * DAY, 28 * DAY]) {
        const again = review(
          {
            ...hire,
            out: agreed + later,
            repriced: { at: from, prices: dearer },
          },
          agreed + asOf,
          prior,
        );
        assert.equal(
          again.status === 'due' ? again.quote.lines[0]!.differenceCents : '0',
          '0',
          'the corrected hire is priced anew and billed again',
        );
      }
});
