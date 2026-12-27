/**
 * PART-FOR-JOB-1: what was ordered for the lines of a record, what an order's
 * lines are for, the lines a new order for a record starts with, and what to
 * ask before an order's lines are saved. The figures come in set reads
 * (`ordered-for-facts.ts`), so a page of a hundred lines reads no more often
 * than one of two. Before them the signed-in person's own right to every list
 * they are made of is asked, in the company; what is held and free is told
 * only to somebody who may read both reservations and stock, and what bookings
 * keep back is read as that person. A read that is refused makes the answer
 * `withheld`; a figure is never guessed.
 *
 * It decides nothing: saving an order uses the person's own right to make one,
 * and what arrives is held by the receipt's posting, under its locks.
 */
import type { Pool } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { wayToEdit } from '../../runtime/src/way-to-edit.js';
import {
  decimalUnits,
  endsOrderedFor,
  unitsDecimal,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import {
  type ArrivalGiven,
  comingOn,
  heldOnArrival,
  orderedByForm,
  stillNeeded,
  stillToOrder,
  type ExtraOrdered,
  type HeldInPart,
  type OfferedOrderLine,
  type OrderedAtEnd,
  type OrderLinePurpose,
  type OrderLinesAsked,
  type OrderLineToSave,
  type OrderOffer,
  type OrderPurposes,
  type RecordSupply,
} from '../../canonical-model/src/ordered-for.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { bookedStockRead } from './booked-stock-read.js';
import { cancelledStates } from './direct-delivery.js';
import { storageOf } from './charge-so-far.js';
import {
  freeOnShelves,
  readLinesOf,
  lineStockHoldIdentityKey,
  lineStockHoldLetsGo,
  linesWait,
} from './line-stock-hold.js';
import { cancelledStagesIn } from './first-stage.js';
import { stillToPayOf } from './ordered-for-amount.js';
import { heldInPart, namesWithoutItem } from './held-in-part.js';
import {
  cameOnOrderLineSql,
  lineStockMachines,
  LineStockStorage,
  type SupplyRead,
} from './line-stock-guard.js';
import { extraAsked, extraKey, type ExtraAsked } from './ordered-for-asked.js';
import {
  comingBeside,
  mayOrderFor,
  misfitOf,
  orderedForBounds,
  supplyFacts,
  type OrderedForBound,
  type OrderShape,
  type SupplyFact,
} from './ordered-for-facts.js';
import {
  cell,
  fieldOf,
  getOf,
  queryOf,
  readable,
} from './line-stock-position-read.js';
import {
  comingFor,
  comingReads,
  coverReads,
  endedBound,
  hostReads,
  orderReads,
  returnReads,
} from './ordered-for-end.js';
import { moduleRead } from './stock-numbers-read.js';
import { heldFromArrival } from './waiting-stock.js';

type Row = Record<string, unknown>;
type Queries = Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>;
interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
/** Drafts offered to add to, and the page of orders they are looked for in. */
const MAXIMUM_DRAFTS = 10;

/** A state's own words, from any form or page that shows the field. */
function stateLabel(
  view: RequestRuntimeView,
  fieldId: string,
  optionId: string | null,
): string | null {
  const { surfaces } = view.projections.surface.payload as {
    readonly surfaces?: readonly Row[];
  };
  for (const surface of surfaces ?? [])
    for (const field of (surface.fields as readonly Row[] | undefined) ?? [])
      if (field.fieldId === fieldId)
        for (const option of (field.options as readonly Row[] | undefined) ??
          [])
          if (option.optionId === optionId) return String(option.label);
  return null;
}

/** Whether a line carries money that no formula works out again. */
function typesMoney(
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  lineEntityId: string,
): boolean {
  const { operations } = view.projections.operation.payload as {
    readonly operations?: readonly Row[];
  };
  const derived = new Set(
    (operations ?? []).flatMap((o) => {
      const effect = o.effect as Row | undefined;
      const contract = o.inputContract as
        | { readonly derivedFields?: readonly { readonly fieldId: string }[] }
        | undefined;
      return effect?.kind === 'updateRecordEffect' &&
        (effect.entity as Row | undefined)?.targetId === lineEntityId
        ? (contract?.derivedFields ?? []).map(({ fieldId }) => fieldId)
        : [];
    }),
  );
  return (
    storage.entities.find((e) => e.entityId === lineEntityId)?.columns ?? []
  ).some(
    ({ canonicalFieldId, fieldContract }) =>
      (fieldContract as { readonly fieldKind?: string } | null)?.fieldKind ===
        'moneyFieldType' && !derived.has(canonicalFieldId),
  );
}

/** The machine's state field of a take's record, as its binding needs it. */
function hostStateField(
  view: RequestRuntimeView,
  binding: LineStockBinding,
): string | null {
  if (binding.host.takeIn) return binding.host.takeIn.field;
  const { operations } = view.projections.operation.payload as {
    readonly operations?: readonly Row[];
  };
  for (const o of operations ?? []) {
    const e = o.effect as Row | undefined;
    if (
      e?.kind === 'transitionStateEffect' &&
      (e.entity as Row | undefined)?.targetId === binding.host.entity &&
      typeof e.stateFieldId === 'string'
    )
      return e.stateFieldId;
  }
  return null;
}

/** One record of the type that is ordered for, as its page is headed. */
interface HostFact {
  readonly recordId: string;
  readonly name: string;
  readonly state: string | null;
  readonly archived: boolean;
}

/** WAITING-STOCK-1: whether lines of any record wait for free stock. */
const waitsIn = (view: RequestRuntimeView): { readonly waits?: true } =>
  linesWait(view.projections.operation.payload) ? { waits: true } : {};

/** The unit an order's line is made in: the line's own, else its item's. */
const unitOf = (line: SupplyFact) => line.unit ?? line.baseUnit;
const itemOf = (line: SupplyFact) => line.name ?? line.sku;

export function orderedForRead(
  queries: Queries,
  pool: Pool,
  asked: ExtraAsked = extraAsked,
) {
  const booked = bookedStockRead(queries).places;

  /** Whether the person may read every one of these in the company. */
  const mayRead = async (
    view: RequestRuntimeView,
    company: string,
    queryIds: readonly string[],
  ): Promise<boolean> => {
    for (const queryId of new Set(queryIds))
      if (
        (await queries.previewEligibility(view, queryId, company)) !==
        'eligible'
      )
        return false;
    return true;
  };
  /** Held and free are told only to somebody who may read both lists. */
  const stockReads = ({ binding }: OrderedForBound) =>
    ['reservation', 'posted_stock_balance'].map((local) =>
      queryOf(`${binding.host.entity.split(':')[0]!}:entity.${local}`),
    );
  const scopeOf = (view: RequestRuntimeView) => ({
    tenantId: view.tenantId,
    environmentId: view.environmentId,
  });
  const factsOf = (
    view: RequestRuntimeView,
    company: string,
    storage: StorageTargetPayloadV1,
    bound: OrderedForBound,
    bounds: readonly OrderedForBound[],
    of: Parameters<typeof supplyFacts>[7],
    withHolds: boolean,
  ) =>
    moduleRead(pool, view, (client) =>
      supplyFacts(
        client,
        storage,
        view.projections.operation.payload,
        bound,
        bounds,
        scopeOf(view),
        company,
        of,
        withHolds,
      ),
    );

  const hostsOf = async (
    view: RequestRuntimeView,
    company: string,
    target: StorageTargetPayloadV1,
    { binding }: OrderedForBound,
    recordIds: readonly string[],
  ): Promise<ReadonlyMap<string, HostFact>> => {
    const storage = new LineStockStorage(target);
    const host = storage.entity(binding.host.entity);
    const field = hostStateField(view, binding);
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<HostFact>(
        `SELECT ${storage.id(host)}::text AS "recordId",
                ${storage.column(host, fieldOf(binding.host.entity, 'name'))}::text AS name,
                ${field === null ? 'NULL::text' : `${storage.column(host, field)}::text`} AS state,
                ${storage.archived(host)} IS NOT NULL AS archived
           FROM ${storage.table(host)}
          WHERE ${storage.id(host)} = ANY($1::uuid[])
            AND ${storage.company(host)} = $2::uuid`,
        [recordIds, company],
      ),
    );
    return new Map(rows.map((row) => [row.recordId, row]));
  };
  /** Whether the design marks this stage of the record as cancelled. */
  const cancelled = (
    view: RequestRuntimeView,
    storage: StorageTargetPayloadV1,
    { binding }: OrderedForBound,
    state: string | null,
  ) =>
    cancelledStagesIn(view, storage, binding.host.entity).includes(
      String(state),
    );
  /** Whether the record stands where something can be ordered for it. */
  const standsOpen = (host: HostFact | undefined, { on }: OrderedForBound) =>
    host !== undefined &&
    !host.archived &&
    on.arrivalStates.includes(String(host.state));

  /**
   * What is free at the lines' places, as a hold move counts it, less what
   * bookings keep back there. Null when the person may not know one of them.
   */
  const shelvesOf = async (
    view: RequestRuntimeView,
    company: string,
    storage: StorageTargetPayloadV1,
    lines: readonly SupplyFact[],
  ): Promise<ReadonlyMap<string, string> | null> => {
    const held = await booked(view, company);
    if (held === 'withheld') return null;
    const free = await moduleRead(pool, view, (client) =>
      freeOnShelves(
        client,
        storage,
        scopeOf(view),
        company,
        lines.flatMap(({ item, location, owed, fromStock, direct }) =>
          fromStock && !direct && item && location && owed !== '0'
            ? [{ item, location }]
            : [],
        ),
      ),
    );
    for (const { itemId, locationId, count } of held ?? []) {
      const shelf = lineStockHoldIdentityKey(itemId, locationId);
      const left = free.get(shelf);
      if (left !== undefined)
        free.set(
          shelf,
          unitsDecimal(decimalUnits(left) - decimalUnits(String(count))),
        );
    }
    return free;
  };

  /** The orders of this type still in draft, to add more to. */
  const draftsOf = async (
    view: RequestRuntimeView,
    company: string,
    order: OrderShape,
  ) => {
    const queryId = queryOf(order.entityId);
    const definition = registeredSemanticQueryFromPinnedView(view, queryId);
    const [draft] = order.draftStates;
    if (
      draft === undefined ||
      definition?.queryType !== 'list' ||
      definition.legalEntityScope?.cardinality !== 'exactlyOne'
    )
      return [];
    const read = requireSharedListResult<SemanticRecordDto>(
      await queries.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          [definition.legalEntityScope.operand.parameterId]: company,
          includeArchived: false,
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor: null,
            matchMode: 'substring',
            pageSize: MAXIMUM_DRAFTS,
            search: '',
            sort: [],
            relationLabels: [],
            fieldFilters: [{ fieldId: order.stateField, value: draft }],
          } as unknown as ImmutableJsonValue,
        },
      }),
    );
    return read.records
      .filter((row) => cell(row, order.stateField) === draft)
      .map((row) => ({
        recordId: row.recordId,
        name: readable(row, fieldOf(row.entityId, 'name')) ?? 'Record',
      }));
  };

  const letGoIds = (
    view: RequestRuntimeView,
    { binding }: OrderedForBound,
    line: SupplyFact,
    /** The record stands where a move of its own holds. */
    holding: boolean,
  ) =>
    (line.holds ?? [])
      .filter(lineStockHoldLetsGo(binding, holding))
      .map(({ recordId, quantity }) => ({ recordId, quantity }));

  /** One record's lines, or null when the person may not read them. */
  const supplyOf = async (
    view: RequestRuntimeView,
    company: string,
    storage: StorageTargetPayloadV1,
    bound: OrderedForBound,
    bounds: readonly OrderedForBound[],
    hostId: string,
    /** Only a record's page tells what is still to pay. */
    withAmounts = false,
  ) => {
    if (
      !(await mayRead(view, company, [
        ...hostReads(bound),
        ...orderReads(bound.order),
        ...coverReads(view, bound),
      ]))
    )
      return null;
    const returnsRead = await mayRead(view, company, returnReads(bound));
    const stock = await mayRead(view, company, stockReads(bound));
    const lines = await factsOf(
      view,
      company,
      storage,
      bound,
      bounds,
      { hostIds: [hostId] },
      stock,
    );
    const free = stock ? await shelvesOf(view, company, storage, lines) : null;
    const host = (await hostsOf(view, company, storage, bound, [hostId])).get(
      hostId,
    );
    // CANCELLED-ASKS-1: a cancelled record asks for nothing; what was taken,
    // is held or stands on an order is still said.
    const over =
      host !== undefined && cancelled(view, storage, bound, host.state);
    const holding = (bound.binding.host.hold?.holdingStates ?? []).includes(
      String(host?.state),
    );
    const toOrder = stillToOrder(
      lines.map((line) => ({
        ...line,
        shelf:
          line.item && line.location && !line.direct
            ? lineStockHoldIdentityKey(line.item, line.location)
            : null,
      })),
      free ?? new Map<string, string>(),
    );
    const toPay =
      withAmounts && returnsRead
        ? await stillToPayOf(
            pool,
            queries,
            view,
            company,
            storage,
            bound.order,
            lines.flatMap(({ orders }) => orders),
          )
        : undefined;
    return {
      returnsRead,
      shelfRead: free !== null,
      over,
      facts: lines,
      lines: lines.map((line, k) => ({
        lineId: line.id,
        lineNumber: Number(line.number),
        item: itemOf(line),
        unit: unitOf(line),
        fromStock: line.fromStock,
        owed: over ? '0' : line.owed,
        held: line.holds ? line.held : null,
        toOrder: over ? '0' : toOrder[k]!,
        ...(line.direct && { direct: true as const }),
        followed: line.followed,
        letGo: letGoIds(view, bound, line, holding),
        orders: line.orders.map(({ orderLineId, ...order }) => {
          const open = toPay?.get(orderLineId);
          return { ...order, ...(open !== undefined && { open }) };
        }),
      })),
    };
  };

  /** DROP-SHIP-1: where the customer wants it, by the person's own read. */
  const addressOf = async (
    view: RequestRuntimeView,
    company: string,
    { binding, on }: OrderedForBound,
    recordId: string,
  ): Promise<string | null> => {
    const queryId = getOf(binding.host.entity);
    const scope = registeredSemanticQueryFromPinnedView(
      view,
      queryId,
    )?.legalEntityScope;
    const read = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        recordId,
        includeArchived: false,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
      },
    });
    const [row] = read.records;
    return row ? readable(row, on.direct!.address.from) : null;
  };

  const boundsFor = async (view: RequestRuntimeView) => {
    const storage = await storageOf(pool, view);
    return { storage, bounds: orderedForBounds(view, storage) };
  };

  return {
    /** TAKEN-LINE-1: the lines of a record that hold less than they need. */
    heldInPart: (
      view: RequestRuntimeView,
      company: string,
      record: RecordKey,
    ): Promise<readonly HeldInPart[] | 'withheld'> =>
      heldInPart(
        pool,
        () => storageOf(pool, view),
        (queryIds) => mayRead(view, company, queryIds),
        view,
        company,
        record,
      ),

    /** LINES-FOLLOW-1: its lines in words alone, whose item is not chosen. */
    withoutItem: (
      view: RequestRuntimeView,
      company: string,
      record: RecordKey,
    ): Promise<readonly string[] | 'withheld'> =>
      namesWithoutItem(
        pool,
        () => storageOf(pool, view),
        (queryIds) => mayRead(view, company, queryIds),
        view,
        company,
        record,
      ),

    /** The record's own page; null when nothing can be ordered for it. */
    async forRecord(
      view: RequestRuntimeView,
      company: string,
      record: RecordKey,
    ): Promise<RecordSupply | null> {
      if (!mayOrderFor(view)) return null;
      const { storage, bounds } = await boundsFor(view);
      const bound = bounds.find(
        (b) => b.binding.host.entity === record.entityId,
      );
      if (!bound) return null;
      const { entityId: orderEntityId, lineEntityId } = bound.order;
      const order = {
        orderEntityId,
        ...(lineEntityId !== `${orderEntityId}_lines` && {
          orderLineEntityId: lineEntityId,
        }),
      };
      const withheld = {
        ...order,
        offered: false,
        status: 'withheld',
      } as const;
      try {
        const supply = await supplyOf(
          view,
          company,
          storage,
          bound,
          bounds,
          record.recordId,
          true,
        );
        if (!supply) return withheld;
        // BATCH-260: no figure that needs the returns, and nothing offered on
        // it; the orders themselves and what is held are this person's to see.
        if (!supply.returnsRead)
          return {
            ...order,
            offered: false,
            status: 'inPart',
            lines: supply.lines.map((line) => ({
              lineId: line.lineId,
              lineNumber: line.lineNumber,
              item: line.item,
              unit: line.unit,
              held: line.held,
              letGo: line.letGo,
              orders: line.orders.map(({ received: _came, ...order }) => {
                void _came;
                return order;
              }),
            })),
          };
        const hosts = await hostsOf(view, company, storage, bound, [
          record.recordId,
        ]);
        const open = standsOpen(hosts.get(record.recordId), bound);
        const offered =
          open &&
          supply.lines.some((line) => !line.direct && line.toOrder !== '0');
        const deliverable =
          open &&
          supply.lines.some((line) => line.direct && line.toOrder !== '0');
        return {
          ...order,
          status: 'ready',
          offered,
          ...(deliverable && { deliverable: true as const }),
          shelfRead: supply.shelfRead,
          ...(supply.over && { cancelled: true as const }),
          ...waitsIn(view),
          lines: supply.lines,
          drafts: offered
            ? await draftsOf(view, company, bound.order).catch(() => [])
            : [],
        };
      } catch {
        return withheld;
      }
    },

    /**
     * TAKEN-LINE-1 (d): what is still to come for a record this move ends,
     * with the order line behind each and why it cannot be changed there;
     * null when nothing is, or not all of it is this person's to see.
     */
    async endsWith(
      view: RequestRuntimeView,
      company: string,
      operationId: string,
      recordId: string,
    ): Promise<OrderedAtEnd | null> {
      if (!endsOrderedFor(view.projections.operation.payload, operationId))
        return null;
      const { storage } = await boundsFor(view);
      const bound = endedBound(view, storage, operationId);
      if (!bound || !(await mayRead(view, company, comingReads(view, bound))))
        return null;
      const { order } = bound;
      const lines = await moduleRead(pool, view, async (client) => {
        const coming = await comingFor(
          client,
          storage,
          view,
          bound,
          company,
          recordId,
          operationId,
        );
        if (!coming.length) return [];
        const at = new LineStockStorage(storage);
        const line = at.entity(order.lineEntityId);
        const header = at.entity(order.entityId);
        const values: unknown[] = [
          coming.map(({ orderLineId }) => orderLineId),
          company,
        ];
        // What its receipts brought, whatever went back of it afterwards.
        const { sentBack, takenBack, ...receipt } = order.receipt ?? {};
        void [sentBack, takenBack];
        const brought = order.receipt
          ? `${cameOnOrderLineSql(
              at,
              receipt as SupplyRead,
              `ol.${at.id(line)}`,
              '$2::uuid',
              (value) => `$${String(values.push(value))}`,
            )} > 0`
          : 'false';
        const { rows } = await client.query<{
          id: string;
          number: string;
          revision: number;
          state: string;
          receipted: boolean;
        }>(
          `SELECT ol.${at.id(line)}::text AS id,
                  ol.${at.column(line, fieldOf(order.lineEntityId, 'line_number'))}::text AS number,
                  ol.${at.revision(line)}::int AS revision,
                  o.${at.column(header, order.stateField)}::text AS state,
                  ${brought} AS receipted
             FROM ${at.table(line)} ol
             JOIN ${at.table(header)} o
               ON o.${at.id(header)} = ol.${at.relation(line, order.parent)}
              AND o.${at.company(header)} = ol.${at.company(line)}
            WHERE ol.${at.id(line)} = ANY($1::uuid[])
              AND ol.${at.company(line)} = $2::uuid`,
          values,
        );
        const byId = new Map(rows.map((row) => [row.id, row]));
        return coming.map((fact) => {
          const row = byId.get(fact.orderLineId)!;
          const way = wayToEdit(view, order.entityId, {
            [order.stateField]: row.state,
          });
          return {
            ...fact,
            orderLineNumber: Number(row.number),
            revision: row.revision,
            receipted: row.receipted,
            closedTo:
              way === null
                ? null
                : {
                    state:
                      stateLabel(view, order.stateField, row.state) ??
                      'in another stage',
                    actions: way,
                  },
          };
        });
      });
      return lines.length
        ? {
            lineEntityId: order.lineEntityId,
            quantity: order.quantity,
            typedMoney: typesMoney(view, storage, order.lineEntityId),
            lines,
          }
        : null;
    },

    /** The lines a form for `orderEntityId` starts with for one record. */
    async offer(
      view: RequestRuntimeView,
      company: string,
      orderEntityId: string,
      record: RecordKey & {
        /** DROP-SHIP-1: only what the supplier delivers, with the address. */
        readonly deliver?: true;
      },
    ): Promise<OrderOffer | null> {
      if (!mayOrderFor(view)) return null;
      const { storage, bounds } = await boundsFor(view);
      const bound = bounds.find(
        (b) =>
          b.binding.host.entity === record.entityId &&
          b.order.entityId === orderEntityId,
      );
      const supply =
        bound &&
        (await supplyOf(
          view,
          company,
          storage,
          bound,
          bounds,
          record.recordId,
        ));
      if (!bound || !supply?.returnsRead) return null;
      const host = (
        await hostsOf(view, company, storage, bound, [record.recordId])
      ).get(record.recordId);
      if (!host || !standsOpen(host, bound)) return null;
      const { order, on } = bound;
      const lines = supply.lines.flatMap((line, k): OfferedOrderLine[] => {
        const { item } = supply.facts[k]!;
        if (
          line.toOrder === '0' ||
          !item ||
          (line.direct ?? false) !== (record.deliver ?? false)
        )
          return [];
        return [
          {
            lineNumber: line.lineNumber,
            quantity: line.toOrder,
            values: {
              [order.item]: item,
              [order.quantity]: line.toOrder,
              [on.relation]: line.lineId,
              [fieldOf(order.lineEntityId, 'description')]:
                `${line.item ?? 'Item'} for ${host.name}`.slice(0, 200),
              ...(order.unit && line.unit && { [order.unit]: line.unit }),
            },
          },
        ];
      });
      const places = new Set(
        supply.facts.flatMap(({ location }) => location ?? []),
      );
      const address =
        record.deliver && on.direct
          ? await addressOf(view, company, bound, record.recordId)
          : null;
      return {
        record: host.name,
        ...(record.deliver && { delivers: address ? 'filled' : 'empty' }),
        lines,
        header: {
          ...(order.place?.on === 'header' && places.size === 1
            ? { [order.place.relation]: [...places][0]! }
            : {}),
          ...(address && { [on.direct!.address.to]: address }),
        },
      };
    },

    /** The order's own page; null when its lines can be for nothing. */
    async forOrder(
      view: RequestRuntimeView,
      company: string,
      record: RecordKey,
    ): Promise<OrderPurposes | null> {
      if (!mayOrderFor(view)) return null;
      const { storage, bounds } = await boundsFor(view);
      const mine = bounds.filter((b) => b.order.entityId === record.entityId);
      if (!mine.length) return null;
      try {
        if (!(await mayRead(view, company, orderReads(mine[0]!.order))))
          return { status: 'withheld' };
        return {
          status: 'ready',
          ...waitsIn(view),
          lines: await purposesOf(
            view,
            company,
            storage,
            mine,
            record.recordId,
          ),
        };
      } catch {
        return { status: 'withheld' };
      }
    },

    /** WAITING-STOCK-1: the page of an arrival or a put-back: what of it was
     * held for lines that waited; null when nothing was. */
    async forArrival(
      view: RequestRuntimeView,
      company: string,
      record: RecordKey,
    ): Promise<ArrivalGiven | null> {
      if (!mayOrderFor(view)) return null;
      const { storage: target, bounds } = await boundsFor(view);
      const rows = await moduleRead(pool, view, (client) =>
        heldFromArrival(
          client,
          target,
          view.projections.operation.payload,
          scopeOf(view),
          company,
          record,
        ),
      );
      if (!rows.length) return null;
      const readable = [];
      for (const bound of bounds)
        if (
          await mayRead(view, company, [
            ...hostReads(bound),
            stockReads(bound)[0]!,
          ])
        )
          readable.push(bound);
      if (!readable.length) return { status: 'withheld' };
      const named = new Map<
        string,
        {
          record: OrderLinePurpose['record'];
          item: string | null;
          /** The person may read the slip that took it, and so its name. */
          slips: boolean;
        }
      >();
      for (const bound of readable) {
        const { binding, operationId } = bound;
        const slips = await mayRead(view, company, [
          queryOf(
            lineStockMachines(
              view.projections.operation.payload,
              operationId,
              binding,
            ).slip.entityId,
          ),
        ]);
        const lines = await moduleRead(pool, view, (client) =>
          readLinesOf(
            client,
            target,
            new LineStockStorage(target),
            binding,
            company,
            { lineIds: rows.map((row) => row.line) },
          ),
        );
        const hosts = await hostsOf(view, company, target, bound, [
          ...new Set(lines.map((line) => line.hostId)),
        ]);
        for (const line of lines) {
          const host = hosts.get(line.hostId);
          if (host)
            named.set(line.id, {
              record: {
                entityId: binding.host.entity,
                recordId: host.recordId,
                name: host.name,
                lineNumber: Number(line.number),
              },
              item: line.name ?? line.sku,
              slips,
            });
        }
      }
      return {
        status: 'ready',
        letGo: record.entityId.endsWith(':entity.reservation'),
        // Of a record this person may not open: that there is one, no more.
        holds: rows.map((row) => {
          const line = named.get(row.line);
          return line
            ? {
                quantity: row.quantity,
                unit: row.unit,
                item: line.item,
                record: line.record,
                ended:
                  row.ended?.startsWith('Taken on ') && !line.slips
                    ? 'Taken from stock'
                    : row.ended,
              }
            : null;
        }),
      };
    },

    /**
     * Before an order is saved: what it will order for a record's line beyond
     * what that line still has to be ordered, though something covers it
     * already, worked out from the order as it will be saved. It writes
     * nothing. `agree` is the person's yes to exactly these; a write that
     * finds other figures asks again.
     */
    async beyond(
      view: RequestRuntimeView,
      company: string,
      orderEntityId: string,
      /** The order's own values: a line may be brought where the order is. */
      header: Readonly<Record<string, unknown>>,
      /** Every line of the form, those it takes off too, as they are saved. */
      lines: readonly OrderLineToSave[],
    ): Promise<OrderLinesAsked> {
      const extras: ExtraOrdered[] = [];
      const keys: string[] = [];
      if (!mayOrderFor(view)) return { extras, keys };
      const { storage, bounds } = await boundsFor(view);
      const text = (value: unknown) =>
        typeof value === 'string' && value ? value : null;
      const here = bounds.filter((b) => b.order.entityId === orderEntityId);
      for (const bound of here) {
        const { order, on } = bound;
        const named = lines.flatMap((line) => {
          const lineId = text(line.values[on.relation]);
          const typed = line.values[order.quantity];
          const quantity =
            typeof typed === 'string' &&
            /^\d{1,18}(?:\.\d{1,18})?$/u.test(typed)
              ? unitsDecimal(decimalUnits(typed))
              : null;
          return lineId !== null && (line.removed || quantity !== null)
            ? [{ line, lineId, ordered: line.removed ? null : quantity }]
            : [];
        });
        if (named.every(({ ordered }) => ordered === null)) continue;
        // What cannot be told in figures is asked by the write, in words.
        if (
          !(await mayRead(view, company, [
            ...hostReads(bound),
            ...orderReads(order),
            ...coverReads(view, bound),
            ...returnReads(bound),
            ...stockReads(bound),
          ]))
        )
          continue;
        const facts = await factsOf(
          view,
          company,
          storage,
          bound,
          bounds,
          { lineIds: [...new Set(named.map((n) => n.lineId))] },
          true,
        );
        const hosts = await hostsOf(view, company, storage, bound, [
          ...new Set(facts.map((fact) => fact.hostId)),
        ]);
        for (const fact of facts) {
          const host = hosts.get(fact.hostId);
          if (!host) continue;
          const form = named
            .filter(({ lineId }) => lineId === fact.id)
            .map(({ line, ordered }) => ({
              lineId: line.lineId,
              ordered,
              fits:
                misfitOf(
                  {
                    item: text(line.values[order.item]),
                    unit: order.unit && text(line.values[order.unit]),
                    place:
                      order.place &&
                      text(
                        (order.place.on === 'line' ? line.values : header)[
                          order.place.relation
                        ],
                      ),
                    two: here.some(
                      (other) =>
                        other !== bound &&
                        text(line.values[other.on.relation]) !== null,
                    ),
                  },
                  fact,
                ) === null,
            }));
          const { asks, steps } = orderedByForm(fact, form);
          const mine = new Set(form.map(({ lineId }) => lineId));
          // Named are the orders that go on bringing for it beside this form.
          const beside = fact.orders.filter(
            (o) => !mine.has(o.orderLineId) && comingOn(o) > 0n,
          );
          const elsewhere = beside.reduce((sum, o) => sum + comingOn(o), 0n);
          for (const step of steps)
            keys.push(
              extraKey(
                trustedContextForRequestRuntimeView(view).principalId,
                company,
                fact.id,
                step.needs,
                step.others,
                form[step.index]!.ordered!,
              ),
            );
          for (const { index, needs, others, extra } of asks)
            extras.push({
              record: host.name,
              ...(cancelled(view, storage, bound, host.state) && {
                cancelled: true as const,
              }),
              lineNumber: Number(fact.number),
              item: itemOf(fact),
              fromStock: fact.fromStock,
              needs: unitsDecimal(needs),
              held: fact.held,
              others: unitsDecimal(others),
              orders: [...new Set(beside.map((o) => o.order))],
              onThisOrder: others > elsewhere,
              quantity: form[index]!.ordered!,
              extra: unitsDecimal(extra),
            });
        }
      }
      return { extras, keys };
    },
    agree({ keys }: OrderLinesAsked): void {
      for (const key of keys) asked.remember(key);
    },
  };

  /** The order's lines that name a record's line, whichever type it is. */
  async function purposesOf(
    view: RequestRuntimeView,
    company: string,
    target: StorageTargetPayloadV1,
    bounds: readonly OrderedForBound[],
    orderId: string,
  ): Promise<OrderLinePurpose[]> {
    const { order } = bounds[0]!;
    const storage = new LineStockStorage(target);
    const line = storage.entity(order.lineEntityId);
    const ns = order.entityId.split(':')[0]!;
    const item = target.entities.find(
      (e) => e.entityId === `${ns}:entity.item`,
    )!;
    const itemColumn = (local: string) =>
      item.columns.find(
        (c) => c.canonicalFieldId === `${ns}:field.item_${local}`,
      )!.physicalName;
    const ofItem = (select: string) =>
      `(SELECT ${select} FROM north_star_module."${item.physicalTableName}" i WHERE i."${item.recordIdentity.column}" = ol.${storage.relation(line, order.item)})`;
    const links = bounds.map(
      (b, k) =>
        `ol.${storage.relation(line, b.on.relation)}::text AS l${String(k)}`,
    );
    const showItem = await mayRead(view, company, [getOf(`${ns}:entity.item`)]);
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<
        {
          id: string;
          number: string;
          item: string | null;
          stocked: string;
        } & Record<string, string | null>
      >(
        `SELECT ol.${storage.id(line)}::text AS id,
                ol.${storage.column(line, fieldOf(order.lineEntityId, 'line_number'))}::text AS number,
                ${showItem ? ofItem(`i."${itemColumn('name')}"::text`) : 'NULL::text'} AS item,
                coalesce(${ofItem(`i."${itemColumn('inventory_policy')}" = $3`)}, false)::text AS stocked,
                ${links.join(', ')}
           FROM ${storage.table(line)} ol
          WHERE ol.${storage.relation(line, order.parent)} = $1
            AND ol.${storage.company(line)} = $2::uuid
            AND ol.${storage.archived(line)} IS NULL`,
        [orderId, company, `${ns}:option.item_inventory_policy_stocked`],
      ),
    );
    const named = rows.flatMap((row) => {
      const to = bounds.flatMap((bound, k) => {
        const lineId = row[`l${String(k)}`];
        return lineId ? [{ bound, lineId }] : [];
      });
      return to.length ? [{ row, to }] : [];
    });
    const says = new Map<string, Pick<OrderLinePurpose, 'record' | 'says'>>();
    for (const { row, to } of named)
      if (to.length > 1)
        says.set(row.id, { record: null, says: { kind: 'two' } });
    for (const bound of bounds) {
      const mine = named.filter(
        ({ to }) => to.length === 1 && to[0]!.bound === bound,
      );
      if (!mine.length) continue;
      if (!(await mayRead(view, company, hostReads(bound)))) {
        for (const { row } of mine)
          says.set(row.id, { record: null, says: { kind: 'hidden' } });
        continue;
      }
      const full = await mayRead(view, company, [
        ...coverReads(view, bound),
        ...returnReads(bound),
        ...stockReads(bound),
      ]);
      const facts = await factsOf(
        view,
        company,
        target,
        bound,
        bounds,
        { lineIds: [...new Set(mine.map(({ to }) => to[0]!.lineId))] },
        full,
      );
      const byId = new Map(facts.map((fact) => [fact.id, fact]));
      const hosts = await hostsOf(view, company, target, bound, [
        ...new Set(facts.map((fact) => fact.hostId)),
      ]);
      for (const { row, to } of mine) {
        const fact = byId.get(to[0]!.lineId);
        const host = fact && hosts.get(fact.hostId);
        says.set(
          row.id,
          fact && host
            ? {
                record: {
                  entityId: bound.binding.host.entity,
                  recordId: host.recordId,
                  name: host.name,
                  lineNumber: Number(fact.number),
                },
                says: purposeOf(view, bound, fact, host, row.id, full),
              }
            : { record: null, says: { kind: 'hidden' } },
        );
      }
    }
    return named
      .map(({ row }) => ({
        lineId: row.id,
        lineNumber: Number(row.number),
        item: row.item,
        stocked: row.stocked === 'true',
        ...says.get(row.id)!,
      }))
      .sort((a, b) => a.lineNumber - b.lineNumber);
  }

  /** What becomes of the goods of one order line when they come. */
  function purposeOf(
    view: RequestRuntimeView,
    { binding, on }: OrderedForBound,
    fact: SupplyFact,
    host: HostFact,
    orderLineId: string,
    /** The person may read what the line still needs. */
    full: boolean,
  ): OrderLinePurpose['says'] {
    const mine = fact.orders.find((o) => o.orderLineId === orderLineId);
    // CANCELLED-ASKS-1: a cancelled or closed order brings nothing to anybody.
    if (mine?.status === 'closed') return { kind: 'done' };
    const over = fact.direct ? { direct: true as const } : {};
    if (host.archived || fact.archived)
      return { kind: 'over', state: null, ...over };
    // Goods for the customer are over only where their receipt refuses them.
    if (
      fact.direct
        ? cancelledStates(view.projections.operation.payload, binding).has(
            String(host.state),
          )
        : !on.arrivalStates.includes(String(host.state))
    )
      return {
        kind: 'over',
        ...over,
        state: stateLabel(
          view,
          hostStateField(view, binding) ?? '',
          host.state,
        ),
      };
    switch (mine?.misfit) {
      case 'item':
        return { kind: 'otherItem' };
      case 'unit':
        return { kind: 'otherUnit' };
      case 'place':
        return { kind: 'otherPlace' };
      case 'two':
        return { kind: 'two' };
    }
    const coming = mine ? comingOn(mine) : 0n;
    if (full && coming === 0n) return { kind: 'done' };
    if (!fact.fromStock)
      return full
        ? {
            kind: 'notStocked',
            needs: fact.owed,
            coming: unitsDecimal(coming + comingBeside(fact, orderLineId)),
          }
        : { kind: 'notStocked', needs: null, coming: null };
    if (fact.direct)
      return {
        kind: 'delivered',
        needs: full ? fact.owed : null,
        coming: full
          ? unitsDecimal(coming + comingBeside(fact, orderLineId))
          : null,
      };
    if (fact.followed) return { kind: 'followed' };
    if (fact.location === null) return { kind: 'noPlace' };
    if (!full) return { kind: 'upTo' };
    const needs = stillNeeded(fact);
    const others = comingBeside(fact, orderLineId);
    const { least, most } = heldOnArrival(needs, coming, others);
    if (least === coming) return { kind: 'waits' };
    if (least === most) return { kind: 'less', needs: unitsDecimal(most) };
    return {
      kind: 'shared',
      needs: unitsDecimal(needs),
      coming: unitsDecimal(coming + others),
      least: unitsDecimal(least),
      most: unitsDecimal(most),
    };
  }
}
