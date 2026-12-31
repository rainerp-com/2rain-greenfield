/**
 * PART-FOR-JOB-1: what stands behind "ordered for a record", in set reads:
 * the records' lines with what each still needs, what is held for it, and
 * every order line that names it. One reading for the record's page, the
 * order's page and form, and the check when an order line is saved, so none of
 * them has a rule of its own. It decides no right: a page asks first whether
 * the person may read every list this is made of, and a write reads what it
 * must know and tells no figure.
 */
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  itemFlowsOf,
  stockSettlementRead,
} from '../../canonical-model/src/item-flow.js';
import {
  decimalUnits,
  lineStockPosition,
  unitsDecimal,
  type LineStockBinding,
} from '../../canonical-model/src/line-stock.js';
import {
  comingOn,
  orderedBeyond,
  type OrderedForLine,
} from '../../canonical-model/src/ordered-for.js';
import { askingStagesIn, firstStageOf } from './first-stage.js';
import {
  heldForLines,
  type HeldForLine,
  readLinesOf,
  slipLinesOf,
  type HoldLine,
} from './line-stock-hold.js';
import {
  cameOnOrderLineSql,
  frozenLineStockBindings,
  lineStockMachines,
  LineStockStorage,
} from './line-stock-guard.js';

type Row = Record<string, unknown>;

const fieldOf = (entityId: string, suffix: string) =>
  `${entityId.replace(':entity.', ':field.')}_${suffix}`;

/** The binding whose lines can be ordered for, with its link. */
export interface OrderedForBound {
  readonly operationId: string;
  readonly binding: LineStockBinding;
  readonly on: NonNullable<LineStockBinding['host']['orderedOn']>;
  readonly order: OrderShape;
}
/** An order type's lines, as its supply plan and its receipt state them. */
export interface OrderShape {
  readonly entityId: string;
  readonly lineEntityId: string;
  readonly parent: string;
  readonly item: string;
  readonly quantity: string;
  /** The line's own unit, where its design has one. */
  readonly unit: string | null;
  /** Where its goods are to come: the line's one place, else the order's. */
  readonly place: { readonly on: 'line' | 'header'; relation: string } | null;
  readonly stateField: string;
  readonly openStates: readonly string[];
  /** The states its form can still change it in. */
  readonly draftStates: readonly string[];
  /** The states no move leaves, or a cancelling move enters. */
  readonly endedStates: readonly string[];
  readonly receipt: ReturnType<typeof receiptOf>;
}

/** What is read of a release here: its operations and its pages. */
export interface ReleaseDesign {
  readonly projections: {
    readonly operation: { readonly payload: unknown };
    readonly surface: { readonly payload: unknown };
  };
}
const catalogOf = (view: ReleaseDesign) =>
  view.projections.operation.payload as {
    readonly operations?: readonly Row[];
  };
const surfacesOf = (view: ReleaseDesign) =>
  (view.projections.surface.payload as { readonly surfaces?: readonly Row[] })
    .surfaces ?? [];

