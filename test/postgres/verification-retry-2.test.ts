// postgres-suite: postgres-160 (estimate 300 s)
/**
 * PUBLISH-RETRY-1 on PostgreSQL, at start-up: a first-party release whose
 * verification was killed starts on the next start, its leftovers archived
 * first; a leftover someone else changed since is refused by name and
 * nothing is changed; and two processes starting on one database at once
 * verify each release once, one waiting for the other on the release-scope
 * lock, with no probe record left live.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type pg from 'pg';

import {
  ensureScope,
  parseCompiledApplication,
  provisionLocalDemoAuthorization,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  cleanupReports,
  type CleanupReport,
} from '../../packages/postgres-provider/src/verification-cleanup-order.js';
import { startRuntime } from '../helpers/customization-fixture.js';
import { measuredApplication } from '../helpers/verification-kill-child.js';
import { killChild, liveSince, now } from '../helpers/verification-retry.js';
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

/** A fresh database with the measured application's scope and grants. */
async function measuredDatabase(
  label: string,
  run: (database: {
    readonly pool: pg.Pool;
    readonly databaseUrl: string;
  }) => Promise<void>,
) {
  const application = measuredApplication();
  await withEphemeralPostgres(
    label,
    async ({ pool, connection }) => {
      const client = await pool.connect();
      try {
        await runMigrations(client, await loadMigrations('db/migrations'));
      } finally {
        client.release();
      }
      const scope = await ensureScope(pool, label, 'production');
      await provisionLocalDemoAuthorization(
        pool,
        scope.runtime,
        releasePolicyBindings(
          parseCompiledApplication(application).application
            .normalizedDefinitionBytes,
          true,
        ),
      );
      await run({
        pool,
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
      });
    },
    LINEAGE_INSTALL_VOLUME,
  );
}

test(
  'a first-party release whose verification was killed at start-up starts on the next start, its leftovers (an entered quantity among them) archived first',
  { timeout: 900_000 },
  async () => {
    const label = 'retry-startup';
    await measuredDatabase(label, async ({ pool, databaseUrl }) => {
      const from = await now(pool);
      const killed = await killChild({
        run: 'start',
        databaseUrl,
        slug: label,
        killAt: 'beforeCleanup',
      });
      assert.equal(killed.signal, 'SIGKILL', killed.output.slice(-800));
      const leftovers = await liveSince(pool, from);
      assert.ok(leftovers.length > 0, 'the kill left nothing live');
      const reports: CleanupReport[] = [];
      const started = await outcome(async () => {
        const runtime = await cleanupReports.run(reports, () =>
          startRuntime(databaseUrl, label, {
            compiledApplication: measuredApplication(),
          }),
        );
        await runtime.close();
        return 'started';
      });
      console.log(
        `${label} ${JSON.stringify({ leftovers: leftovers.length, started: started.slice(0, 600), reports })}`,
      );
      assert.equal(
        started,
        '"started"',
        `the first-party release did not start again after a kill: ${started}`,
      );
      const recovery = reports.find((report) => report.leftovers !== undefined);
      assert.equal(
        recovery?.leftovers,
        leftovers.length,
        'the restart did not archive the leftovers before its scenarios',
      );
      assert.ok(
        recovery.fixtureClears > 0,
        'no leftover with an entered quantity was cleared before its archive',
      );
      assert.deepEqual(
        await liveSince(pool, from),
        [],
        'probe records were left live after the restart',
      );
    });
  },
);

