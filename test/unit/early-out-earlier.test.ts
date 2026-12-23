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
import { movedTermPins } from '../../packages/domain/src/billing/moved-start.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { Hire, planOf } from '../helpers/early-out.js';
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
      hire.pressAll(START + WEEK);
      hire.startAt(day('05-01'));
      for (let now = day('05-15'); now <= day('06-08'); now += WEEK)
        hire.pressAll(now);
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
  // Two months at 1,000.00 and one at 2,000.00.
  assert.deepEqual(sums, [400000, 400000]);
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

/** Numbers in [0, 1), the same on every run. */
function numbers(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
interface List {
  readonly price: number;
  readonly from: number;
  readonly at: number;
}
/** The k-th month from a start, its day clamped to the month's last. */
function month(start: number, k: number) {
  const first = new Date(start);
  const on = new Date(start);
  on.setUTCDate(1);
  on.setUTCMonth(first.getUTCMonth() + k);
  const last = new Date(
    Date.UTC(on.getUTCFullYear(), on.getUTCMonth() + 1, 0),
  ).getUTCDate();
  on.setUTCDate(Math.min(first.getUTCDate(), last));
  return on.valueOf();
}
/**
 * The test's own truth for a price per day billed each week: every day by
 * itself. A month that holds billed days has their price, another the list
 * that applies when it opens; two prices in one month have no answer.
 */
class Days {
  /** The price each day was first billed at, by its opening. */
  private readonly billed = new Map<number, number>();
  constructor(private readonly lists: readonly List[]) {}
  /** Null when no one price is right for a month. */
  total(start: number, out: number, now: number, keep = false) {
    const through = start + Math.floor((now - start) / WEEK) * WEEK;
    let sum = 0;
    const seen: [number, number][] = [];
    for (let k = 0; month(start, k) < now; k++) {
      const [from, to] = [month(start, k), month(start, k + 1)];
      const held = new Set<number>();
      for (let d = from; d < to; d += DAY)
        if (this.billed.has(d)) held.add(this.billed.get(d)!);
      if (held.size > 1) return null;
      const [applies] = this.lists
        .filter((l) => l.from <= from && l.at <= now)
        .sort((a, b) => b.from - a.from || b.at - a.at);
      const price = [...held][0] ?? applies!.price;
      for (let d = from; d < to && d < through; d += DAY) {
        seen.push([d, price]);
        if (d >= Math.max(start, out)) sum += price * 100;
      }
    }
    if (keep)
      for (const [d, price] of seen)
        if (!this.billed.has(d)) this.billed.set(d, price);
    return { sum, through };
  }
}

test('at random: starts moved to other days, prices that apply from any day between the bills: every bill is what each day costs on its own, and one press comes to the same sum', (t) => {
  const next = numbers(59);
  const days = (from: number, to: number) =>
    from + Math.floor(next() * (to - from + 1));
  const seen = { bills: 0, refused: 0, same: 0, kept: 0 };
  for (let k = 0; k < 400; k++) {
    const [early, by] = RULES[k % RULES.length]!;
    let start = START;
    const hire = make(early, by, start);
    const lists: List[] = [{ price: 100, from: 0, at: 0 }];
    const truth = new Days(lists);
    const said: unknown[] = [early];
    let now = START + days(8, 45) * DAY + HOUR,
      reached = 0;
    /** Whether the hire could be billed at this start. */
    const press = () => {
      const out = by === 'handOver' ? start : hire.out;
      const words = JSON.stringify([k, ...said, (now - START) / DAY]);
      const expected = truth.total(start, out, now);
      try {
        hire.pressAll(now);
      } catch (error) {
        const { message } = error as Error;
        assert.match(message, /^billing\.movedAcrossPrices: /u, words);
        assert.equal(expected, null, `refused for nothing: ${words}`);
        seen.refused++;
        return false;
      }
      assert.ok(
        expected,
        `two prices in one month, and one was used: ${words}`,
      );
      truth.total(start, out, now, true);
      if (expected.through >= reached) {
        reached = expected.through;
        assert.equal(hire.billed, expected.sum, words);
        seen.bills++;
      }
      return true;
    };
    press();
    for (let step = 0; step < 3; step++) {
      if (next() < 0.8) {
        const list = {
          price: 50 + 10 * days(0, 20),
          from: now - HOUR + days(-6, 30) * DAY,
          at: now,
        };
        lists.push(list);
        said.push([list.price, (list.from - START) / DAY]);
        hire.published.push({ ...list, prices: { day: list.price } });
      }
      const before = start;
      const moved = next() < 0.75 ? -days(1, 12) : days(1, 4);
      start = Math.min(start + moved * DAY, START);
      said.push((start - before) / DAY);
      move(hire, by, start);
      now += days(0, 24) * DAY;
      if (!press()) {
        // The way out: the start put back.
        start = before;
        move(hire, by, start);
        assert.ok(press(), `no way out: ${JSON.stringify([k, ...said])}`);
      }
    }
    now += 20 * DAY;
    assert.ok(press());
    const once = make(early, by, start);
    once.published.push(
      ...lists.slice(1).map((l) => ({ ...l, prices: { day: l.price } })),
    );
    once.pressAll(now);
    const fresh = new Days(lists).total(start, once.out, now)!;
    assert.equal(once.billed, fresh.sum, JSON.stringify(said));
    if (once.billed === hire.billed) seen.same++;
    else seen.kept++;
  }
  t.diagnostic(JSON.stringify(seen));
  assert.ok(seen.bills > 900 && seen.refused > 20 && seen.same > 100);
});

test('a fee charged once at the start and a month never billed open at the same moment: the fee keeps its price, and two different prices are refused', () => {
  const { plan: base } = planOf({
    prices: { day: 100 },
    schedule: 'days7',
    early: 'agreedStart',
  });
  const fee = {
    id: 'delivery',
    kind: 'fixed' as const,
    base: 'enrollment' as const,
    stage: 'afterCapBeforeTax' as const,
    taxClassification: 'standard',
    amount: 'price',
    occurrence: { kind: 'oneOff' as const, at: 'serviceStart' as const },
  };
  const june = make('agreedStart', 'agreed', day('06-04'));
  june.pressAll(day('06-12'));
  const billedFrom = [
    {
      at: new Date(day('06-04')).toISOString(),
      through: new Date(day('06-11')).toISOString(),
    },
  ];
  const pinsOf = (lists: readonly List[], withFee: boolean) => {
    june.published.splice(1);
    for (const l of lists)
      june.published.push({ ...l, prices: { day: l.price } });
    june.startAt(START);
    const { evidence } = june.review(day('06-15'));
    evidence.termPins = [...june.coverage.termPins];
    const { plan } = compileRatePlan({
      ...base,
      components: withFee ? [...base.components, fee] : base.components,
    });
    return movedTermPins(plan, evidence, billedFrom).find(
      (pin) => Date.parse(pin.opening) === START,
    )?.version;
  };
  const other = { price: 150, from: day('04-01'), at: day('06-13') };
  const same = { ...other, price: 100 };
  assert.equal(pinsOf([other], false), undefined, 'the month chooses its own');
  assert.equal(pinsOf([same], true), 'v0', 'the fee keeps what it was billed');
  assert.throws(() => pinsOf([other], true), {
    message: /^billing\.movedAcrossPrices: /u,
  });
});
