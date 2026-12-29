/**
 * ROUTES-3A: what the routing engine works out, read as an engine source: the
 * trips of a place plan with their stops, from the records as they stand now.
 * Reads only. The routes themselves are `place-plan-route.ts`; here is what of
 * the database it is given. The block has asked every right the source rests
 * on (`route-source.ts`), and a list that must be whole was refused before.
 */
import type { PoolClient } from 'pg';

import {
  boundPlacePlans,
  numberKey,
  type BoundNumber,
  type BoundPlacePlan,
} from '../../canonical-model/src/place-plan.js';
import {
  planTrip,
  saidWords,
  tripHolds,
  type PlannedTrip,
  type PlanPin,
  type PlanStopRow,
} from '../../canonical-model/src/place-plan-route.js';
import {
  HOLDS,
  ROUTE,
  ROUTE_DAYS,
  ROUTE_LIMIT,
  ROUTE_PROVIDER,
  routeFigureIds,
  routeSourceId,
} from '../../canonical-model/src/route-source.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import { addressColumns } from './address-storage.js';
import type { CompanyDay } from './condition-sql.js';
import { NAME_KEPT } from './engine-read-common.js';
import {
  registerEngineSourceReader,
  type EngineReadAt,
  type EngineRow,
} from './engine-source-reads.js';
import { dueStorage } from './meter-readings.js';
import { quotedIdentifier } from './record-table.js';

/** More than the limit: nothing of it is told. */
export class TooManyStops extends Error {}

type At = ReturnType<typeof dueStorage>;
/** The columns of a statement and the joins behind them. */
class Reads {
  readonly columns: string[] = [];
  readonly joins: string[] = [];
  readonly #at = new Map<string, { readonly alias: string; readonly at: At }>();
  constructor(
    readonly storage: StorageTargetPayloadV1,
    readonly entityId: string,
  ) {
    this.#at.set('', { alias: 'r', at: dueStorage(storage, entityId) });
  }
  get own(): At {
    return this.#at.get('')!.at;
  }
  /** The record at the end of these links; one that is archived is not there. */
  #behind(path: readonly string[], entityIds: readonly string[]) {
    const key = path.join(' ');
    const known = this.#at.get(key);
    if (known) return known;
    const from: { readonly alias: string; readonly at: At } = this.#behind(
      path.slice(0, -1),
      entityIds.slice(0, -1),
    );
    const at = dueStorage(this.storage, entityIds.at(-1)!);
    const alias = `j${String(this.#at.size)}`;
    this.joins.push(
      `LEFT JOIN ${at.table} ${alias} ON ${alias}.${at.id} = ${from.alias}.${from.at.column(path.at(-1)!)} AND ${at.live(alias)}`,
    );
    const made = { alias, at };
    this.#at.set(key, made);
    return made;
  }
  add(sql: string): string {
    const name = `c${String(this.columns.length)}`;
    this.columns.push(`${sql} AS ${name}`);
    return name;
  }
  number(one: BoundNumber): string {
    const { alias, at } = this.#behind(one.path, one.entityIds);
    if (one.total) {
      const { relationId, lineEntityId, fieldId } = one.total;
      const line = dueStorage(this.storage, lineEntityId);
      // No line is not 0, and one that says nothing leaves the sum unknown.
      const sum = fieldId
        ? `CASE WHEN count(*) = count(l.${line.column(fieldId)}) THEN sum(l.${line.column(fieldId)}) END`
        : 'nullif(count(*), 0)';
      return this.add(
        `(SELECT (${sum})::text FROM ${line.table} l WHERE ${line.live('l')} AND l.${line.column(relationId)} = ${alias}.${at.id})`,
      );
    }
    return this.add(`${alias}.${at.column(one.fieldId)}::text`);
  }
  text = (id: string) => this.add(`r.${this.own.column(id)}::text`);
  /** A moment as whole seconds; a part of one is not asked for anywhere. */
  moment = (id: string | undefined) =>
    id === undefined
      ? null
      : this.add(
          `floor(extract(epoch FROM r.${this.own.column(id)}))::bigint::text`,
        );
  pin(id: string) {
    const entity = this.storage.entities.find(
      (one) => one.entityId === this.entityId,
    )!;
    const { latitude, longitude } = addressColumns(entity, id);
    return [latitude, longitude].map((name) =>
      this.add(`r.${quotedIdentifier(name)}::text`),
    ) as [string, string];
  }
  title(ids: readonly string[]): string {
    return this.add(
      ids.length
        ? `COALESCE(${ids.map((id) => `nullif(r.${this.own.column(id)}::text, '')`).join(', ')})`
        : 'NULL::text',
    );
  }
}
type Row = Readonly<Record<string, string | null>>;
const second = (row: Row, name: string | null) => {
  const value = name === null ? null : row[name];
  return value == null ? null : Number(value);
};
const pinOf = (row: Row, [lat, lng]: readonly [string, string]) =>
  row[lat] != null && row[lng] != null
    ? ({ latitude: row[lat], longitude: row[lng] } satisfies PlanPin)
    : null;
