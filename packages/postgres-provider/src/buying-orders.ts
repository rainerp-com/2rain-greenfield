/**
 * BUY-FROM-LIST-1: what the page "Order from this list" reads beside the
 * Buying worklist's own figures, and the one press that makes the orders.
 *
 * It reads with the signed-in person's own rights: who may not read the orders
 * and their lines is shown and offered nothing, for what stands on a draft
 * would be missing without a word. Prices come through that person's own read
 * of the order line, so a price kept from them stays kept.
 *
 * The press makes every order through its record type's own create, line by
 * line, each asked of the person's rights, in ONE transaction: all or none.
 * First it takes one key for each item, in one order, and reads the item's open
 * order lines again under it. When they are not the ones the person read, it
 * makes nothing and says so. That is what holds "never ordered twice": the
 * second of two people waits for the first and then sees the first one's draft.
 */
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  buyingOrdersOf,
  exactDecimal,
  exactUnits,
  inOwnUnit,
  orderLineAmount,
  type AnsweredPrice,
  type AskedPrice,
  type BuyingFacts,
  type BuyingOrders,
  type BuyingPress,
  type BuyingRead,
  type CountedLine,
  type OrderedLine,
  type OrderToMake,
  type PastSupplier,
} from '../../canonical-model/src/buying-orders.js';
import {
  besideSizes,
  countsNeed,
  neededOnOf,
} from '../../canonical-model/src/enough.js';
import { stockSettlementRead } from '../../canonical-model/src/item-flow.js';
import {
  offerFields,
  startingValues,
  type StartingPrices,
} from '../../canonical-model/src/starting-value-schema.js';
import type {
  MadePlanRead,
  WorkToMake,
} from '../../canonical-model/src/made-plan.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import { askingStagesIn } from './first-stage.js';
import { stagesOf, type FlowStages } from './flow-stages.js';
import { lastPaidPrice } from './last-paid-price.js';
import { findStartingPrice, startingPriceOf } from './starting-prices.js';
import { readCompanyCivilDays } from './company-civil-days.js';
import { cameOnOrderLineSql, LineStockStorage } from './line-stock-guard.js';
import {
  fieldOf,
  getOf,
  inBatches,
  queryOf,
  readable,
} from './line-stock-position-read.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { readEnough, type EnoughRead } from './enough-read.js';
import {
  eatenFields,
  eatenTypes,
  expectedNumbersIn,
  mayReadWhole,
  readExpected,
  readReal,
  runningTime,
  thingsOf,
} from './expected-read.js';
import type { ExpectedOfItem } from '../../canonical-model/src/expected-need.js';
import {
  makingMarks,
  makingOf,
  makingShape,
  readMadePlan,
  readPromised,
  type MakingShape,
} from './made-plan-read.js';
import {
  withRecordWrite,
  withConfirmedStepRequest,
  writeTogether,
} from './record-writer-transaction.js';
import { withTrustedRequestRead } from './request-context.js';
import { moduleRead } from './stock-numbers-read.js';
import { unitCode, unitFactors, type UnitFactor } from './unit-factors-read.js';

class ItemsChanged extends Error {
  constructor(readonly itemIds: readonly string[]) {
    super('the open orders of an item changed');
  }
}
class OrderNotMade extends Error {
  readonly code = 'SEMANTIC_OPERATION_INPUT_INVALID' as const;
}

interface Shape extends BuyingOrders, FlowStages {
  readonly entityId: string;
  readonly lineEntityId: string;
  /** The posting that brings what is on order, where one does. */
  readonly came: Parameters<typeof cameOnOrderLineSql>[1] | null;
}

function shapeOf(
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
): Shape | null {
  const into = buyingOrdersOf(view.projections.surface.payload);
  const parent =
    into &&
    target.relations.find((r) => r.relationId === into.flow.parentRelationId);
  if (!into || !parent) return null;
  const { flow } = into;
  const stages = stagesOf(view, {
    ...flow,
    states: askingStagesIn(view, target, parent.targetEntityId, flow.states),
  });
  const came =
    flow.settledStockOperationId === undefined
      ? null
      : stockSettlementRead(
          view.projections.operation.payload,
          flow.settledStockOperationId,
        );
  return {
    ...into,
    entityId: parent.targetEntityId,
    lineEntityId: parent.sourceEntityId,
    ...stages,
    came: came?.direction === 'supply' ? came : null,
  };
}

/** Lines of a whole company read at once. More are never left out in silence. */
const MOST_LINES = 20_000;
/** BUY-ENOUGH-1: a line, or a record that makes something, whose quantity is
 * below the smallest order or no whole number of packs. */
export interface BesideLine {
  readonly rowId: string;
  readonly entityId: string;
  readonly recordId: string;
  readonly record: string;
  readonly itemId: string;
  readonly item: string;
  readonly unit: string;
  readonly quantity: string;
  readonly smallest: string | null;
  readonly pack: string | null;
  readonly said: string;
}

/** The expected numbers of what this list orders, or null. */
const expectedOf = (
  view: RequestRuntimeView,
  target: StorageTargetPayloadV1,
  shape: Shape,
) =>
  expectedNumbersIn(view, target).find(
    ({ thingEntityId }) =>
      thingEntityId === storedTarget(target, shape.flow.itemRelationId),
  ) ?? null;
/** A plan by name, with what is expected if it comes true. */
export interface TriedPlan {
  readonly planId: string;
  readonly entityId: string;
  readonly name: string;
  readonly expected: ReadonlyMap<string, ExpectedOfItem>;
}
const storedTarget = (target: StorageTargetPayloadV1, relationId: string) =>
  target.relations.find((r) => r.relationId === relationId)!.targetEntityId;

/** Whether this field or link stands on the lines, and not on the order. */
const onTheLine = (
  target: StorageTargetPayloadV1,
  shape: Shape,
  id: string | undefined,
) =>
  id !== undefined &&
  (target.relations.find((r) => r.relationId === id)?.sourceEntityId ??
    (target.entities
      .find((e) => e.entityId === shape.lineEntityId)
      ?.columns.some((c) => c.canonicalFieldId === id)
      ? shape.lineEntityId
      : shape.entityId)) === shape.lineEntityId;

