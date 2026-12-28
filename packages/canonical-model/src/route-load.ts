/**
 * ROUTES-2A: what stands where after every stop of a route, what stands in the
 * way, and which limit it passes. A pure part of the routing engine: it knows
 * loads, carriers, limits and stops, and nothing of what a company calls them.
 *
 * Every limit that adds up has ONE form: some carriers, what counts already,
 * and the most. A deck (nothing counts already), what one carrier may pull
 * (the empty weight of the other counts) and a combined weight (both count) are
 * that same form with other numbers.
 *
 * An empty number is "not known" and never zero. Whole numbers only, in the
 * smallest step of their measure; a caller that has decimals scales them first.
 */

/** Something a load stands on. */
export interface RouteCarrier {
  readonly id: string;
  /** `end`: what went on last stands in front of the rest and comes off
   * first. `anywhere`: every load can be reached at any time. */
  readonly reach: 'end' | 'anywhere';
}

export interface RouteLoad {
  /** One going on and coming off. What goes on again later is another load. */
  readonly id: string;
  readonly carrierId: string;
  /** By measure; null, or none at all: not known. For a limit on each piece
   * it is the size of the largest piece. */
  readonly amounts: ReadonlyMap<string, number | null>;
  /** Seconds to put it on, and to take it off. */
  readonly on: number;
  readonly off: number;
  /** Seconds to move it out of the way and back; null: it may not be moved. */
  readonly aside: number | null;
}

export interface RouteLimit {
  readonly id: string;
  /** `sum`: all that stands on these carriers together. `piece`: each load. */
  readonly kind: 'sum' | 'piece';
  readonly measureId: string;
  readonly carrierIds: readonly string[];
  /** What counts before any load does; null: not known. */
  readonly counts: number | null;
  readonly most: number | null;
  readonly passing: 'refuse' | 'warn';
  /** Where `most` is null: no route, or only a word that it was not checked. */
  readonly ungiven: 'refuse' | 'say';
}

export interface RouteLoadStop {
  readonly id: string;
  /** What goes on here, in any order: the order is worked out. */
  readonly on: readonly RouteLoad[];
  /** The loads that come off here. */
  readonly off: readonly string[];
}

/** `stopId` null: before the first stop. */
export type RouteLoadProblem =
  | {
      readonly kind: 'over';
      readonly limitId: string;
      readonly stopId: string | null;
      /** The piece that is too large; null: all together. */
      readonly loadId: string | null;
      readonly by: number;
    }
  | {
      readonly kind: 'amountNotKnown';
      readonly loadId: string;
      readonly measureId: string;
    }
  | { readonly kind: 'limitNotKnown'; readonly limitId: string }
  | {
      readonly kind: 'inTheWay';
      readonly stopId: string;
      /** What may not be moved. */
      readonly loadId: string;
    }
  | {
      readonly kind: 'notOnBoard';
      readonly stopId: string;
      readonly loadId: string;
    };

export interface RouteLoadedStop {
  readonly stopId: string;
  /** In the order they come off, go on, and are lifted aside. */
  readonly off: readonly string[];
  readonly on: readonly string[];
  readonly aside: readonly string[];
  /** For all of that together. */
  readonly seconds: number;
  /** What stands on each carrier when the stop is done, the deepest first.
   * What was lifted aside may go back in another order than it stood. */
  readonly stands: ReadonlyMap<string, readonly string[]>;
  /** By limit that adds up, when the stop is done; null: not known. */
  readonly sums: ReadonlyMap<string, number | null>;
}

export interface RouteLoading {
  readonly stops: readonly RouteLoadedStop[];
  readonly problems: readonly RouteLoadProblem[];
  readonly warnings: readonly RouteLoadProblem[];
  /** The limits nobody gave, where that is only to be said. */
  readonly unchecked: readonly string[];
  /** What is still on board at the end, by carrier, the deepest first. */
  readonly left: ReadonlyMap<string, readonly string[]>;
}

/** A caller's mistake, never a company's: no words for it are owed. */
export class RouteInputError extends Error {
  constructor(what: string) {
    super(`This route cannot be read: ${what}.`);
  }
}

