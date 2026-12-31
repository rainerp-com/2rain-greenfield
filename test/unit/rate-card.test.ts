/**
 * RATE-CARD-1: several time prices in one rule, pure. The engine charges the
 * cheapest combination; the forms, the staff worker and the assistant make
 * the same rule; every price is asked for, stored and shown; and the reason
 * beside a charge names the rates the engine used and no other.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  staffDesignChoice,
  staffDesignControls,
} from '../../apps/web/src/staff-design-screen.js';
import { BillingPlanSchema } from '../../packages/canonical-model/src/billing.js';
import { normalizeBillingPlan } from '../../packages/canonical-model/src/billing-normalization.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  draftBookedRecord,
  DRAFTER_KINDS,
  draftPriceRule,
  matchesPriceRule,
  pinCompiledPostings,
  planPriceUnit,
  planPriceUnits,
  preparePatchForRecording,
  pricePlan,
  priceRuleSentences,
  renderReleaseDiff,
  timeChargeWords,
  TIME_PRICE_UNITS,
  type CustomizationPatch,
  type PriceRuleChoice,
  type TimePriceUnit,
} from '../../packages/customization/src/index.js';
import {
  CALENDAR_MONTH_WORDS,
  calendarMonthWords,
  CALENDAR_PRICE_WORDS,
  MONTH_COUNT_WORDS,
  EACH_PERIOD_WORDS,
  PRICE_LENGTH_WORDS,
  PRICE_REACHED_WORDS,
  PRICING_WINDOW_WORDS,
} from '../../packages/customization/src/pricing-window-words.js';
import {
  quoteBillingCycle,
  quoteBillingService,
} from '../../packages/domain/src/billing/quote.js';
import { owedThrough } from '../../packages/domain/src/billing/running-total.js';
import { ratePrices } from '../../packages/postgres-provider/src/rate-prices.js';
import {
  priceRuleExample,
  rateSetNotes,
} from '../../packages/postgres-provider/src/rate-set-notes.js';
import {
  at,
  inPieces,
  planFor,
  review,
  total,
  type Prices,
  type Terms,
} from '../helpers/rate-start.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const TERMS = NS + 'query.custom_visit_get';
const ZONE = 'America/Edmonton';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The owner's own figures. */
const VALUES = { hour: '25', day: '100', week: '400', month: '1000' };
type Values = Readonly<Partial<Record<TimePriceUnit, string>>>;
const draftedPlan = (values: Values) => {
  const [unit, ...also] = Object.keys(values) as TimePriceUnit[];
  return pricePlan({
    name: 'Time rates',
    unit: unit!,
    also,
    // Month by month: the rules approved before RATE-START-1 and still a
    // choice. One continuous stretch is in rate-start.test.ts.
    eachPeriod: true,
    schedule: 'end',
    currency: 'CAD',
  });
};
const planOf = (drafted = draftedPlan(VALUES)) => ({
  ...drafted,
  // As a live release keeps them: by ID, a day before an hour.
  slots: [...drafted.slots].sort((a, b) => (a.id < b.id ? -1 : 1)),
  bindings: {
    quoteQueryId: NS + 'query.custom_visit_billing_quote',
    evidenceQueryId: TERMS,
    agreedInterval: {
      customerFieldId: NS + 'relation.custom_visit_customer',
      currencyFieldId: NS + 'field.custom_visit_currency',
      startFieldId: NS + 'field.custom_visit_starts_at',
      endFieldId: NS + 'field.custom_visit_ends_at',
      zone: ZONE,
    },
    termsQueryId: TERMS,
    termsFieldId: NS + 'field.custom_visit_billing_proposal',
    publishOperationId: NS + 'operation.custom_visit_billing_publish',
    overrideOperationId: NS + 'operation.custom_visit_billing_override',
    assignmentOperationId: NS + 'operation.custom_visit_billing_assign',
    arrearsSource: { kind: 'agreedInterval' },
  },
});
const viewOf = (plan: unknown) =>
  ({
    projections: { surface: { payload: { billingPlans: [plan] } } },
  }) as never;
const prices = ratePrices(undefined as never);
const propose = (
  values: Readonly<Record<string, string>>,
  plan: unknown = planOf(),
) =>
  prices.propose(viewOf(plan), TERMS, 'Time rates', values, '2026-01-01', 'v1');

