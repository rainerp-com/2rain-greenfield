/**
 * PRICE-DAYS-1 (the owner, 25 December 2026): a share of a longer price counts
 * started days, and a price per month alone goes by the days of the calendar
 * month. Pure. Every amount is compared with this file's own count of days,
 * and what an earlier rule billed is replayed from bytes the program before
 * this change wrote (test/fixtures/price-days/quotes-before.json).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  BILLING_STARTED_DAYS_SURFACE_READER,
  BillingPlanSchema,
  billingReleaseTerms,
  newPlanShareProblem,
} from '../../packages/canonical-model/src/billing.js';
import { otherFormLines } from '../../packages/canonical-model/src/billing-charge-set.js';
import { shareChargeWords } from '../../packages/customization/src/rate-price-words.js';
import {
  quoteBillingCycle,
  replayBillingQuote,
  type BillingQuote,
} from '../../packages/domain/src/billing/quote.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { owedThrough } from '../../packages/domain/src/billing/running-total.js';
import {
  DAY,
  HOUR,
  at,
  atOnce,
  inPieces,
  instantOf,
  planFor,
  review,
  sum,
  total,
  wallOf,
  type Terms,
  type Use,
} from '../helpers/rate-start.js';

const MONTH = { month: 930 } as const;
/** Week 350.00 and 28 days 980.00, one week at least, a part by its days. */
const WEEKS = { week: 350, fourWeek: 980 } as const;
const PARTS: Terms = {
  time: {
    combination: { rule: 'ladder', capAtNextTier: false },
    partial: { week: 'prorate' },
    partialBy: 'startedDays',
  },
};
const hire = (from: string, to: string, more: Partial<Use> = {}): Use => ({
  prices: MONTH,
  agreed: at(from),
  out: at(from),
  back: at(to),
  ...more,
});
const days = (length: number, terms = PARTS): Use => {
  const out = at('2027-06-01T09:00');
  return {
    prices: WEEKS,
    agreed: out,
    out,
    back: out + length * DAY,
    terms,
  };
};
/** `live`: the days of the lines that stand, as local dates. */
const words = (
  quote: BillingQuote,
  before = '0',
  live: readonly (readonly [string, string])[] = [],
) =>
  shareChargeWords(quote.timeShares ?? [], {
    before,
    now: quote.lines[0]!.differenceCents,
    live: live.map(([from, to]) => [at(`${from}T00:00`), at(`${to}T00:00`)]),
  });

test('S10: a share of a week goes by started days, never by the time used', () => {
  for (const [length, cents] of [
    [3, 15000],
    [8, 40000],
    [8 + 1 / 1440, 45000],
    [8.5, 45000],
    [9, 45000],
    [27.5, 98000],
    [28, 98000],
    [30, 108000],
  ] as const)
    assert.equal(total(days(length)), cents, `${String(length)} days`);
  assert.equal(
    words(atOnce(days(8.5))),
    'June 1 to 9: 9 days: weekly rate 350.00 + 2 of 7 days of 350.00 = 450.00.',
  );
});

test('S10: 8 days and 12 hours cost what 9 days cost, whichever way prices add up', () => {
  const shares: readonly Terms['time'][] = [
    PARTS.time,
    { combination: { rule: 'prorate' }, partialBy: 'startedDays' },
    { partial: { week: 'prorate' }, partialBy: 'startedDays' },
    { partialTime: 'prorateShortestTail', partialBy: 'startedDays' },
  ];
  for (const time of shares)
    for (let whole = 1; whole < 65; whole += 1)
      for (const part of [1 / 86_400_000, 0.5, 0.99])
        assert.equal(
          total(days(whole - 1 + part, { time: time! })),
          total(days(whole, { time: time! })),
          `${JSON.stringify(time)} ${String(whole)}`,
        );
});

test('S10: a day of 23 or 25 hours when the clocks change is one day', () => {
  for (const from of ['2027-03-10T09:00', '2027-11-03T09:00']) {
    const out = at(from);
    const back = instantOf(wallOf(out) + 9 * DAY);
    assert.notEqual(back - out, 9 * DAY, 'the clocks do not change here');
    const use = { ...days(0), agreed: out, out, back };
    assert.equal(total(use), 45000);
    assert.equal(total({ ...use, back: back + 60_000 }), 50000);
  }
});