const numbersOf = (
  row: Row,
  names: ReadonlyMap<string, string>,
): ReadonlyMap<string, string | null> =>
  new Map([...names].map(([key, name]) => [key, row[name] ?? null]));

export interface PlannedTripRow {
  readonly trip: PlannedTrip;
  readonly title: string | null;
  /** Epoch seconds, as it is typed. */
  readonly leavesFrom: number | null;
  readonly titles: ReadonlyMap<string, string>;
}
/** How a moment is said: the hour, and the day where it is not the first. */
export function momentWords(zone: string, first: number | null) {
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...options });
  const day = format({ day: 'numeric', month: 'long' });
  const hour = format({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const on = first === null ? null : day.format(first * 1_000);
  return (at: number) =>
    day.format(at * 1_000) === on
      ? hour.format(at * 1_000)
      : `${hour.format(at * 1_000)} on ${day.format(at * 1_000)}`;
}

/** Every trip that is asked for, worked out. */
export async function readPlannedTrips(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  plan: BoundPlacePlan,
  {
    company: { company, zone, boundary },
    since,
    tripIds,
    hidden = new Set<string>(),
  }: {
    readonly company: CompanyDay;
    /** Trips that may leave on this day or later, or say no day. */
    readonly since: string | null;
    /** These alone. */
    readonly tripIds?: readonly string[] | undefined;
    readonly hidden?: ReadonlySet<string>;
  },
): Promise<readonly PlannedTripRow[]> {
  const names = (ids: readonly string[]) => ids.filter((id) => !hidden.has(id));
  const trips = new Reads(storage, plan.tripEntityId);
  const t = {
    title: trips.title(names(plan.tripTitleFieldIds)),
    leaves: trips.moment(plan.leavesFieldId),
    back: trips.moment(plan.backFieldId),
    start: trips.pin(plan.startFieldId),
    carriers: plan.carriers.map(
      ({ relationId }) => [relationId, trips.text(relationId)] as const,
    ),
    numbers: new Map(
      plan.limits
        .flatMap((one) => [...one.counts, ...one.most])
        .map((one) => [numberKey(one), one] as const),
    ),
  };
  const tripNumbers = new Map(
    [...t.numbers].map(([key, one]) => [key, trips.number(one)]),
  );
  const values: unknown[] = [company];
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const leaves = `r.${trips.own.column(plan.leavesFieldId)}`;
  const where = [trips.own.live('r')];
  if (tripIds) where.push(`r.${trips.own.id} = ANY(${bind(tripIds)}::uuid[])`);
  if (since !== null)
    where.push(
      `(${leaves} IS NULL OR (${leaves} AT TIME ZONE ${bind(zone)} - ${bind(boundary)}::time)::date >= ${bind(since)}::date)`,
    );
  const tripRows = await client.query<Row & { readonly id: string }>(
    `SELECT r.${trips.own.id}::text AS id, ${trips.columns.join(', ')}
       FROM ${trips.own.table} r ${trips.joins.join(' ')}
      WHERE ${where.join(' AND ')}
      LIMIT ${String(ROUTE_LIMIT + 1)}`,
    values,
  );
  if (tripRows.rows.length > ROUTE_LIMIT) throw new TooManyStops();
  if (!tripRows.rows.length) return [];

  const stops = new Reads(storage, plan.entityId);
  const says = new Map(
    [
      ...(plan.does ? [plan.does.fieldId] : []),
      ...plan.carriers.flatMap((one) => one.when?.fieldId ?? []),
    ].map((id) => [id, id] as const),
  );
  const s = {
    trip: stops.text(plan.tripRelationId),
    title: stops.title(names(plan.titleFieldIds)),
    order: stops.text(plan.orderFieldId),
    place: stops.pin(plan.placeFieldId),
    from: stops.moment(plan.fromFieldId),
    until: stops.moment(plan.untilFieldId),
    minutes:
      plan.minutesFieldId === undefined
        ? null
        : stops.text(plan.minutesFieldId),
    says: new Map([...says.keys()].map((id) => [id, stops.text(id)])),
    numbers: new Map(
      plan.limits
        .flatMap((one) => one.amount)
        .map((one) => [numberKey(one), one] as const),
    ),
  };
  const stopNumbers = new Map(
    [...s.numbers].map(([key, one]) => [key, stops.number(one)]),
  );
  const link = `r.${stops.own.column(plan.tripRelationId)}`;
  const stopValues: unknown[] = [
    company,
    tripRows.rows.map(({ id }) => id),
    ...(plan.leftOut.length && plan.stateFieldId ? [plan.leftOut] : []),
  ];
  const stopRows = await client.query<Row & { readonly id: string }>(
    `SELECT r.${stops.own.id}::text AS id, ${stops.columns.join(', ')}
       FROM ${stops.own.table} r ${stops.joins.join(' ')}
      WHERE ${stops.own.live('r')} AND ${link} = ANY($2::uuid[])${
        plan.leftOut.length && plan.stateFieldId
          ? ` AND r.${stops.own.column(plan.stateFieldId)} <> ALL($3::text[])`
          : ''
      }
      LIMIT ${String(ROUTE_LIMIT + 1)}`,
    stopValues,
  );
  if (stopRows.rows.length > ROUTE_LIMIT) throw new TooManyStops();
  const kept = plan.titleFieldIds.some((id) => hidden.has(id));
  const byTrip = new Map<string, PlanStopRow[]>();
  for (const row of stopRows.rows) {
    const stop: PlanStopRow = {
      id: row.id,
      title: row[s.title] ?? (kept ? NAME_KEPT : ''),
      order: second(row, s.order),
      place: pinOf(row, s.place),
      from: second(row, s.from),
      until: second(row, s.until),
      minutes: s.minutes === null ? null : (row[s.minutes] ?? null),
      says: numbersOf(row, s.says),
      numbers: numbersOf(row, stopNumbers),
    };
    const trip = row[s.trip]!;
    const list = byTrip.get(trip);
    if (list) list.push(stop);
    else byTrip.set(trip, [stop]);
  }
  const tripKept = plan.tripTitleFieldIds.some((id) => hidden.has(id));
  return tripRows.rows.map((row): PlannedTripRow => {
    const leavesFrom = second(row, t.leaves);
    const given = byTrip.get(row.id) ?? [];
    return {
      title: row[t.title] ?? (tripKept ? NAME_KEPT : null),
      leavesFrom,
      titles: new Map(given.map(({ id, title }) => [id, title])),
      trip: planTrip(
        plan,
        {
          id: row.id,
          leaves: leavesFrom,
          back: second(row, t.back),
          start: pinOf(row, t.start),
          carriers: new Set(
            t.carriers.flatMap(([relationId, name]) =>
              row[name] == null ? [] : [relationId],
            ),
          ),
          numbers: numbersOf(row, tripNumbers),
        },
        given,
        momentWords(zone, leavesFrom),
      ),
    };
  });
}

const iso = (seconds: number | null) =>
  seconds === null ? null : new Date(seconds * 1_000).toISOString();
const minutes = (seconds: number | null) =>
  seconds === null ? null : String(Math.ceil(seconds / 60));

const rowsOf = (
  plan: BoundPlacePlan,
  { trip, title, titles, leavesFrom }: PlannedTripRow,
): { readonly rowId: string; readonly values: EngineRow }[] => {
  const holds = HOLDS[tripHolds(trip)];
  return trip.stops.map((stop) => {
    // What is said of the trip itself stands beside its first stop.
    const joined = (key: 'times' | 'load') =>
      [stop.at === 1 ? saidWords(trip[key]) : null, saidWords(stop[key])]
        .filter((one) => one !== null)
        .join(' ') || null;
    return {
      rowId: stop.id,
      values: {
        [ROUTE.trip]: `${plan.tripEntityId} ${trip.id}`,
        [ROUTE.tripTitle]: title,
        [ROUTE.leavesFrom]: iso(leavesFrom),
        [ROUTE.at]: String(stop.at),
        [ROUTE.stop]: `${plan.entityId} ${stop.id}`,
        [ROUTE.title]: titles.get(stop.id) || null,
        [ROUTE.drives]: minutes(stop.drives),
        [ROUTE.metres]:
          stop.metres === null ? null : (stop.metres / 1_000).toFixed(1),
        [ROUTE.arrives]: iso(stop.arrives),
        [ROUTE.begins]: iso(stop.begins),
        [ROUTE.leaves]: iso(stop.leaves),
        [ROUTE.waits]: minutes(stop.waits),
        [ROUTE.late]: minutes(stop.late),
        [ROUTE.why]: joined('times'),
        [ROUTE.onBoard]: stop.onBoard,
        [ROUTE.loadWhy]: joined('load'),
        [ROUTE.latest]: iso(trip.latest),
        [ROUTE.holds]: holds,
      },
    };
  });
};

const planOf = (at: EngineReadAt, fits: (plan: BoundPlacePlan) => boolean) => {
  const plan = boundPlacePlans(at.view.projections.surface.payload).find(fits);
  if (!plan) throw new Error('No place plan stands behind this source');
  return plan;
};
const daysBefore = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
const idsOf = (values: readonly string[]) =>
  values.map((one) => one.split(' ').at(-1)!);

registerEngineSourceReader({
  provider: ROUTE_PROVIDER,
  source: async (at, sourceId, partIds, only) => {
    if (partIds.length === 0) return { kind: 'rows', rows: [] };
    const plan = planOf(at, (one) => routeSourceId(one.entityId) === sourceId);
    const company = at.companies[0]!;
    const stopIds =
      only?.rowIds ??
      (only?.by?.columnId === ROUTE.stop ? idsOf(only.by.values) : null);
    let tripIds =
      only?.by?.columnId === ROUTE.trip ? idsOf(only.by.values) : undefined;
    if (stopIds) {
      // A stop is what its whole trip makes of it.
      const stop = dueStorage(at.storage, plan.entityId);
      const { rows } = await at.client.query<{ trip: string }>(
        `SELECT DISTINCT r.${stop.column(plan.tripRelationId)}::text AS trip
           FROM ${stop.table} r
          WHERE ${stop.live('r')} AND r.${stop.id} = ANY($2::uuid[])
            AND r.${stop.column(plan.tripRelationId)} IS NOT NULL`,
        [company.company, stopIds],
      );
      tripIds = rows.map(({ trip }) => trip);
    }
    try {
      const found = await readPlannedTrips(at.client, at.storage, plan, {
        company,
        since: at.period?.from ?? daysBefore(company.day, ROUTE_DAYS),
        tripIds,
        hidden: at.hidden,
      });
      const rows = found.flatMap((one) => rowsOf(plan, one));
      return {
        kind: 'rows',
        rows: stopIds
          ? rows.filter(({ rowId }) => stopIds.includes(rowId))
          : rows,
      };
    } catch (error) {
      if (error instanceof TooManyStops) return { kind: 'tooMany' };
      throw error;
    }
  },
  figure: async (at, figureId, recordIds) => {
    const plan = planOf(at, ({ entityId }) =>
      Object.values(routeFigureIds(entityId)).includes(figureId),
    );
    const company = at.companies[0]!;
    try {
      const found = await readPlannedTrips(at.client, at.storage, plan, {
        company,
        since: daysBefore(company.day, ROUTE_DAYS),
        tripIds: recordIds,
        hidden: at.hidden,
      });
      return {
        kind: 'rows',
        rows: found.map(({ trip }) => ({
          rowId: trip.id,
          values: {
            [figureId]:
              figureId === routeFigureIds(plan.entityId).holds
                ? HOLDS[tripHolds(trip)]
                : iso(trip.latest),
          },
        })),
      };
    } catch (error) {
      if (error instanceof TooManyStops) return { kind: 'tooMany' };
      throw error;
    }
  },
});
