/**
 * ROUTES-3: from a company's own records to one checked route and back to
 * words. Pure: whoever reads the records hands them in, whoever asks (a list,
 * an action) gets the same answer. Every yes comes from `checkRoute`; a time
 * that is told although something fails is the earliest there can be.
 */
import {
  numberKey,
  START_OF_ROUTE,
  type BoundCarrier,
  type BoundLimit,
  type BoundNumber,
  type BoundPlacePlan,
} from './place-plan.js';
import {
  checkRoute,
  type RouteProblem,
  type RouteStop,
} from './route-check.js';
import type { RouteLimit, RouteLoad } from './route-load.js';

/** Decimal degrees, as an address keeps the pin a person set. */
export interface PlanPin {
  readonly latitude: string;
  readonly longitude: string;
}
export interface PlanTripRow {
  readonly id: string;
  /** Epoch seconds. */
  readonly leaves: number | null;
  readonly back: number | null;
  readonly start: PlanPin | null;
  /** The links of the trip that lead to a record. */
  readonly carriers: ReadonlySet<string>;
  /** By `numberKey`: decimals as text. */
  readonly numbers: ReadonlyMap<string, string | null>;
  /** ROUTES-3B: what its links name and what is booked, by role; absent: it is
   * not compared. */
  readonly booked?: PlanBooked | undefined;
}
export interface PlanBooked {
  readonly roles: ReadonlyMap<
    string,
    {
      /** The record its link names. */
      readonly named: string | null;
      readonly live: BookedNow | null;
    }
  >;
  /** Epoch seconds: a trip that is over is not compared any more. */
  readonly now: number;
}
/** What is held, confirmed or out in one role, epoch seconds. */
export interface BookedNow {
  readonly unitId: string;
  readonly from: number;
  readonly until: number;
}
export interface PlanStopRow {
  readonly id: string;
  readonly title: string;
  readonly order: number | null;
  readonly place: PlanPin | null;
  readonly from: number | null;
  readonly until: number | null;
  readonly minutes: string | null;
  /** The choices and yes/no it says, by field: an option, or "true". */
  readonly says: ReadonlyMap<string, string | null>;
  readonly numbers: ReadonlyMap<string, string | null>;
  /** ROUTES-3C: read only where a whole day is planned: the higher goes first,
   * and what stays where it is. */
  readonly urgent?: number;
  readonly keep?: boolean;
}
export type Holds = 'yes' | 'no' | 'notKnown';
export interface PlanSaid {
  /** What does not hold. */
  readonly fails: readonly string[];
  /** What is not known. */
  readonly gaps: readonly string[];
  /** What is only to be said. */
  readonly notes: readonly string[];
}
export interface PlannedStop {
  readonly id: string;
  /** 1 and on, as it is gone through. */
  readonly at: number;
  readonly drives: number | null;
  readonly metres: number | null;
  readonly arrives: number | null;
  readonly begins: number | null;
  readonly leaves: number | null;
  readonly waits: number | null;
  readonly late: number | null;
  /** After it, by limit: "Weight 3,000 of 10,000". */
  readonly onBoard: string | null;
  readonly times: PlanSaid;
  readonly load: PlanSaid;
}
export interface PlannedTrip {
  readonly id: string;
  readonly stops: readonly PlannedStop[];
  /** When it leaves, the latest that still works, and when it is back. */
  readonly leaves: number | null;
  readonly latest: number | null;
  readonly back: number | null;
  /** Of the trip itself, and of no one stop. */
  readonly times: PlanSaid;
  readonly load: PlanSaid;
}

/** It says that something is booked for longer only from here on. */
export const SPARE_WORTH_SAYING = 3_600;
/** One trip has at most so many stops; more is said, never cut. */
export const MOST_STOPS_OF_TRIP = 200;
/** 31 December 9999: a window that nobody closed. */
const NEVER = 253_402_300_799;
const EARTH = 6_371_008.8;

/** Metres in a straight line over the ground. */
export function straightMetres(a: PlanPin, b: PlanPin): number {
  const rad = (degrees: string) => (Number(degrees) * Math.PI) / 180;
  const [lat, lat2] = [rad(a.latitude), rad(b.latitude)];
  const across = Math.sin((lat2 - lat) / 2) ** 2;
  const along = Math.sin((rad(b.longitude) - rad(a.longitude)) / 2) ** 2;
  const h = across + Math.cos(lat) * Math.cos(lat2) * along;
  return Math.round(2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h))));
}