interface Hire {
  /** Cents earlier bills hold, or `planned` to hold, and the time they cover. */
  readonly before?: string;
  readonly planned?: string;
  readonly billedTo?: number;
  readonly quantity?: string;
  readonly values?: Values;
  /** The agreed start; the hand-over is `handedOver` after it. */
  readonly from?: string;
  readonly handedOver?: number;
  /** Prices published from a later moment after the start. */
  readonly repriced?: { readonly at: number; readonly values: Values };
  readonly drafted?: ReturnType<typeof draftedPlan>;
}
/** The rule's charge for `length`, quoted from the text the form stores. */
function charge(length: number, on: Hire = {}) {
  const { before = '0', planned = '0', quantity = '1', values = VALUES } = on;
  const plan = planOf(on.drafted ?? draftedPlan(values));
  const proposal = propose(values, plan);
  assert.ok('text' in proposal);
  // After the March clock change; April has 30 days.
  const anchor = Date.parse(on.from ?? '2026-04-01T16:00:00.000Z');
  const at = (ms: number) => new Date(anchor + ms).toISOString();
  const out = on.handedOver ?? 0;
  const table = JSON.parse(proposal.text) as object;
  const quote = quoteBillingService(plan, {
    schemaVersion: 'northstar.billing-quote-evidence/v1',
    tenantId: '00000000-0000-4000-8000-000000000001',
    environmentId: '00000000-0000-4000-8000-000000000002',
    companyId: '00000000-0000-4000-8000-000000000003',
    serviceId: '00000000-0000-4000-8000-000000000004',
    sourceQueryId: TERMS,
    sourceRevision: '1',
    cursor: '1',
    release: 'r',
    customerId: 'c',
    currency: 'CAD',
    serviceUnit: 'each',
    zone: ZONE,
    anchor: at(0),
    periodStart: at(on.billedTo ?? 0),
    serviceEnd: at(out + length),
    asOf: at(400 * DAY),
    basis: 'agreed',
    bands: [
      {
        id: 'b',
        quantity,
        intervals: [
          { id: 'b', revision: '1', start: at(out), end: at(out + length) },
        ],
      },
    ],
    pauses: [],
    usage: [],
    tables: [
      { ...table, publishedAt: '2026-01-02T00:00:00.000Z' },
      ...(on.repriced
        ? [
            {
              ...table,
              version: 'v2',
              effectiveFrom: at(on.repriced.at),
              values: on.repriced.values,
              publishedAt: '2026-01-03T00:00:00.000Z',
            },
          ]
        : []),
    ],
    assignments: [],
    allocations: [],
  });
  const total = quote.lines[0]!.entitlementCents;
  return {
    plan,
    quote,
    total,
    words: timeChargeWords(plan as never, quote.timeWindows!, {
      before,
      planned,
      now: String(BigInt(total) - BigInt(before)),
    }),
  };
}

test('the engine charges the cheapest combination and the words name its rates', () => {
  for (const [length, total, words] of [
    [6 * HOUR, '10000', '6 hours: daily rate 100.00, cheaper than 6 x 25.00.'],
    [3 * HOUR, '7500', '3 hours: 3 x hourly rate 25.00.'],
    [5 * DAY, '40000', '5 days: weekly rate 400.00, cheaper than 5 x 100.00.'],
    [
      21 * DAY,
      '100000',
      '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
    ],
    [
      DAY + 2 * HOUR,
      '15000',
      '1 day 2 hours: daily rate 100.00 + 2 x hourly rate 25.00, cheaper than 26 x 25.00.',
    ],
  ] as const) {
    const shown = charge(length);
    assert.equal(shown.total, total);
    assert.equal(shown.words, words, 'the reason is not the charge’s own');
  }
  // 38 days are April's 30 and 8 more: a week and a day.
  const long = charge(38 * DAY);
  assert.equal(long.total, '150000');
  assert.equal(
    long.words,
    '1 month: monthly rate 1,000.00, cheaper than 4 x 400.00 + 2 x 100.00; then 8 days: weekly rate 400.00 + daily rate 100.00, cheaper than 8 x 100.00.',
  );
  // Five months and a week from 1 April: the earlier months are summed, so the reason
  // fits its line.
  const months = charge(160 * DAY, { before: '500000' });
  assert.equal(months.total, '540000');
  assert.equal(
    months.words,
    '4 earlier months: 4,000.00; then 1 month: monthly rate 1,000.00, cheaper than 4 x 400.00 + 3 x 100.00; then 1 week: weekly rate 400.00, cheaper than 7 x 100.00. 5,000.00 of it is billed already.',
  );
});

test('three weeks billed every seven days: 400, 400, then only what is left of the month price', () => {
  let billed = 0n;
  const bills = [7, 14, 21].map((days) => {
    const now = BigInt(charge(days * DAY).total) - billed;
    billed += now;
    return String(now);
  });
  assert.deepEqual(
    bills,
    ['40000', '40000', '20000'],
    'a week was billed at the week price after the month price was reached',
  );
});

test('a bill that falls because a longer rate took over says so; one that does not, does not', () => {
  assert.equal(
    charge(21 * DAY, { before: '80000', billedTo: 14 * DAY }).words,
    '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00. The monthly rate took over: 800.00 is billed already, so this bill is 200.00 instead of 400.00.',
  );
  assert.equal(
    charge(14 * DAY, { before: '40000', billedTo: 7 * DAY }).words,
    '2 weeks: 2 x weekly rate 400.00, cheaper than 14 x 100.00. 400.00 of it is billed already.',
  );
  // The first week after a whole month: the month price took nothing over.
  assert.match(
    charge(37 * DAY, { before: '100000', billedTo: 30 * DAY }).words!,
    /then 1 week: weekly rate 400\.00, cheaper than 7 x 100\.00\. 1,000\.00 of it is billed already\.$/u,
  );
  assert.equal(
    charge(21 * DAY, { quantity: '2' }).words,
    'For each of 2 units, 3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
  );
});

