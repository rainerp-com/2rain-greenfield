import type { Pool } from 'pg';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { frozenCostBook, type FrozenCost } from './document-stock-cost.js';
import type { CostMovement, FrozenCostBook } from './inventory-valuation.js';
import {
  MODULE_RUNTIME_READ_ROLE,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { withTrustedRequestRead } from './request-context.js';

/**
 * OWNER-DISTRIBUTION-1: the costs frozen when stock documents of record types
 * built on Customize were posted, for the inventory value page. It is the
 * posting kernel's own read (`inventory_book_history`): the database answers
 * only for a valued stock action of the active release whose every cost input
 * this person may read in this company, and withholds a damaged book. No
 * answer leaves those units stated as unvalued; nothing is estimated.
 */
export async function readFrozenCostBook(
  pool: Pool,
  view: RequestRuntimeView,
  company: string,
  history: readonly CostMovement[],
): Promise<FrozenCostBook | undefined> {
  if (!history.some((m) => m.sourceType === 'documentStock')) return undefined;
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).flatMap((operation) => {
    const posting =
      'documentPosting' in operation ? operation.documentPosting : undefined;
    return operation.lifecycle === 'active' &&
      posting &&
      'costing' in posting &&
      (posting.costing === 'movingAverage' || posting.costing === 'actual')
      ? [operation.operationId]
      : [];
  });
  if (!operations.length) return undefined;
  const book = await withTrustedRequestRead(
    pool,
    trustedContextForRequestRuntimeView(view),
    (client, snapshot) => {
      const read = async () => {
        // Each action has its own read grants and its own accounts, so one
        // that this person or company cannot use says nothing of the next.
        for (const operationId of operations) {
          const { rows } = await client.query<{
            book: {
              facts: Record<string, FrozenCost | null>;
              minorUnits: Record<string, number>;
            } | null;
          }>(
            'SELECT north_star_internal.inventory_book_history($1,$2,$3) AS book',
            [operationId, company, view.release.releaseId],
          );
          if (rows[0]?.book) return rows[0].book;
        }
        return undefined;
      };
      return snapshot ? read() : withModuleRuntimeRole(client, read);
    },
    MODULE_RUNTIME_READ_ROLE,
  );
  if (!book) return undefined;
  return frozenCostBook(
    new Map(
      Object.entries(book.facts).filter(
        (entry): entry is [string, FrozenCost] => entry[1] !== null,
      ),
    ),
    book.minorUnits,
  );
}
