"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-403 (estimate 307 s)
require("../helpers/use-orders-design.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const customization_patch_record_js_1 = require("../helpers/customization-patch-record.js");
const postgres_js_1 = require("../helpers/postgres.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const customization_live_suite_js_1 = require("../helpers/customization-live-suite.js");
(0, node_test_1.default)('a drafted change is recorded append-only beside its tenant revision and staged release, and nothing goes live', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-draft', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ],
            compiledApplication: customization_fixture_js_1.compiledApplication,
            databaseUrl,
            inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
            localDemoIdentity: true,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            tenantSlug: customization_live_suite_js_1.tenantSlug,
        });
        try {
            const opened = await (0, customization_service_js_1.openCustomizationService)({
                writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
                acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(customization_fixture_js_1.authoredPath, 'northstar.app:package.application'),
                compiledApplication: customization_fixture_js_1.compiledApplication,
                databaseUrl,
                firstPartyAuthored: customization_fixture_js_1.firstPartyAuthored,
                migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
                tenantSlug: customization_live_suite_js_1.tenantSlug,
            });
            try {
                // The model has finished, and the draft is waiting on the release lock.
                // Stop before releasing it; neither a candidate release nor a patch may appear.
                const stopped = new AbortController();
                const lock = await pool.connect();
                const counts = async () => (await pool.query('SELECT (SELECT count(*) FROM platform.customization_patches) AS patches, (SELECT count(*) FROM platform.app_package_revisions) AS revisions')).rows;
                const before = await counts();
                let attempt;
                try {
                    await lock.query('BEGIN');
                    await lock.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
                        `northstar.release-scope:${runtime.identity.tenantId}:${runtime.identity.environmentId}`,
                    ]);
                    attempt = opened.service.draft(customization_fixture_js_1.equipment, 'conversationalAi', stopped.signal);
                    const until = performance.now() + 90000;
                    for (;;) {
                        const wait = await pool.query("SELECT 1 FROM pg_locks waiter JOIN pg_locks holder USING (locktype,database,classid,objid,objsubid) WHERE holder.pid=$1 AND holder.granted AND NOT waiter.granted AND waiter.locktype='advisory'", [
                            (await lock.query('SELECT pg_backend_pid() AS pid')).rows[0]
                                .pid,
                        ]);
                        if (wait.rowCount)
                            break;
                        strict_1.default.ok(performance.now() < until, 'draft never reached the held release lock');
                        await new Promise((resolve) => setTimeout(resolve, 100));
                    }
                    stopped.abort();
                }
                finally {
                    await lock.query('ROLLBACK');
                    lock.release();
                }
                await strict_1.default.rejects(attempt, /abort/iu);
                strict_1.default.deepEqual(await counts(), before);
                const drafted = await opened.service.draft(customization_fixture_js_1.equipment, 'declarativeEditor');
                strict_1.default.equal(drafted.status, 'drafted');
                if (drafted.status !== 'drafted')
                    return;
                strict_1.default.equal(drafted.reused, false);
                strict_1.default.match(drafted.renderedDiff, /New record type "Equipment" with 4 fields/u);
                strict_1.default.equal(await (0, customization_fixture_js_1.activeReleaseId)(pool, runtime.identity.tenantId), runtime.activeReleaseId, 'drafting moves no pointer');
                const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)(customization_fixture_js_1.compiledApplication).application.compiled
                    .releaseRoot;
                const row = await (0, customization_patch_record_js_1.recordedPatch)(pool, drafted.patchId);
                strict_1.default.equal(row.patch_kind, 'addRecordType');
                strict_1.default.equal(row.channel, 'declarativeEditor');
                strict_1.default.equal(row.authored_by, runtime.identity.principalId);
                strict_1.default.equal(row.base_release_root, tip);
                strict_1.default.equal(row.payload_digest, (0, node_crypto_1.createHash)('sha256').update(row.payload).digest('hex'));
                strict_1.default.equal(row.resulting_revision_id, drafted.revisionId);
                strict_1.default.equal(row.resulting_release_id, drafted.releaseId);
                strict_1.default.equal(row.resulting_provenance, 'tenantAuthored');
                strict_1.default.equal(row.parent_revision_id, row.active_revision_id);
                strict_1.default.equal(row.resulting_parent_revision_id, row.parent_revision_id);
                strict_1.default.equal(row.resulting_release_root, drafted.releaseRoot);
                const again = await opened.service.draft(customization_fixture_js_1.equipment, 'declarativeEditor');
                strict_1.default.equal(again.status === 'drafted' && again.reused, true);
                strict_1.default.equal(again.status === 'drafted' && again.patchId, drafted.patchId);
                strict_1.default.equal(again.status === 'drafted' && again.releaseRoot, drafted.releaseRoot, 're-drafting the same change on the same base reproduces its release');
                // Review F2: a second, older revision with the same content and
                // parent -- what two identical drafts racing leave behind. The
                // re-draft must record the revision its release is linked to.
                await pool.query(`INSERT INTO platform.app_package_revisions (
                 tenant_id, revision_id, parent_revision_id, schema_version,
                 language_version, normalization_profile_version,
                 canonicalization_profile_version, hash_algorithm,
                 content_hash, desired_state, provenance, created_by,
                 created_at
               )
               SELECT tenant_id, gen_random_uuid(), parent_revision_id,
                      schema_version, language_version,
                      normalization_profile_version,
                      canonicalization_profile_version, hash_algorithm,
                      content_hash, desired_state, provenance, created_by,
                      created_at - interval '1 minute'
                 FROM platform.app_package_revisions
                WHERE revision_id = $1`, [drafted.revisionId]);
                const raced = await opened.service.draft(customization_fixture_js_1.equipment, 'declarativeEditor');
                strict_1.default.equal(raced.status === 'drafted' && raced.revisionId, drafted.revisionId, 'a reused release returns the revision it is linked to');
                strict_1.default.equal((await opened.service.status()).patches.length, 1, 'status still reads the one recorded change');
                const unsupported = await opened.service.draft({ kind: 'addWorkflow', label: 'Approve equipment purchases' }, 'declarativeEditor');
                strict_1.default.equal(unsupported.status, 'unsupported');
                const refused = await opened.service.draft({
                    entity: 'northstar.app:entity.inventory_movement',
                    field: { label: 'Note', type: 'text' },
                    kind: 'addField',
                }, 'declarativeEditor');
                strict_1.default.equal(refused.status === 'refused' && refused.code, 'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET');
                strict_1.default.equal(await (0, customization_live_suite_js_1.patchCount)(pool), 1, 'refusals record nothing');
                const status = await opened.service.status();
                strict_1.default.deepEqual(status.patches.map((patch) => patch.patchId), [drafted.patchId]);
                strict_1.default.deepEqual(status.activeChain, []);
                await strict_1.default.rejects(pool.query(`UPDATE platform.customization_patches SET channel = 'visualBuilder'`), /immutable_release_write_guard_reject/u);
                await strict_1.default.rejects(pool.query(`DELETE FROM platform.customization_patches`), /immutable_release_write_guard_reject/u);
                await strict_1.default.rejects(pool.query(`INSERT INTO platform.customization_patches
                   SELECT tenant_id, environment_id, gen_random_uuid(),
                          patch_version, patch_kind, payload,
                          repeat('0', 64), channel, authored_by,
                          base_package_id, base_package_version,
                          base_revision_id, base_release_root,
                          parent_revision_id, resulting_revision_id,
                          resulting_release_id, language_version,
                          normalization_profile_version, created_at
                     FROM platform.customization_patches`), /customization_patches_shape/u, 'a payload whose digest does not match is refused by the database');
                const insertPatch = (kind, payload) => pool.query(`INSERT INTO platform.customization_patches
                   SELECT tenant_id, environment_id, gen_random_uuid(),
                          patch_version, $2, $3::bytea,
                          encode(sha256($3::bytea), 'hex'), channel, authored_by,
                          base_package_id, base_package_version,
                          base_revision_id, base_release_root,
                          parent_revision_id, resulting_revision_id,
                          resulting_release_id, language_version,
                          normalization_profile_version, created_at
                     FROM platform.customization_patches WHERE patch_id = $1
                     RETURNING patch_id`, [drafted.patchId, kind, Buffer.from(JSON.stringify(payload))]);
                const invalidKind = 'a'.repeat(65);
                await strict_1.default.rejects(insertPatch(invalidKind, { kind: invalidKind }), /customization_patches_shape/u, 'the database refuses an identifier over 64 characters');
                await strict_1.default.rejects(insertPatch('addField', { kind: 'addChoice' }), /customization_patches_shape/u, 'the database refuses an identifier that differs from the payload');
                await strict_1.default.rejects(insertPatch('addField', {}), /customization_patches_shape/u, 'the database refuses a missing payload kind');
                strict_1.default.equal(await (0, customization_live_suite_js_1.patchCount)(pool), 1);
                // Review R4: two identical drafts at once record one change, and
                // both return exactly the release and revision that change
                // recorded.
                const vehicle = {
                    fields: [{ label: 'Name', required: true, type: 'text' }],
                    kind: 'addRecordType',
                    label: 'Vehicle',
                };
                const duplicates = await Promise.all([
                    opened.service.draft(vehicle, 'declarativeEditor'),
                    opened.service.draft(vehicle, 'declarativeEditor'),
                ]);
                const vehiclePatchId = duplicates[0].status === 'drafted' ? duplicates[0].patchId : '';
                const vehicleRow = await (0, customization_patch_record_js_1.recordedPatch)(pool, vehiclePatchId);
                for (const outcome of duplicates) {
                    strict_1.default.equal(outcome.status, 'drafted');
                    if (outcome.status !== 'drafted')
                        return;
                    strict_1.default.equal(outcome.patchId, vehiclePatchId);
                    strict_1.default.equal(outcome.releaseId, vehicleRow.resulting_release_id);
                    strict_1.default.equal(outcome.revisionId, vehicleRow.resulting_revision_id);
                }
                strict_1.default.deepEqual(duplicates
                    .map((outcome) => outcome.status === 'drafted' && outcome.reused)
                    .sort(), [false, true]);
                strict_1.default.equal(await (0, customization_live_suite_js_1.patchCount)(pool), 2);
                const stranger = await (0, composed_application_runtime_js_1.trustedContext)({
                    environmentId: (0, node_crypto_1.randomUUID)(),
                    principalId: (0, node_crypto_1.randomUUID)(),
                    tenantId: (0, node_crypto_1.randomUUID)(),
                });
                const runtimeRole = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 1);
                const visible = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimeRole, stranger, async (client) => client.query('SELECT count(*)::integer AS count FROM platform.customization_patches')).finally(() => runtimeRole.end());
                strict_1.default.equal(visible.rows[0].count, 0, 'another tenant sees no patch');
                const unknownKind = 'unrecognizedTestKind';
                const unknownPatch = { ...vehicle, kind: unknownKind };
                const refusedKind = await opened.service.draft(unknownPatch, 'declarativeEditor');
                strict_1.default.equal(refusedKind.status, 'unsupported', 'the write parser refuses the unrecognized patch kind');
                strict_1.default.equal(refusedKind.status === 'unsupported' &&
                    refusedKind.missingCapability, unknownKind);
                strict_1.default.equal(await (0, customization_live_suite_js_1.patchCount)(pool), 2);
                // Model a newer writer's row with valid structural checks and digest.
                const { rows: [unknown], } = await insertPatch(unknownKind, unknownPatch);
                strict_1.default.ok(unknown);
                await strict_1.default.rejects(opened.service.approve(unknown.patch_id), {
                    code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE',
                    message: /unrecognizedTestKind/u,
                }, 'replay names the unsupported kind and refuses approval');
            }
            finally {
                await opened.close();
            }
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('a purchase order extension reads back on its page and returns after rollback with the value the assistant set', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-po', async ({ connection }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'customize-po',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({
            ...options,
            seedProfile: 'distributor',
            port: 0,
        });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const draft = await opened.service.draft({
                kind: 'addField',
                entity: 'northstar.app:entity.purchase_order',
                field: { label: 'Person ordering', type: 'text' },
            }, 'visualBuilder');
            strict_1.default.equal(draft.status, 'drafted');
            if (draft.status !== 'drafted')
                return;
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
            const field = 'northstar.app:field.custom_purchase_order_person_ordering';
            const recordId = (0, node_crypto_1.randomUUID)();
            const created = await world.invoke('purchase_order_create', {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                relations: {},
                values: {
                    'northstar.app:field.purchase_order_supplier_party_id': (0, agent_world_js_1.seededId)('Cascade Fastener Works'),
                    'northstar.app:field.purchase_order_order_date': '2026-11-18T00:00:00.000Z',
                    'northstar.app:field.purchase_order_currency': 'CAD',
                    [field]: 'Robin',
                },
            });
            strict_1.default.equal(created.outcome, 'succeeded');
            const page = () => world.read('commercial_purchase_order', recordId);
            strict_1.default.equal((await page()).values[field], 'Robin');
            const agent = new session_js_1.OperationsAgentSession({
                immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
                runtime: app.runtime,
                companyId: agent_world_js_1.COMPANY,
                personHeaders: { cookie: 'northstar-demo-actor=manager' },
                approve: () => Promise.resolve(true),
            });
            const read = await agent.call('erp_query', {
                queryId: 'purchase_order_get',
                arguments: { recordId },
                selection: [field],
            });
            strict_1.default.equal(read.isError, false);
            strict_1.default.match(JSON.stringify(read.content), /Robin/u);
            const plan = await agent.call('erp_plan', {
                intents: [
                    {
                        operationId: 'purchase_order_update',
                        target: recordId,
                        patch: { [field]: 'Morgan' },
                    },
                ],
            });
            strict_1.default.equal(plan.isError, false, JSON.stringify(plan.content));
            const updated = await agent.call('erp_execute', {
                planId: plan.content.planId,
                executionIdempotencyKey: 'update-person',
            });
            strict_1.default.equal(updated.isError, false, JSON.stringify(updated.content));
            strict_1.default.equal((await page()).values[field], 'Morgan');
            await opened.service.rollback();
            strict_1.default.equal(Object.hasOwn((await page()).values, field), false);
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
            strict_1.default.equal((await page()).values[field], 'Morgan');
            const arrangement = await opened.service.draft({
                kind: 'arrangeLayout',
                surface: 'northstar.app:surface.purchase_order_list',
                order: [field, 'northstar.app:field.purchase_order_notes'],
            }, 'visualBuilder');
            strict_1.default.equal(arrangement.status, 'drafted');
            if (arrangement.status !== 'drafted')
                return;
            await opened.service.approve(arrangement.patchId);
            await opened.service.activate(arrangement.patchId);
            const columns = () => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => {
                const manifest = view.projections.surface
                    .payload;
                return manifest.surfaces
                    .find((s) => s.surfaceId ===
                    'northstar.app:surface.purchase_order_list')
                    .list.columns.map((c) => c.field);
            });
            strict_1.default.deepEqual((await columns()).slice(0, 2), [
                field,
                'northstar.app:field.purchase_order_notes',
            ]);
            const rows = await world.list('northstar.app:query.commercial_purchase_order_list');
            strict_1.default.equal(rows.find((row) => row.recordId === recordId)?.values[field], 'Morgan');
            await opened.service.rollback();
            strict_1.default.equal((await columns()).includes(field), false);
            strict_1.default.equal((await columns()).includes('northstar.app:field.purchase_order_notes'), false);
            strict_1.default.equal((await page()).values[field], 'Morgan');
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
