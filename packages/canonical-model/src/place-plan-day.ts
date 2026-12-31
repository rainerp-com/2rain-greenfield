/**
 * ROUTES-3C: the work of one day over the trips that go out on it. The search
 * (`route-search.ts`) only proposes; every trip is judged by the one check that
 * the list and the action use (`planTrip`), and one that this check does not
 * say yes to is left as it is. It counts steps and reads no clock, so the same
 * day gives the same plan. Pure.
 */
import { numberKey, type BoundPlacePlan } from './place-plan.js';
import { inOrder, type PlanOrderEdit } from './place-plan-fit.js';
import {
  carrierOf,
  driveBetween,
  firstOf,
  placeName,
  planTrip,
  scaled,
  secondsThere,
  tripHolds,
  windowsOf,
  type PlannedTrip,
  type PlanStopRow,
  type PlanTripRow,
} from './place-plan-route.js';
import {
  planRoutes,
  type RouteOrder,
  type RouteRunner,
  type RouteWork,
} from './route-search.js';

/** At most so many trips and pieces of work in one day; more is said. */
export const DAY_TRIPS = 20;
export const DAY_WORK = 100;
/** So many go into another trip, or into none, with one yes: each is read and
 * tried by itself (some 0.16 s), and a review may take 15 s in all. */
export const DAY_LINKS = 40;
/** What is read of the work of one day that is in no trip yet. */
export const DAY_FREE = 1_000;
/** All steps of one plan together, and at most so many of them in one search:
 * a trip that is left as it is after one of them asks for another. */
const STEPS = 2_000_000;
const STEPS_AT_ONCE = 800_000;
/** In hundredths of a second of driving, as the prices are kept. */
const SECOND = 100;
/** Less than this is no reason to change anything: a minute. */
const WORTH = 60 * SECOND;
/** Trying each place for each piece once more is left out above this. */
const NEAR = 1_500;

/** With `keep` it stays where it is, and begins when it does now. */
export type DayStop = PlanStopRow &
  Required<Pick<PlanStopRow, 'urgent' | 'keep'>> & {
    /** Its number may not be changed; where it is in a trip it is kept too. */
    readonly fixed?: true;
  };
export interface DayTrip {
  readonly trip: PlanTripRow;
  readonly stops: readonly DayStop[];
  /** It has to be back by then: what is booked, or the end of the day. */
  readonly until: number;
}
export interface DayAsked {
  readonly plan: BoundPlacePlan;
  readonly trips: readonly DayTrip[];
  /** In no trip, and it can be done on this day. */
  readonly free: readonly DayStop[];
  /** In no trip, and it says no day: all of it goes along, or none. */
  readonly anyDay: readonly DayStop[];
  /** Whether a piece may end up in no trip that was in one. */
  readonly mayTakeOut: boolean;
  /** What is in a trip changes its turn there at most, not the trip. */
  readonly stay?: boolean;
}
export interface PlannedDay {
  /** Of every trip that was planned, what is in it then, in order. */
  readonly routes: readonly {
    readonly tripId: string;
    readonly stopIds: readonly string[];
  }[];
  /** They were in a trip and are in none then. */
  readonly takenOut: readonly string[];
  readonly notPlaced: readonly string[];
  /** Trips the search found nothing for that the check says yes to, or that
   * would lose what has to stay. */
  readonly leftAlone: readonly string[];
  readonly anyDay: 'none' | 'placed' | 'left';
  /** False: what stands is as good, and nothing is to be done. */
  readonly better: boolean;
}

/** The trip as a plan of the day looks at it: a role that is not booked yet
 * is booked when the plan stands. */
export function beforeBooking(trip: PlanTripRow): PlanTripRow {
  if (!trip.booked) return trip;
  return {
    ...trip,
    booked: {
      ...trip.booked,
      roles: new Map(
        [...trip.booked.roles].filter(([, { live }]) => live !== null),
      ),
    },
  };
}
const numbered = (stops: readonly DayStop[]) =>
  stops.map((stop, n) => ({ ...stop, order: n + 1 }));

