/** Only the fixture can supply a chosen ID. Change a few in a private
 * transaction, ask the real billing readers as the runtime, then roll back. */
import assert from 'node:assert/strict';
import pg from 'pg';
import {
  columnOf,
  entityOf,
} from '../../packages/postgres-provider/src/billed-stands.js';
import { storageOf } from '../../packages/postgres-provider/src/charge-so-far.js';
import { fulfillmentTable } from '../../packages/postgres-provider/src/fulfillment.js';
import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import type { PressStepRead } from '../../packages/postgres-provider/src/press-steps.js';
import { setTrustedIdentity } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { entity, relation } from './proof-names.js';
import type { RepairWorld } from './proof2-repair-world.js';

export async function withBillingTwins<T>(
  w: Pick<RepairWorld, 'pool' | 'app' | 'company'>,
  twins: readonly { type: string; from: string; to: string; parent?: string }[],
  run: (
    read: Pick<PressStepRead, 'client' | 'view' | 'storage' | 'under'> & {
      company: string;
    },
  ) => Promise<T>,
) {
  return w.app.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    async (view) => {
      const { host, port, database } = w.pool.options;
      const runtime = new pg.Pool({
        host,
        port,
        database,
        user: 'north_star_runtime',
      });
      const client = await w.pool.connect();
      try {
        const storage = await storageOf(runtime, view);
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role='replica'");
        for (const { type, from, to, parent } of twins) {
          const record = entityOf(storage, entity(type));
          const link = parent
            ? `, ${columnOf(storage, record, relation(`${type}_parent`))}=$6`
            : '';
          const result = await client.query(
            `UPDATE ${fulfillmentTable(record)} SET record_id=$1${link}
            WHERE tenant_id=$2 AND environment_id=$3 AND legal_entity_id=$4 AND record_id=$5`,
            [
              to,
              view.tenantId,
              view.environmentId,
              w.company,
              from,
              ...(parent ? [parent] : []),
            ],
          );
          assert.equal(result.rowCount, 1, type);
        }
        await client.query("SET LOCAL session_replication_role='origin'");
        await client.query(
          'SET LOCAL SESSION AUTHORIZATION north_star_runtime',
        );
        await setTrustedIdentity(
          client,
          trustedContextForRequestRuntimeView(view),
        );
        return await run({
          client,
          storage,
          view,
          company: w.company,
          under: (read) => withModuleRuntimeRole(client, read),
        });
      } finally {
        await client.query('ROLLBACK');
        client.release();
        await runtime.end();
      }
    },
  );
}
