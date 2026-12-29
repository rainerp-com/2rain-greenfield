import type { Pool } from 'pg';
import {
  orderReceiptOrigins,
  orderStockFieldId,
  orderStockLines,
} from '../../canonical-model/src/order-action.js';
import {
  allocateLandedCharges,
  type BilledReceiptSource,
} from './inventory-landed-cost.js';
import {
  VALUATION_ITEM_BINDING,
  VALUATION_SHIPMENT_BINDING,
  VALUATION_SHIPMENT_LINE_BINDING,
  VALUATION_INVOICE_BINDING,
} from '../../domain/src/inventory/valuation.js';
import { COMMERCIAL_READ_MODEL_BINDINGS } from '../../domain/src/retired-order-bindings.js';
import { NO_COST_SOURCE } from '../../canonical-model/src/item-costs.js';
import { commercialReadModel } from './commercial-read-model.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryReadModelExecutor,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  add,
  display,
  neg,
  zero,
  exact,
  itemCostFigures,
  landedCoverageSentence,
  laterCostHeld,
  laterCostWords,
  positive,
  replayInventoryValue,
  type CostMovement,
  type Fraction,
  type FrozenCostBook,
  type ItemValuation,
  type ValuationEffect,
  type ValuationReplay,
  type ReceiptCost,
} from './inventory-valuation.js';
import { readFrozenCostBook } from './frozen-cost-book.js';
import {
  deriveShipmentCosts,
  deriveInvoiceCosts,
  emptyRelief,
  relievedCostFigures,
  productMargin,
  shippedProductRevenue,
  type ShipmentCostSource,
  type OrderCostSource,
} from './inventory-shipment-cost.js';

type ModelContext = Parameters<SemanticQueryReadModelExecutor>[0];
const receiptLine = 'goods_receipt_line';
const receiptOrigin = 'goods_receipt_line_order_line';
/** COST-HOME-1: the built-in records a cost can come from: all, or none. */
const BUILT_IN_COSTS = [
  'goods_receipt',
  receiptLine,
  'vendor_bill',
  'vendor_bill_line',
  'purchase_order',
  'purchase_order_line',
];
const NO_SOURCE = 'Unstated: no record brings goods in at a cost yet';
/** Said of stock with a stored cost this answer may not tell. */
export const NOT_TOLD =
  'Unstated: a stored cost of this stock is not shown here';

/** Every input is an authorized plain dependency, never a table or a cached answer. */
function valuationReader({
  view,
  definition,
  arguments: args,
  gateway,
}: Pick<ModelContext, 'view' | 'definition' | 'arguments' | 'gateway'>) {
  const model = definition.readModel!;
  const ns = definition.sourceEntityId.split(':')[0]!;
  const scope = definition.legalEntityScope;
  if (!scope || !args || typeof args !== 'object' || Array.isArray(args))
    throw new Error('Valuation requires explicit company');
  const company = (args as Readonly<Record<string, ImmutableJsonValue>>)[
    scope.operand.parameterId
  ];
  if (typeof company !== 'string')
    throw new Error('Valuation company is not exact');
  const builtIn = BUILT_IN_COSTS.some((key) => model.queries[key]);
  const lines = orderStockLines(view.projections.operation.payload);
  const origin = orderReceiptOrigins(view.projections.operation.payload)?.[
    ns + ':entity.' + receiptLine
  ];
  const relationId = (local: string) =>
    local === receiptOrigin && origin !== undefined
      ? origin
      : `${ns}:relation.${local}`;
  const value = (row: SemanticRecordDto, local: string, key: string) =>
    row.values[orderStockFieldId(lines, ns, local, key)];
  const text = (row: SemanticRecordDto, local: string, key: string) => {
    const answer = value(row, local, key);
    if (typeof answer !== 'string')
      throw new Error(`Valuation input is absent: ${local}.${key}`);
    return answer;
  };
  const listAll = async (
    key: string,
    relations: readonly (readonly [string, string, string])[] = [],
  ) => {
    if (!builtIn && BUILT_IN_COSTS.includes(key)) return [];
    const queryId = model.queries[key]?.targetId;
    const query = queryId
      ? registeredSemanticQueryFromPinnedView(view, queryId)
      : null;
    if (
      !query ||
      query.queryType !== 'list' ||
      query.readModel ||
      !query.legalEntityScope
    )
      throw new Error('Invalid valuation dependency');
    const rows: SemanticRecordDto[] = [];
    const cursors = new Set<string>();
    let cursor: string | null = null;
    do {
      const page: ReturnType<
        typeof requireSharedListResult<SemanticRecordDto>
      > = requireSharedListResult(
        await gateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            includeArchived: false,
            [query.legalEntityScope.operand.parameterId]: company,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              matchMode: 'substring',
              pageSize: 100,
              search: '',
              sort: [],
              relationLabels: relations.map(([relation, target, field]) => {
                const queryId = model.queries[target]?.targetId;
                if (!queryId)
                  throw new Error('Undeclared valuation relation target');
                return {
                  relationId: relationId(relation),
                  queryId,
                  fieldId: `${ns}:field.${field}`,
                };
              }),
            },
          },
        }),
      );
      rows.push(...page.records);
      cursor = page.listCoverage.nextCursor;
      if (
        page.listCoverage.hasMore !== (cursor !== null) ||
        (cursor !== null && (!page.records.length || cursors.has(cursor)))
      )
        throw new Error('Incomplete valuation history');
      if (cursor !== null) cursors.add(cursor);
    } while (cursor !== null);
    return rows;
  };
  const relation = (row: SemanticRecordDto, local: string) => {
    const answer = row.relationLabels?.[relationId(local)]?.recordId;
    if (!answer) throw new Error(`Valuation relation is absent: ${local}`);
    return answer;
  };
  return { ns, company, value, text, listAll, relation, builtIn };
}

