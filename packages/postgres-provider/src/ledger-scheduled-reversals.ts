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

/** One line per obligation a pass held; the row keeps the reason for the read. */
export function heldReversalLine(outcome: ScheduledReversalOutcome): string {
  return `LEDGER_REVERSAL_HELD company=${outcome.companyId} original=${outcome.originalEntryId} reason=${JSON.stringify(outcome.reason ?? '')}\n`;
}

export function registerScheduledReversalWork(
  pool: Pool,
  report: (line: string) => void = (line) => process.stderr.write(line),
) {
  return {
    async poll() {
      const failures: unknown[] = [];
      for (const scope of await workerScopes(pool)) {
        try {
          for (const outcome of await postDueReversals(pool, scope))
            if (outcome.state === 'held') report(heldReversalLine(outcome));
        } catch (error) {
          failures.push(error);
        }
      }
      if (failures.length)
        throw new AggregateError(failures, 'Scheduled reversal poll failed');
    },
  };
}
