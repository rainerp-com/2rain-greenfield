/**
 * EARLY-OUT-1, pure and at random: whatever a hand-over before the agreed
 * start charges from, the bills of a hire add up to the price of the whole
 * hire, by a search of the test's own; a hand-over corrected across the
 * agreed start keeps the billed prices and bills no time twice.
 *
 * Hires are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { Hire } from '../helpers/early-out.js';
import {
  at,
  cheapest,
  DAY,
  HOUR,
  SETS,
  type Prices,
} from '../helpers/rate-start.js';

const START = at('2026-05-04T09:00');
const LONG = { start: START, end: START + 200 * DAY };
const cents = (lines: readonly { readonly cents: string }[]) =>
  lines.map((line) => Number(line.cents));

/** Numbers in [0, 1), the same on every run. */
function numbers(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
const ALL: readonly Prices[] = [
  ...SETS,
  { day: 100 },
  { week: 400 },
  { hour: 25 },
];
const OFFSETS = [-3 * DAY, -26 * HOUR, -HOUR, -600_000, 0, 600_000, 2 * DAY];

test('early, exact and late: the bills of a hire add up to the price of the whole hire', (t) => {
  const next = numbers(7);
  const pick = <T>(from: readonly T[]) =>
    from[Math.floor(next() * from.length)]!;
  let bills = 0;
  const seen = new Map<string, number>();
  for (let k = 0; k < 420; k++) {
    const prices = pick(ALL);
    const early = pick(['agreedStart', 'handOver'] as const);
    const eachPeriod = next() < 0.3;
    const start = at(
      pick([
        '2026-05-04T09:00',
        '2026-02-20T09:00',
        '2026-10-20T15:30',
        '2026-01-31T09:00',
      ]),
    );
    const out = start + pick(OFFSETS);
    const back = out + 4 * DAY + Math.floor(next() * 90 * 24 * 60) * 60_000;
    const agreed = { start, end: start + 100 * DAY };
    const schedule = pick(['days7', 'days28', 'month'] as const);
    const parts = new Hire(
      { prices, schedule, early, eachPeriod },
      agreed,
      out,
      back,
    );
    // Pressed at moments of its own while it is out, then once it is back.
    const lines = [];
    for (let now = start; now < back; now += (1 + next() * 20) * DAY)
      lines.push(...parts.pressAll(Math.floor(now)));
    lines.push(...parts.pressAll(back + HOUR));
    bills += lines.length;
    const whole = new Hire(
      { prices, schedule: 'end', early, eachPeriod },
      agreed,
      out,
      back,
    ).pressAll(back + HOUR);
    const said = JSON.stringify({ prices, early, eachPeriod, schedule, out });
    assert.equal(
      parts.billed,
      cents(whole).reduce((a, b) => a + b, 0),
      `the parts and the whole differ: ${said}`,
    );
    const from = early === 'handOver' ? out : Math.max(start, out);
    if (Object.keys(prices).length > 1 && !eachPeriod)
      assert.deepEqual(
        [parts.billed],
        cheapest(prices, from, [back]),
        `not the least cost of the time charged: ${said}`,
      );
    // No moment is on two lines, and none before the one start.
    const spans = lines
      .flatMap((line) => line.covers)
      .map(([a, b]) => [Date.parse(a), Date.parse(b)] as const)
      .sort((a, b) => a[0] - b[0]);
    const service = early === 'handOver' ? Math.min(out, start) : start;
    assert.ok(spans[0]![0] >= service, `before the start: ${said}`);
    for (const [i, span] of spans.entries())
      assert.ok(!i || span[0] >= spans[i - 1]![1], `billed twice: ${said}`);
    const side = out < start ? 'early' : out > start ? 'late' : 'exact';
    seen.set(side, (seen.get(side) ?? 0) + 1);
  }
  assert.ok([...seen.values()].every((n) => n > 25) && seen.size === 3);
  t.diagnostic(`${String(bills)} bills, ${JSON.stringify([...seen])}`);
});

test('a hand-over corrected across the agreed start after a bill keeps the billed prices and bills no time twice', (t) => {
  const next = numbers(11);
  const pick = <T>(from: readonly T[]) =>
    from[Math.floor(next() * from.length)]!;
  const dearer = (prices: Prices) =>
    Object.fromEntries(
      Object.entries(prices).map(([unit, price]) => [unit, price * 2]),
    ) as Prices;
  let credits = 0,
    more = 0;
  for (let k = 0; k < 320; k++) {
    const prices = pick(ALL);
    const early = pick(['agreedStart', 'handOver'] as const);
    // Month by month a later month has its own price, so this stays in one.
    const eachPeriod = next() < 0.3;
    const one = Object.keys(prices).length === 1 || eachPeriod;
    const from = pick(OFFSETS.filter((o) => o !== 0));
    const to = pick(OFFSETS.filter((o) => o < 0 !== from < 0));
    const hire = new Hire(
      { prices, schedule: 'days7', early, eachPeriod },
      LONG,
      START + from,
      null,
    );
    const now = START + 11 * DAY;
    assert.ok(hire.pressAll(now).length, 'nothing was billed first');
    hire.published.push({ prices: dearer(prices), from: 0, at: now });
    const back =
      START + to + (one ? 12 : 12 + Math.floor(next() * 60)) * DAY + HOUR;
    hire.correct({ out: START + to, back });
    const expected = new Hire(
      { prices, schedule: 'end', early, eachPeriod },
      LONG,
      START + to,
      back,
    );
    expected.pressAll(back + HOUR);
    const said = JSON.stringify({ prices, early, eachPeriod, from, to });
    const before = hire.billed;
    try {
      hire.pressAll(Math.max(back, now) + HOUR);
    } catch (error) {
      assert.equal((error as Error).message, 'billing.negativeDifference');
      credits++;
      continue;
    }
    assert.equal(hire.billed, expected.billed, `billed time changed: ${said}`);
    if (hire.billed > before) more++;
  }
  assert.ok(more > 140, String(more));
  t.diagnostic(`${String(more)} billed more, ${String(credits)} need a credit`);
});