async function valuationHistory(reader: ReturnType<typeof valuationReader>) {
  const { ns, value, text, listAll } = reader;
  const movements = await listAll('inventory_movement');
  const headers = new Map(
    (await listAll('goods_receipt')).map((row) => [row.recordId, row]),
  );
  const lines = new Map(
    (await listAll('goods_receipt_line')).map((row) => [row.recordId, row]),
  );
  const costs = new Map<string, ReceiptCost>();
  const history: CostMovement[] = movements.map((row) => {
    const m = (key: string) => text(row, 'inventory_movement', key);
    const sourceType = m('source_type');
    const sourceId = m('source_id');
    const sourceLine = m('source_line');
    if (sourceType === 'goodsReceipt') {
      const header = headers.get(sourceId);
      const line = lines.get(sourceLine);
      if (
        !header ||
        !line ||
        value(header, 'goods_receipt', 'state') !==
          `${ns}:option.goods_receipt_state_posted`
      )
        throw new Error('Posted receipt valuation source is missing');
      costs.set(JSON.stringify([sourceId, sourceLine]), {
        item: text(line, 'goods_receipt_line', 'item_id'),
        unit: text(line, 'goods_receipt_line', 'unit_id'),
        known:
          value(line, 'goods_receipt_line', 'cost_status') ===
          `${ns}:option.goods_receipt_line_cost_status_known`,
        unitCost:
          typeof value(line, 'goods_receipt_line', 'unit_cost') === 'string'
            ? String(value(line, 'goods_receipt_line', 'unit_cost'))
            : null,
        currency:
          typeof value(line, 'goods_receipt_line', 'currency') === 'string'
            ? String(value(line, 'goods_receipt_line', 'currency'))
            : null,
      });
    }
    const role = m('posting_role').split('inventory_posting_role_').at(-1)!;
    return {
      id: row.recordId,
      item: m('item_id'),
      unit: m('unit_id'),
      quantity: m('quantity_delta'),
      effectiveAt: m('effective_at'),
      recordedAt: m('recorded_at'),
      sourceType,
      sourceId,
      sourceLine,
      role,
      reversal:
        typeof value(row, 'inventory_movement', 'reversal_of_movement_id') ===
        'string'
          ? String(value(row, 'inventory_movement', 'reversal_of_movement_id'))
          : null,
    };
  });
  return { history, costs, replay: replayInventoryValue(history, costs) };
}

/** FREIGHT-COST-1: with no built-in bill to spread, an item whose arrivals
 * were given a cost still says that it is in the value. */
