import type { Pool } from 'pg';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  addedCostEntries,
  frozenCostBook,
  type AddedCost,
  type FrozenCost,
} from './document-stock-cost.js';
import type { CostMovement, FrozenCostBook } from './inventory-valuation.js';
import {
  MODULE_RUNTIME_READ_ROLE,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';

const DIFFERENCES: ReadonlySet<string> = new Set([
  'inventoryTransaction',
  'stockCount',
]);

/**
 * OWNER-DISTRIBUTION-1: the costs stored when stock was posted, for the
 * inventory value page. The database (`inventory_value_costs`) judges each
 * movement by the action that posted it: a cost is given only to a person who
 * may read every input of that action in this company, and a damaged book is
 * withheld whole. An item with any cost withheld is stated from none of its
 * stored costs, because its average would give the withheld one away; its
 * units stay unvalued, as without a book. Nothing is estimated.
 */
export async function readFrozenCostBook(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  history: readonly CostMovement[],
): Promise<FrozenCostBook | undefined> {
  // COUNT-BOOKS-1: a count or adjustment may be the only one with a stored
  // cost. Without any, everything is stated as if there were no book.
  const documents = history.some((m) => m.sourceType === 'documentStock');
  if (!documents && !history.some((m) => DIFFERENCES.has(m.sourceType)))
    return undefined;
  const book = await withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client, snapshot) => {
      const read = async () => {
        const { rows } = await client.query<{
          book: {
            facts: Record<string, FrozenCost | null>;
            withheld: string[];
            minorUnits: Record<string, number>;
            additions?: AddedCost[];
          } | null;
        }>('SELECT north_star_internal.inventory_value_costs($1,$2) AS book', [
          company,
          view.release.releaseId,
        ]);
        return rows[0]?.book ?? undefined;
      };
      return snapshot ? read() : withModuleRuntimeRole(client, read);
    },
    MODULE_RUNTIME_READ_ROLE,
  );
  return book &&
    (documents || Object.values(book.facts).some((cost) => cost !== null))
    ? readableCostBook(book, history)
    : undefined;
}

/** The book without any item that has a cost this person may not read. */
export function readableCostBook(
  book: {
    facts: Readonly<Record<string, FrozenCost | null>>;
    withheld: readonly string[];
    minorUnits: Readonly<Record<string, number>>;
    additions?: readonly AddedCost[];
  },
  history: readonly CostMovement[],
): FrozenCostBook {
  const hidden = new Set(book.withheld);
  const withheldItems = new Set(
    history.filter((m) => hidden.has(m.id)).map((m) => m.item),
  );
  const left = new Set(
    history.filter((m) => withheldItems.has(m.item)).map((m) => m.id),
  );
  // FREIGHT-COST-1: costs added to received lines, for the same items only.
  const added = addedCostEntries(
    (book.additions ?? []).filter((a) => !withheldItems.has(a.item)),
  );
  return {
    ...frozenCostBook(
      new Map([
        ...Object.entries(book.facts).filter(
          (entry): entry is [string, FrozenCost] =>
            entry[1] !== null && !left.has(entry[0]),
        ),
        ...added.facts,
      ]),
      book.minorUnits,
    ),
    added: added.movements,
    withheldItems,
  };
}
