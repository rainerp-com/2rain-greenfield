/**
 * WRITE-FENCE-1: posting entries take the pointer generation that admitted
 * the request. A test that posts directly (no request view) admits under the
 * generation live when it posts: read through the service's own pool, in the
 * context's tenant environment.
 */
import type { Pool } from 'pg';

import type {
  PostgresInventoryPostingService,
  PostingAdmission,
} from '../../packages/postgres-provider/src/inventory-posting-service.js';

export async function liveAdmission(
  service: PostgresInventoryPostingService,
  context: {
    readonly tenantId: string;
    readonly environmentId: string;
    readonly principalId: string;
  },
): Promise<PostingAdmission> {
  const pool = Reflect.get(service, 'pool') as Pool;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true),
              set_config('north_star.principal_id', $3, true)`,
      [context.tenantId, context.environmentId, context.principalId],
    );
    const result = await client.query<{ pointer_id: string; fence: string }>(
      `SELECT pointer_id, fence FROM platform.active_release_pointers
        WHERE tenant_id = $1 AND environment_id = $2`,
      [context.tenantId, context.environmentId],
    );
    await client.query('COMMIT');
    const row = result.rows[0];
    if (!row) throw new Error('no active release pointer to admit under');
    return { pointerId: row.pointer_id, fence: Number(row.fence) };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
