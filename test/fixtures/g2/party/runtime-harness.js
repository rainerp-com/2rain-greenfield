"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PARTY_TEST_SCOPE = void 0;
exports.withRealPartyRuntime = withRealPartyRuntime;
exports.invokePartyOperation = invokePartyOperation;
exports.invokePartyQuery = invokePartyQuery;
exports.viewForPrincipal = viewForPrincipal;
exports.humanActorIssuer = humanActorIssuer;
const verified_fixture_release_js_1 = require("../../../helpers/verified-fixture-release.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const pg_1 = __importDefault(require("pg"));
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
const request_runtime_view_1 = require("../../../../packages/runtime/src/request-runtime-view");
const postgres_1 = require("../../../helpers/postgres");
const definition_1 = require("./definition");
const compiler_1 = require("./compiler");
const migrations = (0, node_path_1.resolve)('db/migrations');
exports.PARTY_TEST_SCOPE = Object.freeze({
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
const partyVerificationScope = Object.freeze({
    environmentId: '91100000-0000-4000-8000-000000000099',
    principalId: exports.PARTY_TEST_SCOPE.a.principalId,
    tenantId: exports.PARTY_TEST_SCOPE.a.tenantId,
});
async function withRealPartyRuntime(label, run, definition) {
    const fixture = (0, compiler_1.compilePartyFixture)(definition);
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
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, exports.PARTY_TEST_SCOPE.a.tenantId, exports.PARTY_TEST_SCOPE.a.environmentId, releasesA[0].releaseId);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, exports.PARTY_TEST_SCOPE.b.tenantId, exports.PARTY_TEST_SCOPE.b.environmentId, releasesB[0].releaseId);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, partyVerificationScope.tenantId, partyVerificationScope.environmentId, verificationReleases[0].releaseId);
            await grantExecutorAuthority(pool);
            const materializer = new module_storage_materializer_1.PostgresModuleStorageMaterializer(materializerPool, modulePool);
            await prepare(materializer, contexts.verification, verificationReleases[1].releaseId);
            await admitCandidate(runtimePool, contexts.verification, verificationReleases[1]);
            await federateCandidate(pool, runtimePool, contexts.verification, verificationReleases[1], contexts.a, releasesA[1]);
            await federateCandidate(pool, runtimePool, contexts.verification, verificationReleases[1], contexts.b, releasesB[1]);
            await prepare(materializer, contexts.a, releasesA[1].releaseId);
            await prepare(materializer, contexts.b, releasesB[1].releaseId);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, exports.PARTY_TEST_SCOPE.a.tenantId, exports.PARTY_TEST_SCOPE.a.environmentId, releasesA[1].releaseId);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, exports.PARTY_TEST_SCOPE.b.tenantId, exports.PARTY_TEST_SCOPE.b.environmentId, releasesB[1].releaseId);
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
                storage: (0, compiler_1.partyStorageTarget)(fixture.compiled),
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
function invokePartyOperation(runtime, view, localId, input) {
    const operationId = `${definition_1.PARTY_IDS.namespace}:operation.${localId}`;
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
function invokePartyQuery(runtime, view, localId, arguments_) {
    return runtime.queryGateway.invoke(view, {
        arguments: arguments_,
        queryId: `${definition_1.PARTY_IDS.namespace}:query.${localId}`,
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
            policyVersion: 'party-runtime-policy/v1',
        };
    }
    async readCurrentVersion(_subject) {
        void _subject;
        return { policyVersion: 'party-runtime-policy/v1' };
    }
}
function runtimeEntry(pool, policy) {
    const identities = {
        a: exports.PARTY_TEST_SCOPE.a,
        b: exports.PARTY_TEST_SCOPE.b,
    };
    return new request_runtime_view_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_1.AuthenticatedRequestEntryAdapter(async (request) => {
        const token = request.headers?.authorization;
        return typeof token === 'string' ? (identities[token] ?? null) : null;
    }), new request_runtime_view_service_1.PostgresRequestRuntimeViewService(pool), policy);
}
async function issuedView(entry, token) {
    return entry.run({ headers: { authorization: token } }, (view) => view);
}
/**
 * A request view for another principal of tenant A (X6 W5): the same release
 * and storage, a different signed-in person.
 */
function viewForPrincipal(runtime, principalId) {
    const identity = {
        ...exports.PARTY_TEST_SCOPE.a,
        principalId,
    };
    return issuedView(new request_runtime_view_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_1.AuthenticatedRequestEntryAdapter(async () => identity), new request_runtime_view_service_1.PostgresRequestRuntimeViewService(runtime.runtimePool), new AllowPolicy()), 'viewer');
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
            ? exports.PARTY_TEST_SCOPE.a
            : token === 'b'
                ? exports.PARTY_TEST_SCOPE.b
                : token === 'verification'
                    ? partyVerificationScope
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
            [exports.PARTY_TEST_SCOPE.a, 'party-a'],
            [exports.PARTY_TEST_SCOPE.b, 'party-b'],
        ]) {
            await client.query('INSERT INTO platform.tenants (id, slug) VALUES ($1,$2)', [scope.tenantId, slug]);
            await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
         VALUES ($1,$2,'production')`, [scope.tenantId, scope.environmentId]);
        }
        await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
       VALUES ($1,$2,'verification')`, [partyVerificationScope.tenantId, partyVerificationScope.environmentId]);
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
        const desiredState = (0, compiler_1.partyDefinitionBytes)(definition);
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
        const release = Object.freeze({
            command: {
                ...command,
                verificationEvidenceId: staged.verificationEvidenceId,
            },
            compiled,
            releaseId,
        });
        releases.push(release);
        if ((0, release_verification_service_1.releaseVerificationBinding)(compiled).plan.scenarios.length === 0) {
            await verification.executeSemanticCandidateAndPersist(context, {
                compiledRelease: compiled,
                evidenceId: staged.verificationEvidenceId,
                releaseId,
            });
            await repository.registerTenantRelease(context, release.command);
        }
    }
    return releases;
}
async function admitCandidate(runtimePool, context, release) {
    const verification = new release_verification_service_1.PostgresReleaseVerificationService(runtimePool);
    await verification.executeSemanticCandidateAndPersist(context, {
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
    for (const scope of [exports.PARTY_TEST_SCOPE.a, exports.PARTY_TEST_SCOPE.b]) {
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
