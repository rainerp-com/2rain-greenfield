/**
 * EARLY-OUT-1, review round 2, pure: a start moved to an earlier day while
 * prices change. A pricing month that holds billed days keeps their price; one
 * that was never billed takes the list that applies when it opens, whoever
 * pressed when; and a list that applies from a day between the old and the new
 * start is still the list the time was billed at.
 *
 * Hires are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { EarlyStart } from '../../packages/customization/src/index.js';
import { Hire } from '../helpers/early-out.js';
import { at, DAY, FOUR, HOUR } from '../helpers/rate-start.js';

const day = (date: string) => at(`2026-${date}T09:00`);
const START = day('05-04');
const LONG = { start: START, end: START + 300 * DAY };
/** Pressed every week through a moment. */
const weekly = (hire: Hire, from: number, to: number) => {
  for (let now = from; now < to; now += 7 * DAY) hire.pressAll(now + HOUR);
  hire.pressAll(to + HOUR);
};
const daily = (early: EarlyStart, start: number, out: number) =>
  new Hire(
    { prices: { day: 100 }, schedule: 'days7', early },
    { ...LONG, start },
    out,
    null,
  );
const move = (hire: Hire, start: number) => {
  if (hire.rule.early === 'handOver') hire.correct({ out: start });
  else hire.startAt(start);
};

for (const [price, right] of [
  [50, 660000],
  [200, 1110000],
] as const)
  test(`a month never billed takes its own price, ${String(price)}.00 from 10 June, pressed each week or once`, () => {
    const hire = daily('ask', START, START);
    hire.pressAll(day('05-12'));
    hire.startAt(day('05-01'));
    weekly(hire, day('05-15'), day('06-08'));
    hire.startAt(day('04-24'));
    hire.pressAll(day('06-09'));
    hire.published.push({
      prices: { day: price },
      from: day('06-10'),
      at: day('06-09'),
    });
    const once = hire.copy();
    once.pressAll(day('07-25') + HOUR);
    weekly(hire, day('06-12'), day('07-25'));
    assert.deepEqual(
      [once.billed, hire.billed],
      [right, right],
      'the amount depends on when somebody pressed',
    );
  });

test('a hire returned in the days between the two months, and a start typed a month late, take the right list', () => {
  for (const early of ['ask', 'agreedStart', 'handOver'] as const) {
    const hire = daily(early, START, START);
    weekly(hire, day('05-12'), day('06-08'));
    move(hire, day('04-24'));
    hire.published.push({
      prices: { day: 200 },
      from: day('06-10'),
      at: day('06-09'),
    });
    hire.correct({ back: day('06-30') });
    hire.pressAll(day('07-01'));
    const before = early === 'handOver' ? 10 : 0;
    // To 24 June at 100.00, six days of the new month at 200.00.
    assert.equal(hire.billed, ((51 + before) * 100 + 6 * 200) * 100, early);
  }
  // Billed from 4 June by mistake; May was never billed.
  const late = daily('ask', day('06-04'), day('06-04'));
  late.pressAll(day('06-12'));
  late.published.push({
    prices: { day: 200 },
    from: day('01-01'),
    at: day('06-13'),
  });
  late.startAt(START);
  late.correct({ out: START });
  late.pressAll(day('06-16'));
  // 31 days of May at the list of today, June at the price it was billed at.
  assert.equal(late.billed, (31 * 200 + 11 * 100) * 100);
});

test('a list that applies from a day between the two starts is still the list the time was billed at', () => {
  for (const early of ['ask', 'agreedStart', 'handOver'] as const)
    for (const [from, to] of [
      [day('05-01'), day('04-24')],
      [START - HOUR / 2, START - HOUR],
    ] as const) {
      const hire = daily(early, START, START);
      hire.published[0] = { prices: { day: 150 }, from, at: 0 };
      hire.pressAll(START + 28 * DAY + HOUR);
      assert.equal(hire.billed, 28 * 15000);
      hire.published.push({
        prices: { day: 900 },
        from: START,
        at: START + 29 * DAY,
      });
      move(hire, to);
      hire.pressAll(START + 29 * DAY + HOUR);
      // Moved once more: the list is still read as when it was first used.
      move(hire, to - HOUR);
      hire.pressAll(START + 33 * DAY);
      // Days moved: six weeks from the hand-over, or from the agreed start
      // those the unit was out. An hour moved: four weeks, as billed.
      const days = START - to < DAY ? 28 : early === 'handOver' ? 42 : 32;
      assert.equal(hire.billed, days * 15000, early);
    }
});

test('two prices in one month: refused by the names of the lists, and the start it names frees it', () => {
  const hire = daily('agreedStart', START, START);
  hire.published.push({
    prices: { day: 200 },
    from: day('06-01'),
    at: day('05-20'),
  });
  weekly(hire, day('05-12'), day('06-22'));
  const billed = hire.billed;
  hire.startAt(day('04-24'));
  assert.throws(() => hire.pressAll(day('06-23')), {
    message:
      /^billing\.movedAcrossPrices: Its start was moved, and one pricing period now holds days billed at different prices: 24 May to 4 Jun at the price list that applies from 31 Dec 1969 and 4 Jun to 22 Jun at the price list that applies from 1 Jun 2026\. .*Put the start back to 4 May, 09:00, or void the invoices for those days /u,
  });
  // The other way out: the invoices for the days at one of the two lists.
  const voided = hire.copy();
  for (const { documentId, covers } of hire.live)
    if (
      covers!.some(
        ([from, to]) =>
          Date.parse(from) < day('06-04') && Date.parse(to) > day('05-24'),
      )
    )
      voided.void(documentId);
  voided.pressAll(day('06-27'));
  assert.ok(voided.billed >= billed, 'voiding those invoices freed nothing');
  hire.startAt(START);
  hire.pressAll(day('06-23'));
  assert.equal(hire.billed, billed);
});

