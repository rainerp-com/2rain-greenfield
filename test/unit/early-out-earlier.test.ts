/**
 * EARLY-OUT-1, review round 2, pure and at random: a start moved to an EARLIER
 * day, and price lists with an "Applies from" between any two bills. A month
 * nobody was billed for takes the price that applies when it opens; a month
 * that holds billed days keeps theirs; and a hire comes to the same sum
 * whether it is billed each week or in one press. The truth is a model of this
 * file that prices each day on its own.
 *
 * Hires are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { EarlyStart } from '../../packages/customization/src/index.js';
import { Hire } from '../helpers/early-out.js';
import { at, DAY, FOUR, HOUR, type Prices } from '../helpers/rate-start.js';

const day = (date: string) => at(`2026-${date}T09:00`);
const WEEK = 7 * DAY;
const START = day('05-04');
const RULES = [
  ['ask', 'agreed'],
  ['agreedStart', 'agreed'],
  ['handOver', 'handOver'],
] as const satisfies readonly (readonly [EarlyStart, 'agreed' | 'handOver'])[];
type By = (typeof RULES)[number][1];

function make(
  early: EarlyStart,
  by: By,
  start: number,
  prices: Prices = { day: 100 },
  eachPeriod = false,
  schedule: 'days7' | 'days28' | 'month' = 'days7',
  from = 0,
) {
  // Charged from the hand-over, the contract starts long after it.
  const agreed = by === 'handOver' ? start + 60 * DAY : start;
  return new Hire(
    { prices, schedule, early, eachPeriod },
    { start: agreed, end: START + 300 * DAY },
    by === 'handOver' ? start : Math.max(start, START),
    null,
    '1',
    true,
    from,
  );
}
const move = (hire: Hire, by: By, start: number) => {
  if (by === 'handOver') hire.correct({ out: start });
  else hire.startAt(start);
};

for (const [early, by] of RULES)
  for (const [price, expected] of [
    [50, 6600],
    [200, 11100],
  ] as const)
    test(`${early}: the start moved to an earlier day twice, then ${String(price)}.00 a day from 10 June: billed each week or in one press, the month nobody was billed for costs the new price`, () => {
      const list = { prices: { day: price }, from: day('06-10') };
      // Charged from the hand-over, the days before 4 May are charged too.
      const early0 = by === 'handOver' ? (START - day('04-24')) / DAY : 0;
      const whole = (expected + early0 * 100) * 100;
      const weekly = make(early, by, START);
      weekly.pressAll(START + WEEK);
      move(weekly, by, day('05-01'));
      for (let now = day('05-15'); now <= day('06-08'); now += WEEK)
        weekly.pressAll(now);
      move(weekly, by, day('04-24'));
      weekly.pressAll(day('06-08'));
      weekly.published.push({ ...list, at: day('06-09') });
      for (let now = day('06-12'); now <= day('07-25'); now += WEEK)
        weekly.pressAll(now);
      weekly.pressAll(day('07-25'));
      const once = make(early, by, day('04-24'));
      once.published.push({ ...list, at: day('06-09') });
      once.pressAll(day('07-25'));
      assert.deepEqual([weekly.billed, once.billed], [whole, whole]);
    });

test('month by month: a month nobody was billed for costs its own price after the start moved', () => {
  const sums = [true, false].map((weekly) => {
    const hire = make('agreedStart', 'agreed', START, FOUR, true);
    if (weekly) {
      hire.pressAll(day('06-08'));
      hire.startAt(day('04-24'));
      hire.pressAll(day('06-08'));
    } else hire.startAt(day('04-24'));
    hire.published.push({
      prices: { hour: 50, day: 200, week: 800, month: 2000 },
      from: day('06-10'),
      at: day('06-09'),
    });
    if (weekly)
      for (let now = day('06-12'); now <= day('07-25'); now += WEEK)
        hire.pressAll(now);
    hire.pressAll(day('07-25'));
    return hire.billed;
  });
  assert.equal(sums[0], sums[1]);
});

test('returned in the days between the old and the new opening: those days cost the new price', () => {
  for (const [early, by] of RULES) {
    const hire = make(early, by, START);
    hire.pressAll(day('06-08'));
    move(hire, by, day('04-24'));
    hire.pressAll(day('06-08'));
    hire.published.push({
      prices: { day: 50 },
      from: day('06-10'),
      at: day('06-09'),
    });
    hire.correct({ back: day('06-30') });
    hire.pressAll(day('07-01'));
    // To 24 June at 100.00, then six days at 50.00.
    const days = by === 'handOver' ? 61 : 51;
    assert.equal(hire.billed, (days * 100 + 6 * 50) * 100, early);
  }
});

test('a start typed a month late and corrected: the month never billed takes its own price', () => {
  const late = make('agreedStart', 'agreed', day('06-04'));
  late.out = START;
  late.pressAll(day('06-11'));
  assert.equal(late.billed, 70000);
  late.published.push({
    prices: { day: 150 },
    from: day('04-01'),
    at: day('06-12'),
  });
  late.startAt(START);
  late.pressAll(day('06-15'));
  // May was never billed: 31 days at 150.00. June keeps 100.00, to 15 June.
  assert.equal(late.billed, (31 * 150 + 11 * 100) * 100);
});

test('prices that apply from a day between the old and the new start: billed days keep them and billing goes on', () => {
  for (const [early, by] of RULES)
    for (const [prices, eachPeriod] of [
      [{ day: 150 }, false],
      [FOUR, true],
      [FOUR, false],
    ] as const)
      for (const [from, to] of [
        [day('05-01'), day('04-24')],
        [START - HOUR / 2, START - HOUR],
      ] as const) {
        const said = JSON.stringify([early, prices, eachPeriod, from]);
        const hire = make(early, by, START, prices, eachPeriod, 'days28', from);
        hire.pressAll(day('06-01'));
        assert.ok(hire.billed > 0, said);
        move(hire, by, to);
        hire.pressAll(day('07-01'));
        const through = Math.max(
          ...hire.live.map((line) => Date.parse(line.periodEnd)),
        );
        // The same hire at prices that always applied.
        const whole = make(early, by, to, prices, eachPeriod);
        whole.correct({ back: through });
        whole.pressAll(through + HOUR);
        assert.ok(through > day('06-15'), said);
        assert.equal(hire.billed, whole.billed, said);
      }
});

test('a start moved to before any price applies, with no billed day in its first month: refused by name, and both ways out work', () => {
  const april = () => {
    const hire = make(
      'agreedStart',
      'agreed',
      day('06-04'),
      { day: 150 },
      false,
      'days7',
      day('06-01'),
    );
    hire.out = START;
    hire.pressAll(day('06-25'));
    hire.startAt(START);
    assert.throws(() => hire.pressAll(day('06-26')), {
      message:
        'billing.movedBeforePrices: Its start was moved to 4 May, and its first price applies from 1 Jun, so there is no price for the time before. Put the start back, or publish a price that applies from 4 May, then generate charges again.',
    });
    return hire;
  };
  const back = april();
  back.startAt(day('06-04'));
  back.pressAll(day('06-26'));
  assert.equal(back.billed, 21 * 15000);
  const priced = april();
  priced.published.push({
    prices: { day: 100 },
    from: day('05-01'),
    at: day('06-26'),
  });
  priced.pressAll(day('06-29'));
  // 31 days of May at 100.00, then June at 150.00, to 29 June.
  assert.equal(priced.billed, 31 * 10000 + 25 * 15000);
});
