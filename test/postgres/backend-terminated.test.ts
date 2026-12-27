// postgres-suite: postgres-316 (estimate 124 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import type { Pool } from 'pg';

import { startErpProcess } from '../helpers/erp-process.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';

// BATCH-249G (F6): a database backend the server holds is terminated (a
// database restart, an administrator, a failover) -- once while it is idle in
// the pool and once while a request is using it. The ERP process lives, the
// request using it fails, and the next request works. Before, a connection
// checked out of the pool had no `error` listener: pg emits `error` on a
// client whose backend dies, and an unhandled `error` event ends the process.

function databaseUrl(pool: Pool): string {
  const o = pool.options as {
    user: string;
    host: string;
    port: number;
    database: string;
  };
  return `postgresql://${o.user}@${o.host}:${String(o.port)}/${o.database}`;
}

test(
  'BATCH-249G (F6): a terminated database backend, idle or busy, never ends the ERP process; the next request works',
  { timeout: 600_000 },
  async () => {
    await withOrderEntryFixture(async (fixture) => {
      const server = await startErpProcess(
        databaseUrl(fixture.pool),
        'order-entry',
      );
      const alive = () =>
        server.child.exitCode === null && server.child.signalCode === null;
      const home = async () => (await fetch(server.baseUrl)).status;
      const serverBackends = async (state: 'idle' | 'active') =>
        (
          await fixture.pool.query<{ pid: number }>(
            `SELECT pid FROM pg_stat_activity
              WHERE usename LIKE 'north_star%' AND state = $1
                AND application_name = '' AND pid <> pg_backend_pid()
                AND client_port IS NOT NULL`,
            [state],
          )
        ).rows.map((row) => row.pid);
      try {
        assert.equal(await home(), 200);
        // Idle: every idle connection of the ERP's pools is terminated.
        const idle = await serverBackends('idle');
        assert.ok(idle.length > 0, 'the server holds no idle connection');
        for (const pid of idle)
          await fixture.pool.query('SELECT pg_terminate_backend($1)', [pid]);
        await new Promise((resolve) => setTimeout(resolve, 500));
        assert.ok(
          alive(),
          `an idle backend's end ended the process:\n${server.output().slice(-2000)}`,
        );
        assert.equal(await home(), 200, 'the next request failed');

        // Busy: a request waits on a lock the test holds; its backend ends.
        const holder = await fixture.pool.connect();
        try {
          await holder.query('BEGIN');
          await holder.query(
            'LOCK TABLE platform.current_policy_epochs IN ACCESS EXCLUSIVE MODE',
          );
          const waiting = fetch(server.baseUrl).then(
            (response) => response.status,
            () => 0,
          );
          let pids: number[] = [];
          for (let i = 0; i < 300 && pids.length === 0; i++) {
            await new Promise((resolve) => setTimeout(resolve, 100));
            pids = (
              await fixture.pool.query<{ pid: number }>(
                `SELECT pid FROM pg_stat_activity
                  WHERE wait_event_type = 'Lock' AND usename LIKE 'north_star%'`,
              )
            ).rows.map((row) => row.pid);
          }
          assert.ok(pids.length > 0, 'no request waited on the lock');
          for (const pid of pids)
            await fixture.pool.query('SELECT pg_terminate_backend($1)', [pid]);
          await holder.query('ROLLBACK');
          const status = await waiting;
          assert.notEqual(status, 0, 'the busy request got no answer');
        } finally {
          await holder.query('ROLLBACK').catch(() => undefined);
          holder.release();
        }
        await new Promise((resolve) => setTimeout(resolve, 500));
        assert.ok(
          alive(),
          `a busy backend's end ended the process:\n${server.output().slice(-2000)}`,
        );
        assert.equal(await home(), 200, 'the next request failed');
      } finally {
        await server.kill();
      }
    });
  },
);
