/** `lockStepKeys` and the open-item core hash this very text. */
export const counterpartyLockText = ({ tenantId, environmentId }, company, counterparty) => `northstar.openitem:counterparty:${tenantId}:${environmentId}:${company}:${counterparty}`;
/** The text `platform.ledger_plan_entries` hashes for a series too. */
export const numberLockText = ({ tenantId, environmentId }, company, sequence) => `northstar.openitem:number:${tenantId}:${environmentId}:${company}:${sequence}`;
/** One number series of one company, to the end of the transaction. The row of
 * the series is written by the database alone (0076), so the turn is taken on
 * this key, by Issue by hand and by a list alike. */
export async function lockIssueNumbers(client, scope, company, sequences) {
    for (const sequence of [...new Set(sequences)].sort())
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [numberLockText(scope, company, sequence)]);
}
