/**
 * SHOP-STOCK-1: what is to be taken next, over several records, by place. The
 * lines are read as a record's own page reads them, booked units as its
 * booking block does. It is told by the signed-in person's own rights: a type
 * they may not read is not offered, a record they may not open is left out,
 * and what is held and free is told only to somebody who may read both. It
 * writes nothing and decides nothing: Take and Hand over check again.
 */
import type { Pool, PoolClient } from 'pg';

import {
  BookingOwnerLiveSchema,
  type LiveBooking,
} from '../../canonical-model/src/booking-binding-schema.js';
import { BOOKING_USAGE_BINDING } from '../../canonical-model/src/booking.js';
import {
  decimalUnits,
  lineStockPosition,
  unitsDecimal,
} from '../../canonical-model/src/line-stock.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { bookedStockRead } from './booked-stock-read.js';
import { readOwnerPage } from './booking-owner-usage.js';
import { storageOf } from './charge-so-far.js';
import { firstStageOf } from './first-stage.js';
import {
  freeOnShelves,
  heldForLines,
  lineStockHoldIdentityKey,
  readLinesOf,
  slipLinesOf,
  type HoldLine,
} from './line-stock-hold.js';
import {
  frozenLineStockBindings,
  lineStockMachines,
  LineStockStorage,
} from './line-stock-guard.js';
import {
  fieldOf,
  getOf,
  inBatches,
  queryOf,
} from './line-stock-position-read.js';
import { ModuleRuntimeInterpreterError } from './module-runtime-interpreter.js';
import {
  readRecordLabels,
  recordLabelFields,
  UNOPENABLE_RECORD,
} from './record-labels.js';
import { datedItems } from './stock-lot-expiry.js';
import { moduleRead, stockNumbersRead } from './stock-numbers-read.js';

type Row = Record<string, unknown>;
type Entity = StorageTargetPayloadV1['entities'][number];
type Bound = ReturnType<typeof frozenLineStockBindings>[number];

/** Records one list shows; the page says when there are more. */
export const PICK_RECORDS = 60;
/** Records one list looks at to find them: the reader may not open some. */
const LOOKED_AT = 5 * PICK_RECORDS;
/** Records whose bookings one question reads (0336). */
const BOOKING_PAGE = 50;

export interface PickType {
  readonly entityId: string;
  readonly label: string;
  /** Its own dates, by which "of a day" is meant. */
  readonly days: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
}
export interface PickRecord {
  readonly entityId: string;
  readonly recordId: string;
  readonly name: string;
  readonly day: string | null;
}
export interface PickRow {
  readonly record: PickRecord;
  /** The place's name; null where the line or unit names none. */
  readonly place: string | null;
  /** Its ID, of a booked unit. */
  readonly placeId?: string | null;
  /** Of a booked unit: why its place is not known. `hidden`: the reader may
   * not open it; `links`: its type has several links to a place and nobody
   * chose one; `none`: it has none; `empty`: nobody filled it in; `lost`:
   * what was booked is lost, and nobody is sent to fetch it; `notChosen`: some
   * of a kind are asked for, and nobody said which. */
  readonly noPlace?:
    'hidden' | 'links' | 'none' | 'empty' | 'lost' | 'notChosen';
  readonly what: string;
  readonly unit: string | null;
  readonly take: string;
  /** Null: not shown to this person, or not known. */
  readonly here: string | null;
  readonly short: string | null;
  /** The dated lots to take first, or how the item is followed. */
  readonly lots: string | null;
  /** Of a booked unit: when it is to go out. */
  readonly from: string | null;
  /** Of a unit that is held and not confirmed: until when, where it is said. */
  readonly held: { readonly until: string | null } | null;
  /** Why what is here is not known, though the person may read stock. */
  readonly unknown: 'expired' | 'unit' | 'place' | null;
}
export interface PickList {
  readonly records: readonly PickRecord[];
  /** More records match than one list reads. */
  readonly more: boolean;
  readonly rows: readonly PickRow[];
  /** Held and free are not shown to this person. */
  readonly stockWithheld: boolean;
  /** What could not be read as this person, by record: the list may miss it. */
  readonly unread: readonly {
    readonly what: 'lines' | 'bookings';
    /** Policy keeps it from this person; else the read itself failed. */
    readonly denied: boolean;
    readonly names: readonly string[];
  }[];
}

