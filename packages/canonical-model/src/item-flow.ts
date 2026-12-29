import {
  DocumentPostingBinding,
  STOCK_RECEIVE_BINDING_VERSION,
  STOCK_SEND_BACK_BINDING_VERSION,
  STOCK_PRICED_RECEIVE_BINDING_VERSION,
} from './document-posting-schema.js';
import {
  ProgressLink,
  ProgressMeasure,
  ProgressOperation,
} from './progress-schema.js';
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

// An older reader can only follow an issue with a possible return.
export const RECEIVED_STOCK_SURFACE_READER = 114;

const listQuery = (entity: string) =>
  entity.replace(':entity.', ':query.') + '_list';

// Authored and normalized releases keep progress on the definition. In
// the operation catalog the same pair travels on the apply action. Never
// infer a receipt from a field label, the ready state or a submitted ID.
function receiptSettlementRead(
  catalog: unknown,
  ops: Row[],
  operationId: string,
  posting: unknown,
) {
  const parsed = DocumentPostingBinding.safeParse(posting);
  if (
    !parsed.success ||
    (parsed.data.bindingVersion !== STOCK_RECEIVE_BINDING_VERSION &&
      parsed.data.bindingVersion !== STOCK_PRICED_RECEIVE_BINDING_VERSION)
  )
    return null;
  const receipt = parsed.data;
  const slipEntityId = receipt.header.entity;
  const matches = new Map<
    string,
    {
      link: typeof ProgressLink._output;
      measure: typeof ProgressMeasure._output;
    }
  >();
  if (record(catalog) && Object.hasOwn(catalog, 'progressLinks')) {
    for (const row of rows(catalog, 'progressLinks')) {
      if (row.targetHeaderType !== slipEntityId) continue;
      const link = ProgressLink.safeParse(row);
      const measures = rows(catalog, 'progressMeasures').filter(
        (m) => m.id === row.measureId,
      );
      const measure = ProgressMeasure.safeParse(measures[0]);
      if (
        !link.success ||
        measures.length !== 1 ||
        !measure.success ||
        matches.has(link.data.id)
      )
        return null;
      matches.set(link.data.id, { link: link.data, measure: measure.data });
    }
  } else {
    for (const op of ops) {
      if (!record(op.progress) || op.progress.action !== 'apply') continue;
      const progress = ProgressOperation.safeParse(op.progress);
      if (!progress.success || progress.data.action !== 'apply') return null;
      for (const pair of progress.data.links) {
        if (pair.link.targetHeaderType === slipEntityId)
          matches.set(pair.link.id, pair);
      }
    }
  }
  const [pair] = matches.values();
  if (matches.size !== 1 || !pair) return null;
  const { link, measure } = pair;
  const match = link.referenceMatch;
  if (
    !match ||
    link.kind === 'reduce' ||
    measure.cap.kind !== 'storedField' ||
    measure.id !== link.measureId ||
    link.lineParentRelation !== receipt.lines.relation ||
    link.quantityField !== receipt.roles.quantity ||
    link.unitField !== receipt.roles.unit ||
    match.headerRelation !== receipt.roles.costObject ||
    match.targetReference !== receipt.roles.item
  )
    return null;
  const hostEntityId = lineHostOf(catalog, ops, measure);
  if (hostEntityId === null) return null;
  return Object.freeze({
    direction: 'supply' as const,
    operationId,
    hostEntityId,
    hostLineEntityId: measure.sourceLineType,
    hostParentRelationId: measure.sourceParentRelation,
    hostItemRelationId: match.sourceReference,
    hostQuantityFieldId: measure.cap.fieldId,
    lineQueryId: listQuery(link.targetLineType),
    lineEntityId: link.targetLineType,
    lineParentRelationId: link.lineParentRelation,
    lineOriginRelationId: link.sourceRelation,
    lineItemRelationId: match.targetReference,
    lineQuantityFieldId: link.quantityField,
    slipQueryId: listQuery(slipEntityId),
    slipEntityId,
    slipHostRelationId: match.headerRelation,
    slipStateFieldId: receipt.state.field,
    takenState: receipt.state.to,
    ...goodsBackRead(ops, operationId),
  });
}

/** The record type the counted lines belong to: a definition has their parent
 * link, the operation catalog has it on what writes those lines. Their ID does
 * not say it: lines called "Order lines" with an ID of their own
 * (`addLineTable.key`) end in `_lines` as well. Only when neither has the link
 * is it read from the usual `<type>_lines`. */
function lineHostOf(
  catalog: unknown,
  ops: readonly Row[],
  measure: typeof ProgressMeasure._output,
): string | null {
  const declared = rows(catalog, 'relations').find(
    (relation) => relation.relationId === measure.sourceParentRelation,
  );
  const host = declared && target(declared.targetEntity);
  if (host) return host;
  for (const op of ops)
    for (const input of rows(op.inputContract, 'relationInputs'))
      if (
        input.relationId === measure.sourceParentRelation &&
        typeof input.targetEntityId === 'string'
      )
        return input.targetEntityId;
  return measure.sourceLineType.endsWith('_lines')
    ? measure.sourceLineType.slice(0, -'_lines'.length)
    : null;
}

