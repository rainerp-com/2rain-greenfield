/**
 * ROUTES-2A: whether ONE order of stops works, and when. Every route that is
 * ever shown or used has passed here, whoever thought of it.
 *
 * It finishes as early as the windows allow; among the ways to do that it
 * begins as late as it can, so waiting is never invented. Beside that it says
 * the latest beginning that still works. Seconds on one clock; it reads none.
 */
import {
  loadRoute,
  routeDistinct,
  RouteInputError,
  routeWhole,
  type RouteCarrier,
  type RouteLimit,
  type RouteLoad,
  type RouteLoading,
  type RouteLoadProblem,
  type RouteLoadStop,
} from './route-load.js';

export interface RouteWindow {
  readonly from: number;
  readonly until: number;
}

export interface RouteStop extends RouteLoadStop {
  /** Null: the place is not known, and no route goes there. */
  readonly placeId: string | null;
  /** In order, none over another; two that touch are one. None: any time. */
  readonly windows: readonly RouteWindow[];
  /** What has to lie in the window: the beginning, or the whole of it. */
  readonly within: 'begin' | 'finish';
  /** After the last window it may still be done, and counts as late. */
  readonly mayBeLate: boolean;
  /** By at most so much, where it may be late; none: by any time. */
  readonly lateBy?: number;
  /** Time there beside putting on and taking off. */
  readonly seconds: number;
  /** Stops that come before this one, on this route. */
  readonly after: readonly string[];
  /** When it cannot be there, no part of it: others use what it shares. In
   * order, none over another. */
  readonly full?: readonly RouteWindow[];
  /** All of it lies in here, beside its windows: something comes before or
   * after it. */
  readonly open?: RouteWindow;
  /** It begins then and at no other moment, windows and all else as ever. */
  readonly at?: number;
}

export interface RouteTravel {
  readonly seconds: number;
  /** Null: not known. */
  readonly distance: number | null;
}

export interface RouteInput {
  /** The time there is for all of it. */
  readonly from: number;
  readonly until: number;
  readonly startPlaceId: string | null;
  readonly end: 'atLastStop' | { readonly placeId: string | null };
  readonly carriers: readonly RouteCarrier[];
  readonly limits: readonly RouteLimit[];
  readonly onBoard: readonly RouteLoad[];
  readonly stops: readonly RouteStop[];
  /** From one place to another, in that direction; null: not known. */
  readonly travel: (from: string, to: string) => RouteTravel | null;
  /** True: the caller made it from what was read before, piece by piece, and
   * asks again and again. What it says of the route stays the same. */
  readonly read?: boolean;
  /** True: it begins as early as it may and waits on the way, where else it
   * would begin as late as it can. */
  readonly early?: boolean;
}

export type RouteProblem =
  | RouteLoadProblem
  /** `stopId` null: where the route starts or ends. */
  | { readonly kind: 'placeNotKnown'; readonly stopId: string | null }
  | {
      readonly kind: 'travelNotKnown';
      readonly from: string;
      readonly to: string;
    }
  | {
      readonly kind: 'comesBefore';
      readonly stopId: string;
      readonly after: string;
    }
  /** It takes longer than any of its windows. */
  | { readonly kind: 'windowTooShort'; readonly stopId: string }
  | { readonly kind: 'tooLate'; readonly stopId: string; readonly by: number }
  /** Others use what it shares there for as long as it could begin. Where it
   * finds a turn, but one that makes a later stop too late, that one is. */
  | { readonly kind: 'noTurn'; readonly stopId: string }
  /** Not then (`at`), or what comes before or after it leaves it no time
   * (`open`), at least not beside others who use what it shares. */
  | { readonly kind: 'notOpen'; readonly stopId: string }
  | { readonly kind: 'endsTooLate'; readonly by: number };

export interface RouteStopTimes {
  readonly stopId: string;
  readonly arrives: number;
  readonly begins: number;
  readonly leaves: number;
  readonly waits: number;
  readonly late: number;
}

export interface RouteTimes {
  readonly begins: number;
  /** The latest beginning with which all of it still works, nothing later than
   * it has to be. */
  readonly latest: number;
  readonly ends: number;
  readonly travels: number;
  /** Null where one part of the way has none. */
  readonly distance: number | null;
  readonly waits: number;
  readonly late: number;
  readonly stops: readonly RouteStopTimes[];
}

export interface CheckedRoute {
  /** Null exactly where there is a problem. */
  readonly times: RouteTimes | null;
  readonly problems: readonly RouteProblem[];
  readonly warnings: readonly RouteLoadProblem[];
  readonly loading: RouteLoading;
}

