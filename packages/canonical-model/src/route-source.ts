/**
 * ROUTES-3: what the routing engine lets others list: for each place plan a
 * source with one row for each stop, as the order that stands works out; and on
 * the trip whether all of it holds and the latest it may leave.
 */
import type { Condition } from './condition.js';
import {
  registerEngineSourceProvider,
  type EngineColumnDeclaration,
  type EngineFigureDeclaration,
  type ReadySourceList,
} from './engine-sources.js';
import {
  bindPlacePlans,
  declaresPlacePlans,
  loadRests,
  planHasLoads,
  planRests,
  PlacePlanRefusal,
  type BoundPlacePlan,
} from './place-plan.js';

const P = 'northstar.routes';
export const ROUTE_PROVIDER = P;
/** Stops one read works out, over all trips. */
export const ROUTE_LIMIT = 5_000;
/** Trips that should have left so many days ago are still worked out. */
export const ROUTE_DAYS = 7;
export const ROUTE_MOST_DAYS = 366;
export const ROUTE = {
  stop: `${P}:column.stop`,
  title: `${P}:column.title`,
  trip: `${P}:column.trip`,
  tripTitle: `${P}:column.trip_title`,
  leavesFrom: `${P}:column.leaves_from`,
  at: `${P}:column.at`,
  drives: `${P}:column.drives`,
  metres: `${P}:column.distance`,
  arrives: `${P}:column.arrives`,
  begins: `${P}:column.begins`,
  leaves: `${P}:column.leaves`,
  waits: `${P}:column.waits`,
  late: `${P}:column.late`,
  latest: `${P}:column.latest`,
  holds: `${P}:column.holds`,
  why: `${P}:column.why`,
  onBoard: `${P}:column.on_board`,
  loadWhy: `${P}:column.load_why`,
} as const;
export const HOLDS = {
  yes: `${P}:holds.yes`,
  no: `${P}:holds.no`,
  notKnown: `${P}:holds.not_known`,
} as const;

const local = (entityId: string) => entityId.split(':entity.')[1] ?? 'type';
export const routeSourceId = (stopEntityId: string) =>
  `${P}:source.stops_${local(stopEntityId)}`;
export const routeFigureIds = (stopEntityId: string) => ({
  holds: `${P}:figure.holds_${local(stopEntityId)}`,
  latest: `${P}:figure.latest_${local(stopEntityId)}`,
});

/** The plans of a design, or none while one of them cannot stand. */
export function routePlans(revision: unknown): readonly BoundPlacePlan[] {
  if (!declaresPlacePlans(revision)) return [];
  try {
    return bindPlacePlans(revision);
  } catch (error) {
    if (error instanceof PlacePlanRefusal) return [];
    throw error;
  }
}

const holds = {
  kind: 'choice',
  options: [
    { optionId: HOLDS.yes, label: 'Holds' },
    { optionId: HOLDS.no, label: 'Does not hold' },
    { optionId: HOLDS.notKnown, label: 'Not known' },
  ],
} as const;
/** How the figures come about, for whoever reads a list over them. */
export const routeExplains = (plan: BoundPlacePlan): string =>
  `Driving times are estimates: a straight line at ${String(plan.speed)} km an hour, no roads. Only pins a person set are used. Where something does not hold, the times are the earliest there can be. Within the limits is no proof that it can be arranged: check the layout.`;

function columnsOf(plan: BoundPlacePlan): EngineColumnDeclaration[] {
  const loads = planHasLoads(plan);
  const rests = loads ? { rests: loadRests(plan) } : {};
  const minutes = { kind: 'count', unit: 'min' } as const;
  const moment = (columnId: string, label: string) => ({
    columnId,
    label,
    value: { kind: 'instant' } as const,
    empty: true as const,
  });
  return [
    {
      columnId: ROUTE.trip,
      label: plan.tripLabel,
      value: {
        kind: 'record',
        typeIds: [plan.tripEntityId],
        title: { columnId: ROUTE.tripTitle },
      },
    },
    {
      columnId: ROUTE.tripTitle,
      label: `Name of the ${plan.tripLabel}`,
      value: { kind: 'text' },
      empty: true,
    },
    moment(ROUTE.leavesFrom, plan.names[plan.leavesFieldId] ?? 'May leave'),
    {
      columnId: ROUTE.at,
      label: 'Turn',
      value: { kind: 'count', unit: '' },
    },
    {
      columnId: ROUTE.stop,
      label: plan.label,
      value: {
        kind: 'record',
        typeIds: [plan.entityId],
        title: { columnId: ROUTE.title },
      },
    },
    {
      columnId: ROUTE.title,
      label: `Name of the ${plan.label}`,
      value: { kind: 'text' },
      empty: true,
    },
    {
      columnId: ROUTE.drives,
      label: 'Drive to it, estimate',
      value: minutes,
      empty: true,
      adds: true,
    },
    {
      columnId: ROUTE.metres,
      label: 'Straight line',
      value: { kind: 'quantity', unit: 'km' },
      empty: true,
      adds: true,
    },
    moment(ROUTE.arrives, 'Arrives'),
    moment(ROUTE.begins, 'Begins'),
    moment(ROUTE.leaves, 'Done'),
    {
      columnId: ROUTE.waits,
      label: 'Waits',
      value: minutes,
      empty: true,
      adds: true,
    },
    {
      columnId: ROUTE.late,
      label: 'Late by',
      value: minutes,
      empty: true,
      adds: true,
    },
    {
      columnId: ROUTE.why,
      label: 'What to look at',
      value: { kind: 'text' },
      empty: true,
    },
    ...(loads
      ? [
          {
            columnId: ROUTE.onBoard,
            label: 'On board after it',
            value: { kind: 'text' as const },
            empty: true as const,
            ...rests,
          },
          {
            columnId: ROUTE.loadWhy,
            label: 'What to look at on board',
            value: { kind: 'text' as const },
            empty: true as const,
            ...rests,
          },
        ]
      : []),
    // Both say something of all that is checked, what stands on it too.
    { ...moment(ROUTE.latest, 'Leaves at the latest'), ...rests },
    { columnId: ROUTE.holds, label: 'All of it', value: holds, ...rests },
  ];
}