const turned = ({ from, until }: PlanStopRow) =>
  from !== null && until !== null && until < from;
const reloads = (plan: BoundPlacePlan, { says }: PlanStopRow) =>
  plan.does?.reloads.includes(says.get(plan.does.fieldId) ?? '') ?? false;

/** Why a trip is no part of a plan of the day, before anything is tried:
 * `reloads`: it goes back to load again. `booked`: something else than it
 * names. `unknown`: something is missing. `never`: it cannot be so. */
export type DayLeft = 'reloads' | 'booked' | 'unknown' | 'never';
export function leftBefore(
  plan: BoundPlacePlan,
  { trip, stops, until }: DayTrip,
  now: PlannedTrip,
): DayLeft | null {
  if (stops.some((stop) => reloads(plan, stop))) return 'reloads';
  if (
    [...(trip.booked?.roles.values() ?? [])].some(
      ({ named, live }) => live !== null && live.unitId !== named,
    )
  )
    return 'booked';
  if (
    [now, ...now.stops].some(
      ({ times, load }) => times.gaps.length || load.gaps.length,
    )
  )
    return 'unknown';
  if (until < trip.leaves! || stops.some(turned)) return 'never';
  return null;
}
/** What goes along with this yes, the most urgent first and then what shuts
 * first; the rest waits for the next one. */
export function firstOfDay(
  free: readonly DayStop[],
  most: number,
): readonly DayStop[] {
  return [...free]
    .sort(
      (a, b) =>
        b.urgent - a.urgent ||
        (a.until ?? Infinity) - (b.until ?? Infinity) ||
        (a.id < b.id ? -1 : 1),
    )
    .slice(0, Math.max(0, most));
}
/** Whether a piece in no trip can be tried at all; else it is told why. */
export const canBeTried = (plan: BoundPlacePlan, stop: DayStop): boolean =>
  !stop.keep && !reloads(plan, stop) && !turned(stop);

interface Judged {
  readonly planned: PlannedTrip;
  readonly cost: number;
  readonly length: number;
}