/** SUPPLIER-CREDIT-1: the return, and the goods taken in again, of an arrival. */
function goodsBackRead(
  ops: Row[],
  receiveOperation: string,
): { sentBack?: GoodsBackRead; takenBack?: GoodsBackRead } {
  const blocks = ops.flatMap((op) => {
    const parsed = DocumentPostingBinding.safeParse(op.documentPosting);
    return parsed.success &&
      parsed.data.bindingVersion === STOCK_SEND_BACK_BINDING_VERSION
      ? [{ operationId: String(op.operationId), block: parsed.data }]
      : [];
  });
  const tables = (block: (typeof blocks)[number]['block']): GoodsBackRead =>
    Object.freeze({
      queryId: listQuery(block.header.entity),
      entityId: block.header.entity,
      stateFieldId: block.state.field,
      postedState: block.state.to,
      lineQueryId: listQuery(block.lines.entity),
      lineEntityId: block.lines.entity,
      parentRelationId: block.lines.relation,
      originalLineRelationId: block.lines.originalLine,
      quantityFieldId: block.lines.quantity,
    });
  const sent = blocks.find(
    ({ block }) =>
      'receiveOperation' in block &&
      block.receiveOperation === receiveOperation,
  );
  if (!sent) return {};
  const again = blocks.find(
    ({ block }) =>
      'sendBackOperation' in block &&
      block.sendBackOperation === sent.operationId,
  );
  return {
    sentBack: tables(sent.block),
    ...(again ? { takenBack: tables(again.block) } : {}),
  };
}
export interface GoodsBackRead {
  readonly queryId: string;
  readonly entityId: string;
  readonly stateFieldId: string;
  readonly postedState: string;
  readonly lineQueryId: string;
  readonly lineEntityId: string;
  readonly parentRelationId: string;
  readonly originalLineRelationId: string;
  readonly quantityFieldId: string;
}

/** Resolve all stock reads from the released action, never from list input.
 * The generated slip has a single child table. Each list query and each
 * relation is checked against its actual entity again at the read boundary.
 */
export function stockSettlementRead(
  catalog: unknown,
  operationId: string,
): ReturnType<typeof readStockSettlement> {
  // DROP-SHIP-1: every write of a record asks this of the same released
  // catalog, which never changes: the answer is kept with a frozen one.
  if (
    typeof catalog !== 'object' ||
    catalog === null ||
    !Object.isFrozen(catalog)
  )
    return readStockSettlement(catalog, operationId);
  let known = settlementsByCatalog.get(catalog);
  if (!known) settlementsByCatalog.set(catalog, (known = new Map()));
  let found = known.get(operationId);
  if (found === undefined)
    known.set(operationId, (found = readStockSettlement(catalog, operationId)));
  return found;
}
const settlementsByCatalog = new WeakMap<
  object,
  Map<string, ReturnType<typeof readStockSettlement>>
>();

function readStockSettlement(catalog: unknown, operationId: string) {
  const ops = rows(catalog, 'operations').filter(
    (op) => op.lifecycle !== 'retired',
  );
  const activeOp = (id: string) => {
    const found = ops.filter((op) => op.operationId === id);
    return found.length === 1 ? found[0] : undefined;
  };
  const take = activeOp(operationId);
  if (take?.documentPosting !== undefined)
    return receiptSettlementRead(
      catalog,
      ops,
      operationId,
      take.documentPosting,
    );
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
  // RETURN-PART-1: a return with its own lines puts back what they state; one
  // without any (and every whole return, which has no such key) puts back all
  // that was still out.
  const { lines: backLines } = reversal;
  if (
    backLines !== undefined &&
    (!record(backLines) ||
      typeof backLines.entity !== 'string' ||
      typeof backLines.relation !== 'string' ||
      typeof backLines.originalLine !== 'string' ||
      typeof backLines.quantity !== 'string')
  )
    return null;
  const returnLine = record(backLines)
    ? Object.freeze({
        queryId: listQuery(String(backLines.entity)),
        entityId: String(backLines.entity),
        parentRelationId: String(backLines.relation),
        originalLineRelationId: String(backLines.originalLine),
        quantityFieldId: String(backLines.quantity),
        // RETURN-PART-2: of it, what is back and not owed again: the line
        // stays settled for that much.
        ...(back.sendAgain ? { closedFieldId: back.sendAgain.closed } : {}),
      })
    : undefined;
  return Object.freeze({
    direction: 'demand' as const,
    operationId,
    hostEntityId: host.entity,
    hostLineEntityId: host.lineEntity,
    hostParentRelationId: host.lines,
    hostItemRelationId: host.item,
    hostQuantityFieldId: host.quantity,
    lineQueryId: listQuery(lineEntityId),
    lineEntityId,
    lineParentRelationId,
    lineOriginRelationId: slip.hostLine,
    lineItemRelationId,
    lineQuantityFieldId,
    slipQueryId: listQuery(slipEntityId),
    slipEntityId,
    slipHostRelationId: slip.host,
    slipStateFieldId,
    takenState,
    returnQueryId: listQuery(returnEntityId),
    returnEntityId,
    returnSlipRelationId,
    returnHostRelationId: back.host,
    returnStateFieldId,
    returnedState,
    ...(returnLine ? { returnLine } : {}),
  });
}
export type StockSettlementRead = NonNullable<
  ReturnType<typeof stockSettlementRead>
>;
