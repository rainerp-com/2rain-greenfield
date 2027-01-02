// postgres-suite: postgres-507 (estimate 72 s)
/**
 * BUILT-IN-OUT-1 on PostgreSQL: a database set up with the version that still
 * shipped orders, slips and bills is not taken over. It goes on as it was, and
 * whoever installs reads why, and what to do, in a sentence.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('a database from before goes on as it was, and says why', async () => {
  await withEphemeralPostgres(
    'release-from-before',
    async ({ connection: c, pool }) => {
      const open = (release: string) =>
        startComposedApplication({
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          tenantSlug: 'release-from-before',
          compiledApplication: readCompiledRelease(release),
          port: 0,
        });
      const live = async () =>
        (
          await pool.query<{ release: string; tables: string }>(
            `SELECT p.release_id::text AS release,
                    (SELECT count(*)::text FROM pg_tables WHERE schemaname='north_star_module') AS tables
               FROM platform.active_release_pointers p`,
          )
        ).rows;
      await (await open('test/fixtures/orders-design/app.compiled')).close();
      const before = await live();
      const app = await open('apps/web/release/app.compiled');
      try {
        assert.match(
          (app.runtime.customizationUpgrade as { message?: string } | null)
            ?.message ?? '',
          /^This database was set up with an earlier version, and \d+ of its record types are not in this version any more\. Nothing in it was changed, and it goes on with the earlier version\. To use this version, set the company up again in an empty database/u,
        );
        assert.deepEqual(await live(), before);
      } finally {
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
