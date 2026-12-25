import type { PoolClient } from 'pg';

/**
 * The NOTIFY channel the staff worker listens on; its payload is always empty
 * (STAFF-DRAFTS-1 ruling 5, review R4). It is a hint only: any database login
 * can send it, it names nothing, and the worker still finds its work by its
 * own checked reads, on this wake-up or at its next regular look.
 */
export const STAFF_REVIEW_REQUEST_CHANNEL = 'northstar_staff_review_requests';

/**
 * GO-LIVE-WAIT-1: wake the staff worker for something this transaction saves
 * (an approval, say). PostgreSQL sends it when the transaction commits, so the
 * worker never looks before the row is there, and a rollback sends nothing.
 */
export async function wakeStaffWorker(
  client: Pick<PoolClient, 'query'>,
): Promise<void> {
  await client.query('SELECT pg_notify($1, $2)', [
    STAFF_REVIEW_REQUEST_CHANNEL,
    '',
  ]);
}