interface OrderLine {
  readonly item: string;
  readonly line: string;
  readonly order_id: string;
  readonly name: string | null;
  readonly state: string;
  readonly supplier: string | null;
  readonly currency: string | null;
  readonly place: string | null;
  readonly unit: string | null;
  readonly quantity: string | null;
  /** What came of it already, in the line's unit; 0 where nothing counts it. */
  readonly came: string;
  /** BUY-ENOUGH-1: when it is expected, where the design has such a date. */
  readonly day: string | null;
}

/** Every live line of these items on this kind of order, in one company; or,
 * of all other items, the open lines in another unit than the item's own. */
async function linesOf(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  shape: Shape,
  company: string,
  /** Null: of every item. */
  itemIds: readonly string[] | null,
  /** The item's table and its own unit: ask for the other items. */
  others?: { readonly table: string; readonly unit: string },
): Promise<OrderLine[]> {
  const storage = new LineStockStorage(target);
  const header = storage.entity(shape.entityId);
  const line = storage.entity(shape.lineEntityId);
  const place = target.relations.find((r) => r.relationId === shape.place);
  const { settledFieldId, stateFieldId } = shape.flow;
  const dated = [
    { alias: 'ol', of: line },
    { alias: 'o', of: header },
  ].find(({ of }) =>
    of.columns.some((c) => c.canonicalFieldId === shape.expected),
  );
  const state = `o.${storage.column(header, stateFieldId)}::text`;
  // What arrived is on the shelf in whatever stage its order is now: one that
  // was sent back to draft still brings only the rest.
  const counting = others ? shape.open : [...shape.before, ...shape.open];
  const values: unknown[] = [company, itemIds, [...counting]];
  // `cameOnOrderLineSql` has an `l` of its own: this line is `ol`.
  const came = settledFieldId
    ? `greatest(coalesce(ol.${storage.column(line, settledFieldId)}, 0), 0)`
    : shape.came
      ? cameOnOrderLineSql(
          storage,
          shape.came,
          `ol.${storage.id(line)}`,
          '$1::uuid',
          (value) => `$${String(values.push(value))}`,
        )
      : '0';
  const unit = shape.unit && `ol.${storage.column(line, shape.unit)}`;
  const { rows } = await client.query<OrderLine>(
    `SELECT ol.${storage.relation(line, shape.flow.itemRelationId)}::text AS item,
            ol.${storage.id(line)}::text AS line,
            o.${storage.id(header)}::text AS order_id,
            o.${storage.column(header, shape.name)}::text AS name,
            ${state} AS state,
            o.${storage.relation(header, shape.supplier)}::text AS supplier,
            ${shape.currency ? `o.${storage.column(header, shape.currency)}::text` : 'NULL::text'} AS currency,
            ${
              place
                ? place.sourceEntityId === shape.entityId
                  ? `o.${storage.relation(header, place.relationId)}::text`
                  : `ol.${storage.relation(line, place.relationId)}::text`
                : 'NULL::text'
            } AS place,
            ${unit ? `nullif(trim(${unit}::text), '')` : 'NULL::text'} AS unit,
            trim_scale(ol.${storage.column(line, shape.flow.quantityFieldId)})::text AS quantity,
            ${dated ? `${dated.alias}.${storage.column(dated.of, shape.expected!)}::text` : 'NULL::text'} AS day,
            CASE WHEN ${state} = ANY($3::text[]) THEN trim_scale(${came})::text ELSE '0' END AS came
       FROM ${storage.table(line)} ol
       JOIN ${storage.table(header)} o
         ON o.tenant_id = ol.tenant_id AND o.environment_id = ol.environment_id
        AND o.${storage.company(header)} = ol.${storage.company(line)}
        AND o.${storage.id(header)} = ol.${storage.relation(line, shape.flow.parentRelationId)}
      WHERE ol.tenant_id = north_star_internal.trusted_tenant_id()
        AND ol.environment_id = north_star_internal.trusted_environment_id()
        AND ol.${storage.company(line)} = $1::uuid
        AND ${others ? 'NOT ' : ''}($2::uuid[] IS NULL OR ol.${storage.relation(line, shape.flow.itemRelationId)} = ANY($2::uuid[]))
        AND ol.${storage.archived(line)} IS NULL
        AND o.${storage.archived(header)} IS NULL
        ${
          others
            ? `AND nullif(trim(${unit ?? 'NULL'}::text), '') IS NOT NULL AND ${state} = ANY($3::text[])
        AND lower(trim(${unit ?? 'NULL'}::text)) IS DISTINCT FROM (
              SELECT lower(trim(i.${others.unit})) FROM ${others.table} i
               WHERE i.tenant_id = ol.tenant_id AND i.environment_id = ol.environment_id
                 AND i.record_id = ol.${storage.relation(line, shape.flow.itemRelationId)})`
            : ''
        }
      ORDER BY line${itemIds === null ? ` LIMIT ${String(MOST_LINES + 1)}` : ''}`,
    values,
  );
  return rows;
}

/** One word for the open lines of an item, whoever ordered them. */
function markOf(shape: Shape, lines: readonly OrderLine[]): string {
  return createHash('sha256')
    .update(
      JSON.stringify(
        lines
          .filter((l) => shape.before.has(l.state) || shape.open.has(l.state))
          .map((l) => [l.line, l.quantity, l.came, l.unit, l.state]),
      ),
    )
    .digest('hex')
    .slice(0, 32);
}
const byItem = (lines: readonly OrderLine[], itemId: string) =>
  lines.filter((l) => l.item === itemId);

const ZERO = '0';
const rest = (l: OrderLine) => {
  const left = exactUnits(l.quantity ?? ZERO) - exactUnits(l.came);
  return exactDecimal(left > 0n ? left : 0n);
};
const total = (quantities: readonly string[]) =>
  exactDecimal(quantities.reduce((sum, one) => sum + exactUnits(one), 0n));

