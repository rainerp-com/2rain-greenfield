"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.observeSavedFilterAdmissionRefusal = observeSavedFilterAdmissionRefusal;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../../../packages/domain/src/platform/index.js");
const migrations_js_1 = require("../../../../packages/postgres-provider/src/migrations.js");
const release_repository_js_1 = require("../../../../packages/postgres-provider/src/release-repository.js");
const release_verification_service_js_1 = require("../../../../packages/postgres-provider/src/release-verification-service.js");
const saved_filter_executor_js_1 = require("../../../../packages/postgres-provider/src/saved-filter-executor.js");
const trusted_actor_envelope_js_1 = require("../../../../packages/postgres-provider/src/trust/trusted-actor-envelope.js");
const request_context_js_1 = require("../../../../packages/runtime/src/request-context.js");
const postgres_js_1 = require("../../../helpers/postgres.js");
const compiler_js_1 = require("./compiler.js");
const migrations = (0, node_path_1.resolve)('db/migrations');
const savedFilterVerificationScope = Object.freeze({
    environmentId: 'd1100000-0000-4000-8000-000000000091',
    principalId: 'd1200000-0000-4000-8000-000000000092',
    tenantId: 'd1300000-0000-4000-8000-000000000093',
});
/**
 * The platform definition currently claims a complete Tier-A query surface,
 * while its bespoke executor implements only get/list. Execute the compiled
 * verification plan against that executor and prove admission stays closed.
 */
