"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-composed
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const release_reverse_transition_policy_js_1 = require("../../packages/postgres-provider/src/release-reverse-transition-policy.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const postgres_js_1 = require("../helpers/postgres.js");
const composed_application_suite_js_1 = require("../helpers/composed-application-suite.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
(0, node_test_1.default)('composed product does not invent a verification evidence identity', async () => {
    const source = await (0, promises_1.readFile)((0, node_path_1.resolve)('packages/postgres-provider/src/composed-application-runtime.ts'), 'utf8');
    strict_1.default.doesNotMatch(source, /evidenceId\s*=\s*minted\(randomUUID\(\)\)/u);
});
(0, node_test_1.default)('historical reproduction cannot admit a non-conformant freshly compiled head', async () => {
    const compiledApplication = (0, compiled_release_files_js_1.readCompiledRelease)(composed_application_suite_js_1.compiledArtifactPath);
    strict_1.default.ok((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).applications.length > 0);
    const nonConformantHead = JSON.parse(await (0, promises_1.readFile)(composed_application_suite_js_1.authoredArtifactPath, 'utf8'));
    const unitField = nonConformantHead.fields.find((field) => field.fieldId === 'northstar.app:field.stock_count_line_unit_id');
    strict_1.default.ok(unitField?.searchable);
    unitField.searchable = false;
    const directory = await (0, promises_1.mkdtemp)((0, node_path_1.resolve)((0, node_os_1.tmpdir)(), 'northstar-historical-head-scope-'));
    const authoredPath = (0, node_path_1.resolve)(directory, 'app.authored.json');
    const compiledPath = (0, node_path_1.resolve)(directory, 'app.compiled');
    try {
        (0, compiled_release_files_js_1.writeCompiledRelease)(compiledPath, compiledApplication);
        await Promise.all([
            (0, promises_1.writeFile)(authoredPath, JSON.stringify(nonConformantHead)),
            (0, composed_application_suite_js_1.writeAcknowledgementBeside)(authoredPath, nonConformantHead),
        ]);
        await strict_1.default.rejects((0, composed_application_suite_js_1.execFileAsync)(process.execPath, ['--import', 'tsx', composed_application_suite_js_1.compileScriptPath], {
            cwd: (0, node_path_1.resolve)('.'),
            encoding: 'utf8',
            env: {
                ...process.env,
                NORTH_STAR_APP_AUTHORED_PATH: authoredPath,
                NORTH_STAR_APP_COMPILED_PATH: compiledPath,
            },
            maxBuffer: 2 * 1024 * 1024,
            timeout: 30_000,
        }), (error) => error instanceof Error &&
            /COMPILER_SEARCH_SELECTION_STORAGE_UNUSABLE/u.test(`${error.message} ${'stderr' in error ? String(error.stderr) : ''}`), 'historical entries reproduce leniently, but a newly authored head always compiles strictly and is refused');
    }
    finally {
        await (0, promises_1.rm)(directory, { force: true, recursive: true });
    }
});
(0, node_test_1.default)('capability verification records only the exact declared typed refusal', async () => {
    const expectedRefusal = inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY.verificationRefusal;
    const exact = Object.assign(new Error(expectedRefusal.reason), {
        code: expectedRefusal.code,
    });
    strict_1.default.deepEqual(await (0, release_verification_service_js_1.captureDeclaredCapabilityRefusal)(Promise.reject(exact), expectedRefusal, 'northstar.test:operation.capability'), {
        code: expectedRefusal.code,
        kind: 'registeredCapabilityRefusal',
        operationId: 'northstar.test:operation.capability',
        reason: expectedRefusal.reason,
        schemaVersion: 'northstar.release-verification-capability-probe/v1',
    });
    await strict_1.default.rejects((0, release_verification_service_js_1.captureDeclaredCapabilityRefusal)(Promise.reject(Object.assign(new Error(expectedRefusal.reason), {
        code: 'WRONG_REFUSAL',
    })), expectedRefusal, 'northstar.test:operation.capability'), (error) => {
        strict_1.default.ok(error instanceof release_verification_service_js_1.ReleaseVerificationIntegrityError);
        strict_1.default.equal(error.code, 'VERIFICATION_CAPABILITY_REFUSAL_MISMATCH');
        return true;
    }, 'RIGHT_REASON_WRONG_CODE_MUST_FAIL');
    await strict_1.default.rejects((0, release_verification_service_js_1.captureDeclaredCapabilityRefusal)(Promise.reject(Object.assign(new Error('INVENTORY_POSTING_INPUT_INVALID: an adjustment requires at least one line'), { code: expectedRefusal.code })), expectedRefusal, 'northstar.test:operation.capability'), (error) => {
        strict_1.default.ok(error instanceof release_verification_service_js_1.ReleaseVerificationIntegrityError);
        strict_1.default.equal(error.code, 'VERIFICATION_CAPABILITY_REFUSAL_MISMATCH');
        return true;
    }, 'RIGHT_CODE_WRONG_REASON_MUST_FAIL');
    await strict_1.default.rejects((0, release_verification_service_js_1.captureDeclaredCapabilityRefusal)(Promise.resolve({ outcome: 'succeeded' }), expectedRefusal, 'northstar.test:operation.capability'), (error) => {
        strict_1.default.ok(error instanceof release_verification_service_js_1.ReleaseVerificationIntegrityError);
        strict_1.default.equal(error.code, 'VERIFICATION_CAPABILITY_REFUSAL_NOT_OBSERVED');
        return true;
    }, 'SUCCESS_WITHOUT_REFUSAL_MUST_FAIL');
});
(0, node_test_1.default)('capability verification fails closed when a factory declares no refusal', () => {
    const factoryWithoutRefusal = Object.freeze({
        capabilityId: inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY.capabilityId,
        create: inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY.create,
    });
    strict_1.default.throws(() => (0, release_verification_service_js_1.declaredCapabilityVerificationRefusals)([factoryWithoutRefusal]), (error) => {
        strict_1.default.ok(error instanceof release_verification_service_js_1.ReleaseVerificationIntegrityError);
        strict_1.default.equal(error.code, 'VERIFICATION_CAPABILITY_REFUSAL_CONTRACT_INVALID');
        strict_1.default.match(error.message, /must declare its exact refusal/u);
        return true;
    }, 'MISSING_FACTORY_REFUSAL_MUST_FAIL_CLOSED');
});
(0, node_test_1.default)('fresh-tenant install refuses a failing intermediate transition', async () => {
    const compiledApplication = (0, composed_application_suite_js_1.appendSameProfileSuccessor)((0, composed_application_suite_js_1.appendSameProfileSuccessor)((0, compiled_release_files_js_1.readCompiledRelease)(composed_application_suite_js_1.compiledArtifactPath)));
    strict_1.default.ok(compiledApplication.applications.length >= 3, 'the fixture constructs two successors even after a one-entry re-baseline');
    const firstIntermediate = compiledApplication.applications[1];
    compiledApplication.applications[1] = compiledApplication.applications[2];
    compiledApplication.applications[2] = firstIntermediate;
    await (0, postgres_js_1.withEphemeralPostgres)('invalid-fresh-transition', async ({ connection }) => {
        await strict_1.default.rejects((0, composed_application_suite_js_1.createRuntime)(compiledApplication, (0, composed_application_suite_js_1.connectionUrl)(connection), 'failing-intermediate-transition'), /transition does not match its declared previous release/u);
    });
});
// ADR-0047 §6, the direction the revision check alone cannot establish. Shared
// revision proves the two releases compile the same SOURCE; it does not prove
// the profile is what differs. Compilation identity also folds in the expected
// active release, the dependency closure and the limits, so a same-revision
// SAME-profile successor exists -- it has no revision-parent edge either, so
// authorization returns null down the identical path. Naming that a
// profile-only edge would be the same misnaming §6 exists to forbid.
//
// Deliberately its own lifecycle rather than another tenant on the test above,
// whose 300s bound is already 1.42x consumed.
//
// DECLARED GAP -- ADR-0047 §6's negative direction is NOT observed. This test
// proves that a same-revision, same-profile edge does not receive the
// profile-only name. It cannot prove the classifier was reached at all: a
// request rejected earlier by the index guard throws the same
// ReleaseReverseTransitionRefusal class with a code that likewise differs from
// the profile-only one, so both surviving assertions pass either way. Restoring
// an exact-code pin does not close this -- production emits that same code from
// the index guard AND the post-authorization fallback, so the pin was
// restrictive without ever being probative.
//
// Closing it needs a production observation distinguishing the two refusal
// sites: an execution counter after reverse authorization returns null, or a
// structured origin/phase field on the refusal. Both are changes to the refusal
// mechanism, which is `rollback-release-edge`'s subject, where this is now a
// binding criterion. Declared here in the ADR-0044 sense -- a structural
// absence, stated and observable, rather than a silent inability.
(0, node_test_1.default)('a same-profile successor over one revision is not named a profile-only edge', { timeout: 300_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('proj-disc-same-profile-edge', async ({ connection, pool }) => {
        const lineage = (0, composed_application_suite_js_1.appendSameProfileSuccessor)((0, compiled_release_files_js_1.readCompiledRelease)(composed_application_suite_js_1.compiledArtifactPath));
        const parsed = (0, composed_application_runtime_js_1.parseCompiledApplication)(lineage);
        const head = parsed.application;
        const target = parsed.applications.at(-2);
        // The construction is the control: assert it really is same-source,
        // same-profile, distinct-root before drawing any conclusion from it.
        strict_1.default.ok((0, composed_application_suite_js_1.equalNormalizedDefinition)(head.normalizedDefinitionBytes, target.normalizedDefinitionBytes));
        strict_1.default.equal(head.compiled.bundle.releaseManifest.compilerSemanticProfileVersion, target.compiled.bundle.releaseManifest.compilerSemanticProfileVersion);
        strict_1.default.notEqual(head.compiled.releaseRoot, target.compiled.releaseRoot);
        const databaseUrl = (0, composed_application_suite_js_1.connectionUrl)(connection);
        const slug = 'same-profile-edge-tenant';
        const serving = await (0, composed_application_suite_js_1.createRuntime)(lineage, databaseUrl, slug);
        strict_1.default.equal(serving.releaseRoot, head.compiled.releaseRoot);
        // OBSERVE the persisted effect rather than inferring it. "Same bytes,
        // therefore ensurePersistedRelease reused a revision" is a claim about
        // the current implementation, and two broken trees satisfy the byte
        // assertions above while failing here: a duplicate persisted as its own
        // revision with no usable parent edge still returns null and still
        // raises the same refusal, and a request rejected early by the index
        // check raises the same code from a different site. Only the persisted
        // revision identity distinguishes them.
        const headRevisionId = await (0, composed_application_suite_js_1.persistedRevisionId)(pool, serving.identity, head.compiled.releaseRoot);
        const targetRevisionId = await (0, composed_application_suite_js_1.persistedRevisionId)(pool, serving.identity, target.compiled.releaseRoot);
        strict_1.default.equal(headRevisionId, targetRevisionId, 'the two releases must be persisted against ONE package revision, or this is not the same-revision edge under test');
        await serving.close();
        await strict_1.default.rejects((0, composed_application_suite_js_1.createRuntime)(lineage, databaseUrl, slug, {
            kind: 'rollback',
            targetReleaseRoot: target.compiled.releaseRoot,
        }), (error) => {
            strict_1.default.ok(error instanceof release_reverse_transition_policy_js_1.ReleaseReverseTransitionRefusal, `not a reverse-transition refusal: ${String(error instanceof Error ? (error.stack ?? error) : error)}`);
            // Assert ONLY what this test proves: the profile-only name is not
            // applied to an edge whose profiles are equal. The fallback code
            // this currently lands on is itself inaccurate after the index
            // check has passed -- that misnaming predates this packet and is
            // routed to `rollback-release-edge`. Pinning it here would make a
            // false name contractual and obstruct the packet that fixes it.
            strict_1.default.notEqual(error.code, 'ROLLBACK_ACROSS_PROFILE_ONLY_EDGE', 'the profiles are equal, so this edge is not profile-only');
            return true;
        });
    }, 
    // Batch 245: installing the head and its same-profile successor passed
    // the default 256 MB data volume in CI (sqlstate 53100 during the
    // successor's verification, about 300 MB here), like the other
    // lineage-installing composed tests that use this preset.
    postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
// Keep the two real tenants together for the isolation proof. In CI run
// 49044852747 all eleven subtests passed, then approval verification pushed
// the parent over 300s. Give the independent approval proof its own install
// below. Keep each limit unchanged and measure both in the full matrix.
(0, node_test_1.default)('composed product activates through the kernel and persists tenant-scoped gateway data', { timeout: 300_000 }, async (context) => {
    await (0, postgres_js_1.withEphemeralPostgres)('g2-p5e-composed-application', async ({ connection, pool }) => {
        const compiledApplication = (0, compiled_release_files_js_1.readCompiledRelease)(composed_application_suite_js_1.compiledArtifactPath);
        const authoredApplication = JSON.parse(await (0, promises_1.readFile)(composed_application_suite_js_1.authoredArtifactPath, 'utf8'));
        strict_1.default.deepEqual(authoredApplication, (0, builder_js_1.composedApplicationDefinition)(), 'the checked-in authored artifact is generated from the shared module factories');
        const databaseUrl = (0, composed_application_suite_js_1.connectionUrl)(connection);
        const refusedIntermediateRoots = [];
        let tenantA = await (0, composed_application_suite_js_1.createRuntime)(compiledApplication, databaseUrl, 'composed-tenant-a', undefined, async (observation) => {
            await strict_1.default.rejects(observation.loadActiveRuntimeDefinition, (error) => {
                strict_1.default.ok(error instanceof request_runtime_view_service_js_1.RequestRuntimeViewLoadError);
                strict_1.default.equal(error.code, 'ACTIVE_RELEASE_NOT_ADMITTED');
                return true;
            });
            refusedIntermediateRoots.push(observation.releaseRoot);
        });
        const firstTenantLineage = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
        strict_1.default.deepEqual(refusedIntermediateRoots, [firstTenantLineage.bootstrap, ...firstTenantLineage.applications]
            .slice(0, -1)
            .map((release) => release.compiled.releaseRoot), 'every active intermediate pointer refuses request serving until semantic admission');
        let tenantB;
        try {
            strict_1.default.equal(tenantA.triggerEnabledDuringActivation, true);
            await (0, composed_application_suite_js_1.assertExactSwapTriggerEnabled)(pool);
            await (0, composed_application_suite_js_1.assertRealProductDefinition)(tenantA);
            await (0, composed_application_suite_js_1.assertDurableProductEvidence)(pool, tenantA);
            await (0, composed_application_suite_js_1.assertBoundedFreshTenantInstallEvidence)(pool, tenantA, compiledApplication, connection);
            await (0, composed_application_suite_js_1.assertBoundedInstallMatchesFullReplaySchema)(pool);
            await context.test('semantic verification keeps constrained-domain probes outside compiled partial uniqueness', () => (0, composed_application_suite_js_1.assertConstrainedDomainVerificationCompleted)(pool, connection, tenantA, compiledApplication));
            await context.test('entity-owned create takes its derived legal-entity input through the real operation path', () => (0, composed_application_suite_js_1.assertEntityOwnedCreateInput)(pool, tenantA, compiledApplication));
            await context.test('verification persists required field references and leaves optional references unset', () => (0, composed_application_suite_js_1.assertVerificationFieldOriginCreates)(pool, tenantA, compiledApplication));
            await context.test('registered Inventory posting route commits once and absorbs an identical replay', () => (0, composed_application_suite_js_1.assertInventoryPostingCapabilityRoute)(pool, tenantA, compiledApplication));
            await context.test('posting authorization binds authoritative entity scope and preserves committed truth across read revocation', () => (0, composed_application_suite_js_1.assertInventoryPostingAuthorizationBoundaries)(pool, tenantA, compiledApplication));
            const recordId = (0, node_crypto_1.randomUUID)();
            const created = await tenantA.entry.run({ headers: { authorization: 'local' } }, (view) => tenantA.operationGateway.invoke(view, {
                confirmationGrant: null,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                input: {
                    recordId,
                    values: {
                        [builder_js_1.APPLICATION_IDS.party.fieldIds.contactSummary]: 'persisted@example.test',
                        [builder_js_1.APPLICATION_IDS.party.fieldIds.name]: 'Persistent Browser Party',
                        [builder_js_1.APPLICATION_IDS.party.fieldIds.number]: 'P-REAL-001',
                    },
                },
                operationId: builder_js_1.APPLICATION_IDS.party.createOperationId,
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            }, tenantA.operationMediation.issueInvocation(view, 'UI')));
            strict_1.default.equal(created.outcome, 'succeeded');
            const separateRequest = await (0, composed_application_suite_js_1.listParty)(tenantA);
            strict_1.default.deepEqual(separateRequest.records.map((record) => record.recordId), [recordId], 'a separate gateway request reads the committed PostgreSQL row');
            await context.test('current grants enforce allow, read-only, revocation, scope and denial evidence on one pinned runtime', () => (0, composed_application_suite_js_1.assertCurrentAuthorizationVertical)(pool, tenantA, compiledApplication, connection));
            await context.test('a composed runtime with no verified identity integration fails request entry closed', () => (0, composed_application_suite_js_1.assertFailClosedIdentitySeam)(compiledApplication, databaseUrl, 'composed-tenant-a'));
            await tenantA.close();
            tenantA = await (0, composed_application_suite_js_1.createRuntime)(compiledApplication, databaseUrl, 'composed-tenant-a');
            const afterRestart = await (0, composed_application_suite_js_1.listParty)(tenantA);
            strict_1.default.deepEqual(afterRestart.records.map((record) => record.recordId), [recordId], 'the row survives composition-root reconstruction');
            await context.test('registered query latency is graded on the real request path', (ladderContext) => (0, composed_application_suite_js_1.assertRegisteredQueryLatencyIsGraded)(tenantA, ladderContext));
            await context.test('a composed runtime grades a real read by its measured duration', () => (0, composed_application_suite_js_1.assertComposedRuntimeGradesByDuration)(compiledApplication, databaseUrl));
            tenantB = await (0, composed_application_suite_js_1.createRuntime)(compiledApplication, databaseUrl, 'composed-tenant-b');
            const isolated = await (0, composed_application_suite_js_1.listParty)(tenantB);
            strict_1.default.equal(isolated.listCoverage?.totalCount, 0);
            strict_1.default.deepEqual(isolated.records, []);
            tenantB = await (0, composed_application_suite_js_1.reopenServingRuntime)(tenantB, compiledApplication, databaseUrl, 'composed-tenant-b');
            await context.test('materializer seeding and the provider-written projection stay narrowly scoped across tenants', () => (0, composed_application_suite_js_1.assertMaterializerSeedingIsNarrowlyScoped)(pool, connection, tenantA, tenantB, compiledApplication));
            await (0, composed_application_suite_js_1.assertExactSwapTriggerEnabled)(pool);
        }
        finally {
            await Promise.all([
                tenantA.close(),
                tenantB?.close() ?? Promise.resolve(),
            ]);
        }
    }, 
    // Both tenants retain the entire lineage and write-ahead log.
    postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('composed release activation refuses a revoked approver and swaps after fresh approval', { timeout: 300_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('composed-release-approval', async ({ connection, pool }) => {
        const compiledApplication = (0, compiled_release_files_js_1.readCompiledRelease)(composed_application_suite_js_1.compiledArtifactPath);
        const tenant = await (0, composed_application_suite_js_1.createRuntime)(compiledApplication, (0, composed_application_suite_js_1.connectionUrl)(connection), 'composed-tenant-a');
        try {
            await (0, composed_application_suite_js_1.assertApprovalEnforcementAndApprovedActivation)(tenant, compiledApplication, connection, pool);
            await (0, composed_application_suite_js_1.assertExactSwapTriggerEnabled)(pool);
        }
        finally {
            await tenant.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
