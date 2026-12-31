/**
 * TIME-PRICE-1, pure: a price for a block of hours beside the other time prices,
 * against a search of the test's own that drops no way; and an amount that
 * repeats until a day, or until the first or the last thing is back. Every
 * figure is worked out by hand. No record type of ours is named.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILLING_BLOCK_CALCULATION,
  BILLING_BLOCK_SURFACE_READER,
  BILLING_RULES_CALCULATION,
  BillingPlanSchema,
  billingReleaseTerms,
  hasBillingBlockKeys,
} from '../../packages/canonical-model/src/billing.js';
import type { BillingQuoteEvidence } from '../../packages/canonical-model/src/billing-evidence.js';
import {
  planPriceWords,
  pricePlan,
  priceWords,
  timeChargeWords,
} from '../../packages/customization/src/index.js';
import { serviceEndedWords } from '../../packages/customization/src/service-ends.js';
import { reviewArrearsCharges } from '../../packages/domain/src/billing/arrears.js';
import { BillingCalendar } from '../../packages/domain/src/billing/calendar.js';
import {
  continuousMonths,
  priceCover,
  timeline,
} from '../../packages/domain/src/billing/cover.js';
import {
  replayBillingQuote,
  type BillingQuote,
} from '../../packages/domain/src/billing/quote.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import {
  at,
  atOnce,
  cheapest,
  DAY,
  HOUR,
  inPieces,
  planFor,
  sum,
  total,
  ZONE,
  type Prices,
} from '../helpers/rate-start.js';

const MINUTE = 60_000;
/** 30.00 an hour, 80.00 for 4 hours, 140.00 a day. */
const ROOM: Prices = { hour: 30, hourBlock: 80, day: 140 };
const from = at('2026-05-04T09:00');
const hired = (prices: Prices, hours: number, start = from) => ({
  prices,
  agreed: start,
  out: start,
  back: start + hours * HOUR,
});

test('30.00 an hour, 80.00 for 4 hours, 140.00 a day: the figures by hand', () => {
  for (const [hours, cents] of [
    [1, 3000],
    [2, 6000],
    [3, 8000],
    [4, 8000],
    // One minute into the fifth hour.
    [4 + 1 / 60, 11000],
    [5, 11000],
    [6, 14000],
    [8, 14000],
    [9, 14000],
    [24, 14000],
    [25, 17000],
    [27, 22000],
    [28, 22000],
    [30, 28000],
  ] as const)
    assert.equal(total(hired(ROOM, hours)), cents, `${String(hours)} hours`);
});

test('a block is used when it is cheaper than hours, over midnight too, and never when it is not', () => {
  // No price per day: 23:00 to 04:00 is one block and one hour.
  const night = hired({ hour: 30, hourBlock: 80 }, 5, at('2026-05-04T23:00'));
  assert.equal(total(night), 11000);
  // 4 hours at 15.00 cost less than the block.
  assert.equal(total(hired({ hour: 15, hourBlock: 80 }, 4)), 6000);
  // A block alone: each one that has started.
  assert.equal(total(hired({ hourBlock: 80 }, 4 + 1 / 60)), 16000);
  // Blocks that do not go into a day evenly, over more than one day: 10 hours
  // for 40.00, 100.00 a day. 28 hours are three blocks, not a day and one.
  assert.equal(
    total({
      ...hired({ hourBlock: 40, day: 100 }, 28),
      terms: { blockHours: 10 },
    }),
    12000,
  );
});

/** One price for the time from a start by the engine's own search. */
function priced(
  calendar: BillingCalendar,
  prices: Prices,
  blockHours: number,
  start: number,
  end: number,
  monthly?: number,
) {
  const span = [{ start, end }];
  const days = Math.ceil((end - start) / DAY) + 2;
  const budget = { remaining: 100_000 };
  const { price, blocks } = priceCover(
    timeline(calendar, 0, days, span),
    monthly ?? continuousMonths(calendar, days, span),
    {
      id: 'time',
      kind: 'time',
      base: 'serviceInterval',
      stage: 'beforeMinimum',
      taxClassification: 'standard',
      partialTime: 'wholeStarted',
      minimumScope: 'perEnrollment',
      blockHours,
      rates: Object.fromEntries(Object.keys(prices).map((u) => [u, u])),
    },
    Object.fromEntries(
      Object.entries(prices).map(([unit, price]) => [unit, String(price)]),
    ),
    budget,
  );
  const adds = blocks.reduce((all, b) => all + Number(b.price.cents()), 0);
  return {
    cents: Number(price.cents()),
    adds,
    steps: 100_000 - budget.remaining,
  };
}

