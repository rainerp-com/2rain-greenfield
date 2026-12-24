/**
 * STEPS-2, S2: the two locks of Issue that a list must hold before it posts
 * anything, in the order Issue by hand takes them: the customer (only a credit
 * that names an invoice takes it), then the rows, then the number series, then
 * the books. Without them a list whose slip has a cost holds the company's
 * journal counter and wants the number, while Issue by hand holds the number
 * and wants the journal: PostgreSQL then ends one of the two.
 */
import type { PoolClient } from 'pg';

interface Scope {
  readonly tenantId: string;
  readonly environmentId: string;
}

/** `lockStepKeys` and the open-item core hash this very text. */
export const counterpartyLockText = (
  { tenantId, environmentId }: Scope,
  company: string,
  counterparty: string,
): string =>
  `northstar.openitem:counterparty:${tenantId}:${environmentId}:${company}:${counterparty}`;

/** The text `platform.ledger_plan_entries` hashes for a series too. */
export const numberLockText = (
  { tenantId, environmentId }: Scope,
  company: string,
  sequence: string,
): string =>
  `northstar.openitem:number:${tenantId}:${environmentId}:${company}:${sequence}`;

/** One number series of one company, to the end of the transaction. The row of
 * the series is written by the database alone (0076), so the turn is taken on
 * this key, by Issue by hand and by a list alike. */
export async function lockIssueNumbers(
  client: PoolClient,
  scope: Scope,
  company: string,
  sequences: readonly string[],
): Promise<void> {
  for (const sequence of [...new Set(sequences)].sort())
    await client.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [numberLockText(scope, company, sequence)],
    );
}