function withAddedCosts(replay: ValuationReplay, book: FrozenCostBook) {
  const items = new Map(replay.items);
  for (const { item } of book.added ?? []) {
    const state = items.get(item);
    if (state)
      items.set(item, {
        ...state,
        landedCoverage: landedCoverageSentence(item, [], new Map(), book),
      });
  }
  return { ...replay, items };
}

async function landedReplay(
  reader: ReturnType<typeof valuationReader>,
  input: Awaited<ReturnType<typeof valuationHistory>>,
  book?: FrozenCostBook,
) {
  const { ns, value, text, listAll, relation } = reader;
  const live = (row: SemanticRecordDto) =>
    ['open', 'partially_paid', 'paid'].some(
      (state) =>
        value(row, 'vendor_bill', 'state') ===
        `${ns}:option.vendor_bill_state_${state}`,
    );
  const bills = (
    await listAll('vendor_bill', [
      ['vendor_bill_order', 'purchase_order', 'purchase_order_number'],
    ])
  ).filter(live);
  if (!bills.some((row) => exact(text(row, 'vendor_bill', 'charges')).n !== 0n))
    return book
      ? withAddedCosts(
          replayInventoryValue(input.history, input.costs, new Map(), book),
          book,
        )
      : input.replay;
  const headers = new Map(bills.map((row) => [row.recordId, row]));
  const purchaseLines = new Map(
    (
      await listAll('purchase_order_line', [
        [
          'purchase_order_line_order',
          'purchase_order',
          'purchase_order_number',
        ],
      ])
    ).map((row) => [row.recordId, row]),
  );
  const billed = [];
  for (const row of await listAll('vendor_bill_line', [
    ['vendor_bill_line_bill', 'vendor_bill', 'vendor_bill_number'],
    [
      'vendor_bill_line_order_line',
      'purchase_order_line',
      'purchase_order_line_line_number',
    ],
  ])) {
    const bill = relation(row, 'vendor_bill_line_bill');
    const header = headers.get(bill);
    if (!header) continue;
    const orderLine = relation(row, 'vendor_bill_line_order_line');
    const ordered = purchaseLines.get(orderLine);
    if (
      !ordered ||
      relation(ordered, 'purchase_order_line_order') !==
        relation(header, 'vendor_bill_order') ||
      value(ordered, 'purchase_order_line', 'item_id') !==
        value(row, 'vendor_bill_line', 'item_id')
    )
      throw new Error('Landed bill order lineage is incomplete');
    billed.push({
      bill,
      orderLine,
      item: text(row, 'vendor_bill_line', 'item_id'),
      unit: text(row, 'vendor_bill_line', 'unit_id'),
      quantity: text(row, 'vendor_bill_line', 'quantity'),
    });
  }
  const receipts = new Map(
    (
      await listAll('goods_receipt', [
        ['goods_receipt_order', 'purchase_order', 'purchase_order_number'],
      ])
    ).map((row) => [row.recordId, row]),
  );
  const lines = new Map(
    (
      await listAll(receiptLine, [
        ['goods_receipt_line_receipt', 'goods_receipt', 'goods_receipt_number'],
        [
          receiptOrigin,
          'purchase_order_line',
          'purchase_order_line_line_number',
        ],
      ])
    ).map((row) => [row.recordId, row]),
  );
  const sources = new Map<string, BilledReceiptSource>();
  for (const m of input.history) {
    if (m.sourceType !== 'goodsReceipt' || m.reversal) continue;
    const line = lines.get(m.sourceLine);
    const header = receipts.get(m.sourceId);
    if (
      !line ||
      !header ||
      relation(line, 'goods_receipt_line_receipt') !== m.sourceId
    )
      throw new Error('Landed receipt parent is incomplete');
    const orderLine = relation(line, receiptOrigin);
    const ordered = purchaseLines.get(orderLine);
    if (
      !ordered ||
      relation(ordered, 'purchase_order_line_order') !==
        relation(header, 'goods_receipt_order')
    )
      throw new Error('Landed receipt order lineage is incomplete');
    sources.set(m.sourceLine, {
      orderLine,
      item: text(line, 'goods_receipt_line', 'item_id'),
      unit: text(line, 'goods_receipt_line', 'unit_id'),
    });
  }
  const allocation = allocateLandedCharges(
    input.history,
    input.costs,
    sources,
    bills.map((row) => ({
      id: row.recordId,
      date: text(row, 'vendor_bill', 'bill_date'),
      currency: text(row, 'vendor_bill', 'currency'),
      charges: text(row, 'vendor_bill', 'charges'),
      live: true,
    })),
    billed,
  );
  const replay = replayInventoryValue(
    input.history,
    input.costs,
    allocation.grossCharges,
    book,
  );
  const items = new Map(replay.items);
  for (const item of new Set([
    ...items.keys(),
    ...allocation.invalidItems.keys(),
  ])) {
    const reason = allocation.invalidItems.get(item);
    items.set(item, {
      ...(items.get(item) ?? {
        quantity: zero,
        unvalued: zero,
        pools: new Map(),
        complete: true,
      }),
      landedComplete: !reason,
      landedCoverage: reason
        ? `Unstated: ${reason}`
        : allocation.chargedItems.has(item)
          ? landedCoverageSentence(
              item,
              input.history,
              allocation.grossCharges,
              book,
            )
          : 'No billed charges',
    });
  }
  return { ...replay, items };
}