test('an hour price beside a week keeps hours, and only the share is rounded up', () => {
  const use = (length: number): Use => ({
    ...days(length, {
      time: { partial: { week: 'prorate' }, partialBy: 'startedDays' },
    }),
    prices: { hour: 5, week: 350 },
  });
  // A share of a week is 50.00 for each started day, ten hours are 50.00.
  assert.equal(total(use(3 / 24)), 1500);
  assert.equal(total(use(2 + 3 / 24)), 11500);
  assert.equal(total(use(8.5)), 45000);
});

test('S11: 930.00 a month by the calendar: June 620.00, July 930.00', () => {
  for (const [from, to, bills] of [
    ['2027-06-11T00:00', '2027-08-01T00:00', [62000, 93000]],
    ['2027-07-05T00:00', '2027-07-15T00:00', [30000]],
    ['2027-07-05T09:00', '2027-07-14T17:00', [30000]],
    ['2027-02-01T00:00', '2027-03-01T00:00', [93000]],
    ['2028-02-01T00:00', '2028-03-01T00:00', [93000]],
    ['2027-02-15T00:00', '2027-03-01T00:00', [46500]],
    ['2028-02-15T00:00', '2028-03-01T00:00', [48103]],
    ['2027-12-17T00:00', '2028-01-11T00:00', [45000, 30000]],
  ] as const) {
    const use = hire(from, to);
    assert.deepEqual(
      inPieces({ ...use, schedule: 'calendarMonth' }).map(Number),
      bills,
      `${from} to ${to}`,
    );
    assert.equal(total(use), sum(bills.map(BigInt)), 'one bill at the end');
  }
  const whole = atOnce(hire('2027-06-11T00:00', '2027-08-01T00:00'));
  assert.equal(
    words(whole),
    'June 11 to 30: 20 of 30 days of 930.00 = 620.00; July 1 to 31: 31 of 31 days of 930.00 = 930.00.',
  );
  assert.equal(
    words(whole, '62000', [['2027-06-11', '2027-07-01']]),
    'July 1 to 31: 31 of 31 days of 930.00 = 930.00.',
  );
  assert.equal(
    words(whole, '10000', [['2027-06-11', '2027-06-14']]),
    'June 11 to 30: 20 of 30 days of 930.00 = 620.00; July 1 to 31: 31 of 31 days of 930.00 = 930.00. 100.00 is billed already.',
  );
});

test('a month voided and billed again names its own days', () => {
  for (const out of ['2027-01-01T00:00', '2027-01-01T17:00']) {
    const quote = atOnce(hire(out, '2027-04-01T00:00'));
    const january = ['2027-01-01', '2027-02-01'] as const,
      february = ['2027-02-01', '2027-03-01'] as const,
      march = ['2027-03-01', '2027-04-01'] as const;
    // Two months of the same price: the sum alone does not say which.
    assert.equal(
      words(quote, '186000', [january, march]),
      'February 1 to 28: 28 of 28 days of 930.00 = 930.00.',
    );
    assert.equal(
      words(quote, '186000', [january, february]),
      'March 1 to 31: 31 of 31 days of 930.00 = 930.00.',
    );
    // The first and the last are open: two stretches are not one, so all of it.
    assert.equal(
      words(quote, '93000', [february]),
      'January 1 to 31: 31 of 31 days of 930.00 = 930.00; February 1 to 28: 28 of 28 days of 930.00 = 930.00; March 1 to 31: 31 of 31 days of 930.00 = 930.00. 930.00 is billed already.',
    );
    // The sum of one month, for other days than a month's.
    assert.match(
      words(quote, '93000', [['2027-01-15', '2027-02-15']])!,
      /^January 1 .* 930\.00 is billed already\.$/u,
    );
  }
});

test('a long price charged whole is told as a whole one, never as a share', () => {
  const cheapest = { partial: { week: 'prorate' }, partialBy: 'startedDays' };
  for (const time of [
    cheapest,
    { ...cheapest, combination: { rule: 'ladder', capAtNextTier: true } },
  ]) {
    const quote = atOnce(days(27, { time }));
    assert.equal(quote.lines[0]!.entitlementCents, '98000');
    assert.equal(
      words(quote),
      'June 1 to 27: 27 days: 4-week rate 980.00 = 980.00.',
    );
  }
  // A month beside a week is no month of the calendar: 25 days, charged whole.
  const month = atOnce({
    ...days(25, { time: cheapest }),
    prices: { week: 350, month: 930 },
  });
  assert.equal(
    words(month),
    'June 1 to 25: 25 days: monthly rate 930.00 = 930.00.',
  );
});

