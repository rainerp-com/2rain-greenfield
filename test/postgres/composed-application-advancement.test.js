"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-426 (estimate 300 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const postgres_js_1 = require("../helpers/postgres.js");
const composed_application_suite_js_1 = require("../helpers/composed-application-suite.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// Same harness limit: this parent performs one bounded fresh install and then
// verifies and activates compiled successors through the normal upgrade path.
// Its reversal journey -- the forward-only refusal, the non-exact reverse
// pairs, the rollback and the forward replay -- is the next parent: together
// they passed 300 s in-matrix at lineage entry 6 (CI 37261615364, both
// attempts), so they split at that semantic boundary, each with this bound
// and its own deployment, as the ADR-0047 rollback-edge directions did.
// All four cases exercise the recorded lineage across multiple
// runtimes. With nine releases the forward and reverse runs reached 300s
// and 286s respectively on CI. Only the test harness gets a longer budget.
(0, node_test_1.default)('composed product advances an existing deployment to an exact compiled successor', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('g2-1g-release-advancement', async ({ connection, pool }) => {
        const compiledApplication = (0, compiled_release_files_js_1.readCompiledRelease)(composed_application_suite_js_1.compiledArtifactPath);
        const authoredApplication = JSON.parse(await (0, promises_1.readFile)(composed_application_suite_js_1.authoredArtifactPath, 'utf8'));
        const databaseUrl = (0, composed_application_suite_js_1.connectionUrl)(connection);
        let runtime = await (0, composed_application_suite_js_1.createRuntime)(compiledApplication, databaseUrl, 'advancing-tenant');
        try {
            await (0, composed_application_suite_js_1.assertExactSwapTriggerEnabled)(pool);
            const sourceReleaseId = runtime.activeReleaseId;
            const recordId = (0, node_crypto_1.randomUUID)();
            const created = await (0, composed_application_suite_js_1.createParty)(runtime, recordId, 'P-UPGRADE-001');
            strict_1.default.equal(created.outcome, 'succeeded');
            const before = await (0, composed_application_suite_js_1.partyRowSnapshot)(pool, runtime, compiledApplication, recordId);
            const approvalCandidate = await (0, composed_application_suite_js_1.compileCandidateEnvelope)(compiledApplication, authoredApplication, false);
            const candidate = await (0, composed_application_suite_js_1.compileCandidateEnvelope)(compiledApplication, authoredApplication, true);
            const mismatched = (0, composed_application_suite_js_1.compileMismatchedEnvelope)(compiledApplication, authoredApplication);
            await runtime.close();
            runtime = await (0, composed_application_suite_js_1.createRuntime)(mismatched, databaseUrl, 'advancing-tenant');
            strict_1.default.equal(runtime.activeReleaseId, sourceReleaseId);
            strict_1.default.equal(runtime.customizationUpgrade?.status, 'refused');
            await runtime.close();
            strict_1.default.equal(await (0, composed_application_suite_js_1.activeReleaseId)(pool, runtime.identity), sourceReleaseId);
            await pool.query(`ALTER TABLE platform.active_release_pointers
               DISABLE TRIGGER active_release_pointer_exact_swap`);
            try {
                runtime = await (0, composed_application_suite_js_1.createRuntime)(approvalCandidate, databaseUrl, 'advancing-tenant');
                strict_1.default.equal(runtime.activeReleaseId, sourceReleaseId);
                strict_1.default.equal(runtime.customizationUpgrade?.status, 'refused');
                await runtime.close();
            }
            finally {
                await pool.query(`ALTER TABLE platform.active_release_pointers
                 ENABLE TRIGGER active_release_pointer_exact_swap`);
            }
            await (0, composed_application_suite_js_1.assertExactSwapTriggerEnabled)(pool);
            strict_1.default.equal(await (0, composed_application_suite_js_1.activeReleaseId)(pool, runtime.identity), sourceReleaseId);
            await (0, composed_application_suite_js_1.assertApprovalRequiredForAdvancement)(runtime, approvalCandidate, connection, pool);
            strict_1.default.equal(await (0, composed_application_suite_js_1.activeReleaseId)(pool, runtime.identity), sourceReleaseId);
            await (0, composed_application_suite_js_1.assertExactSwapTriggerEnabled)(pool);
            runtime = await (0, composed_application_suite_js_1.createRuntime)(candidate, databaseUrl, 'advancing-tenant');
            await (0, composed_application_suite_js_1.assertExactSwapTriggerEnabled)(pool);
            strict_1.default.notEqual(runtime.releaseRoot, (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled
                .releaseRoot);
            const after = await (0, composed_application_suite_js_1.partyRowSnapshot)(pool, runtime, candidate, recordId);
            // The added text field grows the party's stored search key
            // (compiler profile v4, LIST-SEARCH-1), whose rebuild rewrites the
            // table under its row ceiling; a transition that leaves the key
            // alone still does not rewrite the existing tuple.
            const keyGrew = JSON.stringify((0, composed_application_suite_js_1.partySearchKeyColumns)(candidate)) !==
                JSON.stringify((0, composed_application_suite_js_1.partySearchKeyColumns)(compiledApplication));
            strict_1.default.ok((0, composed_application_suite_js_1.partySearchKeyColumns)(candidate).includes((0, composed_application_suite_js_1.partyFieldColumn)(candidate, composed_application_suite_js_1.rollbackFieldId)), 'the key reads the added field');
            strict_1.default.equal(after.ctid !== before.ctid || after.xmin !== before.xmin, keyGrew, 'the storage-changing forward transition rewrites the existing tuple exactly when the key grows');
            (0, composed_application_suite_js_1.assertRowRetainsPriorValues)(before.row, after.row);
            const rollbackColumn = (0, composed_application_suite_js_1.partyFieldColumn)(candidate, composed_application_suite_js_1.rollbackFieldId);
            strict_1.default.equal(after.row[rollbackColumn], null);
            const listed = await (0, composed_application_suite_js_1.listParty)(runtime);
            strict_1.default.deepEqual(listed.records.map((record) => record.recordId), [recordId], 'the row written under release A is readable under release B');
            await (0, composed_application_suite_js_1.assertApprovedActivationRecorded)(pool, runtime, sourceReleaseId);
            const candidateReleaseId = runtime.activeReleaseId;
            await (0, composed_application_suite_js_1.assertMaterializedReversibleForwardTransition)(pool, sourceReleaseId, candidateReleaseId);
        }
        finally {
            await runtime.close();
        }
    }, 
    // Every install and activation here keeps its release artifacts and their
    // write-ahead log. At lineage entry 6 they filled the default 256 MB
    // volume (sqlstate 53100), so this parent runs on the full-replay
    // generator's 1 GB volume.
    postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