/** Goods about to go back to the supplier: whole quantities, not negated. */
export interface ProposedReturn {
  readonly item: string;
  readonly unit: string;
  readonly quantity: string;
  readonly movement: string;
}
/** An item whose value a proposed return would leave unstated, and why: what
 * the goods leave at beside what is left, in one currency or uncosted units. */
export interface UnstatedReturn {
  readonly name: string;
  readonly currency: string | null;
  readonly leaving: string;
  readonly held: string;
}

/** FREIGHT-COST-1: a later cost, such as freight, that stays on the goods still here. */
export interface LaterCostLeft {
  readonly name: string;
  readonly later: string;
  readonly units: string;
}

/** The released query that states one item's value, if this release has it:
 * found by its read model, with the plain lists it is worked out from. */
export const itemValueQuery = (view: ModelContext['view']) => {
  const definition = valueQuery(view, 'get');
  return definition?.queryType === 'get' && definition.legalEntityScope
    ? { ...definition, legalEntityScope: definition.legalEntityScope }
    : undefined;
};
/** LOT-EXPIRY-1: the same for every item, a page at a time. */
export const itemValueListQuery = (view: ModelContext['view']) => {
  const definition = valueQuery(view, 'list');
  return definition?.queryType === 'list' &&
    definition.legalEntityScope &&
    definition.readModel
    ? {
        queryId: definition.queryId,
        legalEntityScope: definition.legalEntityScope,
        readModel: definition.readModel,
      }
    : undefined;
};
function valueQuery(view: ModelContext['view'], type: 'get' | 'list') {
  const payload = view.projections.query.payload as {
    queries?: readonly {
      queryId?: unknown;
      queryType?: unknown;
      readModel?: { binding?: unknown };
    }[];
  } | null;
  const found = payload?.queries?.find(
    (query) =>
      query.queryType === type &&
      query.readModel?.binding === VALUATION_ITEM_BINDING,
  )?.queryId;
  return typeof found === 'string'
    ? registeredSemanticQueryFromPinnedView(view, found)
    : undefined;
}

/**
 * SUPPLIER-RETURN-1: which items a return would leave without a value. Goods
 * go back at the cost they came in at, so the return can take more than the
 * average left for the item. Worked out by the same replay that states the
 * value page, on the same authorised reads, with the return added at the end.
 */