/** The test's own count: a day begins at the clock time of the hand-over and
 * belongs to the month it begins in. */
function counted(price: number, out: number, back: number) {
  const months = new Map<string, [number, number]>();
  for (let k = 0; ; k += 1) {
    const local = wallOf(out) + k * DAY;
    if (k && instantOf(local) >= back) break;
    const date = new Date(local);
    const key = date.toISOString().slice(0, 7);
    const of = new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
    ).getUTCDate();
    months.set(key, [(months.get(key)?.[0] ?? 0) + 1, of]);
  }
  // Exact until the end: over the product of all lengths a month can have.
  const all = 28n * 29n * 30n * 31n;
  const parts = [...months.values()].reduce(
    (so, [n, of]) => so + (BigInt(price) * 100n * BigInt(n) * all) / BigInt(of),
    0n,
  );
  return Number((2n * parts + all) / (2n * all));
}

test('nothing twice and nothing left out: any hire, any rhythm, a late hand-over', () => {
  let seed = 20261225;
  const random = (below: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % below;
  };
  for (let k = 0; k < 120; k += 1) {
    const agreed = at('2027-01-01T00:00') + random(400 * 24) * HOUR;
    const out = agreed + random(40 * 24) * HOUR;
    const back = out + (1 + random(120 * 24)) * HOUR;
    const use = { prices: { month: 1000 }, agreed, out, back };
    const want = counted(1000, out, back);
    const label = `${new Date(out).toISOString()} to ${new Date(back).toISOString()}`;
    assert.equal(total(use), want, label);
    for (const schedule of ['calendarMonth', 'days28', 'month'] as const)
      assert.equal(sum(inPieces({ ...use, schedule })), want, label);
  }
});

test('a stop corrected from 14 to 12 July takes back two days of July', () => {
  const first = hire('2027-06-11T09:00', '2027-07-14T09:00');
  const quote = atOnce(first);
  assert.equal(quote.lines[0]!.entitlementCents, String(62000 + 39000));
  const again = review(
    { ...first, back: at('2027-07-12T09:00') },
    first.back + DAY,
    {
      cents: 101000n,
      occurrence: quote.lines[0]!.occurrence,
      periodStart: new Date(at('2027-06-11T09:00')).toISOString(),
      pins: quote.terms,
    },
  );
  assert.ok(again.status === 'due');
  assert.equal(again.quote.lines[0]!.differenceCents, '-6000');
});

test('stopped days are not charged, and each month still counts its own', () => {
  const use = hire('2027-06-11T00:00', '2027-08-01T00:00', {
    pauses: [[at('2027-07-01T00:00'), at('2027-07-06T00:00')]],
  });
  const quote = atOnce(use);
  assert.equal(quote.lines[0]!.entitlementCents, String(62000 + 78000));
  assert.match(
    words(quote)!,
    /; July 6 to 31: 26 of 31 days of 930\.00 = 780\.00\.$/u,
  );
});

test('income by day: each day of July is 930.00 / 31, and the days add up to the bill', () => {
  const use = hire('2027-06-11T00:00', '2027-08-01T00:00');
  const quote = atOnce(use);
  const line = quote.lines[0]!;
  const owed = owedThrough(quote.inputs.plan, quote.inputs.evidence);
  const through = (local: string) =>
    Number(owed(line.componentId, line.occurrence, at(local)));
  for (let day = 1; day <= 31; day += 1) {
    const text = String(day).padStart(2, '0');
    const next =
      day === 31 ? '2027-08-01' : `2027-07-${String(day + 1).padStart(2, '0')}`;
    assert.equal(
      through(`${next}T00:00`) - through(`2027-07-${text}T00:00`),
      3000,
    );
  }
  assert.equal(through('2027-08-01T00:00'), 155000);
});

