"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-519 (estimate 259 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const release_reverse_transition_policy_js_1 = require("../../packages/postgres-provider/src/release-reverse-transition-policy.js");
const postgres_js_1 = require("../helpers/postgres.js");
const composed_application_suite_js_1 = require("../helpers/composed-application-suite.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
// The advancement parent's reversal journey on a deployment of its own: the
// same fresh install and the same storage-changing successor, reached through
// the normal upgrade path, then everything that parent did after it.
(0, node_test_1.default)('an advanced deployment refuses a forward-only reversal, reverses to its exact predecessor and replays forward', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('g2-1g-release-reversal', async ({ connection, pool }) => {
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
            const candidate = await (0, composed_application_suite_js_1.compileCandidateEnvelope)(compiledApplication, authoredApplication, true);
            await runtime.close();
            runtime = await (0, composed_application_suite_js_1.createRuntime)(candidate, databaseUrl, 'advancing-tenant');
            await (0, composed_application_suite_js_1.assertExactSwapTriggerEnabled)(pool);
            strict_1.default.notEqual(runtime.releaseRoot, (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled
                .releaseRoot);
            const after = await (0, composed_application_suite_js_1.partyRowSnapshot)(pool, runtime, candidate, recordId);
            const candidateReleaseId = runtime.activeReleaseId;
            await (0, composed_application_suite_js_1.assertMaterializedReversibleForwardTransition)(pool, sourceReleaseId, candidateReleaseId);
            await runtime.close();
            await (0, composed_application_suite_js_1.setLatestForwardTransitionRecoveryMode)(pool, sourceReleaseId, candidateReleaseId, 'forwardOnly');
            try {
                await strict_1.default.rejects((0, composed_application_suite_js_1.createRuntime)(candidate, databaseUrl, 'advancing-tenant', {
                    kind: 'rollback',
                    targetReleaseRoot: (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application
                        .compiled.releaseRoot,
                }), (error) => {
                    strict_1.default.ok(error instanceof release_reverse_transition_policy_js_1.ReleaseReverseTransitionRefusal);
                    strict_1.default.equal(error.code, 'ROLLBACK_FORWARD_TRANSITION_NOT_REVERSIBLE');
                    return true;
                });
            }
            finally {
                await (0, composed_application_suite_js_1.setLatestForwardTransitionRecoveryMode)(pool, sourceReleaseId, candidateReleaseId, 'reversible');
            }
            strict_1.default.equal(await (0, composed_application_suite_js_1.activeReleaseId)(pool, runtime.identity), candidateReleaseId);
            await (0, composed_application_suite_js_1.assertNoReverseApprovalRecorded)(pool, runtime, candidateReleaseId, sourceReleaseId);
            await (0, composed_application_suite_js_1.assertReleaseServicesRejectNonExactReversePairs)(runtime, compiledApplication, connection, pool, candidateReleaseId, sourceReleaseId);
            await (0, composed_application_suite_js_1.assertExactSwapTriggerEnabled)(pool);
            runtime = await (0, composed_application_suite_js_1.createRuntime)(candidate, databaseUrl, 'advancing-tenant', {
                kind: 'rollback',
                targetReleaseRoot: (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application
                    .compiled.releaseRoot,
            });
            strict_1.default.equal(runtime.releaseRoot, (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled
                .releaseRoot, 'an explicit reverse transition selects the prior immutable release');
            await (0, composed_application_suite_js_1.assertExactSwapTriggerEnabled)(pool);
            const afterRollback = await (0, composed_application_suite_js_1.partyRowSnapshot)(pool, runtime, candidate, recordId);
            strict_1.default.deepEqual(afterRollback, after, 'rollback leaves the physical tuple and additive storage unchanged');
            strict_1.default.deepEqual((await (0, composed_application_suite_js_1.listParty)(runtime)).records.map((record) => record.recordId), [recordId], 'release A reads its original row after reversal');
            await (0, composed_application_suite_js_1.assertApprovedReverseActivationRecorded)(pool, runtime, candidateReleaseId);
            await (0, composed_application_suite_js_1.assertEmptyRollbackSelectorFailsClosed)(runtime, databaseUrl, pool);
            await runtime.close();
            runtime = await (0, composed_application_suite_js_1.createRuntime)(candidate, databaseUrl, 'advancing-tenant');
            strict_1.default.equal(runtime.releaseRoot, (0, composed_application_runtime_js_1.parseCompiledApplication)(candidate).application.compiled
                .releaseRoot, 'the unchanged v2 lineage replays A -> B after rollback');
            await (0, composed_application_suite_js_1.assertExactSwapTriggerEnabled)(pool);
            strict_1.default.deepEqual(await (0, composed_application_suite_js_1.partyRowSnapshot)(pool, runtime, candidate, recordId), after, 'fresh v2 replay converges without rewriting the physical tuple');
        }
        finally {
            await runtime.close();
        }
    }, 
    // As the advancement parent: its installs and activations outgrow the
    // default 256 MB volume.
    postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
