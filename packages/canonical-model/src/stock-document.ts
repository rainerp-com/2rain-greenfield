import { postsStockDifference } from './stock-difference.js';

/** The one name of the ordinary stock document; its actions are named after it. */
const STOCK_DOCUMENT = 'inventory_transaction';

export interface StockDocument<T> {
  readonly namespace: string;
  readonly entityId: string;
  /** Posts it, by a person's own yes. */
  readonly post: T;
  readonly create: string;
  readonly createLine: string;
}

/**
 * INTERCO-STOCK-1: the stock document of a design by which goods are taken out
 * or put in, and the actions that make and post one; null where a design has
 * them no more. Read by the catalogue and by the engine alike. It looks four
 * actions up by their IDs and walks nothing.
 */
export function stockDocumentOf<T extends object>(
  /** The namespaces the design's own IDs start with. */
  namespaces: Iterable<string>,
  /** A live operation by its ID. */
  operation: (operationId: string) => T | undefined,
): StockDocument<T> | null {
  for (const namespace of new Set(namespaces)) {
    const of = `${namespace}:operation.${STOCK_DOCUMENT}`;
    const post = operation(`${of}_post`);
    if (
      post &&
      posts(post) &&
      operation(`${of}_create`) &&
      operation(`${of}_line_create`)
    )
      return {
        namespace,
        entityId: `${namespace}:entity.${STOCK_DOCUMENT}`,
        post,
        create: `${of}_create`,
        createLine: `${of}_line_create`,
      };
  }
  return null;
}
const posts = (operation: object): boolean =>
  'effect' in operation &&
  postsStockDifference(operation as Parameters<typeof postsStockDifference>[0]);