test('random prices and times, to the cent, against a slow search that drops no way', (t) => {
  let seed = 20261231;
  const random = () => {
    seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
    return ((seed >>> 8) & 0x7fffff) / 0x800000;
  };
  const between = (low: number, high: number) => low + (high - low) * random();
  const money = (x: number) => Math.round(x * 100) / 100;
  let times = 0;
  for (let set = 0; set < 72; set++) {
    const blockHours = Math.floor(between(2, 24));
    const day = between(20, 300);
    const block = money((day * blockHours) / between(8, 30));
    const week = money(day * between(2, 7.5));
    // Half of them with a month that costs little more than a few blocks: the
    // months then follow each other over dates of different length.
    const month = money(
      set % 2 ? block * between(0.8, 12) : week * between(1, 5),
    );
    const prices: Prices = {
      ...(random() < 0.7 && {
        hour: money(block / between(1, blockHours * 1.1)),
      }),
      hourBlock: block,
      ...(random() < 0.7 && { day: money(day) }),
      ...(random() < 0.5 && { week }),
      ...(random() < 0.8 && { month }),
    };
    const start = at(
      [
        '2028-01-31T09:00',
        '2026-02-25T09:00',
        '2026-10-28T23:20',
        '2026-03-05T22:40',
        '2026-01-28T23:50',
        '2026-05-29T09:00',
        '2027-01-27T17:00',
        '2026-08-28T20:00',
      ][set % 8]!,
    );
    const calendar = new BillingCalendar(start, ZONE);
    const ends = Array.from(
      { length: 30 },
      () => start + Math.floor(between(1, 100 * 24 * 60)) * MINUTE,
    ).sort((a, b) => a - b);
    const least = cheapest(prices, start, ends, blockHours);
    let before = 0;
    ends.forEach((end, k) => {
      const { cents, adds } = priced(calendar, prices, blockHours, start, end);
      const said = `${JSON.stringify(prices)}, ${String(blockHours)} hours a block, ${String((end - start) / HOUR)} hours`;
      assert.equal(cents, least[k], `not the cheapest: ${said}`);
      assert.equal(adds, cents, `the blocks do not add up: ${said}`);
      assert.ok(cents >= before, `more time costs less: ${said}`);
      before = cents;
      times++;
    });
  }
  t.diagnostic(`${String(times)} times`);
});

test('inside a pricing month of its own the search is the same', () => {
  const start = at('2026-05-04T09:00');
  const calendar = new BillingCalendar(start, ZONE);
  const ends = [3, 5, 9, 29, 77, 101, 201, 333].map((h) => start + h * HOUR);
  const least = cheapest(ROOM, start, ends);
  ends.forEach((end, k) =>
    assert.equal(priced(calendar, ROOM, 4, start, end, 31).cents, least[k]),
  );
});

test('two years stay far inside the step limit', (t) => {
  const start = at('2026-01-29T09:07');
  const calendar = new BillingCalendar(start, ZONE);
  for (const [blockHours, prices] of [
    [6, { hour: 13.56, hourBlock: 71.92, day: 278.94, month: 4989.48 }],
    [8, { hour: 4.33, hourBlock: 26.72, day: 80.04, month: 1839.9 }],
    [
      2,
      {
        hour: 8.79,
        hourBlock: 17.85,
        day: 205.91,
        week: 1370.3,
        month: 6403.4,
      },
    ],
  ] as const) {
    const began = performance.now();
    const { steps } = priced(
      calendar,
      prices,
      blockHours,
      start,
      start + 731 * DAY + 5 * HOUR,
    );
    t.diagnostic(
      `${String(steps)} steps, ${String(Math.round(performance.now() - began))} ms`,
    );
    assert.ok(steps < 50_000);
  }
});

