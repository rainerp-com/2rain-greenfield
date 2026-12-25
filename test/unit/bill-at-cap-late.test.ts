/**
 * BILL-AT-CAP-1, review B1, pure: a hire handed over late is billed as soon
 * as the 28 days counted from the hand-over have reached their price, also
 * when the 28 days from the agreed start end in between. A file of its own:
 * the random comparison takes most of a minute.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LONG,
  press,
  pressAll,
  randomHires,
  whole,
} from '../helpers/bill-at-cap.js';
import { at, DAY, HOUR, type Prior, type Use } from '../helpers/rate-start.js';

const agreed = at('2026-05-04T10:00');
const late = (days: number): Use => ({
  prices: LONG,
  agreed,
  out: agreed + days * DAY,
  back: Infinity,
  schedule: 'days28Reached',
});

test('late by 0 to 22 days: the bills of a hire that is still out, pressed every hour', () => {
  const FIRST = [15 * 24 + 4, 100000];
  const SECOND = [43 * 24 + 4, 100000];
  for (const [days, expected] of [
    [0, [FIRST, SECOND]],
    [12, [FIRST, SECOND]],
    [13, [[14 * 24 + 4, 90000], [15 * 24 + 4, 10000], SECOND]],
    [14, [[10 * 24 + 4, 80000], [15 * 24 + 4, 20000], SECOND]],
    [19, [[8 * 24 + 4, 60000], [15 * 24 + 4, 40000], SECOND]],
    [22, [[3 * 24 + 4, 40000], [15 * 24 + 4, 60000], SECOND]],
  ] as const) {
    const use = late(days);
    let prior: Prior | undefined;
    const bills: number[][] = [];
    for (let hour = 1; hour <= 44 * 24; hour++) {
      const pressed = pressAll(use, use.out + hour * HOUR, prior);
      ({ prior } = pressed);
      bills.push(...pressed.bills.map((cents) => [hour, Number(cents)]));
    }
    assert.deepEqual(
      bills,
      expected,
      `handed over ${String(days)} days late: a reached price waits for the agreed period to end`,
    );
    // Hours after the hand-over: never 28 days without a bill.
    for (const [k, [hour]] of bills.entries())
      assert.ok(hour! - (bills[k - 1]?.[0] ?? 0) <= 28 * 24);
    assert.equal(
      bills.reduce((sum, [, cents]) => sum + cents!, 0),
      whole({ ...use, back: use.out + 56 * DAY }),
    );
  }
});

test('19 days late: each bill names the days it adds, and none twice', () => {
  const use = late(19);
  const day = (n: number) => new Date(agreed + n * DAY).toISOString();
  const first = press(use, use.out + 9 * DAY - HOUR);
  const second = press(use, use.out + 16 * DAY, first.prior);
  const third = press(use, use.out + 44 * DAY, second.prior);
  assert.deepEqual(
    [first, second, third].map(({ result, cents }) => [
      result.status === 'due' && result.cycle,
      cents,
    ]),
    [
      [{ start: day(0), end: day(28) }, 60000n],
      [{ start: day(28), end: day(47) }, 40000n],
      [{ start: day(47), end: day(75) }, 100000n],
    ],
    'the bills follow the agreed start alone',
  );
  // Asked in between, the page says when the next bill comes.
  const waits = press(use, use.out + 30 * DAY, second.prior).result;
  assert.ok('next' in waits);
  assert.deepEqual(waits.next, {
    start: day(47),
    end: day(75),
    from: new Date(use.out + 43 * DAY + 3 * HOUR).toISOString(),
  });
});

test('random hires: the bills are the price of the whole hire, none before it is certain, none later than the next press', (t) => {
  const result = randomHires(28, 1200, 45_000);
  t.diagnostic(JSON.stringify(result));
  assert.ok(result.hires >= 200, 'too few hires to say anything');
  assert.ok(result.early > 200 && result.paused > 20 && result.corrected > 20);
});
