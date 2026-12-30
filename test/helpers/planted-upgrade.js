"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.plantTwin = plantTwin;
const node_crypto_1 = require("node:crypto");
/**
 * WRITTEN-AT-APPLY-1 (tamper review): a second upgrade with the source and the
 * result of a prepared one and another list of changes, as the ERP's login may
 * write it: beside it a second row for the same shipped base, the older one.
 */
async function plantTwin(pool, upgradeId, patchIds) {
    const base = (0, node_crypto_1.randomUUID)();
    const twin = (0, node_crypto_1.randomUUID)();
    await pool.query(`INSERT INTO platform.tenant_releases
     SELECT (jsonb_populate_record(r, jsonb_build_object('release_id', $2::text,
              'verification_evidence_id', gen_random_uuid(),
              'created_at', r.created_at - interval '1 day'))).*
       FROM platform.tenant_releases r
       JOIN platform.customization_upgrades u
         ON u.tenant_id = r.tenant_id AND u.base_release_id = r.release_id
      WHERE u.upgrade_id = $1`, [upgradeId, base]);
    await pool.query(`WITH body AS (
       SELECT u.*, jsonb_build_object('version', 'northstar.customization-upgrade/v1',
                'sourceReleaseId', u.source_release_id, 'baseReleaseId', $2::text,
                'candidateReleaseId', u.candidate_release_id,
                'candidateRevisionId', u.candidate_revision_id, 'patchIds', $4::jsonb)::text AS says
         FROM platform.customization_upgrades u WHERE u.upgrade_id = $1)
     INSERT INTO platform.customization_upgrades (tenant_id, environment_id, upgrade_id, source_release_id,
       base_release_id, candidate_release_id, candidate_revision_id, payload, payload_digest, authored_by, compiler_acknowledgement)
     SELECT tenant_id, environment_id, $3::uuid, source_release_id, $2::uuid, candidate_release_id, candidate_revision_id,
            convert_to(says, 'UTF8'), encode(sha256(convert_to(says, 'UTF8')), 'hex'), authored_by, compiler_acknowledgement
       FROM body`, [upgradeId, base, twin, JSON.stringify(patchIds)]);
    /** With every rule and trigger that keeps these rows aside for a moment. */
    const aside = async (work) => {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query(`SET LOCAL session_replication_role = replica`);
            await work(client);
            await client.query('COMMIT');
        }
        catch (error) {
            await client.query('ROLLBACK');
            throw error;
        }
        finally {
            client.release();
        }
    };
    /** The oldest row of the shipped base is the one an upgrade must name. */
    const baseIsOldest = (client, oldest) => client.query(`UPDATE platform.tenant_releases planted
          SET created_at = shipped.created_at + CASE WHEN $3 THEN -1 ELSE 1 END * interval '1 day'
         FROM platform.tenant_releases shipped
         JOIN platform.customization_upgrades u
           ON u.tenant_id = shipped.tenant_id AND u.base_release_id = shipped.release_id
        WHERE u.upgrade_id = $1 AND planted.release_id = $2`, [upgradeId, base, oldest]);
    let named = upgradeId;
    return {
        upgradeId: twin,
        /** The prepared upgrade can be approved: its base is the oldest again. */
        standBack: () => aside((client) => baseIsOldest(client, false)),
        /** The approval that was given names this upgrade, and its list. */
        async nameInApproval(other, changes) {
            await aside(async (client) => {
                await baseIsOldest(client, other === twin);
                const { rowCount } = await client.query(`UPDATE platform.release_approvals a
              SET customization_upgrade_id = $2,
                  approved_changes = (
                    SELECT jsonb_agg(jsonb_build_object('patch', p.patch_id, 'digest', p.payload_digest)
                                     ORDER BY array_position($3::uuid[], p.patch_id))
                      FROM platform.customization_patches p WHERE p.patch_id = ANY($3::uuid[]))
            WHERE customization_upgrade_id = $1`, [named, other, changes]);
                if (rowCount !== 1)
                    throw new Error('no approval of the upgrade');
            });
            named = other;
        },
        async takeAway() {
            await aside(async (client) => {
                for (const [table, key, id] of [
                    ['customization_upgrades', 'upgrade_id', twin],
                    ['tenant_releases', 'release_id', base],
                ]) {
                    const { rowCount } = await client.query(`DELETE FROM platform.${table} WHERE ${key} = $1`, [id]);
                    if (rowCount !== 1)
                        throw new Error(`${table}: nothing taken away`);
                }
            });
        },
    };
}