const surfacesOf = (view: Pick<RequestRuntimeView, 'projections'>) =>
  (view.projections.surface.payload as { readonly surfaces?: readonly Row[] })
    .surfaces ?? [];
const words = (id: string) => {
  const local = id
    .replace(/^.*:(?:entity|field)\./u, '')
    .replace(/^custom_/u, '')
    .replaceAll('_', ' ');
  return local.charAt(0).toUpperCase() + local.slice(1);
};

/** A field's own words, from any list or record page that shows it. */
export function fieldLabel(
  view: RequestRuntimeView,
  fieldId: string,
): string | null {
  for (const surface of surfacesOf(view)) {
    const { columns } = (surface.list ?? {}) as { columns?: readonly Row[] };
    const { fields } = (surface.composition ?? {}) as {
      fields?: readonly Row[];
    };
    for (const shown of [...(columns ?? []), ...(fields ?? [])])
      if (shown.field === fieldId && typeof shown.label === 'string')
        return shown.label;
  }
  return null;
}
export function typeLabel(
  view: Pick<RequestRuntimeView, 'projections'>,
  entityId: string,
): string {
  const queryId = queryOf(entityId);
  const list = surfacesOf(view).find(
    (s) => s.surfaceRole === 'list' && s.dataSourceQueryId === queryId,
  );
  return typeof list?.label === 'string' ? list.label : words(entityId);
}

/** What the pages call a link of a record type. */
export function linkLabel(
  view: RequestRuntimeView,
  entityId: string,
  relationId: string,
): string {
  const shown = fieldLabel(view, relationId);
  if (shown) return shown;
  const local = relationId
    .replace(/^.*:relation\./u, '')
    .replace(`${entityId.replace(/^.*:entity\./u, '')}_`, '')
    .replaceAll('_', ' ');
  return local.charAt(0).toUpperCase() + local.slice(1);
}

/** The record types that book something, each role with what it books. */
export function slotsOf(view: RequestRuntimeView) {
  const slots = new Map<string, Map<string, string>>();
  for (const op of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const b = (op as { booking?: Row }).booking;
    if (
      op.lifecycle === 'active' &&
      b?.operation === 'hold' &&
      typeof b.ownerEntity === 'string' &&
      typeof b.slotId === 'string' &&
      typeof b.resourceEntity === 'string'
    )
      slots.set(
        b.ownerEntity,
        (slots.get(b.ownerEntity) ?? new Map<string, string>()).set(
          b.slotId,
          b.resourceEntity,
        ),
      );
  }
  return slots;
}
/** KIND-COUNT-1: the record types that are asked for by how many. None of
 * their records lies at a place, so nothing is chosen for them. */
export function kindTypesOf(view: RequestRuntimeView): ReadonlySet<string> {
  return new Set(
    parsePinnedOperationCatalog(view.projections.operation.payload).flatMap(
      (op) =>
        op.lifecycle === 'active' &&
        'booking' in op &&
        op.booking?.kind === 'class'
          ? [op.booking.resourceEntity]
          : [],
    ),
  );
}
/** KIND-COUNT-1: said of an item where Take may be refused, because some of a
 * kind are asked for by kind and none may be missing. */
export const SOME_ASKED_BY_KIND =
  'some are asked for by kind, so Take may be refused';
/** The shelves of which that is so. */
export const askedShelves = (
  kept:
    | readonly {
        readonly itemId: string;
        readonly locationId: string;
        readonly askedByKind?: boolean;
      }[]
    | null,
): ReadonlySet<string> =>
  new Set(
    (kept ?? [])
      .filter(({ askedByKind }) => askedByKind)
      .map(({ itemId, locationId }) =>
        lineStockHoldIdentityKey(itemId, locationId),
      ),
  );
/** KIND-COUNT-1: what is asked for and not chosen yet. */
export const notChosenYet = (count: string, kind: string | null) =>
  `${count} ${kind === null ? 'asked for by kind' : `of ${kind}`}, not chosen yet`;
function usageOf(view: RequestRuntimeView, entityId: string) {
  const { queries } = view.projections.query.payload as {
    readonly queries?: readonly {
      readonly queryId: string;
      readonly sourceEntityId?: string;
      readonly lifecycle?: string;
      readonly readModel?: {
        readonly binding?: string;
        readonly resultFields?: { readonly usage?: string };
      } | null;
    }[];
  };
  const found = queries?.find(
    (query) =>
      query.sourceEntityId === entityId &&
      query.lifecycle === 'active' &&
      query.readModel?.binding === BOOKING_USAGE_BINDING,
  );
  const field = found?.readModel?.resultFields?.usage;
  return found && field ? { queryId: found.queryId, field } : null;
}
/** The links that can say where a unit is kept: the one its stock names
 * (`documentStock/v6`, effect `transfer`), else each of its type's links to a
 * place. */