test('a rate the bills before already used took nothing over', () => {
  // Every seven days, back after 9, then after 10 days: the week is bill 1.
  for (const [days, cents] of [
    [9, '200.00'],
    [10, '300.00'],
  ] as const) {
    const { words } = charge(days * DAY, {
      before: '40000',
      billedTo: 7 * DAY,
    });
    assert.doesNotMatch(
      words!,
      /took over/u,
      `a rate the earlier bill used is said to take over (${cents})`,
    );
    assert.match(words!, /\. 400\.00 of it is billed already\.$/u);
  }
  // Every 28 days with a 4-week price, back after 30.
  const long = charge(30 * DAY, {
    values: { day: '100', week: '400', fourWeek: '900' },
    before: '90000',
    billedTo: 28 * DAY,
  });
  assert.equal(long.total, '110000');
  assert.equal(
    long.words,
    '4 weeks: 4-week rate 900.00, cheaper than 4 x 400.00; then 2 days: 2 x daily rate 100.00. 900.00 of it is billed already.',
  );
  // One earlier bill was voided: the rest is no rate taking over.
  assert.match(
    charge(21 * DAY, { before: '40000', billedTo: 14 * DAY }).words!,
    /\. 400\.00 of it is billed already\.$/u,
  );
});

test('a bill that is only worked out is never called billed', () => {
  assert.equal(
    charge(14 * DAY, { before: '40000', planned: '40000', billedTo: 7 * DAY })
      .words,
    '2 weeks: 2 x weekly rate 400.00, cheaper than 14 x 100.00. 400.00 of it will be on the bills before this one.',
  );
  assert.equal(
    charge(21 * DAY, { before: '80000', planned: '40000', billedTo: 14 * DAY })
      .words,
    '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00. The monthly rate takes over: 400.00 is billed already and 400.00 will be on the bills before this one, so this bill will be 200.00 instead of 400.00.',
  );
});

test('new prices in the middle of the time are said, and one earlier month is one', () => {
  const dearer = { hour: '30', day: '120', week: '500', month: '1200' };
  const on = { repriced: { at: 10 * DAY, values: dearer } };
  assert.equal(
    charge(37 * DAY, on).words,
    '1 month: monthly rate 1,000.00, cheaper than 4 x 400.00 + 2 x 100.00; then at new prices, 1 week: weekly rate 500.00, cheaper than 7 x 120.00.',
  );
  assert.doesNotMatch(charge(37 * DAY).words!, /new prices/u);
  // Four pricing months: the first is summed, three are told.
  assert.match(charge(95 * DAY).words!, /^1 earlier month: 1,000\.00; then /u);
});

/** The least whole-day cover, by a search that shares nothing with the
 * engine: `month` spans from any day to the same date of the next month. */
function cheapest(values: Values, days: number, from: string): number {
  const start = Date.parse(from);
  // cost[n]: the least cost of day n and all after it, filled backwards.
  const cost = Array.from({ length: days + 1 }, () => 0);
  for (let n = days - 1; n >= 0; n--) {
    const day = new Date(start + n * DAY);
    const next = new Date(day);
    next.setUTCMonth(day.getUTCMonth() + 1);
    const spans: Partial<Record<TimePriceUnit, number>> = {
      day: 1,
      week: 7,
      fourWeek: 28,
      month: Math.round((next.valueOf() - day.valueOf()) / DAY),
    };
    cost[n] = Math.min(
      ...Object.entries(spans).flatMap(([unit, span]) => {
        const price = values[unit as TimePriceUnit];
        return price === undefined
          ? []
          : [Number(price) * 100 + cost[Math.min(days, n + span)]!];
      }),
    );
  }
  return cost[0]!;
}
const DAY_WEEK = { day: '100', week: '400' };
const FOUR_WEEKS = { ...DAY_WEEK, fourWeek: '900' };
const ALL_FIVE = { hour: '25', ...FOUR_WEEKS, month: '1000' };
const FROM_MAY = '2026-05-04T15:00:00.000Z';
/** How much more than its cheapest cover each length of 1 to 120 days costs. */
const dearerThan = (values: Values, from = FROM_MAY) =>
  Array.from({ length: 120 }, (_, k) => k + 1).flatMap((days) => {
    const { total } = charge(days * DAY, { values, from });
    const more = Number(total) - cheapest(values, days, from);
    assert.ok(more >= 0, `the search misses a cover of ${String(days)} days`);
    return more ? [{ days, more }] : [];
  });

test('several prices without a month price cost their cheapest combination at every length', () => {
  for (const [values, days, total] of [
    [DAY_WEEK, 35, '200000'],
    [DAY_WEEK, 56, '320000'],
    [FOUR_WEEKS, 35, '130000'],
    [FOUR_WEEKS, 56, '180000'],
  ] as const) {
    assert.equal(
      charge(days * DAY, { values, from: FROM_MAY }).total,
      total,
      'weeks are cut at the edge of a calendar month',
    );
    // Billed every 28 days: 28 days first, then the rest of the same total.
    const first = charge(28 * DAY, { values, from: FROM_MAY }).total;
    const second = charge(days * DAY, {
      values,
      from: FROM_MAY,
      before: first,
      billedTo: 28 * DAY,
    });
    assert.equal(second.total, total);
    assert.doesNotMatch(second.words!, /took over|month/u);
  }
  for (const values of [DAY_WEEK, FOUR_WEEKS, { hour: '25', ...FOUR_WEEKS }])
    assert.deepEqual(dearerThan(values), [], 'a cheaper combination exists');
  // The words follow the window: 4 weeks is no month, not even in February.
  const words = charge(95 * DAY, {
    values: FOUR_WEEKS,
    from: '2027-02-01T16:00:00.000Z',
  }).words!;
  assert.match(words, /^1 earlier 4-week period: 900\.00; then 4 weeks: /u);
  assert.doesNotMatch(words, /month/u);
});