test('two units with their own days, and new prices from the next month on', () => {
  const use = hire('2027-06-11T09:00', '2027-08-01T09:00');
  const base = atOnce(use).inputs;
  const evidence = structuredClone(base.evidence);
  const second = structuredClone(evidence.bands[0]!);
  second.id = 'c';
  second.intervals[0]!.id = 'leg-c';
  // Out at another time of day: its own 24 hours, 51 days and an hour less.
  second.intervals[0]!.start = new Date(at('2027-06-21T14:00')).toISOString();
  second.intervals[0]!.end = new Date(at('2027-08-01T14:00')).toISOString();
  evidence.bands.push(second);
  evidence.serviceEnd = second.intervals[0]!.end;
  delete evidence.termPins;
  const quote = quoteBillingCycle(base.plan, evidence, evidence.serviceEnd);
  assert.deepEqual(
    quote.lines.map((l) => l.entitlementCents),
    ['155000', String(31000 + 93000)],
  );
  replayBillingQuote(quote);
  assert.equal(
    total({
      ...use,
      repriced: { at: at('2027-06-20T00:00'), prices: { month: 1240 } },
    }),
    62000 + 124000,
  );
});

/** 930.00 a month with 200 hours, 5.00 for each hour over. */
const metered = (
  basis: 'perBilledPeriod' | 'perPricingWindow',
  use: Use,
  hours: readonly (readonly [string, number])[],
  through = use.back,
) => {
  const { evidence } = atOnce({
    ...use,
    back: Math.max(through, use.back),
  }).inputs;
  const drafted = planFor(MONTH, 'end').plan;
  const { plan, digest } = compileRatePlan({
    ...drafted,
    slots: [
      ...drafted.slots,
      { id: 'hours', kind: 'quantity', unit: 'h', scale: 0 },
      { id: 'over', kind: 'money', currency: 'CAD', scale: 2 },
    ],
    components: [
      ...drafted.components,
      {
        id: 'machine',
        kind: 'meter',
        stage: 'afterCapBeforeTax',
        taxClassification: 'standard',
        streamId: 'm',
        unit: 'h',
        overageRate: 'over',
        allowanceBasis:
          basis === 'perBilledPeriod'
            ? {
                kind: basis,
                timeComponent: 'time_rates',
                quantities: { month: 'hours' },
              }
            : { kind: basis, quantity: 'hours' },
      },
    ],
  });
  delete evidence.termPins;
  const quote = quoteBillingCycle(
    plan,
    {
      ...evidence,
      tables: evidence.tables.map((t) => ({
        ...t,
        planDigest: digest,
        values: { ...t.values, hours: '200', over: '5' },
      })),
      usage: hours.map(([when, quantity], k) => ({
        id: `u${String(k)}`,
        revision: '1',
        streamId: 'm',
        unit: 'h',
        at: new Date(at(when)).toISOString(),
        quantity: String(quantity),
      })),
    },
    new Date(through).toISOString(),
  );
  replayBillingQuote(quote);
  return quote.lines
    .filter((line) => line.componentId === 'machine')
    .map((line) => Number(line.entitlementCents));
};

test('the hours of a charged day count in the month whose rent holds that day', () => {
  const out = hire('2027-06-11T17:00', '2027-07-01T16:00');
  const used = [
    ['2027-06-20T10:00', 100],
    ['2027-07-01T10:00', 8],
  ] as const;
  for (const basis of ['perBilledPeriod', 'perPricingWindow'] as const) {
    // 20 days of June include 133.33 hours; 108 are used until 1 July.
    assert.equal(total(out), 62000);
    assert.deepEqual(metered(basis, out, used), [0], basis);
    // 141 of them are 7.67 too many: 38.33, once, in June.
    assert.deepEqual(
      metered(basis, out, [
        ['2027-06-20T10:00', 133],
        ['2027-07-01T10:00', 8],
      ]),
      [3833],
      basis,
    );
    // Nothing of June is settled at midnight, when its last day still runs.
    assert.deepEqual(
      metered(
        basis,
        { ...out, back: at('2027-07-20T17:00') },
        used,
        at('2027-07-01T00:00'),
      ),
      [],
      basis,
    );
    // Back on 10 July: 9 days of July include 58.06 hours.
    assert.deepEqual(
      metered(basis, hire('2027-06-11T17:00', '2027-07-10T09:00'), [
        ...used,
        ['2027-07-01T18:00', 60],
      ]),
      [0, 968],
      basis,
    );
  }
});