export function placeLinksOf(
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  entityId: string,
): readonly string[] {
  for (const op of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const block = 'documentPosting' in op ? op.documentPosting : undefined;
    if (
      op.lifecycle === 'active' &&
      block &&
      'effect' in block &&
      block.effect === 'transfer' &&
      block.header.entity === entityId
    )
      return [block.roles.location];
  }
  return storage.relations
    .filter(
      (r) =>
        r.sourceEntityId === entityId &&
        r.targetEntityId === `${entityId.split(':')[0]!}:entity.location`,
    )
    .map((r) => r.relationId);
}
/** What a record on the list is called by: its name, or, of one that has none
 * (a line of an order that books a unit of its own), the title of its type. */
export function titleFieldOf(
  view: RequestRuntimeView,
  entity: Pick<Entity, 'entityId' | 'columns'>,
): string | null {
  const has = (field: string | undefined): field is string =>
    entity.columns.some((c) => c.canonicalFieldId === field);
  const name = fieldOf(entity.entityId, 'name');
  const { title } = recordLabelFields(view, entity.entityId);
  return has(name) ? name : has(title) ? title : null;
}
/** PICK-LIST-1: the owner leaves the booked units of a type off the list. */
export const UNITS_OFF = 'off';
/** Said of a booked unit whose type or record the reader may not open. It
 * carries no name, number or type of it. */
export const HIDDEN_UNIT = 'Chosen, you may not see which';
/** LOST-UNIT-2: said in place of a unit that was lost since it was booked. */
export const LOST_UNIT = 'The booked one is lost, choose another';
const isDay = (column: Entity['columns'][number]) =>
  /^(?:date|timestamp)/u.test(column.postgresqlType);

/** The states no move leaves, or a cancelling move enters; never the one a
 * record starts in while a move leaves it: every new one waits there. */
function endedOf(view: RequestRuntimeView, host: Entity) {
  const { entityId } = host;
  const moves = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).flatMap((op) => {
    const e = op.effect as unknown as Row;
    return op.lifecycle === 'active' &&
      e.kind === 'transitionStateEffect' &&
      (e.entity as Row | undefined)?.targetId === entityId
      ? [e]
      : [];
  });
  const field = moves[0]?.stateFieldId;
  const left = new Set(moves.map((e) => e.fromStateId));
  const first = firstStageOf(
    host,
    typeof field === 'string' ? field : undefined,
  );
  return typeof field === 'string'
    ? {
        field,
        states: [
          ...new Set(
            moves
              .filter(
                (e) =>
                  !left.has(e.toStateId) ||
                  (e.cancels === true && e.toStateId !== first),
              )
              .map((e) => String(e.toStateId)),
          ),
        ],
      }
    : null;
}

/** Refused, or in no company of theirs: the record is not theirs to know. */
const notTheirs = (error: unknown): boolean =>
  error instanceof SemanticQueryPolicyDeniedError ||
  (error instanceof ModuleRuntimeInterpreterError &&
    error.code === 'MODULE_LEGAL_ENTITY_READ_SCOPE_NOT_FOUND');

const least = (a: bigint, b: bigint) => (a < b ? a : b);

/** One line that still takes stock, as its record's own page counts it. */
export interface NeededLine {
  readonly line: HoldLine;
  /** What the next press takes, in the line's own unit. */
  readonly take: bigint;
  readonly held: bigint;
  /** The lines of prepared slips that name it, not confirmed yet. */
  readonly waiting: readonly string[];
  /** Whether the Take step is offered in the stage its record is in. */
  readonly offered: boolean;
}
/**
 * PICK-LIST-1: the lines of these records that still take stock, for the list
 * of one record type and for the list of the day. The needs are the Take
 * step's own (`lineStockPosition`), and so is the most one press takes.
 */