function receiptOf(view: ReleaseDesign, lineEntityId: string) {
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

function endedStatesOf(
  view: ReleaseDesign,
  stateField: string,
  /** The stage an order starts in: taken back there, it is a draft again. */
  first: string | undefined,
) {
  const moves = (catalogOf(view).operations ?? []).flatMap((o) => {
    const e = o.effect as Row | undefined;
    return o.lifecycle !== 'retired' &&
      e?.kind === 'transitionStateEffect' &&
      e.stateFieldId === stateField
      ? [e]
      : [];
  });
  const left = new Set(moves.map((e) => e.fromStateId));
  return [
    ...new Set(
      moves
        .filter(
          (e) =>
            !left.has(e.toStateId) ||
            (e.cancels === true && e.toStateId !== first),
        )
        .map((e) => String(e.toStateId)),
    ),
  ];
}

function shapeOf(
  view: ReleaseDesign,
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
  const location = `${entityId.split(':')[0]!}:entity.location`;
  const placeOn = (source: string) => {
    const places = storage.relations.filter(
      (r) => r.sourceEntityId === source && r.targetEntityId === location,
    );
    return places.length === 1 ? places[0]!.relationId : undefined;
  };
  const [onLine, onHeader] = [placeOn(lineEntityId), placeOn(entityId)];
  const unit = fieldOf(lineEntityId, 'unit');
  return {
    entityId,
    lineEntityId,
    parent: flow.parentRelationId,
    item: flow.itemRelationId,
    quantity: flow.quantityFieldId,
    unit: storage.entities
      .find((e) => e.entityId === lineEntityId)
      ?.columns.some((c) => c.canonicalFieldId === unit)
      ? unit
      : null,
    place: onLine
      ? { on: 'line', relation: onLine }
      : onHeader
        ? { on: 'header', relation: onHeader }
        : null,
    stateField: flow.stateFieldId,
    openStates: askingStagesIn(
      view as Parameters<typeof askingStagesIn>[0],
      storage,
      entityId,
      flow.states,
    ),
    draftStates: surfacesOf(view).flatMap((surface) => {
      const editor = surface.documentEditor as Row | undefined;
      return surface.surfaceRole === 'form' &&
        editor?.stateFieldId === flow.stateFieldId
        ? ((editor.editableStateIds as string[] | undefined) ?? [])
        : [];
    }),
    endedStates: endedStatesOf(
      view,
      flow.stateFieldId,
      firstStageOf(
        storage.entities.find((e) => e.entityId === entityId),
        flow.stateFieldId,
      ),
    ),
    receipt: receiptOf(view, lineEntityId),
  };
}

/** Every "ordered for" link of the release. */
export function orderedForBounds(
  view: ReleaseDesign,
  storage: StorageTargetPayloadV1,
): OrderedForBound[] {
  return frozenLineStockBindings(catalogOf(view)).flatMap(
    ({ operationId, binding }) => {
      const on = binding.host.orderedOn;
      const order = on && shapeOf(view, storage, on.relation);
      return on && order ? [{ operationId, binding, on, order }] : [];
    },
  );
}

/** Whether this release lets anything be ordered for a record at all. */
export const mayOrderFor = (view: ReleaseDesign): boolean =>
  frozenLineStockBindings(catalogOf(view)).some(
    ({ binding }) => binding.host.orderedOn !== undefined,
  );

export interface OrderedForFact extends OrderedForLine {
  readonly orderLineId: string;
}
/** One line of a record as it stands now. */
export interface SupplyFact extends HoldLine {
  readonly needed: string;
  /** Its item is kept in stock, or some of it was taken from there. */
  readonly fromStock: boolean;
  /** Still to take, never below zero; of an item that is not kept in stock,
   * what no order has brought yet. */
  readonly owed: string;
  /** Null when it was not asked for. */
  readonly holds: readonly HeldForLine[] | null;
  readonly held: string;
  readonly orders: readonly OrderedForFact[];
}

const total = (holds: readonly { readonly quantity: string }[] | null) =>
  unitsDecimal(
    (holds ?? []).reduce((sum, h) => sum + decimalUnits(h.quantity), 0n),
  );

/** The lines of one record, or these lines, with everything that covers them. */
export async function supplyFacts(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  bound: OrderedForBound,
  bounds: readonly OrderedForBound[],
  scope: { readonly tenantId: string; readonly environmentId: string },
  company: string,
  of: Parameters<typeof readLinesOf>[5],
  /** Read what is held; a page asks the person's right first. */
  withHolds: boolean,
): Promise<SupplyFact[]> {
  const { operationId, binding } = bound;
  const storage = new LineStockStorage(target);
  const lines = await readLinesOf(
    client,
    target,
    storage,
    binding,
    company,
    of,
  );
  if (!lines.length) return [];
  const ids = lines.map((line) => line.id);
  const slips = await slipLinesOf(
    client,
    target,
    storage,
    catalog,
    operationId,
    binding,
    lineStockMachines(catalog, operationId, binding),
    [...new Set(lines.map((line) => line.hostId))],
    company,
  );
  const position = lineStockPosition(
    lines.map((l) => ({
      lineId: l.id,
      lineNumber: Number(l.number),
      itemId: l.item,
      stocked: l.stocked,
      direct: l.direct,
      quantity: l.quantity,
    })),
    slips.filter((s) => s.slipState === 'taken'),
  );
  const standing = new Map(position.lines.map((p) => [p.lineId, p]));
  const holds = withHolds
    ? await heldForLines(client, target, scope, company, ids)
    : null;
  const orders = await ordersOf(client, storage, bound, bounds, company, lines);
  return lines
    .map((line): SupplyFact => {
      const mine = holds ? (holds.get(line.id) ?? []) : null;
      const at = standing.get(line.id);
      const ordered = orders.get(line.id) ?? [];
      const needed = line.quantity ?? '0';
      const fromStock = line.stocked || (at !== undefined && at.out !== '0');
      return {
        ...line,
        needed,
        fromStock,
        owed: fromStock
          ? at?.status.kind === 'toTake' || at?.status.kind === 'toDeliver'
            ? at.status.quantity
            : '0'
          : line.item === null || line.inParts
            ? '0'
            : notYetCome(needed, ordered),
        holds: mine,
        held: total(mine),
        orders: ordered,
      };
    })
    .sort((a, b) => Number(a.number) - Number(b.number));
}

/** Nobody takes an item that is not kept in stock: what an order brought for
 * the line is there, the rest of its need is open. */
const notYetCome = (needed: string, orders: readonly OrderedForFact[]) => {
  const left = orders.reduce(
    (rest, o) => (o.misfit === null ? rest - decimalUnits(o.received) : rest),
    decimalUnits(needed),
  );
  return unitsDecimal(left > 0n ? left : 0n);
};

/** Why an order line can bring nothing for a record's line, or null. */
export function misfitOf(
  ordered: {
    readonly item: string | null;
    readonly unit: string | null;
    readonly place: string | null;
    /** It names a line of another record too. */
    readonly two: boolean;
  },
  line: HoldLine,
): OrderedForLine['misfit'] {
  if (ordered.two) return 'two';
  if (ordered.item !== line.item) return 'item';
  if (
    (ordered.unit !== null && ordered.unit !== line.baseUnit) ||
    (line.unit !== null && line.unit !== line.baseUnit)
  )
    return 'unit';
  // DROP-SHIP-1: what goes to the customer lies at no place of ours.
  return !line.direct &&
    ordered.place !== null &&
    line.location !== null &&
    ordered.place !== line.location
    ? 'place'
    : null;
}

/** Every live order line that names one of these lines, and what came on it. */
async function ordersOf(
  client: PoolClient,
  storage: LineStockStorage,
  { on, order }: OrderedForBound,
  bounds: readonly OrderedForBound[],
  company: string,
  lines: readonly HoldLine[],
): Promise<ReadonlyMap<string, OrderedForFact[]>> {
  const header = storage.entity(order.entityId);
  const line = storage.entity(order.lineEntityId);
  const values: unknown[] = [lines.map((l) => l.id), company];
  const came = order.receipt
    ? `trim_scale(${cameOnOrderLineSql(
        storage,
        order.receipt,
        `ol.${storage.id(line)}`,
        '$2::uuid',
        (value) => `$${String(values.push(value))}`,
      )})::text`
    : `'0'`;
  const others = bounds.flatMap((b) =>
    b.on.relation !== on.relation && b.order.lineEntityId === order.lineEntityId
      ? [`ol.${storage.relation(line, b.on.relation)} IS NOT NULL`]
      : [],
  );
  const place = order.place
    ? order.place.on === 'line'
      ? `ol.${storage.relation(line, order.place.relation)}::text`
      : `o.${storage.relation(header, order.place.relation)}::text`
    : 'NULL::text';
  const { rows } = await client.query<{
    order_line: string;
    line: string;
    order_id: string;
    name: string | null;
    state: string;
    expected: string | null;
    item: string | null;
    unit: string | null;
    place: string | null;
    two: boolean;
    ordered: string | null;
    received: string;
  }>(
    `SELECT ol.${storage.id(line)}::text AS order_line,
            ol.${storage.relation(line, on.relation)}::text AS line,
            o.${storage.id(header)}::text AS order_id,
            o.${storage.column(header, fieldOf(order.entityId, 'name'))}::text AS name,
            o.${storage.column(header, order.stateField)}::text AS state,
            ${on.expected === undefined ? 'NULL::text' : `o.${storage.column(header, on.expected)}::text`} AS expected,
            ol.${storage.relation(line, order.item)}::text AS item,
            ${order.unit === null ? 'NULL::text' : `ol.${storage.column(line, order.unit)}::text`} AS unit,
            ${place} AS place,
            ${others.length ? `(${others.join(' OR ')})` : 'false'} AS two,
            trim_scale(ol.${storage.column(line, order.quantity)})::text AS ordered,
            ${came} AS received
       FROM ${storage.table(line)} ol
       JOIN ${storage.table(header)} o
         ON o.${storage.id(header)} = ol.${storage.relation(line, order.parent)}
        AND o.${storage.company(header)} = ol.${storage.company(line)}
      WHERE ol.${storage.relation(line, on.relation)} = ANY($1::uuid[])
        AND ol.${storage.company(line)} = $2::uuid
        AND ol.${storage.archived(line)} IS NULL
        AND o.${storage.archived(header)} IS NULL
      ORDER BY name, order_id, ol.${storage.column(line, fieldOf(order.lineEntityId, 'line_number'))}`,
    values,
  );
  const byId = new Map(lines.map((l) => [l.id, l]));
  const found = new Map<string, OrderedForFact[]>();
  for (const row of rows) {
    const mine = byId.get(row.line)!;
    const misfit = misfitOf(row, mine);
    const orders = found.get(row.line) ?? [];
    found.set(row.line, orders);
    orders.push({
      orderLineId: row.order_line,
      orderId: row.order_id,
      order: row.name ?? 'Record',
      status: order.openStates.includes(row.state)
        ? 'open'
        : order.endedStates.includes(row.state)
          ? 'closed'
          : order.draftStates.includes(row.state)
            ? 'draft'
            : 'waiting',
      misfit,
      ordered: row.ordered ?? '0',
      received: row.received,
      expected: row.expected,
    });
  }
  return found;
}

/** What other order lines than `mine` still bring for this line. */
export const comingBeside = (
  fact: Pick<SupplyFact, 'orders'>,
  mine: string | null,
): bigint =>
  fact.orders.reduce(
    (sum, order) => (order.orderLineId === mine ? sum : sum + comingOn(order)),
    0n,
  );

/** What one stored order line brings beyond the need of the line it names,
 * when that line is covered already; null when it is not. */
export function storedBeyond(fact: SupplyFact, orderLineId: string) {
  const mine = fact.orders.find((o) => o.orderLineId === orderLineId);
  if (!mine || mine.misfit !== null || mine.status === 'closed') return null;
  return orderedBeyond(
    fact,
    mine.ordered,
    comingBeside(fact, orderLineId),
    mine.received,
  );
}
