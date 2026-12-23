/**
 * PART-FOR-JOB-1: what was ordered for the lines of a record, what an order's
 * lines are for, and the lines a new order for a record starts with. Records
 * are read through the signed-in person's own queries, so their grants,
 * company and withheld fields decide; what is held and free is read only for
 * somebody who may read both reservations and stock. A read that is refused or
 * incomplete makes the answer `withheld`; a figure is never guessed.
 *
 * It decides nothing: saving an order uses the person's own right to make one,
 * and what arrives is held by the receipt's posting, under its locks.
 */
import type { Pool } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { itemFlowsOf } from '../../canonical-model/src/item-flow.js';
import { stockSettlementRead } from '../../canonical-model/src/item-flow.js';
import {
  decimalUnits,
  unitsDecimal,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import {
  stillToOrder,
  type OfferedOrderLine,
  type OrderedForLine,
  type OrderLinePurpose,
  type OrderOffer,
  type OrderPurposes,
  type RecordSupply,
} from '../../canonical-model/src/ordered-for.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { arrivalStockFacts } from './line-stock-hold.js';
import { frozenLineStockBindings } from './line-stock-guard.js';
import {
  cell,
  exact,
  fieldOf,
  figuresOf,
  getOf,
  inBatches,
  linked,
  listsOf,
  queryOf,
  readable,
  unavailable,
} from './line-stock-position-read.js';
import { moduleRead } from './stock-numbers-read.js';

type Row = Record<string, unknown>;
type Queries = Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>;
interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
/** Drafts offered to add to, and the page of orders they are looked for in. */
const MAXIMUM_DRAFTS = 10;

/** The binding whose lines can be ordered for, with its link. */
type OrderedOn = NonNullable<LineStockBinding['host']['orderedOn']>;
interface Bound {
  readonly operationId: string;
  readonly binding: LineStockBinding;
  readonly on: OrderedOn;
  readonly order: OrderShape;
}
/** An order type's lines, as its supply plan and its receipt state them. */
interface OrderShape {
  readonly entityId: string;
  readonly lineEntityId: string;
  readonly parent: string;
  readonly item: string;
  readonly quantity: string;
  readonly stateField: string;
  readonly openStates: readonly string[];
  /** The states its form can still change it in. */
  readonly draftStates: readonly string[];
  readonly receipt: ReturnType<typeof receiptOf>;
}

const catalogOf = (view: RequestRuntimeView) =>
  view.projections.operation.payload as {
    readonly operations?: readonly Row[];
  };
const surfacesOf = (view: RequestRuntimeView) =>
  (view.projections.surface.payload as { readonly surfaces?: readonly Row[] })
    .surfaces ?? [];

function receiptOf(view: RequestRuntimeView, lineEntityId: string) {
  const catalog = catalogOf(view);
  const [found, ...more] = (catalog.operations ?? []).flatMap((o) => {
    if ((o.documentPosting as Row | undefined)?.effect !== 'receive') return [];
    const read = stockSettlementRead(catalog, String(o.operationId));
    return read?.direction === 'supply' &&
      read.hostLineEntityId === lineEntityId
      ? [read]
      : [];
  });
  return found && !more.length ? found : null;
}

function shapeOf(
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
  relationId: string,
): OrderShape | null {
  const relation = (id: string) =>
    storage.relations.find((r) => r.relationId === id);
  const lineEntityId = relation(relationId)?.sourceEntityId;
  if (!lineEntityId) return null;
  const flow = itemFlowsOf({ surfaces: surfacesOf(view) }).find(
    (f) =>
      f.direction === 'supply' &&
      relation(f.parentRelationId)?.sourceEntityId === lineEntityId,
  );
  const entityId = flow && relation(flow.parentRelationId)?.targetEntityId;
  if (!flow || !entityId) return null;
  return {
    entityId,
    lineEntityId,
    parent: flow.parentRelationId,
    item: flow.itemRelationId,
    quantity: flow.quantityFieldId,
    stateField: flow.stateFieldId,
    openStates: flow.states,
    draftStates: surfacesOf(view).flatMap((surface) => {
      const editor = surface.documentEditor as Row | undefined;
      return surface.surfaceRole === 'form' &&
        editor?.stateFieldId === flow.stateFieldId
        ? ((editor.editableStateIds as string[] | undefined) ?? [])
        : [];
    }),
    receipt: receiptOf(view, lineEntityId),
  };
}

/** Every "ordered for" link of the release. */
function boundOf(
  view: RequestRuntimeView,
  storage: StorageTargetPayloadV1,
): Bound[] {
  return frozenLineStockBindings(catalogOf(view)).flatMap(
    ({ operationId, binding }) => {
      const on = binding.host.orderedOn;
      const order = on && shapeOf(view, storage, on.relation);
      return on && order ? [{ operationId, binding, on, order }] : [];
    },
  );
}

/** Whether this release lets anything be ordered for a record at all. */
const mayOrderFor = (view: RequestRuntimeView): boolean =>
  frozenLineStockBindings(catalogOf(view)).some(
    ({ binding }) => binding.host.orderedOn !== undefined,
  );

/** A state's own words, from any form or page that shows the field. */
function stateLabel(
  view: RequestRuntimeView,
  fieldId: string,
  optionId: string | null,
): string | null {
  for (const surface of surfacesOf(view))
    for (const field of (surface.fields as readonly Row[] | undefined) ?? [])
      if (field.fieldId === fieldId)
        for (const option of (field.options as readonly Row[] | undefined) ??
          [])
          if (option.optionId === optionId) return String(option.label);
  return null;
}

/** One record by its own get, as this person; null when it is not theirs. */
async function recordOf(
  queries: Queries,
  view: RequestRuntimeView,
  company: string,
  { entityId, recordId }: RecordKey,
  /** Links to state with the record, as `relationLabels[...].recordId`. */
  links: readonly string[] = [],
): Promise<SemanticRecordDto | null> {
  const definition = registeredSemanticQueryFromPinnedView(
    view,
    getOf(entityId),
  );
  if (
    definition?.legalEntityScope?.cardinality !== 'exactlyOne' ||
    (await queries.previewEligibility(view, definition.queryId, company)) !==
      'eligible'
  )
    return null;
  const read = await queries.invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: definition.queryId,
    arguments: {
      recordId,
      includeArchived: true,
      ...(links.length && { relationTargets: [...links] }),
      [definition.legalEntityScope.operand.parameterId]: company,
    },
  });
  return read.records.find((row) => row.recordId === recordId) ?? null;
}

