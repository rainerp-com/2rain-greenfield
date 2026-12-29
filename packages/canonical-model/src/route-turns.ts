/**
 * ROUTES-2C: what several share, and how many may use it at once. It says when
 * something is full, and whether turns go together. It knows no route and
 * decides no order. Seconds on one clock; it reads none.
 */
import type { RouteWindow } from './route-check.js';
import { routeDistinct, RouteInputError, routeWhole } from './route-load.js';

export interface RouteShared {
  readonly id: string;
  /** How many may use it at once: one or more. */
  readonly most: number;
  /** Used by others, outside this plan; each takes one. In any order. */
  readonly taken: readonly RouteWindow[];
}

/** Somebody uses it from then until then; the end is free for the next. */
export interface RouteTurn extends RouteWindow {
  readonly sharedId: string;
}

/** When at least so many of these are there at once, in order. */
function together(
  many: number,
  windows: readonly RouteWindow[],
): readonly RouteWindow[] {
  if (windows.length < many) return [];
  const edges = windows
    .filter(({ from, until }) => until > from)
    .flatMap(({ from, until }) => [
      { at: from, by: 1 },
      { at: until, by: -1 },
    ])
    // Who leaves makes room for who comes at the same moment.
    .sort((a, b) => a.at - b.at || a.by - b.by);
  const out: RouteWindow[] = [];
  let count = 0;
  let from = 0;
  for (const { at, by } of edges) {
    count += by;
    if (by > 0 && count === many) from = at;
    else if (by < 0 && count === many - 1) {
      // Two that touch are one.
      if (out.at(-1)?.until === from)
        out.push({ from: out.pop()!.from, until: at });
      else out.push({ from, until: at });
    }
  }
  return out;
}

export function readShared(shared: readonly RouteShared[]): void {
  routeDistinct(
    shared.map(({ id }) => id),
    'something shared',
  );
  for (const { most, taken } of shared) {
    if (routeWhole(most, 'how many at once') < 1)
      throw new RouteInputError('something shared that nobody may use');
    readTurns(taken);
  }
}
export function readTurns(turns: readonly RouteWindow[]): void {
  for (const { from, until } of turns)
    if (routeWhole(until, 'a turn') < routeWhole(from, 'a turn'))
      throw new RouteInputError('a turn ends before it begins');
}

const of = (shared: RouteShared, turns: readonly RouteTurn[]) => [
  ...shared.taken,
  ...turns.filter(({ sharedId }) => sharedId === shared.id),
];

/** When nobody else can use it any more. */
export const routeFull = (
  shared: RouteShared,
  turns: readonly RouteTurn[],
): readonly RouteWindow[] => together(shared.most, of(shared, turns));

/** When more use it than may; none: these turns go together. */
export const routeCrowded = (
  shared: readonly RouteShared[],
  turns: readonly RouteTurn[],
): readonly RouteTurn[] =>
  shared.flatMap((one) =>
    together(one.most + 1, of(one, turns)).map((window) => ({
      ...window,
      sharedId: one.id,
    })),
  );
