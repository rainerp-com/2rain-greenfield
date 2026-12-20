// postgres-suite: postgres-153 (estimate 420 s)
/**
 * PUBLISH-SPEED-3-CLEANUP on PostgreSQL: release verification archives its
 * probe records in dependency order on three workers, and that changes no
 * outcome.
 *
 * A layout-only change is drafted twice, with two labels, through the
 * Customize service a person uses: two candidates with one plan. Approval verifies a
 * candidate; one approval runs the serial cleanup (one group, newest first:
 * the cleanup before this packet), the other the scheduled cleanup. Approval
 * writes no business data, so after each:
 *
 * - no live probe row remains: every record an audited operation wrote during
 *   the approval has its archive as its last change document, and the live
 *   rows no audited write leaves (per-company rows a trigger adds) match the
 *   serial run's;
 * - the scheduled run archived the same records and wrote the same audit rows
 *   as the serial run: per table, the same number of archived rows, and per
 *   record type and archive operation, the same number of archiving change
 *   documents and operation receipts. (Other change documents are not
 *   compared: a scenario rewrites one price list entry a varying number of
 *   times before any cleanup starts, in serial runs too.)
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type pg from 'pg';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { serialVerificationCleanup } from '../../packages/postgres-provider/src/verification-cleanup-order.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

/** A change document that archives its record. */
const ARCHIVED = `'[{"fieldId": "archiveStatus", "newState": {"state": "VALUE", "value": true}}]'::jsonb`;

interface Snapshot {
  /** When it was taken (the database clock). */
  readonly at: string;
  /** table -> [live, archived] */
  readonly rows: Readonly<Record<string, readonly [number, number]>>;
  /** `record type | action` -> archiving change documents */
  readonly changes: Readonly<Record<string, number>>;
  /** archive action -> operation receipts */
  readonly receipts: Readonly<Record<string, number>>;
}

async function snapshot(pool: pg.Pool): Promise<Snapshot> {
  const tables = await pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = 'archived_at'
      ORDER BY table_name`,
  );
  const at = (
    await pool.query<{ at: string }>('SELECT clock_timestamp()::text AS at')
  ).rows[0]!.at;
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
         FROM platform.trust_business_change_documents
        WHERE changes @> ${ARCHIVED} GROUP BY 1`,
    )
  ).rows)
    changes[row.key] = row.n;
  const receipts: Record<string, number> = {};
  for (const row of (
    await pool.query<{ key: string; n: number }>(
      `SELECT action_id AS key, count(*)::int AS n
         FROM platform.semantic_operation_receipts
        WHERE action_id IN (SELECT action_id
                              FROM platform.trust_business_change_documents
                             WHERE changes @> ${ARCHIVED})
        GROUP BY 1`,
    )
  ).rows)
    receipts[row.key] = row.n;
  return { at, rows, changes, receipts };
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

/**
 * Records written through an audited operation between two snapshots whose
 * last change document is not their archive: probe records left live, by
 * record type and last operation. Every record verification writes goes
 * through the operation gateway, so it has change documents; the cleanup's
 * archive is the last one of each.
 */
async function liveProbeRecords(
  pool: pg.Pool,
  from: Snapshot,
  to: Snapshot,
): Promise<Record<string, number>> {
  const { rows } = await pool.query<{ key: string; n: number }>(
    `WITH last AS (
       SELECT DISTINCT ON (record_type, record_id) record_type, action_id, changes
         FROM platform.trust_business_change_documents
        WHERE recorded_at >= $1::timestamptz AND recorded_at < $2::timestamptz
        ORDER BY record_type, record_id, revision DESC, recorded_at DESC)
     SELECT record_type || ' | ' || action_id AS key, count(*)::int AS n
       FROM last
      WHERE NOT changes @> ${ARCHIVED}
      GROUP BY 1 ORDER BY 1`,
    [from.at, to.at],
  );
  return Object.fromEntries(rows.map((row) => [row.key, row.n]));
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
    // A layout-only change: it alters no storage, so both candidates verify
    // against one schema.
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
          // Two drafts on one live parent that differ only in a label: two
          // candidates with one verification plan, each with its own
          // release id (so its own probe tokens).
          const draft = async (text: string) => {
            const drafted = await opened.service.draft(
              change(text),
              'declarativeEditor',
            );
            assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            return (drafted as { patchId: string }).patchId;
          };
          const serialPatch = await draft('Warehouse name');
          const scheduledPatch = await draft('Stock name');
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
            await liveProbeRecords(database.pool, s1, s2),
            {},
            'a live probe row remained after verification',
          );
          assert.deepEqual(
            await liveProbeRecords(database.pool, s0, s1),
            {},
            'a live probe row remained after the serial cleanup',
          );
          // Rows no audited write touched (per-company rows a trigger adds)
          // are left alike by both cleanups.
          assert.deepEqual(
            scheduled.liveAdded,
            serial.liveAdded,
            'the scheduled cleanup left other live rows than the serial one',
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
            'the scheduled cleanup wrote other archive change documents than the serial one',
          );
          assert.deepEqual(
            scheduled.receipts,
            serial.receipts,
            'the scheduled cleanup wrote other archive receipts than the serial one',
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
