/**
 * BILL-AT-CAP-1: a hire billed press by press under a rule that also bills as
 * soon as the 28-day price is reached, and random hires whose bills are
 * compared with the search of `rate-start.ts`, which shares nothing with the
 * engine.
 */
import assert from 'node:assert/strict';
import {
  at,
  cheapest,
  DAY,
  HOUR,
  instantOf,
  review,
  sum,
  total,
  wallOf,
  type Prices,
  type Prior,
  type Use,
} from './rate-start.js';

const MINUTE = 60_000;
export const LONG: Prices = { hour: 25, day: 100, week: 400, fourWeek: 1000 };
/** The whole hire billed once, after it ended. */
export const whole = (use: Use) => total({ ...use, schedule: 'end' });

/** What a press of Generate at `asOf` drafts, and the coverage it leaves. */
export function press(use: Use, asOf: number, prior?: Prior) {
  const result = review(use, asOf, prior);
  if (result.status !== 'due') return { cents: 0n, prior, result };
  const line = result.quote.lines[0]!;
  const cents = BigInt(line.differenceCents);
  const end = result.cycle!.end;
  const later =
    !prior || Date.parse(end) > Date.parse(prior.periodStart)
      ? end
      : prior.periodStart;
  return {
    cents,
    result,
    prior: {
      cents: (prior?.cents ?? 0n) + cents,
      occurrence: line.occurrence,
      periodStart: later,
      pins: result.quote.terms,
      pricedAt: result.quote.pricedAt,
    } satisfies Prior,
  };
}
/** Pressed until nothing more is due at this moment. `credit`: the press was
 * refused because more was billed than is owed; nothing is written then. */
export function pressAll(use: Use, asOf: number, prior?: Prior) {
  const bills: bigint[] = [];
  for (let k = 0; k < 12; k++) {
    const next = press(use, asOf, prior);
    if (next.cents < 0n) return { bills, prior, credit: true };
    if (next.cents) bills.push(next.cents);
    if (next.prior?.periodStart === prior?.periodStart && !next.cents)
      return { bills, prior, credit: false };
    prior = next.prior;
  }
  throw new Error('a press that never ends');
}

const SETS: readonly Prices[] = [
  LONG,
  { hour: 25, day: 100, week: 400, fourWeek: 5000 },
  { day: 100, week: 400, fourWeek: 1000 },
  { hour: 10, day: 70, week: 290, fourWeek: 777 },
  { hour: 25, day: 100, week: 400, fourWeek: 1000, month: 1050 },
  { day: 90, fourWeek: 1300, month: 1200 },
  { hour: 25, day: 100, week: 400, month: 1000 },
  { day: 100, week: 400 },
];
const MAY = '2026-05-04T10:00';
// An ordinary spring, and hires across both clock changes.
const STARTS = [
  MAY,
  '2026-02-20T09:00',
  '2026-10-20T01:30',
  '2026-10-31T23:15',
];

/**
 * Random hires of an hour to 120 days, handed over 0 to 40 days late, some
 * paused, some with a hand-over corrected or a pause recorded in between, pressed at random
 * moments. Three things hold at every press:
 * 1. at the end the bills are the price of the whole hire;
 * 2. no bill is more than the time so far costs;
 * 3. nothing certain is left out: every 28 days counted from the hand-over
 *    whose price the time so far has reached, and all but the last 28 days.
 */
