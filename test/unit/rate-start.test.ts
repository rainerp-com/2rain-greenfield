/**
 * RATE-START-1: a rule with several time prices is priced as one stretch from
 * the first charged moment (`pricingWindow: 'serviceTerm'`), pure. The amount
 * is the cheapest combination of the whole time, whatever start was agreed;
 * it never falls as time grows, and every way of billing it in pieces ends
 * at the same total. The search it is compared with is this file's own.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { BillingQuoteEvidence } from '../../packages/canonical-model/src/billing-evidence.js';
import {
  BILLING_SERVICE_TERM_SURFACE_READER,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import {
  pricePlan,
  timeChargeWords,
  type TimePriceUnit,
} from '../../packages/customization/src/index.js';
import { reviewArrearsCharges } from '../../packages/domain/src/billing/arrears.js';
import {
  quoteBillingService,
  replayBillingQuote,
} from '../../packages/domain/src/billing/quote.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const ZONE = 'America/Edmonton';
type Prices = Readonly<Partial<Record<TimePriceUnit, number>>>;
const FOUR: Prices = { hour: 25, day: 100, week: 400, month: 1000 };
const SETS: readonly Prices[] = [
  { hour: 25, day: 100, week: 400 },
  { day: 100, week: 400 },
  { hour: 25, week: 400 },
  FOUR,
];
type Window = 'serviceTerm' | 'fourWeek' | undefined;
type Schedule = 'end' | 'days7' | 'days28' | 'month';

const compiled = new Map<string, ReturnType<typeof compileRatePlan>>();
function planFor(prices: Prices, schedule: Schedule, eachPeriod = false) {
  const key = JSON.stringify([prices, schedule, eachPeriod]);
  let plan = compiled.get(key);
  if (!plan) {
    const [unit, ...also] = Object.keys(prices) as TimePriceUnit[];
    plan = compileRatePlan(
      pricePlan({
        name: 'Time rates',
        unit: unit!,
        also,
        eachPeriod,
        schedule,
        currency: 'CAD',
      }),
    );
    compiled.set(key, plan);
  }
  return plan;
}
const slotOf = (prices: Prices, unit: string) =>
  Object.keys(prices).length === 1 ? 'price' : unit;

interface Use {
  readonly prices: Prices;
  readonly agreed: number;
  readonly out: number;
  readonly back: number;
  readonly schedule?: Schedule;
  readonly eachPeriod?: boolean;
  /** New prices from this moment on. */
  readonly repriced?: { readonly at: number; readonly prices: Prices };
}
type Review = Extract<
  ReturnType<typeof reviewArrearsCharges>,
  { status: 'due' }
>;
interface Prior {
  readonly cents: bigint;
  readonly occurrence: string;
  readonly periodStart: string;
  readonly pins: Review['quote']['terms'];
}
/** One review of the actual time, as Generate makes it. */
function review(use: Use, asOf: number, prior?: Prior) {
  const { plan, digest } = planFor(
    use.prices,
    use.schedule ?? 'end',
    use.eachPeriod,
  );
  const iso = (at: number) => new Date(at).toISOString();
  const table = (version: string, from: string, prices: Prices) => ({
    schemaVersion: 'northstar.billing-rate-table/v1' as const,
    version,
    planDigest: digest,
    currency: 'CAD' as const,
    effectiveFrom: from,
    selector: { kind: 'base' as const },
    values: Object.fromEntries(
      Object.entries(prices).map(([unit, price]) => [
        slotOf(prices, unit),
        String(price),
      ]),
    ),
    publishedAt: '2023-01-02T00:00:00.000Z',
  });
  const open = use.back > asOf;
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
    anchor: iso(use.agreed),
    periodStart: prior?.periodStart ?? iso(use.agreed),
    serviceEnd: open ? null : iso(use.back),
    asOf: iso(asOf),
    basis: 'actual',
    bands: [
      {
        id: 'b',
        quantity: '1',
        intervals: [
          {
            id: 'leg',
            revision: '1',
            start: iso(use.out),
            end: open ? null : iso(use.back),
          },
        ],
      },
    ],
    pauses: [],
    usage: [],
    tables: [
      table('v1', '2023-01-01T00:00:00.000Z', use.prices),
      ...(use.repriced
        ? [table('v2', iso(use.repriced.at), use.repriced.prices)]
        : []),
    ],
    assignments: [],
    allocations: prior
      ? [
          {
            componentId: 'time_rates',
            occurrence: prior.occurrence,
            allocatedCents: String(prior.cents),
            reservedCents: '0',
          },
        ]
      : [],
    ...(prior && { termPins: prior.pins }),
  } satisfies BillingQuoteEvidence;
  return reviewArrearsCharges(plan, evidence, undefined, {
    checkpoint: prior !== undefined,
  });
}
/** The whole time billed once, after it ended. */
function atOnce(use: Use) {
  const result = review(use, Math.max(use.back, use.agreed) + DAY);
  assert.ok(result.status === 'due');
  return result.quote;
}
const total = (use: Use) => Number(atOnce(use).lines[0]!.entitlementCents);
/** Every bill of the schedule, each against what the ones before billed. */
function inPieces(use: Use) {
  const bills: bigint[] = [];
  let prior: Prior | undefined;
  for (let k = 0; k < 60; k++) {
    const result = review(use, use.back + DAY, prior);
    if (result.status !== 'due') break;
    const line = result.quote.lines[0]!;
    const cents = BigInt(line.differenceCents);
    if (k && !cents && Date.parse(result.cycle!.end) >= use.back) break;
    assert.ok(cents >= 0n, 'a bill took back what an earlier one charged');
    bills.push(cents);
    prior = {
      cents: (prior?.cents ?? 0n) + cents,
      occurrence: line.occurrence,
      periodStart: result.cycle!.end,
      pins: result.quote.terms,
    };
  }
  return bills;
}
const sum = (bills: readonly bigint[]) =>
  Number(bills.reduce((all, cents) => all + cents, 0n));

