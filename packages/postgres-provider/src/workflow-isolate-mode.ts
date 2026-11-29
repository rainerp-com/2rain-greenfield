import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

const demoConnections = new WeakMap<Pool, WeakSet<Pool>>();

/** Store mode is installer-owned. Observe both actual scheduler connections in
 * that same database so a demo installer cannot vouch for a pilot URL. */
export async function selectLocalDemoWorkflowThread(
  installer: Pool,
  worker: Pool,
  runtime: Pool,
) {
  for (const pool of [worker, runtime]) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const nonce = randomUUID();
      const { rows } = await client.query<{ pid: number }>(
        "SELECT pg_backend_pid() AS pid, set_config('application_name', $1, true)",
        [nonce],
      );
      const result = await installer.query(
        `SELECT FROM north_star_internal.staff_store_mode
         WHERE mode = 'demo' AND EXISTS (SELECT FROM pg_stat_activity
           WHERE datname = current_database() AND pid = $1 AND application_name = $2)`,
        [rows[0]!.pid, nonce],
      );
      if (result.rowCount !== 1)
        throw new Error('Workflow thread requires the claimed demo store');
    } finally {
      try {
        await client.query('ROLLBACK');
      } finally {
        client.release();
      }
    }
  }
  const runtimes = demoConnections.get(worker) ?? new WeakSet<Pool>();
  runtimes.add(runtime);
  demoConnections.set(worker, runtimes);
}

export function workflowIsolateHost(worker: Pool, runtime: Pool) {
  return demoConnections.get(worker)?.has(runtime)
    ? 'local-demo-thread'
    : 'child-process';
}
