"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOCATION_TEST_SCOPE = void 0;
exports.withRealLocationRuntime = withRealLocationRuntime;
exports.invokeLocationOperation = invokeLocationOperation;
exports.invokeLocationQuery = invokeLocationQuery;
const verified_fixture_release_js_1 = require("../../../helpers/verified-fixture-release.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const pg_1 = __importDefault(require("pg"));
const app_server_js_1 = require("../../../../apps/web/src/app-server.js");
const close_server_js_1 = require("../../../../apps/web/test/browser/close-server.js");
const index_1 = require("../../../../packages/canonical-model/src/index");
const module_runtime_interpreter_1 = require("../../../../packages/postgres-provider/src/module-runtime-interpreter");
const module_storage_materializer_1 = require("../../../../packages/postgres-provider/src/module-storage-materializer");
const migrations_1 = require("../../../../packages/postgres-provider/src/migrations");
const release_repository_1 = require("../../../../packages/postgres-provider/src/release-repository");
const release_verification_service_1 = require("../../../../packages/postgres-provider/src/release-verification-service");
const request_runtime_view_service_1 = require("../../../../packages/postgres-provider/src/request-runtime-view-service");
const trusted_actor_envelope_1 = require("../../../../packages/postgres-provider/src/trust/trusted-actor-envelope");
const request_context_1 = require("../../../../packages/runtime/src/request-context");
const semantic_operation_gateway_1 = require("../../../../packages/runtime/src/semantic-operation-gateway");
const semantic_query_gateway_1 = require("../../../../packages/runtime/src/semantic-query-gateway");
const resolve_by_name_js_1 = require("../../../../packages/runtime/src/resolve-by-name.js");
const request_runtime_view_1 = require("../../../../packages/runtime/src/request-runtime-view");
const postgres_1 = require("../../../helpers/postgres");
const index_2 = require("../../../../packages/domain/src/location/index");
const compiler_1 = require("./compiler");
const migrations = (0, node_path_1.resolve)('db/migrations');
const warehouseType = `${index_2.LOCATION_IDS.namespace}:option.warehouse`;
exports.LOCATION_TEST_SCOPE = Object.freeze({
    a: {
        environmentId: '91100000-0000-4000-8000-000000000001',
        principalId: '91200000-0000-4000-8000-000000000002',
        tenantId: '91300000-0000-4000-8000-000000000003',
    },
    b: {
        environmentId: '92100000-0000-4000-8000-000000000001',
        principalId: '92200000-0000-4000-8000-000000000002',
        tenantId: '92300000-0000-4000-8000-000000000003',
    },
});
const locationVerificationScope = Object.freeze({
    environmentId: '91100000-0000-4000-8000-000000000099',
    principalId: exports.LOCATION_TEST_SCOPE.a.principalId,
    tenantId: exports.LOCATION_TEST_SCOPE.a.tenantId,
});
async function withRealLocationRuntime(label, run) {
    const fixture = (0, compiler_1.compileLocationFixture)();
    return (0, postgres_1.withEphemeralPostgres)(label, async ({ connection, pool }) => {
        await migrateAndSeed(pool);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 4,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_materializer',
        });
        const modulePool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_runtime',
        });
        materializerPool.on('error', () => undefined);
        modulePool.on('error', () => undefined);
        try {
            const contexts = await trustedContexts();
            const releasesA = await persistSequence(runtimePool, contexts.a, [
                [fixture.empty, fixture.emptyDefinition],
                [fixture.compiled, fixture.definition],
            ]);
            const releasesB = await persistSequence(runtimePool, contexts.b, [
                [fixture.empty, fixture.emptyDefinition],
                [fixture.compiled, fixture.definition],
            ]);
            const verificationReleases = await persistSequence(runtimePool, contexts.verification, [
                [fixture.empty, fixture.emptyDefinition],
                [fixture.compiled, fixture.definition],
            ]);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, exports.LOCATION_TEST_SCOPE.a.tenantId, exports.LOCATION_TEST_SCOPE.a.environmentId, releasesA[0].releaseId);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, exports.LOCATION_TEST_SCOPE.b.tenantId, exports.LOCATION_TEST_SCOPE.b.environmentId, releasesB[0].releaseId);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, locationVerificationScope.tenantId, locationVerificationScope.environmentId, verificationReleases[0].releaseId);
            await grantExecutorAuthority(pool);
            const materializer = new module_storage_materializer_1.PostgresModuleStorageMaterializer(materializerPool, modulePool);
            await prepare(materializer, contexts.verification, verificationReleases[1].releaseId);
            await admitCandidate(runtimePool, contexts.verification, verificationReleases[1]);
            await federateCandidate(pool, runtimePool, contexts.verification, verificationReleases[1], contexts.a, releasesA[1]);
            await federateCandidate(pool, runtimePool, contexts.verification, verificationReleases[1], contexts.b, releasesB[1]);
            await prepare(materializer, contexts.a, releasesA[1].releaseId);
            await prepare(materializer, contexts.b, releasesB[1].releaseId);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, exports.LOCATION_TEST_SCOPE.a.tenantId, exports.LOCATION_TEST_SCOPE.a.environmentId, releasesA[1].releaseId);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, exports.LOCATION_TEST_SCOPE.b.tenantId, exports.LOCATION_TEST_SCOPE.b.environmentId, releasesB[1].releaseId);
            const policy = new AllowPolicy();
            const interpreter = new module_runtime_interpreter_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer());
            const queryGateway = new semantic_query_gateway_1.SemanticQueryGateway(policy, interpreter);
            const operationMediation = new semantic_operation_gateway_1.SemanticOperationMediationAuthority();
            const operationGateway = new semantic_operation_gateway_1.SemanticOperationGateway(policy, interpreter, operationMediation);
            const entry = runtimeEntry(runtimePool, policy);
            const views = {
                a: await issuedView(entry, 'a'),
                b: await issuedView(entry, 'b'),
            };
            return await run({
                adminPool: pool,
                compiled: fixture.compiled,
                contexts,
                entry,
                operationGateway,
                operationMediation,
                queryGateway,
                runtimePool,
                storage: (0, compiler_1.locationStorageTarget)(fixture.compiled),
                views,
            });
        }
        finally {
            await Promise.all([
                runtimePool.end(),
                materializerPool.end(),
                modulePool.end(),
            ]);
        }
    });
}
function invokeLocationOperation(runtime, view, localId, input) {
    const operationId = `${index_2.LOCATION_IDS.namespace}:operation.${localId}`;
    const confirmationRequired = view.projections.operation.payload.operations.some((operation) => operation.operationId === operationId &&
        operation.confirmation === 'humanRequired');
    return runtime.operationGateway.invoke(view, {
        confirmationGrant: confirmationRequired
            ? runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
            : null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input,
        operationId,
        schemaVersion: semantic_operation_gateway_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'API'));
}
function invokeLocationQuery(runtime, view, localId, arguments_) {
    return runtime.queryGateway.invoke(view, {
        arguments: arguments_,
        queryId: `${index_2.LOCATION_IDS.namespace}:query.${localId}`,
        schemaVersion: semantic_query_gateway_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
}
class AllowPolicy {
    calls = [];
    async authorize(request) {
        this.calls.push(request);
        return {
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'location-runtime-policy/v1',
        };
    }
    async readCurrentVersion(_subject) {
        void _subject;
        return { policyVersion: 'location-runtime-policy/v1' };
    }
}
function runtimeEntry(pool, policy) {
    const identities = {
        a: exports.LOCATION_TEST_SCOPE.a,
        b: exports.LOCATION_TEST_SCOPE.b,
    };
    return new request_runtime_view_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_1.AuthenticatedRequestEntryAdapter(async (request) => {
        const token = request.headers?.authorization;
        return typeof token === 'string' ? (identities[token] ?? null) : null;
    }), new request_runtime_view_service_1.PostgresRequestRuntimeViewService(pool), policy);
}
async function issuedView(entry, token) {
    return entry.run({ headers: { authorization: token } }, (view) => view);
}
function humanActorIssuer() {
    return new trusted_actor_envelope_1.TrustedActorEnvelopeIssuer({
        async resolve(context) {
            return {
                approvingHumanId: null,
                delegation: null,
                executionPrincipal: {
                    kind: 'HUMAN',
                    principalId: context.principalId,
                },
                initiatingHumanId: context.principalId,
                subject: null,
            };
        },
    });
}
async function trustedContexts() {
    const entry = new request_context_1.AuthenticatedRequestEntryAdapter(async (request) => {
        const token = request.headers?.authorization;
        return token === 'a'
            ? exports.LOCATION_TEST_SCOPE.a
            : token === 'b'
                ? exports.LOCATION_TEST_SCOPE.b
                : token === 'verification'
                    ? locationVerificationScope
                    : null;
    });
    return {
        a: await entry.enter({ headers: { authorization: 'a' } }),
        b: await entry.enter({ headers: { authorization: 'b' } }),
        verification: await entry.enter({
            headers: { authorization: 'verification' },
        }),
    };
}
async function migrateAndSeed(pool) {
    const client = await pool.connect();
    try {
        const loaded = await (0, migrations_1.loadMigrations)(migrations);
        const result = await (0, migrations_1.runMigrations)(client, loaded);
        strict_1.default.equal(result.applied.length, loaded.length);
        strict_1.default.equal(result.verified.length, loaded.length);
        for (const [scope, slug] of [
            [exports.LOCATION_TEST_SCOPE.a, 'location-a'],
            [exports.LOCATION_TEST_SCOPE.b, 'location-b'],
        ]) {
            await client.query('INSERT INTO platform.tenants (id, slug) VALUES ($1,$2)', [scope.tenantId, slug]);
            await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
         VALUES ($1,$2,'production')`, [scope.tenantId, scope.environmentId]);
        }
        await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
       VALUES ($1,$2,'verification')`, [
            locationVerificationScope.tenantId,
            locationVerificationScope.environmentId,
        ]);
    }
    finally {
        client.release();
    }
}
async function persistSequence(runtimePool, context, entries) {
    const repository = new release_repository_1.PostgresImmutableReleaseRepository(runtimePool);
    const verification = new release_verification_service_1.PostgresReleaseVerificationService(runtimePool);
    const releases = [];
    for (const [compiled, definition] of entries) {
        const revisionId = minted((0, node_crypto_1.randomUUID)());
        const releaseId = minted((0, node_crypto_1.randomUUID)());
        const desiredState = (0, compiler_1.locationDefinitionBytes)(definition);
        await repository.storeAppPackageRevision(context, revisionCommand(context, revisionId, desiredState));
        const stageCommand = {
            appPackageRevisionId: revisionId,
            compiledRelease: compiled,
            createdBy: context.principalId,
            environmentId: context.environmentId,
            releaseId,
            tenantId: context.tenantId,
        };
        const staged = await repository.stageTenantReleaseCandidate(context, stageCommand);
        const command = releaseCommand(context, releaseId, revisionId, compiled, staged.verificationEvidenceId);
        const release = Object.freeze({ command, compiled, releaseId });
        releases.push(release);
        if ((0, release_verification_service_1.releaseVerificationBinding)(compiled).plan.scenarios.length === 0) {
            await verification.executeSemanticCandidateAndPersist(context, {
                compiledRelease: compiled,
                evidenceId: staged.verificationEvidenceId,
                releaseId,
            });
            await repository.registerTenantRelease(context, command);
        }
    }
    return releases;
}
async function admitCandidate(runtimePool, context, release) {
    await new release_verification_service_1.PostgresReleaseVerificationService(runtimePool).executeSemanticCandidateAndPersist(context, {
        compiledRelease: release.compiled,
        evidenceId: release.command.verificationEvidenceId,
        releaseId: release.releaseId,
    });
    await new release_repository_1.PostgresImmutableReleaseRepository(runtimePool).registerTenantRelease(context, release.command);
}
async function federateCandidate(adminPool, runtimePool, sourceContext, source, targetContext, target) {
    await new release_verification_service_1.PostgresReleaseVerificationFederationService(adminPool).federate({
        compiledRelease: target.compiled,
        sourceEnvironmentId: sourceContext.environmentId,
        sourceEvidenceId: source.command.verificationEvidenceId,
        sourceTenantId: sourceContext.tenantId,
        targetContext,
        targetEvidenceId: target.command.verificationEvidenceId,
        targetReleaseId: target.releaseId,
    });
    await new release_repository_1.PostgresImmutableReleaseRepository(runtimePool).registerTenantRelease(targetContext, target.command);
}
function revisionCommand(context, revisionId, desiredState) {
    const normalizedDefinition = (0, index_1.parseNormalizedApplicationPackageJson)(desiredState);
    const digest = (0, index_1.canonicalizeAndHash)(normalizedDefinition);
    return {
        canonicalizationProfileVersion: index_1.CANONICALIZATION_PROFILE_VERSION,
        contentHash: digest.contentHash,
        createdBy: context.principalId,
        desiredState,
        hashAlgorithm: index_1.CONTENT_HASH_ALGORITHM,
        languageVersion: normalizedDefinition.languageVersion,
        normalizationProfileVersion: normalizedDefinition.normalizationProfileVersion,
        parentRevisionId: null,
        provenance: 'firstParty',
        revisionId,
        schemaVersion: normalizedDefinition.schemaVersion,
        tenantId: context.tenantId,
    };
}
function releaseCommand(context, releaseId, revisionId, compiledRelease, verificationEvidenceId) {
    return {
        appPackageRevisionId: revisionId,
        compiledRelease,
        createdBy: context.principalId,
        environmentId: context.environmentId,
        releaseId,
        tenantId: context.tenantId,
        verificationEvidenceId,
    };
}
async function grantExecutorAuthority(pool) {
    for (const scope of [exports.LOCATION_TEST_SCOPE.a, exports.LOCATION_TEST_SCOPE.b]) {
        await pool.query('SELECT platform.set_release_executor_authority($1,$2,true,$2,$3)', [scope.tenantId, scope.principalId, (0, node_crypto_1.randomUUID)()]);
    }
}
async function prepare(materializer, context, releaseId) {
    const prepared = await materializer.prepare({
        context,
        expiresAt: new Date(Date.now() + 120_000).toISOString(),
        generationId: (0, node_crypto_1.randomUUID)(),
        initiatedBy: context.principalId,
        preparationId: (0, node_crypto_1.randomUUID)(),
        targetReleaseId: releaseId,
    });
    strict_1.default.equal(prepared.schemaState, 'APPLIED');
}
function minted(value) {
    return value;
}
if (process.argv[1]?.endsWith('/test/fixtures/g2/location/runtime-harness.ts')) {
    void runLocationBrowserFixture().catch((error) => {
        console.error(error);
        process.exitCode = 1;
    });
}
async function runLocationBrowserFixture() {
    await withRealLocationRuntime('location-browser', async (runtime) => {
        const before = await invokeLocationQuery(runtime, runtime.views.a, 'location_list', { limit: 100 });
        strict_1.default.deepEqual(before.records, [], 'browser negative control requires an empty Location pre-state');
        const locationId = (0, node_crypto_1.randomUUID)();
        const created = await invokeLocationOperation(runtime, runtime.views.a, 'location_create', {
            recordId: locationId,
            values: locationValues('LOC-WEB-001', 'Browser Location', warehouseType),
        });
        strict_1.default.equal(created.outcome, 'succeeded');
        strict_1.default.ok(created.trust);
        strict_1.default.equal((await (0, resolve_by_name_js_1.resolveByName)(runtime.queryGateway, runtime.views.a, {
            exactIdentifierFieldIds: [index_2.LOCATION_IDS.fieldIds.code],
            listQueryId: `${index_2.LOCATION_IDS.namespace}:query.location_list`,
            nameFieldIds: [index_2.LOCATION_IDS.fieldIds.name],
            resolveQueryId: `${index_2.LOCATION_IDS.namespace}:query.location_resolve`,
        }, 'LOC-WEB-001')).outcome, 'exact');
        const server = (0, app_server_js_1.createSurfaceRuntimeServer)(runtime.entry, {
            operationGateway: runtime.operationGateway,
            operationMediation: runtime.operationMediation,
            queryGateway: runtime.queryGateway,
        });
        const baseUrl = await listen(server);
        process.stdout.write(`LOCATION_BROWSER_READY ${JSON.stringify({ baseUrl, locationId })}\n`);
        await shutdownSignal();
        await (0, close_server_js_1.closeServer)(server);
    });
}
function locationValues(code, name, locationType) {
    return {
        [index_2.LOCATION_IDS.fieldIds.locationType]: locationType,
        [index_2.LOCATION_IDS.fieldIds.name]: name,
        [index_2.LOCATION_IDS.fieldIds.code]: code,
    };
}
async function listen(server) {
    await new Promise((resolveListen, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolveListen);
    });
    const address = server.address();
    strict_1.default.ok(address && typeof address === 'object');
    return `http://127.0.0.1:${address.port}`;
}
async function shutdownSignal() {
    await new Promise((resolveShutdown) => {
        process.once('SIGINT', resolveShutdown);
        process.once('SIGTERM', resolveShutdown);
    });
}
