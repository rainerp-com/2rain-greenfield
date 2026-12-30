"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.decimalType = exports.textType = exports.approverB = exports.principalB = exports.environmentB = exports.tenantB = exports.approverA = exports.principalA = exports.environmentA = exports.tenantA = exports.migrations = void 0;
exports.withFields = withFields;
exports.withRoleOptions = withRoleOptions;
exports.roleOptionId = roleOptionId;
exports.emptyModuleDefinition = emptyModuleDefinition;
exports.withLineageHarness = withLineageHarness;
exports.withHarness = withHarness;
exports.compile = compile;
exports.stage = stage;
exports.goLive = goLive;
exports.prepareForAttempt = prepareForAttempt;
exports.goLiveThroughAttempt = goLiveThroughAttempt;
exports.recordPreparation = recordPreparation;
exports.prepare = prepare;
exports.expire = expire;
exports.recordSwitched = recordSwitched;
exports.liveThenRolledBack = liveThenRolledBack;
exports.failedForGood = failedForGood;
exports.refusal = refusal;
exports.liveV1 = liveV1;
exports.masterTarget = masterTarget;
exports.columnOf = columnOf;
exports.columnType = columnType;
exports.projectionPayload = projectionPayload;
exports.definitionBytes = definitionBytes;
exports.revisionCommand = revisionCommand;
exports.profileFor = profileFor;
// STORAGE-RETIRE-1/2: the shared harness for retired-generation storage tests:
// one tenant, a materializer, staging, preparation and the approved attempt.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const index_js_3 = require("../../packages/platform-runtime/src/index.js");
const release_approval_service_js_1 = require("../../packages/postgres-provider/src/release-approval-service.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const postgres_js_1 = require("./postgres.js");
const verified_fixture_release_js_1 = require("./verified-fixture-release.js");
exports.migrations = (0, node_path_1.resolve)('db/migrations');
exports.tenantA = 'a1000000-0000-4000-8000-0000000000e1';
exports.environmentA = 'a2000000-0000-4000-8000-0000000000e2';
exports.principalA = 'a3000000-0000-4000-8000-0000000000e3';
exports.approverA = 'a4000000-0000-4000-8000-0000000000e4';
/** Review F1: a second company on the same shared tables. */
exports.tenantB = 'b1000000-0000-4000-8000-0000000000f1';
exports.environmentB = 'b2000000-0000-4000-8000-0000000000f2';
exports.principalB = 'b3000000-0000-4000-8000-0000000000f3';
exports.approverB = 'b4000000-0000-4000-8000-0000000000f4';
const textType = (maximumLength) => ({
    kind: 'textFieldType',
    maximumLength,
    schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
});
exports.textType = textType;
exports.decimalType = {
    kind: 'exactDecimalFieldType',
    precision: 9,
    representation: 'canonicalString',
    scale: 2,
    schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
};
/** `ordinaryModuleV1` plus optional fields on the master record type, as
 *  Customize adds them: the field ID is the label's, so the same label is the
 *  same ID (and the same physical column). */
function withFields(base, fields) {
    const definition = structuredClone(base);
    const first = definition.fields.length;
    for (const [index, field] of fields.entries()) {
        definition.fields.push({
            classification: 'internal',
            collation: 'binary',
            defaultSemantics: field.required === true ? 'none' : 'nullable',
            entity: {
                kind: 'entityReference',
                schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
                targetId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
            },
            fieldId: `${definitions_js_1.FIXTURE_IDS.namespace}:field.master_${field.local}`,
            fieldType: field.type,
            kind: 'fieldDefinition',
            label: field.label,
            orderKey: 100 + first + index,
            presence: field.required === true ? 'required' : 'optional',
            reportable: true,
            schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
            searchable: false,
        });
    }
    return definition;
}
/** The required choice field on the role record type with extra options,
 *  as Customize adds them (option IDs are the labels'). */
function withRoleOptions(base, labels) {
    const definition = structuredClone(base);
    const role = definition.fields.find((field) => field.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.childRole);
    for (const [index, label] of labels.entries()) {
        role.fieldType.options.push({
            kind: 'enumOption',
            label,
            optionId: roleOptionId(label),
            orderKey: 100 + index,
            schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
        });
    }
    return definition;
}
function roleOptionId(label) {
    return `${definitions_js_1.FIXTURE_IDS.namespace}:option.${label.toLowerCase().replaceAll(' ', '_')}`;
}
function emptyModuleDefinition() {
    const definition = (0, definitions_js_1.ordinaryModuleV1)();
    for (const family of [
        'assertions',
        'entities',
        'fields',
        'operations',
        'permissions',
        'queries',
        'relations',
        'stateMachines',
        'storageMappings',
        'surfaces',
    ]) {
        definition[family] = [];
    }
    return definition;
}
/** `withHarness` for a test that installs the first-party application and many
 *  more releases of it: they fill the default 256 MB volume (53100). */
async function withLineageHarness(name, body) {
    await withHarness(name, body, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
async function withHarness(name, body, volume) {
    const withDatabase = (run) => (0, postgres_js_1.withEphemeralPostgres)(name, run, volume);
    await withDatabase(async ({ connection, pool }) => {
        const client = await pool.connect();
        try {
            const loaded = await (0, migrations_js_1.loadMigrations)(exports.migrations);
            await (0, migrations_js_1.runMigrations)(client, loaded);
            for (const [tenant, environment, principal, approver, slug] of [
                [exports.tenantA, exports.environmentA, exports.principalA, exports.approverA, 'retired-a'],
                [exports.tenantB, exports.environmentB, exports.principalB, exports.approverB, 'retired-b'],
            ]) {
                await client.query(`INSERT INTO platform.tenants (id, slug) VALUES ($1,$2)`, [tenant, slug]);
                await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
           VALUES ($1,$2,'production')`, [tenant, environment]);
                await client.query(`SELECT platform.set_release_executor_authority($1,$2,true,$2,$3),
                  platform.set_release_approver_eligibility($1,$4,true,$4,$5)`, [tenant, principal, (0, node_crypto_1.randomUUID)(), approver, (0, node_crypto_1.randomUUID)()]);
            }
        }
        finally {
            client.release();
        }
        const runtime = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_materializer',
        });
        const moduleRuntimePool = new pg_1.default.Pool({
            ...connection,
            max: 1,
            user: 'north_star_module_runtime',
        });
        const moduleWriter = new pg_1.default.Pool({
            ...connection,
            max: 1,
            user: 'north_star_module_runtime',
        });
        materializerPool.on('error', () => undefined);
        moduleRuntimePool.on('error', () => undefined);
        moduleWriter.on('error', () => undefined);
        try {
            const faults = {};
            const materializer = new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, moduleRuntimePool, {
                afterBackfillCheckpointCommitted: () => faults.afterBackfillCheckpointCommitted?.(),
                afterStepCommitted: () => faults.afterStepCommitted?.(),
            });
            const scoped = async (tenantId, environmentId, principalId, approverId) => {
                const entry = new request_context_js_2.AuthenticatedRequestEntryAdapter(async (request) => ({
                    environmentId,
                    principalId: request.headers?.authorization === 'approver'
                        ? approverId
                        : principalId,
                    tenantId,
                }));
                return {
                    admin: pool,
                    approver: await entry.enter({
                        headers: { authorization: 'approver' },
                    }),
                    context: await entry.enter({ headers: { authorization: 'a' } }),
                    faults,
                    materializer,
                    moduleWriter,
                    runtime,
                };
            };
            await body({
                ...(await scoped(exports.tenantA, exports.environmentA, exports.principalA, exports.approverA)),
                otherCompany: await scoped(exports.tenantB, exports.environmentB, exports.principalB, exports.approverB),
            });
        }
        finally {
            await moduleWriter.end();
            await moduleRuntimePool.end();
            await materializerPool.end();
            await runtime.end();
        }
    });
}
function compile(definition, parent) {
    const bytes = definitionBytes(definition);
    const input = {
        dependencies: [],
        expectedActiveRelease: parent ? (0, index_js_2.expectedActiveReleaseFrom)(parent) : null,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: bytes,
        profile: profileFor(bytes),
    };
    const result = (0, index_js_2.compileApplication)(input);
    if (result.status !== 'compiled')
        throw new Error(JSON.stringify(result.diagnostics));
    return result;
}
async function stage(harness, definition, parent) {
    const compiled = compile(definition, parent);
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(harness.runtime);
    const revision = (0, node_crypto_1.randomUUID)();
    const release = (0, node_crypto_1.randomUUID)();
    await repository.storeAppPackageRevision(harness.context, revisionCommand(harness.context, revision, definitionBytes(definition)));
    const staged = await repository.stageTenantReleaseCandidate(harness.context, {
        appPackageRevisionId: revision,
        compiledRelease: compiled,
        createdBy: harness.context.principalId,
        environmentId: harness.context.environmentId,
        releaseId: release,
        tenantId: harness.context.tenantId,
    });
    return {
        compiled,
        definition,
        evidence: staged.verificationEvidenceId,
        release,
        revision,
    };
}
/** Verify, register and point the scope at a staged release. */
async function goLive(harness, staged, verification = new release_verification_service_js_1.PostgresReleaseVerificationService(harness.runtime)) {
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(harness.runtime);
    if (!(await repository.getTenantRelease(harness.context, staged.release))) {
        await verification.executeSemanticCandidateAndPersist(harness.context, {
            compiledRelease: staged.compiled,
            evidenceId: staged.evidence,
            releaseId: staged.release,
        });
        await repository.registerTenantRelease(harness.context, {
            appPackageRevisionId: staged.revision,
            compiledRelease: staged.compiled,
            createdBy: harness.context.principalId,
            environmentId: harness.context.environmentId,
            releaseId: staged.release,
            tenantId: harness.context.tenantId,
            verificationEvidenceId: staged.evidence,
        });
    }
    await (0, verified_fixture_release_js_1.activateFixtureRelease)(harness.admin, harness.runtime, harness.context.tenantId, harness.context.environmentId, staged.release);
}
/** Review F1: the storage of a review staged and not yet recorded as a
 *  preparation (the window between a worker's staging and its row). */
async function prepareForAttempt(harness, staged) {
    const generationId = (0, node_crypto_1.randomUUID)();
    const preparationId = (0, node_crypto_1.randomUUID)();
    const prepared = await harness.materializer.prepare({
        context: harness.context,
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        generationId,
        initiatedBy: harness.context.principalId,
        preparationId,
        targetReleaseId: staged.release,
    });
    return { generationId, preparationId, prepared };
}
/** The real path: prepare, record the preparation, approve it, run the
 *  approved attempt (which runs the in-attempt DDL and verifies the catalog
 *  beside every retired plan), then swap the pointer. */
async function goLiveThroughAttempt(harness, staged, alreadyPrepared, 
/** BATCH-250C: the attempt runs its storage, then the go-live fails
 *  before its swap (the pointer never moves). */
options = {}) {
    const ready = alreadyPrepared ?? (await prepareForAttempt(harness, staged));
    const { generationId, preparationId } = ready;
    if (!options.recorded)
        await recordPreparation(harness, staged, ready);
    const activationAttemptId = (0, node_crypto_1.randomUUID)();
    await new release_approval_service_js_1.PostgresReleaseApprovalService(harness.runtime).createApproval(harness.approver, {
        activationAttemptId,
        approvalId: (0, node_crypto_1.randomUUID)(),
        approvingHumanId: harness.approver.principalId,
        initiatingHumanId: harness.context.principalId,
        issuingActorId: harness.approver.principalId,
        preparationId: preparationId,
        targetReleaseId: staged.release,
    });
    const executed = await harness.materializer.executeApprovedAttempt({
        activationAttemptId,
        context: harness.context,
        coordinatorId: (0, node_crypto_1.randomUUID)(),
        generationId,
    });
    strict_1.default.equal(executed.disposition, 'READY_TO_SWAP');
    if (!options.failBeforeSwap)
        await goLive(harness, staged);
    return { generationId };
}
/** The review's preparation row: from here on the release is a live root,
 *  whether or not anybody ever decides it. */
async function recordPreparation(harness, staged, { generationId, preparationId, prepared }) {
    const pointer = await harness.admin.query(`SELECT fence, pointer_id, release_id FROM platform.active_release_pointers
      WHERE tenant_id = $1 AND environment_id = $2`, [harness.context.tenantId, harness.context.environmentId]);
    const live = pointer.rows[0];
    const receiptId = (0, node_crypto_1.randomUUID)();
    const digest = (label) => (0, node_crypto_1.createHash)('sha256').update(label).digest();
    await (0, request_context_js_1.withTrustedRequestTransaction)(harness.runtime, harness.context, async (client) => {
        await client.query(`INSERT INTO platform.transition_preparation_receipts (
         tenant_id, environment_id, receipt_id, receipt_version,
         source_release_id, source_manifest_root, target_release_id,
         target_manifest_root, transition_scope, storage_domain_id,
         schema_generation, compiler_facts_version, compiler_facts_digest,
         compiler_transition_class, compiler_static_compatibility,
         compiler_exact_pair, executor_evidence_version,
         executor_evidence_digest, executor_applied_state, executor_exact_pair,
         compatibility_policy_version, compatibility_policy_verdict,
         recovery_mode, generation_id, prepared_subset_digest,
         remaining_plan_digest, executor_schema_state, executor_data_state
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,'sharedDatabase','north_star_module',$9,
         $10,$11,'REVERSIBLE','SATISFIED',true,$12,$13,'APPLIED',true,
         $14,'ALLOW','REVERSIBLE',$15,$16,$17,'APPLIED',$18
       )`, [
            harness.context.tenantId,
            harness.context.environmentId,
            receiptId,
            index_js_3.TRANSITION_PREPARATION_RECEIPT_V2_VERSION,
            live.release_id,
            Buffer.from(prepared.sourceManifestRoot),
            staged.release,
            Buffer.from(prepared.targetManifestRoot),
            prepared.generationNumber,
            index_js_3.COMPILER_TRANSITION_FACTS_VERSION,
            digest('compiler-facts'),
            index_js_3.EXECUTOR_APPLIED_STATE_EVIDENCE_V2_VERSION,
            digest('executor-evidence'),
            index_js_3.TRANSITION_COMPATIBILITY_POLICY_V2_VERSION,
            generationId,
            Buffer.from(prepared.preparedSubsetDigest),
            Buffer.from(prepared.remainingPlanDigest),
            prepared.dataState,
        ]);
        await client.query(`INSERT INTO platform.release_activation_preparations (
         tenant_id, environment_id, preparation_id, preparation_version,
         expected_pointer_id, expected_release_id, expected_fence,
         source_manifest_root, target_release_id, target_manifest_root,
         diff_binding_kind, diff_binding_version, release_diff_version,
         release_diff_algorithm_version, canonical_diff_digest,
         transition_plan_digest, compiler_attestation_digest, compiler_version,
         compiler_semantic_profile_version, compiler_output_protocol_version,
         verification_evidence_id, verification_evidence_version,
         verification_evidence_digest, capability_support_version,
         capability_support_digest, capability_support_result, renderer_version,
         view_schema_version, rendered_diff_evidence_digest,
         transition_preparation_receipt_id
       ) VALUES (
         $1,$2,$3,'northstar.release-activation-preparation/v1',$4,$5,$6,$7,$8,$9,
         'RELEASE_DIFF',$10,'northstar.release-diff/v0-experimental',
         'northstar.release-diff-algorithm/v1',$11,$12,$13,$14,$15,$16,$17,
         'northstar.verification-evidence/v1',$18,
         'northstar.capability-support/v1',$19,'SUPPORTED',
         'northstar.release-diff-renderer/v1','northstar.release-diff-view/v1',$20,$21
       )`, [
            harness.context.tenantId,
            harness.context.environmentId,
            preparationId,
            live.pointer_id,
            live.release_id,
            live.fence,
            Buffer.from(prepared.sourceManifestRoot),
            staged.release,
            Buffer.from(prepared.targetManifestRoot),
            index_js_3.RELEASE_DIFF_BINDING_VERSION,
            digest('canonical-diff'),
            Buffer.from(prepared.transitionPlanDigest),
            Buffer.from(staged.compiled.attestation.attestationDigest, 'hex'),
            staged.compiled.bundle.releaseManifest.compilerVersion,
            staged.compiled.bundle.releaseManifest.compilerSemanticProfileVersion,
            staged.compiled.bundle.releaseManifest.outputProtocolVersion,
            staged.evidence,
            digest('verification-evidence'),
            digest('capability-support'),
            digest('rendered-diff'),
            receiptId,
        ]);
    });
}
/** Prepare a staged release's storage: the generation row and its inert DDL
 *  commit together. Nothing else is recorded, so unless the release then goes
 *  live, the generation is exactly what a refused, lapsed or killed review
 *  leaves behind. */
async function prepare(harness, staged) {
    const generationId = (0, node_crypto_1.randomUUID)();
    await harness.materializer.prepare({
        context: harness.context,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        generationId,
        initiatedBy: harness.context.principalId,
        preparationId: (0, node_crypto_1.randomUUID)(),
        targetReleaseId: staged.release,
    });
    return generationId;
}
async function expire(harness, generationId) {
    await harness.admin.query(`UPDATE north_star_internal.module_storage_generations
        SET state = 'EXPIRED' WHERE generation_id = $1`, [generationId]);
}
/** The outcome the activation service records at the switch: a past go-live is
 *  then no live root, as in a deployment. */
async function recordSwitched(harness, generationId) {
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
}
/** ROLLBACK-DRIFT-1: a design goes live, then "Roll back" makes its parent
 *  live again: no storage step runs and nothing is dropped. */
async function liveThenRolledBack(harness, definition, parent) {
    const staged = await stage(harness, definition, parent.compiled);
    const { generationId } = await goLiveThroughAttempt(harness, staged);
    await recordSwitched(harness, generationId);
    await goLive(harness, parent);
    return staged;
}
/** The go-live's outcome is recorded: it failed, nothing was swapped (the
 *  preparation is then no root, 0218), and the worker expires it. */
async function failedForGood(harness, generationId) {
    await harness.admin.query(`INSERT INTO platform.release_activation_attempt_outcomes (
       tenant_id, environment_id, activation_attempt_id, outcome_id,
       outcome_version, outcome_code, pointer_outcome, verification_outcome,
       workflow_disposition, workflow_status, terminal, outcome_digest)
     SELECT approval.tenant_id, approval.environment_id,
            approval.activation_attempt_id, gen_random_uuid(),
            'northstar.release-activation-outcome/v1',
            'DEFINITIVE_BLOCKING_FAILURE', 'NOT_SWAPPED', 'NOT_RUN',
            'CONSUMED', 'FAILED', true, sha256('failed before its swap')
       FROM platform.release_approvals AS approval
       JOIN north_star_internal.module_storage_generations AS generation
         ON generation.preparation_id = approval.preparation_id
      WHERE generation.generation_id = $1`, [generationId]);
    await expire(harness, generationId);
}
async function refusal(promise) {
    try {
        await promise;
    }
    catch (error) {
        if (error instanceof module_storage_materializer_js_1.ModuleStorageMaterializationError)
            return `${error.code}: ${error.message}`;
        throw error;
    }
    return 'ACCEPTED';
}
/** An empty release goes live first (initial activation has no storage
 *  transition), then the module's record types are prepared and go live. */
async function liveV1(harness) {
    const empty = await stage(harness, emptyModuleDefinition(), null);
    await goLive(harness, empty);
    const v1 = await stage(harness, (0, definitions_js_1.ordinaryModuleV1)(), empty.compiled);
    await prepare(harness, v1);
    await goLive(harness, v1);
    return v1;
}
function masterTarget(staged) {
    const target = projectionPayload(staged.compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    return target.entities.find((entity) => entity.entityId === definitions_js_1.FIXTURE_IDS.entityIds.parent);
}
function columnOf(staged, local) {
    return masterTarget(staged).columns.find((column) => column.canonicalFieldId ===
        `${definitions_js_1.FIXTURE_IDS.namespace}:field.master_${local}`).physicalName;
}
async function columnType(harness, table, column) {
    return (await harness.admin.query(`SELECT data_type FROM information_schema.columns
        WHERE table_schema = 'north_star_module'
          AND table_name = $1 AND column_name = $2`, [table, column])).rows[0]?.data_type;
}
function projectionPayload(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId);
    strict_1.default.ok(reference, familyId);
    const manifest = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === reference.artifactRoot);
    strict_1.default.ok(manifest);
    const decoded = JSON.parse(new TextDecoder().decode(manifest.canonicalBytes));
    const chunk = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === decoded.chunks[0].contentHash);
    strict_1.default.ok(chunk);
    return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes));
}
function definitionBytes(definition) {
    return new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(definition)));
}
function revisionCommand(context, revisionId, desiredState) {
    const normalizedDefinition = (0, index_js_1.parseNormalizedApplicationPackageJson)(desiredState);
    const digest = (0, index_js_1.canonicalizeAndHash)(normalizedDefinition);
    return {
        canonicalizationProfileVersion: index_js_1.CANONICALIZATION_PROFILE_VERSION,
        contentHash: digest.contentHash,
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
    };
}
function profileFor(bytes) {
    const declared = JSON.parse(new TextDecoder().decode(bytes));
    return {
        ...index_js_2.MODULE_COMPILER_PROFILE,
        ...(declared.languageVersion === undefined
            ? {}
            : { languageVersion: declared.languageVersion }),
        ...(declared.normalizationProfileVersion === undefined
            ? {}
            : { normalizationProfileVersion: declared.normalizationProfileVersion }),
    };
}