const ready = (
  plan: BoundPlacePlan,
  columns: readonly EngineColumnDeclaration[],
): ReadySourceList => {
  const shown = columns.flatMap(({ columnId }) =>
    ([ROUTE.trip, ROUTE.stop, ROUTE.begins] as string[]).includes(columnId)
      ? []
      : [columnId],
  );
  const sort = [
    { column: ROUTE.leavesFrom, direction: 'ascending' as const },
    { column: ROUTE.tripTitle, direction: 'ascending' as const },
    { column: ROUTE.at, direction: 'ascending' as const },
  ];
  const is = (value: string): Condition => ({
    kind: 'comparison',
    schemaVersion: 'v6',
    operator: 'equal',
    left: { kind: 'engine', schemaVersion: 'v6', valueId: ROUTE.holds },
    right: {
      kind: 'literal',
      schemaVersion: 'v6',
      scalar: { kind: 'text', value },
    },
  });
  return {
    label: `${plan.label}: order and times`,
    views: [
      { label: 'All', columns: shown, sort },
      {
        label: 'Does not hold',
        columns: shown,
        sort,
        conditions: is(HOLDS.no),
      },
      {
        label: 'Not known',
        columns: shown,
        sort,
        conditions: is(HOLDS.notKnown),
      },
    ],
  };
};

registerEngineSourceProvider({
  provider: P,
  sources: (revision) =>
    routePlans(revision).map((plan) => {
      const columns = columnsOf(plan);
      return {
        sourceId: routeSourceId(plan.entityId),
        label: `${plan.label}: order and times`,
        row: `One ${plan.label} in the order its ${plan.tripLabel} goes through them.`,
        explains: routeExplains(plan),
        columns,
        standsFor: { columnId: ROUTE.stop },
        parts: [
          {
            partId: `${P}:part.stops`,
            label: plan.label,
            rests: planRests(plan),
          },
        ],
        speaksOf: 'now' as const,
        // By when the trip may leave; one that says nothing is always told.
        reaches: {
          column: { columnId: ROUTE.leavesFrom },
          days: ROUTE_DAYS,
          most: ROUTE_MOST_DAYS,
        },
        companies: 'one' as const,
        narrowedBy: [ROUTE.trip, ROUTE.stop],
        together: { columnId: ROUTE.trip },
        order: [
          { columnId: ROUTE.leavesFrom, direction: 'ascending' as const },
          { columnId: ROUTE.trip, direction: 'ascending' as const },
          { columnId: ROUTE.at, direction: 'ascending' as const },
        ],
        limits: { rows: ROUTE_LIMIT },
        ready: [ready(plan, columns)],
      };
    }),
  figures: (revision) =>
    routePlans(revision).flatMap((plan): EngineFigureDeclaration[] => {
      const base = planRests(plan);
      const load = planHasLoads(plan) ? loadRests(plan) : null;
      const every = (key: 'queryIds' | 'wholeQueryIds' | 'fieldIds') => [
        ...new Set([...(base[key] ?? []), ...(load?.[key] ?? [])]),
      ];
      const ids = routeFigureIds(plan.entityId);
      const own = {
        ofTypeId: plan.tripEntityId,
        rests: {
          queryIds: every('queryIds'),
          wholeQueryIds: every('wholeQueryIds'),
          fieldIds: every('fieldIds'),
          links: [...(base.links ?? []), ...(load?.links ?? [])],
        },
        known: 'every' as const,
        speaksOf: 'now' as const,
        limits: { rows: ROUTE_LIMIT },
      };
      return [
        {
          ...own,
          figureId: ids.holds,
          label: `${plan.label}: order and times`,
          about: `whether every ${plan.label} can be done in its order, in time and within the limits, up to ${String(ROUTE_DAYS)} days after it may leave`,
          value: holds,
        },
        {
          ...own,
          figureId: ids.latest,
          label: 'Leaves at the latest',
          value: { kind: 'instant' },
        },
      ];
    }),
});
