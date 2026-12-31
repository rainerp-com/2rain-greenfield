/**
 * COST-LATER-1: a company that changed its design hundreds of times, planted by
 * the owner of the test database: copies of the design that is live, each live
 * once before everything else, made by a change that may write, so each is read.
 */
import type pg from 'pg';

export async function manyReleasesBefore(
  pool: pg.Pool,
  { tenantId, environmentId }: { tenantId: string; environmentId: string },
  count: number,
): Promise<void> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SET LOCAL session_replication_role = replica');
    await db.query(
      `CREATE TEMP TABLE planted ON COMMIT DROP AS
         SELECT gen_random_uuid() AS revision, gen_random_uuid() AS release,
                gen_random_uuid() AS attempt, gen_random_uuid() AS pointer
           FROM generate_series(1,$1::int)`,
      [count],
    );
    const live = `(SELECT s.* FROM platform.release_activation_swap_receipts s
      WHERE (s.tenant_id,s.environment_id)=($1,$2) ORDER BY s.fence DESC LIMIT 1) s`;
    const copy = (table: string, from: string, changed: string) =>
      db.query(
        `INSERT INTO platform.${table}
           SELECT (jsonb_populate_record(NULL::platform.${table},
             to_jsonb(one) || jsonb_build_object(${changed}))).*
             FROM planted, ${live}, LATERAL (${from}) one`,
        [tenantId, environmentId],
      );
    const release =
      'SELECT r.* FROM platform.tenant_releases r WHERE r.release_id=s.activated_release_id';
    await copy(
      'app_package_revisions',
      `SELECT a.* FROM platform.app_package_revisions a JOIN platform.tenant_releases r
         ON (r.tenant_id,r.app_package_revision_id)=(a.tenant_id,a.revision_id) WHERE r.release_id=s.activated_release_id`,
      `'revision_id',planted.revision,'content_hash',encode(sha256(planted.revision::text::bytea),'hex')`,
    );
    await copy(
      'tenant_releases',
      release,
      `'release_id',planted.release,'app_package_revision_id',planted.revision,
       'verification_evidence_id',planted.release,'content_hash',encode(sha256(planted.release::text::bytea),'hex')`,
    );
    await copy(
      'release_activation_swap_receipts',
      'SELECT s.*',
      `'activation_attempt_id',planted.attempt,'swap_receipt_id',planted.attempt,'pointer_id',planted.pointer,
       'history_id',planted.attempt,'outbox_id',planted.attempt,'activated_release_id',planted.release,'fence',1`,
    );
    await copy(
      'release_activation_verification_receipts',
      `SELECT v.* FROM platform.release_activation_verification_receipts v
         WHERE (v.tenant_id,v.environment_id,v.activation_attempt_id)=(s.tenant_id,s.environment_id,s.activation_attempt_id)`,
      `'activation_attempt_id',planted.attempt,'verification_receipt_id',planted.attempt,'pointer_id',planted.pointer,
       'activated_release_id',planted.release,'fence',1`,
    );
    // Each made by the change that made a button.
    await copy(
      'customization_patches',
      `SELECT p.* FROM platform.customization_patches p
         WHERE (p.tenant_id,p.environment_id)=(s.tenant_id,s.environment_id)
           AND position('"declareDocumentGeneration"'::bytea IN p.payload)>0 LIMIT 1`,
      `'patch_id',planted.revision,'resulting_revision_id',planted.revision,'parent_revision_id',planted.release`,
    );
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}
