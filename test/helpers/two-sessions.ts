import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import type { Pool } from 'pg';

/** Two presses in a forced order, and how often PostgreSQL ended one of two
 * that waited for each other. */
export function twoSessions(pool: Pool) {
  const waits = async (n: number) => {
    for (let i = 0; ; i += 1) {
      const { rows } = await pool.query<{ on: string }>(
        `SELECT wait_event AS on FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock' ORDER BY 1`,
      );
      if (rows.length >= n) return rows.map((r) => r.on);
      assert.ok(i < 400, `only ${String(rows.length)} sessions queued`);
      await sleep(25);
    }
  };
  return {
    /** `first` runs until it writes to `table`; `second` starts then. */
    inOrder: async (
      table: string,
      first: () => Promise<unknown>,
      second: () => Promise<unknown>,
      /** While both wait. */
      meanwhile?: () => Promise<unknown>,
    ) => {
      const blocker = await pool.connect();
      const both: Promise<unknown>[] = [];
      let queued: string[] = [];
      try {
        await blocker.query('BEGIN');
        await blocker.query(`LOCK TABLE ${table} IN SHARE MODE`);
        both.push(first());
        await waits(1);
        both.push(second());
        queued = await waits(2);
        await meanwhile?.();
        await blocker.query('COMMIT');
      } catch (error) {
        await blocker.query('ROLLBACK').catch(() => undefined);
        throw error;
      } finally {
        blocker.release();
        await Promise.allSettled(both);
      }
      await Promise.all(both);
      return queued;
    },
    deadlocks: async () =>
      Number(
        (
          await pool.query<{ n: string }>(
            'SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname = current_database()',
          )
        ).rows[0]!.n,
      ),
  };
}
