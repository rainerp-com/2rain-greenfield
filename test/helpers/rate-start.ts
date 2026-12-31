/**
 * RATE-START-1: a hire under a rule with several time prices, reviewed by the
 * billing engine as Generate charges reviews it, whole or bill by bill, and a
 * search of its own for the least cost of the same time.
 */
import assert from 'node:assert/strict';
import type { BillingQuoteEvidence } from '../../packages/canonical-model/src/billing-evidence.js';
import {
  pricePlan,
  type TimePriceUnit,
} from '../../packages/customization/src/index.js';
import { reviewArrearsCharges } from '../../packages/domain/src/billing/arrears.js';
import { committedIntervalId } from '../../packages/domain/src/billing/service-use.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';

export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;
/** A zone with both clock changes in every year of its data. */
export const ZONE = 'America/Denver';
export type Prices = Readonly<Partial<Record<TimePriceUnit, number>>>;
export const FOUR: Prices = { hour: 25, day: 100, week: 400, month: 1000 };
export const SETS: readonly Prices[] = [
  { hour: 25, day: 100, week: 400 },
  { day: 100, week: 400 },
  { hour: 25, week: 400 },
  FOUR,
];
type Schedule =
  'end' | 'days7' | 'days28' | 'days28Reached' | 'month' | 'calendarMonth';

/** What a plan of the assistant may state and the form never drafts. */
export interface Terms {
  readonly plan?: object;
  readonly time?: object;
  /** A price per month alone as rules were approved before PRICE-DAYS-1: a
   * month runs from the day it begins. */
  readonly before?: true;
  /** TIME-PRICE-1: how many hours `hourBlock` buys; 4 where nothing is said. */
  readonly blockHours?: number;
}
const compiled = new Map<string, ReturnType<typeof compileRatePlan>>();
export function planFor(
  prices: Prices,
  schedule: Schedule,
  eachPeriod = false,
  terms: Terms = {},
) {
  const key = JSON.stringify([prices, schedule, eachPeriod, terms]);
  let plan = compiled.get(key);
  if (!plan) {
    const [unit, ...also] = Object.keys(prices) as TimePriceUnit[];
    const drafted = pricePlan({
      name: 'Time rates',
      unit: unit!,
      also,
      ...(prices.hourBlock !== undefined && {
        blockHours: terms.blockHours ?? 4,
      }),
      eachPeriod,
      schedule,
      currency: 'CAD',
    });
    const { pricingWindow, ...rest } = drafted;
    plan = compileRatePlan({
      ...rest,
      ...(pricingWindow && !terms.before && { pricingWindow }),
      ...terms.plan,
      components: drafted.components.map((c) => ({
        ...Object.fromEntries(
          Object.entries(c).filter(
            ([term]) => !terms.before || !/^partial/u.test(term),
          ),
        ),
        ...terms.time,
      })),
    });
    compiled.set(key, plan);
  }
  return plan;
}
const slotOf = (prices: Prices, unit: string) =>
  Object.keys(prices).length === 1 ? 'price' : unit;

export interface Use {
  readonly prices: Prices;
  readonly agreed: number;
  readonly out: number;
  readonly back: number;
  readonly schedule?: Schedule;
  readonly eachPeriod?: boolean;
  readonly terms?: Terms;
  /** The agreed end when it still counts after an earlier return: by itself
   * (a rule without an early-return choice), or with all the time until it
   * charged (`charged`, "Charge until the agreed end"). */
  readonly until?: { readonly at: number; readonly charged: boolean };
  /** Paused time inside the time out, each by its two instants; an endless
   * one still goes on. */
  readonly pauses?: readonly (readonly [number, number])[];
  /** New prices from this moment on. */
  readonly repriced?: { readonly at: number; readonly prices: Prices };
}
type Review = Extract<
  ReturnType<typeof reviewArrearsCharges>,
  { status: 'due' }