test('bill by bill comes to what one bill at the end comes to', () => {
  const use = { ...hired(ROOM, 27 + 9 * 24), schedule: 'days7' as const };
  const bills = inPieces(use);
  assert.ok(bills.length > 1);
  assert.equal(sum(bills), total({ ...use, schedule: 'end' }));
});

test('a bill says the block it charged, and replays under the calculation it was made with', () => {
  const quote = atOnce(hired(ROOM, 5));
  assert.equal(quote.algorithm, BILLING_BLOCK_CALCULATION);
  assert.equal(replayBillingQuote(quote).resultDigest, quote.resultDigest);
  const line = quote.lines[0]!;
  assert.match(
    timeChargeWords(quote.inputs.plan, quote.timeWindows!, {
      before: '0',
      now: line.differenceCents,
    })!,
    /^5 hours: 4-hour rate 80\.00 \+ hourly rate 30\.00, cheaper than 5 x 30\.00\.$/u,
  );
  const plan = pricePlan({
    name: 'Room time',
    unit: 'hour',
    also: ['hourBlock', 'day'],
    blockHours: 4,
    schedule: 'end',
    currency: 'CAD',
  });
  const read = BillingPlanSchema.parse(plan);
  assert.equal(planPriceWords(read, 'hourBlock'), 'per 4 hours');
  assert.deepEqual(
    priceWords(read, { values: { hour: '30', hourBlock: '80', day: '140' } }),
    ['CAD 30.00 per hour', 'CAD 80.00 per 4 hours', 'CAD 140.00 per day'],
  );
});

test('a rule without a block keeps its calculation and its reader; an older calculation refuses one', () => {
  const old = atOnce(hired({ hour: 30, day: 140 }, 5));
  assert.notEqual(old.algorithm, BILLING_BLOCK_CALCULATION);
  assert.equal(replayBillingQuote(old).resultDigest, old.resultDigest);
  const plan = (block: boolean) =>
    planFor(block ? ROOM : { hour: 30, day: 140 }, 'end').plan;
  assert.equal(hasBillingBlockKeys(plan(false)), false);
  assert.ok(
    billingReleaseTerms([plan(false)]).floor < BILLING_BLOCK_SURFACE_READER,
  );
  assert.equal(
    billingReleaseTerms([plan(true)]).floor,
    BILLING_BLOCK_SURFACE_READER,
  );
  const made = atOnce(hired(ROOM, 5));
  assert.throws(
    () =>
      replayBillingQuote({
        ...made,
        algorithm: BILLING_RULES_CALCULATION,
      } as BillingQuote),
    /requires v6/u,
  );
});

test('what a block cannot be is refused in words', () => {
  const refusals = (time: object, plan: object = {}) => {
    const drafted = pricePlan({
      name: 'Room time',
      unit: 'hour',
      also: ['hourBlock'],
      blockHours: 4,
      schedule: 'end',
      currency: 'CAD',
    });
    const read = BillingPlanSchema.safeParse({
      ...drafted,
      ...plan,
      components: drafted.components.map((c) => ({ ...c, ...time })),
    });
    return read.success ? [] : read.error.issues.map((i) => i.message);
  };
  assert.deepEqual(refusals({}), []);
  assert.match(
    refusals({ blockHours: undefined }).join(),
    /says how many hours it buys/u,
  );
  assert.match(
    refusals({ partial: { hour: 'prorate' } }).join(),
    /has started is charged whole/u,
  );
  assert.match(
    refusals({ partialTime: 'prorateShortestTail' }).join(),
    /has started is charged whole/u,
  );
  assert.match(
    refusals({ combination: { rule: 'ladder', capAtNextTier: false } }).join(),
    /cheapest combination is charged/u,
  );
  assert.notDeepEqual(refusals({ blockHours: 24 }), []);
  const form = (blockHours?: number, also: 'hourBlock' | 'day' = 'hourBlock') =>
    pricePlan({
      name: 'Room time',
      unit: 'hour',
      also: [also],
      ...(blockHours !== undefined && { blockHours }),
      schedule: 'end',
      currency: 'CAD',
    });
  assert.throws(() => form(), /a whole number from 2 to 23/u);
  assert.throws(() => form(1), /a whole number from 2 to 23/u);
  assert.throws(() => form(2.5), /a whole number from 2 to 23/u);
  assert.throws(() => form(4, 'day'), /Only a price per block of hours/u);
});

