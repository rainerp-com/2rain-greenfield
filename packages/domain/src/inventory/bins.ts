import { INVENTORY_READ_MODEL_BINDINGS } from './workspace.js';

/**
 * INV-BINS-1 (INV-VALUATION B7): stock by warehouse and bin. A bin is a
 * location inside a warehouse (ADR-0069), so this adds no stock dimension:
 * every posted balance stays at its own location, and this read names the
 * warehouse it is in (`warehouseOf`), the bin when the location is not the
 * warehouse itself, what the item holds in that whole warehouse, and the
 * item's default bin there.
 *
 * The query is a copy of the posted stock List's, so that List stays exactly
 * as it is; its read model reads the item's posted stock (in the page's
 * company), its default bins and, by id, the locations they are at and those
 * around them -- each under current policy, never every location.
 */
export const STOCK_BIN_READ_MODEL_BINDING =
  INVENTORY_READ_MODEL_BINDINGS.stockBin;

/** The query's own local name. */
export const STOCK_BIN_QUERY = 'posted_stock_bin_list' as const;

/**
 * The read model's outputs: the warehouse and bin the stock is in, the item's
 * on hand in that whole warehouse, its default bin there (only one inside the
 * warehouse), and the bin a put-away takes it to (that default bin, unless the
 * stock is already in it).
 */
export const STOCK_BIN_OUTPUTS = [
  'stock_warehouse',
  'stock_bin',
  'warehouse_on_hand',
  'default_bin',
  'put_away_bin',
] as const;

export function stockBinQueries(
  namespace: string,
  queries: readonly Record<string, unknown>[],
): Record<string, unknown>[] {
  const named = (local: string) =>
    queries.find((query) => query.queryId === `${namespace}:query.${local}`);
  const source = named('posted_stock_balance_list');
  if (!source || !named('location_get') || !named('item_default_bin_list'))
    return [];
  const ref = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: 'v6',
    targetId,
  });
  const clone = JSON.parse(
    JSON.stringify(source)
      .replaceAll(
        `${namespace}:query.posted_stock_balance_list`,
        `${namespace}:query.${STOCK_BIN_QUERY}`,
      )
      .replaceAll(
        'selection.posted_stock_balance_list_',
        `selection.${STOCK_BIN_QUERY}_`,
      )
      .replaceAll(
        'parameter.posted_stock_balance_list_',
        `parameter.${STOCK_BIN_QUERY}_`,
      ),
  ) as Record<string, unknown>;
  return [
    {
      ...clone,
      readModel: {
        capability: ref(
          'capabilityReference',
          'northstar.inventory:capability.posting',
        ),
        binding: STOCK_BIN_READ_MODEL_BINDING,
        queries: {
          stock: ref(
            'queryReference',
            `${namespace}:query.posted_stock_balance_list`,
          ),
          // Each location the item's stock is at, and those around it, read
          // by id: never every location in the tenant.
          location: ref('queryReference', `${namespace}:query.location_get`),
          defaults: ref(
            'queryReference',
            `${namespace}:query.item_default_bin_list`,
          ),
        },
        resultFields: Object.fromEntries(
          STOCK_BIN_OUTPUTS.map((key) => [key, `${namespace}:metric.${key}`]),
        ),
      },
    },
  ];
}
