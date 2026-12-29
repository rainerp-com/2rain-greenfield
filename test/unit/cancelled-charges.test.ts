/**
 * CANCELLED-CHARGES-1: a price by time and an amount that repeats stop when the
 * billed record is cancelled. The days before stay owed; opened again, it is
 * charged on from then and never for the time between. The amounts here are
 * the calculation's own; the same presses on a page are the PostgreSQL files.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  calledOffWords,
  chargeCalledOffOf,
  chargeSoFarOf,
  dueNote,
} from '../../packages/canonical-model/src/billing-running-charge.js';
import { chargeTogether } from '../../packages/canonical-model/src/billing-together.js';
import {
  staysCalledOff,
  type StageBook,
} from '../../packages/canonical-model/src/billed-moves.js';
import {
  billedBeforeCalledOff,
  calledOffSpans,
} from '../../packages/canonical-model/src/called-off.js';
import { billStageChanges } from '../../packages/customization/src/bill-stage-words.js';
import type { BillingQuoteEvidence } from '../../packages/canonical-model/src/billing-evidence.js';
import {
  pricePlan,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import {
  reviewArrearsCharges,
  type ServiceUseInput,
} from '../../packages/domain/src/billing/arrears.js';
import { aheadPlan } from '../helpers/credit-ahead-plan.js';
import { replayBillingQuote } from '../../packages/domain/src/billing/quote.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import {
  calledOffTimes,
  together,
  within,
} from '../../packages/postgres-provider/src/called-off-times.js';

const ZONE = 'America/Edmonton';
const DAY = 86_400_000;
/** 4 May 2026, 10:00 in the company's zone. */
const START = Date.parse('2026-05-04T16:00:00.000Z');
const at = (days: number) => new Date(START + days * DAY).toISOString();

