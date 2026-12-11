import { STOCK_BIN_READ_MODEL_BINDING } from '../../domain/src/inventory/bins.js';
import {
  containmentIndex,
  warehouseOf,
  warehouseTypeId,
  type LocationContainment,
} from '../../domain/src/location/warehouse-of.js';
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

/**
 * INV-BINS-1: stock by warehouse and bin. Each posted balance on the page is
 * read where it is -- the location's warehouse (`warehouseOf`, the one read
 * P12 reuses) and, when the location is not the warehouse itself, the bin --
 * with the item's on hand in that whole warehouse, its default bin there and
 * the bin a put-away would take it to.
 *
 * Exact to the unit: quantities are summed as integers of 10^-18, the scale
 * of every quantity column, never as floating point. The whole-warehouse
 * figure adds every posted balance of the same item and unit, in the page's
 * company, whose location is in the same warehouse; a warehouse with no bins
 * adds only itself, so it reads exactly its posted quantity.
 *
 * A display, not the rule: it moves nothing and decides nothing that posts. A
 * withheld location, stock or default-bin read states no figure (null), never
 * a guess; the put-away it offers posts through the transfer's own Post.
 */
export const stockBinReadModel: SemanticQueryReadModelExecutor = async ({
  view,
  definition,
  arguments: args,
  result,
  gateway,
}) => {
  const model = definition.readModel!;
  if (model.binding !== STOCK_BIN_READ_MODEL_BINDING)
    throw new Error('Unknown stock bin read-model binding');
  const ns = definition.sourceEntityId.split(':')[0]!;
  const scope = definition.legalEntityScope;
  if (!scope || !args || typeof args !== 'object' || Array.isArray(args))
    throw new Error('Stock bin read model requires explicit scope');
  const scopeId = (args as Readonly<Record<string, ImmutableJsonValue>>)[
    scope.operand.parameterId
  ];
  if (typeof scopeId !== 'string')
    throw new Error('Stock bin scope is not exact');
  const field = (name: string) => `${ns}:field.${name}`;
  const dependency = (key: string) => {
    const queryId = model.queries[key]?.targetId;
    const query = queryId
      ? registeredSemanticQueryFromPinnedView(view, queryId)
      : null;
    if (!query || query.queryType !== 'list' || query.readModel)
      throw new Error('Invalid stock bin read-model dependency');
    return query;
  };
  const list = async (
    key: string,
    extra: Readonly<Record<string, ImmutableJsonValue>>,
  ) => {
    const query = dependency(key);
    const records: SemanticRecordDto[] = [];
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
            list: {
              relationLabels: [],
              ...extra,
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              matchMode: 'substring',
              pageSize: 100,
              search: '',
              sort: [],
            },
            ...(query.legalEntityScope
              ? { [query.legalEntityScope.operand.parameterId]: scopeId }
              : {}),
          },
        }),
      );
      if (
        extra.fieldFilters &&
        JSON.stringify(page.listCoverage.fieldFilters) !==
          JSON.stringify(extra.fieldFilters)
      )
        throw new Error('Unapplied exact field filters');
      const parent = extra.parentScope as Readonly<
        Record<string, string>
      > | null;
      const applied = page.listCoverage.parentScope;
      if (
        parent &&
        (!applied ||
          applied.relationId !== parent.relationId ||
          applied.recordId.toLowerCase() !== parent.recordId!.toLowerCase())
      )
        throw new Error('Unapplied parent scope');
      records.push(...page.records);
      if (
        page.listCoverage.hasMore &&
        (!page.records.length ||
          cursor === page.listCoverage.nextCursor ||
          records.length > 5000)
      )
        throw new Error('Incomplete stock bin read model');
      cursor = page.listCoverage.nextCursor;
    } while (cursor !== null);
    return records;
  };
  const withheld = async <T>(read: () => Promise<T>): Promise<T | null> => {
    try {
      return await read();
    } catch (error) {
      if (error instanceof SemanticQueryPolicyDeniedError) return null;
      throw error;
    }
  };
  const text = (row: SemanticRecordDto, name: string): string | null => {
    const value = row.values[field(name)];
    return typeof value === 'string' && value !== '' ? value : null;
  };
  const key = (value: string) => value.toLowerCase();

  // Where every location is: its containing location and its type.
  const parentRelation = `${ns}:relation.location_parent`;
  const index = await withheld(async () =>
    containmentIndex(
      (
        await list('locations', {
          relationLabels: [
            {
              relationId: parentRelation,
              queryId: dependency('locations').queryId,
              fieldId: field('location_code'),
            },
          ],
        })
      ).map((row): LocationContainment => ({
        recordId: row.recordId,
        parentId: row.relationLabels?.[parentRelation]?.recordId ?? null,
        typeId: text(row, 'location_type') ?? '',
      })),
    ),
  );
  const warehouseType = warehouseTypeId(ns);
  const warehouse = (location: string | null) =>
    location === null || index === null
      ? null
      : warehouseOf(location, index, warehouseType);

  const items = [
    ...new Set(
      result.records
        .map((row) => text(row, 'posted_stock_balance_item_id'))
        .filter((item): item is string => item !== null),
    ),
  ];
  // Each item's posted stock in this company, by warehouse and unit.
  const totals = new Map<string, bigint | null>();
  // Each item's default bin in each warehouse, only one inside it.
  const defaults = new Map<string, string | null>();
  for (const item of items) {
    const balances = await withheld(() =>
      list('stock', {
        fieldFilters: [
          { fieldId: field('posted_stock_balance_item_id'), value: item },
        ],
      }),
    );
    for (const balance of balances ?? []) {
      const at = warehouse(text(balance, 'posted_stock_balance_location_id'));
      const unit = text(balance, 'posted_stock_balance_unit_id');
      if (at === null || unit === null) continue;
      const total = `${key(item)}|${key(at)}|${unit}`;
      const quantity = units(
        String(balance.values[field('posted_stock_balance_posted_quantity')]),
      );
      totals.set(total, (totals.get(total) ?? 0n) + quantity);
    }
    if (balances === null) totals.set(`${key(item)}|*`, null);
    const bins = await withheld(() =>
      list('defaults', {
        parentScope: {
          relationId: `${ns}:relation.item_default_bin_item`,
          recordId: item,
        },
      }),
    );
    if (bins === null) defaults.set(`${key(item)}|*`, null);
    // One default bin per warehouse: two live ones for the same warehouse
    // name none there (never a guess between them) until one is removed.
    const named = new Map<string, string[]>();
    for (const row of bins ?? []) {
      const at = text(row, 'item_default_bin_warehouse_id');
      const bin = text(row, 'item_default_bin_bin_id');
      if (at === null || bin === null) continue;
      named.set(key(at), [...(named.get(key(at)) ?? []), bin]);
    }
    for (const [at, candidates] of named) {
      const [bin] = candidates;
      if (candidates.length !== 1 || bin === undefined) continue;
      // A bin that is not inside its warehouse is never used.
      const inside = warehouse(bin);
      if (inside === null || key(inside) !== at || key(bin) === at) continue;
      defaults.set(`${key(item)}|${at}`, bin);
    }
  }

  const rows: SemanticRecordDto[] = [];
  for (const row of result.records) {
    const values: Record<string, ImmutableJsonValue> = { ...row.values };
    const emit = (name: string, value: string | null) => {
      const target = model.resultFields[name];
      if (!target) throw new Error('Read-model output is undeclared');
      values[target] = value;
    };
    const item = text(row, 'posted_stock_balance_item_id');
    const location = text(row, 'posted_stock_balance_location_id');
    const unit = text(row, 'posted_stock_balance_unit_id');
    const at = warehouse(location);
    emit('stock_warehouse', at);
    emit(
      'stock_bin',
      at === null || location === null || key(location) === key(at)
        ? null
        : location,
    );
    const total =
      item === null || at === null || unit === null
        ? undefined
        : totals.has(`${key(item)}|*`)
          ? null
          : totals.get(`${key(item)}|${key(at)}|${unit}`);
    emit(
      'warehouse_on_hand',
      total === undefined || total === null ? null : decimal(total),
    );
    const bin =
      item === null || at === null || defaults.has(`${key(item)}|*`)
        ? null
        : (defaults.get(`${key(item)}|${key(at)}`) ?? null);
    emit('default_bin', bin);
    emit(
      'put_away_bin',
      bin === null || location === null || key(bin) === key(location)
        ? null
        : bin,
    );
    rows.push({ ...row, values });
  }
  return { ...result, records: rows };
};

/** An exact decimal as an integer of 10^-18; refuses what it cannot hold. */
function units(value: string): bigint {
  const match = /^(-?)(0|[1-9][0-9]*)(?:\.([0-9]{1,18}))?$/u.exec(value);
  if (!match) throw new Error('Stock bin read model read a non-decimal');
  const magnitude = BigInt(`${match[2]!}${(match[3] ?? '').padEnd(18, '0')}`);
  return match[1] === '-' ? -magnitude : magnitude;
}

function decimal(value: bigint): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(19, '0');
  const whole = digits.slice(0, -18).replace(/^0+(?=\d)/u, '');
  const fraction = digits.slice(-18).replace(/0+$/u, '');
  const text = fraction ? `${whole}.${fraction}` : whole;
  return negative && text !== '0' ? `-${text}` : text;
}
