import { LineStockBinding } from './line-stock.js';
/**
 * BOM-5 ITEM-FLOW (`docs/design-notes/BOM-PLANNING.md` §5, amendments 13, 14,
 * 20, 24): "Lines count toward stock planning". The open remainder of a line
 * of a record type built in Customize -- its item, its quantity less what it
 * records as done -- counts as demand (Committed) or supply (On order) of
 * that item in its company while its record is in declared states.
 *
 * Nothing is stored for a flow but the figures themselves: apply adds one
 * figure sum per flow to Stock by item and the Buying worklist, and Committed
 * and On order totals over them. `itemFlowsOf` reads the flows back from those
 * figures, so the planner (BOM-6b) and production (INV-VALUATION P9) read
 * flows through this one function and never a second copy of them.
 */

/**
 * Reader rung 112 (surface family). A List figure that matches its rows
 * through a link, or subtracts a settled number of the row's own, is read
 * wrong by an older reader -- a tenant line's demand dropped, or counted
 * whole after it was done -- so a release declaring one is refused below it.
 */
export const ITEM_FLOW_SURFACE_READER = 112;

/** At most four flows reach the stock Lists (design §5.2, figure caps). */
export const ITEM_FLOW_LIMIT = 4;

/** The two first-party Lists a flow extends, by local id (REPLENISHMENT). */
export const ITEM_FLOW_LISTS = Object.freeze([
  'item_stock_list',
  'item_buying_list',
] as const);
export type ItemFlowList = (typeof ITEM_FLOW_LISTS)[number];

/** The figure ids a flow and its totals take on one List. */
export function itemFlowFigureIds(namespace: string, list: ItemFlowList) {
  const figure = (local: string) => `${namespace}:list_figure.${list}_${local}`;
  return Object.freeze({
    flow: (slug: string) => figure(`flow_${slug}`),
    flowPrefix: figure('flow_'),
    committed: figure('committed'),
    onOrder: figure('on_order'),
    incoming: figure('incoming'),
    openDemand: figure('open_demand'),
    usable: figure('usable'),
    projected: figure('projected'),
  });
}

/** One declared flow, as the Buying worklist's figures carry it. */
export interface ItemFlowRead {
  readonly figureId: string;
  readonly direction: 'demand' | 'supply';
  /** The lines' list query, their link to Item and their quantity. */
  readonly lineQueryId: string;
  readonly itemRelationId: string;
  readonly quantityFieldId: string;
  /** A number of the line's own that is already done; absent: nothing. */
  readonly settledFieldId?: string;
  readonly settledStockOperationId?: string;
  /** The lines' parent relation, the record's list query and its states. */
  readonly parentRelationId: string;
  readonly recordQueryId: string;
  readonly stateFieldId: string;
  readonly states: readonly string[];
}

type Row = Record<string, unknown>;
const record = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const rows = (value: unknown, key: string): Row[] =>
  record(value) && Array.isArray(value[key]) ? value[key].filter(record) : [];
const target = (value: unknown): string =>
  record(value) && typeof value.targetId === 'string' ? value.targetId : '';

/**
 * Every flow of a release (authored or compiled definition), in declaration
 * order, read from the Buying worklist: a flow sum is demand when Committed
 * adds it and supply when On order does. The one reader of flows (amendment
 * 20): a later block that adds demand or supply of its own extends this
 * function, so nothing counts one record twice.
 */
export function itemFlowsOf(application: unknown): readonly ItemFlowRead[] {
  const surfaces = rows(application, 'surfaces');
  const buying = surfaces.find((surface) =>
    String(surface.surfaceId).endsWith(':surface.item_buying_list'),
  );
  if (!buying || !record(buying.list) || !record(buying.list.figures))
    return [];
  const namespace = String(buying.surfaceId).split(':')[0]!;
  const ids = itemFlowFigureIds(namespace, 'item_buying_list');
  const figures = buying.list.figures;
  const totals = rows(figures, 'totals');
  const adds = (figureId: string) =>
    new Set(
      rows(totals.find((total) => total.figureId === figureId) ?? {}, 'plus')
        .map((operand) => operand.figure)
        .filter((value): value is string => typeof value === 'string'),
    );
  const committed = adds(ids.committed);
  const onOrder = adds(ids.onOrder);
  return Object.freeze(
    rows(figures, 'sums').flatMap((sum): ItemFlowRead[] => {
      const figureId = String(sum.figureId);
      if (!figureId.startsWith(ids.flowPrefix)) return [];
      const direction = committed.has(figureId)
        ? 'demand'
        : onOrder.has(figureId)
          ? 'supply'
          : null;
      const sumRows = record(sum.rows) ? sum.rows : {};
      const within = record(sum.within) ? sum.within : {};
      if (direction === null) return [];
      return [
        Object.freeze({
          figureId,
          direction,
          lineQueryId: target(sumRows.query),
          itemRelationId: String(sumRows.match),
          quantityFieldId: String(sumRows.quantity),
          ...(typeof sum.settled === 'string'
            ? { settledFieldId: sum.settled }
            : {}),
          ...(typeof sum.settledStock === 'string'
            ? { settledStockOperationId: sum.settledStock }
            : {}),
          parentRelationId: String(within.relation),
          recordQueryId: target(within.query),
          stateFieldId: String(within.field),
          states: Object.freeze(
            (Array.isArray(within.values) ? within.values : []).map(String),
          ),
        }),
      ];
    }),
  );
}