export async function unstatedByReturn(
  pool: Pool,
  view: ModelContext['view'],
  gateway: ModelContext['gateway'],
  company: string,
  lines: readonly ProposedReturn[],
): Promise<readonly (UnstatedReturn | LaterCostLeft)[]> {
  const definition = itemValueQuery(view);
  // A release without the value page has no value to lose.
  if (!definition) return [];
  const { parameterId } = definition.legalEntityScope.operand;
  const args = {
    recordId: lines[0]!.item,
    includeArchived: false,
    [parameterId]: company,
  };
  // The page's own answer for one item: refused to a person who may not read
  // item values, and it names the item.
  const page = async (recordId: string) =>
    (
      await gateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: definition.queryId,
        arguments: { ...args, recordId },
      })
    ).records[0];
  await page(args.recordId);
  const reader = valuationReader({
    view,
    definition,
    arguments: args,
    gateway,
  });
  const input = await valuationHistory(reader);
  const book = await readFrozenCostBook(pool, view, company, input.history);
  const last = (key: 'effectiveAt' | 'recordedAt') =>
    input.history.reduce(
      (latest, m) => (m[key] > latest ? m[key] : latest),
      new Date().toISOString(),
    );
  const [effectiveAt, recordedAt] = [last('effectiveAt'), last('recordedAt')];
  const proposed: CostMovement[] = lines.map((line, index) => ({
    id: `\uffff${String(index)}`,
    item: line.item,
    unit: line.unit,
    quantity: `-${line.quantity}`,
    effectiveAt,
    recordedAt,
    sourceType: 'goodsReceipt',
    sourceId: '\uffff',
    sourceLine: `\uffff${String(index)}`,
    role: 'supplier_return',
    reversal: line.movement,
  }));
  const history = [...input.history, ...proposed];
  const now = await landedReplay(reader, input, book);
  const then = await landedReplay(
    reader,
    { ...input, history, replay: replayInventoryValue(history, input.costs) },
    book,
  );
  const stated = (state: ItemValuation | undefined) =>
    !!state?.complete && state.landedComplete !== false;
  const found: (UnstatedReturn | LaterCostLeft)[] = [];
  const laterCosts = book?.added?.length
    ? laterCostHeld([...history, ...book.added], then.effects)
    : undefined;
  const named = async (item: string) => {
    const row = await page(item);
    const name = row && reader.value(row, 'item', 'name');
    return typeof name === 'string' ? name : 'This product';
  };
  for (const item of new Set(lines.map((line) => line.item))) {
    const [before, after] = [now.items.get(item), then.items.get(item)];
    if (!before || !after || !stated(before)) continue;
    if (stated(after)) {
      const later = laterCostWords(laterCosts?.get(item));
      if (later && positive(after.quantity))
        found.push({
          name: await named(item),
          later,
          units: display(after.quantity, 18, true),
        });
      continue;
    }
    const gone = proposed
      .filter((m) => m.item === item)
      .map((m) => then.effects.get(m.id)!);
    const short = [...after.pools].find(
      ([, pool]) =>
        pool.quantity.n < 0n ||
        pool.value.n < 0n ||
        (!pool.quantity.n && pool.value.n !== 0n),
    )?.[0];
    const total = (of: (effect: ValuationEffect) => Fraction) =>
      neg(gone.reduce((sum, effect) => add(sum, of(effect)), zero));
    found.push({
      name: await named(item),
      ...(short === undefined
        ? {
            currency: null,
            leaving: display(
              total((e) => e.unvalued),
              18,
              true,
            ),
            held: display(before.unvalued, 18, true),
          }
        : {
            currency: short,
            leaving: display(
              total((e) => e.pools.get(short)?.value ?? zero),
              2,
            ),
            held: display(before.pools.get(short)?.value ?? zero, 2),
          }),
    });
  }
  return found;
}

/**
 * OWNER-DISTRIBUTION-1: with a `pool`, the item page also reads the costs
 * stored when stock was posted, so a receipt, issue or return of a record type
 * built on Customize is stated at its posted cost; where the company keeps
 * stock accounting, that is the figure in the ledger. Without one (or for an
 * item with a cost the database withholds from this reader) those units stay
 * stated as unvalued.
 */