/** One stop, as the clock sees it. */
interface Timed {
  readonly stop: RouteStop;
  readonly travel: number;
  readonly seconds: number;
  /** When it may begin and is not late, in order; and when it may, but late.
   * Null: any time. */
  readonly ranges: readonly RouteWindow[] | null;
  readonly lateRanges: readonly RouteWindow[];
  /** After this it is late; null: never late, or never done late. */
  readonly last: RouteWindow | null;
}

const joined = (windows: readonly RouteWindow[]): RouteWindow[] => {
  const out: RouteWindow[] = [];
  for (const window of windows) {
    const last = out.at(-1);
    if (last?.until === window.from)
      out[out.length - 1] = { from: last.from, until: window.until };
    else out.push(window);
  }
  return out;
};

/** Of these beginnings, the ones with which it is there while it is not full. */
const outside = (
  ranges: readonly RouteWindow[],
  full: readonly RouteWindow[],
  seconds: number,
): readonly RouteWindow[] => {
  if (!full.length || !seconds) return ranges;
  const out: RouteWindow[] = [];
  for (const range of ranges) {
    let { from } = range;
    for (const taken of full) {
      if (taken.until <= from || taken.until === taken.from) continue;
      const until = Math.min(range.until, taken.from - seconds);
      if (until >= from) out.push({ from, until });
      from = Math.max(from, taken.until);
    }
    if (from <= range.until) out.push({ from, until: range.until });
  }
  return out;
};

/** Of these beginnings, the ones it is held to by `open` and `at`. */
const inside = (
  ranges: readonly RouteWindow[],
  { open, at }: RouteStop,
  seconds: number,
): readonly RouteWindow[] =>
  open || at !== undefined
    ? ranges
        .map(({ from, until }) => ({
          from: Math.max(from, open?.from ?? 0, at ?? 0),
          until: Math.min(
            until,
            open ? open.until - seconds : Infinity,
            at ?? Infinity,
          ),
        }))
        .filter(({ from, until }) => until >= from)
    : ranges;

const begun = (t: Timed, arrives: number): number | null => {
  if (!t.ranges) return arrives;
  const range =
    t.ranges.find(({ until }) => until >= arrives) ??
    t.lateRanges.find(({ until }) => until >= arrives);
  return range ? Math.max(arrives, range.from) : null;
};
const lateBy = (t: Timed, begins: number) =>
  t.last ? Math.max(0, begins - t.last.until) : 0;

function readable({ from, until, stops }: RouteInput): void {
  routeWhole(from, 'the beginning');
  if (routeWhole(until, 'the end') < from)
    throw new RouteInputError('it ends before it begins');
  for (const stop of stops) {
    routeWhole(stop.seconds, 'the time at a stop');
    routeWhole(stop.lateBy ?? 0, 'how late at most');
    routeWhole(stop.at ?? 0, 'when it begins');
    routeDistinct(stop.after, 'a stop that comes before');
    for (const windows of [
      stop.windows,
      stop.full ?? [],
      stop.open ? [stop.open] : [],
    ]) {
      let before = 0;
      for (const window of windows) {
        if (routeWhole(window.from, 'a window') < before)
          throw new RouteInputError('windows overlap or are out of order');
        if (routeWhole(window.until, 'a window') < window.from)
          throw new RouteInputError('a window closes before it opens');
        before = window.until;
      }
    }
  }
}

