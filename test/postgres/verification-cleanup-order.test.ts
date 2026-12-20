// postgres-suite: postgres-140 (estimate 420 s)
/**
 * PUBLISH-SPEED-3-CLEANUP on PostgreSQL: release verification archives its
 * probe records in dependency order on three workers, and that changes no
 * outcome.
 *
 * The combined business's first change is drafted twice through the Customize
 * service a person uses: one candidate, two release ids. Approval verifies a
 * candidate; one approval runs the serial cleanup (one group, newest first:
 * the cleanup before this packet), the other the scheduled cleanup. Approval
 * writes no business data, so after each:
 *
 * - no live probe row remains: every module table holds exactly the live rows
 *   it held before the approval;
 * - the scheduled run archived the same records and wrote the same audit rows
 *   as the serial run: per table, the same number of archived rows, and per
 *   record type and operation, the same number of change documents and
 *   operation receipts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { serialVerificationCleanup } from '../../packages/postgres-provider/src/verification-cleanup-order.js';
import { combinedBatches } from '../helpers/combined-business-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

interface Snapshot {
  /** table -> [live, archived] */
  readonly rows: Readonly<Record<string, readonly [number, number]>>;
  /** `record type | action` -> change documents */
  readonly changes: Readonly<Record<string, number>>;
  /** action -> operation receipts */
  readonly receipts: Readonly<Record<string, number>>;
}

async function snapshot(pool: pg.Pool): Promise<Snapshot> {
  const tables = await pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = 'archived_at'
      ORDER BY table_name`,
  );
  const rows: Record<string, readonly [number, number]> = {};
  for (const { table_name } of tables.rows) {
    const counted = await pool.query<{ live: number; archived: number }>(
      `SELECT count(*) FILTER (WHERE archived_at IS NULL)::int AS live,
              count(*) FILTER (WHERE archived_at IS NOT NULL)::int AS archived
         FROM north_star_module."${table_name.replace(/"/gu, '""')}"`,
    );
    rows[table_name] = [counted.rows[0]!.live, counted.rows[0]!.archived];
  }
  const changes: Record<string, number> = {};
  for (const row of (
    await pool.query<{ key: string; n: number }>(
      `SELECT record_type || ' | ' || action_id AS key, count(*)::int AS n
         FROM platform.trust_business_change_documents GROUP BY 1`,
    )
  ).rows)
    changes[row.key] = row.n;
  const receipts: Record<string, number> = {};
  for (const row of (
    await pool.query<{ key: string; n: number }>(
      `SELECT action_id AS key, count(*)::int AS n
         FROM platform.semantic_operation_receipts GROUP BY 1`,
    )
  ).rows)
    receipts[row.key] = row.n;
  return { rows, changes, receipts };
}

function delta(
  before: Readonly<Record<string, number>>,
  after: Readonly<Record<string, number>>,
) {
  const out: Record<string, number> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const d = (after[key] ?? 0) - (before[key] ?? 0);
    if (d !== 0) out[key] = d;
  }
  return Object.fromEntries(Object.entries(out).sort());
}

type Left = {
  readonly liveAdded: Record<string, number>;
  readonly archived: Record<string, number>;
  readonly changes: Record<string, number>;
  readonly receipts: Record<string, number>;
};

function left(before: Snapshot, after: Snapshot): Left {
  const column = (s: Snapshot, i: 0 | 1) =>
    Object.fromEntries(
      Object.entries(s.rows).map(([table, counts]) => [table, counts[i]]),
    );
  return {
    liveAdded: delta(column(before, 0), column(after, 0)),
    archived: delta(column(before, 1), column(after, 1)),
    changes: delta(before.changes, after.changes),
    receipts: delta(before.receipts, after.receipts),
  };
}

test(
  'the scheduled cleanup leaves no live probe row and archives exactly what the serial cleanup archives',
  { timeout: 900_000 },
  async () => {
    const label = 'cleanup-order';
    const change = combinedBatches()[0]!;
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
          // Two drafts of one change on one live parent: one candidate
          // twice, each with its own release id (so its own probe tokens).
          const draft = async () => {
            const drafted = await opened.service.draft(change, 'visualBuilder');
            assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            return (drafted as { patchId: string }).patchId;
          };
          const serialPatch = await draft();
          const scheduledPatch = await draft();
          // Approval verifies the candidate.
          const s0 = await snapshot(database.pool);
          let began = performance.now();
          const serialApproval = await serialVerificationCleanup.run(true, () =>
            opened.service.approve(serialPatch),
          );
          assert.equal(serialApproval.status, 'approved');
          console.log(
            `${label} serial approval ms ${String(Math.round(performance.now() - began))}`,
          );
          const s1 = await snapshot(database.pool);
          began = performance.now();
          const scheduledApproval =
            await opened.service.approve(scheduledPatch);
          assert.equal(scheduledApproval.status, 'approved');
          console.log(
            `${label} scheduled approval ms ${String(Math.round(performance.now() - began))}`,
          );
          const s2 = await snapshot(database.pool);
          const serial = left(s0, s1);
          const scheduled = left(s1, s2);
          assert.deepEqual(
            scheduled.liveAdded,
            {},
            'a live probe row remained after verification',
          );
          assert.deepEqual(
            serial.liveAdded,
            {},
            'a live probe row remained after the serial cleanup',
          );
          const archivedTotal = Object.values(scheduled.archived).reduce(
            (a, b) => a + b,
            0,
          );
          console.log(`${label} archived ${String(archivedTotal)}`);
          assert.ok(
            archivedTotal > 100,
            `verification archived ${String(archivedTotal)}`,
          );
          assert.deepEqual(
            scheduled.archived,
            serial.archived,
            'the scheduled cleanup archived other records than the serial one',
          );
          assert.deepEqual(
            scheduled.changes,
            serial.changes,
            'the scheduled cleanup wrote other change documents than the serial one',
          );
          assert.deepEqual(
            scheduled.receipts,
            serial.receipts,
            'the scheduled cleanup wrote other operation receipts than the serial one',
          );
          // The scheduled candidate still activates.
          const activated = await opened.service.activate(scheduledPatch);
          assert.equal(
            activated.status,
            'activated',
            JSON.stringify(activated).slice(0, 800),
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