test(
  'a leftover someone else changed since is refused by name at the next start, and nothing is changed',
  { timeout: 900_000 },
  async () => {
    const label = 'retry-touched';
    await measuredDatabase(label, async ({ pool, databaseUrl }) => {
      const from = await now(pool);
      const killed = await killChild({
        run: 'start',
        databaseUrl,
        slug: label,
        killAt: 'beforeCleanup',
      });
      assert.equal(killed.signal, 'SIGKILL', killed.output.slice(-800));
      const leftovers = await liveSince(pool, from);
      assert.ok(leftovers.length > 1);
      // A later change by someone else: one leftover gets a revision-2 change
      // document by another principal (written here as an administrator
      // would, outside the application: the shape is what matters).
      const [victim] = leftovers;
      const [recordId, recordType] = victim!.split(' of ');
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role = 'replica'");
        await client.query(
          `INSERT INTO platform.trust_business_change_documents
           SELECT tenant_id, environment_id, gen_random_uuid(), document_version,
                  gen_random_uuid(), invocation_outcome, request_id, action_id,
                  correlation_id, release_id, release_content_hash, record_type,
                  record_id, 2, changes, execution_principal_kind,
                  gen_random_uuid(), subject_principal_kind, subject_principal_id,
                  NULL, approving_human_id, delegation_id,
                  delegating_principal_kind, delegating_principal_id,
                  delegated_to_principal_kind, delegated_to_principal_id,
                  gen_random_uuid(), gen_random_uuid(), clock_timestamp(), writer_xid
             FROM platform.trust_business_change_documents
            WHERE record_type = $1 AND record_id = $2 AND revision = 1`,
          [recordType, recordId],
        );
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      const before = await now(pool);
      const started = await outcome(async () => {
        const runtime = await startRuntime(databaseUrl, label, {
          compiledApplication: measuredApplication(),
        });
        await runtime.close();
        return 'started';
      });
      console.log(`${label} ${started.slice(0, 600)}`);
      assert.match(
        started,
        /VERIFICATION_PROBE_RECORDS_TOUCHED|someone has changed them/u,
      );
      assert.ok(
        started.includes(`${recordId} of ${recordType}`),
        `the refusal does not name the changed record: ${started.slice(0, 400)}`,
      );
      assert.match(started, /was made by someone else/u);
      // Nothing was changed: no change document was written by the start.
      const written = await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM platform.trust_business_change_documents
          WHERE recorded_at >= $1::timestamptz`,
        [before],
      );
      assert.equal(written.rows[0]!.n, 0, 'the refused start changed records');
      assert.equal((await liveSince(pool, from)).length, leftovers.length);
    });
  },
);

test(
  'two processes starting on one database at once verify each release once, one waiting for the other, with no probe record left live',
  { timeout: 900_000 },
  async () => {
    const label = 'retry-two-starts';
    await measuredDatabase(label, async ({ pool, databaseUrl }) => {
      const from = await now(pool);
      const [a, b] = await Promise.all([
        killChild({ run: 'start', databaseUrl, slug: label, killAt: 'none' }),
        killChild({ run: 'start', databaseUrl, slug: label, killAt: 'none' }),
      ]);
      console.log(
        `${label} ${JSON.stringify({ a: a.output.slice(-300), b: b.output.slice(-300) })}`,
      );
      assert.equal(
        a.code,
        0,
        `a process starting at the same time failed: ${a.output.slice(-800)}`,
      );
      assert.equal(
        b.code,
        0,
        `a process starting at the same time failed: ${b.output.slice(-800)}`,
      );
      assert.match(a.output, /STARTED/u);
      assert.match(b.output, /STARTED/u);
      // Each release was verified once: one evidence row per release
      // verified, no evidence written twice for one release.
      const evidence = await pool.query<{ release_id: string; n: number }>(
        `SELECT r.release_id::text, count(e.*)::int AS n
           FROM platform.tenant_releases r
           JOIN platform.release_verification_evidence e
             ON e.tenant_id = r.tenant_id AND e.environment_id = r.environment_id
            AND e.verification_evidence_id = r.verification_evidence_id
          GROUP BY 1`,
      );
      assert.ok(evidence.rows.length > 0);
      for (const row of evidence.rows)
        assert.equal(row.n, 1, 'one release has two evidence rows');
      // The two verifications did not overlap: each one's probe records were
      // all created after the previous one's last archive.
      assert.deepEqual(await liveSince(pool, from), []);
      const attempts = await pool.query<{
        release_id: string;
        first: string;
        last: string;
      }>(
        `SELECT release_id::text, min(recorded_at)::text AS first, max(recorded_at)::text AS last
           FROM platform.trust_business_change_documents
          WHERE recorded_at >= $1::timestamptz
          GROUP BY 1 ORDER BY 2`,
        [from],
      );
      console.log(`${label} attempts ${JSON.stringify(attempts.rows)}`);
      // One verification per release verified: the process that waited
      // found the release admitted and verified nothing.
      const ran = [a, b].map((child) =>
        Number(/STARTED verified (\d+)/u.exec(child.output)?.[1] ?? NaN),
      );
      const verifiedNow = await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM platform.release_verification_evidence
          WHERE created_at >= $1::timestamptz AND result_count > 0`,
        [from],
      );
      assert.equal(
        ran[0]! + ran[1]!,
        attempts.rows.length,
        `a release was verified by both processes: ${JSON.stringify({ ran, attempts: attempts.rows, evidence: verifiedNow.rows })}`,
      );
      for (let i = 1; i < attempts.rows.length; i++)
        assert.ok(
          attempts.rows[i]!.first > attempts.rows[i - 1]!.last,
          `two verifications overlapped: ${JSON.stringify(attempts.rows)}`,
        );
    });
  },
);
