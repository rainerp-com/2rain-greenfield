// postgres-suite: postgres-165 (estimate 300 s)
/**
 * PUBLISH-RETRY-1 on PostgreSQL, item 3 (split from verification-retry, which
 * ran over 5 minutes alone): an abandoned draft's leftovers (another release
 * id) are archived at the next verification of the application, by the same
 * rule, before its scenarios; and the abandoned draft is still approvable.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  cleanupReports,
  type CleanupReport,
} from '../../packages/postgres-provider/src/verification-cleanup-order.js';
import {
  archivedOlder,
  killChild,
  liveSince,
  now,
} from '../helpers/verification-retry.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

async function outcome(run: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify(await run());
  } catch (error) {
    return `threw: ${String((error as Error)?.message ?? error)}`;
  }
}

test(
  "an abandoned draft's leftovers are archived at the next verification of the application, and the abandoned draft is still approvable",
  { timeout: 900_000 },
  async () => {
    const label = 'retry-abandoned';
    const change = (text: string) =>
      ({
        kind: 'arrangeLayout',
        surface: 'northstar.app:surface.item_list',
        relabel: [{ field: 'northstar.app:field.item_name', label: text }],
      }) as const;
    await withEphemeralPostgres(
      label,
      async (database) => {
        const { connection } = database;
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
          // Item 3: an abandoned draft's leftovers (another release id) are
          // archived at the next verification of the application, by the
          // same rule, before its scenarios.
          const abandoned = await opened.service.draft(
            change('Name abandoned'),
            'declarativeEditor',
          );
          const abandonedId = (abandoned as { patchId: string }).patchId;
          const from = await now(database.pool);
          const killed = await killChild({
            run: 'approve',
            databaseUrl,
            slug: label,
            patchId: abandonedId,
            killAt: 'beforeCleanup',
          });
          assert.equal(killed.signal, 'SIGKILL', killed.output.slice(-800));
          const leftovers = await liveSince(database.pool, from);
          assert.ok(leftovers.length > 0);
          const next = await opened.service.draft(
            change('Name next'),
            'declarativeEditor',
          );
          const nextAt = await now(database.pool);
          const reports: CleanupReport[] = [];
          const approved = await outcome(() =>
            cleanupReports.run(reports, () =>
              opened.service.approve((next as { patchId: string }).patchId),
            ),
          );
          console.log(
            `${label} abandoned ${JSON.stringify({ leftovers: leftovers.length, approved: approved.slice(0, 300), reports })}`,
          );
          assert.match(approved, /"status":"approved"/u, approved);
          assert.equal(
            reports.find((report) => report.leftovers !== undefined)?.leftovers,
            leftovers.length,
            "the next verification did not archive the abandoned draft's leftovers",
          );
          assert.deepEqual(await liveSince(database.pool, from), []);
          assert.deepEqual(
            await archivedOlder(database.pool, nextAt, from),
            [],
            'the next verification archived a record that existed before the abandoned attempt',
          );
          // The abandoned draft is still approvable: its records are
          // archived (by the other release's verification), so its retry
          // finds no leftover, and its own probe tokens take a fresh salt.
          const again = await outcome(() =>
            opened.service.approve(abandonedId),
          );
          assert.match(again, /"status":"approved"/u, again);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
