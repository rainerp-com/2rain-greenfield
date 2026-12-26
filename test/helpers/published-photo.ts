/** JOB-GAPS-276: a published photo in a record's own place, as an upload
 * leaves it. */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

import { COMPANY } from '../agent/agent-world.js';
import { documentFieldMembers } from '../../packages/customization/src/field-member-draft.js';

export async function publishedPhoto(
  { pool }: { readonly pool: Pool },
  type: string,
  recordId: string,
) {
  const entity = `northstar.app:entity.${type}`;
  const members = documentFieldMembers(entity, 'Photos', {
    accepted: 'images',
  }) as unknown as readonly { fieldId: string; categoryId?: string }[];
  const { fieldId, categoryId } = members.at(-1)!;
  const bytes = Buffer.from(`photo-${randomUUID()}`);
  const digest = createHash('sha256').update(bytes).digest('hex');
  const upload = randomUUID();
  const { rows } = await pool.query<{
    t: string;
    e: string;
    r: string;
    p: string;
  }>(
    `SELECT p.tenant_id AS t, p.environment_id AS e, p.release_id AS r,
            (SELECT m.principal_id FROM platform.current_policy_memberships m
              WHERE (m.tenant_id, m.environment_id) = (p.tenant_id, p.environment_id)
                AND m.revoked_at IS NULL LIMIT 1) AS p
       FROM platform.active_release_pointers p`,
  );
  const { t, e, r, p } = rows[0]!;
  await pool.query(
    `INSERT INTO platform.document_blobs (tenant_id, environment_id, owner_scope, digest, content_type, bytes)
     VALUES ($1, $2, $3, $4, 'image/png', $5)`,
    [t, e, COMPANY, digest, bytes],
  );
  await pool.query(
    `INSERT INTO platform.document_upload_staging (tenant_id, environment_id, upload_id, principal_id, owner_scope, entity_id, record_id, field_id, file_name, content_type, digest, bytes, category_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'photo.png', 'image/png', $9, $10, $11)`,
    [
      t,
      e,
      upload,
      p,
      COMPANY,
      entity,
      recordId,
      fieldId,
      digest,
      bytes,
      categoryId,
    ],
  );
  await pool.query(
    `INSERT INTO platform.document_versions (tenant_id, environment_id, link_id, version_id, upload_id, owner_scope, digest, entity_id, record_id, record_revision, field_id, file_name, actor_id, release_id, scan_policy_version, category_id, retention_class)
     VALUES ($1, $2, gen_random_uuid(), gen_random_uuid(), $3, $4, $5, $6, $7, 1, $8, 'photo.png', $9, $10, 'fixture/v1', $11, 'northstar.documents:retention.manual')`,
    [
      t,
      e,
      upload,
      COMPANY,
      digest,
      entity,
      recordId,
      fieldId,
      p,
      r,
      categoryId,
    ],
  );
}