const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/u;
/** Decimals of one limit as whole numbers in the smallest step any of them
 * has. What is below zero or too large to add up exactly is not known. */
export function scaled(all: readonly (string | null)[]) {
  const part = (text: string | null) =>
    (DECIMAL.exec(text ?? '')?.[3] ?? '').replace(/0+$/u, '').length;
  const step = Math.max(0, ...all.map(part));
  const whole = (text: string | null): number | null => {
    const read = DECIMAL.exec(text ?? '');
    if (!read || (read[1] && /[1-9]/u.test(text!))) return null;
    const fraction = (read[3] ?? '').replace(/0+$/u, '').padEnd(step, '0');
    const value = Number(read[2]! + fraction);
    // Room to add up every load of a trip and stay exact.
    return value <= Number.MAX_SAFE_INTEGER / 1_000 ? value : null;
  };
  const words = (value: number) => {
    const digits = String(value).padStart(step + 1, '0');
    const at = digits.length - step;
    const front = digits.slice(0, at).replace(/\B(?=(?:\d{3})+$)/gu, ',');
    const rest = digits.slice(at).replace(/0+$/u, '');
    return rest ? `${front}.${rest}` : front;
  };
  return { whole, words };
}
/** The first number that is filled in. */
export const firstOf = (
  refs: readonly BoundNumber[],
  numbers: ReadonlyMap<string, string | null>,
): string | null => {
  for (const ref of refs) {
    const found = numbers.get(numberKey(ref));
    if (found != null) return found;
  }
  return null;
};
const named = (refs: readonly BoundNumber[]) =>
  refs.map(({ label }) => `“${label}”`).join(' and ');

/** Minutes, started ones counted, as a person says them. */
export function minutesWords(seconds: number): string {
  const minutes = Math.ceil(seconds / 60);
  const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
  return [
    ...(hours ? [`${String(hours)} ${hours === 1 ? 'hour' : 'hours'}`] : []),
    ...(rest || !hours
      ? [`${String(rest)} ${rest === 1 ? 'minute' : 'minutes'}`]
      : []),
  ].join(' ');
}

interface Said {
  fails: string[];
  gaps: string[];
  notes: string[];
}
const nothing = (): Said => ({ fails: [], gaps: [], notes: [] });

export const holdsOf = (...all: readonly PlanSaid[]): Holds =>
  all.some(({ fails }) => fails.length)
    ? 'no'
    : all.some(({ gaps }) => gaps.length)
      ? 'notKnown'
      : 'yes';
/** Whether all of it holds: the trip and each of its stops. */
export const tripHolds = (trip: PlannedTrip): Holds =>
  holdsOf(
    trip.times,
    trip.load,
    ...trip.stops.flatMap(({ times, load }) => [times, load]),
  );
export const saidWords = ({ fails, gaps, notes }: PlanSaid): string | null =>
  [...fails, ...gaps, ...notes].join(' ') || null;

/** What a load stands on by what the stop says, or why that is not known. */
export function carrierOf(
  carriers: readonly BoundCarrier[],
  stop: PlanStopRow,
): BoundCarrier | null {
  const says = carriers.find(
    ({ when }) =>
      when && stop.says.get(when.fieldId) === (when.optionId ?? 'true'),
  );
  return says ?? carriers.find(({ when }) => !when) ?? null;
}

/** Seconds there; null: empty, or no time. */
export function secondsThere(
  plan: Pick<BoundPlacePlan, 'minutesFieldId'>,
  { minutes }: Pick<PlanStopRow, 'minutes'>,
): number | null {
  if (plan.minutesFieldId === undefined) return 0;
  const read = DECIMAL.exec(minutes ?? '');
  const seconds = Math.ceil(Number(minutes) * 60 - 1e-9);
  return read && !read[1] && seconds <= 31_536_000 ? seconds : null;
}
/** When it can be there; none: any time, or its two ends are the wrong way
 * round, which is said by itself. */
