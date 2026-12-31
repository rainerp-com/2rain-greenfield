/** RECORD-TREE-6 on PostgreSQL: the shore of `role-tree-types.ts`, installed, with
 * the two people of `role-reads-world.ts`. */
import { readFileSync } from 'node:fs';

import type { PoolClient } from 'pg';

import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { roleReadsWorldOf } from './role-reads-world.js';
import { shore } from './role-tree-types.js';
import { releaseOf } from './time-billing-fixture.js';
import type { Person } from './time-clock-world.js';

type Row = Record<string, unknown>;
export async function roleTreeWorld(
  name: string,
  ...changes: readonly unknown[]
) {
  const { authored, said } = shore(...changes);
  if (said !== null) throw new Error(said);
  const shipped = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const w = await roleReadsWorldOf(
    name,
    releaseOf({ ...authored, package: shipped.package }),
  );
  /** In the database as this person: the question of its own statement. */
  const asked = <T>(
    who: Person,
    body: (client: PoolClient) => Promise<T>,
  ): Promise<T> =>
    w.run(who.actor, async (view) => {
      const { tenantId, environmentId, principalId } =
        trustedContextForRequestRuntimeView(view as never);
      const client = await w.admin.connect();
      try {
        await client.query('BEGIN');
        for (const [key, value] of Object.entries({
          tenant_id: tenantId,
          environment_id: environmentId,
          principal_id: principalId,
        }))
          await client.query('SELECT set_config($1, $2, true)', [
            `north_star.${key}`,
            value,
          ]);
        return await body(client);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    });
  return { ...w, asked };
}