/** What stands on drafts and on order of one item, in its own unit `own`. */
function countedLines(
  shape: Shape,
  lines: readonly OrderLine[],
  own: string,
  factorOf: (unit: string) => UnitFactor | null,
) {
  const drafts: CountedLine[] = [];
  const openInOther: CountedLine[] = [];
  const uncounted: OrderedLine[] = [];
  for (const l of lines) {
    const draft = shape.before.has(l.state);
    if (!draft && !shape.open.has(l.state)) continue;
    const unit =
      l.unit === null || unitCode(l.unit) === unitCode(own) ? null : l.unit;
    if (!draft && unit === null) continue;
    const quantity = rest(l);
    const one = {
      orderId: l.order_id,
      order: l.name ?? 'Order',
      quantity,
      ...(l.came !== ZERO && { ordered: l.quantity ?? ZERO }),
      unit,
    };
    const factor = unit === null ? null : factorOf(unit);
    const counted =
      unit === null || quantity === ZERO
        ? quantity
        : factor && inOwnUnit(quantity, factor);
    if (counted === null) uncounted.push(one);
    else if (draft) drafts.push({ ...one, counted });
    else if (quantity !== ZERO) openInOther.push({ ...one, counted });
  }
  return {
    drafted: total(drafts.map((d) => d.counted)),
    drafts,
    openInOther,
    onOrderMore: exactDecimal(
      openInOther.reduce(
        (sum, l) => sum + exactUnits(l.counted) - exactUnits(l.quantity),
        0n,
      ),
    ),
    uncounted,
  };
}

/** BUY-ENOUGH-1: what is still to come on a day that is known, as the figures
 * of the item count it: a line nobody can count is said elsewhere. */
function comingLines(
  shape: Shape,
  lines: readonly OrderLine[],
  own: string,
  factorOf: (unit: string) => UnitFactor | null,
) {
  return lines.flatMap((l) => {
    if (l.day === null || !shape.open.has(l.state)) return [];
    const factor =
      l.unit === null || unitCode(l.unit) === unitCode(own)
        ? undefined
        : factorOf(l.unit);
    const quantity =
      factor === undefined ? rest(l) : factor && inOwnUnit(rest(l), factor);
    return quantity === null || quantity === ZERO
      ? []
      : [{ quantity, day: l.day }];
  });
}

/** MADE-PLAN-1: where the plan makes such records, what is being made of an
 * item is part of its mark, so neither press makes the other's need twice. */
async function marksOf(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  shape: Shape,
  making: MakingShape | null,
  company: string,
  itemIds: readonly string[],
  lines: readonly OrderLine[],
): Promise<(itemId: string) => string> {
  const made = making
    ? await makingMarks(client, target, making, company, itemIds)
    : null;
  return (itemId) =>
    `${markOf(shape, byItem(lines, itemId))}${made ? made(itemId) : ''}`;
}
const recordOf = (key: string, index: number) =>
  openedRecordKey(key, `order-${String(index)}-record`);
const workOf = (key: string, index: number) =>
  openedRecordKey(key, `work-${String(index)}-record`);
const madeBefore = async (
  client: PoolClient,
  view: RequestRuntimeView,
  operationId: string,
  key: string,
  part = 'order-0',
) =>
  (
    await client.query(
      `SELECT 1 FROM platform.semantic_operation_receipts
        WHERE (tenant_id, environment_id, action_id, idempotency_key) = ($1, $2, $3, $4)`,
      [
        view.tenantId,
        view.environmentId,
        operationId,
        openedRecordKey(key, part),
      ],
    )
  ).rowCount === 1;

/** The one currency a supplier asks in, by its live prices; '' for none or
 * more than one. */
async function supplierCurrency(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  source: Extract<StartingPrices['source'], { kind: 'offers' }>,
  company: string,
  supplierId: string,
): Promise<string> {
  const prices = target.entities.find(
    ({ entityId }) =>
      entityId ===
      target.relations.find((r) => r.relationId === source.partyRelationId)!
        .sourceEntityId,
  )!;
  const quoted = (name: string) => `"${name}"`;
  const currency = quoted(
    prices.columns.find((c) => c.canonicalFieldId === source.currencyFieldId)!
      .physicalName,
  );
  const supplier = quoted(
    target.relations.find((r) => r.relationId === source.partyRelationId)!
      .relationColumn.physicalName,
  );
  const { rows } = await client.query<{ currency: string }>(
    `SELECT DISTINCT ${currency}::text AS currency
       FROM north_star_module.${quoted(prices.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${supplier} = $1::uuid
        ${prices.legalEntity ? `AND ${quoted(prices.legalEntity.column)} = $2::uuid` : 'AND $2::uuid IS NOT NULL'}
        AND ${quoted(prices.archive.archivedAtColumn)} IS NULL
      LIMIT 2`,
    [supplierId, company],
  );
  return rows.length === 1 ? rows[0]!.currency : '';
}

