import test from 'node:test';
import { resolve } from 'node:path';
import { loadMigrations, runMigrations } from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
test('migrates', async () => {
  await withEphemeralPostgres('steps-mig', async ({ pool, connection }) => {
    await runMigrations(pool as never, await loadMigrations(resolve('db/migrations')));
    const { rows } = await pool.query("SELECT proname||'('||coalesce(proacl::text,'default')||')' AS p FROM pg_proc WHERE proname LIKE 'move_approval%' ORDER BY 1");
    process.stderr.write(rows.map((r: any)=>r.p).join('\n')+'\n'); void connection;
  });
});