test('with a month price each month is priced on its own, and the words say so', () => {
  assert.equal(
    charge(35 * DAY, { values: ALL_FIVE, from: FROM_MAY }).total,
    '140000',
  );
  assert.equal(
    charge(56 * DAY, { values: ALL_FIVE, from: FROM_MAY }).total,
    '190000',
  );
  // The owner's four prices: no length of 1 to 120 days costs more than its
  // cheapest combination, from these three starts (from 20 February 39 days
  // cost 200.00 more: a short month followed by some days).
  // None of these stretches crosses a clock change.
  for (const from of [
    FROM_MAY,
    '2026-04-01T15:00:00.000Z',
    '2026-11-10T16:00:00.000Z',
  ])
    assert.deepEqual(dearerThan(VALUES, from), []);
  // With a 4-week price beside the month: 300.00 more at the worst.
  assert.equal(
    Math.max(...dearerThan(ALL_FIVE, FROM_MAY).map(({ more }) => more)),
    30000,
  );
});

test('the agreed start, not the hand-over, sets where a pricing month ends', () => {
  // Agreed from 1 April, handed over 19 days later, out for three weeks.
  const late = charge(21 * DAY, { handedOver: 19 * DAY });
  assert.equal(late.total, '150000');
  assert.equal(charge(21 * DAY).total, '100000');
});

test('a rule with one price, or with another term, is not explained by its rates', () => {
  const windows = [
    {
      quantity: '1',
      days: 5,
      restMs: 0,
      monthDays: 30,
      blocks: [{ period: 'day' as const, rate: '45' }],
      cents: '22500',
      instead: null,
      billed: null,
      rates: { day: '45' },
    },
  ];
  const billed = { before: '0', now: '22500' };
  const one = pricePlan({
    name: 'Daily rate',
    unit: 'day',
    schedule: 'end',
    currency: 'CAD',
  });
  assert.equal(timeChargeWords(one as never, windows, billed), null);
  const several = planOf();
  const capped = {
    ...several,
    components: [{ ...several.components[0]!, cap: { rate: 'day', times: 3 } }],
  };
  assert.equal(timeChargeWords(capped as never, windows, billed), null);
});

test('every price of the rule is asked for, stored in one table and shown', () => {
  const [plan] = prices.plans(viewOf(planOf()), TERMS);
  assert.deepEqual(
    plan!.slots.map((slot) => slot.label),
    ['per hour (CAD)', 'per day (CAD)', 'per week (CAD)', 'per month (CAD)'],
  );
  const proposal = propose(VALUES);
  assert.ok('text' in proposal);
  assert.deepEqual(
    (JSON.parse(proposal.text) as { values: object }).values,
    VALUES,
    'a price of the set was dropped or changed',
  );
  const stored = prices.stored(
    viewOf(planOf()),
    TERMS,
    'Time rates',
    proposal.text,
  )!;
  assert.deepEqual(
    stored.prices,
    [
      'CAD 25.00 per hour',
      'CAD 100.00 per day',
      'CAD 400.00 per week',
      'CAD 1000.00 per month',
    ],
    'a price of the set is not shown',
  );
  assert.deepEqual(stored.notes, [
    'With these prices: 3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
  ]);
  for (const [missing, words] of [
    ['week', 'per week'],
    ['month', 'per month'],
  ] as const) {
    const refused = propose({ ...VALUES, [missing]: '' });
    assert.ok('refusal' in refused);
    assert.match(refused.refusal, new RegExp(`Enter the price ${words}`, 'u'));
  }
});

test('a price that can never be charged is a warning, not a refusal', () => {
  const notes = (values: object) =>
    rateSetNotes(planOf() as never, { ...VALUES, ...values });
  assert.ok('text' in propose({ ...VALUES, week: '750' }));
  assert.match(
    notes({ week: '750' })[0]!,
    /Check the week price: it is never used, because the shorter prices cost less even for a whole week\./u,
  );
  // Seven days at the same price: used, and it changes nothing.
  assert.doesNotMatch(notes({ week: '700' }).join(' '), /never used/u);
  assert.match(
    notes({ day: '450' }).join(' '),
    /Check the day price: it is never used, because a longer price costs less even for one day\./u,
  );
  assert.doesNotMatch(notes({}).join(' '), /never used/u);
  assert.match(
    notes({ month: '1900.01' }).join(' '),
    /Check the month price: it is never used, .* month of 31 days/u,
  );
  assert.doesNotMatch(notes({ month: '1899.99' }).join(' '), /never used/u);
});