export function routeWhole(value: number, what: string): number {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new RouteInputError(`${what} is not a whole number from 0 up`);
  return value;
}

export function routeDistinct(ids: readonly string[], what: string): void {
  if (new Set(ids).size !== ids.length)
    throw new RouteInputError(`${what} is named twice`);
}

export function loadRoute(input: {
  readonly carriers: readonly RouteCarrier[];
  readonly limits: readonly RouteLimit[];
  /** On board before the first stop, the deepest first on each carrier. */
  readonly onBoard: readonly RouteLoad[];
  readonly stops: readonly RouteLoadStop[];
}): RouteLoading {
  const { carriers, limits, onBoard, stops } = input;
  const all = [...onBoard, ...stops.flatMap((stop) => stop.on)];
  const loads = new Map(all.map((load) => [load.id, load]));
  const reach = new Map(carriers.map((one) => [one.id, one.reach]));
  readable();

  const problems: RouteLoadProblem[] = [];
  const warnings: RouteLoadProblem[] = [];
  const stacks = new Map<string, RouteLoad[]>(
    carriers.map((one) => [one.id, []]),
  );
  // Later than any stop: what stays on board stands deepest.
  const offAt = new Map<string, number>();
  stops.forEach((stop, at) => stop.off.forEach((id) => offAt.set(id, at)));
  const leaves = (load: RouteLoad) => offAt.get(load.id) ?? stops.length;

  const open = limits.filter((limit) => {
    if (limit.most !== null && limit.counts !== null) return true;
    if (limit.most === null && limit.ungiven === 'say') return false;
    // It matters only where something is ever put on these carriers.
    if (all.some((load) => limit.carrierIds.includes(load.carrierId)))
      problems.push({ kind: 'limitNotKnown', limitId: limit.id });
    return false;
  });
  const unchecked = limits.flatMap((limit) =>
    limit.most === null && limit.ungiven === 'say' ? [limit.id] : [],
  );
  const asked = new Set<string>();
  const said = new Map<string, { readonly n: number; readonly by: number }>();

  const over = (
    limit: RouteLimit,
    stopId: string | null,
    loadId: string | null,
    amount: number,
  ) => {
    if (amount <= limit.most!) return;
    // Said once for a limit, where it is passed by the most.
    const by = amount - limit.most!;
    const key = JSON.stringify([limit.id, loadId]);
    const before = said.get(key);
    if (before && before.by >= by) return;
    const list = limit.passing === 'warn' ? warnings : problems;
    const n = before?.n ?? list.length;
    list[n] = { kind: 'over', limitId: limit.id, stopId, loadId, by };
    said.set(key, { n, by });
  };
  /** Checks each piece that came, then everything together. */
  const check = (stopId: string | null, came: readonly RouteLoad[]) => {
    for (const limit of open)
      for (const load of came) {
        if (!limit.carrierIds.includes(load.carrierId)) continue;
        const amount = load.amounts.get(limit.measureId) ?? null;
        const key = JSON.stringify([load.id, limit.measureId]);
        if (amount === null) {
          if (!asked.has(key))
            problems.push({
              kind: 'amountNotKnown',
              loadId: load.id,
              measureId: limit.measureId,
            });
          asked.add(key);
        } else if (limit.kind === 'piece')
          over(limit, stopId, load.id, limit.counts! + amount);
      }
    const sums = new Map<string, number | null>();
    for (const limit of limits) {
      if (limit.kind !== 'sum') continue;
      let sum: number | null = limit.counts;
      for (const carrierId of limit.carrierIds)
        for (const load of stacks.get(carrierId)!) {
          const amount = load.amounts.get(limit.measureId) ?? null;
          sum =
            sum === null || amount === null
              ? null
              : routeWhole(sum + amount, 'a sum');
        }
      sums.set(limit.id, sum);
      if (sum !== null && open.includes(limit)) over(limit, stopId, null, sum);
    }
    return sums;
  };

  const standing = () =>
    new Map([...stacks].map(([id, stack]) => [id, stack.map((one) => one.id)]));

  for (const load of onBoard) stacks.get(load.carrierId)!.push(load);
  check(null, onBoard);

  const done = stops.map((stop): RouteLoadedStop => {
    const off: string[] = [];
    const aside: string[] = [];
    let seconds = 0;
    const going = new Set(stop.off);
    // Off the carrier for a moment, in the order they stood.
    const lifted = new Map<string, RouteLoad[]>();
    for (const [carrierId, stack] of stacks) {
      const deepest = stack.findIndex((load) => going.has(load.id));
      if (deepest < 0) continue;
      const end = reach.get(carrierId) === 'end';
      // From the end inward: each comes off once, however many wait behind it.
      for (const load of stack.slice(deepest).reverse())
        if (going.has(load.id)) {
          off.push(load.id);
          seconds += load.off;
        } else if (end) {
          if (load.aside === null)
            problems.push({
              kind: 'inTheWay',
              stopId: stop.id,
              loadId: load.id,
            });
          aside.push(load.id);
          seconds += load.aside ?? 0;
        }
      const stay = (load: RouteLoad) => !going.has(load.id);
      if (end) lifted.set(carrierId, stack.slice(deepest).filter(stay));
      stacks.set(carrierId, end ? stack.slice(0, deepest) : stack.filter(stay));
    }
    for (const id of stop.off)
      if (!off.includes(id))
        problems.push({ kind: 'notOnBoard', stopId: stop.id, loadId: id });
    // What comes off last goes on first; the ID settles the rest. What was
    // lifted goes back by the same rule, together with what is new: nothing
    // that is off the carrier anyway then stands in the way of another of them.
    // Not the best in every case: standing one thing "wrong" now can save a
    // dearer move later, and that is not tried.
    const on = [...stop.on].sort(
      (a, b) => leaves(b) - leaves(a) || (a.id < b.id ? -1 : 1),
    );
    for (const load of on) seconds += load.on;
    for (const [carrierId, stack] of stacks)
      stack.push(
        ...[
          ...(lifted.get(carrierId) ?? []),
          ...on.filter((load) => load.carrierId === carrierId),
        ].sort((a, b) => leaves(b) - leaves(a)),
      );
    return {
      stopId: stop.id,
      off,
      on: on.map((load) => load.id),
      aside,
      seconds: routeWhole(seconds, 'the time at a stop'),
      stands: standing(),
      sums: check(stop.id, on),
    };
  });
  return {
    stops: done,
    problems,
    warnings,
    unchecked,
    left: standing(),
  };

  function readable() {
    routeDistinct(
      carriers.map(({ id }) => id),
      'a carrier',
    );
    routeDistinct(
      limits.map(({ id }) => id),
      'a limit',
    );
    routeDistinct(
      stops.map(({ id }) => id),
      'a stop',
    );
    routeDistinct(
      all.map(({ id }) => id),
      'a load',
    );
    routeDistinct(
      stops.flatMap((stop) => stop.off),
      'a load that comes off',
    );
    for (const load of all) {
      if (!reach.has(load.carrierId))
        throw new RouteInputError('a load stands on no carrier');
      routeWhole(load.on, 'the time to put a load on');
      routeWhole(load.off, 'the time to take a load off');
      if (load.aside !== null)
        routeWhole(load.aside, 'the time to move a load aside');
      for (const amount of load.amounts.values())
        if (amount !== null) routeWhole(amount, 'an amount');
    }
    for (const id of stops.flatMap((stop) => stop.off))
      if (!loads.has(id))
        throw new RouteInputError('a load that comes off is not there');
    for (const limit of limits) {
      routeDistinct(limit.carrierIds, 'a carrier of a limit');
      if (limit.carrierIds.some((id) => !reach.has(id)))
        throw new RouteInputError('a limit names no carrier');
      if (limit.counts !== null) routeWhole(limit.counts, 'what counts');
      if (limit.most !== null) routeWhole(limit.most, 'the most');
    }
  }
}