test('an earlier rule replays by bytes and to the cent', () => {
  const stored = JSON.parse(
    readFileSync('test/fixtures/price-days/quotes-before.json', 'utf8'),
  ) as {
    readonly name: string;
    readonly cents: string;
    readonly quote: BillingQuote;
  }[];
  assert.ok(stored.length >= 6);
  for (const { name, cents, quote } of stored) {
    const again = replayBillingQuote(quote);
    assert.equal(again.resultDigest, quote.resultDigest, name);
    assert.deepEqual(
      again.lines.map((l) => l.entitlementCents),
      [cents],
      name,
    );
    assert.equal(again.timeShares, undefined, name);
  }
});

test('the new values are declared: reader, digest, and what is billed keeps its form', () => {
  const now = planFor(MONTH, 'end'),
    before = planFor(MONTH, 'end', false, { before: true });
  assert.notEqual(now.digest, before.digest);
  assert.equal(
    billingReleaseTerms([now.plan]).floor,
    BILLING_STARTED_DAYS_SURFACE_READER,
  );
  assert.ok(
    billingReleaseTerms([before.plan]).floor <
      BILLING_STARTED_DAYS_SURFACE_READER,
  );
  const line = (startedDays?: true) => ({
    componentId: 'time_rates',
    released: false,
    fence: {
      recordId: 'r',
      revision: 1,
      cursor: '1',
      ...(startedDays && { startedDays }),
    },
  });
  assert.equal(otherFormLines([line()], now.plan).length, 1);
  assert.equal(otherFormLines([line(true)], now.plan).length, 0);
  assert.equal(otherFormLines([line(true)], before.plan).length, 1);
  assert.equal(otherFormLines([line()], before.plan).length, 0);
});

test('what is not said is refused in words, and only a new plan is asked', () => {
  const refused = (prices: Use['prices'], terms: Terms) => {
    try {
      planFor(prices, 'end', false, terms);
      return '';
    } catch (error) {
      return (error as Error).message;
    }
  };
  const share = { partial: { week: 'prorate' }, partialBy: 'startedDays' };
  for (const [prices, terms, reason] of [
    [
      WEEKS,
      { plan: { pricingWindow: 'fourWeek' }, time: share },
      /a day at each edge would count twice/u,
    ],
    [WEEKS, { time: { partialBy: 'startedDays' } }, /charges no such share/u],
    [
      { day: 90, week: 350 },
      { time: { ...share, partial: { day: 'prorate', week: 'prorate' } } },
      /has no share/u,
    ],
    [
      WEEKS,
      { plan: { pricingWindow: 'calendarMonth' } },
      /for a price per month alone/u,
    ],
    [
      MONTH,
      { before: true, plan: { pricingWindow: 'calendarMonth' } },
      /by its started days/u,
    ],
    [
      MONTH,
      { time: { minimumDuration: { period: 'week', count: 1 } } },
      /give a least amount instead/u,
    ],
  ] as const)
    assert.match(refused(prices, terms), reason);
  const asked = (prices: Use['prices'], terms: Terms = {}) =>
    newPlanShareProblem(
      BillingPlanSchema.parse(planFor(prices, 'end', false, terms).plan),
    );
  assert.equal(asked(MONTH), null);
  assert.equal(asked(WEEKS), null);
  assert.equal(asked(WEEKS, PARTS), null);
  assert.match(
    asked(MONTH, { before: true })!,
    /goes by the days of the calendar month/u,
  );
  assert.match(
    asked(WEEKS, { time: { partial: { week: 'prorate' } } })!,
    /counts started days/u,
  );
  const partOfADay = { time: { partial: { day: 'prorate' } } };
  assert.match(asked({ day: 90 }, partOfADay)!, /charged whole/u);
  // A share of an hour alone is no share of a longer price: as before.
  for (const time of [
    { partial: { hour: 'prorate' } },
    { partialTime: 'prorateShortestTail' },
    { combination: { rule: 'prorate' } },
  ]) {
    assert.equal(asked({ hour: 40 }, { time }), null);
    assert.equal(
      total({ ...days(2.5 / 24, { time }), prices: { hour: 40 } }),
      10000,
    );
  }
  // Beside an hour, a part of a day is still charged whole.
  assert.match(asked({ hour: 40, day: 90 }, partOfADay)!, /charged whole/u);
});