export function buyingOrders(
  pool: Pool,
  queries: Pick<
    SemanticQueryGateway,
    | 'invoke'
    | 'previewEligibility'
    | 'previewOwnRecordsOnly'
    | 'previewWithheldFields'
  >,
  operations: Pick<
    SemanticOperationGateway,
    'invoke' | 'previewTaskEligibility'
  >,
  mediation: Pick<SemanticOperationMediationAuthority, 'issueInvocation'>,
  clock: () => Date = () => new Date(),
) {
  const mayRead = async (
    view: RequestRuntimeView,
    company: string,
    shape: Shape,
  ) => {
    for (const queryId of [
      getOf(shape.entityId),
      queryOf(shape.entityId),
      getOf(shape.lineEntityId),
      queryOf(shape.lineEntityId),
    ])
      if (
        (await queries.previewEligibility(view, queryId, company)) !==
        'eligible'
      )
        return false;
    return true;
  };
  const making = (view: RequestRuntimeView, target: StorageTargetPayloadV1) =>
    makingShape(view, target);
  const createOf = (view: RequestRuntimeView, entityId: string) => {
    const found = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find(
      (op) =>
        op.lifecycle === 'active' &&
        op.effect.kind === 'createRecordEffect' &&
        op.effect.entity.targetId === entityId &&
        op.operationId ===
          `${entityId.replace(':entity.', ':operation.')}_create`,
    );
    if (!found)
      throw new OrderNotMade('This kind of order cannot be made any more.');
    return found;
  };

  /** What an order line itself says it cost, as this person may read it. */
  const priceOn = async (
    view: RequestRuntimeView,
    company: string,
    shape: Shape,
    line: OrderLine,
  ): Promise<string | null> => {
    if (shape.price === undefined) return null;
    const queryId = getOf(shape.lineEntityId);
    const scope = registeredSemanticQueryFromPinnedView(view, queryId);
    const { records } = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        recordId: line.line,
        ...(scope?.legalEntityScope && {
          [scope.legalEntityScope.operand.parameterId]: company,
        }),
      },
    });
    const price = records[0] && readable(records[0], shape.price);
    return price ? exactDecimal(exactUnits(price)) : null;
  };

  /** PRICE-LIST-ANY-1: the rule by which a line starts from what a supplier
   * asks; null where it does not, and `hidden` where this person may not see
   * that price, or one of the fields it is found by. */
  const offersOf = async (view: RequestRuntimeView, company: string) => {
    const target = await storageOf(pool, view);
    const shape = shapeOf(view, target);
    const create = shape && createOf(view, shape.lineEntityId);
    const rule =
      create && 'inputContract' in create
        ? startingValues(create.inputContract?.resolvedValues).find(
            (one) => one.fieldId === shape.price && one.prices,
          )
        : undefined;
    const source = rule?.prices?.source;
    if (!shape || !rule || source?.kind !== 'offers') return null;
    const prices = target.relations.find(
      (one) => one.relationId === source.itemRelationId,
    )!.sourceEntityId;
    for (const queryId of [getOf(prices), getOf(shape.lineEntityId)])
      if (
        (await queries.previewEligibility(view, queryId, company)) !==
        'eligible'
      )
        return 'hidden';
    return (await mayReadWhole(
      queries,
      view,
      target,
      company,
      [prices, shape.lineEntityId],
      [shape.price, ...offerFields(rule)],
    ))
      ? { target, rule, source }
      : 'hidden';
  };

  return {
    /** Which record type the list orders into; null when it does not. */
    async into(view: RequestRuntimeView) {
      if (!buyingOrdersOf(view.projections.surface.payload)) return null;
      const target = await storageOf(pool, view);
      const shape = shapeOf(view, target);
      return (
        shape && {
          entityId: shape.entityId,
          itemEntityId: storedTarget(target, shape.flow.itemRelationId),
          supplierEntityId: storedTarget(target, shape.supplier),
          placeEntityId: shape.place ? storedTarget(target, shape.place) : null,
          priced: shape.price !== undefined,
          amountByLine: shape.price !== undefined && shape.amount === undefined,
          currency: shape.currency !== undefined,
          expected: shape.expected !== undefined,
          expectedOnLine: onTheLine(target, shape, shape.expected),
          enough: shape.enough ?? null,
          /** DEMAND-1: expected numbers count in what must be ordered. */
          expects: expectedOf(view, target, shape) !== null,
          createOperationIds: [
            createOf(view, shape.entityId).operationId,
            createOf(view, shape.lineEntityId).operationId,
          ],
        }
      );
    },

    /** Every item that is not archived, by id alone: what a person is told of
     * them comes from their own reads of the stock lists, in portions. */
    async itemIds(view: RequestRuntimeView): Promise<readonly string[]> {
      const target = await storageOf(pool, view);
      const { flow } = buyingOrdersOf(view.projections.surface.payload)!;
      const itemType = storedTarget(target, flow.itemRelationId);
      const item = target.entities.find((e) => e.entityId === itemType)!;
      const { rows } = await moduleRead(pool, view, (client) =>
        client.query<{ id: string }>(
          `SELECT record_id::text AS id
             FROM north_star_module."${item.physicalTableName}"
            WHERE tenant_id = north_star_internal.trusted_tenant_id()
              AND environment_id = north_star_internal.trusted_environment_id()
              AND archived_at IS NULL
            ORDER BY record_id`,
        ),
      );
      return rows.map(({ id }) => id);
    },

    /** BUY-ENOUGH-1: what is enough of every item, where the design says so. */
    async enough(
      view: RequestRuntimeView,
      company: string,
    ): Promise<EnoughRead | 'withheld' | null> {
      const target = await storageOf(pool, view);
      const shape = shapeOf(view, target);
      const numbers = shape && expectedOf(view, target, shape);
      if (!shape || (!shape.enough && !numbers)) return null;
      // Rights before every other answer.
      if (
        numbers &&
        !(await mayReadWhole(
          queries,
          view,
          target,
          company,
          [numbers.entityId, ...eatenTypes(view, target, numbers)],
          [
            numbers.thing,
            numbers.day,
            numbers.likely,
            numbers.until,
            numbers.reason,
            numbers.madeBy,
            numbers.plan,
            ...eatenFields(view, target, numbers),
          ],
        ))
      )
        return 'withheld';
      const instant = clock();
      const read = await readEnough(
        pool,
        queries,
        view,
        target,
        company,
        shape.enough ?? {},
        storedTarget(target, shape.flow.itemRelationId),
        instant,
      );
      if (read === 'withheld' || !numbers) return read;
      const expected = await readExpected(
        pool,
        view,
        target,
        numbers,
        company,
        await runningTime(pool, view, company, numbers, instant),
      );
      return {
        itemIds: [...new Set([...read.itemIds, ...expected.keys()])],
        of: (itemId) => ({
          ...read.of(itemId),
          expected: expected.get(itemId),
        }),
      };
    },

    /** DEMAND-1: whether the price an order would start with is hidden from this
     * person: then no other one is told in its place without a word. */
    pricesHidden: async (view: RequestRuntimeView, company: string) =>
      (await offersOf(view, company)) === 'hidden',

    /** DEMAND-1: the plans that numbers are tried in, each with what would count
     * there; null where the design tries none. More than `most` are refused
     * before the numbers of any are read. Rights were asked by `enough`. */
    async tried(
      view: RequestRuntimeView,
      company: string,
      /** These plans alone; null: every one. */
      only: ReadonlySet<string> | null,
      most: number,
    ): Promise<readonly TriedPlan[] | 'tooMany' | null> {
      const target = await storageOf(pool, view);
      const shape = shapeOf(view, target);
      const numbers = shape && expectedOf(view, target, shape);
      if (!numbers?.planEntityId) return null;
      const plans = [
        ...(
          await thingsOf(pool, view, target, numbers.planEntityId, company)
        ).entries(),
      ].filter(([planId]) => !only || only.has(planId));
      if (plans.length > most) return 'tooMany';
      const running = await runningTime(pool, view, company, numbers, clock());
      const found: TriedPlan[] = [];
      for (const [planId, { name }] of plans)
        found.push({
          planId,
          entityId: numbers.planEntityId,
          name,
          expected: await readExpected(
            pool,
            view,
            target,
            numbers,
            company,
            running,
            planId,
          ),
        });
      return found;
    },

    /** DEMAND-1: what was really ordered of what is expected, whole lines; null
     * where the design expects nothing. `enough` was asked first, for rights. */
    async real(
      view: RequestRuntimeView,
      company: string,
      units: ReadonlyMap<string, string>,
    ) {
      const target = await storageOf(pool, view);
      const shape = shapeOf(view, target);
      const numbers = shape && expectedOf(view, target, shape);
      return numbers
        ? readReal(
            pool,
            queries,
            view,
            target,
            numbers,
            company,
            await runningTime(pool, view, company, numbers, clock()),
            units,
          )
        : null;
    },

    /** BUY-ENOUGH-1: what stands on open orders and drafts beside what it is
     * sold or made in. Nobody is stopped by it; it is there to be seen. */
    async beside(
      view: RequestRuntimeView,
      company: string,
    ): Promise<readonly BesideLine[] | 'withheld' | 'tooMany'> {
      const target = await storageOf(pool, view);
      const shape = shapeOf(view, target);
      if (!shape?.enough?.sizes) return [];
      if (!(await mayRead(view, company, shape))) return 'withheld';
      const itemType = storedTarget(target, shape.flow.itemRelationId);
      const enough = await readEnough(
        pool,
        queries,
        view,
        target,
        company,
        // Use is not asked for: whoever may not see it still sees the sizes.
        { sizes: shape.enough.sizes },
        itemType,
        clock(),
      );
      const work = making(view, target);
      if (
        enough === 'withheld' ||
        (await queries.previewEligibility(view, getOf(itemType), null)) !==
          'eligible' ||
        (work &&
          (await queries.previewEligibility(
            view,
            queryOf(work.entityId),
            company,
          )) !== 'eligible')
      )
        return 'withheld';
      const { lines, works } = await moduleRead(pool, view, async (client) => ({
        lines: await linesOf(client, target, shape, company, null),
        works: work ? await makingOf(client, target, work, company, null) : [],
      }));
      if (lines.length > MOST_LINES || works.length > MOST_LINES)
        return 'tooMany';
      const found = [
        ...lines.map((l) => ({
          rowId: l.line,
          entityId: shape.entityId,
          recordId: l.order_id,
          record: l.name ?? 'Order',
          itemId: l.item,
          entered: l.unit,
          quantity: l.quantity ?? ZERO,
          sizes: enough.of(l.item).sizesOf(l.supplier),
        })),
        ...works.map((one) => ({
          rowId: one.id,
          entityId: work!.entityId,
          recordId: one.id,
          record: one.name ?? 'A record',
          itemId: one.item,
          entered: null,
          quantity: one.quantity,
          sizes: enough.of(one.item).sizesOf(null),
        })),
      ].filter(({ sizes }) => sizes.smallest !== null || sizes.pack !== null);
      if (!found.length) return [];
      const itemIds = [...new Set(found.map((one) => one.itemId))];
      const names = await itemNames(view, target, itemType, itemIds);
      const factorOf = await unitFactors(
        pool,
        queries,
        view,
        target,
        company,
        itemType,
        itemIds,
      );
      return found.flatMap(({ entered, sizes, ...one }) => {
        const own = names.get(one.itemId);
        if (!own) return [];
        const factor =
          entered === null || unitCode(entered) === unitCode(own.unit)
            ? undefined
            : factorOf(one.itemId, entered, own.unit);
        // One nobody can count in the item's own unit is said on the lists.
        const quantity =
          factor === undefined
            ? one.quantity
            : factor && inOwnUnit(one.quantity, factor);
        const said =
          quantity === null ? null : besideSizes(quantity, sizes, own.unit);
        return said === null
          ? []
          : [
              {
                ...one,
                ...own,
                quantity: quantity!,
                smallest: sizes.smallest,
                pack: sizes.pack,
                said: `${said.charAt(0).toUpperCase()}${said.slice(1)}.`,
              },
            ];
      });
    },

    /** BUY-ENOUGH-1: the days of what is promised, for the orders alone. */
    async promised(
      view: RequestRuntimeView,
      company: string,
      units: ReadonlyMap<string, string>,
    ) {
      const target = await storageOf(pool, view);
      const shape = shapeOf(view, target);
      return shape &&
        (countsNeed(shape.enough ?? null) || expectedOf(view, target, shape))
        ? readPromised(
            pool,
            queries,
            view,
            target,
            company,
            storedTarget(target, shape.flow.itemRelationId),
            neededOnOf(view.projections.surface.payload),
            units,
          )
        : null;
    },

    async read(
      view: RequestRuntimeView,
      company: string,
      items: BuyingRead['items'],
      enough: EnoughRead | null = null,
    ): Promise<BuyingRead['answer']> {
      const target = await storageOf(pool, view);
      const shape = shapeOf(view, target);
      if (!shape || !(await mayRead(view, company, shape))) return 'withheld';
      const itemIds = items.map((i) => i.itemId);
      const today = await moduleRead(
        pool,
        view,
        async (client) =>
          (await readCompanyCivilDays(client, company, clock(), [0])).get(0)!
            .day,
      );
      const leftOut = await leftOutOf(view, target, shape, company, itemIds);
      if (!itemIds.length) return { today, facts: new Map(), leftOut };
      const { lines, mark } = await moduleRead(pool, view, async (client) => {
        const lines = await linesOf(client, target, shape, company, itemIds);
        return {
          lines,
          mark: await marksOf(
            client,
            target,
            shape,
            making(view, target),
            company,
            itemIds,
            lines,
          ),
        };
      });
      const factorOf = await unitFactors(
        pool,
        queries,
        view,
        target,
        company,
        storedTarget(target, shape.flow.itemRelationId),
        itemIds,
      );
      // Really placed: the price of a draft, or of an order taken back, was
      // never agreed.
      const past = lines.filter(
        (l) => l.supplier !== null && shape.placed.has(l.state),
      );
      const madeAt = new Map(
        past.length
          ? (
              await withTrustedRequestRead(
                pool,
                trustedContextForRequestRuntimeView(view),
                (client) =>
                  client.query<{ id: string; at: Date }>(
                    `SELECT record_id AS id, min(recorded_at) AS at
                       FROM platform.trust_business_change_documents
                      WHERE tenant_id = $1 AND environment_id = $2
                        AND record_type = $3 AND record_id = ANY($4::text[])
                      GROUP BY record_id`,
                    [
                      view.tenantId,
                      view.environmentId,
                      shape.entityId,
                      [...new Set(past.map((l) => l.order_id))],
                    ],
                  ),
              )
            ).rows.map((row) => [row.id, row.at] as const)
          : [],
      );
      /** The company's own day of an instant, not the day in UTC. */
      const dayOf = async (instant: Date | undefined) =>
        instant
          ? ((
              await moduleRead(pool, view, (client) =>
                readCompanyCivilDays(client, company, instant, [0]),
              )
            ).get(0)?.day ?? null)
          : null;
      const at = (line: OrderLine) => madeAt.get(line.order_id)?.getTime() ?? 0;
      const newest = (a: OrderLine, b: OrderLine) =>
        at(b) - at(a) || b.line.localeCompare(a.line);
      const plans = await planned(view, itemIds);
      const facts = await inBatches(
        items,
        async ({ itemId, unit, priceOf }) => {
          const own = byItem(lines, itemId);
          const suppliers = [
            ...Map.groupBy(
              byItem(past, itemId).sort(newest),
              (l) => l.supplier!,
            ).entries(),
          ].filter(([id], index) => index < 5 || id === priceOf);
          const known: PastSupplier[] = [];
          for (const [supplierId, bought] of suppliers) {
            const [latest] = bought;
            // A price for a box says nothing of the price of one.
            const same = bought.find(
              (l) => l.unit === null || unitCode(l.unit) === unitCode(unit),
            );
            const price =
              same && supplierId === priceOf
                ? await priceOn(view, company, shape, same)
                : null;
            known.push({
              supplierId,
              currency: latest!.currency,
              placeId: latest!.place,
              last:
                same && price
                  ? {
                      price,
                      currency: same.currency,
                      madeOn: await dayOf(madeAt.get(same.order_id)),
                      orderId: same.order_id,
                      order: same.name ?? 'Order',
                    }
                  : null,
              ...(supplierId === priceOf &&
                !price && { noPrice: same ? 'notShown' : 'otherUnit' }),
            });
          }
          return [
            itemId,
            {
              ...countedLines(shape, own, unit, (entered) =>
                factorOf(itemId, entered, unit),
              ),
              ...(enough && {
                enough: enough.of(itemId),
                comes: comingLines(shape, own, unit, (entered) =>
                  factorOf(itemId, entered, unit),
                ),
              }),
              mark: mark(itemId),
              suppliers: known,
              ...(plans.get(itemId) ?? {
                preferredSupplierId: null,
                leadTimeDays: null,
              }),
            },
          ] as const;
        },
      );
      return { today, facts: new Map(facts), leftOut };
    },

    /**
     * PRICE-LIST-ANY-1: what each of these lines would start from, by the very
     * rule and the very finder that price it when it is saved; null where the
     * order's price starts from no price, or this person may not see it. The
     * day is today: an order made from this list is made today.
     */
    async asked(
      view: RequestRuntimeView,
      company: string,
      asks: readonly AskedPrice[],
    ): Promise<readonly AnsweredPrice[] | null> {
      const offers = await offersOf(view, company);
      if (offers === null || offers === 'hidden') return null;
      const { target, rule, source } = offers;
      return moduleRead(pool, view, async (client) => {
        const day = (
          await readCompanyCivilDays(client, company, clock(), [0])
        ).get(0)!.day;
        const found: AnsweredPrice[] = [];
        for (const { itemId, supplierId, quantity, ...one } of asks) {
          const currency =
            one.currency ||
            (await supplierCurrency(
              client,
              target,
              source,
              company,
              supplierId,
            ));
          if (!currency) {
            found.push({
              price: null,
              note: 'Type the currency first: no price is known in one currency',
              currency: '',
            });
            continue;
          }
          const ask = {
            itemId,
            partyId: supplierId,
            currency,
            day,
            quantity,
            company,
          };
          const offered = await findStartingPrice(
            client,
            target,
            rule,
            rule.prices!,
            ask,
          );
          const last =
            'none' in offered && source.lastPaid
              ? await lastPaidPrice(client, target, view, rule, ask, null)
              : null;
          const { value, basis } = startingPriceOf(rule, last ?? offered);
          found.push({
            price:
              value === null ? null : exactDecimal(exactUnits(String(value))),
            note: basis ?? '',
            currency,
          });
        }
        return found;
      });
    },

    /** MADE-PLAN-1: what the plan makes, and what must be known to make it;
     * null without a plan in this release. */
    async plans(view: RequestRuntimeView) {
      const target = await storageOf(pool, view);
      const work = making(view, target);
      const places = (entityId: string, fieldId: string) =>
        target.entities
          .find((e) => e.entityId === entityId)
          ?.columns.find((c) => c.canonicalFieldId === fieldId)?.fieldContract
          .bounds.scale ?? 0;
      return (
        work && {
          entityId: work.entityId,
          placeEntityId: work.place ? storedTarget(target, work.place) : null,
          due: work.due !== undefined,
          neededOn: work.neededOn !== undefined,
          quantityPlaces: places(work.entityId, work.quantity),
          partPlaces: places(work.lineEntityId, work.flow.quantityFieldId),
          createOperationIds: [
            createOf(view, work.entityId).operationId,
            createOf(view, work.lineEntityId).operationId,
          ],
        }
      );
    },

    /** What open orders need, beside the figures of the worklist. */
    async plan(
      view: RequestRuntimeView,
      company: string,
      units: ReadonlyMap<string, string>,
    ): Promise<MadePlanRead> {
      const target = await storageOf(pool, view);
      const work = making(view, target);
      return work
        ? readMadePlan(pool, queries, view, target, work, company, units)
        : 'withheld';
    },

    /** The records to make something this very form made before, or null. */
    async worked(
      view: RequestRuntimeView,
      key: string,
      works: number,
    ): Promise<readonly string[] | null> {
      const work = making(view, await storageOf(pool, view));
      if (!work || !works) return null;
      const { operationId } = createOf(view, work.entityId);
      const made = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => madeBefore(client, view, operationId, key, 'work-0'),
      );
      return made
        ? Array.from({ length: works }, (_, index) => workOf(key, index))
        : null;
    },

    /** The orders this very form made before, or null: it then answers with
     * those, whatever stands on the list now. */
    async made(
      view: RequestRuntimeView,
      key: string,
      orders: number,
    ): Promise<readonly string[] | null> {
      const shape = shapeOf(view, await storageOf(pool, view));
      if (!shape) return null;
      const { operationId } = createOf(view, shape.entityId);
      const made = await withTrustedRequestRead(
        pool,
        trustedContextForRequestRuntimeView(view),
        (client) => madeBefore(client, view, operationId, key),
      );
      return made
        ? Array.from({ length: orders }, (_, index) => recordOf(key, index))
        : null;
    },

    /** One press; `key` is the form's own, so the same form sent twice makes
     * the orders once and answers the same. */
    async make(
      view: RequestRuntimeView,
      company: string,
      key: string,
      items: ReadonlyMap<string, string>,
      orders: readonly OrderToMake[],
      /** MADE-PLAN-1: drafts that make something, in the same press. */
      works: readonly WorkToMake[] = [],
    ): Promise<BuyingPress> {
      const target = await storageOf(pool, view);
      const shape = shapeOf(view, target);
      const work = making(view, target);
      if (!shape || !(await mayRead(view, company, shape)))
        return { status: 'withheld' };
      if (works.length && !work) return { status: 'withheld' };
      const header = createOf(view, shape.entityId);
      const line = createOf(view, shape.lineEntityId);
      const context = trustedContextForRequestRuntimeView(view);
      const create = (
        operationId: string,
        part: string,
        input: ImmutableJsonValue,
      ) =>
        withConfirmedStepRequest(
          view,
          openedRecordKey(key, `${part} request`),
          async (step) => {
            const child = step as Parameters<typeof operations.invoke>[0];
            const done = await operations.invoke(
              child,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input,
                idempotencyKey: openedRecordKey(key, part),
                confirmationGrant: null,
              },
              mediation.issueInvocation(child, 'UI', company),
            );
            if (done.outcome !== 'succeeded')
              throw new OrderNotMade('An order could not be made.');
          },
        );
      const values = (
        entries: readonly (readonly [string | undefined, string | null])[],
      ) =>
        Object.fromEntries(
          entries.flatMap(([id, value]) =>
            id === undefined || value === null ? [] : [[id, value]],
          ),
        );
      try {
        await writeTogether(pool, context, async () => {
          await withRecordWrite(pool, context, async (client) => {
            // This very form was sent before: its writes answer for themselves.
            if (
              orders.length
                ? await madeBefore(client, view, header.operationId, key)
                : await madeBefore(
                    client,
                    view,
                    createOf(view, work!.entityId).operationId,
                    key,
                    'work-0',
                  )
            )
              return;
            const itemIds = [...items.keys()].sort();
            for (const itemId of itemIds)
              await client.query(
                "SELECT pg_advisory_xact_lock(hashtextextended('northstar.buying-order:' || $1, 0))",
                [
                  JSON.stringify([
                    view.tenantId,
                    view.environmentId,
                    company,
                    itemId,
                  ]),
                ],
              );
            const now = await withModuleRuntimeRole(client, () =>
              linesOf(client, target, shape, company, itemIds),
            );
            const mark = await withModuleRuntimeRole(client, () =>
              marksOf(client, target, shape, work, company, itemIds, now),
            );
            const changed = itemIds.filter((id) => mark(id) !== items.get(id));
            if (changed.length) throw new ItemsChanged(changed);
          });
          for (const [index, order] of orders.entries()) {
            const recordId = recordOf(key, index);
            const placed = onTheLine(target, shape, shape.place);
            const dated = onTheLine(target, shape, shape.expected);
            await create(header.operationId, `order-${String(index)}`, {
              recordId,
              legalEntityId: company,
              values: values([
                [shape.name, order.name],
                [shape.currency, order.currency],
                [dated ? undefined : shape.expected, order.expected],
              ]),
              relations: values([
                [shape.supplier, order.supplierId],
                [placed ? undefined : shape.place, order.placeId],
              ]),
            });
            for (const [at, one] of order.lines.entries())
              await create(
                line.operationId,
                `order-${String(index)}-line-${String(at)}`,
                {
                  recordId: openedRecordKey(
                    key,
                    `order-${String(index)}-line-${String(at)}-record`,
                  ),
                  legalEntityId: company,
                  values: values([
                    [shape.lineNumber, String(at + 1)],
                    [shape.description, one.item],
                    [shape.unit, one.unit],
                    [shape.flow.quantityFieldId, one.quantity],
                    [shape.price, one.price],
                    [
                      shape.amount,
                      one.price === null
                        ? null
                        : exactDecimal(
                            exactUnits(
                              orderLineAmount(one.quantity, one.price),
                            ),
                          ),
                    ],
                    [dated ? shape.expected : undefined, one.expected],
                  ]),
                  relations: values([
                    [shape.flow.parentRelationId, recordId],
                    [shape.flow.itemRelationId, one.itemId],
                    [placed ? shape.place : undefined, order.placeId],
                  ]),
                },
              );
          }
          if (work)
            for (const [index, one] of works.entries()) {
              const recordId = workOf(key, index);
              await create(
                createOf(view, work.entityId).operationId,
                `work-${String(index)}`,
                {
                  recordId,
                  legalEntityId: company,
                  values: values([
                    [work.name, one.name],
                    [work.quantity, one.quantity],
                    [work.due, one.due],
                  ]),
                  relations: values([
                    [work.makes, one.itemId],
                    [work.place, one.placeId],
                    [work.partsList, one.listId],
                  ]),
                },
              );
              for (const [at, part] of one.parts.entries())
                await create(
                  createOf(view, work.lineEntityId).operationId,
                  `work-${String(index)}-line-${String(at)}`,
                  {
                    recordId: openedRecordKey(
                      key,
                      `work-${String(index)}-line-${String(at)}-record`,
                    ),
                    legalEntityId: company,
                    values: values([
                      [work.lineNumber, String(at + 1)],
                      [work.description, part.item],
                      [work.unit, part.unit],
                      [work.flow.quantityFieldId, part.quantity],
                    ]),
                    relations: values([
                      [work.flow.parentRelationId, recordId],
                      [work.flow.itemRelationId, part.itemId],
                    ]),
                  },
                );
            }
        });
      } catch (error) {
        if (error instanceof ItemsChanged)
          return { status: 'changed', itemIds: error.itemIds };
        throw error;
      }
      return {
        status: 'made',
        orders: orders.map((order, index) => ({
          orderId: recordOf(key, index),
          supplierId: order.supplierId,
          name: order.name,
          lines: order.lines.length,
        })),
        works: works.map((one, index) => ({
          recordId: workOf(key, index),
          name: one.name,
          lines: one.parts.length,
        })),
      };
    },
  };

  /**
   * Other items with an open line in another unit that the worklist counts for
   * more than it is, or that nobody can count. The worklist reads the quantity
   * as the item's own unit, so such an item can be short and not be listed.
   */
  async function leftOutOf(
    view: RequestRuntimeView,
    target: StorageTargetPayloadV1,
    shape: Shape,
    company: string,
    itemIds: readonly string[],
  ) {
    const itemType = storedTarget(target, shape.flow.itemRelationId);
    const item = target.entities.find((e) => e.entityId === itemType);
    const column = (local: string) =>
      item?.columns.find((c) => c.canonicalFieldId === fieldOf(itemType, local))
        ?.physicalName;
    const [sku, name, base] = ['sku', 'name', 'base_unit'].map(column);
    if (
      !item ||
      !sku ||
      !name ||
      !base ||
      shape.unit === undefined ||
      (await queries.previewEligibility(view, getOf(itemType), null)) !==
        'eligible'
    )
      return [];
    const lines = await moduleRead(pool, view, (client) =>
      linesOf(client, target, shape, company, itemIds, {
        table: `north_star_module."${item.physicalTableName}"`,
        unit: `"${base}"`,
      }),
    );
    const others = [...new Set(lines.map((l) => l.item))];
    if (!others.length) return [];
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<{ id: string; item: string; base: string | null }>(
        `SELECT record_id::text AS id, concat_ws(' · ', "${sku}", "${name}") AS item, "${base}"::text AS base
           FROM north_star_module."${item.physicalTableName}"
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND archived_at IS NULL
            AND record_id = ANY($1::uuid[])
          ORDER BY 2`,
        [others],
      ),
    );
    const factorOf = await unitFactors(
      pool,
      queries,
      view,
      target,
      company,
      itemType,
      others,
    );
    return rows.flatMap(({ id, item, base }) => {
      const { openInOther, uncounted } = countedLines(
        shape,
        byItem(lines, id),
        base ?? '',
        (entered) => factorOf(id, entered, base ?? ''),
      );
      const tooMany = [
        ...uncounted,
        ...openInOther.filter(
          (l) => exactUnits(l.counted) < exactUnits(l.quantity),
        ),
      ];
      return tooMany.length ? [{ itemId: id, item, lines: tooMany }] : [];
    });
  }

  /** What items are called, and their own unit. */
  async function itemNames(
    view: RequestRuntimeView,
    target: StorageTargetPayloadV1,
    itemType: string,
    itemIds: readonly string[],
  ): Promise<ReadonlyMap<string, { item: string; unit: string }>> {
    const item = target.entities.find((e) => e.entityId === itemType);
    const [sku, name, base] = ['sku', 'name', 'base_unit'].map(
      (local) =>
        item?.columns.find(
          (c) => c.canonicalFieldId === fieldOf(itemType, local),
        )?.physicalName,
    );
    if (!item || !sku || !name || !base) return new Map();
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<{ id: string; item: string; unit: string | null }>(
        `SELECT record_id::text AS id, concat_ws(' · ', "${sku}", "${name}") AS item, "${base}"::text AS unit
           FROM north_star_module."${item.physicalTableName}"
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND record_id = ANY($1::uuid[])`,
        [itemIds],
      ),
    );
    return new Map(
      rows.map((row) => [row.id, { item: row.item, unit: row.unit ?? '' }]),
    );
  }

  /** The item's preferred supplier and lead time, where the person may read
   * the planning list; else neither is known. */
  async function planned(view: RequestRuntimeView, itemIds: readonly string[]) {
    const found = new Map<
      string,
      Pick<BuyingFacts, 'preferredSupplierId' | 'leadTimeDays'>
    >();
    const target = await storageOf(pool, view);
    const { flow } = buyingOrdersOf(view.projections.surface.payload)!;
    const itemType = storedTarget(target, flow.itemRelationId);
    if (
      (await queries.previewEligibility(view, getOf(itemType), null)) !==
      'eligible'
    )
      return found;
    const item = target.entities.find((e) => e.entityId === itemType);
    const column = (local: string) =>
      item?.columns.find((c) => c.canonicalFieldId === fieldOf(itemType, local))
        ?.physicalName;
    const supplier = column('preferred_supplier_id');
    const lead = column('lead_time_days');
    if (!item || !supplier || !lead) return found;
    const { rows } = await moduleRead(pool, view, (client) =>
      client.query<{
        id: string;
        supplier: string | null;
        lead: string | null;
      }>(
        `SELECT record_id::text AS id, "${supplier}"::text AS supplier, "${lead}"::text AS lead
           FROM north_star_module."${item.physicalTableName}"
          WHERE tenant_id = north_star_internal.trusted_tenant_id()
            AND environment_id = north_star_internal.trusted_environment_id()
            AND record_id = ANY($1::uuid[])`,
        [itemIds],
      ),
    );
    for (const row of rows)
      found.set(row.id, {
        preferredSupplierId: row.supplier || null,
        leadTimeDays: row.lead === null ? null : Number(row.lead),
      });
    return found;
  }
}
