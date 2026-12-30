"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.beforeApprovedChanges = beforeApprovedChanges;
exports.approvedChanges = approvedChanges;
const promises_1 = require("node:fs/promises");
const MIGRATION = '0390_approved_changes.sql';
/**
 * WRITTEN-AT-APPLY-1: the database as it stood before this migration, with
 * what is in it: what was approved since is approved, and no approval says
 * which changes it named. Later migrations stay, so the next start would call it
 * drift: `approvedChanges` runs this one, as that start would have.
 */
async function beforeApprovedChanges(pool) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query(`
      DROP TRIGGER zz_keep_approved_changes ON platform.release_approvals;
      DROP FUNCTION north_star_internal.keep_approved_changes();
      ALTER TABLE platform.release_approvals DROP COLUMN approved_changes;
      DROP FUNCTION north_star_internal.approved_changes(uuid,uuid,uuid,uuid,uuid);
      ALTER TABLE platform.customization_patches DROP CONSTRAINT customization_patches_one_per_draft,
        ADD CONSTRAINT customization_patches_one_per_draft
          UNIQUE (tenant_id, environment_id, parent_revision_id, payload_digest);
      -- Only this migration lets one upgrade be prepared twice.
      ALTER TABLE platform.customization_upgrades DISABLE RULE customization_upgrades_reject_delete;
      DELETE FROM platform.customization_upgrades u
       WHERE NOT EXISTS (SELECT FROM platform.release_approvals a WHERE a.customization_upgrade_id = u.upgrade_id);
      ALTER TABLE platform.customization_upgrades ENABLE RULE customization_upgrades_reject_delete;
      ALTER TABLE platform.customization_upgrades DROP CONSTRAINT customization_upgrades_one_per_pair,
        ADD CONSTRAINT customization_upgrades_one_per_pair
          UNIQUE (tenant_id, environment_id, source_release_id, base_release_id);`);
        const { rowCount } = await client.query('SELECT 1 FROM north_star_internal.schema_migrations WHERE name = $1', [MIGRATION]);
        if (rowCount !== 1)
            throw new Error(`${MIGRATION} was not applied`);
        await client.query('COMMIT');
    }
    catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
    finally {
        client.release();
    }
}
/** The migration itself, whole and in one transaction, as a start applies it. */
async function approvedChanges(pool) {
    const sql = await (0, promises_1.readFile)(`db/migrations/${MIGRATION}`, 'utf8');
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('COMMIT');
    }
    catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
    finally {
        client.release();
    }
}
