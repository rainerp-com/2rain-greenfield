/**
 * EARLY-OUT-1, review round 1, pure and at random: time that is billed is never
 * priced again, however often the start of a hire moves: a hand-over corrected
 * under a rule that charges from it, or the agreed start edited under any rule.
 * One price, month by month and one stretch; bills issued, credited, drafted
 * and voided; price lists published in between. And where no start moved, what
 * is billed and stored is byte for byte what it was without the carried prices.
 *
 * Hires are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { EarlyStart } from '../../packages/customization/src/index.js';
import { Hire } from '../helpers/early-out.js';
import { at, DAY, FOUR, HOUR, type Prices } from '../helpers/rate-start.js';

const START = at('2026-05-04T09:00');
const MIN = 60_000;
const NEGATIVE = 'billing.negativeDifference';
const KINDS: readonly (readonly [string, Prices, boolean])[] = [
  ['one price', { day: 100 }, false],
  ['one hourly price', { hour: 25 }, false],
  ['month by month', FOUR, true],
  ['one stretch', FOUR, false],
];
const times = (prices: Prices, factor: number) =>
  Object.fromEntries(
    Object.entries(prices).map(([unit, price]) => [unit, price * factor]),
  ) as Prices;
/** Numbers in [0, 1), the same on every run. */
function numbers(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
/** Moves the one start of a hire: its hand-over, or its agreed start. */
function move(hire: Hire, by: 'handOver' | 'agreed', start: number) {
  if (by === 'handOver') hire.correct({ out: start });
  else hire.startAt(start);
}

for (const [kind, prices, eachPeriod] of KINDS)
  test(`${kind}: a start moved a second time, further or back, asks nothing more for billed time`, () => {
    // Charged from the hand-over, the agreed start is the start when the unit
    // went out on time, so an ordinary edit of it moves that rule too.
    for (const [early, by] of [
      ['handOver', 'handOver'],
      ['handOver', 'agreed'],
      ['agreedStart', 'agreed'],
      ['ask', 'agreed'],
    ] as const)
      for (const [first, second, third] of [
        [-60, -70, -80],
        [-60, -70, -60],
        [0, -60, -120],
        [0, 30, -30],
        [-60, -3 * 1440, -60],
      ] as const) {
        const out = by === 'handOver' ? START + first * MIN : START;
        const hire = new Hire(
          { prices, schedule: 'days28', early, eachPeriod },
          {
            start: by === 'handOver' ? START : START + Math.min(first, 0) * MIN,
            end: START + 200 * DAY,
          },
          out,
          null,
        );
        hire.pressAll(START + 29 * DAY);
        // Under "ask" a unit may not go out before the agreed start.
        const moved = (minutes: number) =>
          move(
            hire,
            by,
            START + (early === 'ask' ? Math.min(minutes, 0) : minutes) * MIN,
          );
        moved(second);
        hire.pressAll(START + 57 * DAY);
        const now = START + 58 * DAY;
        hire.published.push({ prices: times(prices, 2), from: 0, at: now });
        moved(third);
        const before = hire.billed;
        try {
          hire.pressAll(now + HOUR);
        } catch (error) {
          assert.equal((error as Error).message, NEGATIVE);
        }
        const through = Math.max(
          ...hire.live.map((line) => Date.parse(line.periodEnd)),
        );
        const whole = new Hire(
          { prices, schedule: 'end', early, eachPeriod },
          hire.agreed,
          hire.out,
          through,
        );
        whole.pressAll(through + HOUR);
        assert.ok(
          hire.billed <= Math.max(before, whole.billed),
          `billed time was priced again: ${String(hire.billed)} for ${String(whole.billed)}, ${JSON.stringify([early, by, first, second, third])}`,
        );
      }
  });

test('two and three moves at random, some of days, bills issued, credited, drafted and voided: billed time keeps its prices', (t) => {
  const next = numbers(23);
  const pick = <T>(from: readonly T[]) =>
    from[Math.floor(next() * from.length)]!;
  const seen = new Map<string, number>();
  const count = (key: string) => seen.set(key, (seen.get(key) ?? 0) + 1);
  for (let k = 0; k < 600; k++) {
    const [kind, prices, eachPeriod] = pick(KINDS);
    const early = pick<EarlyStart>(['handOver', 'agreedStart', 'ask']);
    const by = early === 'handOver' ? early : 'agreed';
    // An agreed start moves before the unit goes out, days late.
    const shift = () => {
      const size = pick([10 * MIN, HOUR, 26 * HOUR, 5 * DAY, 10 * DAY]);
      return Math.round((next() * 2 - 1) * (size / MIN)) * MIN;
    };
    const first = START + (by === 'handOver' ? Math.min(shift(), -MIN) : 0);
    const out = by === 'handOver' ? first : START + 10 * DAY;
    const hire = new Hire(
      {
        prices,
        schedule: pick(['days7', 'days28', 'month'] as const),
        early,
        eachPeriod,
      },
      { start: START, end: START + 300 * DAY },
      out,
      null,
    );
    let now = START + (12 + next() * 50) * DAY;
    hire.pressAll(now);
    const moves = 2 + Math.floor(next() * 2);
    const said = [kind, early, hire.rule.schedule, out - START];
    const stood = new Set([by === 'handOver' ? out : START]);
    for (let m = 1; m < moves; m++) {
      const to = START + (by === 'handOver' ? Math.min(shift(), 0) : shift());
      said.push((to - START) / HOUR);
      stood.add(to);
      move(hire, by, to);
      now += (5 + next() * 30) * DAY;
      try {
        // A draft goes stale with the next move and is made again.
        if (next() < 0.3) hire.press(now, false);
        else hire.pressAll(now);
      } catch (error) {
        assert.equal((error as Error).message, NEGATIVE, said.join());
      }
    }
    const issued = [
      ...new Set(hire.live.filter((l) => l.issued).map((l) => l.documentId)),
    ];
    if (!issued.length) continue;
    // All the bills are void, all but the first, or none.
    const voided = pick(['none', 'none', 'later', 'all'] as const);
    if (voided === 'all') hire.void();
    if (voided === 'later') for (const id of issued.slice(1)) hire.void(id);
    const standing = hire.live.filter((l) => l.issued);
    const through = standing.length
      ? Math.max(...standing.map((l) => Date.parse(l.periodEnd)))
      : START + 12 * DAY;
    now += DAY;
    hire.published.push({ prices: times(prices, 2), from: 0, at: now });
    const last =
      START +
      (by === 'handOver' ? Math.min(shift(), -MIN) : shift() || 7 * MIN);
    said.push((last - START) / HOUR);
    if (by === 'handOver') hire.correct({ out: last, back: through });
    else {
      hire.startAt(last);
      hire.correct({ back: through });
    }
    /** The hire as it now is, billed once at one price list. */
    const once = (list: Prices) => {
      const whole = new Hire(
        { prices: list, schedule: 'end', early, eachPeriod },
        hire.agreed,
        hire.out,
        through,
      );
      whole.pressAll(now + HOUR);
      return whole.billed;
    };
    const before = hire.billed;
    count(voided);
    const words = `${said.join()}, ${voided}`;
    try {
      hire.pressAll(now + HOUR);
    } catch (error) {
      assert.equal((error as Error).message, NEGATIVE, words);
      assert.ok(before > once(prices), `a credit nobody needs: ${words}`);
      count('credit');
      continue;
    }
    // Priced from the very moment it once was, a voided bill's prices stand:
    // a start put back, or one stretch, which opens when the unit goes out.
    if (
      voided === 'all' &&
      (stood.has(last) || (kind === 'one stretch' && by === 'agreed'))
    )
      count('back');
    else if (voided === 'all')
      assert.equal(hire.billed, once(times(prices, 2)), `not anew: ${words}`);
    else
      assert.equal(
        hire.billed,
        once(prices),
        `priced again: ${words} ${JSON.stringify([before, once(times(prices, 2)), through, hire.agreed, hire.live.map((l) => [l.cents, l.periodStart, l.periodEnd, l.fence.agreedAt])])}`,
      );
    if (hire.billed > before) count('more');
  }
  t.diagnostic(JSON.stringify([...seen]));
  assert.ok((seen.get('later') ?? 0) > 100 && (seen.get('more') ?? 0) > 100);
});

test('a price list each month and starts moved by hours: every month keeps the price it was first billed at', (t) => {
  // The test's own model of a daily price: months counted from the start, each
  // at the price of the first bill that charged it, else the newest list.
  const next = numbers(31);
  const month = (start: number, k: number) => {
    const day = new Date(start + 0);
    day.setUTCMonth(day.getUTCMonth() + k);
    return day.valueOf();
  };
  let repriced = 0;
  for (let k = 0; k < 150; k++) {
    const early = next() < 0.5 ? 'handOver' : 'agreedStart';
    const by = early === 'handOver' ? early : 'agreed';
    const offset = () => -Math.ceil(next() * 11 * 60) * MIN;
    let start = START + offset();
    const hire = new Hire(
      { prices: { day: 100 }, schedule: 'days28', early },
      {
        start: by === 'handOver' ? START : start,
        end: START + 300 * DAY,
      },
      by === 'handOver' ? start : START,
      null,
    );
    const priceOf = new Map<number, number>();
    let list = 100;
    const press = (now: number) => {
      const through = START + Math.floor((now - START) / (28 * DAY)) * 28 * DAY;
      for (let m = 0; month(start, m) < through - DAY; m++)
        if (!priceOf.has(m)) priceOf.set(m, list);
      hire.pressAll(now);
      let expected = 0;
      for (let d = 0; d < Math.round((through - START) / DAY); d++) {
        let m = 0;
        while (month(start, m + 1) <= start + d * DAY) m++;
        expected += 100 * priceOf.get(m)!;
      }
      assert.equal(
        hire.billed,
        expected,
        `a month changed its price: ${JSON.stringify([early, [...priceOf], start - START])}`,
      );
    };
    for (let bill = 1; bill <= 4; bill++) {
      const now = START + bill * 28 * DAY + 13 * HOUR;
      press(now);
      list = 100 + Math.ceil(next() * 20) * 10;
      hire.published.push({
        prices: { day: list },
        from: 0,
        at: now + HOUR,
      });
      if (next() < 0.8) {
        start = START + offset();
        move(hire, by, start);
        press(now + 2 * HOUR);
        repriced++;
      }
    }
  }
  t.diagnostic(`${String(repriced)} moves`);
});

test('days billed at two prices in one pricing month: refused with a way out that works, never guessed', () => {
  const make = () => {
    const hire = new Hire(
      { prices: { day: 100 }, schedule: 'days28', early: 'agreedStart' },
      { start: START, end: START + 300 * DAY },
      START,
      null,
    );
    hire.pressAll(START + 29 * DAY);
    hire.published.push({
      prices: { day: 200 },
      from: 0,
      at: START + 30 * DAY,
    });
    hire.pressAll(START + 57 * DAY);
    assert.equal(hire.billed, (31 * 100 + 25 * 200) * 100);
    hire.startAt(START - 10 * DAY);
    return hire;
  };
  const hire = make();
  assert.throws(() => hire.pressAll(START + 58 * DAY), {
    message:
      /^billing\.movedAcrossPrices: Its start was moved, .*Put the start back to 4 May, 09:00, or void the invoices for those days/u,
  });
  hire.startAt(START);
  hire.pressAll(START + 58 * DAY);
  assert.equal(hire.billed, 810000);
  const voided = make();
  voided.void();
  voided.pressAll(START + 58 * DAY);
  assert.ok(voided.billed > 0);
});

test('where no start moved, the carried prices change no byte, identity or amount', (t) => {
  const next = numbers(41);
  const pick = <T>(from: readonly T[]) =>
    from[Math.floor(next() * from.length)]!;
  /** What is stored, with its random identities named by their order. */
  const stored = (hire: Hire) => {
    const names = new Map<string, string>();
    return JSON.stringify(hire.coverage).replace(
      /[0-9a-f]{8}-[0-9a-f-]{27}/gu,
      (id) => {
        if (!names.has(id)) names.set(id, `id${String(names.size)}`);
        return names.get(id)!;
      },
    );
  };
  let lines = 0;
  for (let k = 0; k < 300; k++) {
    const [, prices, eachPeriod] = pick(KINDS);
    const early = pick<EarlyStart>(['handOver', 'agreedStart', 'ask']);
    const schedule = pick(['days7', 'days28', 'month', 'end'] as const);
    const late = pick(
      early === 'ask' ? [0, HOUR, 9 * DAY] : [-HOUR, 0, 2 * DAY],
    );
    const pair = [true, false].map(
      (carries) =>
        new Hire(
          { prices, schedule, early, eachPeriod },
          { start: START, end: START + 200 * DAY },
          START + late,
          null,
          '1',
          carries,
        ),
    );
    let now = START;
    for (let step = 0; step < 6; step++) {
      now += (3 + next() * 25) * DAY;
      const what = next(),
        at = Math.floor(now),
        issue = next() < 0.7,
        factor = 1 + Math.ceil(next() * 4) / 2;
      const documents = pair[0]!.live.map((l) => l.documentId);
      const which = Math.floor(next() * documents.length);
      const said = pair.map((hire) => {
        if (what < 0.2)
          hire.published.push({ prices: times(prices, factor), from: 0, at });
        else if (what < 0.35 && documents.length)
          hire.void(hire.live[which]!.documentId);
        else if (what < 0.45) hire.correct({ back: at });
        try {
          return JSON.stringify(
            hire.press(at, issue)?.lines.map((l) => [l.occurrence, l.cents]),
          );
        } catch (error) {
          return (error as Error).message;
        }
      });
      assert.equal(said[0], said[1]);
    }
    const [carried, before] = pair.map(stored);
    assert.equal(carried, before);
    // Only a first line that begins after the start (a week it was not out
    // yet) cannot say the start by its own date, so it names it.
    const [line] = pair[0]!.coverage.lines;
    assert.equal(
      carried!.includes('agreedAt'),
      early !== 'handOver' && !!line && Date.parse(line.periodStart) !== START,
      'a line stores something new',
    );
    lines += pair[0]!.coverage.lines.length;
  }
  assert.ok(lines > 500, String(lines));
  t.diagnostic(`${String(lines)} lines`);
});
