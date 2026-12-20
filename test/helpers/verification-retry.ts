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

/**
 * A later change by someone else, the shape only: the record gets one more
 * change document by another principal (written as an administrator would,
 * outside the application; replica role, so no trigger runs).
 */
export async function touchAsSomeoneElse(
  pool: pg.Pool,
  recordType: string,
  recordId: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role = 'replica'");
    const inserted = await client.query(
      `INSERT INTO platform.trust_business_change_documents
       SELECT tenant_id, environment_id, gen_random_uuid(), document_version,
              gen_random_uuid(), invocation_outcome, request_id, action_id,
              correlation_id, release_id, release_content_hash, record_type,
              record_id,
              (SELECT max(m.revision) + 1 FROM platform.trust_business_change_documents m
                WHERE m.record_type = $1 AND m.record_id = $2),
              changes, execution_principal_kind,
              gen_random_uuid(), subject_principal_kind, subject_principal_id,
              NULL, approving_human_id, delegation_id,
              delegating_principal_kind, delegating_principal_id,
              delegated_to_principal_kind, delegated_to_principal_id,
              gen_random_uuid(), gen_random_uuid(), clock_timestamp(), writer_xid
         FROM platform.trust_business_change_documents
        WHERE record_type = $1 AND record_id = $2 AND revision = 1`,
      [recordType, recordId],
    );
    if (inserted.rowCount !== 1) throw new Error('no record to touch');
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

/**
 * A record first written between `from` and `to` that another record first
 * written then names as its company (`legalEntityId`): a probe company.
 */
export async function probeCompanyBetween(
  pool: pg.Pool,
  from: string,
  to: string,
): Promise<{ recordType: string; recordId: string }> {
  const { rows } = await pool.query<{ record_type: string; record_id: string }>(
    `SELECT c.record_type, c.record_id::text AS record_id
       FROM platform.trust_business_change_documents c
      WHERE c.revision = 1 AND c.recorded_at >= $1::timestamptz
        AND c.recorded_at < $2::timestamptz
        AND EXISTS (
          SELECT 1 FROM platform.trust_business_change_documents d,
                 jsonb_array_elements(d.changes) AS e
           WHERE d.revision = 1 AND d.recorded_at >= $1::timestamptz
             AND d.recorded_at < $2::timestamptz
             AND d.record_id <> c.record_id
             AND e->>'fieldId' = 'legalEntityId'
             AND e->'newState'->>'value' = c.record_id::text)
      ORDER BY c.recorded_at LIMIT 1`,
    [from, to],
  );
  if (!rows[0]) throw new Error('no probe company written in that window');
  return { recordType: rows[0].record_type, recordId: rows[0].record_id };
}

/**
 * A change to a record's row with no change document (as a writer that only
 * bumps the revision does): its revision moves past the last change document.
 */
export async function bumpRevisionWithoutChangeDocument(
  pool: pg.Pool,
  recordId: string,
): Promise<string> {
  const { rows } = await pool.query<{ table_name: string }>(
    `SELECT c.table_name FROM information_schema.columns c
      WHERE c.table_schema = 'north_star_module' AND c.column_name = 'record_id'
        AND EXISTS (SELECT 1 FROM information_schema.columns r
                     WHERE r.table_schema = c.table_schema
                       AND r.table_name = c.table_name AND r.column_name = 'revision')`,
  );
  for (const { table_name } of rows) {
    const updated = await pool.query(
      `UPDATE north_star_module."${table_name.replaceAll('"', '""')}"
          SET revision = revision + 1 WHERE record_id = $1::uuid`,
      [recordId],
    );
    if (updated.rowCount) return table_name;
  }
  throw new Error(`no module row for ${recordId}`);
}