type Off = readonly (readonly [number, number | null])[];
interface Ask {
  readonly plan: unknown;
  readonly values: Readonly<Record<string, string>>;
  readonly now: number;
  readonly end?: number;
  readonly off?: Off;
  /** Out from and back; the rule then bills by the use. */
  readonly out?: readonly [number, number | null];
  readonly early?: NonNullable<ServiceUseInput['earlyReturn']>;
  readonly quantity?: string;
  /** Billed ahead to this day before it was cancelled. */
  readonly paid?: number;
}
/** Pressed until nothing is due: what each press bills, in cents. */
function bills(ask: Ask, before: readonly Billed[] = []) {
  const { plan, digest } = compileRatePlan(ask.plan as never);
  const off = ask.off?.map(([start, end]) => ({
    start: at(start),
    end: end === null ? null : at(end),
  }));
  const found: Billed[] = [...before];
  const pressed: Billed[] = [];
  let checkpoint = before.at(-1)?.until ?? at(0);
  let overBilled: string | undefined;
  for (let press = 0; ; press++) {
    assert.ok(press < 40, 'a press that never ends');
    const evidence = {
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
      anchor: at(0),
      periodStart: checkpoint,
      serviceEnd: ask.end === undefined ? null : at(ask.end),
      asOf: at(ask.now),
      basis: 'agreed',
      bands: [
        {
          id: 'b',
          quantity: ask.quantity ?? '1',
          intervals: [
            {
              id: 'i',
              revision: '1',
              start: at(0),
              end: ask.end === undefined ? null : at(ask.end),
            },
          ],
        },
      ],
      pauses: [],
      ...(off?.length && { calledOff: off }),
      // What was billed ahead before the first cancelling (`ask.paid`).
      ...(ask.paid && {
        billedAhead: off!.map((gap, k) => ({
          componentId: plan.components[0]!.id,
          start: gap.start,
          end: at(Math.min(ask.paid!, ask.off![k]![1] ?? Infinity)),
        })),
      }),
      usage: [],
      tables: [
        {
          schemaVersion: 'northstar.billing-rate-table/v1',
          version: 'v1',
          planDigest: digest,
          currency: 'CAD',
          effectiveFrom: '2026-01-01T00:00:00.000Z',
          selector: { kind: 'base' },
          values: ask.values,
          publishedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      assignments: [],
      allocations: [
        ...new Map(
          found.map((f) => [`${f.component} ${f.occurrence}`, f]),
        ).values(),
      ].map((f) => ({
        componentId: f.component,
        occurrence: f.occurrence,
        allocatedCents: String(
          found
            .filter(
              (o) =>
                o.component === f.component && o.occurrence === f.occurrence,
            )
            .reduce((sum, o) => sum + o.cents, 0),
        ),
        reservedCents: '0',
      })),
      ...(found.length && { termPins: found.at(-1)!.terms }),
    } as unknown as BillingQuoteEvidence;
    const use: ServiceUseInput | undefined = ask.out && {
      subjectId: 'slot',
      owner: { entityId: 'x', recordId: 's', companyId: 'c' },
      ...(ask.early && { earlyReturn: ask.early }),
      snapshot: {
        schemaVersion: 'northstar.service-use/v1',
        owner: { entityId: 'x', recordId: 's', companyId: 'c' },
        asOf: at(ask.now),
        cursor: '1',
        complete: true,
        engagements: [
          {
            id: 'booking',
            subjectId: 'slot',
            mode: 'actual',
            unit: 'each',
            legs: [
              {
                id: 'leg',
                revision: '1',
                start: at(ask.out[0]),
                end: ask.out[1] === null ? null : at(ask.out[1]),
                quantity: '1',
                unit: 'each',
              },
            ],
            pauses: [],
          },
        ],
      },
    };
    const review = reviewArrearsCharges(plan, evidence, use, {
      checkpoint: true,
    });
    if ('overBilled' in review && review.overBilled)
      overBilled = review.overBilled.cents;
    if (review.status !== 'due') break;
    // What was billed ahead is never named as too much.
    if (ask.paid)
      for (const line of review.quote.lines)
        assert.ok(
          BigInt(line.differenceCents) >= 0n,
          `${line.componentId}: ${line.differenceCents}`,
        );
    replayBillingQuote(review.quote);
    const lines = review.quote.lines
      .filter(({ differenceCents }) => BigInt(differenceCents) > 0n)
      .map((line) => ({
        component: line.componentId,
        occurrence: line.occurrence,
        cents: Number(line.differenceCents),
        until: review.cycle?.end ?? checkpoint,
        terms: review.quote.terms,
      }));
    const next = review.cycle?.end ?? checkpoint;
    if (!lines.length && Date.parse(next) <= Date.parse(checkpoint)) break;
    checkpoint = next;
    found.push(...lines);
    pressed.push(...lines);
  }
  return Object.assign(pressed, { overBilled });
}
interface Billed {
  readonly component: string;
  readonly occurrence: string;
  readonly cents: number;
  readonly until: string;
  readonly terms: unknown;
}
const cents = (all: readonly Billed[]) => all.map((one) => one.cents);
const total = (all: readonly Billed[]) =>
  all.reduce((sum, one) => sum + one.cents, 0);

const time = (
  units: readonly PriceRuleChoice['unit'][],
  schedule: PriceRuleChoice['schedule'],
  eachPeriod = false,
) =>
  pricePlan({
    name: 'Time',
    unit: units[0]!,
    also: units.slice(1) as never,
    schedule,
    eachPeriod,
    currency: 'CAD',
  });
const DAYS = time(['day'], 'days28');
const PRICE = { price: '100' };
/** 120.00 a day, 480.00 a week, 1,200.00 for 28 days, one stretch of time. */
const CARD = time(['day', 'week', 'fourWeek'], 'days28');
const REACHED = time(['day', 'week', 'fourWeek'], 'days28Reached');
const card = (plan: { readonly slots: readonly { readonly id: string }[] }) =>
  Object.fromEntries(
    plan.slots.map(({ id }, k) => [id, ['120', '480', '1200'][k]!]),
  );
/** Charged for twenty days at least, whenever it ends. */
const LEAST = {
  minimumTerm: { period: 'day', count: 20 },
  timing: { when: 'arrears' },
};
const CADENCE = { kind: 'fixedDays', days: 10 };
const fee = (more: Record<string, unknown> = {}, occurrence = {}) => ({
  schemaVersion: 'v6',
  id: 'Service',
  version: '1',
  currency: 'CAD',
  serviceUnit: 'each',
  schedule: CADENCE,
  slots: [{ kind: 'money', id: 'price', currency: 'CAD', scale: 2 }],
  components: [
    {
      id: 'service',
      kind: 'fixed',
      base: 'enrollment',
      stage: 'afterCapBeforeTax',
      taxClassification: 'standard',
      amount: 'price',
      occurrence: { kind: 'recurring', cadence: CADENCE, ...occurrence },
      ...more,
    },
  ],
});
/** The same rule bound to the agreed dates, or to the use of what is booked. */
const { bindings: BOUND } = aheadPlan({ keeps: true });
const byDates = <T extends object>(plan: T) => ({
  ...plan,
  bindings: { ...BOUND, arrearsSource: { kind: 'agreedInterval' } },
});
const byUse = <T extends object>(plan: T) => ({ ...plan, bindings: BOUND });
const ahead = (plan: { readonly components: readonly object[] }) => ({
  ...byDates(plan),
  components: plan.components.map((c) => ({
    ...c,
    timing: { when: 'advance' },
  })),
});
/** 09:00 and 23:30 on the day so many days after the start's. */
const NINE = -1 / 24;
const LATE = 13.5 / 24;

test('a price by day stops at 09:00 and at 23:30 of the company’s day; the days before stay owed', () => {
  const of = (cancelled: number, now: number) =>
    cents(
      bills({
        plan: DAYS,
        values: PRICE,
        now,
        end: 60,
        off: [[cancelled, null]],
      }),
    );
  assert.deepEqual(of(2 + NINE, 2), [20000]);
  assert.deepEqual(of(2 + LATE, 3), [30000]);
  assert.deepEqual(of(2 + LATE, 50), [30000], 'the days after it are charged');
  assert.deepEqual(of(30 + NINE, 90), [280000, 20000]);
  // Nobody cancelled it: 60 days.
  assert.deepEqual(
    cents(bills({ plan: DAYS, values: PRICE, now: 90, end: 60 })),
    [280000, 280000, 40000],
  );
});

test('a price by 28 days: the cheapest price of the time before, and nothing after', () => {
  const of = (cancelled: number) =>
    cents(
      bills({
        plan: CARD,
        values: card(CARD),
        now: 80,
        end: 90,
        off: [[cancelled, null]],
      }),
    );
  assert.deepEqual(of(9), [48000 + 24000]);
  assert.deepEqual(of(17), [120000]);
  assert.deepEqual(of(30), [120000, 24000]);
});

test('a price by calendar month: the days of the month it was cancelled in', () => {
  const plan = time(['month'], 'calendarMonth');
  const of = (cancelled: number) =>
    cents(
      bills({
        plan,
        values: { price: '1000' },
        now: 80,
        off: [[cancelled, null]],
      }),
    );
  // 28 of 31 days of May; by 10 June, 09:00, nine days of June, by 23:30 ten.
  assert.deepEqual(of(37 + NINE), [90323, 30000]);
  assert.deepEqual(of(37 + LATE), [90323, 33333]);
});

test('an amount that repeats: the period it was cancelled in, and no later one', () => {
  const of = (occurrence: object, off: Off | undefined) =>
    cents(
      bills({
        plan: fee({}, occurrence),
        values: PRICE,
        now: 50,
        end: 90,
        ...(off && { off }),
      }),
    );
  const whole = { feeProration: 'none' };
  assert.deepEqual(of({}, undefined), [10000, 10000, 10000, 10000, 10000]);
  assert.deepEqual(of(whole, [[12, null]]), [10000, 10000]);
  assert.deepEqual(
    of({ feeProration: 'activeCoverage' }, [[12, null]]),
    [10000, 2000],
  );
  // Opened again on day 34: two periods were over by then.
  assert.deepEqual(of(whole, [[12, 34]]), [10000, 10000, 10000, 10000]);
  assert.deepEqual(
    of({ feeProration: 'activeCoverage' }, [[12, 34]]),
    [10000, 2000, 6000, 10000],
  );
  // A pause that does not stop the amount does not make it go on here.
  assert.deepEqual(
    of({ fixedFeeDuringPause: 'continue' }, [[12, 34]]),
    [10000, 2000, 6000, 10000],
  );
});

test('an amount charged once: owed when its time had begun, never before', () => {
  const plan = pricePlan({
    name: 'Set up',
    unit: 'atStart',
    schedule: 'end',
    currency: 'CAD',
  });
  const of = (off: Off) =>
    cents(bills({ plan, values: { price: '30' }, now: 20, end: 90, off }));
  assert.deepEqual(of([[5, null]]), [3000]);
  assert.deepEqual(of([[-3, null]]), []);
  assert.deepEqual(of([[0, null]]), []);
});

test('cancelled before the first day: nothing, whatever the rule charges', () => {
  for (const plan of [
    DAYS,
    ahead(DAYS),
    fee(),
    ahead(fee({}, { fixedFeeDuringPause: 'continue' })),
    fee(LEAST),
  ])
    for (const [now, off] of [
      [-1, -3],
      [40, -3],
      [40, 0],
    ] as const)
      assert.deepEqual(
        cents(bills({ plan, values: PRICE, now, end: 60, off: [[off, null]] })),
        [],
      );
});

/** The plan says itself that a period billed ahead is kept. */
const keeps = (plan: { readonly components: readonly object[] }) => ({
  ...byDates(plan),
  components: plan.components.map((c) => ({
    ...c,
    timing: { when: 'advance', earlyEnd: 'keepPaidPeriod' },
  })),
});
const UPKEEP = fee({}, { fixedFeeDuringPause: 'continue' });

test('billed ahead and then cancelled: nothing more, nothing back, no new period', () => {
  for (const [plan, first, days] of [
    [ahead(DAYS), 280000, 28],
    [ahead(UPKEEP), 10000, 10],
  ] as const) {
    const ask = { plan, values: PRICE, end: 90 };
    const before = bills({ ...ask, now: 0.1 });
    assert.deepEqual(cents(before), [first]);
    const after = bills(
      { ...ask, now: 70, off: [[5, null]], paid: days },
      before,
    );
    assert.deepEqual(cents(after), [], 'a period after it is billed ahead');
    assert.equal(after.overBilled, undefined);
  }
});

test('in advance but not billed yet: only the days until the cancelling', () => {
  const of = (
    plan: unknown,
    values: Readonly<Record<string, string>>,
    off: Off,
    now = 70,
  ) => cents(bills({ plan, values, now, end: 90, off }));
  assert.deepEqual(of(ahead(DAYS), PRICE, [[5, null]]), [50000]);
  assert.deepEqual(of(ahead(UPKEEP), PRICE, [[5, null]]), [5000]);
  // 480.00 for a week of 120.00 a day; at the 28-day price 1,200.00.
  assert.deepEqual(of(ahead(CARD), card(CARD), [[5, null]]), [48000]);
  assert.deepEqual(of(ahead(CARD), card(CARD), [[20, null]]), [120000]);
  // 1,000.00 a month: 28 of the 31 days of May, nine of the 30 of June.
  const rent = ahead(time(['month'], 'calendarMonth'));
  assert.deepEqual(of(rent, { price: '1000' }, [[37 + NINE, null]]), [120323]);
  // Opened again on day 9: without the four days between.
  assert.deepEqual(of(ahead(DAYS), PRICE, [[5, 9]], 27), [240000]);
  // The plan says that such a period is kept: all of it.
  assert.deepEqual(of(keeps(DAYS), PRICE, [[5, null]]), [280000]);
  assert.deepEqual(of(keeps(UPKEEP), PRICE, [[5, null]]), [10000]);
  assert.deepEqual(of(keeps(DAYS), PRICE, [[5, 9]], 27), [280000]);
  // Its second period opened meanwhile: sixteen days, from day 40 on.
  assert.deepEqual(of(keeps(DAYS), PRICE, [[5, 40]], 41), [440000]);
  // It simply ends early: as it always was.
  assert.deepEqual(
    cents(bills({ plan: ahead(DAYS), values: PRICE, now: 70, end: 5 })),
    [50000],
  );
});

test('opened again: charged on from then, never for the time between', () => {
  const ask = { plan: DAYS, values: PRICE, end: 120 };
  const until = bills({ ...ask, now: 6, off: [[5, null]] });
  assert.deepEqual(cents(until), [50000]);
  const off: Off = [[5, 12]];
  assert.deepEqual(cents(bills({ ...ask, now: 20, off }, until)), []);
  // Days 12 to 28: sixteen of them, the five are billed.
  assert.deepEqual(cents(bills({ ...ask, now: 28, off }, until)), [160000]);
  // A whole period of 28 days in between brings no bill, and hides none.
  assert.deepEqual(
    cents(bills({ ...ask, now: 84, off: [[28, 56]] })),
    [280000, 280000],
  );
  // Twice, and cancelled for good in the end: 2 + 3 + 1 days.
  assert.equal(
    total(
      bills({
        ...ask,
        now: 100,
        off: [
          [2, 10],
          [13, 40],
          [41, null],
        ],
      }),
    ),
    60000,
  );
  // Opened again before its first day, and after it.
  assert.deepEqual(
    cents(bills({ ...ask, now: 28, off: [[-5, -1]] })),
    [280000],
  );
  assert.deepEqual(cents(bills({ ...ask, now: 28, off: [[-5, 3]] })), [250000]);
});

test('opened again, billed ahead: a period that opened meanwhile begins then', () => {
  const ask = { plan: ahead(DAYS), values: PRICE, end: 200 };
  // Five days, and sixteen of the second period from day 40 on.
  assert.deepEqual(cents(bills({ ...ask, now: 41, off: [[5, 40]] })), [210000]);
  // The first period was billed before: sixteen days more.
  const paid = bills({ ...ask, now: 1 });
  assert.deepEqual(
    cents(bills({ ...ask, now: 41, off: [[5, 40]], paid: 28 }, paid)),
    [160000],
  );
  // Opened again inside the period that is billed: nothing more for it.
  assert.deepEqual(
    cents(bills({ ...ask, now: 27, off: [[5, 9]], paid: 28 }, paid)),
    [],
  );
  const repeats = {
    plan: ahead(fee({}, { fixedFeeDuringPause: 'continue' })),
    values: PRICE,
    end: 200,
  };
  assert.deepEqual(
    cents(bills({ ...repeats, now: 41, off: [[5, 38]] })),
    // Five days, two of the ten in which it was opened again, and ten.
    [5000, 2000, 10000],
  );
});

test('a price that was reached: billed once, and its 28 days go on after the break', () => {
  const ask = { plan: REACHED, values: card(REACHED), end: 200 };
  const reached = bills({ ...ask, now: 17.5 });
  assert.deepEqual(cents(reached), [120000]);
  assert.deepEqual(
    cents(bills({ ...ask, now: 19, off: [[18, null]] }, reached)),
    [],
  );
  const off: Off = [
    [18, 25],
    [37, null],
  ];
  // 18 days and 12 more: the 28 days are paid, two are not.
  assert.deepEqual(cents(bills({ ...ask, now: 40, off }, reached)), [24000]);
});

test('a price by the use: the return ends it, and what the rule holds past an early end stays', () => {
  const ask = { plan: DAYS, values: PRICE, end: 30, off: [[3, null]] as Off };
  assert.deepEqual(cents(bills({ ...ask, now: 40, out: [0, 1.9] })), [20000]);
  // Nothing ever went out.
  assert.deepEqual(
    cents(bills({ ...ask, now: 40, out: [5, 6], off: [[3, null]] })),
    [],
  );
  assert.deepEqual(
    cents(
      bills({
        ...ask,
        now: 40,
        out: [0, 2],
        plan: byUse(DAYS),
        early: { bill: 'actualEnd', minimumTerm: { period: 'day', count: 7 } },
      }),
    ),
    [70000],
    'a least time the company agreed is lost',
  );
  assert.deepEqual(
    cents(
      bills({
        ...ask,
        now: 40,
        out: [0, 2],
        plan: byUse(DAYS),
        early: { bill: 'agreedEnd' },
      }),
    ),
    [280000, 20000],
  );
  // Still out in a stage that is cancelled by its mark: the time ends there.
  assert.deepEqual(
    cents(
      bills({
        ...ask,
        now: 40,
        out: [0, null],
        plan: byUse(DAYS),
        early: { bill: 'actualEnd' },
      }),
    ),
    [30000],
  );
  // An amount that repeats beside it: not on to the agreed end.
  assert.deepEqual(
    cents(bills({ ...ask, plan: fee(), now: 40, out: [0, 2] })),
    [2000],
  );
});

test('a least time and a least amount that the rule says stay owed', () => {
  assert.deepEqual(
    cents(
      bills({
        plan: fee(LEAST),
        values: PRICE,
        now: 40,
        end: 90,
        off: [[5, null]],
      }),
    ),
    [10000, 10000],
  );
});

test('when it was cancelled is read from its stages, in their order', () => {
  const change = (day: number, to: 'off' | 'closed' | 'on') => ({
    at: at(day),
    to,
  });
  const standing = change(9, 'on');
  assert.deepEqual(calledOffTimes([change(0, 'on')], standing), []);
  const changes = [
    change(0, 'on'),
    change(1, 'off'),
    // To another cancelled stage or a closing one: it stays cancelled.
    change(2, 'off'),
    change(2.5, 'closed'),
    change(3, 'on'),
    change(4, 'off'),
  ];
  assert.deepEqual(calledOffTimes(changes, change(9, 'closed')), [
    { start: at(1), end: at(3) },
    { start: at(4), end: null },
  ]);
  // Closed without a cancelling is no cancelling.
  assert.deepEqual(calledOffTimes([change(1, 'closed')], standing), []);
  // A bill that the move itself prepares: its change is not stored yet.
  assert.deepEqual(calledOffTimes([change(0, 'on')], change(6, 'off')), [
    { start: at(6), end: null },
  ]);
  assert.deepEqual(calledOffTimes([change(1, 'off')], change(6, 'on')), [
    { start: at(1), end: at(6) },
  ]);
  // A line that was moved: of a record only while it stood there.
  const times = [
    { start: at(1), end: at(3) },
    { start: at(5), end: null },
  ];
  assert.deepEqual(within(times, {}), times);
  assert.deepEqual(within(times, { from: at(2) }), [
    { start: at(2), end: at(3) },
    { start: at(5), end: null },
  ]);
  assert.deepEqual(within(times, { until: at(6) }), [
    { start: at(1), end: at(3) },
    { start: at(5), end: at(6) },
  ]);
  assert.deepEqual(within(times, { from: at(3), until: at(5) }), []);
  // A line and the record it stands on: either stops it.
  assert.deepEqual(
    together([
      { start: at(5), end: null },
      { start: at(1), end: at(3) },
      { start: at(2), end: at(4) },
      { start: at(4.5), end: at(4.5) },
      { start: at(7), end: at(8) },
    ]),
    [
      { start: at(1), end: at(4) },
      { start: at(5), end: null },
    ],
  );
});

test('only what stood on a bill before the cancelling counts as billed ahead', () => {
  const off = calledOffSpans({
    calledOff: [
      { start: at(5), end: at(9) },
      { start: at(20), end: null },
    ],
  });
  const line = (suppliedAt: string | undefined, days: number) => ({
    componentId: 'time',
    covers: null,
    periodEnd: at(days),
    suppliedAt,
  });
  const span = (from: number, to: number) => ({
    componentId: 'time',
    start: at(from),
    end: at(to),
  });
  assert.deepEqual(billedBeforeCalledOff([line(at(0), 28)], off), [
    span(5, 9),
    span(20, 28),
  ]);
  // Made between the two: it was worked out without the first.
  assert.deepEqual(billedBeforeCalledOff([line(at(10), 28)], off), [
    span(20, 28),
  ]);
  assert.deepEqual(billedBeforeCalledOff([line(at(21), 28)], off), []);
  // Only worked out so far, on no bill.
  assert.deepEqual(billedBeforeCalledOff([line(undefined, 28)], off), []);
});

test('the approver reads which stage counts as closed because nothing tells', () => {
  const definition = (role?: string) => ({
    entities: [{ entityId: 'berth', label: 'Berth' }],
    billingPlans: [{ bindings: { evidenceQueryId: 'q' } }],
    queries: [{ queryId: 'q', sourceEntity: { targetId: 'berth' } }],
    stateMachines: [
      {
        entity: { targetId: 'berth' },
        initialState: { targetId: 'new' },
        states: [
          ['new', 'New'],
          ['taken', 'Taken'],
          ['off', 'Struck off'],
          ['again', 'Reinstated'],
        ].map(([stateId, label]) => ({ stateId, label })),
        transitions: (
          [
            ['new', 'taken'],
            ['taken', 'off', 'cancels'],
            ['off', 'again'],
            ['again', 'off', 'cancels'],
          ] as const
        ).map(([from, to, meaning]) => ({
          fromState: { targetId: from },
          toState: { targetId: to },
          ...(meaning && { meaning }),
        })),
      },
    ],
    surfaces: role
      ? [
          {
            list: {
              columns: [{ statusRoles: [{ value: 'again', role }] }],
            },
          },
        ]
      : [],
  });
  const none = { entities: [], stateMachines: [] };
  assert.deepEqual(billStageChanges(none, definition()), [
    '“Reinstated” counts as closed: only a cancelled record comes to it, and only a cancelling action leads on. So price rules charge nothing there. Marked In progress, they charge again from the moment a record comes to it.',
  ]);
  assert.deepEqual(billStageChanges(definition(), definition()), []);
  assert.deepEqual(billStageChanges(none, definition('inProgress')), []);
});

test('from cancelled to a closing stage it stays cancelled; into work it does not', () => {
  const move = (from: string, to: string, cancels = false) => ({
    from,
    to,
    cancels,
    waitsFor: [],
  });
  const book = (marks: Record<string, string> = {}): StageBook => ({
    initial: 'new',
    moves: [
      move('new', 'taken'),
      move('taken', 'off', true),
      move('off', 'filed'),
      move('filed', 'taken'),
      move('off', 'put away'),
      move('off', 'resumed'),
      move('resumed', 'done'),
      move('taken', 'done'),
    ],
    means: (state, meaning) => marks[state] === meaning,
    buttons: [],
    agreed: [],
  });
  const closing = (marks?: Record<string, string>) =>
    ['new', 'taken', 'off', 'filed', 'put away', 'resumed', 'done'].filter(
      (state) => staysCalledOff(book(marks), state),
    );
  assert.deepEqual(closing(), ['filed', 'put away', 'done']);
  /** Of these moves alone, the stages that close. */
  const of = (
    moves: StageBook['moves'],
    marks: Record<string, string> = {},
  ): readonly string[] => {
    const all = { ...book(marks), moves };
    return [...new Set(moves.map(({ to }) => to))].filter((state) =>
      staysCalledOff(all, state),
    );
  };
  // "Put back" to the first stage: the working stage is work all the same.
  const berth = [
    move('new', 'taken'),
    move('taken', 'new'),
    move('taken', 'off', true),
    move('off', 'taken'),
  ];
  assert.deepEqual(of(berth), []);
  assert.deepEqual(of(berth, { taken: 'success' }), []);
  // Filed, and taken out of the file again, which cancels as well.
  const file = [
    move('new', 'taken'),
    move('taken', 'off', true),
    move('off', 'filed'),
    move('filed', 'off', true),
  ];
  assert.deepEqual(of(file), ['filed']);
  assert.deepEqual(of(file, { filed: 'inProgress' }), []);
  assert.deepEqual(closing({ filed: 'inProgress', resumed: 'success' }), [
    'put away',
    'resumed',
    'done',
  ]);
});

test('the page says when it stopped and what is still owed, in one sentence', () => {
  const said = (
    calledOff: readonly { start: string; end: string | null }[],
    owed: string,
    serviceEnd: string | null = at(5),
  ) => {
    const charge = chargeSoFarOf([
      {
        live: [{ cents: '1000' }],
        drafting: [{ cents: owed, currency: 'CAD' }],
        currency: 'CAD',
        asOf: at(9),
        reviewStatus: 'notDue',
        charged: false,
        waitsForEnd: false,
      },
    ]);
    assert.ok(charge.status === 'charge');
    const told = chargeCalledOffOf([
      { zone: ZONE, anchor: at(0), serviceEnd, calledOff },
    ]);
    return { ...charge, ...(told && { calledOff: told }) };
  };
  const now = [{ start: at(5), end: null }];
  assert.equal(
    dueNote(said(now, '124000')),
    'Cancelled on 9 May 2026, 10:00, and its charges stopped then: CAD 1,240.00 for the time before is still to bill.',
  );
  assert.equal(
    dueNote(said(now, '0')),
    'Cancelled on 9 May 2026, 10:00, and its charges stopped then: nothing for the time before is left to bill.',
  );
  assert.equal(
    dueNote(said([{ start: at(-1), end: null }], '0')),
    'Cancelled on 3 May 2026, 10:00, before its time began: nothing is charged for it.',
  );
  assert.equal(
    dueNote(said(now, '0', at(7))),
    'Cancelled on 9 May 2026, 10:00; it is charged until 11 May 2026, 10:00, by its price rule or by a bill that stands: nothing is left to bill.',
  );
  assert.equal(
    dueNote(said([{ start: at(1), end: at(2) }], '0', null)),
    'Not charged from 5 May 2026, 10:00 to 6 May 2026, 10:00, while it was cancelled. No billing period is due yet.',
  );
  assert.equal(calledOffWords(said([], '0')), '');
  // The lines of one cancelled record: once. One line alone: by its name.
  const whole = (...parts: ReturnType<typeof said>[]) => {
    const all = chargeTogether(
      parts.map((charge, k) => ({ name: `Unit ${String(k + 1)}`, charge })),
      [],
      { currency: 'CAD', asOf: at(9) },
    );
    assert.ok(all.status === 'charge');
    return dueNote(all);
  };
  assert.equal(
    whole(said(now, '10000'), said(now, '5000')),
    'Cancelled on 9 May 2026, 10:00, and its charges stopped then: CAD 150.00 for the time before is still to bill.',
  );
  assert.match(
    whole(said(now, '10000'), said([], '5000')),
    /Unit 1: Cancelled on 9 May 2026, 10:00, and its charges stopped then: CAD 100\.00 for/u,
  );
});