export async function neededLines(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  { operationId, binding }: Bound,
  scope: { readonly tenantId: string; readonly environmentId: string },
  company: string,
  hostIds: readonly string[],
  /** Whether the reader may know what is held. */
  stock: boolean,
  /** Also where the Take step is not offered yet: the company named the
   * stages itself. */
  anyStage = false,
): Promise<NeededLine[]> {
  if (!hostIds.length) return [];
  const storage = new LineStockStorage(target);
  const host = storage.entity(binding.host.entity);
  const { takeIn, limitPerSlip } = binding.host;
  const lines = await readLinesOf(client, target, storage, binding, company, {
    hostIds,
  });
  const lineIds = lines.map(({ id }) => id);
  const slips = await slipLinesOf(
    client,
    target,
    storage,
    catalog,
    operationId,
    binding,
    lineStockMachines(catalog, operationId, binding),
    hostIds,
    company,
  );
  const holds = stock
    ? await heldForLines(client, target, scope, company, lineIds)
    : new Map<string, readonly { quantity: string }[]>();
  const states = takeIn
    ? new Set(
        (
          await client.query<{ id: string }>(
            `SELECT ${storage.id(host)}::text AS id FROM ${storage.table(host)}
              WHERE ${storage.company(host)}=$1::uuid AND ${storage.id(host)}=ANY($2::uuid[])
                AND ${storage.column(host, takeIn.field)}::text=ANY($3::text[])`,
            [company, hostIds, takeIn.states],
          )
        ).rows.map(({ id }) => id),
      )
    : new Set(hostIds);
  const perSlip = new Map<string, string>();
  if (limitPerSlip && lines.length) {
    const line = storage.entity(binding.host.lineEntity);
    const { rows } = await client.query<{ id: string; most: string }>(
      `SELECT ${storage.id(line)}::text AS id,trim_scale(${storage.column(line, limitPerSlip)})::text AS most
         FROM ${storage.table(line)} WHERE ${storage.company(line)}=$1::uuid
          AND ${storage.id(line)}=ANY($2::uuid[]) AND ${storage.column(line, limitPerSlip)} IS NOT NULL`,
      [company, lineIds],
    );
    for (const { id, most } of rows) perSlip.set(id, most);
  }
  const position = lineStockPosition(
    lines.map((l) => ({
      lineId: l.id,
      lineNumber: Number(l.number),
      itemId: l.item,
      stocked: l.stocked,
      quantity: l.quantity,
      // DROP-SHIP-1: goods the supplier delivers are on no shelf.
      direct: l.direct,
    })),
    slips.filter((s) => s.slipState === 'taken'),
  );
  const owed = new Map(
    position.lines.map((p) => [
      p.lineId,
      p.status.kind === 'toTake' ? decimalUnits(p.status.quantity) : 0n,
    ]),
  );
  const waiting = Map.groupBy(
    slips.filter((s) => s.slipState === 'waiting'),
    (s) => s.hostLineId,
  );
  return lines.flatMap((line) => {
    const most = perSlip.get(line.id);
    const all = owed.get(line.id) ?? 0n;
    const take = most === undefined ? all : least(all, decimalUnits(most));
    const offered = states.has(line.hostId);
    if (take <= 0n || !(offered || anyStage)) return [];
    return [
      {
        line,
        take,
        offered,
        held: (holds.get(line.id) ?? []).reduce(
          (sum, hold) => sum + decimalUnits(hold.quantity),
          0n,
        ),
        waiting: (waiting.get(line.id) ?? []).map((s) => s.slipLineId),
      },
    ];
  });
}

