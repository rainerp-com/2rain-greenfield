"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-795 (estimate 420 s)
/**
 * WRITTEN-AT-APPLY-1, the platform upgrade: a company whose live design an
 * older version of ours worded gets the upgrade, reads our newer words in it,
 * and goes on from there. Its old chain is never made again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const planted_upgrade_js_1 = require("../helpers/planted-upgrade.js");
const before_approved_changes_js_1 = require("../helpers/before-approved-changes.js");
const customization_upgrade_suite_js_1 = require("../helpers/customization-upgrade-suite.js");
const older_words_js_1 = require("../helpers/older-words.js");
const postgres_js_1 = require("../helpers/postgres.js");
const recordType = (label) => ({
    kind: 'addRecordType',
    label,
    fields: [{ label: 'Name', type: 'text', required: true }],
});
(0, node_test_1.default)('a company with our older words takes the platform upgrade, reads the newer ones, and saves again after it', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('written-at-apply-upgrade', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'older-words-upgrade',
        };
        const liveDesign = async () => (await pool.query(`SELECT v.desired_state AS design
                 FROM platform.active_release_pointers p
                 JOIN platform.tenant_releases r USING (tenant_id, environment_id, release_id)
                 JOIN platform.app_package_revisions v
                   ON v.tenant_id = r.tenant_id AND v.revision_id = r.app_package_revision_id`)).rows[0].design.toString('utf8');
        const first = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const older = await (0, composition_root_js_1.openCustomizeService)({
            ...options,
            sandboxLaunch: older_words_js_1.olderWords,
        });
        const published = [];
        try {
            for (const change of [
                recordType('Crane'),
                {
                    kind: 'narrowPermission',
                    target: {
                        kind: 'operation',
                        id: 'northstar.app:operation.item_update',
                    },
                    roleKey: 'local-demo-manager',
                },
            ]) {
                const drafted = await older.service.draft(change, 'declarativeEditor');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await older.service.approve(drafted.patchId);
                await older.service.activate(drafted.patchId);
                published.push(drafted.patchId);
            }
            const draft = await older.service.draft(recordType('Crate'), 'declarativeEditor');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
        }
        finally {
            await older.close();
            await first.close();
        }
        strict_1.default.ok((await liveDesign()).includes('"label":"Own records"'));
        const newer = {
            ...options,
            compiledApplication: (0, customization_upgrade_suite_js_1.platformLabelVariant)('Stock code').envelope,
        };
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(newer);
        let today = await (0, composition_root_js_1.openCustomizeService)(newer);
        let { service } = today;
        try {
            const prepared = runtime.customizationUpgrade;
            strict_1.default.ok(prepared?.status === 'drafted', `an older word stopped the upgrade: ${JSON.stringify(prepared)}`);
            // The person reads what changes: the base's word, and ours.
            strict_1.default.match(prepared.renderedDiff, /Stock code/u);
            // The same upgrade as a server of the older version prepares it: it
            // is another one, only it is refused, and ours is still found.
            const before = await (0, composition_root_js_1.openCustomizeService)({
                ...newer,
                sandboxLaunch: older_words_js_1.olderWords,
            });
            try {
                const other = await before.service.prepareUpgrade();
                strict_1.default.ok(other.status === 'drafted', JSON.stringify(other));
                strict_1.default.notEqual(other.upgradeId, prepared.upgradeId);
                await strict_1.default.rejects(service.approve(other.upgradeId), {
                    code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
                    message: /no longer gives the result that was prepared/u,
                });
            }
            finally {
                await before.close();
            }
            const found = await service.prepareUpgrade();
            strict_1.default.ok(found.status === 'drafted');
            strict_1.default.equal(found.upgradeId, prepared.upgradeId);
            // Rows the ERP's login may write: a twin of this upgrade, with the
            // right result and a list that leaves out the narrowed right.
            const twin = await (0, planted_upgrade_js_1.plantTwin)(pool, prepared.upgradeId, published.slice(0, 1));
            await strict_1.default.rejects(service.approve(twin.upgradeId), {
                code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
                message: /patch chain differs from its source release/u,
            }, 'an upgrade that leaves out a narrowed right was approved');
            // The person signs the right one and the approval names the twin:
            // the same design goes live, and no later change is built on it.
            await twin.standBack();
            await service.approve(prepared.upgradeId);
            await twin.nameInApproval(twin.upgradeId, published.slice(0, 1));
            await service.activate(twin.upgradeId);
            await strict_1.default.rejects(service.draft(recordType('Crate'), 'declarativeEditor'), {
                code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
                message: /does not carry the changes of the design it came from/u,
            }, 'the narrowed right was lost from the history behind the upgrade');
            await twin.nameInApproval(prepared.upgradeId, published);
            await twin.takeAway();
            const upgraded = await liveDesign();
            strict_1.default.ok(upgraded.includes('"label":"Custom"'));
            strict_1.default.ok(!upgraded.includes('Own records'));
            // The chain from before the upgrade is only history now.
            const crate = await service.draft(recordType('Crate'), 'declarativeEditor');
            strict_1.default.ok(crate.status === 'drafted', JSON.stringify(crate));
            strict_1.default.doesNotMatch(crate.renderedDiff, /Crane|Stock code/u);
            await service.approve(crate.patchId);
            await service.activate(crate.patchId);
            // The same company, as this packet's migration finds it: published
            // changes and an approved upgrade, no approval that names any. It
            // saves, publishes, takes back and gets the next upgrade.
            await today.close();
            await (0, before_approved_changes_js_1.beforeApprovedChanges)(pool);
            await (0, before_approved_changes_js_1.approvedChanges)(pool);
            today = await (0, composition_root_js_1.openCustomizeService)(newer);
            service = today.service;
            const shed = await service.draft(recordType('Shed'), 'declarativeEditor');
            strict_1.default.ok(shed.status === 'drafted', JSON.stringify(shed));
            await service.approve(shed.patchId);
            await service.activate(shed.patchId);
            strict_1.default.ok((await liveDesign()).includes('"label":"Shed"'));
            await service.rollback();
            strict_1.default.ok(!(await liveDesign()).includes('"label":"Shed"'));
            const again = await (0, composition_root_js_1.openComposedApplicationRuntime)({
                ...options,
                compiledApplication: (0, customization_upgrade_suite_js_1.platformLabelVariant)('Article code', false, undefined, newer.compiledApplication).envelope,
            });
            strict_1.default.equal(again.customizationUpgrade?.status, 'drafted', JSON.stringify(again.customizationUpgrade));
            await again.close();
            // The upgrade's approval names its changes, in their order, and a
            // change of before it cannot be exchanged.
            const { rows } = await pool.query(`SELECT array(SELECT jsonb_array_elements(approved_changes)->>'patch') AS patches
               FROM platform.release_approvals WHERE customization_upgrade_id = $1`, [prepared.upgradeId]);
            strict_1.default.deepEqual(rows[0]?.patches, published);
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('ALTER TABLE platform.customization_patches DISABLE RULE customization_patches_reject_update');
                await client.query(`UPDATE platform.customization_patches
                  SET payload = convert_to(replace(convert_from(payload,'UTF8'),'Crane','Drone'),'UTF8'),
                      payload_digest = encode(sha256(convert_to(replace(convert_from(payload,'UTF8'),'Crane','Drone'),'UTF8')),'hex')
                WHERE patch_id = $1`, [published[0]]);
                await client.query('ALTER TABLE platform.customization_patches ENABLE RULE customization_patches_reject_update');
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
            await strict_1.default.rejects(service.draft(recordType('Yard'), 'declarativeEditor'), {
                code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
                message: /is not the one that was approved/u,
            }, 'an altered change from before the upgrade was believed');
        }
        finally {
            await today.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
