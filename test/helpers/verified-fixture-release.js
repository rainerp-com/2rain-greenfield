"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.activateInventoryFixture = activateInventoryFixture;
exports.activateFixtureRelease = activateFixtureRelease;
exports.prepareApproval = prepareApproval;
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const fulfillment_capability_executor_js_1 = require("../../packages/postgres-provider/src/fulfillment-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const receivables_capability_executor_js_1 = require("../../packages/postgres-provider/src/receivables-capability-executor.js");
const payables_capability_executor_js_1 = require("../../packages/postgres-provider/src/payables-capability-executor.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/platform-runtime/src/index.js");
const release_activation_service_js_1 = require("../../packages/postgres-provider/src/release-activation-service.js");
const release_approval_service_js_1 = require("../../packages/postgres-provider/src/release-approval-service.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const CAPABILITY_EXECUTOR_FACTORIES = Object.freeze([
    inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
    receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
    receiving_capability_executor_js_1.SUPPLIER_RETURN_CAPABILITY_EXECUTOR_FACTORY,
    fulfillment_capability_executor_js_1.FULFILLMENT_CAPABILITY_EXECUTOR_FACTORY,
    receivables_capability_executor_js_1.RECEIVABLES_CAPABILITY_EXECUTOR_FACTORY,
    payables_capability_executor_js_1.PAYABLES_CAPABILITY_EXECUTOR_FACTORY,
]);
// Verification runs the release's declared scenarios before the fixture
// issues a genuine approval and activates the admitted artifacts.
async function activateInventoryFixture(admin, runtime, context, releaseId, compiledRelease) {
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(runtime);
    if (!(await repository.getTenantRelease(context, releaseId))) {
        const result = await admin.query(`SELECT app_package_revision_id, verification_evidence_id FROM platform.tenant_releases
        WHERE tenant_id=$1 AND environment_id=$2 AND release_id=$3`, [context.tenantId, context.environmentId, releaseId]);
        const row = result.rows[0];
        strict_1.default.ok(row);
        await new release_verification_service_js_1.PostgresReleaseVerificationService(runtime, inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS, CAPABILITY_EXECUTOR_FACTORIES).executeSemanticCandidateAndPersist(context, {
            releaseId,
            compiledRelease,
            evidenceId: row.verification_evidence_id,
        });
        await repository.registerTenantRelease(context, {
            releaseId,
            compiledRelease,
            appPackageRevisionId: row.app_package_revision_id,
            verificationEvidenceId: row.verification_evidence_id,
            tenantId: context.tenantId,
            environmentId: context.environmentId,
            createdBy: context.principalId,
        });
    }
    await activateFixtureRelease(admin, runtime, context.tenantId, context.environmentId, releaseId);
}
async function activateFixtureRelease(admin, runtime, tenantId, environmentId, releaseId) {
    const principalId = (0, node_crypto_1.randomUUID)();
    const approver = await (0, composed_application_runtime_js_1.trustedContext)({
        tenantId,
        environmentId,
        principalId,
    });
    const system = await (0, composed_application_runtime_js_1.trustedContext)({
        tenantId,
        environmentId,
        principalId: index_js_1.SYSTEM_EXECUTION_PRINCIPAL.principalId,
    });
    await admin.query('SELECT platform.set_release_approver_eligibility($1,$2,true,$2,$3)', [tenantId, principalId, (0, node_crypto_1.randomUUID)()]);
    await admin.query(`SELECT platform.set_release_executor_authority($1,$2,true,$3,$4)
      WHERE (SELECT authorized FROM platform.release_executor_authority_events
              WHERE tenant_id=$1 AND principal_id=$2 ORDER BY policy_version DESC LIMIT 1)
            IS DISTINCT FROM true`, [tenantId, system.principalId, principalId, (0, node_crypto_1.randomUUID)()]);
    const attempt = await prepareApproval(runtime, approver, approver, {
        releaseId,
    });
    const result = await new release_activation_service_js_1.PostgresReleaseActivationService(runtime).activate(system, attempt);
    strict_1.default.equal(result.status, 'SWAPPED_VERIFIED');
    strict_1.default.equal(result.releaseId, releaseId);
}
async function prepareApproval(pool, approverContext, preparationContext, target) {
    const current = await (0, composed_application_runtime_js_1.readPointer)(pool, preparationContext);
    const preparationId = minted((0, node_crypto_1.randomUUID)());
    const receiptId = minted((0, node_crypto_1.randomUUID)());
    const release = await (0, request_context_js_1.withTrustedRequestTransaction)(pool, preparationContext, async (client) => {
        const result = await client.query(`SELECT content_hash, compiler_attestation_digest, compiler_version,
              compiler_semantic_profile_version, output_protocol_version, verification_evidence_id
           FROM platform.tenant_releases
          WHERE tenant_id = $1 AND environment_id = $2 AND release_id = $3`, [
            preparationContext.tenantId,
            preparationContext.environmentId,
            target.releaseId,
        ]);
        strict_1.default.ok(result.rows[0]);
        return result.rows[0];
    });
    const targetRoot = Buffer.from(release.content_hash, 'hex');
    const sourceRoot = current.releaseId === null
        ? null
        : await releaseRoot(pool, preparationContext, current.releaseId);
    await (0, request_context_js_1.withTrustedRequestTransaction)(pool, preparationContext, async (client) => {
        await client.query(`INSERT INTO platform.transition_preparation_receipts (
           tenant_id, environment_id, receipt_id, receipt_version,
           source_release_id, source_manifest_root,
           target_release_id, target_manifest_root,
           transition_scope, storage_domain_id, schema_generation,
           compiler_facts_version, compiler_facts_digest,
           compiler_transition_class, compiler_static_compatibility,
           compiler_exact_pair, executor_evidence_version,
           executor_evidence_digest, executor_applied_state,
           executor_exact_pair, compatibility_policy_version,
           compatibility_policy_verdict, recovery_mode
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8,
           'tenantLocal', 'tenant-primary-storage', $9,
           $10, $11, 'NO_STORAGE_TRANSITION', 'SATISFIED', true,
           $12, $13, 'NOT_REQUIRED', true, $14, 'ALLOW',
           'NO_STORAGE_RECOVERY_REQUIRED'
         )`, [
            preparationContext.tenantId,
            preparationContext.environmentId,
            receiptId,
            index_js_1.TRANSITION_PREPARATION_RECEIPT_VERSION,
            current.releaseId,
            sourceRoot,
            target.releaseId,
            targetRoot,
            current.fence,
            index_js_1.COMPILER_TRANSITION_FACTS_VERSION,
            digest('compiler-facts', current.pointerId, target.releaseId),
            index_js_1.EXECUTOR_APPLIED_STATE_EVIDENCE_VERSION,
            digest('executor-evidence', current.pointerId, target.releaseId),
            index_js_1.TRANSITION_COMPATIBILITY_POLICY_VERSION,
        ]);
        const initial = current.releaseId === null;
        await client.query(`INSERT INTO platform.release_activation_preparations (
           tenant_id, environment_id, preparation_id, preparation_version,
           expected_pointer_id, expected_release_id, expected_fence,
           source_manifest_root, target_release_id, target_manifest_root,
           diff_binding_kind, diff_binding_version, release_diff_version,
           release_diff_algorithm_version, canonical_diff_digest,
           transition_plan_digest, compiler_attestation_digest,
           compiler_version, compiler_semantic_profile_version,
           compiler_output_protocol_version, verification_evidence_id,
           verification_evidence_version, verification_evidence_digest,
           capability_support_version, capability_support_digest,
           capability_support_result, renderer_version, view_schema_version,
           rendered_diff_evidence_digest, transition_preparation_receipt_id
         ) VALUES (
           $1, $2, $3, 'northstar.release-activation-preparation/v1',
           $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NULL,
           $15, $16, $17, $18, $19, 'northstar.verification-evidence/v1',
           $20, 'northstar.capability-support/v1', $21, 'SUPPORTED',
           'northstar.release-diff-renderer/v1',
           'northstar.release-diff-view/v1', $22, $23
         )`, [
            preparationContext.tenantId,
            preparationContext.environmentId,
            preparationId,
            current.pointerId,
            current.releaseId,
            current.fence,
            sourceRoot,
            target.releaseId,
            targetRoot,
            initial ? 'INITIAL_ACTIVATION' : 'RELEASE_DIFF',
            initial
                ? index_js_1.INITIAL_ACTIVATION_BINDING_VERSION
                : index_js_1.RELEASE_DIFF_BINDING_VERSION,
            initial ? null : 'northstar.release-diff/v0-experimental',
            initial ? null : 'northstar.release-diff-algorithm/v1',
            digest('canonical-diff', current.pointerId, target.releaseId),
            Buffer.from(release.compiler_attestation_digest, 'hex'),
            release.compiler_version,
            release.compiler_semantic_profile_version,
            release.output_protocol_version,
            release.verification_evidence_id,
            digest('verification-evidence', release.verification_evidence_id),
            digest('capability-support', target.releaseId),
            digest('rendered-diff', current.pointerId, target.releaseId),
            receiptId,
        ]);
    });
    const command = {
        activationAttemptId: minted((0, node_crypto_1.randomUUID)()),
        approvalId: minted((0, node_crypto_1.randomUUID)()),
        approvingHumanId: approverContext.principalId,
        initiatingHumanId: approverContext.principalId,
        issuingActorId: approverContext.principalId,
        preparationId,
        targetReleaseId: target.releaseId,
    };
    const created = await new release_approval_service_js_1.PostgresReleaseApprovalService(pool).createApproval(approverContext, command);
    return {
        activationAttemptId: created.attempt.activationAttemptId,
        targetReleaseId: created.approval.targetReleaseId,
    };
}
async function releaseRoot(pool, context, releaseId) {
    return (0, request_context_js_1.withTrustedRequestTransaction)(pool, context, async (client) => {
        const result = await client.query('SELECT content_hash FROM platform.tenant_releases WHERE release_id = $1', [releaseId]);
        strict_1.default.ok(result.rows[0]);
        return Buffer.from(result.rows[0].content_hash, 'hex');
    });
}
function digest(...parts) {
    return (0, node_crypto_1.createHash)('sha256').update(parts.join('\0')).digest();
}
function minted(value) {
    return value;
}