async function observeSavedFilterAdmissionRefusal(label, definition) {
    const fixture = (0, compiler_js_1.compilePlatformFixture)(definition);
    const binding = (0, release_verification_service_js_1.releaseVerificationBinding)(fixture.compiled);
    return (0, postgres_js_1.withEphemeralPostgres)(label, async ({ connection, pool }) => {
        await migrateAndSeed(pool);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 4,
            user: 'north_star_runtime',
        });
        runtimePool.on('error', () => undefined);
        try {
            const context = await trustedContext();
            await pool.query('SELECT platform.set_release_executor_authority($1,$2,true,$2,$3)', [context.tenantId, context.principalId, (0, node_crypto_1.randomUUID)()]);
            const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(runtimePool);
            const revisionId = minted((0, node_crypto_1.randomUUID)());
            const releaseId = minted((0, node_crypto_1.randomUUID)());
            const desiredState = (0, compiler_js_1.platformDefinitionBytes)(fixture.definition);
            const normalizedDefinition = (0, index_js_1.parseNormalizedApplicationPackageJson)(desiredState);
            const definitionDigest = (0, index_js_1.canonicalizeAndHash)(normalizedDefinition);
            await repository.storeAppPackageRevision(context, {
                canonicalizationProfileVersion: index_js_1.CANONICALIZATION_PROFILE_VERSION,
                contentHash: definitionDigest.contentHash,
                createdBy: context.principalId,
                desiredState,
                hashAlgorithm: index_js_1.CONTENT_HASH_ALGORITHM,
                languageVersion: normalizedDefinition.languageVersion,
                normalizationProfileVersion: normalizedDefinition.normalizationProfileVersion,
                parentRevisionId: null,
                provenance: 'firstParty',
                revisionId,
                schemaVersion: normalizedDefinition.schemaVersion,
                tenantId: context.tenantId,
            });
            const staged = await repository.stageTenantReleaseCandidate(context, {
                appPackageRevisionId: revisionId,
                compiledRelease: fixture.compiled,
                createdBy: context.principalId,
                environmentId: context.environmentId,
                releaseId,
                tenantId: context.tenantId,
            });
            const command = {
                appPackageRevisionId: revisionId,
                compiledRelease: fixture.compiled,
                createdBy: context.principalId,
                environmentId: context.environmentId,
                releaseId,
                tenantId: context.tenantId,
                verificationEvidenceId: staged.verificationEvidenceId,
            };
            // Release verification's executor: the verifier-only factory (S1), so
            // its arranged writes are not fenced to the live generation.
            const executor = new SavedFilterVerificationExecutor(saved_filter_executor_js_1.PostgresSavedFilterExecutor.forReleaseVerification(runtimePool, humanActorIssuer(), index_js_2.PLATFORM_IDS));
            const executionError = await capturedFailure(new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool).executeSemanticCandidateWithExecutor(context, {
                compiledRelease: fixture.compiled,
                evidenceId: staged.verificationEvidenceId,
                releaseId,
            }, executor));
            const admissionError = await capturedFailure(repository.registerTenantRelease(context, command));
            const evidence = await pool.query(`SELECT count(*) AS count
           FROM platform.release_verification_evidence
          WHERE tenant_id = $1 AND environment_id = $2`, [context.tenantId, context.environmentId]);
            const admissions = await pool.query(`SELECT count(*) AS count
           FROM platform.tenant_release_admissions
          WHERE tenant_id = $1 AND environment_id = $2`, [context.tenantId, context.environmentId]);
            return Object.freeze({
                admissionCount: Number(admissions.rows[0]?.count),
                admissionErrorCode: requiredErrorCode(admissionError),
                evidenceCount: Number(evidence.rows[0]?.count),
                executionErrorCode: requiredErrorCode(executionError),
                executionErrorMessage: executionError instanceof Error
                    ? executionError.message
                    : String(executionError),
                releaseRoot: fixture.compiled.releaseRoot,
                searchWitnessCount: executor.searchWitnessCount,
                scenarioKinds: Object.freeze(binding.plan.scenarios.map((scenario) => scenario.kind)),
            });
        }
        finally {
            await runtimePool.end();
        }
    });
}
class SavedFilterVerificationExecutor {
    executor;
    searchWitnessCount = 0;
    constructor(executor) {
        this.executor = executor;
    }
    async execute(request) {
        if ('idempotencyKey' in request) {
            if (request.definition.effect.kind !== 'createRecordEffect') {
                return this.executor.execute(request);
            }
            const input = request.input;
            const name = `Verification ${input.recordId}`;
            const created = await this.executor.execute({
                ...request,
                input: {
                    recordId: input.recordId,
                    relations: input.relations,
                    values: {
                        [index_js_2.PLATFORM_IDS.fieldIds.criteria]: (0, index_js_1.canonicalize)({
                            kind: 'booleanPredicate',
                            schemaVersion: request.definition.effect.schemaVersion,
                            value: true,
                        }),
                        [index_js_2.PLATFORM_IDS.fieldIds.name]: name,
                        [index_js_2.PLATFORM_IDS.fieldIds.queryId]: index_js_2.PLATFORM_IDS.queryIds.list,
                    },
                },
            });
            if (this.searchWitnessCount === 0) {
                const payload = request.view.projections.query.payload;
                const definition = payload.queries.find((query) => query.queryId === index_js_2.PLATFORM_IDS.queryIds.search);
                strict_1.default.ok(definition);
                const searched = await this.executor.execute({
                    arguments: { text: name },
                    context: request.context,
                    definition,
                    filterPlans: [],
                    legalEntityReadScope: null,
                    list: null,
                    parameterValues: Object.freeze({}),
                    view: request.view,
                });
                this.searchWitnessCount = searched.records.filter((record) => record.recordId === input.recordId).length;
            }
            return created;
        }
        if (request.definition.queryType === 'get') {
            const arguments_ = request.arguments;
            const recordId = arguments_.recordId;
            if (typeof recordId !== 'string') {
                throw new Error('verification get query is missing its recordId probe');
            }
            return this.executor.execute({
                ...request,
                arguments: { filterId: recordId },
            });
        }
        if (request.definition.queryType === 'list') {
            return this.executor.execute({
                ...request,
                arguments: { queryId: index_js_2.PLATFORM_IDS.queryIds.list },
            });
        }
        return this.executor.execute(request);
    }
    recordNonAccepted(request) {
        return this.executor.recordNonAccepted(request);
    }
}
async function migrateAndSeed(pool) {
    const client = await pool.connect();
    try {
        const loaded = await (0, migrations_js_1.loadMigrations)(migrations);
        const result = await (0, migrations_js_1.runMigrations)(client, loaded);
        strict_1.default.equal(result.applied.length, loaded.length);
        strict_1.default.equal(result.verified.length, loaded.length);
        await client.query('INSERT INTO platform.tenants (id, slug) VALUES ($1,$2)', [savedFilterVerificationScope.tenantId, 'saved-filter-verification']);
        await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
       VALUES ($1,$2,'verification')`, [
            savedFilterVerificationScope.tenantId,
            savedFilterVerificationScope.environmentId,
        ]);
    }
    finally {
        client.release();
    }
}
async function trustedContext() {
    return new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => savedFilterVerificationScope).enter({});
}
function humanActorIssuer() {
    return new trusted_actor_envelope_js_1.TrustedActorEnvelopeIssuer({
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
async function capturedFailure(operation) {
    try {
        await operation;
    }
    catch (error) {
        return error;
    }
    throw new Error('expected operation to fail closed');
}
function requiredErrorCode(error) {
    if (typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        typeof error.code === 'string') {
        return error.code;
    }
    throw error;
}
function minted(value) {
    return value;
}