export function planDay(asked: DayAsked): PlannedDay {
  const { plan, mayTakeOut } = asked;
  const { day } = plan;
  const price = (text: string | undefined, fallback: number) =>
    Math.round(Number(text ?? fallback) * SECOND);
  const prices = {
    travel: SECOND,
    aside: SECOND,
    late: 0,
    wait: price(day?.waitCosts, 1),
    uneven: price(day?.unevenCosts, 0),
    runner: (day?.tripCosts ?? 0) * 60 * SECOND,
  };
  const all = asked.trips;
  const home = new Map(
    all.flatMap(({ trip, stops }) =>
      stops.map((stop) => [stop.id, trip.id] as const),
    ),
  );
  const stopOf = new Map(
    [...all.flatMap(({ stops }) => stops), ...asked.free, ...asked.anyDay].map(
      (stop) => [stop.id, stop],
    ),
  );
  const undated = new Set(asked.anyDay.map(({ id }) => id));
  /** When what is kept begins now. */
  const begins = new Map(
    all.flatMap(({ trip, stops }) =>
      stops.some(({ keep }) => keep)
        ? planTrip(plan, beforeBooking(trip), stops, String).stops.map(
            (one) => [one.id, one.begins] as const,
          )
        : [],
    ),
  );

  /** This trip with these stops, or null where the check does not say yes. */
  const judge = (one: DayTrip, stops: readonly DayStop[]): Judged | null => {
    if (!ordersFor(stops)) return null;
    const planned = planTrip(
      plan,
      beforeBooking(one.trip),
      numbered(stops),
      String,
    );
    const { leaves, back } = planned;
    if (
      tripHolds(planned) !== 'yes' ||
      leaves === null ||
      back === null ||
      back > one.until ||
      planned.stops.some(
        ({ id, begins: then }) =>
          stopOf.get(id)!.keep && begins.get(id) !== then,
      )
    )
      return null;
    if (!stops.length) return { planned, cost: 0, length: 0 };
    const waits = planned.stops.reduce((sum, { waits: w }) => sum + w!, 0);
    const moved = stops.filter(
      ({ id }) => home.has(id) && home.get(id) !== one.trip.id,
    ).length;
    return {
      planned,
      length: back - leaves,
      cost:
        (back - leaves - waits) * prices.travel +
        waits * prices.wait +
        prices.runner +
        moved * WORTH,
    };
  };
  const total = (of: readonly Judged[]) => {
    const lengths = of.map(({ length }) => length);
    return (
      of.reduce((sum, { cost }) => sum + cost, 0) +
      (lengths.length
        ? (Math.max(...lengths) - Math.min(...lengths)) * prices.uneven
        : 0)
    );
  };

  /** Everything the search is told, in its own words. */
  const ranks = [
    ...new Set([...stopOf.values()].map(({ urgent }) => urgent)),
  ].sort((a, b) => a - b);
  /** The more urgent; then what is in a trip already; what says no day last. */
  const priority = ({ id, urgent }: DayStop) =>
    undated.has(id)
      ? 0
      : 1 + 2 * ranks.indexOf(urgent) + (home.has(id) ? 1 : 0);
  const scales = plan.limits.map((limit) =>
    scaled([
      ...[...stopOf.values()].map((stop) =>
        firstOf(limit.amount, stop.numbers),
      ),
      ...all.flatMap(({ trip }) => [
        ...limit.counts.map((ref) => trip.numbers.get(numberKey(ref)) ?? null),
        firstOf(limit.most, trip.numbers),
      ]),
    ]),
  );
  const carried =
    plan.limits.length > 0 && plan.carriers.length > 0 ? plan.does : undefined;
  /** What it brings or collects, and on what that stands. */
  const loadOf = (stop: DayStop) => {
    const what = stop.says.get(carried?.fieldId ?? '') ?? '';
    const brings = carried?.brings.includes(what);
    if (!brings && !carried?.collects.includes(what)) return null;
    return { brings: !!brings, carrier: carrierOf(plan.carriers, stop) };
  };
  const workOf = (stop: DayStop): RouteWork => {
    const load = loadOf(stop);
    const there = { stopId: stop.id };
    return {
      id: stop.id,
      name: stop.title,
      priority: priority(stop),
      stops: [
        {
          id: stop.id,
          placeId: stop.place && placeName(stop.place),
          windows: windowsOf(stop),
          within: plan.within,
          mayBeLate: false,
          seconds: secondsThere(plan, stop) ?? 0,
        },
      ],
      goods: load?.carrier
        ? [
            {
              id: stop.id,
              carrierId: load.carrier.relationId,
              amounts: new Map(
                plan.limits.map((limit, n) => [
                  String(n),
                  scales[n]!.whole(firstOf(limit.amount, stop.numbers)),
                ]),
              ),
              on: 0,
              off: 0,
              aside:
                load.carrier.asideMinutes === undefined
                  ? null
                  : load.carrier.asideMinutes * 60,
              from: load.brings ? ('base' as const) : there,
              to: load.brings ? there : ('end' as const),
            },
          ]
        : [],
      keep:
        stop.keep && home.has(stop.id)
          ? {
              runnerId: home.get(stop.id)!,
              begins: [begins.get(stop.id) ?? 0],
            }
          : null,
    };
  };
  const runnerOf = ({ trip, until }: DayTrip): RouteRunner => {
    const start = placeName(trip.start!);
    return {
      id: trip.id,
      name: trip.id,
      from: trip.leaves!,
      until,
      startPlaceId: start,
      end: plan.ends === 'start' ? { placeId: start } : 'atLastStop',
      base: {
        placeId: start,
        windows: [],
        within: 'begin',
        mayBeLate: false,
        seconds: 0,
        once: true,
      },
      carriers: plan.carriers.map(({ relationId, reach }) => ({
        id: relationId,
        reach,
      })),
      limits: carried
        ? plan.limits.map((limit, n) => {
            const counts = limit.counts
              .filter(
                ({ path }) => path.length === 0 || trip.carriers.has(path[0]!),
              )
              .map((ref) =>
                scales[n]!.whole(trip.numbers.get(numberKey(ref)) ?? null),
              );
            return {
              id: String(n),
              kind: limit.kind,
              measureId: String(n),
              carrierIds: limit.over,
              counts: counts.includes(null)
                ? null
                : counts.reduce<number>((sum, one) => sum + one!, 0),
              most: scales[n]!.whole(firstOf(limit.most, trip.numbers)),
              passing: limit.passing,
              ungiven: limit.ungiven,
            };
          })
        : [],
      onBoard: [],
    };
  };

  /** The order that stands without what goes, and each new piece where it costs
   * least: nobody's turn is changed for nothing. */
  const near = (one: DayTrip, then: readonly DayStop[]): Judged | null => {
    const stays = inOrder(one.stops).filter(({ id }) =>
      then.some((stop) => stop.id === id),
    ) as DayStop[];
    const comes = then.filter((stop) => !stays.includes(stop));
    if (comes.length * then.length > NEAR) return null;
    let now = judge(one, stays);
    let stops = stays;
    for (const stop of comes) {
      let best: { stops: DayStop[]; judged: Judged } | null = null;
      for (let at = 0; at <= stops.length; at += 1) {
        const tried = stops.toSpliced(at, 0, stop);
        const judged = judge(one, tried);
        if (judged && (!best || judged.cost < best.judged.cost))
          best = { stops: tried, judged };
      }
      if (!best) return null;
      ({ stops, judged: now } = best);
    }
    return now;
  };

  let left = STEPS;
  /** One plan, with this work; trips it finds nothing good for are left alone
   * and the search runs again without them. */
  const attempt = (free: readonly DayStop[]) => {
    const leftAlone = new Set<string>();
    for (;;) {
      const trips = all.filter(({ trip }) => !leftAlone.has(trip.id));
      if (!trips.length || left <= 0)
        return {
          routes: [] as { one: DayTrip; judged: Judged }[],
          out: free.map(({ id }) => id),
          leftAlone: new Set(all.map(({ trip }) => trip.id)),
        };
      const byId = new Map(trips.map((one) => [one.trip.id, one]));
      const work = [...trips.flatMap(({ stops }) => stops), ...free];
      const steps = Math.min(left, STEPS_AT_ONCE);
      const standing = trips.flatMap(({ trip, stops }): RouteOrder[] =>
        stops.some(({ keep }) => keep)
          ? [
              {
                runnerId: trip.id,
                stops: inOrder(stops).map(({ id }) => id),
                carriers: new Map(
                  stops.flatMap((stop) => {
                    const carrier = loadOf(stop)?.carrier;
                    return carrier
                      ? [[stop.id, carrier.relationId] as const]
                      : [];
                  }),
                ),
              },
            ]
          : [],
      );
      const found = planRoutes(
        {
          runners: trips.map(runnerOf),
          work: work.map(workOf),
          prices,
          travel: driveBetween(plan),
          suits: (workId, tripId) => {
            const load = loadOf(stopOf.get(workId)!);
            if (
              load &&
              (!load.carrier ||
                !byId.get(tripId)!.trip.carriers.has(load.carrier.relationId))
            )
              return null;
            const from = home.get(workId);
            // To change trips is only worth it where it saves something.
            if (from === undefined || from === tripId) return 0;
            return asked.stay ? null : WORTH;
          },
          steps,
        },
        standing,
      );
      left -= Math.max(1, found.steps);
      const before = leftAlone.size;
      for (const id of found.leftAlone) leftAlone.add(id);
      const out = found.notPlaced.map(({ workId }) => workId);
      if (!mayTakeOut)
        for (const id of out) if (home.has(id)) leftAlone.add(home.get(id)!);
      const routes = trips.flatMap((one) => {
        const then = (
          found.routes.find(({ runnerId }) => runnerId === one.trip.id)
            ?.stops ?? []
        ).flatMap((id) => (id === null ? [] : [stopOf.get(id)!]));
        const [searched, by] = [judge(one, then), near(one, then)];
        const judged =
          by && (!searched || by.cost <= searched.cost + WORTH) ? by : searched;
        if (!judged) leftAlone.add(one.trip.id);
        return judged ? [{ one, judged }] : [];
      });
      if (leftAlone.size === before) return { routes, out, leftAlone };
    }
  };

  let anyDay: PlannedDay['anyDay'] = asked.anyDay.length ? 'placed' : 'none';
  let got = attempt([...asked.free, ...asked.anyDay]);
  if (got.out.some((id) => undated.has(id))) {
    anyDay = 'left';
    left = Math.max(left, STEPS_AT_ONCE);
    got = attempt(asked.free);
  }
  const { routes, out, leftAlone } = got;

  /** What is placed, by urgency, the highest first. */
  const placed = (ids: readonly string[]) =>
    ids.map((id) => priority(stopOf.get(id)!)).sort((a, b) => b - a);
  const stands = routes.map(({ one }) =>
    judge(one, inOrder(one.stops) as DayStop[]),
  );
  const idsOf = ({ stops }: PlannedTrip) => stops.map(({ id }) => id);
  const same = routes.every(
    ({ one, judged }) =>
      idsOf(judged.planned).join() ===
      inOrder(one.stops)
        .map(({ id }) => id)
        .join(),
  );
  const better = (): boolean => {
    if (same) return false;
    // One of them does not hold as it stands, and all of them do then.
    if (stands.includes(null)) return true;
    const now = placed(routes.flatMap(({ one }) => one.stops.map((s) => s.id)));
    const then = placed(routes.flatMap(({ judged }) => idsOf(judged.planned)));
    for (let n = 0; n < Math.max(now.length, then.length); n += 1)
      if (now[n] !== then[n]) return (then[n] ?? -1) > (now[n] ?? -1);
    return (
      total(routes.map(({ judged }) => judged)) + WORTH <=
      total(stands as Judged[])
    );
  };
  return {
    routes: routes.map(({ one, judged }) => ({
      tripId: one.trip.id,
      stopIds: idsOf(judged.planned),
    })),
    takenOut: out.filter((id) => home.has(id)),
    notPlaced: out.filter((id) => !home.has(id)),
    leftAlone: [...leftAlone],
    anyDay,
    better: better(),
  };
}

