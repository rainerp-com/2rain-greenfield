"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-24 (estimate 782 s)
/**
 * "Nothing else breaks" (CUSTOMIZE slice 2): on the distributor seed `pnpm dev`
 * serves, a tenant customization goes live in a runtime that is never
 * restarted, and first-party work that posts through the capability executors
 * -- a goods receipt, a reservation and shipment -- still passes the AGENT
 * harness's own end-state checks under the customized release, and again after
 * the rollback.
 */
require("../helpers/use-orders-design.js");
require("../helpers/orders-design-assistant.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_perf_hooks_1 = require("node:perf_hooks");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const agent_release_guard_js_1 = require("../../apps/api/src/agent-release-guard.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const fulfillment_capability_executor_js_1 = require("../../packages/postgres-provider/src/fulfillment-capability-executor.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const payables_capability_executor_js_1 = require("../../packages/postgres-provider/src/payables-capability-executor.js");
const receivables_capability_executor_js_1 = require("../../packages/postgres-provider/src/receivables-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const release_activation_service_js_1 = require("../../packages/postgres-provider/src/release-activation-service.js");
const index_js_2 = require("../../packages/operations-agent/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const reference_scripts_js_1 = require("../agent/reference-scripts.js");
const tasks_js_1 = require("../agent/tasks.js");
const price_demo_notebook_js_1 = require("../helpers/price-demo-notebook.js");
const postgres_js_1 = require("../helpers/postgres.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const equipment = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/api/scripts/examples/equipment.json'), 'utf8'));
const tenantSlug = 'customize-world';
const authoredPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
const request = 'Add an Equipment record with a name, serial number, purchase date and a status of in service, under repair or retired';
/**
 * CI holds no model key, so the week-6 rehearsal drafts through a scripted
 * model that proposes the patch a real model proposed for the same request
 * (the local real-model check is in the packet record).
 */
const scriptedDrafter = {
    modelId: 'scripted',
    next: (request) => Promise.resolve((0, drafting_kind_choice_js_1.choosesKinds)(request)
        ? (0, drafting_kind_choice_js_1.kindChoice)([equipment])
        : {
            text: '',
            toolCalls: [
                {
                    id: 'draft-1',
                    input: equipment,
                    name: index_js_1.DRAFT_CUSTOMIZATION_TOOL,
                },
            ],
        }),
};
(0, node_test_1.default)('a request becomes a live record type in under ten minutes, first-party postings pass under it, and it rolls back', { timeout: 1_800_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-world', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const seeded = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            port: 0,
            seedProfile: 'distributor',
            tenantSlug,
        });
        await seeded.close();
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            databaseUrl,
            tenantSlug,
        });
        const serviceOptions = {
            acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(authoredPath, 'northstar.app:package.application'),
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                fulfillment_capability_executor_js_1.FULFILLMENT_CAPABILITY_EXECUTOR_FACTORY,
                receivables_capability_executor_js_1.RECEIVABLES_CAPABILITY_EXECUTOR_FACTORY,
                payables_capability_executor_js_1.PAYABLES_CAPABILITY_EXECUTOR_FACTORY,
            ],
            compiledApplication: (0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled')),
            databaseUrl,
            firstPartyAuthored: JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8')),
            draftingModel: () => Promise.resolve(scriptedDrafter),
            localDemoIdentity: true,
            migrationsDirectory: (0, node_path_1.resolve)('db/migrations'),
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            tenantSlug,
        };
        const opened = await (0, customization_service_js_1.openCustomizationService)(serviceOptions);
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            await (0, price_demo_notebook_js_1.priceDemoNotebook)(runtime);
            const firstParty = runtime.releaseRoot;
            // The week-6 rehearsal (slice 5): a request in plain English to a
            // record entered on the live record type, then a rollback.
            const started = node_perf_hooks_1.performance.now();
            const drafted = await opened.service.draftFromRequest(request);
            strict_1.default.equal(drafted.status, 'drafted');
            if (drafted.status !== 'drafted')
                return;
            const draftedAt = node_perf_hooks_1.performance.now();
            await opened.service.approve(drafted.patchId);
            const approvedAt = node_perf_hooks_1.performance.now();
            await opened.service.activate(drafted.patchId);
            const activatedAt = node_perf_hooks_1.performance.now();
            // No activation worker runs here to repair a missed move, so this
            // is the publish step's own scope move.
            await assertScopesNamePointer(pool, runtime);
            strict_1.default.equal((await opened.service.status()).activeReleaseRoot, drafted.releaseRoot);
            const equipmentId = (0, node_crypto_1.randomUUID)();
            const created = await world.invoke('custom_equipment_create', {
                recordId: equipmentId,
                values: {
                    'northstar.app:field.custom_equipment_name': 'Forklift 3',
                    'northstar.app:field.custom_equipment_serial_number': 'FL-0003',
                },
            });
            strict_1.default.equal(created.outcome, 'succeeded');
            const liveAt = node_perf_hooks_1.performance.now();
            // Review F3: discovery on the never-restarted runtime sees the new
            // record type's queries under the live release's policy.
            strict_1.default.equal(await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => runtime.queryGateway.previewEligibility(view, 'northstar.app:query.custom_equipment_list', null)), 'eligible');
            // The terminal's release guard (AGENT-2): a customization built on
            // this checkout's release matches; one built on another does not.
            const guarded = { databaseUrl, tenantSlug };
            strict_1.default.deepEqual(await (0, agent_release_guard_js_1.checkTerminalRelease)({
                ...guarded,
                compiledRoot: firstParty,
            }), { kind: 'match' });
            const foreignBase = await (0, agent_release_guard_js_1.checkTerminalRelease)({
                ...guarded,
                compiledRoot: 'cd'.repeat(32),
            });
            strict_1.default.equal(foreignBase.kind, 'differs');
            strict_1.default.match(JSON.stringify(foreignBase), /customization of a different application version/u);
            // Receiving and shipping post through executors pinned per release.
            // Task 7 asserts an absolute on-hand figure, so it runs first.
            await runTask(world, 7);
            await runTask(world, 5);
            const rollbackStarted = node_perf_hooks_1.performance.now();
            const rolledBack = await opened.service.rollback();
            const rolledBackAt = node_perf_hooks_1.performance.now();
            strict_1.default.equal(rolledBack.releaseRoot, firstParty);
            const timings = {
                approveMs: Math.round(approvedAt - draftedAt),
                activateMs: Math.round(activatedAt - approvedAt),
                draftMs: Math.round(draftedAt - started),
                firstRecordMs: Math.round(liveAt - activatedAt),
                requestToLiveMs: Math.round(liveAt - started),
                rollbackMs: Math.round(rolledBackAt - rollbackStarted),
            };
            console.log(`CUSTOMIZE_REHEARSAL ${JSON.stringify(timings)}`);
            strict_1.default.ok(timings.requestToLiveMs < 600_000, 'a new record type is live within ten minutes of the request');
            strict_1.default.deepEqual(await (0, agent_release_guard_js_1.checkTerminalRelease)({
                ...guarded,
                compiledRoot: firstParty,
            }), { kind: 'match' });
            // Each reference script replays its own fixed idempotency key, so
            // the tasks after the rollback are ones not yet run here.
            await runTask(world, 6);
            await runTask(world, 8);
            await assertScopesNamePointer(pool, runtime);
            // Review F1 (a): a rollback started in the gap between an
            // activation's swap and its scope reconcile waits for the lock; the
            // scopes end on the release the pointer names and a posting works.
            await opened.service.approve(drafted.patchId);
            let racing;
            const racer = await (0, customization_service_js_1.openCustomizationService)(serviceOptions);
            const pausing = await (0, customization_service_js_1.openCustomizationService)({
                ...serviceOptions,
                afterSwapBeforeScope: async () => {
                    racing = racer.service.rollback();
                    await waitForAdvisoryLockWaiter(pool);
                },
            });
            try {
                await pausing.service.activate(drafted.patchId);
                await racing;
            }
            finally {
                await pausing.close();
                await racer.close();
            }
            strict_1.default.equal((await opened.service.status()).activeReleaseRoot, firstParty);
            await assertScopesNamePointer(pool, runtime);
            const { notebook, calgary } = (0, arrange_js_1.ids)();
            await (0, arrange_js_1.openingStock)(world, notebook, calgary, '3');
            // Review F1 (b): a reconcile that fails after the swap is repaired
            // by running activate again.
            await opened.service.approve(drafted.patchId);
            const failing = await (0, customization_service_js_1.openCustomizationService)({
                ...serviceOptions,
                afterSwapBeforeScope: () => Promise.reject(new Error('injected reconcile failure')),
            });
            try {
                await strict_1.default.rejects(failing.service.activate(drafted.patchId), /injected reconcile failure/u);
            }
            finally {
                await failing.close();
            }
            const repaired = await opened.service.activate(drafted.patchId);
            strict_1.default.equal(repaired.releaseRoot, drafted.releaseRoot);
            await assertScopesNamePointer(pool, runtime);
            await (0, arrange_js_1.openingStock)(world, notebook, calgary, '2');
            // Review R1: two swaps at once on ONE service, whose admin pool
            // holds two connections, both finish: one rolls back, the other is
            // refused once it holds the lock.
            const concurrent = await within(Promise.allSettled([
                opened.service.rollback(),
                opened.service.rollback(),
            ]), 300_000, 'two concurrent rollbacks on one service never finished');
            strict_1.default.deepEqual(concurrent.map((outcome) => outcome.status).sort(), [
                'fulfilled',
                'rejected',
            ]);
            strict_1.default.equal(refusalCode(concurrent.find((outcome) => outcome.status === 'rejected')), 'CUSTOMIZE_NOTHING_TO_ROLL_BACK');
            strict_1.default.equal((await opened.service.status()).activeReleaseRoot, firstParty);
            await assertScopesNamePointer(pool, runtime);
            // Review B1: A -> first-party rollback cut after its swap commits,
            // before it verifies; then a restart. Boot's early scope
            // provisioning must not write the first-party root over A's: the
            // scopes keep A's root and posting refuses until a verified
            // reconcile.
            await opened.service.approve(drafted.patchId);
            await opened.service.activate(drafted.patchId);
            await assertScopesNamePointer(pool, runtime);
            const rollbackPin = await runtime.entry.run({}, (view) => ({
                releaseId: view.release.releaseId,
                fence: view.pointer.fence,
            }));
            const cutRollbackVerification = await (0, customization_service_js_1.openCustomizationService)({
                ...serviceOptions,
                activationKernel: (runtimePool) => new CutBeforeVerification(runtimePool),
            });
            let cutRollbackAttempt;
            try {
                await strict_1.default.rejects(cutRollbackVerification.service.rollback(), /cut between the swap and its verification/u);
                cutRollbackAttempt = await latestActivationAttempt(pool, runtime);
            }
            finally {
                await cutRollbackVerification.close();
            }
            const rollbackBoot = await (0, composition_root_js_1.openComposedApplicationRuntime)({
                databaseUrl,
                tenantSlug,
            });
            try {
                strict_1.default.equal(rollbackBoot.activeReleaseId, rollbackPin.releaseId, 'boot must serve the last verified generation');
                for (const process of [runtime, rollbackBoot]) {
                    strict_1.default.deepEqual(await process.entry.run({}, (view) => ({
                        releaseId: view.release.releaseId,
                        fence: view.pointer.fence,
                    })), rollbackPin, 'requests stay pinned across the swap/verification cut');
                }
            }
            finally {
                await rollbackBoot.close();
            }
            strict_1.default.deepEqual(await scopeRoots(pool, runtime), [drafted.releaseRoot], 'a restart left the scopes on the last verified release');
            await strict_1.default.rejects((0, arrange_js_1.openingStock)(world, notebook, calgary, '6'));
            const rollbackPointer = await livePointer(pool, runtime);
            const recoveredRollback = await opened.service.recover();
            strict_1.default.equal(recoveredRollback.activationAttemptId, cutRollbackAttempt);
            strict_1.default.deepEqual(await livePointer(pool, runtime), rollbackPointer, 'recovery must not move the pointer or fence');
            await assertScopesNamePointer(pool, runtime);
            await strict_1.default.rejects(opened.service.rollback(), (error) => refusalCode({ reason: error, status: 'rejected' }) ===
                'CUSTOMIZE_NOTHING_TO_ROLL_BACK');
            await assertScopesNamePointer(pool, runtime);
            strict_1.default.deepEqual(await scopeRoots(pool, runtime), [firstParty]);
            await (0, arrange_js_1.openingStock)(world, notebook, calgary, '6');
            // Review R3: base -> A -> B, then a B -> A rollback whose scope
            // reconcile fails. The retry sets the scopes to A before it decides,
            // so posting works even though the retry itself is refused.
            await opened.service.approve(drafted.patchId);
            await opened.service.activate(drafted.patchId);
            const vehicle = await opened.service.draft({
                fields: [{ label: 'Name', required: true, type: 'text' }],
                kind: 'addRecordType',
                label: 'Vehicle',
            }, 'declarativeEditor');
            strict_1.default.equal(vehicle.status, 'drafted');
            if (vehicle.status !== 'drafted')
                return;
            await opened.service.approve(vehicle.patchId);
            await opened.service.activate(vehicle.patchId);
            const cutRollback = await (0, customization_service_js_1.openCustomizationService)({
                ...serviceOptions,
                afterSwapBeforeScope: () => Promise.reject(new Error('injected reconcile failure')),
            });
            try {
                await strict_1.default.rejects(cutRollback.service.rollback(), /injected reconcile failure/u);
            }
            finally {
                await cutRollback.close();
            }
            await strict_1.default.rejects(opened.service.rollback(), (error) => refusalCode({ reason: error, status: 'rejected' }) ===
                'CUSTOMIZE_ROLLBACK_NOT_REVERSIBLE');
            strict_1.default.equal((await opened.service.status()).activeReleaseRoot, drafted.releaseRoot);
            await assertScopesNamePointer(pool, runtime);
            await (0, arrange_js_1.openingStock)(world, notebook, calgary, '4');
            // Review R2: an activation cut between the pointer swap and its
            // verification. A retry is refused, never "activated", until the
            // kernel itself verifies that activation; then it repairs.
            const approvedVehicle = await opened.service.approve(vehicle.patchId);
            const activationPin = await runtime.entry.run({}, (view) => ({
                releaseId: view.release.releaseId,
                fence: view.pointer.fence,
            }));
            const cutActivation = await (0, customization_service_js_1.openCustomizationService)({
                ...serviceOptions,
                activationKernel: (runtimePool) => new CutBeforeVerification(runtimePool),
            });
            try {
                await strict_1.default.rejects(cutActivation.service.activate(vehicle.patchId), /cut between the swap and its verification/u);
            }
            finally {
                await cutActivation.close();
            }
            for (const retry of [
                () => opened.service.activate(vehicle.patchId),
                () => opened.service.rollback(),
            ]) {
                await strict_1.default.rejects(retry(), (error) => refusalCode({ reason: error, status: 'rejected' }) ===
                    'CUSTOMIZE_ACTIVATION_UNVERIFIED');
            }
            // A restart does not bless it either: boot leaves the scopes on
            // the last proven release (or refuses to start).
            const activationBoot = await (0, composition_root_js_1.openComposedApplicationRuntime)({
                databaseUrl,
                tenantSlug,
            });
            try {
                strict_1.default.equal(activationBoot.activeReleaseId, activationPin.releaseId, 'boot must serve the last verified generation');
                for (const process of [runtime, activationBoot]) {
                    strict_1.default.deepEqual(await process.entry.run({}, (view) => ({
                        releaseId: view.release.releaseId,
                        fence: view.pointer.fence,
                    })), activationPin, 'requests stay pinned across the swap/verification cut');
                }
            }
            finally {
                await activationBoot.close();
            }
            strict_1.default.ok((await scopeMismatches(pool, runtime)) > 0, 'a restart did not set the scopes to an unverified release');
            const activationPointer = await livePointer(pool, runtime);
            const recoveries = await within(Promise.all([opened.service.recover(), opened.service.recover()]), 300_000, 'two concurrent recoveries on one service never finished');
            strict_1.default.ok(recoveries.every((outcome) => outcome.activationAttemptId ===
                approvedVehicle.activationAttemptId), 'recovery must verify the attempt at the current pointer and fence');
            strict_1.default.deepEqual(await livePointer(pool, runtime), activationPointer, 'recovery must not move the pointer or fence');
            await assertScopesNamePointer(pool, runtime);
            const finished = await opened.service.activate(vehicle.patchId);
            strict_1.default.equal(finished.status, 'activated');
            strict_1.default.equal(finished.releaseRoot, vehicle.releaseRoot);
            await assertScopesNamePointer(pool, runtime);
            await (0, arrange_js_1.openingStock)(world, notebook, calgary, '5');
        }
        finally {
            await opened.close();
            await runtime.close();
        }
    }, { dataSizeMegabytes: 2048 });
});
for (const mode of ['reverify', 'revert']) {
    (0, node_test_1.default)(`recover a failed verification with ${mode} and resume inventory posting`, { timeout: 600_000 }, async () => {
        await (0, postgres_js_1.withEphemeralPostgres)(`recover-${mode}`, async ({ connection, pool }) => {
            const options = {
                databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
                tenantSlug,
            };
            const app = await (0, composition_root_js_1.startComposedApplication)({
                ...options,
                port: 0,
                seedProfile: 'distributor',
            });
            const opened = await (0, composition_root_js_1.openCustomizeService)(options);
            try {
                const service = opened.service;
                await (0, price_demo_notebook_js_1.priceDemoNotebook)(app.runtime);
                const before = await service.status();
                const drafted = await service.draft(equipment, 'declarativeEditor');
                strict_1.default.equal(drafted.status, 'drafted');
                if (drafted.status !== 'drafted')
                    return;
                const approved = await service.approve(drafted.patchId);
                // Make B's manifest unreadable only after its pointer swap commits.
                // A stays readable, including while the fault persists during revert.
                await pool.query(`
          ALTER FUNCTION platform.read_tenant_release_artifacts(uuid) RENAME TO read_all_test_artifacts;
          CREATE FUNCTION platform.read_tenant_release_artifacts(uuid)
          RETURNS TABLE (artifact_kind text, content_hash text, domain_tag text, media_type text, canonical_bytes bytea)
          LANGUAGE sql STABLE AS $fn$
            SELECT artifact.* FROM platform.read_all_test_artifacts($1) AS artifact
             WHERE artifact.artifact_kind <> 'releaseManifest' OR NOT EXISTS (
               SELECT 1 FROM platform.active_release_pointers AS p JOIN platform.tenant_releases AS r USING (tenant_id, environment_id, release_id)
                WHERE r.release_id=$1 AND r.content_hash='${drafted.releaseRoot}')
          $fn$`);
                await strict_1.default.rejects(service.activate(drafted.patchId), /SWAPPED_VERIFICATION_FAILED/u);
                const failedFence = before.activeFence + 1;
                const expected = {
                    attemptId: approved.activationAttemptId,
                    fence: String(failedFence),
                };
                const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
                const { notebook, calgary } = (0, arrange_js_1.ids)();
                const served = () => app.runtime.entry.run({}, (view) => ({
                    releaseId: view.release.releaseId,
                    fence: view.pointer.fence,
                }));
                strict_1.default.deepEqual(await served(), {
                    releaseId: before.activeReleaseId,
                    fence: before.activeFence,
                }, 'requests must still serve the verified predecessor');
                await strict_1.default.rejects((0, arrange_js_1.openingStock)(world, notebook, calgary, '3'));
                await strict_1.default.rejects(service.recover(), /SWAPPED_VERIFICATION_FAILED/u);
                await strict_1.default.rejects(service.rollback());
                strict_1.default.deepEqual((await service.status()).failedActivation, expected);
                for (const stale of [
                    { ...expected, fence: String(before.activeFence) },
                    { ...expected, attemptId: (0, node_crypto_1.randomUUID)() },
                ]) {
                    await strict_1.default.rejects(service.recover(mode, stale), /activation changed/iu, 'a stale attempt or fence must leave the failed swap untouched');
                }
                if (mode === 'revert') {
                    // Move A's historical proof off the immediate predecessor fence.
                    const proof = await pool.query(`SELECT verification_receipt_id FROM platform.release_activation_verification_receipts
                   WHERE tenant_id=$1 AND activated_release_id=$2 AND fence=$3 AND status='SWAPPED_VERIFIED'`, [
                        app.runtime.identity.tenantId,
                        before.activeReleaseId,
                        before.activeFence,
                    ]);
                    const id = proof.rows[0].verification_receipt_id;
                    await pool.query('ALTER TABLE platform.release_activation_verification_receipts DISABLE RULE release_activation_verification_receipts_reject_update');
                    try {
                        await pool.query('UPDATE platform.release_activation_verification_receipts SET fence=fence+100 WHERE verification_receipt_id=$1', [id]);
                        await strict_1.default.rejects(service.recover('revert', expected), /verified predecessor/u, 'a release ID without its exact predecessor verification cannot authorize revert');
                    }
                    finally {
                        await pool.query('UPDATE platform.release_activation_verification_receipts SET fence=$2 WHERE verification_receipt_id=$1', [id, before.activeFence]);
                        await pool.query('ALTER TABLE platform.release_activation_verification_receipts ENABLE RULE release_activation_verification_receipts_reject_update');
                    }
                }
                if (mode === 'reverify') {
                    await pool.query(`DROP FUNCTION platform.read_tenant_release_artifacts(uuid);
            ALTER FUNCTION platform.read_all_test_artifacts(uuid) RENAME TO read_tenant_release_artifacts`);
                }
                const recovered = mode === 'reverify'
                    ? await service.recover()
                    : await service.recover('revert', expected);
                const releaseId = mode === 'reverify' ? drafted.releaseId : before.activeReleaseId;
                const fence = mode === 'reverify' ? failedFence : failedFence + 1;
                strict_1.default.equal(recovered.releaseId, releaseId);
                strict_1.default.deepEqual(await served(), { releaseId, fence });
                strict_1.default.deepEqual(await scopeRoots(pool, app.runtime), [
                    mode === 'reverify'
                        ? drafted.releaseRoot
                        : before.activeReleaseRoot,
                ]);
                const receipts = await pool.query(`SELECT activation_attempt_id, activated_release_id, fence::text, status FROM platform.release_activation_verification_receipts
            WHERE tenant_id=$1 AND fence >= $2 ORDER BY fence::bigint, (status='SWAPPED_VERIFIED')`, [app.runtime.identity.tenantId, failedFence]);
                strict_1.default.deepEqual(receipts.rows, [
                    {
                        activation_attempt_id: approved.activationAttemptId,
                        activated_release_id: drafted.releaseId,
                        fence: String(failedFence),
                        status: 'SWAPPED_VERIFICATION_FAILED',
                    },
                    {
                        activation_attempt_id: recovered.activationAttemptId,
                        activated_release_id: releaseId,
                        fence: String(fence),
                        status: 'SWAPPED_VERIFIED',
                    },
                ]);
                strict_1.default.equal(recovered.activationAttemptId === approved.activationAttemptId, mode === 'reverify');
                await strict_1.default.rejects(service.recover('revert', expected), /activation changed/iu);
                await runTask(world, 7);
                await runTask(world, 5);
            }
            finally {
                await opened.close();
                await app.close();
            }
        }, { dataSizeMegabytes: 1024 });
    });
}
/** The pointer generation before and after recovery. */
async function livePointer(pool, runtime) {
    const result = await pool.query('SELECT pointer_id, release_id, fence FROM platform.active_release_pointers WHERE tenant_id = $1 ORDER BY environment_id', [runtime.identity.tenantId]);
    return result.rows;
}
/** The newest activation attempt that swapped the pointer. */
async function latestActivationAttempt(pool, runtime) {
    const result = await pool.query(`SELECT activation_attempt_id
       FROM platform.release_activation_swap_receipts
      WHERE tenant_id = $1
      ORDER BY fence DESC LIMIT 1`, [runtime.identity.tenantId]);
    return result.rows[0].activation_attempt_id;
}
async function scopeRoots(pool, runtime) {
    const result = await pool.query(`SELECT DISTINCT contract_release_root
       FROM platform.inventory_posting_configurations
      WHERE tenant_id = $1`, [runtime.identity.tenantId]);
    return result.rows.map((row) => row.contract_release_root);
}
/** A kernel cut after the pointer swap commits, before it verifies. */
class CutBeforeVerification extends release_activation_service_js_1.PostgresReleaseActivationService {
    verifyActivation() {
        throw new Error('cut between the swap and its verification');
    }
}
function refusalCode(outcome) {
    if (outcome?.status !== 'rejected')
        return undefined;
    const reason = outcome.reason;
    return typeof reason.code === 'string' ? reason.code : undefined;
}
async function within(promise, milliseconds, message) {
    let timer;
    try {
        return await Promise.race([
            promise,
            new Promise((_resolve, reject) => {
                timer = setTimeout(() => reject(new Error(message)), milliseconds);
            }),
        ]);
    }
    finally {
        clearTimeout(timer);
    }
}
async function assertScopesNamePointer(pool, runtime) {
    strict_1.default.equal(await scopeMismatches(pool, runtime), 0, 'every inventory scope names the active release');
}
async function scopeMismatches(pool, runtime) {
    const result = await pool.query(`SELECT count(*)::integer AS scopes,
            count(*) FILTER (
              WHERE configuration.contract_release_root <> release.content_hash
            )::integer AS mismatched
       FROM platform.inventory_posting_configurations AS configuration
       JOIN platform.active_release_pointers AS pointer
         ON pointer.tenant_id = configuration.tenant_id
        AND pointer.environment_id = configuration.environment_id
       JOIN platform.tenant_releases AS release
         ON release.release_id = pointer.release_id
      WHERE configuration.tenant_id = $1`, [runtime.identity.tenantId]);
    strict_1.default.ok(result.rows[0].scopes > 0);
    return result.rows[0].mismatched;
}
async function waitForAdvisoryLockWaiter(pool) {
    for (let attempt = 0; attempt < 600; attempt += 1) {
        const waiting = await pool.query(`SELECT count(*)::integer AS waiting FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted`);
        if (waiting.rows[0].waiting > 0)
            return;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('the racing rollback never reached the release-scope lock');
}
async function runTask(world, id) {
    const task = tasks_js_1.TASKS.find((candidate) => candidate.id === id);
    const context = await task.arrange(world);
    const before = await (0, arrange_js_1.snapshot)(world);
    const session = new index_js_2.OperationsAgentSession({
        immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
        approve: () => Promise.resolve(true),
        companyId: agent_world_js_1.COMPANY,
        personHeaders: { cookie: 'northstar-demo-actor=buyer' },
        runtime: world.runtime,
    });
    const run = await (0, index_js_2.runOperationsAgent)({
        meter: new index_js_2.SpendMeter(null, 1),
        model: (0, index_js_2.scriptedModel)((0, reference_scripts_js_1.referenceScript)(task.id, context)),
        request: task.request(context),
        session,
    });
    strict_1.default.equal(run.stop, 'answered', `task ${String(id)}: ${run.answer}`);
    strict_1.default.ok(session.toolCalls.every((entry) => !entry.isError), `task ${String(id)} had a refused tool call: ${JSON.stringify(run.conversation.at(-2))}`);
    const verdict = await task.check(world, context, before, run);
    strict_1.default.ok(verdict.pass, `task ${String(id)} (${task.title}): ${verdict.reason}`);
}
