/**
 * READ-STOCK-REASON-1, the reader's own case (copy into test/postgres to run):
 * two customers in one database. The installer gives the first company of each
 * the same ID, so only the customer tells them apart.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { seatStaffAccount } from '../helpers/stock-tracking-owner.js';

const COMPANY = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;

test('the reader: two customers', { timeout: 600_000 }, async () =>
  withEphemeralPostgres(
    'reader-customers',
    async ({ connection, pool }) => {
      const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
      const start = async (tenantSlug: string) => {
        const app = await startComposedApplication({
          databaseUrl,
          tenantSlug,
          port: 0,
        });
        const { tenantId, environmentId } = app.runtime.identity;
        await app.close();
        return { tenantId, environmentId };
      };
      const one = await start('reader-one');
      const two = await start('reader-two');
      assert.notEqual(one.tenantId, two.tenantId);
      const owner = await seatStaffAccount(pool, one, 'staff-owner');
      const call = async (
        at: typeof one,
        who: string,
        sql: string,
        args: unknown[] = [],
      ) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL ROLE north_star_runtime');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
            [at.tenantId, at.environmentId, who],
          );
          const { rows } = await client.query(sql, args);
          await client.query('COMMIT');
          return rows;
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally {
          client.release();
        }
      };
      const asked = async () =>
        Object.fromEntries(
          (
            await pool.query<{ t: string; a: string }>(
              'SELECT tenant_id::text AS t,adjustment_reason_requirement AS a FROM platform.inventory_posting_configurations WHERE legal_entity_id=$1',
              [COMPANY],
            )
          ).rows.map(({ t, a }) => [t, a]),
        );
      const SET = 'SELECT platform.stock_reason_set($1,true)';
      await call(one, owner, SET, [COMPANY]);
      assert.deepEqual(await asked(), {
        [one.tenantId]: 'codeAndNarrative',
        [two.tenantId]: 'codeOnly',
      });
      // The owner of one is nobody in the other, by any scope he names.
      await assert.rejects(call(two, owner, SET, [COMPANY]), /ownerOnly/u);
      assert.deepEqual(
        await call(two, owner, 'SELECT * FROM platform.stock_reasons_shown()'),
        [],
      );
      // The other's own owner sees no history of the first.
      const other = await seatStaffAccount(pool, two, 'staff-owner');
      assert.deepEqual(
        (await call(two, other, 'SELECT asks,changes FROM platform.stock_reasons_shown()')),
        [{ asks: false, changes: [] }],
      );
      await assert.rejects(call(one, owner, SET, [randomUUID()]), /companyUnknown/u);
      // Both start again, as they chose.
      await start('reader-one');
      await start('reader-two');
      assert.deepEqual(await asked(), {
        [one.tenantId]: 'codeAndNarrative',
        [two.tenantId]: 'codeOnly',
      });
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