// ------------------------------------------------- what ends an amount

const EVERY_WEEK = 7;
type Ends =
  | { readonly kind: 'onDay'; readonly fieldId: string }
  | { readonly kind: 'firstBack' | 'allBack' };
const loanPlan = (
  serviceEnds: Ends | undefined,
  feeProration: 'none' | 'activeCoverage' = 'none',
  timing?: object,
) => ({
  schemaVersion: 'v6',
  id: 'Weekly amount',
  version: '1',
  currency: 'CAD',
  serviceUnit: 'each',
  schedule: { kind: 'fixedDays', days: EVERY_WEEK },
  bindings: {
    quoteQueryId: 'q',
    evidenceQueryId: 'q2',
    arrearsSource: { kind: 'agreedInterval' },
    ...(serviceEnds && { serviceEnds }),
    publishOperationId: 'p',
    overrideOperationId: 'o',
    assignmentOperationId: 'a',
    termsQueryId: 'q2',
    termsFieldId: 't',
  },
  slots: [{ kind: 'money', id: 'price', currency: 'CAD', scale: 2 }],
  components: [
    {
      id: 'weekly',
      kind: 'fixed',
      base: 'enrollment',
      stage: 'afterCapBeforeTax',
      taxClassification: 'standard',
      amount: 'price',
      ...(timing && { timing }),
      occurrence: {
        kind: 'recurring',
        cadence: { kind: 'fixedDays', days: EVERY_WEEK },
        feeProration,
        ...(timing && { fixedFeeDuringPause: 'continue' }),
      },
    },
  ],
});
const start = at('2026-05-04T09:00');
const day = (days: number) => new Date(start + days * DAY).toISOString();
/** What the bills until `now` come to, when it has ended by `ended` or not. */
function loan(o: {
  readonly now: number;
  readonly ended?: number;
  readonly ends?: Ends;
  readonly out?: number;
  readonly proration?: 'none' | 'activeCoverage';
  readonly timing?: object;
}) {
  const ends = o.ends ?? { kind: 'allBack' as const };
  const compiled = compileRatePlan(loanPlan(ends, o.proration, o.timing));
  const serviceEnd = o.ended === undefined ? null : day(o.ended);
  const out = o.out ?? 6;
  const review = reviewArrearsCharges(compiled.plan, {
    schemaVersion: 'northstar.billing-quote-evidence/v1',
    tenantId: 't',
    environmentId: 'e',
    companyId: 'c',
    serviceId: 's',
    sourceQueryId: 'q',
    sourceRevision: '1',
    cursor: '1',
    release: 'r',
    customerId: 'p',
    currency: 'CAD',
    serviceUnit: 'each',
    zone: ZONE,
    anchor: day(0),
    periodStart: day(0),
    serviceEnd,
    ...(o.timing && { agreedEnd: null }),
    endedBy: {
      kind: ends.kind,
      at: serviceEnd,
      ...(ends.kind !== 'onDay' && { out, back: serviceEnd ? out : out - 1 }),
    },
    asOf: day(o.now),
    basis: 'agreed',
    bands: [
      {
        id: 'b',
        quantity: '1',
        intervals: [{ id: 'i', revision: '1', start: day(0), end: serviceEnd }],
      },
    ],
    pauses: [],
    usage: [],
    tables: [
      {
        schemaVersion: 'northstar.billing-rate-table/v1',
        version: 'v1',
        planDigest: compiled.digest,
        currency: 'CAD',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
        selector: { kind: 'base' },
        values: { price: '5' },
        publishedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    assignments: [],
    allocations: [],
  } as BillingQuoteEvidence);
  return review;
}
/** Each bill in turn, as far as the calculation has periods for it. */
function whole(o: Parameters<typeof loan>[0]) {
  const review = loan({ ...o, now: Math.max(o.now, o.ended ?? 0) });
  assert.ok(review.status === 'due');
  return review.quote;
}

test('5.00 a week goes on while one thing is out, and ends with the last one back', () => {
  // Day 6: no week is over. Day 8: one is.
  assert.equal(loan({ now: 6 }).status, 'notDue');
  const first = loan({ now: 8 });
  assert.ok(first.status === 'due');
  assert.equal(first.quote.lines[0]!.entitlementCents, '500');
  // The last is back after 10 days, in the second week: that week is owed at
  // once, whole, and nothing after it, however late somebody looks.
  for (const now of [10, 11, 60]) {
    const review = loan({ now, ended: 10 });
    assert.ok(review.status === 'due', String(now));
    const evidence = review.quote.inputs.evidence;
    assert.equal(evidence.endedBy?.at, day(10));
  }
});

test('its bill shows what ended it, and only the bill of the period in which it ended', () => {
  const quote = whole({ now: 6, ended: 6 });
  assert.equal(quote.algorithm, BILLING_BLOCK_CALCULATION);
  const [line] = quote.lines;
  assert.equal(line!.entitlementCents, '500');
  assert.deepEqual((line!.derivation[0] as { endedBy: unknown }).endedBy, {
    kind: 'allBack',
    at: day(6),
    out: 6,
    back: 6,
  });
  assert.equal(
    serviceEndedWords(line!, ZONE),
    'Ended on 10 May, 09:00, when the last of 6 was back.',
  );
  assert.equal(replayBillingQuote(quote).resultDigest, quote.resultDigest);
  // The first week of a loan that ended in the second says nothing of it.
  const before = loan({ now: 7, ended: 10 });
  assert.ok(before.status === 'due');
  assert.equal(serviceEndedWords(before.quote.lines[0]!, ZONE), '');
  assert.equal(
    serviceEndedWords(
      whole({ now: 6, ended: 6, ends: { kind: 'firstBack' } }).lines[0]!,
      ZONE,
    ),
    'Ended on 10 May, 09:00, when the first of 6 was back.',
  );
  assert.equal(
    serviceEndedWords(whole({ now: 6, ended: 6, out: 1 }).lines[0]!, ZONE),
    'Ended on 10 May, 09:00, when it was back.',
  );
  assert.equal(
    serviceEndedWords(
      whole({ now: 6, ended: 6, ends: { kind: 'onDay', fieldId: 'f' } })
        .lines[0]!,
      ZONE,
    ),
    'Ended with 10 May, the day on the record.',
  );
});

test('by its share it costs the part of the week until it ended', () => {
  // 3.5 of 7 days of 5.00.
  assert.equal(
    whole({ now: 4, ended: 3.5, proration: 'activeCoverage' }).lines[0]!
      .entitlementCents,
    '250',
  );
});

test('billed ahead, a week that has begun stays whole, and none begins after the end', () => {
  const timing = { when: 'advance' };
  const quote = whole({ now: 60, ended: 10, timing });
  assert.deepEqual(
    quote.lines.map((l) => l.entitlementCents),
    ['500', '500'],
  );
});

test('a plan that says what ends it holds nothing but amounts that repeat', () => {
  const refusals = (plan: object) => {
    const read = BillingPlanSchema.safeParse(plan);
    return read.success ? '' : read.error.issues.map((i) => i.message).join();
  };
  const plan = loanPlan({ kind: 'allBack' });
  assert.equal(refusals(plan), '');
  const [fee] = plan.components;
  assert.match(
    refusals({
      ...plan,
      components: [
        {
          ...fee,
          occurrence: { kind: 'oneOff', at: 'serviceStart' },
        },
      ],
    }),
    /Only a rule of amounts that repeat/u,
  );
  assert.match(
    refusals({
      ...plan,
      components: [
        {
          ...fee,
          timing: { when: 'arrears' },
          minimumTerm: { period: 'week', count: 4 },
          occurrence: { ...fee!.occurrence, feeProration: 'activeCoverage' },
        },
      ],
    }),
    /has no minimum term/u,
  );
  assert.match(
    refusals({
      ...plan,
      bindings: { ...plan.bindings, arrearsSource: undefined },
    }),
    /counts from the agreed start/u,
  );
  // Evidence that says nothing of the end is refused, never read as "goes on".
  const compiled = compileRatePlan(plan);
  assert.equal(
    billingReleaseTerms([compiled.plan]).floor,
    BILLING_BLOCK_SURFACE_READER,
  );
  const quote = whole({ now: 6, ended: 6 });
  const { endedBy: _said, ...silent } = quote.inputs.evidence;
  void _said;
  assert.throws(
    () => reviewArrearsCharges(compiled.plan, silent),
    /What ends the service disagrees/u,
  );
});
