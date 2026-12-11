import type { Pool } from 'pg';
import {
  workerScopes,
  withWorkflowTransaction,
  type WorkflowScope,
} from './workflow-consumer.js';

/** At most this many obligations settle per environment in one pass. */
const REVERSALS_PER_PASS = 100;

export interface ScheduledReversalOutcome {
  readonly companyId: string;
  readonly originalEntryId: string;
  readonly state: 'posted' | 'held';
  readonly entryId?: string;
  readonly reason?: string;
}

/**
 * REVERSE-1: settle due reversals, one obligation per transaction (the
 * ledger's one-entry-per-transaction rule). The definer takes no business
 * input; it picks the next due obligation itself, posts the original's exact
 * mirror on the obligation's date, or holds it with the ledger's refusal.
 */
export async function postDueReversals(
  pool: Pool,
  scope: WorkflowScope,
  limit = REVERSALS_PER_PASS,
): Promise<readonly ScheduledReversalOutcome[]> {
  const outcomes: ScheduledReversalOutcome[] = [];
  while (outcomes.length < limit) {
    const outcome = await withWorkflowTransaction(
      pool,
      scope,
      async (client) =>
        (
          await client.query<{ outcome: ScheduledReversalOutcome | null }>(
            'SELECT platform.ledger_post_next_reversal() AS outcome',
          )
        ).rows[0]?.outcome ?? null,
    );
    if (!outcome) break;
    outcomes.push(outcome);
  }
  return outcomes;
}

export function registerScheduledReversalWork(pool: Pool) {
  return {
    async poll() {
      const failures: unknown[] = [];
      for (const scope of await workerScopes(pool)) {
        try {
          await postDueReversals(pool, scope);
        } catch (error) {
          failures.push(error);
        }
      }
      if (failures.length)
        throw new AggregateError(failures, 'Scheduled reversal poll failed');
    },
  };
}