export function randomHires(seed: number, most: number, milliseconds: number) {
  const random = (n: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((seed / 2_147_483_648) * n);
  };
  const until = performance.now() + milliseconds;
  const count = { hires: 0, presses: 0, early: 0, paused: 0, corrected: 0 };
  const credits = { mid: 0, end: 0 };
  for (; count.hires < most && performance.now() < until; count.hires++) {
    const kind = random(6);
    const paused = kind === 0 || kind === 2,
      moved = kind === 1,
      corrected = moved || kind === 2;
    const prices = SETS[random(SETS.length)]!;
    // The test's own price of paused time holds where every day is 24 hours
    // and no price depends on the month.
    const own = !paused || prices.month === undefined;
    const agreed = at(paused ? MAY : STARTS[random(STARTS.length)]!);
    const out =
      agreed + [0, HOUR, random(41) * DAY, random(960) * HOUR][random(4)]!;
    const back =
      out + HOUR + random(120 * 24) * HOUR + random(2) * random(60) * MINUTE;
    const pauses: [number, number][] = [];
    if (paused)
      for (
        let from = out + random(20 * 24) * HOUR, k = random(3);
        k >= 0;
        k--
      ) {
        const to = from + (1 + random(30 * 24)) * HOUR;
        if (to >= back) break;
        pauses.push([from, to]);
        from = to + (1 + random(20 * 24)) * HOUR;
      }
    // The hand-over as it was first recorded.
    const first = moved
      ? Math.max(
          agreed,
          out + (random(2) ? 10 * MINUTE : random(9 * 24) * HOUR - 4 * DAY),
        )
      : out;
    const fixedAt = corrected
      ? Math.max(first, out) + random((back - out) / HOUR) * HOUR
      : agreed;
    const use = (asOf: number): Use => ({
      prices,
      agreed,
      out: asOf < fixedAt ? first : out,
      back,
      schedule: 'days28Reached',
      pauses: asOf < fixedAt ? [] : pauses,
    });
    const moments = [
      ...Array.from(
        { length: 2 + random(8) },
        () => out + (1 + random((back - out) / HOUR)) * HOUR,
      ),
      back + random(40) * DAY,
    ]
      .filter((t) => t > Math.max(agreed, first, out))
      .sort((a, b) => a - b);
    if (moments.at(-1)! < back) moments.push(back);
    const active = (to: number) =>
      pauses.reduce(
        (all, [a, b]) => all - Math.max(0, Math.min(b, to) - Math.min(a, to)),
        to - out,
      );
    // The hire's own blocks of 28 charged days, as far as it goes.
    const blocks: number[] = [];
    for (let k = 1; blocks.length === 0 || blocks.at(-1)! < back; k++)
      blocks.push(instantOf(wallOf(out) + 28 * k * DAY));
    const lengths = moments.map((t) => out + active(Math.min(t, back)));
    const before = moments.map(
      (t) => out + active(Math.max(out, t - 28 * DAY)),
    );
    const asked = [...new Set([...blocks, ...lengths, ...before])]
      .filter((t) => t > out)
      .sort((a, b) => a - b);
    const costs = new Map(
      own
        ? cheapest(prices, out, asked).map((cents, k) => [asked[k]!, cents])
        : [],
    );
    const cost = (t: number) => costs.get(t) ?? 0;
    const name = () =>
      JSON.stringify({
        prices,
        ...Object.fromEntries(
          Object.entries({ agreed, first, fixedAt, out, back }).map(
            ([k, v]) => [k, new Date(v).toISOString()],
          ),
        ),
        pauses,
        moments: moments.map((t) => new Date(t).toISOString()),
      });
    let prior: Prior | undefined;
    const bills: bigint[] = [];
    let credit = false;
    for (const [k, asOf] of moments.entries()) {
      const pressed = pressAll(use(asOf), asOf, prior);
      count.presses++;
      if (asOf < back && pressed.bills.length) count.early++;
      bills.push(...pressed.bills);
      prior = pressed.prior;
      credit = pressed.credit;
      if (credit) {
        assert.ok(corrected, `a bill has to be taken back: ${name()}`);
        credits.mid++;
      } else
        assert.equal(
          pressAll(use(asOf), asOf, prior).bills.length,
          0,
          `billed twice: ${name()}`,
        );
      if (!own || asOf < fixedAt) continue;
      const billed = sum(bills);
      const now = cost(lengths[k]!);
      if (!corrected)
        assert.ok(
          billed <= now,
          `billed before its price is certain at ${new Date(asOf).toISOString()}: ${String(billed)} of ${String(now)}: ${name()}`,
        );
      if (asOf < back)
        for (const block of [...blocks, before[k]!])
          if (cost(block) <= now)
            assert.ok(
              billed >= cost(block),
              `a reached price is not billed at ${new Date(asOf).toISOString()}: ${String(billed)} of ${String(cost(block))}: ${name()}`,
            );
    }
    if (paused) count.paused++;
    if (corrected) count.corrected++;
    if (credit) {
      credits.end++;
      assert.ok(
        sum(bills) > whole(use(Infinity)),
        `refused for nothing: ${name()}`,
      );
      continue;
    }
    assert.equal(
      sum(bills),
      whole(use(Infinity)),
      `the bills do not add up: ${name()}`,
    );
    if (own) assert.equal(sum(bills), cost(lengths.at(-1)!), name());
  }
  return { ...count, credits };
}
