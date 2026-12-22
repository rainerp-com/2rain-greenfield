// WORKER-POOLS-1: a deployed service run as its own process, so that "it is
// still up" is the process itself and not a proxy, and database backends that
// can be ended under it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import type pg from 'pg';

export function startService(
  args: readonly string[],
  env: Record<string, string>,
) {
  const child = spawn(process.execPath, ['--import', 'tsx', ...args], {
    env: { ...process.env, ...env },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr.on('data', (data: Buffer) => {
    stderr += data.toString();
  });
  const exited = () => child.exitCode !== null || child.signalCode !== null;
  return {
    stderr: () => stderr,
    assertAlive(when: string) {
      assert.ok(!exited(), `the service process ended ${when}: ${stderr}`);
    },
    async stop() {
      if (exited()) return;
      const closed = once(child, 'exit');
      child.kill('SIGTERM');
      await closed;
    },
  };
}
export type Service = ReturnType<typeof startService>;

/** Waits for a fact; a service that ended is reported at once. */
export async function until<T>(
  service: Service,
  what: string,
  read: () => Promise<T | undefined | false>,
): Promise<T> {
  // ~60 s of pauses; no wall clock is read.
  for (let attempt = 0; attempt < 1200; attempt++) {
    service.assertAlive(`while waiting for ${what}`);
    const value = await read();
    if (value) return value;
    await sleep(50);
  }
  return assert.fail(`timed out waiting for ${what}: ${service.stderr()}`);
}

export async function backends(
  pool: pg.Pool,
  /** A database login, or one process's application_name. */
  name: string,
  waitingOnLock = false,
) {
  const { rows } = await pool.query<{ pid: number }>(
    `SELECT pid FROM pg_stat_activity WHERE (usename=$1 OR application_name=$1)
       AND ($2::boolean IS FALSE OR wait_event_type='Lock')`,
    [name, waitingOnLock],
  );
  return rows.map((row) => row.pid);
}

/** Ends every backend of the login, as a database restart does. */
export async function endBackends(
  pool: pg.Pool,
  service: Service,
  login: string,
) {
  const pids = await backends(pool, login);
  assert.ok(pids.length, `${login} had no connection to end`);
  await pool.query(
    'SELECT pg_terminate_backend(pid) FROM unnest($1::int[]) pid',
    [pids],
  );
  await until(service, `${login} backends to end`, async () => {
    const left = await backends(pool, login);
    return pids.every((pid) => !left.includes(pid));
  });
  // Time for the ended connection's error to reach the process.
  await sleep(500);
}
