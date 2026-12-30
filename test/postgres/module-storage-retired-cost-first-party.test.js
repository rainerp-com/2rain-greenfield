"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-465 (estimate 282 s)
// STORAGE-RETIRE-2 (review M2): the cost of accounting abandoned changes,
// measured on the REAL first-party application, inside the storage lock.
// A `prepare` holds the one storage advisory lock from its first statement to
// its commit, so its wall time is the time the lock is held.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const module_storage_retire_harness_js_1 = require("../helpers/module-storage-retire-harness.js");
/** The first-party application with one more optional text field, the way
 *  Customize adds one, on the record type of its first optional text field. */
function withExtraField(base, index) {
    const definition = structuredClone(base);
    const model = definition.fields.find((field) => field.fieldType.kind === 'textFieldType' &&
        field.presence === 'optional');
    definition.fields.push({
        ...structuredClone(model),
        fieldId: `${String(model.fieldId)}_abandoned_${String(index)}`,
        label: `Abandoned ${String(index)}`,
        orderKey: 10_000 + index,
    });
    return definition;
}
async function timed(body) {
    const started = node_perf_hooks_1.performance.now();
    await body();
    return node_perf_hooks_1.performance.now() - started;
}
(0, node_test_1.default)('abandoned changes on the first-party application cost each check a near-constant amount', async () => {
    await (0, module_storage_retire_harness_js_1.withLineageHarness)('retired-cost-first-party', async (harness) => {
        const empty = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.emptyModuleDefinition)(), null);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, empty);
        // The first-party application seeds its company from the inventory
        // scope; the activation reconciles the recorded root.
        await (0, composed_application_runtime_js_1.provisionInventoryScope)(harness.admin, {
            environmentId: harness.context.environmentId,
            principalId: harness.context.principalId,
            tenantId: harness.context.tenantId,
        }, '0'.repeat(64), composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE);
        const base = (0, builder_js_1.composedApplicationDefinition)();
        const live = await (0, module_storage_retire_harness_js_1.stage)(harness, base, empty.compiled);
        await (0, module_storage_retire_harness_js_1.prepare)(harness, live);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, live, new release_verification_service_js_1.PostgresReleaseVerificationService(harness.runtime, inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS, [
            inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
        ]));
        // Abandoned changes. The first is a real preparation that is then
        // refused; each later one is a distinct staged release whose generation
        // rows are copied from it (state, applied elements), bound to its own
        // manifest root. The accounting reads exactly these rows and that plan,
        // so its cost is the same as after a real preparation; copying skips the
        // DDL only, which keeps this file inside one PostgreSQL shard.
        let abandoned = 0;
        let template = '';
        const abandon = async (count) => {
            for (let step = 0; step < count; step += 1) {
                const staged = await (0, module_storage_retire_harness_js_1.stage)(harness, withExtraField(base, abandoned), live.compiled);
                if (!template) {
                    template = await (0, module_storage_retire_harness_js_1.prepare)(harness, staged);
                    await (0, module_storage_retire_harness_js_1.expire)(harness, template);
                }
                else {
                    await copyRetiredGeneration(harness, template, staged.release);
                }
                abandoned += 1;
            }
        };
        // One candidate per measurement point: a prepare (lock held throughout)
        // and the live check, each the best of two to drop warm-up noise.
        const measure = async (label) => {
            const candidates = [];
            for (let run = 0; run < 2; run += 1) {
                candidates.push(await (0, module_storage_retire_harness_js_1.stage)(harness, withExtraField(base, 100_000 + abandoned * 2 + run), live.compiled));
            }
            const prepares = [];
            // Review F4: the first prepare runs on an empty retired-plan cache, as
            // the first one after every process restart does.
            (0, module_storage_materializer_js_1.clearRetiredStorageCache)();
            for (const candidate of candidates) {
                let generation = '';
                prepares.push(await timed(async () => {
                    generation = await (0, module_storage_retire_harness_js_1.prepare)(harness, candidate);
                }));
                await (0, module_storage_retire_harness_js_1.expire)(harness, generation);
                abandoned += 1;
            }
            const checks = [];
            for (let run = 0; run < 2; run += 1) {
                checks.push(await timed(async () => {
                    strict_1.default.deepEqual((await harness.materializer.verifyLiveCatalog(harness.context))
                        .drift, []);
                }));
            }
            const result = {
                abandoned: abandoned - 2,
                check: Math.min(...checks),
                cold: prepares[0],
                label,
                prepare: Math.min(...prepares),
            };
            const cache = (0, module_storage_materializer_js_1.retiredStorageCacheSize)();
            strict_1.default.ok(cache.entries <= cache.limit, JSON.stringify(cache));
            console.log(`STORAGE-RETIRE-2 first-party cost (${label}): ${String(result.abandoned)} abandoned, prepare ${result.prepare.toFixed(0)} ms warm, ${result.cold.toFixed(0)} ms cold (storage lock held), live check ${result.check.toFixed(0)} ms, ${String(cache.entries)} cached plans (bound ${String(cache.limit)})`);
            return result;
        };
        const none = await measure('baseline');
        await abandon(10 - abandoned);
        const ten = await measure('ten');
        await abandon(100 - abandoned);
        const hundred = await measure('hundred');
        // Near constant: one hundred abandoned changes add a bounded share of the
        // baseline, not a multiple of it. A typical-run guard, not a benchmark.
        strict_1.default.ok(hundred.prepare < none.prepare * 3 + 2_000, JSON.stringify({ hundred, none, ten }));
        // Review F4: a typical-run guard only. The budget another writer can wait
        // for the storage lock is about a quarter of a second (6 tries, 50 ms
        // apart; platform-runtime module-storage-transition.ts): every
        // millisecond a prepare holds the lock beyond that refuses a concurrent
        // prepare or go-live with MIGRATION_LOCK_TIMEOUT ("send the change
        // again"). The record states the measured numbers against that budget.
        strict_1.default.ok(hundred.prepare < 10_000, JSON.stringify(hundred));
    });
});
async function copyRetiredGeneration(harness, template, releaseId) {
    const generation = (0, node_crypto_1.randomUUID)();
    await harness.admin.query(`INSERT INTO north_star_internal.module_storage_generations (
       tenant_id, environment_id, generation_id, generation_number,
       source_release_id, source_manifest_root, target_release_id,
       target_manifest_root, preparation_id, prepared_subset_digest,
       remaining_plan_digest, transition_plan_digest, transition_artifact_root,
       target_artifact_root, state, expires_at)
     SELECT generation.tenant_id, generation.environment_id, $2,
            (SELECT max(generation_number) + 1
               FROM north_star_internal.module_storage_generations),
            generation.source_release_id, generation.source_manifest_root, $3,
            decode(release.content_hash, 'hex'), $4,
            generation.prepared_subset_digest, generation.remaining_plan_digest,
            generation.transition_plan_digest,
            generation.transition_artifact_root,
            generation.target_artifact_root, 'EXPIRED',
            transaction_timestamp() + interval '1 hour'
       FROM north_star_internal.module_storage_generations AS generation
       JOIN platform.tenant_releases AS release
         ON release.tenant_id = generation.tenant_id
        AND release.environment_id = generation.environment_id
        AND release.release_id = $3
      WHERE generation.generation_id = $1`, [template, generation, releaseId, (0, node_crypto_1.randomUUID)()]);
    await harness.admin.query(`INSERT INTO north_star_internal.module_storage_element_applications (
       application_id, tenant_id, environment_id, generation_id, element_id,
       attempt_id, application_state, application_digest, detail_code)
     SELECT gen_random_uuid(), tenant_id, environment_id, $2, element_id,
            attempt_id, application_state, application_digest, detail_code
       FROM north_star_internal.module_storage_element_applications
      WHERE generation_id = $1`, [template, generation]);
}
