/**
 * FEE-28-1: percentages of the time charged, beside prices that are billed as
 * soon as the 28-day price is reached, pure. Every fee is compared with this
 * file's own arithmetic on the whole cents of the time amount.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BILLING_PRICE_REACHED_SURFACE_READER,
  BILLING_REACHED_PERCENTAGE_SURFACE_READER,
  BillingPlanSchema,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import { otherFormLines } from '../../packages/canonical-model/src/billing-charge-set.js';
import type { BillingQuoteEvidence } from '../../packages/canonical-model/src/billing-evidence.js';
import {
  planPriceUnits,
  pricePlan,
} from '../../packages/customization/src/index.js';
import {
  overBilledWords,
  percentageChargeWords,
  priceWords,
  slotsInOrder,
  slotWords,
} from '../../packages/customization/src/rate-price-words.js';
import { reviewArrearsCharges } from '../../packages/domain/src/billing/arrears.js';
import { replayBillingQuote } from '../../packages/domain/src/billing/quote.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { at, DAY, HOUR, ZONE } from '../helpers/rate-start.js';

const CHOICE = {
  name: 'Time rates',
  unit: 'day',
  also: ['week', 'fourWeek'],
  schedule: 'days28Reached',
  currency: 'CAD',
} as const;
const authored = pricePlan({ ...CHOICE, percentages: ['Waiver', 'Eco fee'] });
const { plan, digest } = compileRatePlan(authored);
const PRICES = {
  day: '100',
  week: '400',
  fourWeek: '1000',
  waiver_percent: '12',
  eco_fee_percent: '2',
};
const start = at('2026-05-04T10:00');
const iso = (ms: number) => new Date(ms).toISOString();

interface State {
  readonly allocations: BillingQuoteEvidence['allocations'];
  readonly pins: NonNullable<BillingQuoteEvidence['termPins']>;
  readonly periodStart: string;
}
type Unit = {
  readonly out: number;
  readonly back: number;
  readonly quantity?: string;
  readonly pause?: readonly [number, number];
};
function press(
  asOf: number,
  units: readonly Unit[],
  prior?: State,
  values: Record<string, string> = PRICES,
) {
  const ended = units.every((unit) => unit.back <= asOf);
  const evidence = {
    schemaVersion: 'northstar.billing-quote-evidence/v1',
    tenantId: '00000000-0000-4000-8000-000000000001',
    environmentId: '00000000-0000-4000-8000-000000000002',
    companyId: '00000000-0000-4000-8000-000000000003',
    serviceId: '00000000-0000-4000-8000-000000000004',
    sourceQueryId: 'source',
    sourceRevision: '1',
    cursor: '1',
    release: 'r',
    customerId: 'c',
    currency: 'CAD',
    serviceUnit: 'each',
    zone: ZONE,
    anchor: iso(start),
    periodStart: prior?.periodStart ?? iso(start),
    serviceEnd: ended ? iso(Math.max(...units.map((u) => u.back))) : null,
    asOf: iso(asOf),
    basis: 'actual',
    bands: units.map((unit, k) => ({
      id: `b${String(k)}`,
      quantity: unit.quantity ?? '1',
      intervals: [
        {
          id: `leg${String(k)}`,
          revision: '1',
          start: iso(unit.out),
          end: unit.back > asOf ? null : iso(unit.back),
        },
      ],
    })),
    pauses: units.flatMap((unit, k) =>
      unit.pause
        ? [
            {
              id: `p${String(k)}`,
              revision: '1',
              bandId: `b${String(k)}`,
              start: iso(unit.pause[0]),
              end: iso(unit.pause[1]),
            },
          ]
        : [],
    ),
    usage: [],
    tables: [
      {
        schemaVersion: 'northstar.billing-rate-table/v1',
        version: 'v1',
        planDigest: digest,
        currency: 'CAD',
        effectiveFrom: '2023-01-01T00:00:00.000Z',
        selector: { kind: 'base' },
        values,
        publishedAt: '2023-01-02T00:00:00.000Z',
      },
    ],
    assignments: [],
    allocations: prior?.allocations ?? [],
    ...(prior?.pins.length && { termPins: prior.pins }),
  } as unknown as BillingQuoteEvidence;
  const review = reviewArrearsCharges(plan, evidence, undefined, {
    checkpoint: prior !== undefined,
  });
  if (review.status !== 'due')
    return {
      lines: [],
      cents: {} as Record<string, number>,
      state: prior,
      review,
    };
  const { quote } = review;
  const cents: Record<string, number> = {};
  for (const line of quote.lines)
    cents[line.componentId] =
      (cents[line.componentId] ?? 0) + Number(line.differenceCents);
  const end = review.cycle!.end;
  return {
    lines: quote.lines,
    cents,
    review,
    state: {
      allocations: quote.lines.map((line) => ({
        componentId: line.componentId,
        occurrence: line.occurrence,
        allocatedCents: line.entitlementCents,
        reservedCents: '0',
      })),
      pins: quote.terms,
      periodStart:
        prior && Date.parse(prior.periodStart) > Date.parse(end)
          ? prior.periodStart
          : end,
    } satisfies State,
  };
}
const FULL = { time_rates: 100000, waiver: 12000, eco_fee: 2000 };
const NOTHING = { time_rates: 0, waiver: 0, eco_fee: 0 };
const out = (back = Infinity): Unit[] => [{ out: start, back }];

test('the owner’s example: after 18 days 1,000.00, 120.00 and 20.00 for the whole 28 days, once', () => {
  assert.equal(press(start + 14 * DAY, out()).review.status, 'notDue');
  const bill = press(start + 18 * DAY, out());
  assert.deepEqual(bill.cents, FULL);
  for (const line of bill.lines)
    assert.deepEqual(
      [line.servicePeriodStart, line.servicePeriodEnd],
      [iso(start), iso(start + 28 * DAY)],
    );
  for (const later of [18 * DAY, 20 * DAY, 28 * DAY - 1])
    assert.deepEqual(press(start + later, out(), bill.state).cents, NOTHING);
  // Back on day 20: nothing more, nothing back, then or later.
  for (const later of [20 * DAY, 40 * DAY]) {
    const { cents } = press(start + later, out(start + 20 * DAY), bill.state);
    assert.ok(Object.values(cents).every((amount) => amount === 0));
  }
  assert.ok(bill.review.status === 'due');
  replayBillingQuote(bill.review.quote);
});

test('the second period starts on day 29: its fees are for its own time only', () => {
  const first = press(start + 18 * DAY, out());
  const back = start + 30 * DAY;
  const second = press(start + 31 * DAY, out(back), first.state);
  assert.deepEqual(second.cents, {
    time_rates: 20000,
    waiver: 2400,
    eco_fee: 400,
  });
  assert.equal(second.lines[0]!.servicePeriodStart, iso(start + 28 * DAY));
});

test('two things out for different times: every fee is of its own time', () => {
  const units = [
    { out: start, back: Infinity },
    { out: start + 3 * DAY, back: Infinity },
  ];
  // The later one has not reached its price yet, so neither is billed.
  assert.equal(press(start + 16 * DAY, units).review.status, 'notDue');
  const bill = press(start + 20 * DAY, units);
  assert.deepEqual(bill.cents, {
    time_rates: 200000,
    waiver: 24000,
    eco_fee: 4000,
  });
  assert.equal(bill.lines.length, 6);
});

test('a pause holds the time and its fees back together; two of a kind pay for two', () => {
  const day = (from: number, to: number) =>
    [start + from * DAY, start + to * DAY] as const;
  const paused = [{ out: start, back: Infinity, pause: day(4, 7) }];
  assert.equal(press(start + 18 * DAY, paused).review.status, 'notDue');
  assert.deepEqual(press(start + 18 * DAY + HOUR, paused).cents, FULL);
  // Entered late: 14 days are owed, 800.00, of the 1,000.00 billed.
  const bill = press(start + 18 * DAY, out());
  const late = press(
    start + 20 * DAY,
    [{ out: start, back: start + 20 * DAY, pause: day(4, 10) }],
    bill.state,
  );
  assert.ok('overBilled' in late.review);
  assert.deepEqual(late.review.overBilled, { cents: '22800', goesOn: false });
  assert.deepEqual(
    press(start + 18 * DAY, [{ out: start, back: Infinity, quantity: '2' }])
      .cents,
    { time_rates: 200000, waiver: 24000, eco_fee: 4000 },
  );
});

test('rounding: any split of a hire adds up to the fee on the whole, half a cent up', () => {
  const values = {
    day: '33.33',
    week: '133.37',
    fourWeek: '333.35',
    waiver_percent: '12.5',
    eco_fee_percent: '1.75',
  };
  const fee = (cents: number, hundredths: number) =>
    Math.floor((cents * hundredths + 5000) / 10000);
  for (const days of [3, 16, 27, 29, 33, 45, 57, 80]) {
    const units = out(start + days * DAY);
    let state: State | undefined;
    const sum = { ...NOTHING };
    // Pressed every second day and after the end.
    for (let day = 1; day <= days + 4; day += 2)
      for (let again = 0; again < 3; again++) {
        const bill = press(start + day * DAY + HOUR, units, state, values);
        for (const [id, cents] of Object.entries(bill.cents)) {
          assert.ok(cents >= 0, 'a bill took back what an earlier one charged');
          sum[id as keyof typeof sum] += cents;
        }
        if (!bill.cents.time_rates)
          assert.ok(
            !bill.cents.waiver && !bill.cents.eco_fee,
            'a fee is billed without its time',
          );
        state = bill.state;
      }
    assert.deepEqual(
      [sum.waiver, sum.eco_fee],
      [fee(sum.time_rates, 1250), fee(sum.time_rates, 175)],
      `${String(days)} days: the fees do not add up to those on the whole`,
    );
  }
});

test('the rounding of the worked example: 40.00 and then 40.01 of 333.37 twice', () => {
  const values = { ...PRICES, day: '50', week: '100', fourWeek: '333.37' };
  const first = press(start + 28 * DAY, out(), undefined, values);
  assert.deepEqual([first.cents.time_rates, first.cents.waiver], [33337, 4000]);
  const second = press(start + 56 * DAY, out(), first.state, values);
  assert.deepEqual(
    [second.cents.time_rates, second.cents.waiver],
    [33337, 4001],
  );
});

test('refused in words: a fee on a fee, a minimum, a maximum, a part of the lines, metered use beside it', () => {
  const [time, waiver, eco] = authored.components as readonly object[] as [
    object,
    object,
    object,
  ];
  const why = (
    components: readonly object[],
    slots: object = authored.slots,
  ) => {
    const parsed = BillingPlanSchema.safeParse({
      ...authored,
      components,
      slots,
    });
    return parsed.success
      ? ''
      : parsed.error.issues.map((i) => i.message).join();
  };
  assert.equal(why([time, waiver, eco]), '');
  assert.match(
    why([
      time,
      waiver,
      { ...eco, base: { componentId: 'waiver', stage: 'gross' } },
    ]),
    /names one non-percentage component as its base/u,
  );
  for (const key of ['minimumMoney', 'cap', 'lines'])
    assert.match(
      why([time, waiver, { ...eco, [key]: 'day' }]),
      new RegExp(
        `whole of one component and holds no ${key}: a minimum could`,
        'u',
      ),
    );
  assert.match(
    why([time, waiver, eco, { ...time, id: 'second' }]),
    /percentages of them, only/u,
  );
});

test('the prices are told in full, the percentages by their names, and only for such a rule', () => {
  const parsed = BillingPlanSchema.parse(authored);
  assert.deepEqual(
    planPriceUnits(parsed)?.map((unit) => unit.unit),
    ['day', 'week', 'fourWeek'],
  );
  assert.deepEqual(
    slotsInOrder({ ...parsed, slots: [...parsed.slots].reverse() })
      .slice(0, 3)
      .map((slot) => slot.id),
    ['day', 'week', 'fourWeek'],
  );
  assert.deepEqual(priceWords(parsed, { values: PRICES }), [
    'CAD 100.00 per day',
    'CAD 400.00 per week',
    'CAD 1000.00 per 4 weeks (28 days)',
    '12 % for Waiver, of the time charged',
    '2 % for Eco fee, of the time charged',
  ]);
  // Any other rule with a percentage reads as it always did.
  const other = BillingPlanSchema.parse({
    ...authored,
    schedule: { kind: 'fixedDays', days: 28 },
  });
  assert.equal(planPriceUnits(other), null);
  assert.equal(
    slotWords(other, other.slots[3]!),
    'for waiver percent, with the rule’s other terms',
  );
  const first = press(start + 18 * DAY, out());
  const second = press(start + 31 * DAY, out(start + 30 * DAY), first.state);
  const said = (bill: ReturnType<typeof press>) =>
    bill.lines
      .filter((line) => line.componentId === 'waiver')
      .map((line) =>
        percentageChargeWords(line, bill.lines, {
          before: line.allocatedCents,
        }),
      );
  assert.deepEqual(said(first), [
    'Waiver: 12 % of 1,000.00 for the time charged.',
  ]);
  assert.deepEqual(said(second), [
    'Waiver: 12 % of 1,200.00 for the time charged since the start; 120.00 of this percentage is billed already.',
  ]);
  assert.match(
    overBilledWords({ cents: '11400', goesOn: true }, true),
    /^Billed 114\.00 \(with its percentages\) more than the time costs so far;/u,
  );
});

test('a rule without percentages keeps its bytes and its reader; one with them takes its own', () => {
  const { percentages: _none, ...plain } = { ...CHOICE, percentages: [] };
  void _none;
  assert.equal(
    JSON.stringify(pricePlan({ ...CHOICE, percentages: [] })),
    JSON.stringify(pricePlan(plain)),
  );
  assert.doesNotMatch(JSON.stringify(pricePlan(plain)), /timing|percent/u);
  assert.equal(
    billingReleaseTerms([pricePlan(plain)]).floor,
    BILLING_PRICE_REACHED_SURFACE_READER,
  );
  assert.equal(
    billingReleaseTerms([authored]).floor,
    BILLING_REACHED_PERCENTAGE_SURFACE_READER,
  );
  assert.throws(
    () => pricePlan({ ...CHOICE, schedule: 'days28', percentages: ['Waiver'] }),
    /only for prices that are billed at least every 28 days/u,
  );
});

test('time billed while the rule had other percentages is of another form', () => {
  const line = (percentages?: readonly string[]) => ({
    componentId: 'time_rates',
    released: false,
    fence: {
      recordId: 'r',
      revision: 1,
      cursor: '1',
      pricedAt: iso(start),
      reached: true as const,
      ...(percentages && { percentages }),
    },
  });
  const plain = pricePlan(CHOICE);
  const both = ['eco_fee', 'waiver'];
  for (const [billed, rule, other] of [
    [line(), plain, 0],
    [line(), authored, 1],
    [line(both), authored, 0],
    [line(['waiver']), authored, 1],
    [line(both), plain, 1],
  ] as const)
    assert.equal(
      otherFormLines([billed], rule).length,
      other,
      'a fee would be charged on time invoiced without it',
    );
});
