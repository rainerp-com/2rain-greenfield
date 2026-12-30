"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.platformLabelVariant = platformLabelVariant;
exports.assertLegacyApprovalReconciliation = assertLegacyApprovalReconciliation;
exports.assertUpgradePersistence = assertUpgradePersistence;
exports.assertCycleRejected = assertCycleRejected;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const active_release_root_js_1 = require("../../packages/postgres-provider/src/active-release-root.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const index_js_3 = require("../../packages/compiler/src/index.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
function platformLabelVariant(label, baseline = false, columnLabel, previous = customization_fixture_js_1.compiledApplication, addPermission = false, optionalField = false, baseAuthored = customization_fixture_js_1.firstPartyAuthored) {
    let authored = structuredClone(baseAuthored);
    if (optionalField) {
        const changed = (0, index_js_1.applyCustomizationPatches)(authored, [
            {
                kind: 'addField',
                entity: 'northstar.app:entity.party',
                screens: 'record',
                field: { type: 'text', label: 'Dock note' },
            },
        ]);
        strict_1.default.equal(changed.status, 'applied');
        const party = authored.package;
        authored = { ...changed.authored, package: party };
    }
    const fields = authored.fields;
    fields.find((field) => field.fieldId === 'northstar.app:field.item_sku').label = label;
    if (columnLabel) {
        const list = authored.surfaces.find((s) => s.surfaceId === 'northstar.app:surface.item_list');
        list.list.columns.find((c) => c.field === 'northstar.app:field.item_name').label = columnLabel;
    }
    const original = (0, composed_application_runtime_js_1.parseCompiledApplication)(previous);
    const parent = baseline ? original.bootstrap : original.application;
    // Narrowed to this base's permissions: an earlier base (the compatibility
    // fixture) leaves out a later module's binding (Books).
    const checkedIn = (0, unbound_permission_acknowledgement_js_1.narrowAcknowledgementToDeclared)((0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(customization_fixture_js_1.authoredPath, 'northstar.app:package.application'), new Set(authored.permissions.map((p) => p.permissionId)));
    const originalBinding = checkedIn.evaluatorBindings[0];
    const newId = 'northstar.app:permission.upgrade_review';
    const acknowledgement = addPermission
        ? {
            ...checkedIn,
            evaluatorBindings: [
                ...checkedIn.evaluatorBindings,
                { ...originalBinding, permissionId: newId },
            ],
        }
        : checkedIn;
    if (addPermission) {
        const permissions = authored.permissions;
        const declared = permissions.find((p) => p.permissionId === originalBinding.permissionId);
        permissions.push({ ...declared, permissionId: newId });
    }
    const normalized = (0, index_js_2.normalizeApplicationPackage)(authored);
    const normalizedDefinitionBytes = new TextEncoder().encode((0, index_js_2.canonicalize)(normalized));
    const compiled = (0, index_js_3.compileApplicationRelease)({
        dependencies: [],
        expectedActiveRelease: (0, index_js_3.expectedActiveReleaseFrom)(parent.compiled),
        kind: 'compilerInput',
        limits: { ...index_js_3.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_3.MODULE_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    }, acknowledgement);
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.diagnostics));
    if (compiled.status !== 'compiled')
        throw new Error('base did not compile');
    const parsed = original;
    return {
        authored,
        acknowledgement,
        envelope: {
            schemaVersion: 'northstar.web:compiled-application-release/v2',
            bootstrap: (0, index_js_1.serializeRelease)(parsed.bootstrap),
            applications: [
                ...(baseline ? [] : parsed.applications.map(index_js_1.serializeRelease)),
                (0, index_js_1.serializeRelease)({ compiled, normalizedDefinitionBytes }),
            ],
        },
    };
}
// shape left by 0035. The transaction restores the original schema and rows.
async function assertLegacyApprovalReconciliation(pool, attemptId) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query(`ALTER TABLE platform.release_approvals DISABLE RULE release_approvals_reject_update;
      ALTER TABLE platform.release_approvals DROP COLUMN IF EXISTS customization_reconciliation_required;
      ALTER TABLE platform.customization_patches DROP COLUMN IF EXISTS compiler_acknowledgement;
      ALTER TABLE platform.customization_upgrades DROP COLUMN IF EXISTS compiler_acknowledgement;
      DROP TRIGGER IF EXISTS customization_upgrade_patch_refs ON platform.customization_upgrades;
      DROP FUNCTION IF EXISTS platform.check_customization_patch_refs();
      DROP FUNCTION IF EXISTS platform.customization_patch_refs_valid(uuid,uuid,bytea)`);
        await client.query('UPDATE platform.release_approvals SET source_decision_id=NULL,customization_upgrade_id=NULL WHERE activation_attempt_id=$1', [attemptId]);
        const original = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(customization_fixture_js_1.migrationsDirectory, '0035_customization_upgrade_bindings.sql'), 'utf8');
        const backfill = /UPDATE platform\.release_approvals AS a SET customization_upgrade_id[\s\S]*?;/u.exec(original)[0];
        await client.query(backfill);
        const approval = () => client.query(`SELECT customization_upgrade_id,(to_jsonb(a)->>'customization_reconciliation_required')::boolean AS ambiguous FROM platform.release_approvals a WHERE activation_attempt_id=$1`, [attemptId]);
        strict_1.default.ok((await approval()).rows[0].customization_upgrade_id, '0035 inferred the id from the release pair');
        await client.query('ALTER TABLE platform.release_approvals ENABLE RULE release_approvals_reject_update');
        const correction = (0, node_fs_1.readdirSync)(customization_fixture_js_1.migrationsDirectory).find((name) => name.endsWith('_verified_release_history.sql'));
        if (correction)
            await client.query((0, node_fs_1.readFileSync)((0, node_path_1.resolve)(customization_fixture_js_1.migrationsDirectory, correction), 'utf8'));
        strict_1.default.deepEqual((await approval()).rows[0], { customization_upgrade_id: null, ambiguous: true }, 'an approval with no original action evidence requires reconciliation');
    }
    finally {
        await client.query('ROLLBACK');
        client.release();
    }
}
async function assertUpgradePersistence(pool, databaseUrl, tenantSlug, upgradeId) {
    const identities = await (0, composed_application_runtime_js_1.ensureScope)(pool, tenantSlug, 'production');
    const foreign = await (0, composed_application_runtime_js_1.ensureScope)(pool, 'upgrade-foreign', 'production');
    const otherEnvironment = await (0, composed_application_runtime_js_1.ensureScope)(pool, tenantSlug, 'staging');
    const runtimePool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 2);
    try {
        const refusals = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, await (0, composed_application_runtime_js_1.trustedContext)(identities.runtime), (client) => client.query('SELECT diagnostic FROM platform.customization_upgrade_refusals'));
        strict_1.default.equal(refusals.rows[0]?.diagnostic.code, 'FIELD_COLLISION');
        for (const identity of [foreign.runtime, otherEnvironment.runtime]) {
            await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, await (0, composed_application_runtime_js_1.trustedContext)(identity), async (client) => {
                const refused = await client.query('SELECT diagnostic FROM platform.customization_upgrade_refusals');
                strict_1.default.equal(refused.rowCount, 0, 'upgrade refusals must be tenant and environment scoped');
                const rows = await client.query('SELECT * FROM platform.customization_upgrades');
                strict_1.default.equal(rows.rowCount, 0, 'upgrade rows must be tenant and environment scoped');
            });
        }
        await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, await (0, composed_application_runtime_js_1.trustedContext)(identities.runtime), async (client) => {
            strict_1.default.equal((await client.query('SELECT * FROM platform.customization_upgrades WHERE upgrade_id = $1', [upgradeId])).rowCount, 1);
        });
        const original = await pool.query('SELECT * FROM platform.customization_upgrades WHERE upgrade_id = $1', [
            upgradeId,
        ]);
        const row = original.rows[0];
        for (const identity of [foreign.runtime, otherEnvironment.runtime]) {
            await strict_1.default.rejects((0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, await (0, composed_application_runtime_js_1.trustedContext)(identity), async (client) => {
                await client.query(`INSERT INTO platform.customization_upgrades (
             tenant_id, environment_id, upgrade_id, source_release_id, base_release_id,
             candidate_release_id, candidate_revision_id, payload, payload_digest, authored_by
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [
                    row.tenant_id,
                    row.environment_id,
                    (0, node_crypto_1.randomUUID)(),
                    row.source_release_id,
                    row.base_release_id,
                    row.candidate_release_id,
                    row.candidate_revision_id,
                    row.payload,
                    row.payload_digest,
                    identity.principalId,
                ]);
            }), /row-level security/u);
        }
        for (const query of [
            'UPDATE platform.customization_upgrades SET payload_digest = payload_digest',
            'DELETE FROM platform.customization_upgrades',
        ])
            await strict_1.default.rejects(pool.query(query), /immutable_release_write_guard_reject/u);
        await strict_1.default.rejects(pool.query(`INSERT INTO platform.customization_upgrades
       SELECT tenant_id, environment_id, gen_random_uuid(), source_release_id, base_release_id,
              candidate_release_id, candidate_revision_id, payload, repeat('0',64), authored_by, created_at
         FROM platform.customization_upgrades WHERE upgrade_id = $1`, [upgradeId]), /customization_upgrades_binding/u);
        const firstParty = await pool.query(`SELECT r.release_id FROM platform.tenant_releases r JOIN platform.app_package_revisions v ON v.tenant_id=r.tenant_id AND v.revision_id=r.app_package_revision_id WHERE r.tenant_id=$1 AND r.environment_id=$2 AND v.provenance='firstParty' AND NOT EXISTS (SELECT 1 FROM platform.customization_upgrades u WHERE u.tenant_id=r.tenant_id AND u.environment_id=r.environment_id AND u.base_release_id=r.release_id) LIMIT 1`, [row.tenant_id, row.environment_id]);
        const firstPartyId = firstParty.rows[0].release_id;
        const originalIds = JSON.parse(row.payload.toString()).patchIds;
        for (const ids of [
            [42],
            [originalIds[0], originalIds[0]],
            [(0, node_crypto_1.randomUUID)()],
        ]) {
            const payload = Buffer.from((0, index_js_2.canonicalize)({
                ...JSON.parse(row.payload.toString()),
                baseReleaseId: firstPartyId,
                patchIds: ids,
            }));
            await strict_1.default.rejects(pool.query(`INSERT INTO platform.customization_upgrades (tenant_id, environment_id, upgrade_id, source_release_id, base_release_id, candidate_release_id, candidate_revision_id, payload, payload_digest, authored_by)
         VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,$6,$7,$8,$9)`, [
                row.tenant_id,
                row.environment_id,
                row.source_release_id,
                firstPartyId,
                row.candidate_release_id,
                row.candidate_revision_id,
                payload,
                (0, node_crypto_1.createHash)('sha256').update(payload).digest('hex'),
                row.authored_by,
            ]), /invalid customization patch references/u);
        }
        for (const [baseId, revisionId] of [
            [row.source_release_id, row.candidate_revision_id],
            [
                firstPartyId,
                (await pool.query('SELECT app_package_revision_id FROM platform.tenant_releases WHERE release_id=$1', [firstPartyId])).rows[0].app_package_revision_id,
            ],
        ]) {
            const payload = Buffer.from((0, index_js_2.canonicalize)({
                ...JSON.parse(row.payload.toString('utf8')),
                baseReleaseId: baseId,
                candidateRevisionId: revisionId,
            }));
            await strict_1.default.rejects(pool.query(`INSERT INTO platform.customization_upgrades(tenant_id, environment_id, upgrade_id, source_release_id, base_release_id, candidate_release_id, candidate_revision_id, payload, payload_digest, authored_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [
                row.tenant_id,
                row.environment_id,
                (0, node_crypto_1.randomUUID)(),
                row.source_release_id,
                baseId,
                row.candidate_release_id,
                revisionId,
                payload,
                (0, node_crypto_1.createHash)('sha256').update(payload).digest('hex'),
                row.authored_by,
            ]), /customization upgrade release binding is invalid/u, 'a valid digest cannot substitute another base or revision');
        }
        const grants = await pool.query(`SELECT privilege_type FROM information_schema.role_table_grants
        WHERE table_schema = 'platform' AND table_name = 'customization_upgrades' AND grantee = 'north_star_runtime'
        ORDER BY privilege_type`);
        strict_1.default.deepEqual(grants.rows.map((row) => row.privilege_type), ['INSERT', 'SELECT']);
    }
    finally {
        await runtimePool.end();
    }
}
async function assertCycleRejected(pool, options, envelope, id) {
    // Corrupt just the historical edge in the disposable database. Restore the
    // same immutable bytes and constraints before exercising normal rollback.
    const original = (await pool.query(`SELECT * FROM platform.customization_upgrades WHERE upgrade_id=$1`, [
        id,
    ])).rows[0];
    const constraint = (await pool.query(`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid='platform.customization_upgrades'::regclass AND conname='customization_upgrades_binding'`)).rows[0].definition;
    await pool.query('ALTER TABLE platform.customization_upgrades DISABLE RULE customization_upgrades_reject_update');
    await pool.query('ALTER TABLE platform.customization_upgrades DROP CONSTRAINT customization_upgrades_binding');
    try {
        await pool.query('UPDATE platform.customization_upgrades SET base_release_id=candidate_release_id WHERE upgrade_id=$1', [id]);
        await strict_1.default.rejects((0, active_release_root_js_1.readActiveRelease)(options), /lineage contains a cycle/u);
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            ...options,
            compiledApplication: envelope,
        });
        const service = await (0, composition_root_js_1.openCustomizeService)({
            ...options,
            compiledApplication: envelope,
        });
        try {
            const diagnostic = runtime.customizationUpgrade;
            strict_1.default.ok(diagnostic?.status === 'refused');
            strict_1.default.match(diagnostic.message, /lineage contains a cycle/u);
            const status = await service.service.status();
            strict_1.default.equal(status.upgradeRefusal?.code, 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE');
            strict_1.default.equal(status.activeReleaseId, runtime.activeReleaseId);
            strict_1.default.equal(status.historyUnavailable, true);
            strict_1.default.equal(status.rollbackAvailable, true, 'verified rollback survives unreadable replay metadata');
            const page = await (0, customize_screen_js_1.renderCustomizeScreen)(service.service, '/?customize', null);
            strict_1.default.match(page.html, /customization history is unavailable/u);
            strict_1.default.match(page.html, /Roll back the latest change/u);
            strict_1.default.match(page.html, /data-starter-unreadable/u);
            const rolled = await service.service.rollback(status.activeReleaseId, String(status.activeFence));
            strict_1.default.equal(rolled.releaseId, (await pool.query('SELECT source_release_id FROM platform.customization_upgrades WHERE upgrade_id=$1', [id])).rows[0].source_release_id);
        }
        finally {
            await service.close();
            await runtime.close();
        }
    }
    finally {
        await pool.query('UPDATE platform.customization_upgrades SET base_release_id=$1 WHERE upgrade_id=$2', [original.base_release_id, id]);
        await pool.query(`ALTER TABLE platform.customization_upgrades ADD CONSTRAINT customization_upgrades_binding ${constraint}`);
        await pool.query('ALTER TABLE platform.customization_upgrades ENABLE RULE customization_upgrades_reject_update');
    }
}
