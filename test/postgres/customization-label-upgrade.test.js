"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-141 (estimate 481 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const active_release_root_js_1 = require("../../packages/postgres-provider/src/active-release-root.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const postgres_js_1 = require("../helpers/postgres.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const customization_upgrade_suite_js_1 = require("../helpers/customization-upgrade-suite.js");
(0, node_test_1.default)('a platform label upgrade preserves the field and layout, waits for approval, activates and rolls back', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-upgrade', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'upgrade-proof';
        const options = { databaseUrl, tenantSlug };
        let runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const old = await (0, composition_root_js_1.openCustomizeService)(options);
        const fieldId = 'northstar.app:field.custom_item_shelf_code';
        const savedColumns = [
            'northstar.app:list_column.item_list_item',
            'northstar.app:list_column.item_list_sku',
        ];
        let sourceRoot;
        let sourceFence;
        try {
            for (const patch of [
                {
                    kind: 'addField',
                    entity: 'northstar.app:entity.item',
                    field: { label: 'Shelf code', type: 'text' },
                },
                {
                    kind: 'arrangeLayout',
                    surface: 'northstar.app:surface.item_list',
                    relabel: [
                        {
                            field: 'northstar.app:field.item_name',
                            label: 'Warehouse name',
                        },
                    ],
                },
                {
                    kind: 'saveListView',
                    surface: 'northstar.app:surface.item_list',
                    label: 'Warehouse lookup',
                    columns: savedColumns,
                    sort: [{ column: savedColumns[0], direction: 'ascending' }],
                    filters: [],
                },
                {
                    kind: 'addMetricCard',
                    surface: 'northstar.app:surface.item_list',
                    label: 'Catalog prices in CAD',
                    sumField: 'northstar.app:field.item_price_cad',
                },
            ]) {
                const drafted = await old.service.draft(patch, 'declarativeEditor');
                strict_1.default.equal(drafted.status, 'drafted');
                if (drafted.status !== 'drafted')
                    return;
                await old.service.approve(drafted.patchId);
                await old.service.activate(drafted.patchId);
                if (patch.kind === 'addField') {
                    const extended = (0, customization_upgrade_suite_js_1.platformLabelVariant)('Stock code', false, undefined, customization_fixture_js_1.compiledApplication, true);
                    const newer = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, tenantSlug, {
                        compiledApplication: extended.envelope,
                        customization: {
                            acknowledgement: extended.acknowledgement,
                            firstPartyAuthored: extended.authored,
                        },
                    });
                    try {
                        strict_1.default.equal(newer.activeReleaseId, drafted.releaseId);
                        strict_1.default.equal(newer.customizationUpgrade?.status, 'drafted', 'a new active permission must allow the field-only historical chain to upgrade');
                    }
                    finally {
                        await newer.close();
                    }
                }
            }
            sourceRoot = (await old.service.status()).activeReleaseRoot;
            sourceFence = await (0, customization_fixture_js_1.pointerFence)(pool, runtime.identity.tenantId);
        }
        finally {
            await old.close();
            await runtime.close();
        }
        // The first-party field now collides with the tenant's field label.
        const conflict = (0, customization_upgrade_suite_js_1.platformLabelVariant)('Shelf code');
        runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            ...options,
            compiledApplication: conflict.envelope,
        });
        try {
            strict_1.default.equal(runtime.releaseRoot, sourceRoot);
            const diagnostic = runtime.customizationUpgrade;
            strict_1.default.equal(diagnostic?.status, 'rejected');
            strict_1.default.ok(diagnostic && diagnostic.status === 'rejected');
            strict_1.default.equal(diagnostic.code, 'FIELD_COLLISION');
            strict_1.default.match(JSON.stringify(diagnostic.issues), /northstar.app:field.item_sku/u);
            strict_1.default.match(JSON.stringify(diagnostic.issues), /Shelf code/u);
            strict_1.default.deepEqual((0, customization_service_js_1.upgradeLogFields)(diagnostic), {
                status: 'rejected',
                code: 'FIELD_COLLISION',
                sourceReleaseId: runtime.activeReleaseId,
                baseReleaseRoot: (0, composed_application_runtime_js_1.parseCompiledApplication)(conflict.envelope)
                    .application.compiled.releaseRoot,
            }, 'bootstrap logs must contain only opaque identifiers and diagnostic codes');
            strict_1.default.equal(await (0, customization_fixture_js_1.pointerFence)(pool, runtime.identity.tenantId), sourceFence);
            const again = await (0, composition_root_js_1.openComposedApplicationRuntime)({
                ...options,
                compiledApplication: conflict.envelope,
            });
            try {
                strict_1.default.deepEqual(again.customizationUpgrade, diagnostic);
            }
            finally {
                await again.close();
            }
        }
        finally {
            await runtime.close();
        }
        // The tenant relabels this column. Both proposed platform labels
        // disappear in the replay, leaving one candidate for different bases.
        const discardedBase = (0, customization_upgrade_suite_js_1.platformLabelVariant)('Stock number', false, 'Office item');
        const discarded = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            ...options,
            compiledApplication: discardedBase.envelope,
        });
        const pending = discarded.customizationUpgrade;
        await discarded.close();
        strict_1.default.ok(pending?.status === 'drafted');
        const intermediate = (0, customization_upgrade_suite_js_1.platformLabelVariant)('Stock number', false, 'Catalog item');
        // Two distinct first-party releases carry this same package revision.
        const upgraded = (0, customization_upgrade_suite_js_1.platformLabelVariant)('Stock number', false, 'Catalog item', intermediate.envelope);
        runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            ...options,
            compiledApplication: upgraded.envelope,
        });
        const service = await (0, composition_root_js_1.openCustomizeService)({
            ...options,
            compiledApplication: upgraded.envelope,
        });
        try {
            const prepared = runtime.customizationUpgrade;
            strict_1.default.ok(prepared && prepared.status === 'drafted');
            strict_1.default.equal(await (0, customization_fixture_js_1.pointerFence)(pool, runtime.identity.tenantId), sourceFence, 'boot must not activate a replay');
            const state = await service.service.status();
            strict_1.default.equal(state.upgrades.filter((u) => u.state === 'drafted').length, 2);
            const upgrade = state.upgrades.find((u) => u.upgradeId === prepared.upgradeId);
            const other = state.upgrades.find((u) => u.upgradeId === pending.upgradeId);
            strict_1.default.equal(other.candidateRevisionId, upgrade.candidateRevisionId);
            strict_1.default.notEqual(other.baseReleaseId, upgrade.baseReleaseId);
            strict_1.default.equal(upgrade.upgradeId, prepared.upgradeId);
            strict_1.default.equal(upgrade.state, 'drafted');
            await strict_1.default.rejects(service.service.activate(upgrade.upgradeId), /approve it first/u);
            const candidate = await pool.query(`SELECT desired_state FROM platform.app_package_revisions WHERE revision_id = $1`, [upgrade.candidateRevisionId]);
            const definition = JSON.parse(candidate.rows[0].desired_state.toString('utf8'));
            strict_1.default.equal(definition.fields.find((field) => field.fieldId === fieldId)?.label, 'Shelf code');
            strict_1.default.equal(definition.fields.find((field) => field.fieldId === 'northstar.app:field.item_sku')?.label, 'Stock number');
            strict_1.default.ok(definition.surfaces
                .find((surface) => surface.surfaceId === 'northstar.app:surface.item_list')
                ?.list?.columns.some((column) => column.label === 'Warehouse name'));
            strict_1.default.deepEqual(definition.surfaces
                .find((surface) => surface.surfaceId === 'northstar.app:surface.item_list')
                ?.list?.views.find((view) => view.label === 'Warehouse lookup')
                ?.layout?.columns, savedColumns);
            strict_1.default.equal(definition.surfaces
                .find((surface) => surface.surfaceId === 'northstar.app:surface.inventory_today')
                ?.launcher?.metrics?.find((metric) => metric.label === 'Catalog prices in CAD')?.sumField, 'northstar.app:field.item_price_cad');
            await (0, customization_upgrade_suite_js_1.assertUpgradePersistence)(pool, databaseUrl, tenantSlug, upgrade.upgradeId);
            await pool.query('ALTER TABLE platform.customization_upgrades DISABLE RULE customization_upgrades_reject_update');
            const history = (await service.service.status()).upgrades.map((record) => record.upgradeId);
            strict_1.default.ok(history.includes(other.upgradeId));
            strict_1.default.ok(history.includes(upgrade.upgradeId));
            const oldPayload = (await pool.query('SELECT payload FROM platform.customization_upgrades WHERE upgrade_id=$1', [other.upgradeId])).rows[0].payload;
            const setPayload = (bytes) => pool.query('UPDATE platform.customization_upgrades SET payload=$2,payload_digest=$3 WHERE upgrade_id=$1', [
                other.upgradeId,
                bytes,
                (0, node_crypto_1.createHash)('sha256').update(bytes).digest('hex'),
            ]);
            try {
                await setPayload(Buffer.from((0, index_js_1.canonicalize)({
                    ...JSON.parse(oldPayload.toString()),
                    patchIds: [42],
                })));
                const isolated = await service.service.status();
                strict_1.default.deepEqual(isolated.upgrades.map((record) => record.upgradeId), history.filter((id) => id !== other.upgradeId));
            }
            finally {
                await setPayload(oldPayload);
                await pool.query('ALTER TABLE platform.customization_upgrades ENABLE RULE customization_upgrades_reject_update');
            }
            const approval = await service.service.approve(upgrade.upgradeId);
            await (0, customization_upgrade_suite_js_1.assertLegacyApprovalReconciliation)(pool, approval.activationAttemptId);
            strict_1.default.match(approval.renderedDiff, /Stock number/u);
            strict_1.default.equal((await pool.query('SELECT customization_upgrade_id FROM platform.release_approvals WHERE activation_attempt_id=$1', [approval.activationAttemptId])).rows[0]?.customization_upgrade_id, upgrade.upgradeId);
            await strict_1.default.rejects(service.service.activate(other.upgradeId), /no current approval/, 'approval must select the requested upgrade');
            await strict_1.default.rejects(service.service.rollback(upgrade.candidateReleaseId), /live release changed/iu, 'rollback must match the displayed release');
            strict_1.default.equal(await (0, customization_fixture_js_1.pointerFence)(pool, runtime.identity.tenantId), sourceFence);
            const laterCheckout = await (0, composition_root_js_1.openCustomizeService)({
                ...options,
                compiledApplication: discardedBase.envelope,
            });
            try {
                await strict_1.default.rejects(laterCheckout.service.activate(upgrade.upgradeId), { code: 'CUSTOMIZE_BASE_MOVED' });
                strict_1.default.equal(await (0, customization_fixture_js_1.pointerFence)(pool, runtime.identity.tenantId), sourceFence);
            }
            finally {
                await laterCheckout.close();
            }
            await service.service.activate(upgrade.upgradeId);
            strict_1.default.equal((await service.service.status()).activeReleaseRoot, prepared.releaseRoot);
            strict_1.default.equal((await (0, active_release_root_js_1.readActiveRelease)(options))?.baseReleaseRoot, (0, composed_application_runtime_js_1.parseCompiledApplication)(upgraded.envelope).application.compiled
                .releaseRoot, 'the agent guard follows the new first-party base after activation');
            const roots = await pool.query(`SELECT content_hash FROM platform.tenant_releases
            WHERE tenant_id=$1 AND environment_id=$2 AND app_package_revision_id =
            (SELECT app_package_revision_id FROM platform.tenant_releases WHERE release_id=$3)`, [
                runtime.identity.tenantId,
                runtime.identity.environmentId,
                upgrade.baseReleaseId,
            ]);
            strict_1.default.ok(roots.rows.some((row) => row.content_hash ===
                (0, composed_application_runtime_js_1.parseCompiledApplication)(intermediate.envelope).application
                    .compiled.releaseRoot));
            strict_1.default.notEqual((0, composed_application_runtime_js_1.parseCompiledApplication)(intermediate.envelope).application.compiled
                .releaseRoot, (0, composed_application_runtime_js_1.parseCompiledApplication)(upgraded.envelope).application.compiled
                .releaseRoot);
            const restarted = await (0, composition_root_js_1.openComposedApplicationRuntime)({
                ...options,
                compiledApplication: upgraded.envelope,
            });
            try {
                strict_1.default.equal(restarted.releaseRoot, prepared.releaseRoot);
                strict_1.default.equal(restarted.customizationUpgrade?.status, 'current');
            }
            finally {
                await restarted.close();
            }
            const predecessorReceipt = (await pool.query(`SELECT proof.verification_receipt_id, proof.fence FROM platform.release_activation_verification_receipts AS proof
                JOIN platform.release_approvals AS approval USING (tenant_id, environment_id)
               WHERE proof.tenant_id=$1 AND proof.environment_id=$2 AND proof.activated_release_id=$3
                 AND approval.activation_attempt_id=$4 AND approval.expected_pointer_id=proof.pointer_id
                 AND approval.expected_release_id=proof.activated_release_id AND approval.expected_fence=proof.fence`, [
                runtime.identity.tenantId,
                runtime.identity.environmentId,
                upgrade.sourceReleaseId,
                approval.activationAttemptId,
            ])).rows[0];
            await pool.query('ALTER TABLE platform.release_activation_verification_receipts DISABLE RULE release_activation_verification_receipts_reject_update');
            try {
                await pool.query('UPDATE platform.release_activation_verification_receipts SET fence=fence+100 WHERE verification_receipt_id=$1', [predecessorReceipt.verification_receipt_id]);
                await strict_1.default.rejects(service.service.rollback(), {
                    code: 'ROLLBACK_FORWARD_ACTIVATION_NOT_VERIFIED',
                });
            }
            finally {
                await pool.query('UPDATE platform.release_activation_verification_receipts SET fence=$2 WHERE verification_receipt_id=$1', [
                    predecessorReceipt.verification_receipt_id,
                    predecessorReceipt.fence,
                ]);
                await pool.query('ALTER TABLE platform.release_activation_verification_receipts ENABLE RULE release_activation_verification_receipts_reject_update');
            }
            // A later pre-tenant baseline omits the old first-party releases from
            // the file. Their immutable database artifacts still reproduce intent.
            const nextBase = (0, customization_upgrade_suite_js_1.platformLabelVariant)('Platform stock number', true);
            const nextRuntime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
                ...options,
                compiledApplication: nextBase.envelope,
            });
            const nextService = await (0, composition_root_js_1.openCustomizeService)({
                ...options,
                compiledApplication: nextBase.envelope,
            });
            try {
                strict_1.default.equal(nextRuntime.customizationUpgrade?.status, 'drafted');
                strict_1.default.equal((await nextService.service.status()).activeReleaseRoot, prepared.releaseRoot);
                await (0, customization_upgrade_suite_js_1.assertCycleRejected)(pool, options, upgraded.envelope, upgrade.upgradeId);
            }
            finally {
                await nextService.close();
                await nextRuntime.close();
            }
            strict_1.default.equal((await service.service.status()).activeReleaseRoot, sourceRoot, 'rollback must restore the exact prior tenant release');
            strict_1.default.notEqual(await (0, customization_fixture_js_1.pointerFence)(pool, runtime.identity.tenantId), sourceFence, 'rollback advances the fence');
        }
        finally {
            await service.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
