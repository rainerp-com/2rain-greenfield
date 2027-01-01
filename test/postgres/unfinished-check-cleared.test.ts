// postgres-suite: postgres-916 (estimate 300 s)
/**
 * PUBLISH-CLEAN-1 on PostgreSQL: a check before going live that is killed
 * (SIGKILL, in a child process) leaves trial records live, and they are gone
 * without another publish: at the next start of the program, and at the next
 * pass of the worker. Never those of a check that runs, never a record somebody
 * changed since, and never one that stood before. The last draft adds a record
 * type and a line table that the live version does not know.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { releaseScopeLockKey } from '../../packages/postgres-provider/src/verification-leftovers.js';
import { verificationCleanupFault } from '../../packages/postgres-provider/src/verification-cleanup-order.js';
import {
  archivedOlder,
  editAsSomeoneElse,
  killChild,
  liveSince,
  now,
  totalledOrderChange,
} from '../helpers/verification-retry.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'trial records of a check that was killed are archived by the next start and by the worker, with no publish',
  { timeout: 1_200_000 },
  async () => {
    const label = 'check-cleared';
    await withEphemeralPostgres(
      label,
      async (database) => {
        const { connection, pool } = database;
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const start = () =>
          startComposedApplication({
            databaseUrl,
            tenantSlug: label,
            port: 0,
            seedProfile: 'distributor',
          });
        let app = await start();
        const opened = await openCustomizeService({
          databaseUrl,
          tenantSlug: label,
        });
        const killed = async (
          change: unknown,
          killAt: 'scenarios' | 'beforeCleanup' | 'cleanup',
        ) => {
          const drafted = await opened.service.draft(
            change as never,
            'declarativeEditor',
          );
          assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
          const { patchId } = drafted as { patchId: string };
          const from = await now(pool);
          const child = await killChild({
            run: 'approve',
            databaseUrl,
            slug: label,
            patchId,
            killAt,
          });
          assert.equal(child.signal, 'SIGKILL', child.output.slice(-800));
          const left = await liveSince(pool, from);
          assert.ok(left.length > 0, `${killAt}: the kill left nothing live`);
          return { patchId, from, left, cleared: await now(pool) };
        };
        const relabel = (text: string) => ({
          kind: 'arrangeLayout',
          surface: 'northstar.app:surface.item_list',
          relabel: [{ field: 'northstar.app:field.item_name', label: text }],
        });
        try {
          // 1. The program starts again.
          const first = await killed(relabel('Name one'), 'scenarios');
          await app.close();
          app = await start();
          assert.deepEqual(
            await liveSince(pool, first.from),
            [],
            'trial records are live after the next start',
          );
          assert.deepEqual(
            await archivedOlder(pool, first.cleared, first.from),
            [],
            'the start archived a record that stood before the check',
          );

          // 2. The worker comes by: first while a check runs, then after it.
          const second = await killed(relabel('Name two'), 'beforeCleanup');
          const scope = (
            await pool.query<{ tenantId: string; environmentId: string }>(
              `SELECT tenant_id AS "tenantId", environment_id AS "environmentId"
                 FROM platform.active_release_pointers`,
            )
          ).rows[0]!;
          const other = await pool.connect();
          try {
            const key = [releaseScopeLockKey(scope)];
            await other.query(
              'SELECT pg_advisory_lock(hashtextextended($1, 0))',
              key,
            );
            assert.equal(await opened.service.clearUnfinishedChecks(), null);
            assert.deepEqual(
              await liveSince(pool, second.from),
              second.left,
              'the worker archived the records of a check that runs',
            );
            await other.query(
              'SELECT pg_advisory_unlock(hashtextextended($1, 0))',
              key,
            );
          } finally {
            other.release();
          }
          const [theirs] = second.left.filter((key) =>
            key.endsWith(':entity.item'),
          );
          assert.ok(theirs, 'no trial item was left');
          const [recordId, recordType] = theirs.split(' of ');
          await editAsSomeoneElse(pool, recordType!, recordId!);
          const cleared = await opened.service.clearUnfinishedChecks();
          console.log(`${label} ${JSON.stringify(cleared)}`);
          assert.deepEqual(
            await liveSince(pool, second.from),
            [theirs],
            'the worker left trial records live, or took one that somebody changed',
          );
          assert.equal(cleared?.archived, second.left.length - 1);
          assert.equal(cleared?.touched.length, 1);
          assert.deepEqual(
            await archivedOlder(pool, second.cleared, second.from),
            [],
            'the worker archived a record that stood before the check',
          );
          assert.equal(await opened.service.clearUnfinishedChecks(), null);

          // 3. Types the live version does not know; found from where the last
          // look ended, and the draft can still be approved.
          const third = await killed(totalledOrderChange().change, 'cleanup');
          assert.ok(
            third.left.some((key) => key.includes('custom_totalled_order')),
            'no trial record of the new type was left',
          );
          const at = performance.now();
          const cut = await verificationCleanupFault.run(
            (archived) => {
              if (archived >= 3) throw new Error('cut off');
            },
            () => opened.service.clearUnfinishedChecks({ now: at }),
          );
          assert.ok(
            cut && cut.left.length > 0 && cut.archived > 0,
            'a later look did not find what the next check left',
          );
          assert.match(Object.values(cut.reasons).join(), /cut off/u);
          assert.equal(
            await opened.service.clearUnfinishedChecks({ now: at + 1000 }),
            null,
            'what could not be archived was tried again at once',
          );
          const began = Date.now();
          const last = await opened.service.clearUnfinishedChecks({
            now: at + 60_000,
          });
          console.log(
            `${label} new type ${JSON.stringify(last)} in ${String(Date.now() - began)} ms`,
          );
          assert.deepEqual(
            await liveSince(pool, third.from),
            [],
            'trial records of a type the live version does not know stayed live',
          );
          assert.equal(last?.archived, cut.left.length);
          const approved = await opened.service.approve(third.patchId);
          assert.equal(approved.status, 'approved', JSON.stringify(approved));
          assert.deepEqual(await liveSince(pool, third.from), []);
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
