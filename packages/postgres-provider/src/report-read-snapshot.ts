/**
 * RB-3a I0: no report, export, card, schedule or AI read writes a ledger,
 * stock or booking row. Every report fact read runs here, inside the request's
 * REPEATABLE READ snapshot, which is READ ONLY: a write sent through it fails
 * at the database (SQLSTATE 25006), whatever the SQL says.
 *
 * Outside this read, a report's only write is its export receipt, recorded
 * through the trust path (an audit row, never a business row).
 */
import type { Pool, PoolClient } from 'pg';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import {
  heldNow,
  ReadSnapshotPolicyChangedError,
  readsAreLent,
  withReadSnapshot,
  withTrustedRequestCheck,
  withTrustedRequestRead,
  type ReadSnapshotHandle,
} from './request-context.js';

export function withReportReadSnapshot<T>(
  pool: Pool,
  context: TrustedRequestContext,
  run: (client: PoolClient, held: ReadSnapshotHandle) => Promise<T>,
): Promise<T> {
  return withReportSnapshot(pool, context, (read) => read(run));
}
/** The same for a report of several reads: all of them, and every read made
 * between them, see the one snapshot. */
export function withReportSnapshot<T>(
  pool: Pool,
  context: TrustedRequestContext,
  work: (
    read: <R>(
      run: (client: PoolClient, held: ReadSnapshotHandle) => Promise<R>,
    ) => Promise<R>,
  ) => Promise<T>,
): Promise<T> {
  // CLOSE-LIST-1: a press that reads a list while it is made reads on its own
  // connection, where its locks are held and its own work is seen. Each read is
  // a savepoint that is rolled back, so nothing it wrote could stay.
  if (readsAreLent(pool, context))
    return work((run) =>
      withTrustedRequestCheck(pool, context, async (client) =>
        run(client, await heldNow(client, context)),
      ),
    );
  return withReadSnapshot(
    pool,
    () =>
      work((run) =>
        withTrustedRequestRead(pool, context, async (client, held) => {
          if (!held) throw new Error('Report snapshot unavailable');
          return run(client, held);
        }),
      ),
    { retry: false },
  );
}

/** YEAR-SLIPS-1: whether a snapshot ended because the state of rights moved. */
export const readSnapshotGone = (error: unknown): boolean =>
  error instanceof ReadSnapshotPolicyChangedError;