export const inventoryValuationReadModel =
  (pool?: Pool): SemanticQueryReadModelExecutor =>
  async (context) => {
    const { definition, result } = context;
    const model = definition.readModel!;
    const reader = valuationReader(context);
    const { ns, value, text, listAll, relation } = reader;
    const optionalText = (
      row: SemanticRecordDto,
      local: string,
      key: string,
    ) => {
      const answer = value(row, local, key);
      return typeof answer === 'string' ? answer : '';
    };
    const emit = (
      figures: (row: SemanticRecordDto) => Record<string, string | null>,
    ) => ({
      ...result,
      records: result.records.map((row) => {
        const stated = figures(row);
        const values = { ...row.values };
        for (const [key, output] of Object.entries(model.resultFields)) {
          if (Object.hasOwn(stated, key)) values[output] = stated[key]!;
          else if (model.binding !== COMMERCIAL_READ_MODEL_BINDINGS.order)
            throw new Error('Unknown valuation result');
        }
        return { ...row, values };
      }),
    });
    try {
      const input = await valuationHistory(reader);
      const { history } = input;
      const book =
        // COST-HOME-1: a shipment, an invoice and an order read the stored costs
        // too where nothing else says what goods cost.
        pool && (model.binding === VALUATION_ITEM_BINDING || !reader.builtIn)
          ? await readFrozenCostBook(
              pool,
              context.view,
              reader.company,
              history,
            )
          : undefined;
      const replay = await landedReplay(reader, input, book);
      // COST-HOME-1: where only stored costs say what goods cost, an item with
      // one that is withheld is not said to have none.
      const untold =
        pool && !reader.builtIn
          ? (book?.withheldItems ??
            new Set(
              history
                .filter((m) => m.sourceType === 'documentStock')
                .map((m) => m.item),
            ))
          : new Set<string>();
      if (model.binding === VALUATION_ITEM_BINDING)
        return emit((row) => {
          const figures = itemCostFigures(replay.items.get(row.recordId));
          const unstated = model.queries[NO_COST_SOURCE]
            ? NO_SOURCE
            : untold.has(row.recordId)
              ? NOT_TOLD
              : undefined;
          if (unstated)
            return {
              on_hand: figures.on_hand!,
              average_cost: null,
              inventory_value: null,
              unvalued_quantity: unstated,
              landed_cost_coverage: unstated,
            };
          return {
            ...figures,
            landed_cost_coverage:
              'Operational estimate · ' + figures.landed_cost_coverage,
          };
        });
      if (
        ![
          VALUATION_SHIPMENT_BINDING,
          VALUATION_SHIPMENT_LINE_BINDING,
          VALUATION_INVOICE_BINDING,
          COMMERCIAL_READ_MODEL_BINDINGS.order,
        ].includes(model.binding)
      )
        throw new Error('Unknown valuation binding');
      const orderLines = new Map<string, OrderCostSource>();
      for (const row of await listAll('sales_order_line', [
        ['sales_order_line_order', 'sales_order', 'sales_order_number'],
      ]))
        orderLines.set(row.recordId, {
          order:
            row.relationLabels?.[`${ns}:relation.sales_order_line_order`]
              ?.recordId ?? '',
          item: optionalText(row, 'sales_order_line', 'item_id'),
          unit: optionalText(row, 'sales_order_line', 'unit_id'),
          unitPrice: value(row, 'sales_order_line', 'unit_price'),
          discountPercent: value(row, 'sales_order_line', 'discount_percent'),
        });
      const shipments = new Map(
        (
          await listAll('shipment', [
            ['shipment_order', 'sales_order', 'sales_order_number'],
          ])
        ).map((row) => [row.recordId, row]),
      );
      const sources = new Map<string, ShipmentCostSource>();
      const postedLineIds = new Set(
        history
          .filter((movement) => movement.sourceType === 'shipment')
          .map((movement) => movement.sourceLine),
      );
      for (const row of await listAll('shipment_line', [
        ['shipment_line_shipment', 'shipment', 'shipment_number'],
        [
          'shipment_line_order_line',
          'sales_order_line',
          'sales_order_line_line_number',
        ],
      ])) {
        if (!postedLineIds.has(row.recordId)) continue;
        const shipment = relation(row, 'shipment_line_shipment');
        const orderLine = relation(row, 'shipment_line_order_line');
        const header = shipments.get(shipment);
        if (
          !header ||
          relation(header, 'shipment_order') !==
            orderLines.get(orderLine)?.order
        )
          throw new Error('Shipment order cost lineage is incomplete');
        sources.set(row.recordId, {
          shipment,
          orderLine,
          item: optionalText(row, 'shipment_line', 'item_id'),
          unit: optionalText(row, 'shipment_line', 'unit_id'),
          posted:
            value(header, 'shipment', 'state') ===
            `${ns}:option.shipment_state_posted`,
        });
      }
      // Of an item with a cost this person may not read nothing is stated, on
      // any document its goods left with.
      const shown = {
        ...replay,
        items: new Map(
          [...replay.items].map(([item, state]) => [
            item,
            untold.has(item) ? { ...state, complete: false } : state,
          ]),
        ),
      };
      const costs = deriveShipmentCosts(history, shown, sources, orderLines);
      if (model.binding === VALUATION_SHIPMENT_LINE_BINDING)
        return emit((row) => {
          const cost = costs.shipmentLines.get(row.recordId);
          return cost
            ? relievedCostFigures(cost)
            : {
                cost_of_goods: null,
                cost_unvalued_quantity: null,
                cost_coverage: 'Not posted',
              };
        });
      if (model.binding === VALUATION_SHIPMENT_BINDING)
        return emit((row) => {
          const cost = costs.shipments.get(row.recordId);
          return cost
            ? relievedCostFigures(cost)
            : {
                cost_of_goods: null,
                cost_unvalued_quantity: null,
                cost_coverage: 'Not posted',
              };
        });
      if (model.binding === COMMERCIAL_READ_MODEL_BINDINGS.order)
        return emit((row) => {
          const cost = costs.orders.get(row.recordId) ?? emptyRelief();
          return {
            ...relievedCostFigures(cost),
            product_margin: productMargin(
              cost,
              text(row, 'sales_order', 'currency'),
              shippedProductRevenue(row.recordId, orderLines, costs.orderLines),
            ),
          };
        });
      const invoices = await listAll('customer_invoice', [
        ['customer_invoice_order', 'sales_order', 'sales_order_number'],
      ]);
      const live = (row: SemanticRecordDto) =>
        ['open', 'partially_paid', 'paid'].some(
          (state) =>
            value(row, 'customer_invoice', 'state') ===
            `${ns}:option.customer_invoice_state_${state}`,
        );
      const invoiceById = new Map(invoices.map((row) => [row.recordId, row]));
      const billed = [];
      for (const row of await listAll('customer_invoice_line', [
        [
          'customer_invoice_line_invoice',
          'customer_invoice',
          'customer_invoice_number',
        ],
        [
          'customer_invoice_line_order_line',
          'sales_order_line',
          'sales_order_line_line_number',
        ],
      ])) {
        const invoice = relation(row, 'customer_invoice_line_invoice');
        const header = invoiceById.get(invoice);
        if (!header || !live(header)) continue;
        const orderLine = relation(row, 'customer_invoice_line_order_line');
        if (
          relation(header, 'customer_invoice_order') !==
          orderLines.get(orderLine)?.order
        )
          throw new Error('Invoice cost lineage is incomplete');
        billed.push({
          invoice,
          orderLine,
          quantity: text(row, 'customer_invoice_line', 'quantity'),
          amount: text(row, 'customer_invoice_line', 'amount'),
        });
      }
      const invoiceCosts = deriveInvoiceCosts(
        invoices.filter(live).map((row) => ({
          id: row.recordId,
          date: text(row, 'customer_invoice', 'invoice_date'),
          live: true,
        })),
        billed,
        costs.orderLines,
      );
      return emit((row) => {
        const derived = invoiceCosts.get(row.recordId);
        return derived
          ? {
              ...relievedCostFigures(derived.cost),
              ...(derived.coverage ? { cost_coverage: derived.coverage } : {}),
              product_margin: productMargin(
                derived.cost,
                text(row, 'customer_invoice', 'currency'),
                derived.revenue,
              ),
            }
          : {
              cost_of_goods: null,
              cost_unvalued_quantity: null,
              product_margin: null,
              cost_coverage: 'Not a live invoice',
            };
      });
    } catch (error) {
      if (
        !(error instanceof SemanticQueryPolicyDeniedError) ||
        model.binding === VALUATION_ITEM_BINDING
      )
        throw error;
      // Cost is supplementary on commercial documents: current denial withholds it,
      // while the document's own authorized stored facts remain readable.
      return emit(() => ({
        cost_of_goods: null,
        cost_unvalued_quantity: null,
        product_margin: null,
        cost_coverage: 'Withheld by current policy',
      }));
    }
  };

export const commercialReadModelWithStoredCost =
  (pool?: Pool): SemanticQueryReadModelExecutor =>
  async (context) => {
    const result = await commercialReadModel(context);
    return context.definition.readModel!.resultFields.cost_of_goods
      ? inventoryValuationReadModel(pool)({ ...context, result })
      : result;
  };
export const commercialReadModelWithInventoryCost: SemanticQueryReadModelExecutor =
  commercialReadModelWithStoredCost();