// Surface readers below this rung cannot deduct a confirmed movement.
export const SETTLED_STOCK_SURFACE_READER = 113;

/** Resolve all stock reads from the released action, never from list input.
 * The generated slip has a single child table. Each list query and each
 * relation is checked against its actual entity again at the read boundary.
 */
export function stockSettlementRead(catalog: unknown, operationId: string) {
  const ops = rows(catalog, 'operations').filter(
    (op) => op.lifecycle !== 'retired',
  );
  const activeOp = (id: string) => {
    const found = ops.filter((op) => op.operationId === id);
    return found.length === 1 ? found[0] : undefined;
  };
  const take = activeOp(operationId);
  const parsed = LineStockBinding.safeParse(take?.lineStock);
  if (!parsed.success) return null;
  const { host, slip, return: back } = parsed.data;
  const issue = activeOp(slip.issueOperation)?.documentPosting;
  const reversal = activeOp(back.returnOperation)?.documentPosting;
  if (
    !record(issue) ||
    !record(reversal) ||
    issue.effect !== 'issue' ||
    reversal.effect !== 'return' ||
    reversal.issueOperation !== slip.issueOperation ||
    !record(issue.header) ||
    !record(issue.lines) ||
    !record(issue.state) ||
    !record(issue.roles) ||
    !record(reversal.header) ||
    !record(reversal.state) ||
    !record(reversal.roles) ||
    issue.roles.costObject !== slip.host
  )
    return null;
  const { entity: slipEntityId } = issue.header;
  const { entity: returnEntityId } = reversal.header;
  const { relation: lineParentRelationId } = issue.lines;
  const { quantity: lineQuantityFieldId, item: lineItemRelationId } =
    issue.roles;
  const { field: slipStateFieldId, to: takenState } = issue.state;
  const { field: returnStateFieldId, to: returnedState } = reversal.state;
  const returnSlipRelationId = reversal.roles.originalIssue;
  if (
    typeof slipEntityId !== 'string' ||
    typeof returnEntityId !== 'string' ||
    typeof lineParentRelationId !== 'string' ||
    typeof lineQuantityFieldId !== 'string' ||
    typeof lineItemRelationId !== 'string' ||
    typeof slipStateFieldId !== 'string' ||
    typeof takenState !== 'string' ||
    typeof returnStateFieldId !== 'string' ||
    typeof returnedState !== 'string' ||
    typeof returnSlipRelationId !== 'string'
  )
    return null;
  const lineEntityId = slipEntityId + '_lines';
  const query = (entity: string) =>
    entity.replace(':entity.', ':query.') + '_list';
  return Object.freeze({
    operationId,
    hostEntityId: host.entity,
    hostLineEntityId: host.lineEntity,
    hostParentRelationId: host.lines,
    hostItemRelationId: host.item,
    hostQuantityFieldId: host.quantity,
    lineQueryId: query(lineEntityId),
    lineEntityId,
    lineParentRelationId,
    lineOriginRelationId: slip.hostLine,
    lineItemRelationId,
    lineQuantityFieldId,
    slipQueryId: query(slipEntityId),
    slipEntityId,
    slipHostRelationId: slip.host,
    slipStateFieldId,
    takenState,
    returnQueryId: query(returnEntityId),
    returnEntityId,
    returnSlipRelationId,
    returnHostRelationId: back.host,
    returnStateFieldId,
    returnedState,
  });
}
export type StockSettlementRead = NonNullable<
  ReturnType<typeof stockSettlementRead>
>;