export function windowsOf({
  from: opens,
  until: shuts,
}: Pick<PlanStopRow, 'from' | 'until'>): RouteStop['windows'] {
  const [from, until] = [Math.max(0, opens ?? 0), shuts ?? NEVER];
  return (opens === null && shuts === null) || until < from
    ? []
    : [{ from, until }];
}
/** A pin as the name of its place: two stops at one pin are no drive apart. */
export const placeName = ({ latitude, longitude }: PlanPin): string =>
  `${latitude},${longitude}`;
export function driveBetween(plan: { readonly speed: number }) {
  const pin = (name: string): PlanPin => {
    const [latitude = '', longitude = ''] = name.split(',');
    return { latitude, longitude };
  };
  return (from: string, to: string) => {
    const distance = straightMetres(pin(from), pin(to));
    return {
      distance,
      seconds: Math.ceil((distance * 3_600) / (plan.speed * 1_000)),
    };
  };
}

export function planTrip(
  plan: BoundPlacePlan,
  trip: PlanTripRow,
  given: readonly PlanStopRow[],
  /** How a moment is written for a person, in the company's time. */
  clock: (second: number) => string,
): PlannedTrip {
  const stops = [...given].sort(
    (a, b) =>
      (a.order ?? Infinity) - (b.order ?? Infinity) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  const own = { times: nothing(), load: nothing() };
  const of = new Map(
    stops.map((stop) => [stop.id, { times: nothing(), load: nothing() }]),
  );
  const said = (id: string | null) => (id === null ? own : (of.get(id) ?? own));
  const name = (fieldId: string | undefined) =>
    `“${plan.names[fieldId ?? ''] ?? fieldId ?? ''}”`;
  if (stops.length > MOST_STOPS_OF_TRIP) {
    own.times.gaps.push(
      `It has ${String(stops.length)} of “${plan.label}”; at most ${String(MOST_STOPS_OF_TRIP)} can be worked out.`,
    );
    return empty();
  }

  // The order: a number for each, and no two alike.
  let ordered = true;
  stops.forEach((stop, at) => {
    const { gaps } = of.get(stop.id)!.times;
    if (stop.order === null) {
      gaps.push(`${name(plan.orderFieldId)} is empty.`);
      ordered = false;
    } else if (
      stops[at - 1]?.order === stop.order ||
      stops[at + 1]?.order === stop.order
    ) {
      gaps.push(
        `${name(plan.orderFieldId)} ${String(stop.order)} stands on two of them, so which goes first is not known.`,
      );
      ordered = false;
    }
  });
  if (trip.leaves === null)
    own.times.gaps.push(
      `${name(plan.leavesFieldId)} of “${plan.tripLabel}” is empty.`,
    );
  if (plan.backFieldId !== undefined && trip.back === null)
    own.times.notes.push(
      `${name(plan.backFieldId)} is empty: when it is back is not checked.`,
    );
  if (trip.start === null)
    own.times.gaps.push(
      `${name(plan.startFieldId)} of “${plan.tripLabel}” has no pin set by a person.`,
    );
  const early = trip.leaves !== null && trip.leaves < 0;
  if (early) own.times.gaps.push(`${name(plan.leavesFieldId)} is before 1970.`);
  if (trip.back !== null && trip.leaves !== null && trip.back < trip.leaves)
    own.times.fails.push(
      `${name(plan.backFieldId)} is before ${name(plan.leavesFieldId)}.`,
    );

  const placeOf = (pin: PlanPin | null) => pin && placeName(pin);
  const travel = driveBetween(plan);

  // What stands on what.
  const withLoads = plan.limits.length > 0 && plan.carriers.length > 0;
  /** Something stands there that is not counted: then no sum is told. */
  let partly = !ordered;
  const loads = new Map<string, RouteLoad>();
  const on = new Map<string, RouteLoad[]>();
  const off = new Map<string, string[]>();
  const put = <T>(all: Map<string, T[]>, id: string, one: T) =>
    all.set(id, [...(all.get(id) ?? []), one]);
  const scales = plan.limits.map((limit) =>
    scaled([
      ...stops.map((stop) => firstOf(limit.amount, stop.numbers)),
      ...limit.counts.map((ref) => trip.numbers.get(numberKey(ref)) ?? null),
      firstOf(limit.most, trip.numbers),
    ]),
  );
  const { does } = plan;
  if (withLoads && does)
    stops.forEach((stop, at) => {
      const what = stop.says.get(does.fieldId) ?? null;
      const { gaps } = of.get(stop.id)!.load;
      if (what === null) {
        gaps.push(`${name(does.fieldId)} is empty.`);
        partly = true;
        return;
      }
      const brings = does.brings.includes(what);
      if (!brings && !does.collects.includes(what)) return;
      const carrier = carrierOf(plan.carriers, stop);
      if (!carrier) {
        gaps.push('It does not say what the load stands on.');
        partly = true;
        return;
      }
      if (!trip.carriers.has(carrier.relationId)) {
        gaps.push(
          `The load stands on “${carrier.label}”, and “${plan.tripLabel}” has none.`,
        );
        partly = true;
        return;
      }
      const reloadsAt = (one: PlanStopRow) =>
        does.reloads.includes(one.says.get(does.fieldId) ?? '');
      const load: RouteLoad = {
        id: stop.id,
        carrierId: carrier.relationId,
        amounts: new Map(
          plan.limits.map((limit, n) => [
            String(n),
            scales[n]!.whole(firstOf(limit.amount, stop.numbers)),
          ]),
        ),
        on: 0,
        off: 0,
        aside:
          carrier.asideMinutes === undefined ? null : carrier.asideMinutes * 60,
      };
      loads.set(stop.id, load);
      if (brings) {
        put(
          on,
          stops.slice(0, at).findLast(reloadsAt)?.id ?? START_OF_ROUTE,
          load,
        );
        put(off, stop.id, stop.id);
      } else {
        put(on, stop.id, load);
        const next = stops.slice(at + 1).find(reloadsAt);
        if (next) put(off, next.id, stop.id);
      }
    });
  const limitOf = (limit: BoundLimit, n: number): RouteLimit => {
    // Nothing is there to weigh where the trip has none of it.
    const there = limit.counts.filter(
      ({ path }) => path.length === 0 || trip.carriers.has(path[0]!),
    );
    const counts = there.map((ref) =>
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
  };
  const limits = withLoads ? plan.limits.map(limitOf) : [];

  const minutes = (stop: PlanStopRow) => secondsThere(plan, stop);
  const routeStops = stops.map((stop): RouteStop => {
    const { times } = of.get(stop.id)!;
    const seconds = minutes(stop);
    if (seconds === null)
      times.gaps.push(`${name(plan.minutesFieldId)} is empty or no time.`);
    if (stop.place === null)
      times.gaps.push(`${name(plan.placeFieldId)} has no pin set by a person.`);
    const [from, until] = [Math.max(0, stop.from ?? 0), stop.until ?? NEVER];
    if (until < from)
      times.fails.push(
        `${name(plan.untilFieldId)} is before ${name(plan.fromFieldId)}.`,
      );
    return {
      id: stop.id,
      placeId: placeOf(stop.place),
      windows: windowsOf(stop),
      within: plan.within,
      mayBeLate: false,
      seconds: seconds ?? 0,
      after: [],
      on: on.get(stop.id) ?? [],
      off: off.get(stop.id) ?? [],
    };
  });
  const start = placeOf(trip.start);
  const leaves = trip.leaves !== null && !early ? trip.leaves : 0;
  const route = {
    from: leaves,
    until: Math.max(leaves, trip.back ?? NEVER),
    startPlaceId: start,
    end: plan.ends === 'start' ? { placeId: start } : ('atLastStop' as const),
    carriers: plan.carriers.map(({ relationId, reach }) => ({
      id: relationId,
      reach,
    })),
    limits,
    onBoard: [],
    // Loaded before it leaves: a stop of no time where it starts.
    stops: [
      ...(on.has(START_OF_ROUTE)
        ? [
            {
              id: START_OF_ROUTE,
              placeId: start,
              windows: [],
              within: 'begin' as const,
              mayBeLate: false,
              seconds: 0,
              after: [],
              on: on.get(START_OF_ROUTE)!,
              off: [],
            },
          ]
        : []),
      ...routeStops,
    ],
    travel,
  };
  const checked = checkRoute(route);
  for (const problem of checked.problems) say(problem, 'fails');
  for (const problem of checked.warnings) say(problem, 'notes');
  for (const n of checked.loading.unchecked)
    own.load.notes.push(
      `“${plan.limits[Number(n)]!.label}” is not checked: nobody gave the most.`,
    );

  // The checker was given 0 for what is empty: no time of that is ever told.
  const known =
    ordered &&
    trip.leaves !== null &&
    !early &&
    trip.start !== null &&
    stops.every((stop) => stop.place !== null && minutes(stop) !== null);
  const free = (stop: RouteStop): RouteStop => ({
    ...stop,
    windows: stop.windows.map(({ from }) => ({ from, until: NEVER })),
  });
  const bare = (stop: RouteStop): RouteStop => ({
    ...free(stop),
    on: [],
    off: [],
  });
  const eased = (as: (stop: RouteStop) => RouteStop) =>
    checkRoute({
      ...route,
      limits: [],
      until: NEVER * 2,
      stops: route.stops.map(as),
      early: true,
    }).times;
  // A route that fails: as early as it can be everywhere.
  const times = known ? (checked.times ?? eased(free) ?? eased(bare)) : null;
  const at = new Map(times?.stops.map((one) => [one.stopId, one]));
  const lates = new Map<string, number>();
  for (const stop of stops) {
    const one = at.get(stop.id);
    if (!one || stop.until === null || (stop.from ?? 0) > stop.until) continue;
    const when = plan.within === 'begin' ? one.begins : one.leaves;
    const late = Math.max(0, when - stop.until);
    lates.set(stop.id, late);
    if (late > 0)
      of.get(stop.id)!.times.fails.push(
        plan.within === 'begin'
          ? `It begins at ${clock(one.begins)}, ${minutesWords(late)} too late.`
          : `It is done at ${clock(one.leaves)}, ${minutesWords(late)} too late.`,
      );
  }
  if (times && trip.back !== null && times.ends > trip.back)
    own.times.fails.push(
      `It is back at ${clock(times.ends)}, ${minutesWords(times.ends - trip.back)} too late.`,
    );
  if (trip.booked && !(times && times.ends <= trip.booked.now))
    compareBooked(trip.booked, times);
  // Whatever it was, a route the checker refuses never reads as one that holds.
  const all = () =>
    [own, ...of.values()].flatMap(({ times: t, load }) => [t, load]);
  if (!checked.times && holdsOf(...all()) === 'yes')
    own.times.fails.push('This order does not work.');

  const loaded = new Map(checked.loading.stops.map((one) => [one.stopId, one]));
  let before: string | null = start;
  return {
    id: trip.id,
    leaves: times?.begins ?? null,
    latest: latestOf(),
    back: times?.ends ?? null,
    times: own.times,
    load: own.load,
    stops: stops.map((stop, index): PlannedStop => {
      const place = routeStops[index]!.placeId;
      // Without an order nobody knows which one is before it.
      const way =
        ordered && before !== null && place !== null
          ? travel(before, place)
          : null;
      before = place;
      const one = at.get(stop.id);
      const sums = loaded.get(stop.id)?.sums;
      return {
        id: stop.id,
        at: index + 1,
        drives: way?.seconds ?? null,
        metres: way?.distance ?? null,
        arrives: one?.arrives ?? null,
        begins: one?.begins ?? null,
        leaves: one?.leaves ?? null,
        waits: one?.waits ?? null,
        late: lates.get(stop.id) ?? (one ? 0 : null),
        onBoard: sums ? boardWords(sums) : null,
        ...of.get(stop.id)!,
      };
    }),
  };

  /** ROUTES-3B: what is checked is what the links name, and what others see as
   * taken is what is booked: where the two differ, it does not hold. */
  function compareBooked(
    { roles }: PlanBooked,
    planned: { readonly begins: number; readonly ends: number } | null,
  ) {
    const { fails, notes } = own.times;
    for (const { slotId, label } of plan.books ?? []) {
      const role = roles.get(slotId);
      const [named, live] = [role?.named ?? null, role?.live ?? null];
      if (named === null && live === null) continue;
      if (live === null) {
        fails.push(`“${label}” is chosen and not booked.`);
        continue;
      }
      if (named === null) {
        fails.push(`“${label}” is empty, and something is booked for it.`);
        continue;
      }
      if (named !== live.unitId) {
        fails.push(`Another “${label}” is booked than the one it names.`);
        continue;
      }
      if (!planned) continue;
      if (planned.begins < live.from)
        fails.push(
          `“${label}” is booked from ${clock(live.from)}, and it leaves at ${clock(planned.begins)}.`,
        );
      if (planned.ends > live.until)
        fails.push(
          `“${label}” is booked until ${clock(live.until)}, and it is back at ${clock(planned.ends)}.`,
        );
      else if (live.until - planned.ends >= SPARE_WORTH_SAYING)
        notes.push(
          `“${label}” is booked until ${clock(live.until)}, and it is back at ${clock(planned.ends)}: longer than it needs.`,
        );
    }
  }
  function boardWords(sums: ReadonlyMap<string, number | null>): string | null {
    return (
      plan.limits
        .flatMap((limit, n) => {
          if (limit.kind !== 'sum') return [];
          const { words } = scales[n]!;
          const [sum, { most, counts }] = [
            sums.get(String(n)) ?? null,
            limits[n]!,
          ];
          return [
            `${limit.label}: ${partly || sum === null || counts === null ? 'not known' : words(sum)}${most === null ? '' : ` of ${words(most)}`}`,
          ];
        })
        .join('; ') || null
    );
  }
  /** Nothing that ever closes: then there is no latest. Nor while something of
   * the load is not known: moving it aside takes minutes nobody counted. */
  function latestOf(): number | null {
    if (
      !known ||
      own.load.gaps.length ||
      [...of.values()].some(({ load }) => load.gaps.length)
    )
      return null;
    const latest = checked.times?.latest ?? null;
    return latest !== null && latest < NEVER / 2 ? latest : null;
  }
  function empty(): PlannedTrip {
    return {
      id: trip.id,
      leaves: null,
      latest: null,
      back: null,
      times: own.times,
      load: own.load,
      stops: stops.map((stop, index) => ({
        id: stop.id,
        at: index + 1,
        drives: null,
        metres: null,
        arrives: null,
        begins: null,
        leaves: null,
        waits: null,
        late: null,
        onBoard: null,
        ...of.get(stop.id)!,
      })),
    };
  }
  /** Times are told from the lateness itself, and what is missing stands on
   * its stop already; the rest is said here. What only one order makes fail is
   * not said while there is none. */
  function say(problem: RouteProblem, as: 'fails' | 'notes') {
    if (
      !ordered &&
      (problem.kind === 'inTheWay' ||
        (problem.kind === 'over' && problem.loadId === null))
    )
      return;
    switch (problem.kind) {
      case 'over': {
        const n = Number(problem.limitId);
        const limit = plan.limits[n]!;
        const { words } = scales[n]!;
        const most = limits[n]!.most!;
        const stop = problem.stopId === START_OF_ROUTE ? null : problem.stopId;
        const total = `${words(most + problem.by)}, ${words(problem.by)} more than the ${words(most)} there may be`;
        const piece = problem.loadId === null ? null : problem.loadId;
        said(piece ?? stop).load[as].push(
          piece !== null
            ? `“${limit.label}”: ${total}.`
            : stop === null
              ? `“${limit.label}” when it leaves: ${total}.`
              : `“${limit.label}” after it: ${total}.`,
        );
        return;
      }
      case 'amountNotKnown': {
        const limit = plan.limits[Number(problem.measureId)]!;
        said(problem.loadId).load.gaps.push(
          `“${limit.label}” is not known: ${named(limit.amount)} ${limit.amount.length > 1 ? 'are' : 'is'} empty.`,
        );
        return;
      }
      case 'limitNotKnown': {
        const n = Number(problem.limitId);
        const limit = plan.limits[n]!;
        const missing = [
          ...(limits[n]!.most === null ? [named(limit.most)] : []),
          ...(limits[n]!.counts === null ? [named(limit.counts)] : []),
        ];
        own.load.gaps.push(
          `“${limit.label}” cannot be checked: ${missing.join(' and ')} not filled in.`,
        );
        return;
      }
      case 'inTheWay':
        said(problem.stopId).load.fails.push(
          `What comes off here stands behind the load of “${stops.find((one) => one.id === problem.loadId)?.title ?? ''}”, which may not be moved.`,
        );
        return;
      default:
        return;
    }
  }
}