/** The numbers that make them stand in this order, with as few of them changed
 * as there can be. Null: one whose number is fixed leaves no room for that. */
export function ordersFor(
  stops: readonly (Pick<DayStop, 'fixed'> & {
    readonly id: string;
    readonly order: number | null;
  })[],
): readonly PlanOrderEdit[] | null {
  // One keeps its number where there is room for all before it and between.
  const room = stops.map(({ order }, n) => (order === null ? -1 : order - n));
  const best = room.map(() => ({ length: 0, before: -1 }));
  let last = -1;
  room.forEach((own, n) => {
    if (own < 1) return;
    let before = -1;
    // Nothing that is fixed may be passed over.
    const from = stops.findLastIndex(({ fixed }, k) => fixed && k < n);
    if (from >= 0 && !best[from]!.length) return;
    for (let k = Math.max(0, from); k < n; k += 1)
      if (
        best[k]!.length &&
        room[k]! <= own &&
        best[k]!.length > (before < 0 ? 0 : best[before]!.length)
      )
        before = k;
    if (from >= 0 && before < 0) return;
    best[n] = {
      length: 1 + (before < 0 ? 0 : best[before]!.length),
      before,
    };
    if (last < 0 || stops[n]!.fixed || best[n].length > best[last]!.length)
      last = n;
  });
  const end = stops.findLastIndex(({ fixed }) => fixed);
  if (end >= 0 && !best[end]!.length) return null;
  const stay = new Set<number>();
  for (let n = last; n >= 0; n = best[n]!.before) stay.add(n);
  let now = 0;
  return stops.flatMap(({ id, order }, n) => {
    now = stay.has(n) ? order! : now + 1;
    return stay.has(n) ? [] : [{ id, order: now }];
  });
}