/** The machine's state field of a take's record, as its binding needs it. */
function hostStateField(
  view: RequestRuntimeView,
  binding: LineStockBinding,
): string | null {
  if (binding.host.takeIn) return binding.host.takeIn.field;
  for (const o of catalogOf(view).operations ?? []) {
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

export function orderedForRead(queries: Queries, pool: Pool) {
  const nameOf = (row: SemanticRecordDto) =>
    readable(row, fieldOf(row.entityId, 'name')) ?? 'Record';

  /** What each line of an order has received, by confirmed receipts. */
  const receivedOn = async (
    view: RequestRuntimeView,
    company: string,
    order: OrderShape,
    orderLineIds: readonly string[],
  ): Promise<ReadonlyMap<string, bigint>> => {
    const { receipt } = order;
    const sums = new Map<string, bigint>();
    if (!receipt) return sums;
    const ns = order.entityId.split(':')[0]!;
    const { rowsOf } = listsOf(queries, view, company, ns);
    const states = new Map<string, Promise<boolean>>();
    const arrived = (recordId: string) => {
      let known = states.get(recordId);
      if (!known) {
        known = recordOf(queries, view, company, {
          entityId: receipt.slipEntityId,
          recordId,
        }).then((row) =>
          row
            ? cell(row, receipt.slipStateFieldId) === receipt.takenState
            : unavailable(),
        );
        states.set(recordId, known);
      }
      return known;
    };
    await inBatches(orderLineIds, async (lineId) => {
      const rows = await rowsOf(
        receipt.lineEntityId,
        'referenceScope',
        receipt.lineOriginRelationId,
        lineId,
        [
          {
            relationId: receipt.lineParentRelationId,
            of: receipt.slipEntityId,
            fieldId: fieldOf(receipt.slipEntityId, 'name'),
          },
        ],
      );
      for (const row of rows) {
        const parent = linked(row, receipt.lineParentRelationId)?.recordId;
        if (!parent) return unavailable();
        if (await arrived(parent))
          sums.set(
            lineId,
            (sums.get(lineId) ?? 0n) +
              decimalUnits(
                exact(cell(row, receipt.lineQuantityFieldId)) ?? '0',
              ),
          );
      }
    });
    return sums;
  };

  /** Held and free, for somebody who may read both lists; else null. */
  const shelfOf = async (
    view: RequestRuntimeView,
    storage: StorageTargetPayloadV1,
    company: string,
    binding: LineStockBinding,
    hostId: string,
  ) => {
    const ns = binding.host.entity.split(':')[0]!;
    for (const local of ['reservation', 'posted_stock_balance'])
      if (
        (await queries.previewEligibility(
          view,
          queryOf(`${ns}:entity.${local}`),
          company,
        )) !== 'eligible'
      )
        return null;
    return moduleRead(pool, view, (client) =>
      arrivalStockFacts(
        client,
        storage,
        binding,
        { tenantId: view.tenantId, environmentId: view.environmentId },
        company,
        hostId,
      ),
    );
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
      .map((row) => ({ recordId: row.recordId, name: nameOf(row) }));
  };

  const supplyOf = async (
    view: RequestRuntimeView,
    company: string,
    storage: StorageTargetPayloadV1,
    { operationId, binding, on, order }: Bound,
    hostId: string,
  ) => {
    const ns = binding.host.entity.split(':')[0]!;
    const { rowsOf } = listsOf(queries, view, company, ns);
    const [figures, shelf] = await Promise.all([
      figuresOf(queries, view, company, hostId, operationId, binding),
      shelfOf(view, storage, company, binding, hostId),
    ]);
    const rowsByLine = await inBatches(figures.lines, async (line) => ({
      line,
      rows: await rowsOf(
        order.lineEntityId,
        'referenceScope',
        on.relation,
        line.lineId,
        [
          {
            relationId: order.parent,
            of: order.entityId,
            fieldId: fieldOf(order.entityId, 'name'),
          },
        ],
      ),
    }));
    const orderIds = [
      ...new Set(
        rowsByLine.flatMap(({ rows }) =>
          rows.map(
            (row) => linked(row, order.parent)?.recordId ?? unavailable(),
          ),
        ),
      ),
    ];
    const orders = new Map(
      await inBatches(orderIds, async (recordId) => {
        const row = await recordOf(queries, view, company, {
          entityId: order.entityId,
          recordId,
        });
        return [recordId, row ?? unavailable()] as const;
      }),
    );
    const received = await receivedOn(
      view,
      company,
      order,
      rowsByLine.flatMap(({ rows }) => rows.map((row) => row.recordId)),
    );
    const lines = rowsByLine.map(({ line, rows }) => ({
      lineId: line.lineId,
      lineNumber: line.lineNumber,
      item: line.item,
      unit: line.unit,
      owed: line.owed.startsWith('-') ? '0' : line.owed,
      held: shelf ? (shelf.lines.get(line.lineId)?.held ?? '0') : null,
      shelf: shelf?.lines.get(line.lineId)?.shelf ?? null,
      orders: rows.flatMap((row): OrderedForLine[] => {
        const header = orders.get(linked(row, order.parent)!.recordId!)!;
        if (header.archived) return [];
        const state = cell(header, order.stateField);
        return [
          {
            orderId: header.recordId,
            order: nameOf(header),
            status: order.openStates.includes(String(state))
              ? 'open'
              : order.draftStates.includes(String(state))
                ? 'draft'
                : 'closed',
            ordered: exact(cell(row, order.quantity)) ?? '0',
            received: unitsDecimal(received.get(row.recordId) ?? 0n),
            expected:
              on.expected === undefined ? null : readable(header, on.expected),
          },
        ];
      }),
    }));
    const toOrder = stillToOrder(
      lines.map((line) => ({ ...line, held: line.held ?? '0' })),
      shelf?.free ?? new Map(),
    );
    return {
      shelfRead: shelf !== null,
      lines: lines.map(({ shelf: _place, ...line }, k) => {
        void _place;
        return { ...line, toOrder: toOrder[k]! };
      }),
    };
  };

  /** Whether the record stands where something can be ordered for it. */
  const standsOpen = async (
    view: RequestRuntimeView,
    company: string,
    { binding, on }: Bound,
    recordId: string,
  ) => {
    const field = hostStateField(view, binding);
    const row = await recordOf(queries, view, company, {
      entityId: binding.host.entity,
      recordId,
    });
    return row &&
      field &&
      !row.archived &&
      on.arrivalStates.includes(String(cell(row, field)))
      ? row
      : null;
  };

  return {
    /** The record's own page; null when nothing can be ordered for it. */
    async forRecord(
      view: RequestRuntimeView,
      company: string,
      record: RecordKey,
    ): Promise<RecordSupply | null> {
      if (!mayOrderFor(view)) return null;
      const storage = await storageOf(pool, view);
      const bound = boundOf(view, storage).find(
        (b) => b.binding.host.entity === record.entityId,
      );
      if (!bound) return null;
      const orderEntityId = bound.order.entityId;
      try {
        const [supply, open] = await Promise.all([
          supplyOf(view, company, storage, bound, record.recordId),
          standsOpen(view, company, bound, record.recordId),
        ]);
        const offered =
          open !== null &&
          supply.lines.some((line) => line.toOrder !== '0') &&
          (await queries.previewEligibility(
            view,
            getOf(orderEntityId),
            company,
          )) === 'eligible';
        return {
          orderEntityId,
          status: 'ready',
          offered,
          ...supply,
          drafts: offered
            ? await draftsOf(view, company, bound.order).catch(() => [])
            : [],
        };
      } catch {
        return { orderEntityId, offered: false, status: 'withheld' };
      }
    },

    /** The lines a form for `orderEntityId` starts with for one record. */
    async offer(
      view: RequestRuntimeView,
      company: string,
      orderEntityId: string,
      record: RecordKey,
    ): Promise<OrderOffer | null> {
      if (!mayOrderFor(view)) return null;
      const storage = await storageOf(pool, view);
      const bound = boundOf(view, storage).find(
        (b) =>
          b.binding.host.entity === record.entityId &&
          b.order.entityId === orderEntityId,
      );
      const host =
        bound && (await standsOpen(view, company, bound, record.recordId));
      if (!bound || !host) return null;
      const supply = await supplyOf(
        view,
        company,
        storage,
        bound,
        record.recordId,
      );
      const { order, on, binding } = bound;
      const ns = binding.host.entity.split(':')[0]!;
      const { rowsOf } = listsOf(queries, view, company, ns);
      const own = new Map(
        (
          await rowsOf(
            binding.host.lineEntity,
            'parentScope',
            binding.host.lines,
            record.recordId,
            [
              {
                relationId: binding.host.item,
                of: `${ns}:entity.item`,
                fieldId: `${ns}:field.item_name`,
              },
            ],
          )
        ).map((row) => [row.recordId, row]),
      );
      const name = nameOf(host);
      const lines = supply.lines.flatMap((line): OfferedOrderLine[] => {
        const item = own.get(line.lineId)
          ? linked(own.get(line.lineId)!, binding.host.item)?.recordId
          : null;
        if (line.toOrder === '0' || !item) return [];
        return [
          {
            lineNumber: line.lineNumber,
            quantity: line.toOrder,
            values: {
              [order.item]: item,
              [order.quantity]: line.toOrder,
              [on.relation]: line.lineId,
              [fieldOf(order.lineEntityId, 'description')]:
                `${line.item ?? 'Item'} for ${name}`.slice(0, 200),
              ...(line.unit && {
                [fieldOf(order.lineEntityId, 'unit')]: line.unit,
              }),
            },
          },
        ];
      });
      const places = storage.relations.filter(
        (r) =>
          r.sourceEntityId === order.entityId &&
          r.targetEntityId === `${ns}:entity.location`,
      );
      const place =
        binding.host.location.on === 'header'
          ? await placeOf(view, storage, company, binding, record.recordId)
          : null;
      return {
        record: name,
        lines,
        header:
          places.length === 1 && place
            ? { [places[0]!.relationId]: place }
            : {},
      };
    },

    /** The order's own page; null when its lines can be for nothing. */
    async forOrder(
      view: RequestRuntimeView,
      company: string,
      record: RecordKey,
    ): Promise<OrderPurposes | null> {
      if (!mayOrderFor(view)) return null;
      const storage = await storageOf(pool, view);
      const bounds = boundOf(view, storage).filter(
        (b) => b.order.entityId === record.entityId,
      );
      if (!bounds.length) return null;
      try {
        return {
          status: 'ready',
          lines: await purposesOf(view, company, bounds, record.recordId),
        };
      } catch {
        return { status: 'withheld' };
      }
    },
  };

  /** The place a record's lines are taken from, when the record names it. */
  async function placeOf(
    view: RequestRuntimeView,
    storage: StorageTargetPayloadV1,
    company: string,
    binding: LineStockBinding,
    hostId: string,
  ): Promise<string | null> {
    const facts = await shelfOf(view, storage, company, binding, hostId);
    const shelves = [...(facts?.lines.values() ?? [])].flatMap(({ shelf }) =>
      shelf ? [shelf.split('\u001f')[1]!] : [],
    );
    return new Set(shelves).size === 1 ? shelves[0]! : null;
  }

  async function purposesOf(
    view: RequestRuntimeView,
    company: string,
    bounds: readonly Bound[],
    orderId: string,
  ): Promise<OrderLinePurpose[]> {
    const { order } = bounds[0]!;
    const ns = order.entityId.split(':')[0]!;
    const { rowsOf } = listsOf(queries, view, company, ns);
    const rows = await rowsOf(
      order.lineEntityId,
      'parentScope',
      order.parent,
      orderId,
      [
        {
          relationId: order.item,
          of: `${ns}:entity.item`,
          fieldId: `${ns}:field.item_name`,
        },
        ...bounds.map(({ binding, on }) => ({
          relationId: on.relation,
          of: binding.host.lineEntity,
          fieldId: fieldOf(binding.host.lineEntity, 'line_number'),
        })),
      ],
    );
    const found = await inBatches(rows, async (row) => {
      const named = bounds.flatMap((bound) => {
        const lineId = linked(row, bound.on.relation)?.recordId;
        return lineId ? [{ bound, lineId }] : [];
      });
      const [first] = named;
      if (!first) return [];
      const base = {
        lineId: row.recordId,
        lineNumber: Number(
          cell(row, fieldOf(order.lineEntityId, 'line_number')),
        ),
        item: linked(row, order.item)?.label ?? null,
      };
      if (named.length > 1)
        return [{ ...base, record: null, says: { kind: 'two' as const } }];
      return [
        await purposeOf(view, company, first.bound, first.lineId, row, base),
      ];
    });
    return found.flat().sort((a, b) => a.lineNumber - b.lineNumber);
  }

  async function purposeOf(
    view: RequestRuntimeView,
    company: string,
    { binding, on, order }: Bound,
    lineId: string,
    row: SemanticRecordDto,
    base: Pick<OrderLinePurpose, 'lineId' | 'lineNumber' | 'item'>,
  ): Promise<OrderLinePurpose> {
    const hidden = { ...base, record: null, says: { kind: 'hidden' as const } };
    const { host } = binding;
    const line = await recordOf(
      queries,
      view,
      company,
      { entityId: host.lineEntity, recordId: lineId },
      [host.lines, host.item],
    );
    const hostId = line && linked(line, host.lines)?.recordId;
    const record =
      hostId &&
      (await recordOf(queries, view, company, {
        entityId: host.entity,
        recordId: hostId,
      }));
    const field = hostStateField(view, binding);
    if (!line || !record || !field) return hidden;
    const said = {
      ...base,
      record: {
        entityId: host.entity,
        recordId: record.recordId,
        name: nameOf(record),
        lineNumber: Number(cell(line, fieldOf(host.lineEntity, 'line_number'))),
      },
    };
    const state = cell(record, field);
    if (record.archived || line.archived)
      return { ...said, says: { kind: 'over', state: null } };
    if (!on.arrivalStates.includes(String(state)))
      return {
        ...said,
        says: { kind: 'over', state: stateLabel(view, field, state) },
      };
    if (linked(line, host.item)?.recordId !== linked(row, order.item)?.recordId)
      return { ...said, says: { kind: 'otherItem' } };
    const needs = exact(cell(line, host.quantity)) ?? '0';
    return {
      ...said,
      says:
        decimalUnits(needs) <
        decimalUnits(exact(cell(row, order.quantity)) ?? '0')
          ? { kind: 'less', needs }
          : { kind: 'waits' },
    };
  }
}