test('prices that change between bills and starts moved to earlier days: every bill is the sum of its days, each at a price of its own', (t) => {
  let state = 77;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  const pick = <T>(from: readonly T[]) =>
    from[Math.floor(next() * from.length)]!;
  const month = (start: number, k: number) => {
    const date = new Date(start);
    date.setUTCMonth(date.getUTCMonth() + k);
    return date.valueOf();
  };
  const seen = { same: 0, refused: 0, lists: 0 };
  for (let k = 0; k < 400; k++) {
    const early = pick<EarlyStart>(['ask', 'agreedStart', 'handOver']);
    const length = pick([7, 28]);
    const hire = new Hire(
      {
        prices: { day: 100 },
        schedule: length === 7 ? 'days7' : 'days28',
        early,
      },
      LONG,
      START,
      null,
    );
    // The first bills are at a list that applies only from two days before.
    hire.published.push({
      prices: { day: 110 },
      from: START - 2 * DAY,
      at: 0,
    });
    /** What each day was billed at, by the day. */
    const days = new Map<number, number>();
    let closed = 0;
    let start = START,
      now = START;
    const said: unknown[] = [early, length];
    for (let step = 0; step < 9; step++) {
      now += Math.ceil(next() * 24) * DAY;
      const was = start;
      if (step && next() < 0.35) {
        const first = early === 'handOver' ? start : START;
        start = first - Math.floor(next() * 12) * DAY;
        move(hire, start);
        said.push(`start ${String((start - START) / DAY)}`);
      }
      if (next() < 0.5) {
        const price = 50 + Math.ceil(next() * 40) * 10;
        hire.published.push({
          prices: { day: price },
          from: now + Math.round(next() * 60 - 30) * DAY,
          at: now,
        });
        seen.lists++;
      }
      const press = now + HOUR;
      const from = early === 'handOver' ? start : START;
      const through =
        start + Math.floor((now - start) / (length * DAY)) * length * DAY;
      const plan = new Map(days);
      let refused = false;
      for (let m = 0; month(start, m) < Math.max(press, through); m++) {
        const [open, close] = [month(start, m), month(start, m + 1)];
        const held = new Set(
          [...days].filter(([d]) => d >= open && d < close).map(([, p]) => p),
        );
        if (held.size > 1) refused = true;
        const own = hire.published
          .filter((p) => p.from <= open && p.at <= press)
          .sort((a, b) => a.from - b.from || a.at - b.at)
          .at(-1);
        for (let d = open; d < Math.min(close, through); d += DAY)
          if (d >= from && !plan.has(d))
            plan.set(d, held.size ? [...held][0]! : own!.prices.day!);
      }
      try {
        hire.pressAll(press);
        assert.ok(!refused, `not refused: ${JSON.stringify(said)}`);
      } catch (error) {
        if (!/^billing\.movedAcrossPrices/u.test((error as Error).message))
          throw error;
        assert.ok(refused, `refused without need: ${JSON.stringify(said)}`);
        seen.refused++;
        // The way out it names: the start that was billed last.
        if (early === 'handOver') break;
        start = was;
        move(hire, start);
        continue;
      }
      // Moved to an earlier day, a period may end before the last bill did:
      // its new days are billed when the next one ends.
      if (through > start && through > closed) {
        for (const [d, price] of plan) days.set(d, price);
        closed = through;
      }
      assert.equal(
        hire.billed,
        [...days.values()].reduce((a, b) => a + b, 0) * 100,
        `another price than its days: ${JSON.stringify(said)}`,
      );
      seen.same++;
    }
  }
  t.diagnostic(JSON.stringify(seen));
  assert.ok(seen.same > 1500 && seen.refused > 50, JSON.stringify(seen));
});

test('month by month, moved to an earlier day: pressed each week or once, the same sum', () => {
  for (const factor of [0.5, 2]) {
    const hire = new Hire(
      {
        prices: FOUR,
        schedule: 'days7',
        early: 'agreedStart',
        eachPeriod: true,
      },
      LONG,
      START,
      null,
    );
    weekly(hire, day('05-12'), day('06-08'));
    hire.startAt(day('04-24'));
    hire.pressAll(day('06-09'));
    hire.published.push({
      prices: Object.fromEntries(
        Object.entries(FOUR).map(([unit, price]) => [unit, price * factor]),
      ),
      from: day('06-10'),
      at: day('06-09'),
    });
    const once = hire.copy();
    once.pressAll(day('07-24') + HOUR);
    weekly(hire, day('06-12'), day('07-24'));
    assert.equal(hire.billed, once.billed, `at ${String(factor)} times`);
  }
});
