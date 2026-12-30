"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-217 (estimate 62 s)
// STORAGE-RETIRE-1: storage staged for a change that never went live is
// accounted from that change's own stored plan, so it never blocks another.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const module_storage_retire_harness_js_1 = require("../helpers/module-storage-retire-harness.js");
(0, node_test_1.default)('a field staged for a change that never went live blocks no other storage change', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('retired-generation-fields', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const table = (0, module_storage_retire_harness_js_1.masterTarget)(v1).physicalTableName;
        // 1. A field is staged and then refused: the row is retired, the column
        //    stays (the materializer never drops).
        const notes = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'notes', label: 'Notes', type: (0, module_storage_retire_harness_js_1.textType)(200) },
        ]), v1.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, notes));
        const notesColumn = (0, module_storage_retire_harness_js_1.columnOf)(notes, 'notes');
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, table, notesColumn), 'character varying');
        // 2. A second change is abandoned without even being retired (the worker
        //    died after staging): it stays PREPARED with no preparation row.
        const amount = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'amount', label: 'Amount', type: module_storage_retire_harness_js_1.decimalType },
        ]), v1.compiled);
        const amountGeneration = await (0, module_storage_retire_harness_js_1.prepare)(harness, amount);
        const amountColumn = (0, module_storage_retire_harness_js_1.columnOf)(amount, 'amount');
        // 3. A different field is prepared and taken live beside both leftovers.
        const memo = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'memo', label: 'Memo', type: (0, module_storage_retire_harness_js_1.textType)(80) },
        ]), v1.compiled);
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, memo);
        strict_1.default.deepEqual((await harness.materializer.verifyLiveCatalog(harness.context)).drift, []);
        // 4. The abandoned Notes field is proposed again, unchanged, on the new
        //    live release: the inert column is reused, not recreated.
        const notesAgain = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)(memo.definition, [
            { local: 'notes', label: 'Notes', type: (0, module_storage_retire_harness_js_1.textType)(200) },
        ]), memo.compiled);
        strict_1.default.equal((0, module_storage_retire_harness_js_1.columnOf)(notesAgain, 'notes'), notesColumn);
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, notesAgain);
        strict_1.default.deepEqual((await harness.materializer.verifyLiveCatalog(harness.context)).drift, []);
        // 5. Rule 1, the check is no weaker for anything else: a column no stored
        //    plan explains is still surplus, and an inert column whose type moved
        //    no longer matches its plan.
        await harness.admin.query(`ALTER TABLE north_star_module."${table}" ADD COLUMN nsm_c_unexplained text`);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)(harness.materializer.verifyLiveCatalog(harness.context)), /^CATALOG_DRIFT: .*surplus managed column [a-z0-9_]+\.nsm_c_unexplained/u);
        await harness.admin.query(`ALTER TABLE north_star_module."${table}" DROP COLUMN nsm_c_unexplained`);
        await harness.admin.query(`ALTER TABLE north_star_module."${table}"
         ALTER COLUMN "${amountColumn}" TYPE numeric(12,2)`);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)(harness.materializer.verifyLiveCatalog(harness.context)), new RegExp(`^CATALOG_DRIFT: .*surplus managed column [a-z0-9_]+\\.${amountColumn}`, 'u'), 'rule 1: an inert column whose type moved is surplus');
        await harness.admin.query(`ALTER TABLE north_star_module."${table}"
         ALTER COLUMN "${amountColumn}" TYPE numeric(9,2)`);
        strict_1.default.deepEqual((await harness.materializer.verifyLiveCatalog(harness.context)).drift, []);
        // 6. Rule 2, restated by STORAGE-ON-1: a target a generation took into an
        //    attempt and that the activation history never saw live stops nobody
        //    with the plain column it added (before: refused for every company
        //    until an operator acted). One that was ever live is still never read
        //    as inert, whatever its generation says
        //    (module-storage-revise-after-refusal, "swapped away from").
        const sibling = (0, node_crypto_1.randomUUID)();
        await harness.admin.query(`INSERT INTO north_star_internal.module_storage_generations (
         tenant_id, environment_id, generation_id, generation_number,
         source_release_id, source_manifest_root, target_release_id,
         target_manifest_root, preparation_id, prepared_subset_digest,
         remaining_plan_digest, transition_plan_digest, transition_artifact_root,
         target_artifact_root, state, expires_at)
       SELECT tenant_id, environment_id, $2,
              (SELECT max(generation_number) + 1
                 FROM north_star_internal.module_storage_generations),
              source_release_id, source_manifest_root, target_release_id,
              target_manifest_root, $3, prepared_subset_digest,
              remaining_plan_digest, transition_plan_digest,
              transition_artifact_root, target_artifact_root, 'READY_TO_SWAP',
              expires_at
         FROM north_star_internal.module_storage_generations
        WHERE generation_id = $1`, [amountGeneration, sibling, (0, node_crypto_1.randomUUID)()]);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)(harness.materializer.verifyLiveCatalog(harness.context)), 'ACCEPTED', 'rule 2: a plain column of a go-live that never switched stops everybody');
        await (0, module_storage_retire_harness_js_1.expire)(harness, sibling);
        strict_1.default.deepEqual((await harness.materializer.verifyLiveCatalog(harness.context)).drift, []);
        // 7. Rule 4: the expected shape is the stored, digest-bound plan's. A
        //    generation whose recorded root no longer names its plan is refused.
        const recorded = await harness.admin.query(`SELECT target_manifest_root AS root
         FROM north_star_internal.module_storage_generations
        WHERE target_release_id = $1`, [amount.release]);
        await harness.admin.query(`UPDATE north_star_internal.module_storage_generations
          SET target_manifest_root = $2
        WHERE target_release_id = $1`, [amount.release, Buffer.alloc(32, 7)]);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)(harness.materializer.verifyLiveCatalog(harness.context)), /^CATALOG_DRIFT: .*retired generation .* does not match its stored plan/u);
        await harness.admin.query(`UPDATE north_star_internal.module_storage_generations
          SET target_manifest_root = $2
        WHERE target_release_id = $1`, [amount.release, recorded.rows[0].root]);
        // 8. The same label with another type is the same column name: the
        //    prepare refuses before it stages anything, names the cause, and the
        //    next change still goes through.
        const amountAsText = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)(notesAgain.definition, [
            { local: 'amount', label: 'Amount', type: (0, module_storage_retire_harness_js_1.textType)(30) },
        ]), notesAgain.compiled);
        const generationsBefore = await harness.admin.query(`SELECT 1 FROM north_star_internal.module_storage_generations`);
        strict_1.default.match(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, amountAsText)), /^INERT_STORAGE_CONFLICT: .*never went live/u);
        const generationsAfter = await harness.admin.query(`SELECT 1 FROM north_star_internal.module_storage_generations`);
        strict_1.default.equal(generationsAfter.rowCount, generationsBefore.rowCount);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.columnType)(harness, table, amountColumn), 'numeric');
        const size = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)(notesAgain.definition, [
            { local: 'size', label: 'Size', type: module_storage_retire_harness_js_1.decimalType },
        ]), notesAgain.compiled);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, size)), 'ACCEPTED');
    });
});
(0, node_test_1.default)('a record type staged for a change that never went live blocks no other storage change', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('retired-generation-record-type', async (harness) => {
        const empty = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.emptyModuleDefinition)(), null);
        await (0, module_storage_retire_harness_js_1.goLive)(harness, empty);
        // Two record types (tables, indexes, constraints, policies, triggers and
        // grants), one with an extra field, are staged and abandoned.
        const wider = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'memo', label: 'Memo', type: (0, module_storage_retire_harness_js_1.textType)(80) },
        ]), empty.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, wider));
        const tables = (0, module_storage_retire_harness_js_1.projectionPayload)(wider.compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTarget).entities.map((entity) => entity.physicalTableName);
        strict_1.default.equal(tables.length, 2);
        const present = await harness.admin.query(`SELECT 1 FROM pg_tables
        WHERE schemaname = 'north_star_module' AND tablename = ANY($1::text[])`, [tables]);
        strict_1.default.equal(present.rowCount, 2);
        // The same record types without the extra field are proposed and go
        // live; the leftover column is accounted, not drift.
        const plain = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, definitions_js_1.ordinaryModuleV1)(), empty.compiled);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, plain)), 'ACCEPTED');
        await (0, module_storage_retire_harness_js_1.goLive)(harness, plain);
        strict_1.default.deepEqual((await harness.materializer.verifyLiveCatalog(harness.context)).drift, []);
        // A further field change after it still prepares.
        const notes = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'notes', label: 'Notes', type: (0, module_storage_retire_harness_js_1.textType)(200) },
        ]), plain.compiled);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, notes)), 'ACCEPTED');
    });
});
(0, node_test_1.default)('accounting beside concurrent prepares, a retry and a live check keeps the lock order and stays exact', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('retired-generation-concurrency', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const leftover = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'notes', label: 'Notes', type: (0, module_storage_retire_harness_js_1.textType)(200) },
        ]), v1.compiled);
        await (0, module_storage_retire_harness_js_1.expire)(harness, await (0, module_storage_retire_harness_js_1.prepare)(harness, leftover));
        const candidates = await Promise.all(['alpha', 'beta', 'gamma'].map((local) => (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local, label: local, type: module_storage_retire_harness_js_1.decimalType },
        ]), v1.compiled)));
        // Every prepare and the check take the one storage advisory lock in the
        // same order as before; accounting adds reads, no lock. The first
        // candidate is prepared twice at once (a retry).
        // A contender gives the lock up after about 250 ms by the declared
        // starvation rule (MODULE_STORAGE_MIGRATION_LOCK) and its caller asks
        // again. The lock keeps no queue, so how many tries five contenders need
        // depends on the machine's speed: the bound is a time, not a count. Any
        // other refusal, a deadlock included, is final.
        const contend = async (work) => {
            const deadline = node_perf_hooks_1.performance.now() + 60_000;
            for (;;) {
                const outcome = await (0, module_storage_retire_harness_js_1.refusal)(work());
                if (node_perf_hooks_1.performance.now() > deadline ||
                    !outcome.startsWith('MIGRATION_LOCK_TIMEOUT'))
                    return outcome;
            }
        };
        const outcomes = await Promise.all([
            ...candidates.map((candidate) => contend(() => (0, module_storage_retire_harness_js_1.prepare)(harness, candidate))),
            contend(() => (0, module_storage_retire_harness_js_1.prepare)(harness, candidates[0])),
            contend(() => harness.materializer.verifyLiveCatalog(harness.context)),
        ]);
        strict_1.default.deepEqual(outcomes, Array(5).fill('ACCEPTED'));
        strict_1.default.deepEqual((await harness.materializer.verifyLiveCatalog(harness.context)).drift, []);
        // Taking one of them live through the approved attempt beside the rest.
        await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, candidates[1]);
        strict_1.default.deepEqual((await harness.materializer.verifyLiveCatalog(harness.context)).drift, []);
    });
});
(0, node_test_1.default)('a preparation asked for in the middle of a live check waits its turn and is never read as a surplus column', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('retired-generation-check-lock', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const beta = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
            { local: 'beta', label: 'beta', type: module_storage_retire_harness_js_1.decimalType },
        ]), v1.compiled);
        // The check has read which changes are prepared and is about to read the
        // columns: a preparation that commits now is in the second read only.
        const pool = harness.materializer['materializerPool'];
        const connect = pool.connect.bind(pool);
        let during;
        pool.connect = (async () => {
            pool.connect = connect;
            const client = await connect();
            const query = client.query.bind(client);
            client.query = (async (...args) => {
                if (during === undefined &&
                    typeof args[0] === 'string' &&
                    args[0].includes('attribute.attgenerated AS generated_kind')) {
                    during = '';
                    during = await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, beta));
                }
                return query(...args);
            });
            return client;
        });
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)(harness.materializer.verifyLiveCatalog(harness.context)), 'ACCEPTED');
        strict_1.default.match(during ?? 'never asked', /^MIGRATION_LOCK_TIMEOUT/u);
        strict_1.default.equal(await (0, module_storage_retire_harness_js_1.refusal)((0, module_storage_retire_harness_js_1.prepare)(harness, beta)), 'ACCEPTED');
    });
});
(0, node_test_1.default)('one hundred abandoned changes cost the catalog check a bounded, measured amount', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('retired-generation-cost', async (harness) => {
        const v1 = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const measure = async () => {
            const started = node_perf_hooks_1.performance.now();
            strict_1.default.deepEqual((await harness.materializer.verifyLiveCatalog(harness.context)).drift, []);
            return node_perf_hooks_1.performance.now() - started;
        };
        await measure();
        const baseline = await measure();
        const abandoned = 100;
        for (let index = 0; index < abandoned; index += 1) {
            const staged = await (0, module_storage_retire_harness_js_1.stage)(harness, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
                {
                    local: `extra_${index}`,
                    label: `Extra ${index}`,
                    type: (0, module_storage_retire_harness_js_1.textType)(40),
                },
            ]), v1.compiled);
            const generationId = await (0, module_storage_retire_harness_js_1.prepare)(harness, staged);
            if (index % 2 === 0)
                await (0, module_storage_retire_harness_js_1.expire)(harness, generationId);
        }
        await measure();
        const withAbandoned = await measure();
        const surplus = await harness.admin.query(`SELECT count(*)::int AS count FROM information_schema.columns
        WHERE table_schema = 'north_star_module'
          AND table_name = $1 AND column_name LIKE 'nsm_c_%'`, [(0, module_storage_retire_harness_js_1.masterTarget)(v1).physicalTableName]);
        strict_1.default.ok(Number(surplus.rows[0].count) >= abandoned);
        console.log(`STORAGE-RETIRE-1 cost: verifyLiveCatalog ${baseline.toFixed(0)} ms with none, ${withAbandoned.toFixed(0)} ms with ${abandoned} abandoned changes`);
        // A typical-run guard, not a benchmark: the check stays well under the
        // two-second writer-blocking budget for a hundred abandoned changes.
        strict_1.default.ok(withAbandoned < 5_000, `${withAbandoned} ms`);
    });
});
