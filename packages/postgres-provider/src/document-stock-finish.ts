/**
 * MAKE-STOCK-1: what an order cost, for the goods made on it. The database
 * works the figures out from the journal (`stock_finish_review`); this asks it
 * in the review and again under the locks, and says its refusals in words.
 */
import type { PoolClient } from 'pg';
import {
  stockFinishSentence,
  type FinishPlan,
  type FinishUndoPlan,
} from '../../canonical-model/src/stock-finish.js';
import type {
  DocumentStockBinding,
  DocumentStockLine,
} from './document-stock.js';
import { unavailable } from './document-stock.js';
import type { CostMovement } from './inventory-valuation.js';
import { InventoryPostingError } from './inventory-posting-error.js';

export type GatheredCost = FinishPlan | FinishUndoPlan;

const refused = (message: string): never => {
  throw new InventoryPostingError(
    'INVENTORY_STOCK_ACCOUNTING_REFUSED',
    stockFinishSentence(message) ??
      stockFinishSentence('stockFinish.unavailable')!,
  );
};

/** The one line of a finish, or the reason there is not one. */
export async function readGatheredCost(
  client: PoolClient,
  binding: DocumentStockBinding,
  company: string,
  releaseId: string,
  proposed: readonly CostMovement[],
  lines: readonly DocumentStockLine[],
  original: string | undefined,
): Promise<GatheredCost> {
  const [line] = lines;
  const [movement] = proposed;
  if (!line || !movement || lines.length !== 1)
    return refused('stockFinish.oneLine');
  if (binding.gathered === 'undo' && !original) return unavailable();
  // A refusal inside a confirmed list, or a review, must leave the
  // transaction usable: the read stands in a savepoint of its own.
  await client.query('SAVEPOINT stock_finish_read');
  try {
    const { rows } = await client.query<{ plan: GatheredCost | null }>(
      'SELECT north_star_internal.stock_finish_review($1,$2,$3,$4,$5,$6,$7,$8) AS plan',
      [
        binding.dependencies.operationId,
        company,
        releaseId,
        binding.gathered === 'undo' ? original : null,
        line.costId,
        line.itemId,
        line.quantity,
        movement.effectiveAt,
      ],
    );
    await client.query('RELEASE SAVEPOINT stock_finish_read');
    return rows[0]?.plan ?? unavailable();
  } catch (error) {
    if (error instanceof InventoryPostingError) throw error;
    const message = error instanceof Error ? error.message : '';
    if (!stockFinishSentence(message)) throw error;
    await client.query('ROLLBACK TO SAVEPOINT stock_finish_read');
    return refused(message);
  }
}
