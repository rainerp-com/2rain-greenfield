/**
 * BATCH-291: the record types of the stock module, each named here once, so that
 * what reads stock spells none of them. A company's own types are never here.
 */
const part = (local: string) => ({
  /** Whether an ID is this one's, in whatever namespace. */
  is: (id: unknown): boolean => String(id).endsWith(`:entity.${local}`),
  in: (namespace: string): string => `${namespace}:entity.${local}`,
  /** Whether an ID is of the query that lists them. */
  listed: (id: unknown): boolean => String(id).endsWith(`:query.${local}_list`),
});
export const STOCK_PART = {
  thing: part('item'),
  place: part('location'),
  partner: part('party'),
  move: part('inventory_movement'),
  lies: part('posted_stock_balance'),
  kept: part('reservation'),
} as const;