// ---------------------------------------------- a search of the test's own

const wall = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});
/** The zone's wall clock of an instant, as if it were UTC. */
const wallOf = (at: number) => {
  const p = Object.fromEntries(
    wall.formatToParts(at).map((x) => [x.type, Number(x.value)]),
  );
  return Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute, p.second);
};
/** The first instant whose wall clock reads `local`, or the next valid one. */
const instantOf = (local: number) => {
  for (const offset of [6, 7]) {
    const at = local + offset * HOUR;
    if (wallOf(at) === local) return at;
  }
  return local + 7 * HOUR;
};
const at = (civil: string) => instantOf(Date.parse(civil + ':00.000Z'));
/** Days from a local day to the same date of the next month, clamped. */
const monthDays = (local: number) => {
  const from = new Date(local);
  const next = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 2, 0),
  );
  const date = Math.min(from.getUTCDate(), next.getUTCDate());
  next.setUTCDate(date);
  return Math.round((next.valueOf() - Math.floor(local / DAY) * DAY) / DAY);
};
/**
 * The least cost in cents to cover `length` from a start, for lengths of
 * whole and started hours. A place is a local day and how far into it, as a
 * fraction; a block of days keeps the fraction, an hour is real time. The
 * places are visited in order of time and keep their least cost; no place is
 * dropped for being dominated, so it shares no shortcut with the engine.
 */
function cheapest(prices: Prices, start: number, ends: readonly number[]) {
  const local = wallOf(start);
  const dayStarts: number[] = [];
  const last = Math.max(...ends);
  for (let k = 0; !k || dayStarts[k - 1]! < last + 40 * DAY; k++)
    dayStarts.push(instantOf(local + k * DAY));
  dayStarts[0] = start;
  const whole = [
    ...(prices.day === undefined ? [] : [[1, prices.day] as const]),
    ...(prices.week === undefined ? [] : [[7, prices.week] as const]),
  ];
  // Places by day; within a day by instant (rounded to a millisecond).
  const places = new Map<number, Map<number, number>>();
  const reach = (day: number, instant: number, cents: number) => {
    const row = places.get(day) ?? new Map<number, number>();
    places.set(day, row);
    row.set(instant, Math.min(row.get(instant) ?? Infinity, cents));
  };
  const least = ends.map(() => Infinity);
  reach(0, start, 0);
  for (let day = 0; day < dayStarts.length - 1; day++) {
    const row = places.get(day);
    if (!row) continue;
    if (dayStarts[day]! >= last) break;
    const from = dayStarts[day]!;
    const size = dayStarts[day + 1]! - from;
    const queue = [...row.keys()].sort((a, b) => a - b);
    for (let k = 0; k < queue.length; k++) {
      const place = queue[k]!;
      const cost = row.get(place)!;
      const take = (to: number, cents: number, toDay: number) => {
        ends.forEach((end, e) => {
          if (place < end && to >= end)
            least[e] = Math.min(least[e]!, cost + cents);
        });
        if (to >= last) return;
        if (toDay === day && !row.has(to)) {
          queue.push(to);
          queue.sort((a, b) => a - b);
        }
        reach(toDay, to, cost + cents);
      };
      for (const [days, price] of [
        ...whole,
        ...(prices.month === undefined
          ? []
          : [[monthDays(local + day * DAY), prices.month] as const]),
      ]) {
        const target = day + days;
        const next = dayStarts[target]!;
        const length = (dayStarts[target + 1] ?? next + DAY) - next;
        take(
          Math.round(next + ((place - from) / size) * length),
          price * 100,
          target,
        );
      }
      if (prices.hour !== undefined) {
        const to = place + HOUR;
        take(to, prices.hour * 100, to >= dayStarts[day + 1]! ? day + 1 : day);
      }
    }
    places.delete(day);
  }
  return least;
}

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
