import type pg from 'pg';

const MIGRATION = '0380_approved_changes.sql';

/**
 * WRITTEN-AT-APPLY-1: the database as it stood before this migration, with
 * what is in it: what was approved since is approved, and no approval says
 * which changes it named. The next start migrates it.
 */
export async function beforeApprovedChanges(pool: pg.Pool): Promise<void> {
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
      ALTER TABLE platform.customization_upgrades DROP CONSTRAINT customization_upgrades_one_per_pair,
        ADD CONSTRAINT customization_upgrades_one_per_pair
          UNIQUE (tenant_id, environment_id, source_release_id, base_release_id);`);
    const { rowCount } = await client.query(
      'DELETE FROM north_star_internal.schema_migrations WHERE name = $1',
      [MIGRATION],
    );
    if (rowCount !== 1) throw new Error(`${MIGRATION} was not applied`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