export function pickListRead(pool: Pool, queries: SemanticQueryGateway) {
  const booked = bookedStockRead(queries).places;
  const mayRead = async (
    view: RequestRuntimeView,
    company: string,
    queryIds: readonly string[],
  ) => {
    for (const queryId of new Set(queryIds))
      if (
        !registeredSemanticQueryFromPinnedView(view, queryId) ||
        (await queries.previewEligibility(view, queryId, company)) !==
          'eligible'
      )
        return false;
    return true;
  };
  const get = async (
    view: RequestRuntimeView,
    company: string,
    queryId: string,
    recordId: string,
    more: Readonly<Record<string, ImmutableJsonValue>> = {},
  ): Promise<SemanticRecordDto | null> => {
    const scope = registeredSemanticQueryFromPinnedView(
      view,
      queryId,
    )?.legalEntityScope;
    const result = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        recordId,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
        ...more,
      },
    });
    const [row] = result.records;
    return result.outcome === 'exact' && row?.recordId === recordId
      ? row
      : null;
  };
  const boundsOf = (view: RequestRuntimeView, entityId: string) =>
    frozenLineStockBindings(view.projections.operation.payload).filter(
      ({ binding }) => binding.host.entity === entityId,
    );
  /** The lists behind a record's lines and what was taken for them. */
  const lineReads = (
    view: RequestRuntimeView,
    { operationId, binding }: Bound,
  ) => {
    const { slip, back } = lineStockMachines(
      view.projections.operation.payload,
      operationId,
      binding,
    );
    return [
      getOf(binding.host.entity),
      queryOf(binding.host.lineEntity),
      getOf(`${binding.host.entity.split(':')[0]!}:entity.item`),
      queryOf(slip.entityId),
      queryOf(`${slip.entityId}_lines`),
      queryOf(back.entityId),
      ...(back.lines ? [queryOf(back.lines.entityId)] : []),
    ];
  };

  /** The record types with something to take that this person may read. */
  const types = async (
    view: RequestRuntimeView,
    company: string,
  ): Promise<readonly PickType[]> => {
    const storage = await storageOf(pool, view);
    const found: PickType[] = [];
    for (const entityId of new Set([
      ...frozenLineStockBindings(view.projections.operation.payload).map(
        ({ binding }) => binding.host.entity,
      ),
      ...[...slotsOf(view)].flatMap(([owner, slots]) =>
        [...slots.values()].some(
          (unit) => placeLinksOf(view, storage, unit).length,
        )
          ? [owner]
          : [],
      ),
    ])) {
      const entity = storage.entities.find((e) => e.entityId === entityId);
      if (
        !entity?.legalEntity ||
        !(await mayRead(view, company, [getOf(entityId), queryOf(entityId)]))
      )
        continue;
      found.push({
        entityId,
        label: typeLabel(view, entityId),
        days: entity.columns.flatMap((column) => {
          const label =
            isDay(column) && fieldLabel(view, column.canonicalFieldId);
          return label ? [{ fieldId: column.canonicalFieldId, label }] : [];
        }),
      });
    }
    return found.sort((a, b) => a.label.localeCompare(b.label));
  };

  const placeNamer = (
    view: RequestRuntimeView,
    company: string,
    ns: string,
  ) => {
    const names = new Map<string, string>();
    return async (id: string) => {
      if (!names.has(id))
        for (const [key, name] of await readRecordLabels(
          queries,
          view,
          `${ns}:entity.location`,
          [id],
          company,
          true,
        ))
          names.set(key, name);
      return names.get(id)!;
    };
  };
  /** Units that are booked by these records and not yet out. None is left out
   * without a word: what is not known of one is said (`noPlace`). */
  const unitsOut = async (
    view: RequestRuntimeView,
    company: string,
    target: StorageTargetPayloadV1,
    entityId: string,
    records: readonly PickRecord[],
    /** The link the owner chose for a type of unit, or `UNITS_OFF`. */
    chosen: Readonly<Record<string, string>> = {},
  ): Promise<{
    readonly rows: PickRow[];
    readonly unread: PickList['unread'][number][];
  }> => {
    const unread: PickList['unread'][number][] = [];
    const storage = new LineStockStorage(target);
    const placeName = placeNamer(view, company, entityId.split(':')[0]!);
    const slots = slotsOf(view).get(entityId);
    const usage = slots && usageOf(view, entityId);
    if (!usage || !records.length) return { rows: [], unread };
    if (!(await mayRead(view, company, [usage.queryId]))) {
      unread.push({
        what: 'bookings',
        denied: true,
        names: records.map(({ name }) => name),
      });
      return { rows: [], unread };
    }
    const found: {
      readonly record: PickRecord;
      readonly unitType: string;
      readonly booking: LiveBooking;
    }[] = [];
    // The database takes a page of records at a time and asks each one's rights.
    for (let at = 0; at < records.length; at += BOOKING_PAGE) {
      const page = records.slice(at, at + BOOKING_PAGE);
      const answers = await readOwnerPage(
        pool,
        view,
        usage.queryId,
        page.map(({ recordId }) => recordId),
        null,
      );
      for (const record of page) {
        const live = BookingOwnerLiveSchema.safeParse(
          answers.get(record.recordId)?.answer,
        );
        if (!live.success) {
          unread.push({
            what: 'bookings',
            denied: false,
            names: [record.name],
          });
          continue;
        }
        for (const booking of live.data.bookings) {
          const unitType = slots.get(booking.slotId);
          if (
            booking.state !== 'inUse' &&
            unitType &&
            chosen[unitType] !== UNITS_OFF
          )
            found.push({ record, unitType, booking });
        }
      }
    }
    const kinds = kindTypesOf(view);
    const names = new Map<string, string>();
    const places = new Map<string, string | null>();
    const linkOf = new Map<string, string | null>();
    for (const [unitType, of] of Map.groupBy(found, (one) => one.unitType)) {
      const links = placeLinksOf(view, target, unitType);
      const link =
        links.length === 1
          ? links[0]!
          : (links.find((id) => id === chosen[unitType]) ?? null);
      linkOf.set(unitType, link ?? (links.length ? 'links' : 'none'));
      const ids = [
        ...new Set(of.flatMap(({ booking }) => booking.resourceId ?? [])),
      ];
      for (const labels of await inBatches(ids, (id) =>
        readRecordLabels(queries, view, unitType, [id], company),
      ))
        for (const [id, name] of labels) names.set(id, name);
      // Only of those the reader opens: where another one lies is not told.
      const open = ids.filter((id) => names.get(id) !== UNOPENABLE_RECORD);
      if (!link || !open.length) continue;
      const unit = storage.entity(unitType);
      const { rows: at } = await moduleRead(pool, view, (client) =>
        client.query<{ id: string; place: string | null }>(
          `SELECT ${storage.id(unit)}::text AS id,${storage.relation(unit, link)}::text AS place
             FROM ${storage.table(unit)}
            WHERE ${storage.id(unit)}=ANY($1::uuid[]) AND ${storage.company(unit)}=$2::uuid`,
          [open, company],
        ),
      );
      for (const { id, place } of at) places.set(id, place);
    }
    const rows: PickRow[] = [];
    for (const { record, unitType, booking } of found) {
      const unitId = booking.resourceId;
      const name = unitId === null ? undefined : names.get(unitId);
      const hidden = name === undefined || name === UNOPENABLE_RECORD;
      const asked = kinds.has(unitType) ? (booking.quantity ?? '1') : null;
      const lost = booking.unitLost === true;
      const placeId = hidden || lost ? null : (places.get(unitId!) ?? null);
      const link = linkOf.get(unitType);
      rows.push({
        record,
        place: placeId ? await placeName(placeId) : null,
        placeId,
        ...(!placeId && {
          noPlace:
            asked !== null
              ? 'notChosen'
              : lost
                ? 'lost'
                : hidden
                  ? 'hidden'
                  : link === 'links' || link === 'none'
                    ? link
                    : 'empty',
        }),
        what:
          asked !== null
            ? notChosenYet(asked, hidden ? null : name)
            : lost
              ? LOST_UNIT
              : hidden
                ? HIDDEN_UNIT
                : name,
        unit: null,
        take: asked ?? '1',
        here: null,
        short: null,
        lots: null,
        from: booking.agreed.start,
        held: booking.state === 'hold' ? { until: booking.deadline } : null,
        unknown: null,
      });
    }
    return { rows, unread };
  };

  return {
    types,
    placeNamer,
    unitsOut,
    async list(
      view: RequestRuntimeView,
      company: string,
      asked: {
        readonly type: PickType;
        /** Orders the records, and with `day` chooses them. */
        readonly dayField: string | null;
        readonly day: string | null;
        /** Ticked records; none: every open one, or those of the day. */
        readonly recordIds: readonly string[];
      },
    ): Promise<PickList> {
      const target = await storageOf(pool, view);
      const storage = new LineStockStorage(target);
      const { entityId } = asked.type;
      const host = storage.entity(entityId);
      const ended = endedOf(view, host);
      const title = titleFieldOf(view, host);
      const dayColumn = host.columns.find(
        (c) => c.canonicalFieldId === asked.dayField,
      );
      const day = !dayColumn
        ? 'NULL::text'
        : dayColumn.postgresqlType === 'date'
          ? `${storage.column(host, dayColumn.canonicalFieldId)}::text`
          : `north_star_internal.inventory_business_period(tenant_id,${storage.column(host, dayColumn.canonicalFieldId)})::text`;
      const { rows: hosts } = await moduleRead(pool, view, (client) =>
        client.query<{ id: string; day: string | null }>(
          `SELECT * FROM (SELECT ${storage.id(host)}::text AS id,${day} AS day,
                  ${title === null ? 'NULL' : storage.column(host, title)}::text AS name
             FROM ${storage.table(host)}
            WHERE ${storage.company(host)}=$1::uuid AND ${storage.archived(host)} IS NULL
              AND (cardinality($2::uuid[])=0 OR ${storage.id(host)}=ANY($2::uuid[]))
              ${ended ? `AND ${storage.column(host, ended.field)}::text<>ALL($4::text[])` : 'AND $4::text[] IS NOT NULL'}) r
            WHERE $3::text IS NULL OR r.day=$3
            ORDER BY r.day NULLS LAST,r.name,r.id LIMIT ${String(LOOKED_AT)}`,
          [company, asked.recordIds, asked.day, ended?.states ?? []],
        ),
      );
      // The reader's own right to each record is asked before any is counted.
      const open: PickRecord[] = [];
      for (
        let at = 0;
        at < hosts.length && open.length <= PICK_RECORDS;
        at += PICK_RECORDS
      )
        open.push(
          ...(
            await inBatches(
              hosts.slice(at, at + PICK_RECORDS),
              async ({ id, day }) => {
                const row = await get(view, company, getOf(entityId), id).catch(
                  (error: unknown) => {
                    // Any other failure is the page's: a record is never left
                    // out without a word because a read broke.
                    if (notTheirs(error)) return null;
                    throw error;
                  },
                );
                // One whose day they may not see is left out where the day
                // chose it.
                const hidden =
                  asked.dayField !== null &&
                  row?.withheldFieldIds?.includes(asked.dayField);
                if (!row || (hidden && asked.day !== null)) return [];
                const name = title === null ? null : row.values[title];
                return [
                  {
                    entityId,
                    recordId: id,
                    name: typeof name === 'string' && name ? name : 'Record',
                    day: hidden ? null : day,
                  },
                ];
              },
            )
          ).flat(),
        );
      const records = open.slice(0, PICK_RECORDS);
      const of = new Map(records.map((record) => [record.recordId, record]));
      const unread: PickList['unread'][number][] = [];
      const everyName = records.map(({ name }) => name);
      const ns = entityId.split(':')[0]!;
      const rows: PickRow[] = [];
      const placeName = placeNamer(view, company, ns);

      // Lines that take stock.
      let stockWithheld = false;
      const wanted: { line: HoldLine; take: bigint }[] = [];
      const held = new Map<string, bigint>();
      const catalog = view.projections.operation.payload;
      const scope = {
        tenantId: view.tenantId,
        environmentId: view.environmentId,
      };
      const stock = await mayRead(view, company, [
        queryOf(`${ns}:entity.reservation`),
        queryOf(`${ns}:entity.posted_stock_balance`),
      ]);
      for (const bound of records.length ? boundsOf(view, entityId) : []) {
        if (!(await mayRead(view, company, lineReads(view, bound)))) {
          unread.push({ what: 'lines', denied: true, names: everyName });
          continue;
        }
        const found = await moduleRead(pool, view, (client) =>
          neededLines(
            client,
            target,
            catalog,
            bound,
            scope,
            company,
            [...of.keys()],
            stock,
          ),
        );
        for (const { line, take, held: kept } of found) {
          wanted.push({ line, take });
          held.set(line.id, kept);
        }
      }
      // The list's own order is the turn in which free stock is given out.
      const turn = new Map(records.map(({ recordId }, i) => [recordId, i]));
      wanted.sort(
        (a, b) =>
          turn.get(a.line.hostId)! - turn.get(b.line.hostId)! ||
          Number(a.line.number) - Number(b.line.number),
      );
      const shelves = new Map(
        wanted.flatMap(({ line: { item, location } }) =>
          item && location
            ? [[lineStockHoldIdentityKey(item, location), { item, location }]]
            : [],
        ),
      );
      const keptByBookings = shelves.size ? await booked(view, company) : [];
      const free =
        wanted.length && stock && keptByBookings !== 'withheld'
          ? new Map(
              [
                ...(await moduleRead(pool, view, (client) =>
                  freeOnShelves(client, target, scope, company, [
                    ...shelves.values(),
                  ]),
                )),
              ].map(([shelf, left]) => [shelf, decimalUnits(left)]),
            )
          : null;
      if (wanted.length && !free) stockWithheld = true;
      const byKind = askedShelves(
        keptByBookings === 'withheld' ? null : keptByBookings,
      );
      if (free && keptByBookings && keptByBookings !== 'withheld')
        for (const { itemId, locationId, count } of keptByBookings) {
          const shelf = lineStockHoldIdentityKey(itemId, locationId);
          const left = free.get(shelf);
          if (left !== undefined)
            free.set(shelf, left - decimalUnits(String(count)));
        }
      const numbers = stockNumbersRead(pool, queries).forPage();
      const modes = await numbers.modes(view, [
        ...new Set(
          wanted.flatMap(({ line }) => (line.item ? [line.item] : [])),
        ),
      ]);
      const dated = modes.size
        ? await datedItems(pool, view, company)
        : new Set<string>();
      /** Places where expired stock could not be told from good stock. */
      const unsorted = new Set<string>();
      /** What is left of each dated lot at a place, first to end first. */
      const lots = new Map<
        string,
        { number: string; expires: string; left: bigint }[]
      >();
      for (const { line, take } of wanted) {
        const shelf =
          line.item && line.location
            ? lineStockHoldIdentityKey(line.item, line.location)
            : null;
        const mode = (line.item && modes.get(line.item)) || 'none';
        if (mode !== 'none' && shelf && !lots.has(shelf)) {
          const onHand = await numbers.onHand(view, {
            company,
            itemId: line.item!,
            locationId: line.location!,
          });
          lots.set(
            shelf,
            onHand === 'withheld'
              ? []
              : onHand.rows.flatMap((lot) =>
                  lot.expires && !lot.expired
                    ? [
                        {
                          number: lot.number,
                          expires: lot.expires,
                          left: decimalUnits(lot.free),
                        },
                      ]
                    : [],
                ),
          );
          if (onHand === 'withheld' && dated.has(line.item!))
            unsorted.add(shelf);
          // What is past its date is not stock to plan with.
          if (free && onHand !== 'withheld' && onHand.expired)
            free.set(
              shelf,
              (free.get(shelf) ?? 0n) - decimalUnits(onHand.expired),
            );
        }
        // Counted in the item's own unit; Take refuses a line in another one.
        const same = line.unit === null || line.unit === line.baseUnit;
        let here: bigint | null = null;
        if (free && shelf && same && !unsorted.has(shelf)) {
          const mine = least(take, held.get(line.id) ?? 0n);
          const left = free.get(shelf) ?? 0n;
          const given = least(take - mine, left > 0n ? left : 0n);
          free.set(shelf, left - given);
          here = mine + given;
        }
        let first: string | null = null;
        if (!same)
          first = `Change the line to ${line.baseUnit ?? 'its unit'} first`;
        else if (mode !== 'none' && shelf) {
          let need = take;
          const named: string[] = [];
          for (const lot of lots.get(shelf)!) {
            const given = least(need, lot.left);
            if (given <= 0n) continue;
            lot.left -= given;
            need -= given;
            named.push(
              `${unitsDecimal(given)} of ${lot.number} (expires ${lot.expires})`,
            );
          }
          // Never more than is here.
          const rest = here === null ? need : here - (take - need);
          if (named.length && rest > 0n)
            named.push(`${unitsDecimal(rest)} of another lot`);
          first = named.length
            ? named.join(', ')
            : mode === 'unit'
              ? 'Choose the serial numbers'
              : 'Choose the lot';
        }
        rows.push({
          record: of.get(line.hostId)!,
          place: line.location ? await placeName(line.location) : null,
          what:
            line.item && line.name
              ? `${line.name}${line.sku ? ` (${line.sku})` : ''}${shelf && byKind.has(shelf) ? `, ${SOME_ASKED_BY_KIND}` : ''}`
              : 'An item without a name',
          unit: line.unit ?? line.baseUnit,
          take: unitsDecimal(take),
          here: here === null ? null : unitsDecimal(here),
          short: here === null ? null : unitsDecimal(take - here),
          lots: first,
          from: null,
          held: null,
          unknown: !shelf
            ? 'place'
            : !same
              ? 'unit'
              : unsorted.has(shelf)
                ? 'expired'
                : null,
        });
      }

      const units = await unitsOut(view, company, target, entityId, records);
      rows.push(...units.rows);
      unread.push(...units.unread);
      return {
        records,
        more: open.length > PICK_RECORDS || hosts.length === LOOKED_AT,
        rows: rows.toSorted(
          (a, b) =>
            Number(a.place === null) - Number(b.place === null) ||
            (a.place ?? '').localeCompare(b.place ?? '') ||
            a.what.localeCompare(b.what) ||
            turn.get(a.record.recordId)! - turn.get(b.record.recordId)!,
        ),
        stockWithheld,
        unread,
      };
    },
  };
}