// ------------------------------------------------------- the rule itself

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const stored = (authored: Row, change: CustomizationPatch) => {
  const recorded = preparePatchForRecording(change);
  const result = applyCustomizationPatches(
    authored,
    [recorded],
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 800));
  const patch = pinCompiledPostings(
    recorded,
    normalizeApplicationPackage(result.authored) as never,
  );
  assert.ok(patch);
  return { patch, authored: result.authored as Row };
};
const first = stored(
  base,
  draftBookedRecord(base, {
    label: 'Service visits',
    customer: { target: NS + 'entity.party', label: 'Customer' },
    booked: { newLabel: 'Rooms' },
  }),
);
const rule = (over: Partial<PriceRuleChoice> = {}): PriceRuleChoice => ({
  record: NS + 'entity.custom_service_visits',
  name: 'Time rates',
  unit: 'hour',
  also: ['day', 'week', 'month'],
  schedule: 'days7',
  currency: 'CAD',
  customer: NS + 'relation.custom_service_visits_customer',
  currencyField: NS + 'field.custom_service_visits_currency',
  start: NS + 'field.custom_service_visits_starts_at',
  end: NS + 'field.custom_service_visits_ends_at',
  zone: ZONE,
  slot: NS + 'slot.custom_service_visits_rooms',
  early: 'actualEnd',
  invoice: { newLabel: 'Visit invoice', prefix: 'VI' },
  ...over,
});

test('a rule with several prices is one plan that the worker rebuilds whole', () => {
  const several = stored(
    first.authored,
    draftPriceRule(first.authored, rule()),
  );
  assert.ok(matchesPriceRule(first.authored, several.patch));
  assert.ok(
    matchesPriceRule(
      first.authored,
      stored(
        first.authored,
        draftPriceRule(first.authored, rule({ eachPeriod: true })),
      ).patch,
    ),
  );
  // The order of the ticks is no part of the rule.
  assert.deepEqual(
    draftPriceRule(
      first.authored,
      rule({ unit: 'month', also: ['week', 'hour', 'day', 'month'] }),
    ),
    draftPriceRule(first.authored, rule()),
  );
  const altered = structuredClone(several.patch) as unknown as {
    patches: { ratePlan?: { components: { rates: Row }[] } }[];
  };
  const plan = altered.patches.find((m) => m.ratePlan)!.ratePlan!;
  plan.components[0]!.rates = {
    ...plan.components[0]!.rates,
    week: 'month',
    month: 'week',
  };
  assert.equal(
    matchesPriceRule(first.authored, altered),
    false,
    'a rule whose week price is read from the month was admitted',
  );
  assert.throws(
    () => draftPriceRule(first.authored, rule({ unit: 'atStart' })),
    /price charged once is a rule of its own/u,
  );
});

test('a rule with one price keeps the bytes it had before there were several', () => {
  const one = rule({ unit: 'day', also: [], schedule: 'end' });
  assert.deepEqual(pricePlan(one), {
    schemaVersion: 'v6',
    id: 'Time rates',
    version: '1',
    currency: 'CAD',
    serviceUnit: 'each',
    schedule: { kind: 'onServiceEnd' },
    slots: [{ kind: 'money', id: 'price', currency: 'CAD', scale: 2 }],
    components: [
      {
        id: 'time_rates',
        kind: 'time',
        base: 'serviceInterval',
        stage: 'beforeMinimum',
        taxClassification: 'standard',
        rates: { day: 'price' },
      },
    ],
  });
});

test('the units read back from the plan, and one unit is never claimed for several prices', () => {
  const plan = pricePlan(rule({ also: [...TIME_PRICE_UNITS], blockHours: 4 }));
  assert.deepEqual(
    planPriceUnits(plan as never)!.map((u) => u.unit),
    [...TIME_PRICE_UNITS],
  );
  assert.equal(planPriceUnit(plan as never), null);
});

test('the preview says the cheapest combination is charged, with an example the engine worked out', () => {
  const words = [
    ...priceRuleSentences(first.authored, rule()),
    ...priceRuleExample(rule()),
  ].join('\n');
  assert.match(
    words,
    /holds 4 CAD prices .*: per hour, per day, per week and per month\./u,
  );
  assert.match(words, /The cheapest combination of them is charged/u);
  assert.match(
    words,
    /3 weeks: monthly rate 1,000\.00, cheaper than 3 x 400\.00\./u,
  );
  assert.match(words, /publish all its prices together/u);
  // The example is worked out in the window the rule has.
  assert.match(
    priceRuleExample(rule({ eachPeriod: true })).join(' '),
    /3 weeks: monthly rate 1,000\.00, cheaper than 3 x 400\.00\./u,
  );
  assert.ok(words.includes(PRICING_WINDOW_WORDS.serviceTerm), words);
  assert.ok(!words.includes(PRICING_WINDOW_WORDS.month), words);
  assert.ok(words.includes(PRICE_LENGTH_WORDS), words);
  const months = priceRuleSentences(
    first.authored,
    rule({ eachPeriod: true }),
  ).join('\n');
  assert.ok(months.includes(PRICING_WINDOW_WORDS.month), months);
  assert.ok(months.includes(EACH_PERIOD_WORDS), months);
  assert.match(
    words,
    /The same words are written into “Item” on each line of the Visit invoice\./u,
  );
  const weeks = priceRuleSentences(
    first.authored,
    rule({ also: ['day', 'week'], eachPeriod: true }),
  ).join('\n');
  assert.ok(weeks.includes(PRICING_WINDOW_WORDS.fourWeek), weeks);
  assert.ok(!weeks.includes(PRICING_WINDOW_WORDS.month), weeks);
  assert.deepEqual(priceRuleExample(rule({ also: [] })), []);
});

