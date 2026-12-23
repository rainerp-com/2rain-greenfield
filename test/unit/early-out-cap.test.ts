/**
 * EARLY-OUT-1 beside BILL-AT-CAP-1, pure and at random: a rule that charges
 * from an early hand-over, or from the agreed start, and also bills once the
 * 28-day price is reached. Its periods are counted from the first charged
 * moment, and a corrected hand-over moves that: the bills still come to the
 * price of the whole hire, so no time is billed twice, and billing never stops.
 *
 * Hires are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  issuedChargesUnmatched,
  movedAcrossPrices,
  movedBeforePrices,
  returnedBeforeStart,
  withWayToEdit,
} from '../../packages/canonical-model/src/billing-refusals.js';
import type {
  EarlyStart,
  PriceSchedule,
} from '../../packages/customization/src/index.js';
import { Hire } from '../helpers/early-out.js';
import { at, DAY, HOUR, type Prices } from '../helpers/rate-start.js';

const START = at('2026-05-04T09:00');
const LONG: Prices = { hour: 25, day: 100, week: 400, fourWeek: 1000 };
const make = (
  early: EarlyStart,
  out: number,
  prices: Prices = LONG,
  schedule: PriceSchedule = 'days28Reached',
  back: number | null = null,
) =>
  new Hire(
    { prices, schedule, early },
    { start: START, end: START + 400 * DAY },
    out,
    back,
  );
/** The hire as it is now, billed in one press at a moment. */
function once(hire: Hire, now: number) {
  const whole = make(
    hire.rule.early,
    hire.out,
    hire.rule.prices,
    hire.rule.schedule,
    hire.back,
  );
  whole.pressAll(now);
  return whole.billed;
}

test('28-day periods from the hand-over: out an hour early, corrected to twelve hours late, billed on to day 200', () => {
  for (const early of ['handOver', 'agreedStart'] as const) {
    const hire = make(early, START - HOUR);
    hire.pressAll(START + 29 * DAY);
    assert.equal(hire.billed, 100000);
    hire.correct({ out: START + 12 * HOUR });
    for (let day = 58; day <= 200; day++) hire.pressAll(START + day * DAY);
    assert.equal(hire.billed, 700000, early);
    assert.equal(once(hire, START + 200 * DAY), 700000, early);
  }
});

test('the hand-over corrected ten days later: billed too much is said and later bills take it off; a rule without the reached price refuses', () => {
  const hire = make('handOver', START - HOUR);
  hire.pressAll(START + 20 * DAY);
  assert.equal(hire.billed, 100000);
  hire.correct({ out: START + 10 * DAY });
  // Ten days and an hour of time are 7 + 3 days: 700.00 of 1,000.00.
  hire.pressAll(START + 20 * DAY);
  assert.deepEqual(hire.tooMuch, { cents: '30000', goesOn: true });
  assert.equal(hire.billed, 100000);
  hire.pressAll(START + 80 * DAY);
  assert.equal(hire.tooMuch, undefined);
  assert.equal(hire.billed, once(hire, START + 80 * DAY));

  // Too much is counted from the hand-over itself, an hour before the agreed
  // start: ten days and that hour are 725.00.
  const days = make('handOver', START - 10 * DAY);
  days.pressAll(START + 10 * DAY);
  assert.equal(days.billed, 100000);
  days.correct({ out: START - HOUR });
  days.pressAll(START + 10 * DAY);
  assert.deepEqual(days.tooMuch, { cents: '27500', goesOn: true });

  const plain = make('handOver', START - HOUR, { day: 100 }, 'days7');
  plain.pressAll(START + 15 * DAY);
  plain.correct({ out: START + 10 * DAY, back: START + 14 * DAY });
  assert.throws(() => plain.pressAll(START + 16 * DAY), {
    message: 'billing.negativeDifference',
  });
});

test('a refusal that says to put the start back names the way a locked record is taken back; a hand-over, or a void, needs none', () => {
  const said = (error: Error) =>
    (
      withWayToEdit(error, () => ['Change the contract']) as Error
    ).message.includes('press “Change the contract” first.');
  const zone = 'America/Denver';
  const [start, from] = ['2026-03-01T16:00:00Z', '2026-05-01T06:00:00Z'];
  const back = { out: start, back: from };
  assert.deepEqual(
    [
      movedAcrossPrices(zone, false, []),
      movedBeforePrices(zone, start, from, false),
      returnedBeforeStart(zone, back, from, false),
      movedAcrossPrices(zone, true, []),
      movedBeforePrices(zone, start, from, true),
      returnedBeforeStart(zone, back, from, true),
      issuedChargesUnmatched(zone, undefined, true),
    ].map(said),
    [true, true, true, false, false, false, false],
  );
  assert.equal(
    movedAcrossPrices(zone, false, [start, from, start]).sentence,
    'Its start was moved, and days that were billed at different prices (the prices that apply from 1 Mar 2026 and from 1 May 2026) now fall into one pricing period; time that is billed is not priced again. Put the start back, or void those invoices (take any payment or credit off them first), then generate charges again.',
  );
});

test('200 random hires with a hand-over corrected up to three times: every hire comes to one bill of all of it', (t) => {
  let state = 71;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const pick = <T>(from: readonly T[]) =>
    from[Math.floor(next() * from.length)]!;
  const SETS: readonly Prices[] = [
    LONG,
    { day: 100, week: 400, fourWeek: 1000 },
    { hour: 10, day: 70, week: 290, fourWeek: 777 },
  ];
  const seen = { early: 0, moved: 0, bills: 0, credit: 0 };
  for (let k = 0; k < 200; k++) {
    const early = pick(['handOver', 'handOver', 'agreedStart'] as const);
    const shift = () =>
      Math.round(((next() * 2 - 1) * pick([HOUR, DAY, 5 * DAY])) / 60_000) *
      60_000;
    const hire = make(early, START + shift(), pick(SETS));
    const said: unknown[] = [early, hire.rule.prices, hire.out - START];
    let now = START + 6 * DAY;
    const press = () => {
      const before = hire.live.length;
      hire.pressAll(Math.floor(now));
      seen.bills += hire.live.length - before;
    };
    for (let step = 0; step < 6; step++) {
      now += (2 + next() * 25) * DAY;
      press();
      if (step % 2) {
        const out = START + shift();
        if (out < START !== hire.out < START) seen.moved++;
        hire.correct({ out });
        said.push(out - START);
      }
    }
    if (hire.out < START) seen.early++;
    // Long after the last correction, back and billed to the end.
    const back = Math.floor(now + (30 + next() * 40) * DAY);
    hire.correct({ back });
    now = back + HOUR;
    press();
    assert.equal(hire.tooMuch, undefined, JSON.stringify(said));
    const whole = make(early, hire.out, hire.rule.prices, 'end', back);
    whole.pressAll(now);
    assert.equal(hire.billed, whole.billed, JSON.stringify([k, ...said]));
  }
  t.diagnostic(JSON.stringify(seen));
  assert.ok(seen.early > 50 && seen.moved > 100 && seen.bills > 700);
});
