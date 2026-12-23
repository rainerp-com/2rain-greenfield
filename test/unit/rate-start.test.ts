/**
 * RATE-START-1: a rule with several time prices is priced as one stretch from
 * the first charged moment (`pricingWindow: 'serviceTerm'`), pure. The amount
 * is the cheapest combination of the whole time, whatever start was agreed;
 * it never falls as time grows, and every way of billing it in pieces ends
 * at the same total. The search it is compared with is this file's own.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BILLING_SERVICE_TERM_SURFACE_READER,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import {
  EMPTY_BILLING_COVERAGE,
  otherFormLines,
  usablePins,
} from '../../packages/canonical-model/src/billing-charge-set.js';
import {
  pricePlan,
  timeChargeWords,
} from '../../packages/customization/src/index.js';
import {
  quoteBillingService,
  replayBillingQuote,
} from '../../packages/domain/src/billing/quote.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import {
  at,
  atOnce,
  cheapest,
  DAY,
  FOUR,
  HOUR,
  inPieces,
  instantOf,
  planFor,
  review,
  SETS,
  sum,
  total,
  wallOf,
  ZONE,
  type Prior,
  type Use,
} from '../helpers/rate-start.js';

test('the owner’s examples: a late hand-over costs what the same time costs on time', () => {
  const agreed = at('2026-05-04T09:00');
  for (const [prices, late, out, cents] of [
    [{ day: 100, week: 400 }, HOUR, 35 * DAY, 200000],
    [FOUR, 3 * DAY, 31 * DAY, 100000],
    [FOUR, 19 * DAY, 21 * DAY, 100000],
    [FOUR, 2 * DAY, 30 * DAY, 100000],
  ] as const)
    assert.equal(
      total({ prices, agreed, out: agreed + late, back: agreed + late + out }),
      cents,
      'the hire is cut at a month or 4 weeks counted from the agreed start',
    );
  for (const [from, days, cents] of [
    ['2026-02-20T09:00', 39, 160000],
    ['2026-02-25T09:00', 38, 140000],
  ] as const) {
    const start = at(from);
    const back = instantOf(wallOf(start) + days * DAY);
    const use = { prices: FOUR, agreed: start, out: start, back };
    assert.equal(total(use), cents, 'a cheaper combination exists');
    assert.equal(cheapest(FOUR, start, [back])[0], cents);
    // Month by month stays what it was: a choice, and every rule approved.
    assert.equal(total({ ...use, eachPeriod: true }) > cents, true);
  }
});

test('three weekly bills and a monthly one add up to the whole', () => {
  const agreed = at('2026-05-04T09:00');
  for (const late of [0, 3 * DAY]) {
    const use = {
      prices: FOUR,
      agreed,
      out: agreed + late,
      back: agreed + late + 31 * DAY,
    };
    for (const schedule of ['days7', 'month'] as const)
      assert.equal(
        sum(inPieces({ ...use, schedule })),
        total(use),
        'the pieces do not add up to the whole',
      );
  }
});

test('a later return and a corrected hand-over are rated again as a whole', () => {
  const agreed = at('2026-05-04T09:00');
  for (const prices of SETS)
    for (const late of [HOUR, 3 * DAY, 19 * DAY]) {
      const first = {
        prices,
        agreed,
        out: agreed + late,
        back: agreed + late + 20 * DAY,
      };
      const quote = atOnce(first);
      const line = quote.lines[0]!;
      const prior: Prior = {
        cents: BigInt(line.entitlementCents),
        occurrence: line.occurrence,
        periodStart: line.servicePeriodEnd,
        pins: quote.terms,
        pricedAt: quote.pricedAt,
      };
      for (const corrected of [
        { ...first, back: first.back + 11 * DAY },
        { ...first, out: first.out - HOUR },
        { ...first, out: first.out - HOUR, back: first.back + 2 * DAY },
      ]) {
        const again = review(corrected, corrected.back + DAY, prior);
        assert.ok(again.status === 'due');
        const now = again.quote.lines[0]!;
        assert.equal(Number(now.entitlementCents), total(corrected));
        assert.equal(
          BigInt(now.differenceCents),
          BigInt(total(corrected)) - prior.cents,
          'the correction is not the difference to what was billed',
        );
      }
    }
});

test('the evidence names the start that was used, and a replay from it gives the same bytes', () => {
  for (const agreed of ['2026-05-04T09:00', '2026-10-31T01:30']) {
    const start = at(agreed);
    // The second half past one of the autumn clock change.
    const out = agreed.includes('10-31') ? start + 25 * HOUR : start + HOUR;
    const use = { prices: FOUR, agreed: start, out, back: out + 40 * DAY };
    const quote = atOnce(use);
    const [window, ...more] = quote.lines[0]!.derivation as {
      start: string;
    }[];
    assert.equal(more.length, 0);
    assert.equal(window!.start, new Date(out).toISOString());
    assert.equal(quote.terms[0]!.opening, window!.start);
    const stored = JSON.parse(JSON.stringify(quote)) as typeof quote;
    assert.equal(replayBillingQuote(stored).resultDigest, quote.resultDigest);
    assert.throws(() =>
      replayBillingQuote({
        ...stored,
        calendar: { ...stored.calendar, pricing: [] },
      } as never),
    );
  }
});

test('the prices of the day the time begins stay to its end; month by month a new price arrives', () => {
  const agreed = at('2026-05-04T09:00');
  const use = {
    prices: FOUR,
    agreed,
    out: agreed + DAY,
    back: agreed + 71 * DAY,
    repriced: {
      at: agreed + 5 * DAY,
      prices: { hour: 50, day: 200, week: 800, month: 2000 },
    },
  };
  assert.equal(total(use), total({ ...use, repriced: undefined! }));
  assert.ok(total({ ...use, eachPeriod: true }) > total(use));
  // Prices that start between the agreed start and the hand-over count.
  const early = { ...use.repriced, at: agreed + HOUR };
  assert.equal(total({ ...use, repriced: early }), 2 * total(use));
});

test('a corrected hand-over keeps the prices that were billed, whatever was published since', () => {
  const agreed = at('2026-05-04T09:00');
  const billed = {
    prices: FOUR,
    agreed,
    out: agreed + HOUR,
    back: agreed + HOUR + 21 * DAY,
  };
  const first = atOnce(billed);
  const line = first.lines[0]!;
  const prior: Prior = {
    cents: BigInt(line.entitlementCents),
    occurrence: line.occurrence,
    periodStart: line.servicePeriodEnd,
    pins: first.terms,
    pricedAt: first.pricedAt,
  };
  assert.equal(prior.cents, 100000n);
  for (const factor of [2, 0.5])
    for (const [moved, longer, cents] of [
      [10 * 60_000, 0, 100000],
      [-10 * 60_000, 0, 100000],
      [3 * DAY, 0, 100000],
      // More time at the prices that were billed: a month and a week.
      [HOUR, 17 * DAY, 140000],
    ] as const) {
      const corrected = {
        ...billed,
        out: billed.out + moved,
        back: billed.back + longer,
        // New prices with an earlier “Applies from”, published after the bill.
        repriced: {
          at: agreed - 3 * DAY,
          prices: Object.fromEntries(
            Object.entries(FOUR).map(([unit, price]) => [unit, price * factor]),
          ),
        },
      };
      const again = review(corrected, corrected.back + DAY, prior);
      assert.ok(again.status === 'due');
      const now = again.quote.lines[0]!;
      assert.equal(
        Number(now.entitlementCents),
        cents,
        'a corrected hand-over charged the billed time at other prices',
      );
      assert.equal(now.differenceCents, String(cents - 100000));
      assert.equal(again.quote.pricedAt, first.pricedAt);
      const stored = JSON.parse(
        JSON.stringify(again.quote),
      ) as typeof again.quote;
      assert.equal(
        replayBillingQuote(stored).resultDigest,
        again.quote.resultDigest,
      );
      // Nothing billed: the prices of the corrected day.
      const fresh = atOnce(corrected);
      assert.equal(Number(fresh.lines[0]!.entitlementCents), cents * factor);
      // Without the pin it names, the evidence is refused.
      assert.throws(
        () =>
          review(corrected, corrected.back + DAY, {
            ...prior,
            pins: prior.pins.map((pin) => ({
              ...pin,
              opening: new Date(agreed - DAY).toISOString(),
            })),
          }),
        /Billed prices require their pinned billing terms/u,
      );
    }
  assert.throws(
    () =>
      review({ ...billed, eachPeriod: true }, billed.back + DAY, {
        ...prior,
        cents: 0n,
      }),
    /Only a continuous pricing window keeps billed prices/u,
  );
});

test('a rule made again in its other form sees the time its earlier form billed', () => {
  const agreed = at('2026-05-04T09:00');
  const fence = { recordId: 'hire', revision: 1, cursor: '1' };
  for (const late of [0, HOUR])
    for (const eachPeriod of [false, true]) {
      const use = {
        prices: FOUR,
        agreed,
        out: agreed + late,
        back: agreed + late + 21 * DAY,
      };
      const first = atOnce({ ...use, eachPeriod });
      const line = {
        lineId: 'l',
        documentId: 'd',
        chargeSetId: 's',
        componentId: 'time_rates',
        occurrence: first.lines[0]!.occurrence,
        periodStart: new Date(agreed).toISOString(),
        periodEnd: first.lines[0]!.servicePeriodEnd,
        cents: first.lines[0]!.entitlementCents,
        issued: true,
        released: false,
        // As Generate keeps it with the line.
        fence: {
          ...fence,
          ...(first.pricedAt && { pricedAt: first.pricedAt }),
        },
      };
      const own = planFor(FOUR, 'end', eachPeriod).plan;
      const other = planFor(FOUR, 'end', !eachPeriod).plan;
      assert.deepEqual(otherFormLines([line], own), []);
      assert.deepEqual(
        otherFormLines([line], other),
        [line],
        'time billed under the other form of the rule was not seen',
      );
      assert.deepEqual(
        otherFormLines([{ ...line, released: true }], other),
        [],
      );
      // A fee beside the time was never priced by a window.
      const fee = { ...line, componentId: 'fee', fence };
      assert.deepEqual(otherFormLines([fee], own), []);
      assert.deepEqual(otherFormLines([fee], other), []);

      // The pins of the earlier form stay while a line is live, and go with
      // the last one: the rule cannot read the prices they name.
      const coverage = (released: boolean) => ({
        ...EMPTY_BILLING_COVERAGE,
        termPins: first.terms,
        lines: [{ ...line, released }],
      });
      const pins = (released: boolean, tables: typeof first) =>
        usablePins(coverage(released), fence, tables.inputs.evidence.tables);
      const again = atOnce({ ...use, eachPeriod: !eachPeriod });
      assert.deepEqual(pins(false, again), first.terms);
      assert.deepEqual(pins(true, again), []);
      assert.deepEqual(pins(true, first), first.terms);
    }
});

test('one price keeps its plan and its months, and older plans their reader', () => {
  const agreed = at('2026-05-04T09:00');
  const one = { week: 400 };
  assert.equal(
    'pricingWindow' in
      pricePlan({
        name: 'x',
        unit: 'week',
        schedule: 'end',
        currency: 'CAD',
      }),
    false,
    'a rule with one price was moved too',
  );
  // Five weeks at one week price keep the month edge (2,400.00).
  assert.equal(
    total({ prices: one, agreed, out: agreed, back: agreed + 35 * DAY }),
    240000,
    'a rule with one price was moved too',
  );
  const floor = (eachPeriod: boolean) =>
    billingReleaseTerms([planFor(FOUR, 'end', eachPeriod).plan]).floor;
  assert.equal(floor(false), BILLING_SERVICE_TERM_SURFACE_READER);
  assert.ok(floor(true) < BILLING_SERVICE_TERM_SURFACE_READER);
});

test('the words say which start was used', () => {
  const agreed = at('2026-05-04T09:00');
  const say = (use: Use) => {
    const { plan } = planFor(use.prices, 'end', use.eachPeriod);
    const quote = atOnce(use);
    return timeChargeWords(
      { ...plan, bindings: { agreedInterval: { zone: ZONE } } } as never,
      quote.timeWindows!,
      { before: '0', now: quote.lines[0]!.entitlementCents },
    );
  };
  const use = {
    prices: FOUR,
    agreed,
    out: agreed + HOUR,
    back: agreed + 21 * DAY + HOUR,
  };
  assert.equal(
    say(use),
    '3 weeks, counted from the hand-over on 4 May, 10:00: monthly rate 1,000.00, cheaper than 3 x 400.00.',
  );
  assert.equal(
    say({ ...use, eachPeriod: true }),
    '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
  );
  // Two years, every price used: still told on one line.
  const long = say({ ...use, back: use.out + 710 * DAY + 5 * HOUR });
  assert.match(
    long!,
    /^\d+ days 5 hours, counted from the hand-over on 4 May, 10:00: /u,
  );
});

test('two years with four prices, billed weekly, stay far inside the step limit', (t) => {
  const agreed = at('2026-05-04T09:00');
  for (const years of [1, 2]) {
    const use = {
      prices: { hour: 7.13, day: 99.37, week: 401.11, month: 1003.3 },
      schedule: 'days7',
      agreed,
      out: agreed + 3 * DAY + 5 * HOUR + 17 * 60_000,
      back: agreed + years * 366 * DAY,
    } as const;
    // The last weekly bill rates all of the time again: the longest search.
    const first = review(use, agreed + 8 * DAY);
    assert.ok(first.status === 'due');
    const cents = BigInt(first.quote.lines[0]!.entitlementCents);
    const began = performance.now();
    const result = review(use, use.back + DAY, {
      cents,
      occurrence: first.quote.lines[0]!.occurrence,
      periodStart: new Date(use.back - DAY).toISOString(),
      pins: first.quote.terms,
    });
    assert.ok(result.status === 'due');
    t.diagnostic(
      `${String(years)} year(s): ${String(Math.round(performance.now() - began))} ms for the last bill`,
    );
  }
});

/** A plan with other terms beside several rates, for its agreed time. */
function termed(
  time: Record<string, unknown>,
  over: {
    readonly days: number;
    readonly values?: Readonly<Record<string, string>>;
    readonly quantities?: Readonly<Record<string, string>>;
    readonly pauses?: readonly (readonly [number, number])[];
    readonly components?: readonly Record<string, unknown>[];
    readonly usage?: string;
  },
) {
  const money = { day: '100', week: '400', month: '1000', ...over.values };
  const start = at('2026-02-25T09:00');
  const on = (days: number) =>
    new Date(instantOf(wallOf(start) + days * DAY)).toISOString();
  const { plan, digest } = compileRatePlan({
    schemaVersion: 'v6',
    id: 'Terms',
    version: '1',
    currency: 'CAD',
    serviceUnit: 'each',
    pricingWindow: 'serviceTerm',
    schedule: { kind: 'onServiceEnd' },
    slots: [
      ...Object.keys(money).map((id) => ({
        id,
        kind: 'money',
        currency: 'CAD',
        scale: 2,
      })),
      ...Object.keys(over.quantities ?? {}).map((id) => ({
        id,
        kind: 'quantity',
        unit: 'h',
        scale: 0,
      })),
    ],
    components: [
      {
        id: 'time',
        kind: 'time',
        base: 'serviceInterval',
        stage: 'beforeMinimum',
        taxClassification: 'standard',
        rates: { day: 'day', week: 'week', month: 'month' },
        ...time,
      },
      ...(over.components ?? []),
    ],
  });
  const quote = quoteBillingService(plan, {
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
    anchor: on(0),
    periodStart: on(0),
    serviceEnd: on(over.days),
    asOf: on(over.days),
    basis: 'agreed',
    bands: [
      {
        id: 'b',
        quantity: '1',
        intervals: [
          { id: 'b', revision: '1', start: on(0), end: on(over.days) },
        ],
      },
    ],
    pauses: (over.pauses ?? []).map(([from, to], k) => ({
      id: `p${String(k)}`,
      revision: '1',
      start: on(from),
      end: on(to),
    })),
    usage: over.usage
      ? [
          {
            id: 'u',
            revision: '1',
            streamId: 'meter',
            unit: 'h',
            at: on(1),
            quantity: over.usage,
          },
        ]
      : [],
    tables: [
      {
        schemaVersion: 'northstar.billing-rate-table/v1',
        version: 'v1',
        planDigest: digest,
        currency: 'CAD',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
        selector: { kind: 'base' },
        values: { ...money, ...over.quantities },
        publishedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    assignments: [],
    allocations: [],
  });
  assert.equal(
    replayBillingQuote(JSON.parse(JSON.stringify(quote)) as typeof quote)
      .resultDigest,
    quote.resultDigest,
  );
  return quote;
}
const cents = (quote: ReturnType<typeof termed>, id = 'time') =>
  Number(quote.lines.find((l) => l.componentId === id)?.entitlementCents);

test('the one stretch combines with minimums, a cap, pauses, other combinations and allowances', () => {
  // A minimum is worked out on the same stretch; a cap is for all of it.
  const week = { minimumDuration: { period: 'week', count: 1 } };
  assert.equal(cents(termed(week, { days: 2 })), 40000);
  const months = { minimumDuration: { period: 'month', count: 2 } };
  assert.equal(cents(termed(months, { days: 2 })), 200000);
  assert.equal(cents(termed(months, { days: 75 })), 280000);
  const cap = { cap: 'cap' };
  assert.equal(
    cents(termed(cap, { days: 100, values: { cap: '1500' } })),
    150000,
  );
  // A pause at the start is not charged: the stretch begins after it.
  const paused = termed({}, { days: 23, pauses: [[0, 2]] });
  assert.equal(cents(paused), 100000);
  assert.deepEqual(paused.timeWindows![0]!.from, {
    at: new Date(at('2026-02-27T09:00')).toISOString(),
    kind: 'firstCharged',
  });
  // A pause in the middle: 40 days, 2 of them not charged.
  assert.equal(cents(termed({}, { days: 40, pauses: [[10, 12]] })), 140000);
  // Ladder: whole months from the day each begins (25 February to 25 March to
  // 25 April), then weeks, then days.
  const ladder = { combination: { rule: 'ladder', capAtNextTier: false } };
  assert.equal(cents(termed(ladder, { days: 28 + 31 + 9 })), 260000);
  // Pro rata: the month price for one month and 14 of the next 31 days.
  assert.equal(
    cents(termed({ combination: { rule: 'prorate' } }, { days: 42 })),
    145161,
  );
  const meter = (allowanceBasis: Record<string, unknown>) => ({
    components: [
      {
        id: 'hours',
        kind: 'meter',
        stage: 'afterCapBeforeTax',
        taxClassification: 'standard',
        streamId: 'meter',
        unit: 'h',
        overageRate: 'over',
        allowanceBasis,
      },
    ],
  });
  // One allowance for the whole stretch.
  assert.equal(
    cents(
      termed(
        {},
        {
          days: 38,
          usage: '100',
          values: { over: '2' },
          quantities: { included: '60' },
          ...meter({ kind: 'perPricingWindow', quantity: 'included' }),
        },
      ),
      'hours',
    ),
    8000,
  );
  // One for each charged block: 38 days are a week and a month, the
  // blocks of 1,400.00: 160 + 40 included hours.
  assert.equal(
    cents(
      termed(
        {},
        {
          days: 38,
          usage: '210',
          values: { over: '2' },
          quantities: { d: '8', w: '40', m: '160' },
          ...meter({
            kind: 'perBilledPeriod',
            timeComponent: 'time',
            quantities: { day: 'd', week: 'w', month: 'm' },
          }),
        },
      ),
      'hours',
    ),
    2000,
  );
});
