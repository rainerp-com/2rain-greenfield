"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.publishedPhoto = publishedPhoto;
/** JOB-GAPS-276: a published photo in a record's own place, as an upload
 * leaves it. */
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
const field_member_draft_js_1 = require("../../packages/customization/src/field-member-draft.js");
async function publishedPhoto({ pool }, type, recordId) {
    const entity = `northstar.app:entity.${type}`;
    const members = (0, field_member_draft_js_1.documentFieldMembers)(entity, 'Photos', {
        accepted: 'images',
    });
    const { fieldId, categoryId } = members.at(-1);
    const bytes = Buffer.from(`photo-${(0, node_crypto_1.randomUUID)()}`);
    const digest = (0, node_crypto_1.createHash)('sha256').update(bytes).digest('hex');
    const upload = (0, node_crypto_1.randomUUID)();
    const { rows } = await pool.query(`SELECT p.tenant_id AS t, p.environment_id AS e, p.release_id AS r,
            (SELECT m.principal_id FROM platform.current_policy_memberships m
              WHERE (m.tenant_id, m.environment_id) = (p.tenant_id, p.environment_id)
                AND m.revoked_at IS NULL LIMIT 1) AS p
       FROM platform.active_release_pointers p`);
    const { t, e, r, p } = rows[0];
    await pool.query(`INSERT INTO platform.document_blobs (tenant_id, environment_id, owner_scope, digest, content_type, bytes)
     VALUES ($1, $2, $3, $4, 'image/png', $5)`, [t, e, agent_world_js_1.COMPANY, digest, bytes]);
    await pool.query(`INSERT INTO platform.document_upload_staging (tenant_id, environment_id, upload_id, principal_id, owner_scope, entity_id, record_id, field_id, file_name, content_type, digest, bytes, category_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'photo.png', 'image/png', $9, $10, $11)`, [
        t,
        e,
        upload,
        p,
        agent_world_js_1.COMPANY,
        entity,
        recordId,
        fieldId,
        digest,
        bytes,
        categoryId,
    ]);
    await pool.query(`INSERT INTO platform.document_versions (tenant_id, environment_id, link_id, version_id, upload_id, owner_scope, digest, entity_id, record_id, record_revision, field_id, file_name, actor_id, release_id, scan_policy_version, category_id, retention_class)
     VALUES ($1, $2, gen_random_uuid(), gen_random_uuid(), $3, $4, $5, $6, $7, 1, $8, 'photo.png', $9, $10, 'fixture/v1', $11, 'northstar.documents:retention.manual')`, [
        t,
        e,
        upload,
        agent_world_js_1.COMPANY,
        digest,
        entity,
        recordId,
        fieldId,
        p,
        r,
        categoryId,
    ]);
}