test('the approver and the assistant read the same words about the pricing window', () => {
  for (const [also, window, eachPeriod] of [
    [['day', 'week', 'month'], 'month', true],
    [['day', 'week'], 'fourWeek', true],
    [['day', 'week', 'month'], 'serviceTerm', false],
    [['day', 'week'], 'serviceTerm', false],
  ] as const) {
    const change = stored(
      first.authored,
      draftPriceRule(first.authored, rule({ also, eachPeriod })),
    );
    const { text } = renderReleaseDiff({
      diff: { changes: [] },
      storage: [],
      from: normalizeApplicationPackage(first.authored),
      to: normalizeApplicationPackage(change.authored),
    } as never);
    assert.ok(
      text.includes(PRICING_WINDOW_WORDS[window]),
      `the approver does not read the pricing window: ${text}`,
    );
  }
  for (const window of ['serviceTerm', 'month'] as const)
    assert.ok(
      DRAFTER_KINDS.addRatePlanVersion.guidance.includes(
        PRICING_WINDOW_WORDS[window],
      ),
    );
});

test('billing by calendar month is offered, and form, preview, approver and assistant say the same', () => {
  const all = CALENDAR_MONTH_WORDS;
  for (const also of [[], ['day', 'week']] as const) {
    const choice = rule({ unit: 'month', also, schedule: 'calendarMonth' });
    const drafted = stored(
      first.authored,
      draftPriceRule(first.authored, choice),
    );
    assert.deepEqual(pricePlan(choice).schedule, {
      kind: 'calendarMonth',
      boundaryMinutes: 0,
    });
    const preview = priceRuleSentences(first.authored, choice).join('\n');
    assert.match(preview, /billed: every calendar month, on its first day\./u);
    const { text } = renderReleaseDiff({
      diff: { changes: [] },
      storage: [],
      from: normalizeApplicationPackage(first.authored),
      to: normalizeApplicationPackage(drafted.authored),
    } as never);
    for (const [who, said] of [
      ['preview', preview],
      ['approver', text],
      ['assistant', DRAFTER_KINDS.addRatePlanVersion.guidance],
    ] as const)
      for (const sentence of [
        all.cut,
        // PRICE-DAYS-1: a price per month alone goes by the calendar.
        ...(also.length || who === 'assistant' ? [all.whole] : []),
        ...(also.length ? [] : [PRICING_WINDOW_WORDS.calendarMonth]),
        all.together,
      ])
        assert.ok(
          said.includes(sentence),
          `the ${who} does not read how a calendar month is billed`,
        );
    const posted = { kind: 'priceRule' as const, ...choice };
    if (also.length)
      assert.deepEqual(
        staffDesignChoice({
          previewBase: 'a'.repeat(64),
          ...Object.fromEntries(staffDesignControls(posted)),
        }),
        posted,
      );
  }
  // A rule billed another way reads none of it.
  assert.ok(
    !priceRuleSentences(first.authored, rule({ schedule: 'month' }))
      .join('\n')
      .includes(CALENDAR_MONTH_WORDS.cut),
  );
  // Without a price per month nothing is said of what a month costs.
  const days = priceRuleSentences(
    first.authored,
    rule({ unit: 'day', also: ['week'], schedule: 'calendarMonth' }),
  ).join('\n');
  assert.ok(days.includes(all.cut), days);
  assert.ok(!days.includes(all.whole), days);
});

/** What the approver of a live design reads when this plan is added. */
const approverReads = (ratePlan: object) => {
  const from = normalizeApplicationPackage(first.authored);
  return renderReleaseDiff({
    diff: { changes: [] },
    storage: [],
    from,
    to: {
      ...from,
      billingPlans: [
        ...((from as { billingPlans?: readonly unknown[] }).billingPlans ?? []),
        normalizeBillingPlan(BillingPlanSchema.parse(ratePlan)),
      ],
    },
  } as never).text;
};
const billedByMonth = (
  prices: Prices,
  terms: Terms,
  from: string,
  to: string,
) => {
  const use = {
    prices,
    terms,
    agreed: at(from),
    out: at(from),
    back: at(to),
    schedule: 'calendarMonth' as const,
  };
  return {
    use,
    bills: inPieces(use).map((cents) => Number(cents) / 100),
    text: approverReads(planFor(prices, 'calendarMonth', false, terms).plan),
  };
};
const says = (text: string, wanted: readonly string[]) => {
  const { within, ...others } = CALENDAR_MONTH_WORDS;
  assert.deepEqual(
    [...Object.values(others), ...Object.values(within)].filter((sentence) =>
      text.includes(sentence),
    ),
    wanted,
    `the approver reads what this plan does not do, or not what it does: ${text}`,
  );
};

