// postgres-suite: postgres-154 (estimate 420 s)
/**
 * PUBLISH-RETRY-1 on PostgreSQL: an interrupted or failed verification can
 * always be tried again.
 *
 * A verification is killed outright (SIGKILL, in a child process: no
 * `finally`, no cleanup) during its scenarios, after its scenarios and before
 * its cleanup, and during its cleanup. The same change is approved again, in
 * the Customize service a person uses: the probe records the killed attempt
 * left live are archived first, through the same cleanup, and named in the
 * report; then the scenarios run and the change is approved, with no probe
 * record left live.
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
  'a verification killed during its scenarios, before its cleanup or during its cleanup is approved on the next try, with its leftovers archived first',
  { timeout: 1_200_000 },
  async () => {
    const label = 'retry-customize';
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
        const seen: Record<string, unknown>[] = [];
        try {
          for (const killAt of [
            'scenarios',
            'beforeCleanup',
            'cleanup',
          ] as const) {
            const drafted = await opened.service.draft(
              change(`Name ${killAt}`),
              'declarativeEditor',
            );
            assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            const patchId = (drafted as { patchId: string }).patchId;
            const from = await now(database.pool);
            const killed = await killChild({
              run: 'approve',
              databaseUrl,
              slug: label,
              patchId,
              killAt,
            });
            assert.equal(
              killed.signal,
              'SIGKILL',
              `${killAt}: the child was not killed: ${killed.output.slice(-800)}`,
            );
            const leftovers = await liveSince(database.pool, from);
            const retryAt = await now(database.pool);
            const reports: CleanupReport[] = [];
            const retried = await outcome(() =>
              cleanupReports.run(reports, () =>
                opened.service.approve(patchId),
              ),
            );
            const after = await liveSince(database.pool, from);
            // The retry archived nothing that existed before the killed
            // attempt started (the seeded business records among them).
            assert.deepEqual(
              await archivedOlder(database.pool, retryAt, from),
              [],
              `${killAt}: the retry archived a record that existed before the killed attempt`,
            );
            const entry = {
              killAt,
              leftovers: leftovers.length,
              retried: retried.slice(0, 600),
              reports,
              liveAfter: after.length,
            };
            console.log(`${label} ${JSON.stringify(entry)}`);
            seen.push(entry);
          }
          for (const entry of seen) {
            const { killAt, leftovers, retried, reports, liveAfter } =
              entry as {
                killAt: string;
                leftovers: number;
                retried: string;
                reports: (CleanupReport & { leftovers?: number })[];
                liveAfter: number;
              };
            assert.ok(leftovers > 0, `${killAt}: the kill left nothing live`);
            assert.match(
              retried,
              /"status":"approved"/u,
              `${killAt}: the same change was not approved on the next try: ${retried}`,
            );
            assert.equal(
              liveAfter,
              0,
              `${killAt}: probe records were left live after the retry`,
            );
            const recovery = reports.find(
              (report) => report.leftovers !== undefined,
            );
            assert.equal(
              recovery?.leftovers,
              leftovers,
              `${killAt}: the retry did not report the leftovers it archived: ${JSON.stringify(reports)}`,
            );
          }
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
