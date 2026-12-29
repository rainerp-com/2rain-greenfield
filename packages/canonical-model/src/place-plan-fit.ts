/**
 * ROUTES-3B: where one new stop fits into a trip that is there. Nobody else
 * moves, so there is nothing to search: every place between two stops is
 * tried, and each is judged by the one check that the list and the action use
 * (`planTrip`). What is not known is no yes. Pure, as that check is.
 */
import { numberKey, type BoundPlacePlan } from './place-plan.js';
import {
  planTrip,
  straightMetres,
  tripHolds,
  type PlannedTrip,
  type PlanStopRow,
  type PlanTripRow,
} from './place-plan-route.js';

export interface PlanOrderEdit {
  readonly id: string;
  readonly order: number;
}
/** One place in one trip, with what has to be written for it. */
export interface PlanPlace {
  /** So many stops come before it. */
  readonly at: number;
  /** The numbers that change, the new stop's own first. */
  readonly orders: readonly PlanOrderEdit[];
  readonly stops: readonly PlanStopRow[];
  readonly planned: PlannedTrip;
  /** Seconds the trip is out longer than it is now. */
  readonly added: number;
}
export type PlanPlaced =
  | { readonly kind: 'fits'; readonly place: PlanPlace }
  /** Every sentence of why, for the place where the least stands against it. */
  | { readonly kind: 'not'; readonly why: readonly string[] };

export const inOrder = (stops: readonly PlanStopRow[]): PlanStopRow[] =>
  [...stops].sort(
    (a, b) =>
      (a.order ?? Infinity) - (b.order ?? Infinity) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );

/** The numbers that make it stand there. A number that is free is taken; else
 * those after it move up, no further than they have to. */
export function ordersAt(
  stops: readonly { readonly id: string; readonly order: number | null }[],
  at: number,
  id: string,
): readonly PlanOrderEdit[] {
  const before = stops[at - 1]?.order ?? null;
  const after = stops[at]?.order ?? null;
  const own =
    before !== null ? before + 1 : after !== null && after > 1 ? after - 1 : 1;
  const edits = [{ id, order: own }];
  let last = own;
  for (const stop of stops.slice(at)) {
    if (stop.order !== null && stop.order > last) break;
    last += 1;
    edits.push({ id: stop.id, order: last });
  }
  return edits;
}

const length = (one: PlannedTrip) =>
  one.leaves === null || one.back === null ? null : one.back - one.leaves;
const said = (one: PlannedTrip): string[] =>
  [one, ...one.stops].flatMap(({ times, load }) => [
    ...times.fails,
    ...load.fails,
    ...times.gaps,
    ...load.gaps,
  ]);

/** That place in the trip, whether it holds or not. */
export function placedAt(
  plan: BoundPlacePlan,
  trip: PlanTripRow,
  given: readonly PlanStopRow[],
  work: PlanStopRow,
  at: number,
  clock: (second: number) => string,
): Omit<PlanPlace, 'added'> {
  const stops = inOrder(given);
  const orders = ordersAt(stops, at, work.id);
  const order = new Map(orders.map((one) => [one.id, one.order]));
  const then = stops
    .toSpliced(at, 0, work)
    .map((stop) => ({ ...stop, order: order.get(stop.id) ?? stop.order }));
  return {
    at,
    orders,
    stops: then,
    // What is booked follows the new plan; it is no part of this question.
    planned: planTrip(plan, { ...trip, booked: undefined }, then, clock),
  };
}

/** One place after the other: whoever runs it lets others in between two. */
export function* placing(
  plan: BoundPlacePlan,
  trip: PlanTripRow,
  given: readonly PlanStopRow[],
  work: PlanStopRow,
  clock: (second: number) => string,
): Generator<undefined, PlanPlaced> {
  const now = length(
    planTrip(plan, { ...trip, booked: undefined }, given, clock),
  );
  let best: PlanPlace | null = null;
  let why: readonly string[] | null = null;
  for (let at = 0; at <= given.length; at += 1) {
    yield;
    const place = placedAt(plan, trip, given, work, at, clock);
    const then = length(place.planned);
    if (tripHolds(place.planned) === 'yes' && now !== null && then !== null) {
      if (!best || then - now < best.added)
        best = { ...place, added: then - now };
      continue;
    }
    const all = said(place.planned);
    if (!why || all.length < why.length) why = all;
  }
  return best ? { kind: 'fits', place: best } : { kind: 'not', why: why ?? [] };
}
export function placeIn(...of: Parameters<typeof placing>): PlanPlaced {
  const steps = placing(...of);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
}

/** The least way more, in a straight line, over the places between two stops:
 * which trips to look at first. A pin that is missing: last of all. */
export function leastDetour(
  plan: BoundPlacePlan,
  trip: PlanTripRow,
  given: readonly PlanStopRow[],
  work: PlanStopRow,
): number {
  const pins = [
    trip.start,
    ...inOrder(given).map(({ place }) => place),
    ...(plan.ends === 'start' ? [trip.start] : []),
  ];
  const { place } = work;
  if (!place || pins.some((one) => one === null)) return Infinity;
  const way = (pins as NonNullable<(typeof pins)[number]>[]).map((one) => one);
  const last = way.at(-1)!;
  return Math.min(
    ...way
      .slice(1)
      .map(
        (to, n) =>
          straightMetres(way[n]!, place) +
          straightMetres(place, to) -
          straightMetres(way[n]!, to),
      ),
    ...(plan.ends === 'start' && way.length > 1
      ? []
      : [straightMetres(last, place)]),
  );
}

/** What is missing of the work itself, whatever trip it goes into. */
export function workGaps(
  plan: BoundPlacePlan,
  work: PlanStopRow,
): readonly string[] {
  const alone = planTrip(
    plan,
    {
      id: '',
      leaves: 0,
      back: null,
      start: work.place,
      carriers: new Set(plan.carriers.map(({ relationId }) => relationId)),
      // Room for anything, so only what the work itself does not say is told.
      numbers: new Map(
        plan.limits.flatMap((one) => [
          ...one.counts.map((ref) => [numberKey(ref), '0'] as const),
          ...one.most.map((ref) => [numberKey(ref), '1000000000'] as const),
        ]),
      ),
    },
    [{ ...work, order: 1, from: null, until: null }],
    String,
  );
  return alone.stops.flatMap(({ times, load }) => [
    ...times.gaps,
    ...load.gaps,
  ]);
}