test('a rule approved before, part months by the time used: 2,483.87, and no word of a month charged whole', () => {
  const w = CALENDAR_MONTH_WORDS;
  for (const [time, more] of [
    [{ partial: { month: 'prorate' } }, [w.together]],
    [{ partialTime: 'prorateShortestTail' }, [w.together]],
    [{ combination: { rule: 'prorate' } }, []],
  ] as const) {
    const { bills, text } = billedByMonth(
      { month: 1000 },
      { time, before: true },
      '2027-01-01T00:00',
      '2027-03-16T00:00',
    );
    assert.deepEqual(bills, [1000, 1000, 483.87]);
    says(text, [w.cut, w.share, ...more]);
    assert.ok(!text.includes('wholeStarted'), text);
  }
  // Declared whole under the same combination, it is charged whole.
  const whole = billedByMonth(
    { month: 1000 },
    {
      time: { combination: { rule: 'prorate' }, partial: { month: 'whole' } },
      before: true,
    },
    '2027-01-01T00:00',
    '2027-03-16T00:00',
  );
  assert.deepEqual(whole.bills, [1000, 1000, 1000]);
  says(whole.text, [w.cut, w.whole]);
});

test('HIRE-FAULTS-2: how a rule approved before counts a month, and PRICE-DAYS-1: how a new one does', () => {
  const share = {
    time: { combination: { rule: 'prorate' } },
    before: true,
  } as const;
  for (const [from, to, bills] of [
    ['2027-06-11T00:00', '2027-08-01T00:00', [620, 940]],
    ['2027-01-15T00:00', '2027-02-15T00:00', [510, 420]],
    ['2027-02-15T00:00', '2027-03-15T00:00', [465, 465]],
  ] as const) {
    const said = billedByMonth({ month: 930 }, share, from, to);
    assert.deepEqual(said.bills, bills);
    assert.ok(said.text.includes(MONTH_COUNT_WORDS.own), said.text);
    assert.ok(said.text.includes(MONTH_COUNT_WORDS.example), said.text);
  }
  assert.match(
    MONTH_COUNT_WORDS.example,
    /1,560\.00, billed as 620\.00 for June and 940\.00 for July/u,
  );
  // The example is of a price per month alone, charged by its share.
  for (const [prices, terms] of [
    [{ day: 100, month: 930 }, share],
    [
      { month: 930 },
      {
        ...share,
        time: { ...share.time, cap: { rate: 'month', times: 2 } },
      },
    ],
  ] as const) {
    const text = approverReads(
      planFor(prices, 'calendarMonth', false, terms as Terms).plan,
    );
    assert.ok(text.includes(MONTH_COUNT_WORDS.own), text);
    assert.ok(!text.includes(MONTH_COUNT_WORDS.example), text);
  }
  const months = approverReads(planFor({ day: 100 }, 'calendarMonth').plan);
  assert.ok(!months.includes(MONTH_COUNT_WORDS.own), months);
  // The form's preview, whatever the bill's own rhythm; once, not twice.
  const preview = (schedule: 'end' | 'calendarMonth') =>
    priceRuleSentences(
      first.authored,
      rule({ unit: 'month', also: [], schedule }),
    ).join('\n');
  for (const schedule of ['end', 'calendarMonth'] as const) {
    const said = preview(schedule);
    for (const words of [
      PRICING_WINDOW_WORDS.calendarMonth,
      ...Object.values(CALENDAR_PRICE_WORDS),
    ])
      assert.equal(said.split(words).length, 2, said);
    for (const words of [MONTH_COUNT_WORDS.own, CALENDAR_MONTH_WORDS.whole])
      assert.ok(!said.includes(words), said);
  }
  // Both amounts of the example are the engine's own.
  const now = billedByMonth(
    { month: 930 },
    {},
    '2027-06-11T00:00',
    '2027-08-01T00:00',
  );
  assert.deepEqual(now.bills, [620, 930]);
  assert.match(
    CALENDAR_PRICE_WORDS.example,
    /620\.00, and July is whole, 930\.00, together 1,550\.00/u,
  );
  // One stretch counts the days it charges: from 11 June, stopped from 1 to
  // 6 July, the month ends on 16 July.
  const stretch = priceRuleSentences(
    first.authored,
    rule({ unit: 'day', also: ['month'] }),
  );
  assert.equal(
    stretch.filter((one) => /same date of the next month/u.test(one)).length,
    1,
    stretch.join('\n'),
  );
  assert.ok(stretch.includes(MONTH_COUNT_WORDS.stopped), stretch.join('\n'));
  const used = (back: string) =>
    Number(
      total({
        prices: { day: 50, month: 930 },
        agreed: at('2027-06-11T00:00'),
        out: at('2027-06-11T00:00'),
        back: at(back),
        eachPeriod: false,
        pauses: [[at('2027-07-01T00:00'), at('2027-07-06T00:00')]],
      }),
    ) / 100;
  assert.deepEqual(
    [used('2027-07-16T00:00'), used('2027-07-17T00:00')],
    [930, 980],
  );
  // A month that begins on the 31st ends on the last day of a shorter month.
  assert.deepEqual(
    billedByMonth(
      { month: 930 },
      share,
      '2027-01-31T00:00',
      '2027-02-28T00:00',
    ).bills.reduce((a, b) => a + b),
    930,
  );
});

