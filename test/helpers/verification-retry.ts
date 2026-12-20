/**
 * PUBLISH-RETRY-1 test helpers: probe records left live, and the kill child.
 */
import { spawn } from 'node:child_process';

import type pg from 'pg';

import type { KillAt } from './verification-kill-child.js';

/** A change document that archives its record. */
const ARCHIVED = `'[{"fieldId": "archiveStatus", "newState": {"state": "VALUE", "value": true}}]'::jsonb`;

export async function now(pool: pg.Pool): Promise<string> {
  return (
    await pool.query<{ at: string }>('SELECT clock_timestamp()::text AS at')
  ).rows[0]!.at;
}

/**
 * Records first written (revision 1) since `from` whose last change document
 * is not their archive: probe records left live, as `recordId of type`.
 */
export async function liveSince(
  pool: pg.Pool,
  from: string,
): Promise<string[]> {
  const { rows } = await pool.query<{ key: string }>(
    `WITH created AS (
       SELECT DISTINCT record_type, record_id
         FROM platform.trust_business_change_documents
        WHERE revision = 1 AND recorded_at >= $1::timestamptz),
     last AS (
       SELECT DISTINCT ON (d.record_type, d.record_id) d.record_type, d.record_id, d.changes
         FROM platform.trust_business_change_documents d
         JOIN created USING (record_type, record_id)
        ORDER BY d.record_type, d.record_id, d.revision DESC, d.recorded_at DESC)
     SELECT record_id || ' of ' || record_type AS key FROM last
      WHERE NOT changes @> ${ARCHIVED} ORDER BY 1`,
    [from],
  );
  return rows.map((row) => row.key);
}

/** Runs the kill child; resolves with its exit signal and output. */
export function killChild(input: {
  readonly run: 'approve' | 'start';
  readonly databaseUrl: string;
  readonly slug: string;
  readonly patchId?: string;
  readonly killAt: KillAt;
}): Promise<{ signal: string | null; code: number | null; output: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        '--import',
        'tsx',
        'test/helpers/verification-kill-child.ts',
        JSON.stringify(input),
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let output = '';
    child.stdout.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (output += chunk.toString()));
    child.on('error', reject);
    child.on('exit', (code, signal) => resolve({ signal, code, output }));
  });
}

/**
 * Records archived since `since` whose first change document is older than
 * `createdBefore`: records that existed before the verification under test
 * started (a person's records among them), as `recordId of type`.
 */
export async function archivedOlder(
  pool: pg.Pool,
  since: string,
  createdBefore: string,
): Promise<string[]> {
  const { rows } = await pool.query<{ key: string }>(
    `SELECT DISTINCT a.record_id || ' of ' || a.record_type AS key
       FROM platform.trust_business_change_documents a
       JOIN platform.trust_business_change_documents c
         ON c.tenant_id = a.tenant_id AND c.environment_id = a.environment_id
        AND c.record_type = a.record_type AND c.record_id = a.record_id
        AND c.revision = 1
      WHERE a.recorded_at >= $1::timestamptz AND a.changes @> ${ARCHIVED}
        AND c.recorded_at < $2::timestamptz
      ORDER BY 1`,
    [since, createdBefore],
  );
  return rows.map((row) => row.key);
}

/**
 * For every release with verification evidence: how many records were first
 * written under it before its evidence (by its verification: nothing else
 * writes under a release that is not admitted), and those whose last change
 * document is not their archive.
 */
export async function unarchivedVerificationWrites(pool: pg.Pool): Promise<{
  verified: { releaseId: string; firstWrites: number }[];
  unarchived: string[];
}> {
  const created = `
    SELECT d.record_type, d.record_id, d.release_id
      FROM platform.trust_business_change_documents d
      JOIN platform.tenant_releases r
        ON r.tenant_id = d.tenant_id AND r.environment_id = d.environment_id
       AND r.release_id = d.release_id
      JOIN platform.release_verification_evidence e
        ON e.tenant_id = r.tenant_id AND e.environment_id = r.environment_id
       AND e.verification_evidence_id = r.verification_evidence_id
     WHERE d.revision = 1 AND d.recorded_at < e.created_at`;
  const verified = await pool.query<{ release_id: string; n: number }>(
    `SELECT release_id::text, count(*)::int AS n FROM (${created}) c GROUP BY 1 ORDER BY 1`,
  );
  const { rows } = await pool.query<{ key: string }>(
    `WITH created AS (${created}),
     last AS (
       SELECT DISTINCT ON (d.record_type, d.record_id) d.record_type, d.record_id, d.changes
         FROM platform.trust_business_change_documents d
         JOIN created USING (record_type, record_id)
        ORDER BY d.record_type, d.record_id, d.revision DESC, d.recorded_at DESC)
     SELECT record_id || ' of ' || record_type AS key FROM last
      WHERE NOT changes @> ${ARCHIVED} ORDER BY 1`,
  );
  return {
    verified: verified.rows.map((row) => ({
      releaseId: row.release_id,
      firstWrites: row.n,
    })),
    unarchived: rows.map((row) => row.key),
  };
}
