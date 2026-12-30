"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-571 (estimate 240 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const postgres_js_1 = require("../helpers/postgres.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const customization_upgrade_suite_js_1 = require("../helpers/customization-upgrade-suite.js");
(0, node_test_1.default)('a tenant with Equipment and a purchase-order layout takes a platform upgrade without changing its patch rows', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('upgrade-layout-survival', async ({ connection, pool }) => {
        const compatibility = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)();
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'upgrade-layout',
            compiledApplication: compatibility.release,
        };
        const old = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
        const service = await (0, composition_root_js_1.openCustomizeService)(options);
        const patches = () => pool
            .query(`SELECT to_jsonb(p) AS row FROM platform.customization_patches p WHERE tenant_id=$1 AND environment_id=$2 ORDER BY created_at,patch_id`, [old.identity.tenantId, old.identity.environmentId])
            .then((r) => r.rows);
        // The upgrade also brings a field on the purchase order.
        const noted = (0, index_js_1.applyCustomizationPatches)(compatibility.authored, [
            {
                kind: 'addField',
                entity: 'northstar.app:entity.purchase_order',
                screens: 'record',
                field: { type: 'text', label: 'Dock note' },
            },
        ]);
        strict_1.default.equal(noted.status, 'applied');
        const successor = (0, customization_upgrade_suite_js_1.platformLabelVariant)('Stock identifier', false, undefined, compatibility.release, false, false, {
            ...noted.authored,
            package: compatibility.authored.package,
        });
        const target = () => service.service
            .targets()
            .then((t) => t.layouts.find((l) => l.body.surfaceId.endsWith(':surface.purchase_order_form') &&
            l.body.mode === 'create'));
        const save = async (change) => {
            const draft = await service.service.draft(change, 'declarativeEditor');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await service.service.approve(draft.patchId);
            return service.service.activate(draft.patchId);
        };
        const delivery = 'tenant-section/2ea905ad-e361-41fa-bb3f-13571d071b94';
        let source;
        let before;
        let chain;
        const recordId = (0, node_crypto_1.randomUUID)();
        let parentId;
        try {
            await save(customization_fixture_js_1.equipment);
            strict_1.default.equal((await (0, customization_fixture_js_1.createEquipment)(old, recordId)).outcome, 'succeeded');
            const sourceLayout = await target();
            const newLayout = (0, index_js_1.customizationTargets)((0, index_js_2.normalizeApplicationPackage)(successor.authored)).layouts.find((l) => l.body.surfaceId === sourceLayout.body.surfaceId &&
                l.body.mode === 'create');
            const baseSection = newLayout.body.sections.find((s) => s.fields.some((f) => f.label.text === 'Dock note'));
            const index = baseSection.fields.findIndex((f) => f.label.text === 'Dock note');
            strict_1.default.ok(index > 0);
            parentId = baseSection.fields[index - 1].id;
            const originalSection = sourceLayout.body.sections.find((s) => s.fields.some((f) => f.id === parentId));
            source = (await save((0, index_js_1.draftLayoutRevision)(sourceLayout, [
                {
                    kind: 'createSection',
                    schemaVersion: 'v6',
                    id: delivery,
                    parent: sourceLayout.body.slotId,
                    position: { edge: 'last' },
                    label: { schemaVersion: 'v6', text: 'Delivery' },
                },
                {
                    kind: 'move',
                    schemaVersion: 'v6',
                    id: parentId,
                    parent: originalSection.id,
                    destination: delivery,
                    position: { edge: 'last' },
                },
            ]))).releaseId;
            before = await patches();
            chain = (await service.service.status()).activeChain.map((p) => p.patchId);
        }
        finally {
            await service.close();
            await old.close();
        }
        const next = { ...options, compiledApplication: successor.envelope };
        const boot = await (0, composition_root_js_1.openComposedApplicationRuntime)(next);
        const newer = await (0, composition_root_js_1.openCustomizeService)(next);
        try {
            const prepared = boot.customizationUpgrade;
            strict_1.default.ok(prepared?.status === 'drafted', JSON.stringify(prepared));
            strict_1.default.equal(boot.activeReleaseId, source);
            strict_1.default.ok(prepared.report);
            strict_1.default.deepEqual(await patches(), before);
            strict_1.default.equal(prepared.report.approvalMode, 'Manual');
            strict_1.default.deepEqual(prepared.report.findings, []);
            await strict_1.default.rejects(newer.service.activate(prepared.upgradeId), {
                code: 'CUSTOMIZE_NOT_APPROVED',
            });
            await newer.service.approve(prepared.upgradeId);
            const activate = () => newer.service.activate(prepared.upgradeId);
            const live = process.env.CI
                ? await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)('8e3603b8e734a14ed350f2f2f7f64d1e2b034eb7', async (run) => {
                    const read = () => (0, archived_runtime_process_js_1.archivedRuntimeRead)(run, {
                        databaseUrl: options.databaseUrl,
                        identity: boot.identity,
                    });
                    const { REPLAYED_LAYOUT_READER } = await import('../../packages/canonical-model/src/index.js');
                    strict_1.default.equal((await read()).outcome, 'loaded');
                    const activated = await activate();
                    const refused = await read();
                    strict_1.default.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY', JSON.stringify(refused));
                    strict_1.default.match(refused.message ?? '', new RegExp(`surface-manifest requires version ${REPLAYED_LAYOUT_READER}`, 'u'));
                    return activated;
                })
                : await activate();
            const status = await newer.service.status();
            strict_1.default.equal(status.activeReleaseId, live.releaseId);
            strict_1.default.deepEqual(status.activeChain.map((p) => p.patchId), chain);
            strict_1.default.deepEqual(await patches(), before);
            const layout = (await newer.service.targets()).layouts.find((l) => l.body.surfaceId.endsWith(':surface.purchase_order_form') &&
                l.body.mode === 'create');
            const section = layout.body.sections.find((s) => s.id === delivery);
            strict_1.default.deepEqual(section.fields.map((f) => f.id), [parentId, 'northstar.app:field.custom_purchase_order_dock_note']);
            const evidence = await pool.query(`SELECT payload FROM platform.customization_upgrades WHERE upgrade_id=$1 AND candidate_release_id=$2 AND source_release_id=$3`, [prepared.upgradeId, live.releaseId, source]);
            const binding = JSON.parse(evidence.rows[0].payload.toString('utf8'));
            strict_1.default.deepEqual(binding.patchIds, chain);
            strict_1.default.ok(binding.layoutEvidence.some((l) => l.placementRuleVersion === 1 &&
                l.resultLayoutDigest === (0, index_js_2.layoutDigest)(layout.body)));
            strict_1.default.deepEqual((await (0, customization_fixture_js_1.listEquipment)(boot)).records.map((r) => r.recordId), [recordId]);
            const later = await newer.service.draft((0, index_js_1.draftLayoutRevision)(layout, [
                {
                    kind: 'rename',
                    schemaVersion: 'v6',
                    id: delivery,
                    parent: layout.body.slotId,
                    label: { schemaVersion: 'v6', text: 'Receiving dock' },
                },
            ]), 'declarativeEditor');
            strict_1.default.ok(later.status === 'drafted', JSON.stringify(later));
            const withDraft = await patches();
            strict_1.default.deepEqual(withDraft.filter(({ row }) => row.patch_id !== later.patchId), before);
            strict_1.default.equal((await newer.service.rollback(live.releaseId, String(status.activeFence))).releaseId, source);
            strict_1.default.deepEqual(await patches(), withDraft);
        }
        finally {
            await newer.close();
            await boot.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
