"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-341 (estimate 339 s)
// STORAGE-ON-1 step 6: what past go-lives cost every storage check. Each past
// go-live's generation stays READY_TO_SWAP for good, and every check reads them
// all under the one storage lock. Here one company makes 100 real go-lives
// (prepared, approved, its storage run in the attempt, switched), and the
// other company's preparation and live check are timed at 0, 10 and 100. No row
// is copied. The numbers are in docs/execution/packets/STORAGE-ON-1.md.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_perf_hooks_1 = require("node:perf_hooks");
const node_test_1 = __importDefault(require("node:test"));
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const module_storage_retire_harness_js_1 = require("../helpers/module-storage-retire-harness.js");
const PAST_GO_LIVES = 100;
/** A decimal is a plain column: the table grows, the search key does not. */
const numbers = (count) => (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), Array.from({ length: count }, (_, index) => ({
    local: `past_${String(index)}`,
    label: `Past ${String(index)}`,
    type: module_storage_retire_harness_js_1.decimalType,
})));
async function timed(body) {
    const started = node_perf_hooks_1.performance.now();
    await body();
    return node_perf_hooks_1.performance.now() - started;
}
const median = (values) => values.toSorted((left, right) => left - right)[values.length >> 1];
(0, node_test_1.default)('one hundred past go-lives add little to every storage check', async () => {
    await (0, module_storage_retire_harness_js_1.withLineageHarness)('past-go-lives-cost', async (harness) => {
        const other = harness.otherCompany;
        let live = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const otherLive = await (0, module_storage_retire_harness_js_1.liveV1)(other);
        let candidate = 0;
        const measure = async (past, state = '') => {
            const prepares = [];
            for (let run = 0; run < 5; run += 1) {
                candidate += 1;
                const staged = await (0, module_storage_retire_harness_js_1.stage)(other, (0, module_storage_retire_harness_js_1.withFields)((0, definitions_js_1.ordinaryModuleV1)(), [
                    {
                        local: `candidate_${String(candidate)}`,
                        label: `Candidate ${String(candidate)}`,
                        type: module_storage_retire_harness_js_1.decimalType,
                    },
                ]), otherLive.compiled);
                let generation = '';
                prepares.push(await timed(async () => {
                    generation = await (0, module_storage_retire_harness_js_1.prepare)(other, staged);
                }));
                await (0, module_storage_retire_harness_js_1.expire)(other, generation);
            }
            const checks = [];
            for (let run = 0; run < 5; run += 1)
                checks.push(await timed(() => harness.materializer.verifyLiveCatalog(other.context)));
            const result = {
                check: median(checks),
                past,
                prepare: median(prepares),
            };
            console.log(`STORAGE-ON-1 past go-lives: ${String(past)} past${state}, prepare ${result.prepare.toFixed(0)} ms (storage lock held), live check ${result.check.toFixed(0)} ms`);
            return result;
        };
        const none = await measure(0);
        let ten = none;
        let hundred = none;
        let rolledBack = none;
        for (let past = 1; past <= PAST_GO_LIVES; past += 1) {
            const parent = live;
            const next = await (0, module_storage_retire_harness_js_1.stage)(harness, numbers(past), parent.compiled);
            const { generationId } = await (0, module_storage_retire_harness_js_1.goLiveThroughAttempt)(harness, next);
            // The outcome the activation service records at the switch: a past go-live is
            // then no live root, as in a deployment.
            const client = await harness.admin.connect();
            try {
                await client.query('BEGIN');
                await client.query("SET LOCAL session_replication_role = 'replica'");
                await client.query(`INSERT INTO platform.release_activation_attempt_outcomes (
           tenant_id, environment_id, activation_attempt_id, outcome_id,
           outcome_version, outcome_code, pointer_outcome, verification_outcome,
           workflow_disposition, workflow_status, terminal, outcome_digest)
         SELECT approval.tenant_id, approval.environment_id,
                approval.activation_attempt_id, gen_random_uuid(),
                'northstar.release-activation-outcome/v1', 'SWAPPED',
                'SWAPPED', 'NOT_RUN', 'CONSUMED', 'RUNNING', false,
                sha256('switched')
           FROM platform.release_approvals AS approval
           JOIN north_star_internal.module_storage_generations AS generation
             ON generation.preparation_id = approval.preparation_id
          WHERE generation.generation_id = $1`, [generationId]);
                await client.query('COMMIT');
            }
            finally {
                client.release();
            }
            live = next;
            if (past === 10)
                ten = await measure(10);
            if (past === PAST_GO_LIVES)
                hundred = await measure(PAST_GO_LIVES);
            // ROLLBACK-DRIFT-1: the same with the latest of them rolled back; its
            // plan, and no other, is then read by every check.
            if (past === 1 || past === 10 || past === PAST_GO_LIVES) {
                await (0, module_storage_retire_harness_js_1.goLive)(harness, parent);
                rolledBack = await measure(past, ', the latest rolled back');
                live = parent;
            }
        }
        const generations = await harness.admin.query(`SELECT 1 FROM north_star_internal.module_storage_generations
        WHERE state = 'READY_TO_SWAP'`);
        strict_1.default.equal(generations.rowCount, PAST_GO_LIVES);
        strict_1.default.equal(hundred.past, PAST_GO_LIVES);
        // A typical-run guard, not a benchmark.
        strict_1.default.ok(hundred.prepare < none.prepare + 3_000 &&
            hundred.check < none.check + 3_000, JSON.stringify({ hundred, none, ten }));
        strict_1.default.ok(rolledBack.prepare < none.prepare + 3_000 &&
            rolledBack.check < none.check + 3_000, JSON.stringify({ none, rolledBack }));
        // Something nobody explains: only then is every past plan read.
        const { physicalTableName } = (0, module_storage_retire_harness_js_1.masterTarget)(live);
        await harness.admin.query(`ALTER TABLE north_star_module."${physicalTableName}" ADD COLUMN stray integer`);
        (0, module_storage_materializer_js_1.clearRetiredStorageCache)();
        for (const state of ['cold', 'warm']) {
            const spent = await timed(() => strict_1.default.rejects(harness.materializer.verifyLiveCatalog(other.context), /surplus managed column .*stray/u));
            console.log(`ROLLBACK-DRIFT-1 refused check, ${String(PAST_GO_LIVES)} past, ${state}: ${spent.toFixed(0)} ms`);
        }
    });
});