export function checkRoute(input: RouteInput): CheckedRoute {
  const { from, until, stops, end } = input;
  if (!input.read) readable(input);
  const loading = loadRoute(input);
  const problems: RouteProblem[] = [...loading.problems];

  const seen = new Set<string>();
  for (const stop of stops) {
    for (const after of stop.after)
      if (!seen.has(after))
        problems.push({ kind: 'comesBefore', stopId: stop.id, after });
    seen.add(stop.id);
  }

  let distance: number | null = 0;
  const way = (a: string | null, b: string | null): number | null => {
    if (a === null || b === null) return null;
    if (a === b) return 0;
    const travel = input.travel(a, b);
    if (!travel) {
      problems.push({ kind: 'travelNotKnown', from: a, to: b });
      return null;
    }
    distance =
      distance === null || travel.distance === null
        ? null
        : distance + routeWhole(travel.distance, 'a distance');
    return routeWhole(travel.seconds, 'the time of a way');
  };
  if (
    input.startPlaceId === null ||
    (end !== 'atLastStop' && end.placeId === null)
  )
    problems.push({ kind: 'placeNotKnown', stopId: null });
  for (const stop of stops)
    if (stop.placeId === null)
      problems.push({ kind: 'placeNotKnown', stopId: stop.id });

  const timed: Timed[] = [];
  let known = true;
  let at = input.startPlaceId;
  stops.forEach((stop, n) => {
    const travel = way(at, stop.placeId);
    known &&= travel !== null;
    at = stop.placeId;
    const seconds = stop.seconds + loading.stops[n]!.seconds;
    const starts = joined(stop.windows).map((w) =>
      stop.within === 'finish' ? { ...w, until: w.until - seconds } : w,
    );
    const ranges = starts.filter((w) => w.until >= w.from);
    // Late counts from the last window, also where the work is longer than it.
    const last = (stop.mayBeLate ? starts : ranges).at(-1) ?? null;
    const lateRanges =
      last && stop.mayBeLate
        ? [
            {
              from: Math.max(last.from, last.until + 1),
              until: last.until + (stop.lateBy ?? Infinity),
            },
          ].filter((w) => w.until >= w.from)
        : [];
    if (starts.length && !ranges.length && !lateRanges.length) {
      problems.push({ kind: 'windowTooShort', stopId: stop.id });
      known = false;
    }
    const may = (all: readonly RouteWindow[]) =>
      inside(outside(all, stop.full ?? [], seconds), stop, seconds);
    timed.push({
      stop,
      travel: travel ?? 0,
      seconds,
      ranges:
        starts.length || stop.full?.length || stop.open || stop.at !== undefined
          ? may(starts.length ? ranges : [{ from: 0, until: Infinity }])
          : null,
      lateRanges: may(lateRanges),
      last,
    });
  });
  const home = end === 'atLastStop' ? 0 : way(at, end.placeId);
  known &&= home !== null;

  /** All of it, begun at this moment; null where a stop comes too late. */
  const run = (begins: number, tell: boolean) => {
    let now = begins;
    const out: RouteStopTimes[] = [];
    for (const t of timed) {
      const arrives = now + t.travel;
      const starts = begun(t, arrives);
      if (starts === null) {
        // Late whoever else is there, or only for want of a turn.
        const most = t.stop.mayBeLate ? (t.stop.lateBy ?? Infinity) : 0;
        const by = t.last
          ? Math.max(arrives, t.last.from) - t.last.until - most
          : 0;
        if (tell)
          problems.push(
            by > 0
              ? { kind: 'tooLate', stopId: t.stop.id, by }
              : {
                  kind:
                    t.stop.open || t.stop.at !== undefined
                      ? 'notOpen'
                      : 'noTurn',
                  stopId: t.stop.id,
                },
          );
        return null;
      }
      now = starts + t.seconds;
      out.push({
        stopId: t.stop.id,
        arrives,
        begins: starts,
        leaves: now,
        waits: starts - arrives,
        late: lateBy(t, starts),
      });
    }
    return { stops: out, ends: now + home! };
  };

  // Begun at once, every stop is as early as it can be, so where this fails
  // nothing works, and nothing can be less late than this.
  const first = known ? run(from, true) : null;
  if (first && first.ends > until)
    problems.push({ kind: 'endsTooLate', by: first.ends - until });
  if (!first || problems.length)
    return { times: null, problems, warnings: loading.warnings, loading };

  /** The latest beginning that still ends by then, no stop later than it has
   * to be: from the last stop back to the first. */
  const latestFor = (ends: number): number => {
    let by = ends - home!;
    for (let n = timed.length - 1; n >= 0; n -= 1) {
      const t = timed[n]!;
      const latest = by - t.seconds;
      const early = first.stops[n]!;
      const range = t.ranges?.findLast((w) => w.from <= latest);
      const begins =
        early.late > 0
          ? early.begins
          : range
            ? Math.min(latest, range.until)
            : latest;
      by = begins - t.travel;
    }
    return by;
  };
  const begins = input.early ? from : latestFor(first.ends);
  const chosen = run(begins, false)!;
  const total = (one: (stop: RouteStopTimes) => number) =>
    chosen.stops.reduce((sum, stop) => sum + one(stop), 0);
  return {
    times: {
      begins,
      latest: latestFor(until),
      ends: chosen.ends,
      travels: timed.reduce((sum, t) => sum + t.travel, 0) + home!,
      distance,
      waits: total((stop) => stop.waits),
      late: total((stop) => stop.late),
      stops: chosen.stops,
    },
    problems,
    warnings: loading.warnings,
    loading,
  };
}
