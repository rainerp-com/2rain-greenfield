"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordedPatch = recordedPatch;
const strict_1 = __importDefault(require("node:assert/strict"));
async function recordedPatch(pool, patchId) {
    const result = await pool.query(`SELECT patch.patch_kind, patch.channel, patch.authored_by,
            patch.base_release_root, patch.payload, patch.payload_digest,
            patch.parent_revision_id, patch.resulting_revision_id,
            patch.resulting_release_id,
            revision.provenance AS resulting_provenance,
            revision.parent_revision_id AS resulting_parent_revision_id,
            release.content_hash AS resulting_release_root,
            active.app_package_revision_id AS active_revision_id
       FROM platform.customization_patches AS patch
       JOIN platform.app_package_revisions AS revision
         ON revision.revision_id = patch.resulting_revision_id
       JOIN platform.tenant_releases AS release
         ON release.release_id = patch.resulting_release_id
       JOIN platform.active_release_pointers AS pointer
         ON pointer.tenant_id = patch.tenant_id
        AND pointer.environment_id = patch.environment_id
       JOIN platform.tenant_releases AS active
         ON active.release_id = pointer.release_id
      WHERE patch.patch_id = $1`, [patchId]);
    strict_1.default.equal(result.rows.length, 1);
    return result.rows[0];
}