test('a price per month inside 4 weeks: 1,200.00 for January, as the approver reads', () => {
  const w = CALENDAR_MONTH_WORDS;
  const { bills, text } = billedByMonth(
    { day: 100, month: 1000 },
    { plan: { pricingWindow: 'fourWeek' } },
    '2027-01-01T00:00',
    '2027-01-31T00:00',
  );
  assert.deepEqual(bills, [1200]);
  says(text, [w.cut, w.together, w.within.fourWeek]);
});

test('billed as soon as the price is reached: before the first of the month, as the approver reads', () => {
  const w = CALENDAR_MONTH_WORDS;
  const { use, text } = billedByMonth(
    { day: 100, month: 1000 },
    {
      plan: {
        schedule: {
          kind: 'calendarMonth',
          boundaryMinutes: 0,
          orWhen: 'priceReached',
        },
      },
    },
    '2027-01-05T00:00',
    '2027-03-01T00:00',
  );
  // Nine started days are 900.00; the tenth reaches the price of the month.
  assert.equal(review(use, at('2027-01-13T12:00')).status, 'notDue');
  const early = review(use, at('2027-01-14T12:00'));
  assert.ok(early.status === 'due');
  assert.equal(early.quote.lines[0]!.differenceCents, '100000');
  assert.equal(
    early.cycle!.end,
    new Date(at('2027-02-01T00:00')).toISOString(),
  );
  says(text, [w.cutOrReached, w.whole, w.together]);
  assert.ok(text.includes(PRICE_REACHED_WORDS), text);
});

test('a cap, a ladder and time paid in advance get only the sentences that are true of them', () => {
  const w = CALENDAR_MONTH_WORDS;
  const read = (prices: Prices, terms: Terms) =>
    approverReads(planFor(prices, 'calendarMonth', false, terms).plan);
  says(
    read(
      { day: 100, month: 1000 },
      { time: { cap: { rate: 'day', times: 5 } } },
    ),
    [w.cut, w.together],
  );
  const ladder = read(
    { day: 100, month: 1000 },
    { time: { combination: { rule: 'ladder', capAtNextTier: false } } },
  );
  says(ladder, [w.cut]);
  assert.ok(!ladder.includes('Best price'), ladder);
  // The time left after whole months is charged by the day, for the part used:
  // 2.5 days, and no second month.
  const part = billedByMonth(
    { day: 100, month: 1000 },
    {
      time: {
        combination: { rule: 'ladder', capAtNextTier: false },
        partial: { day: 'prorate' },
      },
    },
    '2027-01-01T00:00',
    '2027-02-03T12:00',
  );
  assert.deepEqual(part.bills, [1000, 250]);
  assert.ok(
    part.text.includes(
      'A period only partly used: day charged for the part used.',
    ),
    `the approver reads that a month begun is charged whole: ${part.text}`,
  );
  // A plan billed in advance needs a bound source, so its words are asked alone.
  assert.deepEqual(
    calendarMonthWords(
      { schedule: { kind: 'calendarMonth', boundaryMinutes: 0 } },
      { rates: { month: 'm' }, timing: { when: 'advance' } },
    ),
    [w.cutInAdvance, w.whole],
  );
});

test('the posted ticks round-trip, and only a tick is one', () => {
  const choice = { kind: 'priceRule' as const, ...rule() };
  const form = {
    previewBase: 'a'.repeat(64),
    ...Object.fromEntries(staffDesignControls(choice)),
  };
  assert.deepEqual(staffDesignChoice(form), choice);
  const months = { ...choice, eachPeriod: true };
  const posted = {
    previewBase: form.previewBase,
    ...Object.fromEntries(staffDesignControls(months)),
  };
  assert.deepEqual(staffDesignChoice(posted), months);
  assert.equal(staffDesignChoice({ ...form, designEachPeriod: 'yes' }), null);
  assert.equal(staffDesignChoice({ ...form, designAlso_week: 'on' }), null);
  assert.equal(staffDesignChoice({ ...form, designAlso_year: '1' }), null);
});

test('BATCH-255: a total through an earlier day is the same amount, without the searches behind its reasons', () => {
  const { plan, quote } = charge(38 * DAY);
  const { evidence } = quote.inputs;
  const through = (days: number) =>
    new Date(Date.parse(evidence.anchor) + days * DAY).toISOString();
  const { componentId, occurrence } = quote.lines[0]!;
  const owed = owedThrough(plan as never, evidence);
  for (const [days, cents] of [
    [7, '40000'],
    [14, '80000'],
    [21, '100000'],
    [28, '100000'],
  ] as const) {
    const whole = quoteBillingCycle(plan as never, evidence, through(days));
    const amounts = quoteBillingCycle(
      plan as never,
      evidence,
      through(days),
      false,
    );
    assert.ok(whole.timeWindows?.length);
    assert.equal(amounts.timeWindows, undefined);
    assert.deepEqual(amounts.lines, whole.lines);
    assert.equal(amounts.resultDigest, whole.resultDigest);
    assert.equal(
      owed(componentId, occurrence, Date.parse(through(days))),
      BigInt(cents),
    );
  }
});
