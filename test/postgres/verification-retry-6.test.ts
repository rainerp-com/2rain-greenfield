// postgres-suite: postgres-166 (estimate 300 s)
/**
 * PUBLISH-RETRY-1, second review round (found by the H3 test): a change that
 * adds a stored computation is admitted only while its record type holds no
 * live row. A check of such a change, killed after its scenarios, leaves its
 * own probe rows live in that record type, and the retry of the same change
 * was refused for good ("A stored computed value cannot be added or changed
 * on a record type that already has records"). The approval-time check now
 * leaves out rows proven (by change documents) to be this release's own
 * probe leftovers, which the check's recovery then archives; the activation
 * kernel checks again under the swap with nothing left out.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  archivedOlder,
  killChild,
  liveSince,
  now,
  totalledOrderChange,
} from '../helpers/verification-retry.js';

async function outcome(run: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await run());
  } catch (error) {
    return `threw: ${String((error as Error)?.message ?? error)}`;
  }
}

test(
  'a killed check of a change that adds a stored computation is approved and activated on the retry',
  { timeout: 900_000 },
  async () => {
    const label = 'retry-stored';
    const { order, change } = totalledOrderChange();
    await withEphemeralPostgres(
      label,
      async (database) => {
        const { connection, pool } = database;
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const app = await startComposedApplication({
          databaseUrl,
          tenantSlug: label,
          port: 0,
          seedProfile: 'distributor',
        });
        const opened = await openCustomizeService({
          databaseUrl,
          tenantSlug: label,
        });
        try {
          const drafted = await opened.service.draft(
            change as Parameters<typeof opened.service.draft>[0],
            'declarativeEditor',
          );
          assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
          const patchId = (drafted as { patchId: string }).patchId;
          const from = await now(pool);
          const killed = await killChild({
            run: 'approve',
            databaseUrl,
            slug: label,
            patchId,
            killAt: 'beforeCleanup',
          });
          assert.equal(
            killed.signal,
            'SIGKILL',
            `the child was not killed: ${killed.output.slice(-800)}`,
          );
          const leftovers = await liveSince(pool, from);
          assert.ok(
            leftovers.some((key) => key.endsWith(` of ${order}`)),
            'precondition: no probe record of the record type the stored computation governs was left live',
          );
          const retryAt = await now(pool);
          const retried = await outcome(() => opened.service.approve(patchId));
          console.log(`${label} retried ${retried.slice(0, 600)}`);
          assert.match(
            retried,
            /"status":"approved"/u,
            `a killed check of a change adding a stored computation is not approved on the retry: ${retried.slice(0, 800)}`,
          );
          assert.deepEqual(
            await liveSince(pool, from),
            [],
            'probe records were left live after the retry',
          );
          assert.deepEqual(
            await archivedOlder(pool, retryAt, from),
            [],
            'the retry archived a record that existed before the killed attempt',
          );
          const activated = await outcome(() =>
            opened.service.activate(patchId),
          );
          assert.match(
            activated,
            /"status":"activated"/u,
            `the retried change was not activated: ${activated.slice(0, 800)}`,
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