>;
export interface Prior {
  readonly cents: bigint;
  /** Absent when nothing drafted for the hire is live. */
  readonly occurrence?: string | undefined;
  readonly periodStart: string;
  readonly pins: Review['quote']['terms'];
  /** The opening whose prices live lines were charged at. */
  readonly pricedAt?: string | undefined;
}
/** One review of the actual time, as Generate makes it. */
export function review(use: Use, asOf: number, prior?: Prior) {
  const { plan, digest } = planFor(
    use.prices,
    use.schedule ?? 'end',
    use.eachPeriod,
    use.terms,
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
  const end = use.until ? Math.max(use.back, use.until.at) : use.back;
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
    serviceEnd: open ? null : iso(end),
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
          // As `serviceUseCoverage` states the time held after a return.
          ...(!open && use.until?.charged && end > use.back
            ? [
                {
                  id: committedIntervalId('b'),
                  revision: '1',
                  start: iso(use.back),
                  end: iso(end),
                },
              ]
            : []),
        ],
      },
    ],
    pauses: (use.pauses ?? []).map(([from, to], k) => ({
      id: `p${String(k)}`,
      revision: '1',
      start: iso(from),
      end: to === Infinity ? null : iso(to),
    })),
    usage: [],
    tables: [
      table('v1', '2023-01-01T00:00:00.000Z', use.prices),
      ...(use.repriced
        ? [table('v2', iso(use.repriced.at), use.repriced.prices)]
        : []),
    ],
    assignments: [],
    allocations: prior?.occurrence
      ? [
          {
            componentId: 'time_rates',
            occurrence: prior.occurrence,
            allocatedCents: String(prior.cents),
            reservedCents: '0',
          },
        ]
      : [],
    ...(prior?.pins.length && { termPins: prior.pins }),
    ...(prior?.pricedAt && { pricedAt: prior.pricedAt }),
  } satisfies BillingQuoteEvidence;
  return reviewArrearsCharges(plan, evidence, undefined, {
    checkpoint: prior !== undefined,
  });
}
/** The whole time billed once, after it ended. */
export function atOnce(use: Use) {
  const result = review(use, Math.max(use.back, use.agreed) + DAY);
  assert.ok(result.status === 'due');
  return result.quote;
}
export const total = (use: Use) =>
  Number(atOnce(use).lines[0]!.entitlementCents);
/** Every bill of the schedule, each against what the ones before billed. */
export function inPieces(use: Use) {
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
      pricedAt: result.quote.pricedAt,
    };
  }
  return bills;
}
export const sum = (bills: readonly bigint[]) =>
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
const walls = new Map<number, number>();
export const wallOf = (at: number) => {
  let local = walls.get(at);
  if (local === undefined) walls.set(at, (local = readWall(at)));
  return local;
};
const readWall = (at: number) => {
  const p = Object.fromEntries(
    wall.formatToParts(at).map((x) => [x.type, Number(x.value)]),
  );
  return Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute, p.second);
};
/** The first instant whose wall clock reads `local`, or the next valid one. */
export const instantOf = (local: number) => {
  for (const offset of [6, 7]) {
    const at = local + offset * HOUR;
    if (wallOf(at) === local) return at;
  }
  return local + 7 * HOUR;
};
export const at = (civil: string) => instantOf(Date.parse(civil + ':00.000Z'));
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
 * whole and started hours, in order. A place is a local day and how far into it, as a
 * fraction; a block of days keeps the fraction, an hour is real time. The
 * places are visited in order of time and keep their least cost; no place is
 * dropped for being dominated, so it shares no shortcut with the engine.
 */
export function cheapest(
  prices: Prices,
  start: number,
  ends: readonly number[],
  /** TIME-PRICE-1: how many hours the price for a block buys. */
  blockHours = 4,
) {
  const local = wallOf(start);
  const dayStarts: number[] = [];
  const last = Math.max(...ends);
  for (let k = 0; !k || dayStarts[k - 1]! < last + 40 * DAY; k++)
    dayStarts.push(instantOf(local + k * DAY));
  dayStarts[0] = start;
  const whole = [
    ...(prices.day === undefined ? [] : [[1, prices.day] as const]),
    ...(prices.week === undefined ? [] : [[7, prices.week] as const]),
    ...(prices.fourWeek === undefined ? [] : [[28, prices.fourWeek] as const]),
  ];
  // Places by day; within a day by instant (rounded to a millisecond).
  const places = new Map<number, Map<number, number>>();
  const reach = (day: number, instant: number, cents: number) => {
    const row = places.get(day) ?? new Map<number, number>();
    places.set(day, row);
    row.set(instant, Math.min(row.get(instant) ?? Infinity, cents));
  };
  const least = ends.map(() => Infinity);
  /** The first of the ends, which are in order, after a place. */
  const firstAfter = (place: number) => {
    let low = 0,
      high = ends.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (ends[middle]! > place) high = middle;
      else low = middle + 1;
    }
    return low;
  };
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
        for (let e = firstAfter(place); e < ends.length && ends[e]! <= to; e++)
          least[e] = Math.min(least[e]!, cost + cents);
        if (to >= last) return;
        if (toDay === day && !row.has(to)) {
          // Kept in order of time; almost always the last.
          let k = queue.length;
          while (queue[k - 1]! > to) k--;
          queue.splice(k, 0, to);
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
          Math.round(price * 100),
          target,
        );
      }
      for (const [hours, price] of [
        ...(prices.hour === undefined ? [] : [[1, prices.hour] as const]),
        ...(prices.hourBlock === undefined
          ? []
          : [[blockHours, prices.hourBlock] as const]),
      ]) {
        const to = place + hours * HOUR;
        take(
          to,
          Math.round(price * 100),
          to >= dayStarts[day + 1]! ? day + 1 : day,
        );
      }
    }
    places.delete(day);
  }
  return least;
}
