"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RETIRED_PURCHASE_ORDER_IDS = exports.installedRelationId = exports.companyColumnFieldId = exports.companyColumnEntityId = exports.rollbackFieldId = exports.execFileAsync = exports.fullReplaySchemaSnapshotPath = exports.migrationsDirectory = exports.compileScriptPath = exports.authoredArtifactPath = exports.compiledArtifactPath = void 0;
exports.writeAcknowledgementBeside = writeAcknowledgementBeside;
exports.relationInstallBase = relationInstallBase;
exports.appendRelationSuccessor = appendRelationSuccessor;
exports.copyRelationFixtureRow = copyRelationFixtureRow;
exports.assertEmptyRollbackSelectorFailsClosed = assertEmptyRollbackSelectorFailsClosed;
exports.activePointerSnapshot = activePointerSnapshot;
exports.totalApprovalCount = totalApprovalCount;
exports.assertRealProductDefinition = assertRealProductDefinition;
exports.assertApprovalEnforcementAndApprovedActivation = assertApprovalEnforcementAndApprovedActivation;
exports.assertApprovalRequiredForAdvancement = assertApprovalRequiredForAdvancement;
exports.assertReleaseServicesRejectNonExactReversePairs = assertReleaseServicesRejectNonExactReversePairs;
exports.releaseTarget = releaseTarget;
exports.releaseTargetForRoot = releaseTargetForRoot;
exports.approvalCountForPair = approvalCountForPair;
exports.assertReverseRefusal = assertReverseRefusal;
exports.prepareAndApproveCandidate = prepareAndApproveCandidate;
exports.currentApproverPrincipal = currentApproverPrincipal;
exports.setApproverEligibility = setApproverEligibility;
exports.assertAttemptTargetsCandidate = assertAttemptTargetsCandidate;
exports.persistedRevisionId = persistedRevisionId;
exports.activeReleaseId = activeReleaseId;
exports.digest = digest;
exports.assertRegisteredQueryLatencyIsGraded = assertRegisteredQueryLatencyIsGraded;
exports.assertComposedRuntimeGradesByDuration = assertComposedRuntimeGradesByDuration;
exports.gradedInvocationCount = gradedInvocationCount;
exports.listParty = listParty;
exports.createParty = createParty;
exports.assertCurrentAuthorizationVertical = assertCurrentAuthorizationVertical;
exports.assertFailClosedIdentitySeam = assertFailClosedIdentitySeam;
exports.invokeInventoryTransactionCreate = invokeInventoryTransactionCreate;
exports.deniedInvocationCount = deniedInvocationCount;
exports.assertSingleQueryDenial = assertSingleQueryDenial;
exports.businessRecordCount = businessRecordCount;
exports.partyRowSnapshot = partyRowSnapshot;
exports.assertRowRetainsPriorValues = assertRowRetainsPriorValues;
exports.partyFieldColumn = partyFieldColumn;
exports.partySearchKeyColumns = partySearchKeyColumns;
exports.storageTarget = storageTarget;
exports.projectionPayload = projectionPayload;
exports.assertApprovedActivationRecorded = assertApprovedActivationRecorded;
exports.assertApprovedReverseActivationRecorded = assertApprovedReverseActivationRecorded;
exports.assertMaterializedReversibleForwardTransition = assertMaterializedReversibleForwardTransition;
exports.assertNoReverseApprovalRecorded = assertNoReverseApprovalRecorded;
exports.setLatestForwardTransitionRecoveryMode = setLatestForwardTransitionRecoveryMode;
exports.assertMaterializerSeedingIsNarrowlyScoped = assertMaterializerSeedingIsNarrowlyScoped;
exports.satisfiableInsert = satisfiableInsert;
exports.defaultLiteral = defaultLiteral;
exports.setTrustedScope = setTrustedScope;
exports.assertRefusedByRowLevelSecurity = assertRefusedByRowLevelSecurity;
exports.assertExactSwapTriggerEnabled = assertExactSwapTriggerEnabled;
exports.assertDurableProductEvidence = assertDurableProductEvidence;
exports.assertBoundedFreshTenantInstallEvidence = assertBoundedFreshTenantInstallEvidence;
exports.assertFreshInstallLineageEvidence = assertFreshInstallLineageEvidence;
exports.assertFreshTenantEvidenceAuthorityRejectsMalformedClosure = assertFreshTenantEvidenceAuthorityRejectsMalformedClosure;
exports.assertBoundedInstallMatchesFullReplaySchema = assertBoundedInstallMatchesFullReplaySchema;
exports.companyColumnTarget = companyColumnTarget;
exports.assertColumnUpdateGranted = assertColumnUpdateGranted;
exports.assertSyntheticReplayConvergesOnRecordedHeadSchema = assertSyntheticReplayConvergesOnRecordedHeadSchema;
exports.reopenServingRuntime = reopenServingRuntime;
exports.syntheticSourceChangingLineage = syntheticSourceChangingLineage;
exports.throughProfileSiblingHead = throughProfileSiblingHead;
exports.assertConstrainedDomainVerificationCompleted = assertConstrainedDomainVerificationCompleted;
exports.assertPurchaseOrderParentGuard = assertPurchaseOrderParentGuard;
exports.assertEntityOwnedCreateInput = assertEntityOwnedCreateInput;
exports.waitForLegalEntityMasterLockWaiters = waitForLegalEntityMasterLockWaiters;
exports.assertInventoryPostingCapabilityRoute = assertInventoryPostingCapabilityRoute;
exports.assertInventoryPostingAuthorizationBoundaries = assertInventoryPostingAuthorizationBoundaries;
exports.requiredStorageEntity = requiredStorageEntity;
exports.requiredStorageColumn = requiredStorageColumn;
exports.quoteSqlIdentifier = quoteSqlIdentifier;
exports.assertVerificationFieldOriginCreates = assertVerificationFieldOriginCreates;
exports.assertExactPartitionEvidence = assertExactPartitionEvidence;
exports.equalNormalizedDefinition = equalNormalizedDefinition;
exports.assertStockHoldVerificationCoverage = assertStockHoldVerificationCoverage;
exports.assertCatalogExtrasVerificationCoverage = assertCatalogExtrasVerificationCoverage;
exports.assertPriceListVerificationCoverage = assertPriceListVerificationCoverage;
exports.assertIndependentConstructibilityPartition = assertIndependentConstructibilityPartition;
exports.createRuntime = createRuntime;
exports.connectionUrl = connectionUrl;
exports.compileCandidateEnvelope = compileCandidateEnvelope;
exports.appendSameProfileSuccessor = appendSameProfileSuccessor;
exports.appendCompanyColumnSuccessor = appendCompanyColumnSuccessor;
exports.compileMismatchedEnvelope = compileMismatchedEnvelope;
exports.normalizedDefinitionVersion = normalizedDefinitionVersion;
exports.compileSuccessor = compileSuccessor;
exports.serializedRelease = serializedRelease;
exports.profileForNormalizedBytes = profileForNormalizedBytes;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_util_1 = require("node:util");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const index_js_1 = require("../../packages/observability/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const index_js_3 = require("../../packages/compiler/src/index.js");
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
const design_in_use_js_1 = require("./design-in-use.js");
const definition_js_1 = require("../../packages/domain/src/catalog/definition.js");
const index_js_4 = require("../../packages/platform-runtime/src/index.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const release_activation_service_js_1 = require("../../packages/postgres-provider/src/release-activation-service.js");
const release_approval_service_js_1 = require("../../packages/postgres-provider/src/release-approval-service.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const release_reverse_transition_policy_js_1 = require("../../packages/postgres-provider/src/release-reverse-transition-policy.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const postgres_trust_service_js_1 = require("../../packages/postgres-provider/src/trust/postgres-trust-service.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const index_js_5 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
exports.compiledArtifactPath = (0, node_path_1.resolve)('apps/web/release/app.compiled');
exports.authoredArtifactPath = (0, node_path_1.resolve)('apps/web/release/app.authored.json');
exports.compileScriptPath = (0, node_path_1.resolve)('apps/web/scripts/compile-app-release.ts');
async function writeAcknowledgementBeside(authoredPath, definition) {
    const authored = definition;
    await Promise.all([
        (0, promises_1.writeFile)((0, node_path_1.resolve)((0, node_path_1.dirname)(authoredPath), unbound_permission_acknowledgement_js_1.UNBOUND_PERMISSION_ACKNOWLEDGEMENT_FILE), JSON.stringify({
            header: [
                'test workspace: every declared permission is evaluator-bound',
            ],
            packages: { [authored.package.packageId]: [] },
            schemaVersion: unbound_permission_acknowledgement_js_1.UNBOUND_PERMISSION_ACKNOWLEDGEMENT_VERSION,
        })),
        (0, promises_1.writeFile)((0, node_path_1.resolve)((0, node_path_1.dirname)(authoredPath), unbound_permission_acknowledgement_js_1.CURRENT_POLICY_BINDINGS_FILE), JSON.stringify({
            packages: {
                [authored.package.packageId]: authored.permissions.map((permission) => ({
                    action: permission.action,
                    permissionId: permission.permissionId,
                    resource: permission.resource.targetId,
                })),
            },
            schemaVersion: unbound_permission_acknowledgement_js_1.CURRENT_POLICY_BINDINGS_VERSION,
        })),
    ]);
}
exports.migrationsDirectory = (0, node_path_1.resolve)('db/migrations');
exports.fullReplaySchemaSnapshotPath = (0, node_path_1.resolve)('test/postgres/fresh-tenant-full-replay-schema.snapshot.json');
exports.execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
exports.rollbackFieldId = 'northstar.app:field.party_rollback_note';
exports.companyColumnEntityId = 'northstar.app:entity.purchase_order';
exports.companyColumnFieldId = 'northstar.app:field.purchase_order_rebaseline_note';
exports.installedRelationId = 'northstar.app:relation.purchase_order_line_installed_reference';
/** The purchase order of the frozen design (`use-orders-design`), by name. */
exports.RETIRED_PURCHASE_ORDER_IDS = Object.freeze({
    entityIds: Object.freeze({
        purchaseOrderLine: 'northstar.app:entity.purchase_order_line',
    }),
    fieldIds: Object.freeze({
        currency: 'northstar.app:field.purchase_order_currency',
        expectedDate: 'northstar.app:field.purchase_order_expected_date',
        itemId: 'northstar.app:field.purchase_order_line_item_id',
        lineNumber: 'northstar.app:field.purchase_order_line_line_number',
        notes: 'northstar.app:field.purchase_order_notes',
        orderDate: 'northstar.app:field.purchase_order_order_date',
        orderedQuantity: 'northstar.app:field.purchase_order_line_ordered_quantity',
        supplierPartyId: 'northstar.app:field.purchase_order_supplier_party_id',
        unitPrice: 'northstar.app:field.purchase_order_line_unit_price',
    }),
    createOperationId: 'northstar.app:operation.purchase_order_create',
    updateOperationId: 'northstar.app:operation.purchase_order_update',
    releaseOperationId: 'northstar.app:operation.purchase_order_release',
    lineCreateOperationId: 'northstar.app:operation.purchase_order_line_create',
    lineUpdateOperationId: 'northstar.app:operation.purchase_order_line_update',
    lineRelationId: 'northstar.app:relation.purchase_order_line_order',
});
function relationInstallBase(compiledApplication) {
    const previous = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
    const bytes = previous.application.normalizedDefinitionBytes;
    // Isolate this transition from unrelated historical installs. The fixture
    // still releases the base, persists rows, then upgrades the same tenant.
    // No checked-in application release or lineage is changed.
    const initial = (0, index_js_3.compileApplication)({
        dependencies: [],
        expectedActiveRelease: (0, index_js_3.expectedActiveReleaseFrom)(previous.bootstrap.compiled),
        kind: 'compilerInput',
        limits: { ...index_js_3.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: bytes,
        profile: profileForNormalizedBytes(bytes),
    });
    strict_1.default.equal(initial.status, 'compiled');
    return {
        applications: [serializedRelease(bytes, initial)],
        bootstrap: serializedRelease(previous.bootstrap.normalizedDefinitionBytes, previous.bootstrap.compiled),
        schemaVersion: 'northstar.web:compiled-application-release/v2',
    };
}
function appendRelationSuccessor(compiledApplication) {
    const previous = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
    const definition = structuredClone((0, design_in_use_js_1.composedApplicationDefinition)());
    strict_1.default.equal((0, index_js_2.canonicalize)((0, index_js_2.normalizeApplicationPackage)(definition)), new TextDecoder().decode(previous.application.normalizedDefinitionBytes), 'the synthetic relation successor starts from the exact recorded head definition');
    const original = definition.relations.find((relation) => relation.relationId === exports.RETIRED_PURCHASE_ORDER_IDS.lineRelationId);
    strict_1.default.ok(original);
    definition.relations.push({
        ...structuredClone(original),
        relationId: exports.installedRelationId,
        required: false,
        ownership: 'reference',
        orderKey: 999,
    });
    definition.package.version = '1.0.99';
    const bytes = new TextEncoder().encode((0, index_js_2.canonicalize)((0, index_js_2.normalizeApplicationPackage)(definition)));
    const successor = compileSuccessor(previous.application.compiled, bytes);
    return {
        applications: [
            ...previous.applications.map((release) => serializedRelease(release.normalizedDefinitionBytes, release.compiled)),
            serializedRelease(bytes, successor),
        ],
        bootstrap: serializedRelease(previous.bootstrap.normalizedDefinitionBytes, previous.bootstrap.compiled),
        schemaVersion: 'northstar.web:compiled-application-release/v2',
    };
}
async function copyRelationFixtureRow(pool, table, recordId, overrides) {
    const columns = await pool.query(`SELECT attname FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated = '' ORDER BY attnum`, [`north_star_module.${quoteSqlIdentifier(table)}`]);
    const names = columns.rows
        .map((column) => quoteSqlIdentifier(column.attname))
        .join(', ');
    await pool.query(`INSERT INTO north_star_module.${quoteSqlIdentifier(table)} (${names})
    SELECT ${columns.rows.map((column) => `copied.${quoteSqlIdentifier(column.attname)}`).join(', ')}
    FROM north_star_module.${quoteSqlIdentifier(table)} original,
      LATERAL jsonb_populate_record(NULL::north_star_module.${quoteSqlIdentifier(table)}, to_jsonb(original) || $1::jsonb) copied
    WHERE original.record_id = $2`, [JSON.stringify(overrides), recordId]);
}
async function assertEmptyRollbackSelectorFailsClosed(runtime, databaseUrl, adminPool) {
    const pointerBefore = await activePointerSnapshot(adminPool, runtime);
    const approvalCountBefore = await totalApprovalCount(adminPool, runtime);
    let unexpectedlyStarted;
    try {
        await strict_1.default.rejects(async () => {
            unexpectedlyStarted = await (0, composition_root_js_1.startComposedApplication)({
                databaseUrl,
                host: '127.0.0.1',
                port: 0,
                rollbackReleaseRoot: '',
                tenantSlug: 'advancing-tenant',
            });
        }, (error) => {
            strict_1.default.ok(error instanceof release_reverse_transition_policy_js_1.ReleaseReverseTransitionRefusal);
            strict_1.default.equal(error.code, 'ROLLBACK_TARGET_NOT_IMMEDIATE_PREDECESSOR');
            return true;
        });
    }
    finally {
        await unexpectedlyStarted?.close();
    }
    strict_1.default.deepEqual(await activePointerSnapshot(adminPool, runtime), pointerBefore, 'an explicitly empty rollback selector leaves the persisted pointer unchanged');
    strict_1.default.equal(await totalApprovalCount(adminPool, runtime), approvalCountBefore, 'an explicitly empty rollback selector creates no approval');
}
async function activePointerSnapshot(pool, runtime) {
    const result = await pool.query(`SELECT fence::text AS fence, release_id
       FROM platform.active_release_pointers
      WHERE tenant_id = $1 AND environment_id = $2`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    const row = result.rows[0];
    strict_1.default.ok(row);
    return Object.freeze({ fence: row.fence, releaseId: row.release_id });
}
async function totalApprovalCount(pool, runtime) {
    const result = await pool.query(`SELECT count(*)::text AS count
       FROM platform.release_approvals
      WHERE tenant_id = $1 AND environment_id = $2`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    return Number(result.rows[0]?.count ?? '0');
}
async function assertRealProductDefinition(runtime) {
    await runtime.entry.run({ headers: { authorization: 'local' } }, (view) => {
        const surfaces = view.projections.surface.payload.surfaces.map((surface) => surface.surfaceId);
        // The shared lists, stock, price lists, books, approvals and the two
        // launchers. The built-in orders' 54 pages went with BUILT-IN-OUT-1.
        strict_1.default.equal(surfaces.length, 69);
        strict_1.default.ok(surfaces.includes('northstar.app:surface.location_detail_preview'));
        strict_1.default.ok(surfaces.includes('northstar.app:surface.item_alias_list'));
        strict_1.default.ok(surfaces.includes('northstar.app:surface.inventory_warehouse'));
        strict_1.default.ok(surfaces.includes('northstar.app:surface.inventory_value_list'));
        strict_1.default.ok(surfaces.includes('northstar.app:surface.price_list_list'));
        strict_1.default.ok(surfaces.includes('northstar.app:surface.item_stock_list'));
        strict_1.default.ok(surfaces.includes('northstar.app:surface.item_buying_list'));
        strict_1.default.ok(surfaces.includes(builder_js_1.APPLICATION_IDS.party.listSurfaceId));
        strict_1.default.ok(surfaces.includes(builder_js_1.APPLICATION_IDS.catalog.listSurfaceId));
        strict_1.default.ok(surfaces.includes(builder_js_1.APPLICATION_IDS.location.listSurfaceId));
        for (const holdSurfaceId of [
            'northstar.app:surface.reservation_list',
            'northstar.app:surface.reservation_detail',
            'northstar.app:surface.reservation_form',
            'northstar.app:surface.reservation_balance_list',
            'northstar.app:surface.reservation_balance_detail',
        ]) {
            strict_1.default.ok(surfaces.includes(holdSurfaceId), `the composed product mounts ${holdSurfaceId}`);
        }
        strict_1.default.equal(surfaces.includes('northstar.app:surface.reservation_balance_form'), false);
        // Inventory only reaches a mounted runtime once its emitted-but-
        // unarrangeable verification scenarios are recorded as derivations.
        for (const inventorySurfaceId of [
            'northstar.app:surface.inventory_movement_list',
            'northstar.app:surface.posted_stock_balance_list',
            'northstar.app:surface.inventory_on_hand_lookup',
            'northstar.app:surface.inventory_period_lock_list',
            'northstar.app:surface.inventory_transaction_list',
            'northstar.app:surface.legal_entity_list',
            'northstar.app:surface.stock_count_list',
        ]) {
            strict_1.default.ok(surfaces.includes(inventorySurfaceId), `the composed product mounts ${inventorySurfaceId}`);
        }
    });
}
async function assertApprovalEnforcementAndApprovedActivation(runtime, compiledApplication, connection, adminPool) {
    const runtimePool = new pg_1.default.Pool({
        ...connection,
        max: 2,
        user: 'north_star_runtime',
    });
    runtimePool.on('error', () => undefined);
    try {
        const context = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => runtime.identity).enter({});
        const revision = await adminPool.query(`SELECT app_package_revision_id AS revision_id
         FROM platform.tenant_releases
        WHERE release_id = $1`, [runtime.activeReleaseId]);
        const revisionId = revision.rows[0]?.revision_id;
        strict_1.default.ok(revisionId);
        const candidateReleaseId = (0, node_crypto_1.randomUUID)();
        const application = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application;
        const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(runtimePool);
        const staged = await repository.stageTenantReleaseCandidate(context, {
            appPackageRevisionId: revisionId,
            compiledRelease: application.compiled,
            createdBy: context.principalId,
            environmentId: context.environmentId,
            releaseId: candidateReleaseId,
            tenantId: context.tenantId,
        });
        await new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool, inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS, [
            inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.SUPPLIER_RETURN_CAPABILITY_EXECUTOR_FACTORY,
        ]).executeSemanticCandidateAndPersist(context, {
            compiledRelease: application.compiled,
            evidenceId: staged.verificationEvidenceId,
            releaseId: candidateReleaseId,
        });
        await repository.registerTenantRelease(context, {
            appPackageRevisionId: revisionId,
            compiledRelease: application.compiled,
            createdBy: context.principalId,
            environmentId: context.environmentId,
            releaseId: candidateReleaseId,
            tenantId: context.tenantId,
            verificationEvidenceId: staged.verificationEvidenceId,
        });
        const approverPrincipalId = await currentApproverPrincipal(adminPool, context.tenantId);
        const approverContext = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
            environmentId: context.environmentId,
            principalId: approverPrincipalId,
            tenantId: context.tenantId,
        })).enter({});
        const target = {
            compiled: application.compiled,
            evidenceId: staged.verificationEvidenceId,
            releaseId: candidateReleaseId,
        };
        const rejectedAttemptId = await prepareAndApproveCandidate(runtimePool, context, approverContext, target);
        await assertAttemptTargetsCandidate(adminPool, rejectedAttemptId, candidateReleaseId);
        await assertExactSwapTriggerEnabled(adminPool);
        const systemContext = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
            environmentId: runtime.identity.environmentId,
            principalId: index_js_4.SYSTEM_EXECUTION_PRINCIPAL.principalId,
            tenantId: runtime.identity.tenantId,
        })).enter({});
        const activation = new release_activation_service_js_1.PostgresReleaseActivationService(runtimePool);
        await setApproverEligibility(adminPool, context.tenantId, approverPrincipalId, false);
        const rejected = await activation.activate(systemContext, {
            activationAttemptId: rejectedAttemptId,
        });
        strict_1.default.equal(rejected.decisiveOutcomeCode, 'APPROVER_REVOCATION');
        strict_1.default.equal(rejected.status, 'NO_SWAP_TERMINAL');
        strict_1.default.equal(rejected.releaseId, null);
        strict_1.default.equal(await activeReleaseId(adminPool, runtime.identity), runtime.activeReleaseId);
        await assertExactSwapTriggerEnabled(adminPool);
        await setApproverEligibility(adminPool, context.tenantId, approverPrincipalId, true);
        const approvedAttemptId = await prepareAndApproveCandidate(runtimePool, context, approverContext, target);
        strict_1.default.notEqual(approvedAttemptId, rejectedAttemptId);
        await assertAttemptTargetsCandidate(adminPool, approvedAttemptId, candidateReleaseId);
        await assertExactSwapTriggerEnabled(adminPool);
        const activated = await activation.activate(systemContext, {
            activationAttemptId: approvedAttemptId,
        });
        strict_1.default.equal(activated.decisiveOutcomeCode, 'SWAPPED');
        strict_1.default.equal(activated.status, 'SWAPPED_VERIFIED');
        strict_1.default.equal(activated.releaseId, candidateReleaseId);
        strict_1.default.equal(await activeReleaseId(adminPool, runtime.identity), candidateReleaseId);
        await assertExactSwapTriggerEnabled(adminPool);
    }
    finally {
        await runtimePool.end();
    }
}
async function assertApprovalRequiredForAdvancement(runtime, compiledApplication, connection, adminPool) {
    const runtimePool = new pg_1.default.Pool({
        ...connection,
        max: 2,
        user: 'north_star_runtime',
    });
    runtimePool.on('error', () => undefined);
    try {
        const context = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => runtime.identity).enter({});
        const application = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application;
        const candidate = await adminPool.query(`SELECT app_package_revision_id, release_id, verification_evidence_id
         FROM platform.tenant_releases
        WHERE tenant_id = $1
          AND environment_id = $2
          AND content_hash = $3`, [
            context.tenantId,
            context.environmentId,
            application.compiled.releaseRoot,
        ]);
        const target = candidate.rows[0];
        strict_1.default.ok(target, 'the trigger-negative startup staged the real candidate');
        const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(runtimePool);
        if (!(await repository.getTenantRelease(context, target.release_id))) {
            await new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool, inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS, [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.SUPPLIER_RETURN_CAPABILITY_EXECUTOR_FACTORY,
            ]).executeSemanticCandidateAndPersist(context, {
                compiledRelease: application.compiled,
                evidenceId: target.verification_evidence_id,
                releaseId: target.release_id,
            });
            await repository.registerTenantRelease(context, {
                appPackageRevisionId: target.app_package_revision_id,
                compiledRelease: application.compiled,
                createdBy: context.principalId,
                environmentId: context.environmentId,
                releaseId: target.release_id,
                tenantId: context.tenantId,
                verificationEvidenceId: target.verification_evidence_id,
            });
        }
        const approverPrincipalId = await currentApproverPrincipal(adminPool, context.tenantId);
        const approverContext = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
            environmentId: context.environmentId,
            principalId: approverPrincipalId,
            tenantId: context.tenantId,
        })).enter({});
        const rejectedAttemptId = await prepareAndApproveCandidate(runtimePool, context, approverContext, {
            compiled: application.compiled,
            evidenceId: target.verification_evidence_id,
            releaseId: target.release_id,
        });
        await assertAttemptTargetsCandidate(adminPool, rejectedAttemptId, target.release_id);
        await setApproverEligibility(adminPool, context.tenantId, approverPrincipalId, false);
        const systemContext = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
            environmentId: context.environmentId,
            principalId: index_js_4.SYSTEM_EXECUTION_PRINCIPAL.principalId,
            tenantId: context.tenantId,
        })).enter({});
        const rejected = await new release_activation_service_js_1.PostgresReleaseActivationService(runtimePool).activate(systemContext, {
            activationAttemptId: rejectedAttemptId,
        });
        strict_1.default.equal(rejected.decisiveOutcomeCode, 'APPROVER_REVOCATION');
        strict_1.default.equal(rejected.status, 'NO_SWAP_TERMINAL');
        strict_1.default.equal(rejected.releaseId, null);
        await assertExactSwapTriggerEnabled(adminPool);
        await setApproverEligibility(adminPool, context.tenantId, approverPrincipalId, true);
    }
    finally {
        await runtimePool.end();
    }
}
async function assertReleaseServicesRejectNonExactReversePairs(runtime, previousCompiledApplication, connection, adminPool, sourceReleaseId, immediateTargetReleaseId) {
    const runtimePool = new pg_1.default.Pool({
        ...connection,
        max: 2,
        user: 'north_star_runtime',
    });
    runtimePool.on('error', () => undefined);
    try {
        const context = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => runtime.identity).enter({});
        const approverPrincipalId = await currentApproverPrincipal(adminPool, context.tenantId);
        const approverContext = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
            environmentId: context.environmentId,
            principalId: approverPrincipalId,
            tenantId: context.tenantId,
        })).enter({});
        const systemContext = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
            environmentId: context.environmentId,
            principalId: index_js_4.SYSTEM_EXECUTION_PRINCIPAL.principalId,
            tenantId: context.tenantId,
        })).enter({});
        const previous = (0, composed_application_runtime_js_1.parseCompiledApplication)(previousCompiledApplication);
        const immediateTarget = await releaseTarget(adminPool, context, immediateTargetReleaseId, previous.application.compiled);
        const bootstrapRelease = await releaseTargetForRoot(adminPool, context, previous.bootstrap.compiled.releaseRoot, previous.bootstrap.compiled);
        const skippedApprovalCount = await approvalCountForPair(adminPool, context, sourceReleaseId, bootstrapRelease.releaseId);
        await strict_1.default.rejects(prepareAndApproveCandidate(runtimePool, context, approverContext, bootstrapRelease), (error) => assertReverseRefusal(error, 'RELEASE_TRANSITION_NOT_EXACT_LINEAGE_EDGE'));
        strict_1.default.equal(await approvalCountForPair(adminPool, context, sourceReleaseId, bootstrapRelease.releaseId), skippedApprovalCount, 'approval refuses a skipped B-to-bootstrap lineage edge before writing an approval');
        const outsideReleaseId = (0, node_crypto_1.randomUUID)();
        const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(runtimePool);
        const staged = await repository.stageTenantReleaseCandidate(context, {
            appPackageRevisionId: immediateTarget.revisionId,
            compiledRelease: immediateTarget.compiled,
            createdBy: context.principalId,
            environmentId: context.environmentId,
            releaseId: outsideReleaseId,
            tenantId: context.tenantId,
        });
        await new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool, inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS, [
            inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.SUPPLIER_RETURN_CAPABILITY_EXECUTOR_FACTORY,
        ]).executeSemanticCandidateAndPersist(context, {
            compiledRelease: immediateTarget.compiled,
            evidenceId: staged.verificationEvidenceId,
            releaseId: outsideReleaseId,
        });
        await repository.registerTenantRelease(context, {
            appPackageRevisionId: immediateTarget.revisionId,
            compiledRelease: immediateTarget.compiled,
            createdBy: context.principalId,
            environmentId: context.environmentId,
            releaseId: outsideReleaseId,
            tenantId: context.tenantId,
            verificationEvidenceId: staged.verificationEvidenceId,
        });
        const outsideTarget = {
            compiled: immediateTarget.compiled,
            evidenceId: staged.verificationEvidenceId,
            releaseId: outsideReleaseId,
            revisionId: immediateTarget.revisionId,
        };
        await strict_1.default.rejects(prepareAndApproveCandidate(runtimePool, context, approverContext, outsideTarget), (error) => assertReverseRefusal(error, 'ROLLBACK_FORWARD_ACTIVATION_NOT_VERIFIED'));
        strict_1.default.equal(await approvalCountForPair(adminPool, context, sourceReleaseId, outsideReleaseId), 0, 'approval refuses an admitted release identity outside the activated lineage');
        const activationAttemptId = await prepareAndApproveCandidate(runtimePool, context, approverContext, immediateTarget);
        const sourceRevision = await adminPool.query(`SELECT revision.revision_id, revision.parent_revision_id
         FROM platform.tenant_releases AS release
         JOIN platform.app_package_revisions AS revision
           ON revision.tenant_id = release.tenant_id
          AND revision.revision_id = release.app_package_revision_id
        WHERE release.tenant_id = $1
          AND release.environment_id = $2
          AND release.release_id = $3`, [context.tenantId, context.environmentId, sourceReleaseId]);
        const sourceRevisionRow = sourceRevision.rows[0];
        strict_1.default.ok(sourceRevisionRow);
        strict_1.default.equal(sourceRevisionRow.parent_revision_id, immediateTarget.revisionId, 'the activation control starts from the real immediate reverse edge');
        const skippedAncestorRevisionId = (0, node_crypto_1.randomUUID)();
        const insertedAncestor = await adminPool.query(`INSERT INTO platform.app_package_revisions (
         tenant_id, revision_id, parent_revision_id, schema_version,
         language_version, normalization_profile_version,
         canonicalization_profile_version, hash_algorithm, content_hash,
         desired_state, provenance, created_by
       )
       SELECT tenant_id, $3, revision_id, schema_version, language_version,
              normalization_profile_version,
              canonicalization_profile_version, hash_algorithm, content_hash,
              desired_state, provenance, $4
         FROM platform.app_package_revisions
        WHERE tenant_id = $1 AND revision_id = $2`, [
            context.tenantId,
            immediateTarget.revisionId,
            skippedAncestorRevisionId,
            context.principalId,
        ]);
        strict_1.default.equal(insertedAncestor.rowCount, 1);
        await adminPool.query(`ALTER TABLE platform.app_package_revisions
         DISABLE RULE app_package_revisions_reject_update`);
        try {
            const changed = await adminPool.query(`UPDATE platform.app_package_revisions
            SET parent_revision_id = $3
          WHERE tenant_id = $1 AND revision_id = $2`, [
                context.tenantId,
                sourceRevisionRow.revision_id,
                skippedAncestorRevisionId,
            ]);
            strict_1.default.equal(changed.rowCount, 1);
            await strict_1.default.rejects(new release_activation_service_js_1.PostgresReleaseActivationService(runtimePool).activate(systemContext, { activationAttemptId }), (error) => assertReverseRefusal(error, 'RELEASE_TRANSITION_NOT_EXACT_LINEAGE_EDGE'));
        }
        finally {
            await adminPool.query(`UPDATE platform.app_package_revisions
            SET parent_revision_id = $3
          WHERE tenant_id = $1 AND revision_id = $2`, [
                context.tenantId,
                sourceRevisionRow.revision_id,
                immediateTarget.revisionId,
            ]);
            await adminPool.query(`ALTER TABLE platform.app_package_revisions
           ENABLE RULE app_package_revisions_reject_update`);
        }
        const immutableRule = await adminPool.query(`SELECT ev_enabled AS enabled
         FROM pg_catalog.pg_rewrite
        WHERE ev_class = 'platform.app_package_revisions'::regclass
          AND rulename = 'app_package_revisions_reject_update'`);
        strict_1.default.equal(immutableRule.rows[0]?.enabled, 'O', 'the immutable revision update rule is restored after the activation control');
        strict_1.default.equal(await activeReleaseId(adminPool, runtime.identity), sourceReleaseId, 'activation refuses the no-longer-exact pair before swapping the pointer');
        const outcome = await adminPool.query(`SELECT count(*)::text AS count
         FROM platform.release_activation_attempt_outcomes
        WHERE activation_attempt_id = $1`, [activationAttemptId]);
        strict_1.default.equal(outcome.rows[0]?.count, '0', 'the activation boundary refuses before recording a decisive outcome');
    }
    finally {
        await runtimePool.end();
    }
}
async function releaseTarget(pool, context, releaseId, compiled) {
    const result = await pool.query(`SELECT app_package_revision_id, release_id, verification_evidence_id
       FROM platform.tenant_releases
      WHERE tenant_id = $1
        AND environment_id = $2
        AND release_id = $3`, [context.tenantId, context.environmentId, releaseId]);
    const row = result.rows[0];
    strict_1.default.ok(row);
    return {
        compiled,
        evidenceId: row.verification_evidence_id,
        releaseId: row.release_id,
        revisionId: row.app_package_revision_id,
    };
}
async function releaseTargetForRoot(pool, context, releaseRoot, compiled) {
    const result = await pool.query(`SELECT release_id
       FROM platform.tenant_releases
      WHERE tenant_id = $1
        AND environment_id = $2
        AND content_hash = $3
      ORDER BY created_at, release_id
      LIMIT 1`, [context.tenantId, context.environmentId, releaseRoot]);
    const releaseId = result.rows[0]?.release_id;
    strict_1.default.ok(releaseId);
    return releaseTarget(pool, context, releaseId, compiled);
}
async function approvalCountForPair(pool, context, sourceReleaseId, targetReleaseId) {
    const result = await pool.query(`SELECT count(*)::text AS count
       FROM platform.release_approvals
      WHERE tenant_id = $1
        AND environment_id = $2
        AND expected_release_id = $3
        AND target_release_id = $4`, [context.tenantId, context.environmentId, sourceReleaseId, targetReleaseId]);
    return Number(result.rows[0]?.count ?? '0');
}
function assertReverseRefusal(error, code) {
    strict_1.default.ok(error instanceof release_reverse_transition_policy_js_1.ReleaseReverseTransitionRefusal);
    strict_1.default.equal(error.code, code);
    return true;
}
async function prepareAndApproveCandidate(pool, context, approverContext, target) {
    const pointer = await (0, request_context_js_1.withTrustedRequestTransaction)(pool, context, async (client) => {
        const result = await client.query(`SELECT pointer.pointer_id,
                pointer.release_id,
                pointer.fence,
                release.content_hash
           FROM platform.active_release_pointers AS pointer
           JOIN platform.tenant_releases AS release
             ON release.tenant_id = pointer.tenant_id
            AND release.environment_id = pointer.environment_id
            AND release.release_id = pointer.release_id
          WHERE pointer.tenant_id = $1 AND pointer.environment_id = $2`, [context.tenantId, context.environmentId]);
        const row = result.rows[0];
        strict_1.default.ok(row);
        return row;
    });
    const preparationId = (0, node_crypto_1.randomUUID)();
    const receiptId = (0, node_crypto_1.randomUUID)();
    const sourceRoot = Buffer.from(pointer.content_hash, 'hex');
    const targetRoot = Buffer.from(target.compiled.releaseRoot, 'hex');
    await (0, request_context_js_1.withTrustedRequestTransaction)(pool, context, async (client) => {
        const evidence = await client.query(`SELECT evidence_version, result_set_digest
         FROM (
           SELECT evidence_version, result_set_digest
             FROM platform.release_verification_evidence
            WHERE verification_evidence_id = $1
           UNION ALL
           SELECT evidence_version, evidence_digest AS result_set_digest
             FROM platform.fresh_tenant_intermediate_release_admissions
            WHERE release_evidence_id = $1
              AND NOT EXISTS (
                SELECT 1
                  FROM platform.release_verification_evidence
                 WHERE verification_evidence_id = $1
              )
         ) AS release_evidence`, [target.evidenceId]);
        const verified = evidence.rows.length === 1 ? evidence.rows[0] : undefined;
        strict_1.default.ok(verified);
        await client.query(`INSERT INTO platform.transition_preparation_receipts (
         tenant_id, environment_id, receipt_id, receipt_version,
         source_release_id, source_manifest_root, target_release_id,
         target_manifest_root, transition_scope, storage_domain_id,
         schema_generation, compiler_facts_version, compiler_facts_digest,
         compiler_transition_class, compiler_static_compatibility,
         compiler_exact_pair, executor_evidence_version,
         executor_evidence_digest, executor_applied_state, executor_exact_pair,
         compatibility_policy_version, compatibility_policy_verdict,
         recovery_mode
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,'tenantLocal','tenant-primary-storage',$9,
         $10,$11,'NO_STORAGE_TRANSITION','SATISFIED',true,$12,$13,
         'NOT_REQUIRED',true,$14,'ALLOW','NO_STORAGE_RECOVERY_REQUIRED'
       )`, [
            context.tenantId,
            context.environmentId,
            receiptId,
            index_js_4.TRANSITION_PREPARATION_RECEIPT_VERSION,
            pointer.release_id,
            sourceRoot,
            target.releaseId,
            targetRoot,
            pointer.fence,
            index_js_4.COMPILER_TRANSITION_FACTS_VERSION,
            digest('candidate-compiler-facts', target.releaseId),
            index_js_4.EXECUTOR_APPLIED_STATE_EVIDENCE_VERSION,
            digest('candidate-executor-evidence', target.releaseId),
            index_js_4.TRANSITION_COMPATIBILITY_POLICY_VERSION,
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
         $1,$2,$3,'northstar.release-activation-preparation/v1',$4,$5,$6,$7,$8,
         $9,'RELEASE_DIFF',$10,'northstar.release-diff/v0-experimental',
         'northstar.release-diff-algorithm/v1',$11,NULL,$12,$13,$14,$15,$16,
         $17,$18,
         'northstar.capability-support/v1',$19,'SUPPORTED',
         'northstar.release-diff-renderer/v1','northstar.release-diff-view/v1',
         $20,$21
       )`, [
            context.tenantId,
            context.environmentId,
            preparationId,
            pointer.pointer_id,
            pointer.release_id,
            pointer.fence,
            sourceRoot,
            target.releaseId,
            targetRoot,
            index_js_4.RELEASE_DIFF_BINDING_VERSION,
            digest('candidate-canonical-diff', target.releaseId),
            Buffer.from(target.compiled.attestation.attestationDigest, 'hex'),
            target.compiled.bundle.releaseManifest.compilerVersion,
            target.compiled.bundle.releaseManifest.compilerSemanticProfileVersion,
            target.compiled.bundle.releaseManifest.outputProtocolVersion,
            target.evidenceId,
            verified.evidence_version,
            Buffer.from(verified.result_set_digest, 'hex'),
            digest('candidate-capability-support', target.releaseId),
            digest('candidate-rendered-diff', target.releaseId),
            receiptId,
        ]);
    });
    const activationAttemptId = (0, node_crypto_1.randomUUID)();
    const created = await new release_approval_service_js_1.PostgresReleaseApprovalService(pool).createApproval(approverContext, {
        activationAttemptId,
        approvalId: (0, node_crypto_1.randomUUID)(),
        approvingHumanId: approverContext.principalId,
        initiatingHumanId: context.principalId,
        issuingActorId: approverContext.principalId,
        preparationId,
        targetReleaseId: target.releaseId,
    });
    strict_1.default.equal(created.approval.targetReleaseId, target.releaseId);
    return created.attempt.activationAttemptId;
}
async function currentApproverPrincipal(pool, tenantId) {
    const result = await pool.query(`SELECT principal_id
       FROM (
         SELECT DISTINCT ON (principal_id) principal_id, eligible
           FROM platform.release_approver_eligibility_events
          WHERE tenant_id = $1
          ORDER BY principal_id, policy_version DESC
       ) AS current_approver
      WHERE eligible
      ORDER BY principal_id
      LIMIT 1`, [tenantId]);
    const principalId = result.rows[0]?.principal_id;
    strict_1.default.ok(principalId);
    return principalId;
}
async function setApproverEligibility(pool, tenantId, principalId, eligible) {
    await pool.query('SELECT platform.set_release_approver_eligibility($1,$2,$3,$4,$5)', [tenantId, principalId, eligible, (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()]);
}
async function assertAttemptTargetsCandidate(pool, activationAttemptId, candidateReleaseId) {
    const result = await pool.query(`SELECT attempt.activation_attempt_id, approval.target_release_id
       FROM platform.release_activation_attempts AS attempt
       JOIN platform.release_approvals AS approval
         ON approval.tenant_id = attempt.tenant_id
        AND approval.environment_id = attempt.environment_id
        AND approval.approval_id = attempt.approval_id
        AND approval.activation_attempt_id = attempt.activation_attempt_id
      WHERE attempt.activation_attempt_id = $1`, [activationAttemptId]);
    strict_1.default.deepEqual(result.rows[0], {
        activation_attempt_id: activationAttemptId,
        target_release_id: candidateReleaseId,
    });
}
async function persistedRevisionId(pool, identity, releaseRoot) {
    const result = await pool.query(`SELECT app_package_revision_id
       FROM platform.tenant_releases
      WHERE tenant_id = $1 AND environment_id = $2 AND content_hash = $3`, [identity.tenantId, identity.environmentId, releaseRoot]);
    // Exactly one, asserted rather than assumed. This query has no ORDER BY,
    // while production resolves a release root with `ORDER BY created_at LIMIT 1`
    // -- so under a duplicate-root state `rows[0]` could silently observe a
    // different release than production would, and the comparison built on it
    // would be meaningless while still passing.
    strict_1.default.equal(result.rows.length, 1, `expected exactly one persisted tenant release for ${releaseRoot}, found ${String(result.rows.length)}`);
    const revisionId = result.rows[0]?.app_package_revision_id;
    strict_1.default.ok(revisionId, `no persisted tenant release for ${releaseRoot}`);
    return revisionId;
}
async function activeReleaseId(pool, identity) {
    const result = await pool.query(`SELECT release_id
       FROM platform.active_release_pointers
      WHERE tenant_id = $1 AND environment_id = $2`, [identity.tenantId, identity.environmentId]);
    const releaseId = result.rows[0]?.release_id;
    strict_1.default.ok(releaseId);
    return releaseId;
}
function digest(label, ...values) {
    const hash = (0, node_crypto_1.createHash)('sha256').update('northstar.composed-application-review-control/v1\0');
    hash.update(label);
    for (const value of values)
        hash.update('\0').update(value);
    return hash.digest();
}
async function assertRegisteredQueryLatencyIsGraded(runtime, context) {
    const invocations = 20;
    const before = gradedInvocationCount(runtime.metrics.snapshot());
    const startedAt = (0, index_js_1.monotonicMilliseconds)();
    for (let ordinal = 0; ordinal < invocations; ordinal += 1) {
        await listParty(runtime);
    }
    const elapsedMilliseconds = (0, index_js_1.monotonicMilliseconds)() - startedAt;
    const snapshot = runtime.metrics.snapshot();
    strict_1.default.equal(gradedInvocationCount(snapshot) - before, invocations, 'every real registered-query invocation is graded into exactly one band');
    strict_1.default.deepEqual(snapshot.queryLatencyRejections, [], 'the composed monotonic source produced no sample the recorder had to refuse');
    for (const [key] of snapshot.queryLatency) {
        const band = key.split('|').at(-1) ?? '';
        strict_1.default.ok(index_js_1.FEEDBACK_LADDER_BANDS.includes(band), `${band} is not an ADR-0032 §1 band`);
    }
    context.diagnostic(`REGISTERED_QUERY_LADDER_OBSERVATION ${JSON.stringify({
        bands: snapshot.queryLatency,
        invocations,
        meanMilliseconds: elapsedMilliseconds / invocations,
        totalMilliseconds: elapsedMilliseconds,
    })}`);
}
async function assertComposedRuntimeGradesByDuration(compiledApplication, databaseUrl) {
    const readings = [0, 399.5, 1_000, 1_400.5];
    let read = 0;
    const runtime = await createRuntime(compiledApplication, databaseUrl, 'composed-tenant-a', undefined, undefined, () => {
        const next = readings[read];
        strict_1.default.notEqual(next, undefined, 'the composed clock was over-read');
        read += 1;
        return next;
    });
    try {
        await listParty(runtime);
        await listParty(runtime);
        strict_1.default.equal(read, readings.length, 'two clock reads per invocation');
        strict_1.default.deepEqual(runtime.metrics.snapshot().queryLatency, [
            ['answered|100ms_400ms', 1],
            ['answered|400ms_1s', 1],
        ], 'identical composed reads land in different bands because the clock moved');
    }
    finally {
        await runtime.close();
    }
}
function gradedInvocationCount(snapshot) {
    return snapshot.queryLatency.reduce((total, [, count]) => total + count, 0);
}
function listParty(runtime) {
    return runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.queryGateway.invoke(view, {
        arguments: {
            includeArchived: false,
            list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 100,
                relationLabels: [],
                schemaVersion: index_js_5.SHARED_LIST_QUERY_VERSION,
                search: '',
                sort: [],
            },
        },
        queryId: builder_js_1.APPLICATION_IDS.party.listQueryId,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    }));
}
function createParty(runtime, recordId, number) {
    return runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: {
            recordId,
            values: {
                [builder_js_1.APPLICATION_IDS.party.fieldIds.contactSummary]: 'upgrade@example.test',
                [builder_js_1.APPLICATION_IDS.party.fieldIds.name]: 'Upgrade-safe Party',
                [builder_js_1.APPLICATION_IDS.party.fieldIds.number]: number,
            },
        },
        operationId: builder_js_1.APPLICATION_IDS.party.createOperationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
}
async function assertCurrentAuthorizationVertical(pool, runtime, compiledApplication, connection) {
    strict_1.default.equal(runtime.identityMode, 'LOCAL_DEMO');
    const scope = [runtime.identity.tenantId, runtime.identity.environmentId];
    const role = await pool.query(`SELECT role_id
       FROM platform.current_policy_roles
      WHERE tenant_id = $1 AND environment_id = $2
        AND role_key = 'local-demo-full-release'`, scope);
    const roleId = role.rows[0]?.role_id;
    strict_1.default.ok(roleId);
    const membership = await pool.query(`SELECT membership_id
       FROM platform.current_policy_memberships
      WHERE tenant_id = $1 AND environment_id = $2
        AND principal_id = $3 AND role_id = $4`, [...scope, runtime.identity.principalId, roleId]);
    const membershipId = membership.rows[0]?.membership_id;
    strict_1.default.ok(membershipId);
    const deniedBefore = await deniedInvocationCount(pool, runtime);
    const allowedRecordId = (0, node_crypto_1.randomUUID)();
    const partyCreatePermission = 'northstar.app:permission.party_create';
    const partyReadPermission = 'northstar.app:permission.party_read';
    const inventoryScopeParameter = 'northstar.app:parameter.inventory_transaction_list_legal_entity_scope';
    const inventoryList = (selectedEntityId) => runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.queryGateway.invoke(view, {
        arguments: {
            [inventoryScopeParameter]: selectedEntityId,
            includeArchived: false,
            list: {
                cursor: null,
                matchMode: 'substring',
                pageSize: 10,
                relationLabels: [],
                schemaVersion: index_js_5.SHARED_LIST_QUERY_VERSION,
                search: '',
                sort: [],
            },
        },
        queryId: 'northstar.app:query.inventory_transaction_list',
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    }));
    const currentPolicyPool = new pg_1.default.Pool({
        ...connection,
        max: 2,
        user: 'north_star_runtime',
    });
    currentPolicyPool.on('error', () => undefined);
    const currentPolicy = new current_policy_js_1.PostgresCurrentPolicyGateway(currentPolicyPool, (0, current_policy_js_1.currentPolicyBindingsFromPermissions)((0, design_in_use_js_1.composedApplicationDefinition)().permissions));
    const restorePolicy = async () => {
        await pool.query(`UPDATE platform.current_policy_permission_grants
          SET revoked_at = NULL
        WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3`, [...scope, roleId]);
        await pool.query(`UPDATE platform.current_policy_memberships
          SET legal_entity_id = NULL, revoked_at = NULL
        WHERE tenant_id = $1 AND environment_id = $2 AND membership_id = $3`, [...scope, membershipId]);
    };
    const setGrant = (permissionId, revoked) => pool.query(`UPDATE platform.current_policy_permission_grants
          SET revoked_at = CASE WHEN $5::boolean THEN clock_timestamp() ELSE NULL END
        WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3
          AND permission_id = $4`, [...scope, roleId, permissionId, revoked]);
    const invokePartyOnView = (view, recordId, number) => runtime.operationGateway.invoke(view, {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: {
            recordId,
            values: {
                [builder_js_1.APPLICATION_IDS.party.fieldIds.contactSummary]: 'authorization@example.test',
                [builder_js_1.APPLICATION_IDS.party.fieldIds.name]: 'Authorization Party',
                [builder_js_1.APPLICATION_IDS.party.fieldIds.number]: number,
            },
        },
        operationId: builder_js_1.APPLICATION_IDS.party.createOperationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'UI'));
    try {
        // The same request view keeps its release pin while the live grant changes.
        const revokedRecordId = (0, node_crypto_1.randomUUID)();
        await runtime.entry.run({ headers: { authorization: 'local' } }, async (view) => {
            const allowed = await invokePartyOnView(view, allowedRecordId, `AUTH-ALLOW-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`);
            strict_1.default.equal(allowed.outcome, 'succeeded');
            await setGrant(partyCreatePermission, true);
            await strict_1.default.rejects(invokePartyOnView(view, revokedRecordId, 'AUTH-REVOKED'), (error) => error instanceof semantic_operation_gateway_js_1.SemanticOperationPolicyDeniedError, 'revocation must apply to an already-issued, release-pinned view');
        });
        strict_1.default.equal(await businessRecordCount(pool, runtime, compiledApplication, revokedRecordId), 0, 'the denied write left business data unchanged');
        // A read-only role retains reads while every application mutation is denied.
        await setGrant(partyCreatePermission, false);
        await pool.query(`UPDATE platform.current_policy_permission_grants
          SET revoked_at = clock_timestamp()
        WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3
          AND permission_id LIKE 'northstar.app:permission.%'
          AND permission_id NOT LIKE '%\\_read' ESCAPE '\\'`, [...scope, roleId]);
        await listParty(runtime);
        await strict_1.default.rejects(createParty(runtime, (0, node_crypto_1.randomUUID)(), 'AUTH-READ-ONLY'), (error) => error instanceof semantic_operation_gateway_js_1.SemanticOperationPolicyDeniedError);
        await restorePolicy();
        // A relation label has its target query authorized independently.
        await setGrant(partyReadPermission, true);
        await strict_1.default.rejects(runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.queryGateway.invoke(view, {
            arguments: {
                includeArchived: false,
                list: {
                    cursor: null,
                    matchMode: 'substring',
                    pageSize: 10,
                    relationLabels: [
                        {
                            fieldId: builder_js_1.APPLICATION_IDS.party.fieldIds.name,
                            queryId: builder_js_1.APPLICATION_IDS.party.listQueryId,
                            relationId: 'northstar.app:relation.party_role_party',
                        },
                    ],
                    schemaVersion: index_js_5.SHARED_LIST_QUERY_VERSION,
                    search: '',
                    sort: [],
                },
            },
            queryId: 'northstar.app:query.party_role_list',
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        })), (error) => error instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        await setGrant(partyReadPermission, false);
        // Scope issuance and revalidation are live permission checks of their own.
        // Each denial is translated at the query boundary and recorded once before
        // the provider can execute.
        const legalEntityId = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
        await setGrant(request_runtime_view_js_1.LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID, true);
        const issuanceDeniedBefore = await deniedInvocationCount(pool, runtime);
        await strict_1.default.rejects(inventoryList(legalEntityId), (error) => error instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        await assertSingleQueryDenial(pool, runtime, issuanceDeniedBefore, 'northstar.app:query.inventory_transaction_list');
        await setGrant(request_runtime_view_js_1.LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID, false);
        await runtime.entry.run({ headers: { authorization: 'local' } }, async (view) => {
            const issuedScope = await (0, request_runtime_view_js_1.issueLegalEntityReadScope)(currentPolicy, view, [legalEntityId]);
            await setGrant(request_runtime_view_js_1.LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID, true);
            const revalidationDeniedBefore = await deniedInvocationCount(pool, runtime);
            await strict_1.default.rejects(runtime.queryGateway.invoke(view, {
                arguments: {
                    includeArchived: false,
                    list: {
                        cursor: null,
                        matchMode: 'substring',
                        pageSize: 10,
                        relationLabels: [],
                        schemaVersion: index_js_5.SHARED_LIST_QUERY_VERSION,
                        search: '',
                        sort: [],
                    },
                },
                queryId: builder_js_1.APPLICATION_IDS.party.listQueryId,
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            }, { legalEntityReadScope: issuedScope }), (error) => error instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
            await assertSingleQueryDenial(pool, runtime, revalidationDeniedBefore, builder_js_1.APPLICATION_IDS.party.listQueryId);
        });
        await setGrant(request_runtime_view_js_1.LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID, false);
        // A scoped membership may use its entity and cannot widen it through a
        // query operand or an operation input.
        const foreignLegalEntityId = (0, node_crypto_1.randomUUID)();
        await pool.query(`UPDATE platform.current_policy_memberships
          SET legal_entity_id = $4
        WHERE tenant_id = $1 AND environment_id = $2 AND membership_id = $3`, [...scope, membershipId, legalEntityId]);
        await inventoryList(legalEntityId);
        await strict_1.default.rejects(inventoryList(foreignLegalEntityId), (error) => error instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        const scopedWriteRecordId = (0, node_crypto_1.randomUUID)();
        await strict_1.default.rejects(invokeInventoryTransactionCreate(runtime, scopedWriteRecordId, foreignLegalEntityId), (error) => error instanceof semantic_operation_gateway_js_1.SemanticOperationPolicyDeniedError);
        strict_1.default.equal(await businessRecordCount(pool, runtime, compiledApplication, scopedWriteRecordId, 'northstar.app:entity.inventory_transaction'), 0);
        await strict_1.default.rejects(inventoryList('caller-supplied-invalid-entity'), (error) => error instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        await restorePolicy();
        // Revoking membership denies at the boundary even though all grants remain.
        await pool.query(`UPDATE platform.current_policy_memberships
          SET revoked_at = clock_timestamp()
        WHERE tenant_id = $1 AND environment_id = $2 AND membership_id = $3`, [...scope, membershipId]);
        await strict_1.default.rejects(listParty(runtime), (error) => error instanceof semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
        await restorePolicy();
        for (const header of [
            'x-tenant-id',
            'x-environment-id',
            'x-principal-id',
            'x-legal-entity-id',
        ]) {
            await strict_1.default.rejects(runtime.entry.run({ headers: { authorization: 'local', [header]: (0, node_crypto_1.randomUUID)() } }, async () => undefined), `${header} must not widen the sealed identity`);
        }
        const deniedAfter = await deniedInvocationCount(pool, runtime);
        strict_1.default.ok(deniedAfter - deniedBefore >= 7, 'every denied query and operation must record trust evidence');
        const evidence = await pool.query(`SELECT metadata, policy_decision, policy_inputs
         FROM platform.trust_action_invocations
        WHERE tenant_id = $1 AND environment_id = $2 AND outcome = 'DENIED'
        ORDER BY recorded_at DESC
        LIMIT 7`, scope);
        strict_1.default.ok(evidence.rows.length >= 7, 'recorded denial evidence must remain queryable through the trust store');
        strict_1.default.ok(evidence.rows.every((row) => row.policy_decision === 'DENY'));
        strict_1.default.ok(evidence.rows.every((row) => !JSON.stringify([row.metadata, row.policy_inputs]).includes('authorization@example.test')), 'denial evidence must not persist business inputs or credentials');
    }
    finally {
        await restorePolicy();
        await currentPolicyPool.end();
        if ((await businessRecordCount(pool, runtime, compiledApplication, allowedRecordId)) === 1) {
            const archiveOperationId = 'northstar.app:operation.party_archive';
            const archiveInput = { expectedRevision: 1, recordId: allowedRecordId };
            await runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
                confirmationGrant: runtime.operationMediation.issueConfirmationGrant(view, archiveOperationId, archiveInput),
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                input: archiveInput,
                operationId: archiveOperationId,
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            }, runtime.operationMediation.issueInvocation(view, 'UI')));
        }
    }
}
async function assertFailClosedIdentitySeam(compiledApplication, databaseUrl, tenantSlug) {
    const runtime = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
        capabilityOperationExecutorFactories: [
            inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.SUPPLIER_RETURN_CAPABILITY_EXECUTOR_FACTORY,
        ],
        compiledApplication,
        databaseUrl,
        inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
        migrationsDirectory: exports.migrationsDirectory,
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        tenantSlug,
    });
    try {
        strict_1.default.equal(runtime.identityMode, 'FAIL_CLOSED');
        await strict_1.default.rejects(runtime.entry.run({ headers: { authorization: 'unverified' } }, () => Promise.resolve('must-not-run')), /authenticated request identity is required/u);
    }
    finally {
        await runtime.close();
    }
}
function invokeInventoryTransactionCreate(runtime, recordId, legalEntityId) {
    return runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: {
            legalEntityId,
            recordId,
            relations: {},
            values: {
                'northstar.app:field.inventory_transaction_actor_id': 'auth-test',
                'northstar.app:field.inventory_transaction_effective_at': '2026-09-04T12:00:00.000Z',
                'northstar.app:field.inventory_transaction_recorded_at': '2026-09-04T12:00:00.000Z',
                'northstar.app:field.inventory_transaction_source_id': 'auth-test',
                'northstar.app:field.inventory_transaction_source_type': 'test',
                'northstar.app:field.inventory_transaction_state': 'northstar.app:option.inventory_transaction_state_draft',
                'northstar.app:field.inventory_transaction_type': 'northstar.app:option.inventory_transaction_type_adjustment',
            },
        },
        operationId: 'northstar.app:operation.inventory_transaction_create',
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
}
async function deniedInvocationCount(pool, runtime) {
    const result = await pool.query(`SELECT count(*)::text AS count
       FROM platform.trust_action_invocations
      WHERE tenant_id = $1 AND environment_id = $2 AND outcome = 'DENIED'`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    return Number(result.rows[0]?.count ?? '0');
}
async function assertSingleQueryDenial(pool, runtime, before, queryId) {
    strict_1.default.equal(await deniedInvocationCount(pool, runtime), before + 1);
    const result = await pool.query(`SELECT action_id, failure_code, metadata, policy_inputs, policy_version
       FROM platform.trust_action_invocations
      WHERE tenant_id = $1 AND environment_id = $2 AND outcome = 'DENIED'
      ORDER BY recorded_at DESC, invocation_id DESC
      LIMIT 1`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    strict_1.default.equal(result.rows[0]?.action_id, queryId);
    strict_1.default.equal(result.rows[0]?.failure_code, 'SEMANTIC_QUERY_POLICY_DENIED');
    const epoch = await pool.query(`SELECT policy_version::text AS policy_version
       FROM platform.current_policy_epochs
      WHERE tenant_id = $1 AND environment_id = $2`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    strict_1.default.equal(result.rows[0]?.policy_version, `northstar.current-policy/${epoch.rows[0]?.policy_version ?? '0'}`);
    const recorded = JSON.stringify([
        result.rows[0]?.metadata,
        result.rows[0]?.policy_inputs,
    ]);
    strict_1.default.doesNotMatch(recorded, /authorization|legalEntityId|Bearer/iu);
}
async function businessRecordCount(pool, runtime, compiledApplication, recordId, entityId = 'northstar.app:entity.party') {
    const storage = storageTarget((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled);
    const entity = storage.entities.find((candidate) => candidate.entityId === entityId);
    strict_1.default.ok(entity);
    const result = await pool.query(`SELECT count(*)::text AS count
       FROM north_star_module.${entity.physicalTableName}
      WHERE tenant_id = $1 AND environment_id = $2
        AND "${entity.recordIdentity.column}" = $3`, [runtime.identity.tenantId, runtime.identity.environmentId, recordId]);
    return Number(result.rows[0]?.count ?? '0');
}
async function partyRowSnapshot(pool, runtime, compiledApplication, recordId) {
    const storage = storageTarget((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled);
    const party = storage.entities.find((entity) => entity.entityId === 'northstar.app:entity.party');
    strict_1.default.ok(party);
    strict_1.default.match(party.physicalTableName, /^nsm_t_[a-z2-7]+$/);
    const result = await pool.query(`SELECT ctid::text AS ctid,
            to_jsonb(stored_row) AS row,
            xmin::text AS xmin
       FROM north_star_module.${party.physicalTableName} AS stored_row
      WHERE tenant_id = $1 AND environment_id = $2 AND record_id = $3`, [runtime.identity.tenantId, runtime.identity.environmentId, recordId]);
    const snapshot = result.rows[0];
    strict_1.default.ok(snapshot);
    return snapshot;
}
function assertRowRetainsPriorValues(before, after) {
    strict_1.default.deepEqual(Object.fromEntries(Object.keys(before).map((key) => [key, after[key]])), before, 'every pre-transition physical column retains its exact value');
}
function partyFieldColumn(compiledApplication, fieldId) {
    const party = storageTarget((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled).entities.find((entity) => entity.entityId === 'northstar.app:entity.party');
    strict_1.default.ok(party);
    const column = party.columns.find((candidate) => candidate.canonicalFieldId === fieldId);
    strict_1.default.ok(column);
    return column.physicalName;
}
/** The columns the party's stored search key reads (compiler profile v4), in order. */
function partySearchKeyColumns(compiledApplication) {
    const party = storageTarget((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled).entities.find((entity) => entity.entityId === 'northstar.app:entity.party');
    strict_1.default.ok(party);
    return (party.searchKey?.segments ?? []).map((segment) => segment.sourceColumn);
}
function storageTarget(compiled) {
    return projectionPayload(compiled, index_js_3.PROJECTION_FAMILY_IDS.storageTarget);
}
function projectionPayload(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === familyId);
    strict_1.default.ok(reference);
    const manifestArtifact = compiled.bundle.artifacts.find((artifact) => artifact.artifactKind === 'projectionManifest' &&
        artifact.contentHash === reference.artifactRoot);
    strict_1.default.ok(manifestArtifact);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    strict_1.default.equal(manifest.chunks.length, 1);
    const chunk = compiled.bundle.artifacts.find((artifact) => artifact.artifactKind === 'projectionChunk' &&
        artifact.contentHash === manifest.chunks[0]?.contentHash);
    strict_1.default.ok(chunk);
    return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes));
}
async function assertApprovedActivationRecorded(pool, runtime, sourceReleaseId) {
    const result = await pool.query(`SELECT count(*)::text AS count
       FROM platform.release_activation_attempts AS attempt
       JOIN platform.release_approvals AS approval
         ON approval.tenant_id = attempt.tenant_id
        AND approval.environment_id = attempt.environment_id
        AND approval.approval_id = attempt.approval_id
        AND approval.activation_attempt_id = attempt.activation_attempt_id
       JOIN platform.release_activation_attempt_outcomes AS outcome
         ON outcome.tenant_id = attempt.tenant_id
        AND outcome.environment_id = attempt.environment_id
        AND outcome.activation_attempt_id = attempt.activation_attempt_id
      WHERE approval.tenant_id = $1
        AND approval.environment_id = $2
        AND approval.expected_release_id = $3
        AND approval.target_release_id = $4
        AND outcome.outcome_code = 'SWAPPED'`, [
        runtime.identity.tenantId,
        runtime.identity.environmentId,
        sourceReleaseId,
        runtime.activeReleaseId,
    ]);
    strict_1.default.equal(result.rows[0]?.count, '1', 'the successful advancement is bound to a persisted human approval');
}
async function assertApprovedReverseActivationRecorded(pool, runtime, sourceReleaseId) {
    const result = await pool.query(`SELECT count(*)::text AS count
       FROM platform.release_activation_attempts AS attempt
       JOIN platform.release_approvals AS approval
         ON approval.tenant_id = attempt.tenant_id
        AND approval.environment_id = attempt.environment_id
        AND approval.approval_id = attempt.approval_id
        AND approval.activation_attempt_id = attempt.activation_attempt_id
       JOIN platform.release_activation_attempt_outcomes AS outcome
         ON outcome.tenant_id = attempt.tenant_id
        AND outcome.environment_id = attempt.environment_id
        AND outcome.activation_attempt_id = attempt.activation_attempt_id
      WHERE approval.tenant_id = $1
        AND approval.environment_id = $2
        AND approval.expected_release_id = $3
        AND approval.target_release_id = $4
        AND outcome.outcome_code = 'SWAPPED'`, [
        runtime.identity.tenantId,
        runtime.identity.environmentId,
        sourceReleaseId,
        runtime.activeReleaseId,
    ]);
    strict_1.default.equal(result.rows[0]?.count, '1', 'the reverse transition is bound to a fresh persisted human approval');
}
async function assertMaterializedReversibleForwardTransition(pool, sourceReleaseId, targetReleaseId) {
    const result = await pool.query(`SELECT receipt.receipt_version,
            receipt.generation_id,
            receipt.compiler_transition_class,
            receipt.recovery_mode
       FROM platform.release_activation_swap_receipts AS swap
       JOIN platform.release_approvals AS approval
         ON approval.tenant_id = swap.tenant_id
        AND approval.environment_id = swap.environment_id
        AND approval.approval_id = swap.approval_id
        AND approval.activation_attempt_id = swap.activation_attempt_id
       JOIN platform.transition_preparation_receipts AS receipt
         ON receipt.tenant_id = approval.tenant_id
        AND receipt.environment_id = approval.environment_id
        AND receipt.receipt_id = approval.transition_preparation_receipt_id
      WHERE swap.previous_release_id = $1
        AND swap.activated_release_id = $2`, [sourceReleaseId, targetReleaseId]);
    const receipt = result.rows[0];
    strict_1.default.ok(receipt);
    strict_1.default.equal(receipt.receipt_version, 'northstar.transition-preparation-receipt/v2');
    strict_1.default.ok(receipt.generation_id);
    strict_1.default.equal(receipt.compiler_transition_class, 'REVERSIBLE');
    strict_1.default.equal(receipt.recovery_mode, 'REVERSIBLE');
}
async function assertNoReverseApprovalRecorded(pool, runtime, sourceReleaseId, targetReleaseId) {
    const result = await pool.query(`SELECT count(*)::text AS count
       FROM platform.release_approvals
      WHERE tenant_id = $1
        AND environment_id = $2
        AND expected_release_id = $3
        AND target_release_id = $4`, [
        runtime.identity.tenantId,
        runtime.identity.environmentId,
        sourceReleaseId,
        targetReleaseId,
    ]);
    strict_1.default.equal(result.rows[0]?.count, '0', 'a refused reverse transition does not reach approval creation');
}
async function setLatestForwardTransitionRecoveryMode(pool, sourceReleaseId, targetReleaseId, mode) {
    await pool.query(`ALTER TABLE platform.transition_preparation_receipts
       DISABLE RULE transition_preparation_receipts_reject_update`);
    try {
        const result = await pool.query(`UPDATE platform.transition_preparation_receipts AS receipt
          SET compiler_transition_class = $3,
              recovery_mode = $4
         FROM platform.release_approvals AS approval
         JOIN platform.release_activation_swap_receipts AS swap
           ON swap.tenant_id = approval.tenant_id
          AND swap.environment_id = approval.environment_id
          AND swap.approval_id = approval.approval_id
          AND swap.activation_attempt_id = approval.activation_attempt_id
        WHERE receipt.tenant_id = approval.tenant_id
          AND receipt.environment_id = approval.environment_id
          AND receipt.receipt_id = approval.transition_preparation_receipt_id
          AND swap.previous_release_id = $1
          AND swap.activated_release_id = $2`, [
            sourceReleaseId,
            targetReleaseId,
            mode === 'forwardOnly' ? 'IRREVERSIBLE' : 'REVERSIBLE',
            mode === 'forwardOnly' ? 'FORWARD_RECOVERY_ONLY' : 'REVERSIBLE',
        ]);
        strict_1.default.equal(result.rowCount, 1);
    }
    finally {
        await pool.query(`ALTER TABLE platform.transition_preparation_receipts
         ENABLE RULE transition_preparation_receipts_reject_update`);
    }
    const rule = await pool.query(`SELECT ev_enabled AS enabled
       FROM pg_catalog.pg_rewrite
      WHERE ev_class = 'platform.transition_preparation_receipts'::regclass
        AND rulename = 'transition_preparation_receipts_reject_update'`);
    strict_1.default.equal(rule.rows[0]?.enabled, 'O', 'the immutable receipt update rule is restored after the control');
}
async function assertMaterializerSeedingIsNarrowlyScoped(pool, connection, tenantA, tenantB, compiledApplication) {
    const storage = storageTarget((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled);
    const master = storage.entities.find((candidate) => candidate.legalEntityMaster !== undefined);
    const periodLock = storage.entities.find((candidate) => candidate.periodLock !== undefined);
    const ordinary = storage.entities.find((candidate) => candidate.entityId === 'northstar.app:entity.party');
    const postedStockBalance = storage.entities.find((candidate) => candidate.entityId === 'northstar.app:entity.posted_stock_balance');
    const reservedCoverage = storage.entities.find((candidate) => candidate.entityId === 'northstar.app:entity.reservation_balance');
    strict_1.default.ok(master?.legalEntityMaster);
    strict_1.default.ok(periodLock?.periodLock);
    strict_1.default.ok(ordinary);
    strict_1.default.ok(postedStockBalance);
    strict_1.default.ok(reservedCoverage);
    // The second tenant reached the same seeded state as the first.
    const periodLockScope = periodLock.legalEntity;
    strict_1.default.ok(periodLockScope);
    for (const [runtime, tenantLabel] of [
        [tenantA, 'first'],
        [tenantB, 'second'],
    ]) {
        const seeded = await pool.query(`SELECT "${master.recordIdentity.column}"::text AS record_id
         FROM north_star_module.${master.physicalTableName}
        WHERE tenant_id = $1 AND environment_id = $2
          AND "${master.legalEntityMaster.fieldColumns.code}" = 'DEFAULT'
          AND "${master.legalEntityMaster.fieldColumns.isDefault}" IS TRUE
          AND "${master.archive.archivedAtColumn}" IS NULL`, [runtime.identity.tenantId, runtime.identity.environmentId]);
        strict_1.default.equal(seeded.rows.length, 1, `the ${tenantLabel} tenant carries its seeded default legal entity`);
        const seededLegalEntityId = seeded.rows[0]?.record_id;
        const locks = await pool.query(`SELECT count(*)::text AS count
         FROM north_star_module.${periodLock.physicalTableName}
        WHERE tenant_id = $1 AND environment_id = $2
          AND "${periodLockScope.column}" = $3`, [
            runtime.identity.tenantId,
            runtime.identity.environmentId,
            seededLegalEntityId,
        ]);
        strict_1.default.equal(locks.rows[0]?.count, '1', `the ${tenantLabel} tenant carries its seeded period-lock row`);
    }
    // The insert policy exists for exactly the two seeded table classes and the
    // two explicitly named provider-written projections, posted stock and
    // reserved coverage, which the kernel maintains.
    const insertPolicies = await pool.query(`SELECT tablename
       FROM pg_catalog.pg_policies
      WHERE schemaname = 'north_star_module'
        AND cmd = 'INSERT'
        AND 'north_star_module_materializer' = ANY (roles::text[])
      ORDER BY tablename`);
    strict_1.default.deepEqual(insertPolicies.rows.map((row) => row.tablename), [
        master.physicalTableName,
        periodLock.physicalTableName,
        postedStockBalance.physicalTableName,
        reservedCoverage.physicalTableName,
    ].toSorted(), 'only the seeded table classes and the named stock and reserved projections carry a materializer insert policy');
    const materializerPool = new pg_1.default.Pool({
        ...connection,
        max: 1,
        user: 'north_star_module_materializer',
    });
    try {
        const client = await materializerPool.connect();
        try {
            const legalEntityMaster = master.legalEntityMaster;
            const seedColumns = [
                'tenant_id',
                'environment_id',
                master.recordIdentity.column,
                master.optimisticRevision.column,
                legalEntityMaster.fieldColumns.code,
                legalEntityMaster.fieldColumns.name,
                legalEntityMaster.fieldColumns.status,
                legalEntityMaster.fieldColumns.isDefault,
            ]
                .map((column) => `"${column}"`)
                .join(', ');
            const seedInsert = `INSERT INTO north_star_module.${master.physicalTableName}
           (${seedColumns})
         VALUES ($1, $2, $3, 1, 'CONTROL', 'Control legal entity', $4, false)`;
            // The predicate binds: the trusted pair is accepted and the other
            // tenant's pair is refused by the same statement in the same session.
            await client.query('BEGIN');
            await setTrustedScope(client, tenantB);
            await client.query(seedInsert, [
                tenantB.identity.tenantId,
                tenantB.identity.environmentId,
                (0, node_crypto_1.randomUUID)(),
                legalEntityMaster.activeStatusValue,
            ]);
            await assertRefusedByRowLevelSecurity(client.query(seedInsert, [
                tenantA.identity.tenantId,
                tenantA.identity.environmentId,
                (0, node_crypto_1.randomUUID)(),
                legalEntityMaster.activeStatusValue,
            ]), 'a seed row for another tenant is refused');
            await client.query('ROLLBACK');
            // The policy is not blanket: an ordinary business entity table stays
            // closed to the materializer even for its own trusted tenant. The row is
            // built from the physical catalog so no NOT NULL or CHECK violation can
            // stand in for the refusal under test.
            await client.query('BEGIN');
            await setTrustedScope(client, tenantB);
            await assertRefusedByRowLevelSecurity(satisfiableInsert(client, ordinary.physicalTableName, {
                environment_id: tenantB.identity.environmentId,
                tenant_id: tenantB.identity.tenantId,
            }), 'an ordinary business entity table refuses the materializer');
            await client.query('ROLLBACK');
        }
        finally {
            client.release();
        }
    }
    finally {
        await materializerPool.end();
    }
}
async function satisfiableInsert(client, tableName, overrides) {
    const columns = await client.query(`SELECT column_name, data_type
       FROM information_schema.columns
      WHERE table_schema = 'north_star_module'
        AND table_name = $1
        AND is_nullable = 'NO'
        AND column_default IS NULL
        AND is_generated = 'NEVER'
      ORDER BY ordinal_position`, [tableName]);
    strict_1.default.ok(columns.rows.length > 0);
    const names = [];
    const expressions = [];
    const values = [];
    for (const [index, column] of columns.rows.entries()) {
        names.push(`"${column.column_name}"`);
        const override = overrides[column.column_name];
        if (override !== undefined) {
            values.push(override);
            expressions.push(`$${String(values.length)}`);
            continue;
        }
        expressions.push(defaultLiteral(column.data_type, index));
    }
    return client.query(`INSERT INTO north_star_module.${tableName} (${names.join(', ')})
     VALUES (${expressions.join(', ')})`, values);
}
function defaultLiteral(dataType, seed) {
    const unique = String(seed).padStart(2, '0');
    switch (dataType) {
        case 'boolean':
            return 'false';
        case 'bigint':
        case 'double precision':
        case 'integer':
        case 'numeric':
        case 'smallint':
            return '1';
        case 'character varying':
        case 'text':
            return `'control-${unique}'`;
        case 'date':
            return 'current_date';
        case 'time without time zone':
            return `'00:00:00'::time`;
        case 'timestamp with time zone':
        case 'timestamp without time zone':
            return 'now()';
        case 'uuid':
            return `'000000${unique}-0000-4000-8000-000000000000'::uuid`;
        default:
            throw new Error(`unhandled physical column type ${dataType}`);
    }
}
async function setTrustedScope(client, runtime) {
    await client.query(`SELECT set_config('north_star.tenant_id', $1, true),
            set_config('north_star.environment_id', $2, true)`, [runtime.identity.tenantId, runtime.identity.environmentId]);
}
async function assertRefusedByRowLevelSecurity(attempt, message) {
    await strict_1.default.rejects(attempt, (error) => error instanceof Error &&
        error.code === '42501' &&
        /row-level security policy/u.test(error.message), message);
}
async function assertExactSwapTriggerEnabled(pool) {
    const trigger = await pool.query(`SELECT tgenabled AS enabled
       FROM pg_catalog.pg_trigger
      WHERE tgrelid = 'platform.active_release_pointers'::regclass
        AND tgname = 'active_release_pointer_exact_swap'
        AND NOT tgisinternal`);
    strict_1.default.equal(trigger.rows[0]?.enabled, 'O');
}
async function assertDurableProductEvidence(pool, runtime) {
    const result = await pool.query(`SELECT evidence.verification_evidence_id,
            evidence.release_root,
            evidence.executed_tenant_id,
            evidence.executed_environment_id,
            evidence.executed_evidence_id,
            evidence.result_count::text,
            count(result.scenario_id)::text AS result_rows
       FROM platform.tenant_release_admissions AS admission
       JOIN platform.release_verification_evidence AS evidence
         ON evidence.tenant_id = admission.tenant_id
        AND evidence.environment_id = admission.environment_id
        AND evidence.verification_evidence_id =
            admission.verification_evidence_id
       LEFT JOIN platform.release_verification_results AS result
         ON result.tenant_id = evidence.tenant_id
        AND result.environment_id = evidence.environment_id
        AND result.verification_evidence_id =
            evidence.verification_evidence_id
      WHERE admission.tenant_id = $1
        AND admission.environment_id = $2
        AND admission.release_id = $3
      GROUP BY evidence.tenant_id, evidence.environment_id,
               evidence.verification_evidence_id`, [
        runtime.identity.tenantId,
        runtime.identity.environmentId,
        runtime.activeReleaseId,
    ]);
    const evidence = result.rows[0];
    strict_1.default.ok(evidence, 'the active product release has a durable admission');
    strict_1.default.equal(evidence.release_root, runtime.releaseRoot);
    strict_1.default.equal(evidence.executed_tenant_id, runtime.identity.tenantId);
    strict_1.default.equal(evidence.executed_environment_id, runtime.identity.environmentId);
    strict_1.default.equal(evidence.executed_evidence_id, evidence.verification_evidence_id);
    strict_1.default.ok(Number(evidence.result_count) > 0);
    strict_1.default.equal(evidence.result_rows, evidence.result_count);
}
async function assertBoundedFreshTenantInstallEvidence(pool, runtime, compiledApplication, connection) {
    const servingScenarioCount = (0, release_verification_service_js_1.releaseVerificationBinding)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled).plan.scenarios.length;
    assertStockHoldVerificationCoverage(compiledApplication);
    assertCatalogExtrasVerificationCoverage(compiledApplication);
    assertPriceListVerificationCoverage(compiledApplication);
    // No hand-typed total: the per-entity coverage helpers above pin the
    // scenarios by entity, and the evidence check requires every plan scenario
    // to be either executed or derived by id (see assertExactPartitionEvidence).
    strict_1.default.ok(servingScenarioCount > 0, 'the release serves verification scenarios');
    await assertFreshInstallLineageEvidence(pool, runtime, compiledApplication, connection);
}
async function assertFreshInstallLineageEvidence(pool, runtime, compiledApplication, connection) {
    const compiled = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
    const lineage = [compiled.bootstrap, ...compiled.applications];
    const unverifiedRoots = lineage
        .slice(0, -1)
        .map((release) => release.compiled.releaseRoot);
    const transitionPairs = lineage.slice(1).map((release, index) => ({
        sourceReleaseRoot: lineage[index].compiled.releaseRoot,
        targetReleaseRoot: release.compiled.releaseRoot,
    }));
    const servingScenarioCount = (0, release_verification_service_js_1.releaseVerificationBinding)(compiled.application.compiled).plan.scenarios.length;
    const intermediate = await pool.query(`SELECT install_id, lineage_ordinal, release_id, release_root,
            source_release_root
       FROM platform.fresh_tenant_intermediate_release_admissions
      WHERE tenant_id = $1 AND environment_id = $2
      ORDER BY lineage_ordinal`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    strict_1.default.deepEqual(intermediate.rows.map((row) => row.release_root), unverifiedRoots, 'every and only non-serving release is named as lacking scenario execution');
    const installId = intermediate.rows[0]?.install_id;
    strict_1.default.ok(installId);
    strict_1.default.ok(intermediate.rows.every((row) => row.install_id === installId), 'all intermediate admissions belong to one exact fresh install');
    const preparationBindings = await pool.query(`SELECT preparation.fresh_tenant_install_id,
            preparation.fresh_tenant_lineage_ordinal,
            intermediate.release_id
       FROM platform.release_activation_preparations AS preparation
       JOIN platform.fresh_tenant_intermediate_release_admissions
            AS intermediate
         ON intermediate.tenant_id = preparation.tenant_id
        AND intermediate.environment_id = preparation.environment_id
        AND intermediate.release_id = preparation.target_release_id
        AND intermediate.install_id = preparation.fresh_tenant_install_id
        AND intermediate.lineage_ordinal =
            preparation.fresh_tenant_lineage_ordinal
      WHERE preparation.tenant_id = $1
        AND preparation.environment_id = $2
      ORDER BY preparation.fresh_tenant_lineage_ordinal`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    strict_1.default.deepEqual(preparationBindings.rows, intermediate.rows.map((row) => ({
        fresh_tenant_install_id: row.install_id,
        fresh_tenant_lineage_ordinal: row.lineage_ordinal,
        release_id: row.release_id,
    })), 'every transition-only preparation preserves its exact install and ordinal binding');
    strict_1.default.deepEqual(intermediate.rows.map((row) => ({
        lineageOrdinal: row.lineage_ordinal,
        sourceReleaseRoot: row.source_release_root,
        targetReleaseRoot: row.release_root,
    })), unverifiedRoots.map((releaseRoot, index) => ({
        lineageOrdinal: index,
        sourceReleaseRoot: index === 0 ? null : lineage[index - 1].compiled.releaseRoot,
        targetReleaseRoot: releaseRoot,
    })), 'transition-only admissions bind every exact intermediate lineage edge');
    const semantic = await pool.query(`SELECT admission.release_id, evidence.release_root, evidence.result_count,
            CASE
              WHEN evidence.impact_analysis_derivation IS NULL THEN 0
              ELSE jsonb_array_length(
                evidence.impact_analysis_derivation -> 'derivations'
              )
            END AS derived_count
       FROM platform.tenant_release_admissions AS admission
       JOIN platform.release_verification_evidence AS evidence
         ON evidence.tenant_id = admission.tenant_id
        AND evidence.environment_id = admission.environment_id
        AND evidence.verification_evidence_id =
            admission.verification_evidence_id
      WHERE admission.tenant_id = $1 AND admission.environment_id = $2
      ORDER BY admission.release_id`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    strict_1.default.deepEqual(semantic.rows.map((row) => row.release_root), [runtime.releaseRoot], 'only the serving release receives semantic verification admission');
    strict_1.default.equal(semantic.rows[0]?.release_id, runtime.activeReleaseId);
    strict_1.default.equal((semantic.rows[0]?.result_count ?? -1) +
        (semantic.rows[0]?.derived_count ?? -1), servingScenarioCount, 'the serving release retains its complete scenario partition');
    const evidence = runtime.freshTenantInstallEvidence;
    strict_1.default.ok(evidence, 'a fresh install returns its bounded-install evidence');
    strict_1.default.deepEqual(evidence.nonServingReleasesWithoutScenarioExecution.map(({ releaseRoot }) => releaseRoot), unverifiedRoots, 'the evidence set changes exactly when the compiled lineage changes');
    strict_1.default.deepEqual(evidence.appliedTransitions, transitionPairs);
    strict_1.default.deepEqual(evidence.servingRelease, {
        releaseId: runtime.activeReleaseId,
        releaseRoot: runtime.releaseRoot,
        scenarioCount: servingScenarioCount,
    });
    const durable = await pool.query(`SELECT evidence_document, evidence_version, serving_scenario_count
       FROM platform.fresh_tenant_install_evidence
      WHERE tenant_id = $1 AND environment_id = $2`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    strict_1.default.equal(durable.rows.length, 1);
    strict_1.default.equal(durable.rows[0]?.evidence_version, evidence.schemaVersion);
    strict_1.default.equal(durable.rows[0]?.serving_scenario_count, servingScenarioCount);
    strict_1.default.deepEqual(durable.rows[0]?.evidence_document, evidence);
    await assertFreshTenantEvidenceAuthorityRejectsMalformedClosure(connection, runtime, installId, evidence);
}
async function assertFreshTenantEvidenceAuthorityRejectsMalformedClosure(connection, runtime, installId, evidence) {
    const runtimePool = new pg_1.default.Pool({
        ...connection,
        max: 2,
        user: 'north_star_runtime',
    });
    runtimePool.on('error', () => undefined);
    const context = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => runtime.identity).enter({});
    const malformed = {
        appliedTransitions: [],
        nonServingReleasesWithoutScenarioExecution: [],
        schemaVersion: evidence.schemaVersion,
        servingRelease: {},
    };
    try {
        await strict_1.default.rejects((0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, context, (client) => client.query(`INSERT INTO platform.fresh_tenant_install_evidence (
             tenant_id, environment_id, install_id, serving_release_id,
             serving_release_root, serving_scenario_count, evidence_version,
             evidence_document, evidence_digest, created_by
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [
            context.tenantId,
            context.environmentId,
            installId,
            runtime.activeReleaseId,
            runtime.releaseRoot,
            evidence.servingRelease.scenarioCount,
            evidence.schemaVersion,
            malformed,
            '0'.repeat(64),
            context.principalId,
        ])), (error) => {
            strict_1.default.equal(error.code, '42501');
            return true;
        }, 'the runtime role has no direct path around the closed evidence recorder');
        await strict_1.default.rejects((0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, context, (client) => client.query(`SELECT platform.record_fresh_tenant_install_evidence(
             $1,$2,$3,$4,$5
           )`, [
            installId,
            runtime.activeReleaseId,
            runtime.releaseRoot,
            evidence.servingRelease.scenarioCount,
            malformed,
        ])), (error) => {
            strict_1.default.equal(error.code, '23514');
            return true;
        }, 'the only evidence writer refuses a document that omits durable lineage facts');
    }
    finally {
        await runtimePool.end();
    }
}
async function assertBoundedInstallMatchesFullReplaySchema(pool) {
    const expected = JSON.parse(await (0, promises_1.readFile)(exports.fullReplaySchemaSnapshotPath, 'utf8'));
    const client = await pool.connect();
    try {
        strict_1.default.deepEqual(await (0, migrations_js_1.captureSchemaSnapshot)(client, ['north_star_module']), expected, 'bounded verification produces the same head schema snapshot as full replay');
    }
    finally {
        client.release();
    }
}
function companyColumnTarget(compiledApplication) {
    const entity = requiredStorageEntity(storageTarget((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled), exports.companyColumnEntityId.split(':entity.')[1]);
    // Company-scoped, and neither a fact nor a period lock: the one table class
    // whose runtime UPDATE is granted per column rather than per table.
    strict_1.default.ok(entity.legalEntity);
    strict_1.default.equal(entity.factStorage, undefined);
    strict_1.default.equal(entity.periodLock, undefined);
    return {
        column: requiredStorageColumn(entity, exports.companyColumnFieldId.split(':field.')[1]),
        table: entity.physicalTableName,
    };
}
async function assertColumnUpdateGranted(pool, target, message) {
    const result = await pool.query(`SELECT has_column_privilege('north_star_module_runtime', $1, $2, 'UPDATE')
              AS column_update,
            has_table_privilege('north_star_module_runtime', $1, 'UPDATE')
              AS table_update`, [`north_star_module.${quoteSqlIdentifier(target.table)}`, target.column]);
    // Granted on the column, and never at table level: a company-scoped table's
    // runtime UPDATE is per column by construction.
    strict_1.default.deepEqual(result.rows[0], { column_update: true, table_update: false }, message);
}
async function assertSyntheticReplayConvergesOnRecordedHeadSchema(pool, addedColumn) {
    const expected = JSON.parse(await (0, promises_1.readFile)(exports.fullReplaySchemaSnapshotPath, 'utf8'));
    const client = await pool.connect();
    let actual;
    try {
        actual = await (0, migrations_js_1.captureSchemaSnapshot)(client, ['north_star_module']);
    }
    finally {
        client.release();
    }
    const namesAddedColumn = (row) => JSON.stringify(row).includes(addedColumn);
    // The added column's table carries a stored search key (compiler profile
    // v4): the edge grows it to read the new column, so its key row is compared
    // by what it reads rather than byte for byte with the recorded head's.
    const addedRelation = actual.columns.find((row) => row.column_name === addedColumn)?.relation;
    const isAddedTableKey = (row) => {
        const value = row;
        return (value.relation === addedRelation &&
            value.generated_kind === 's' &&
            String(value.column_default).includes('nsm_search_key_v1'));
    };
    const grownKeys = actual.columns.filter(isAddedTableKey);
    strict_1.default.ok(grownKeys.length <= 1 && grownKeys.every((row) => namesAddedColumn(row)), 'the grown search key reads the added column');
    strict_1.default.deepEqual(Object.fromEntries(Object.entries(actual).map(([key, value]) => [
        key,
        Array.isArray(value)
            ? value.filter((row) => !namesAddedColumn(row))
            : value,
    ])), Object.fromEntries(Object.entries(expected).map(([key, value]) => [
        key,
        Array.isArray(value)
            ? value.filter((row) => !isAddedTableKey(row))
            : value,
    ])), 'a replay across the added-column edge converges on the recorded head catalog');
    strict_1.default.deepEqual(actual.columns
        .filter((row) => namesAddedColumn(row) && !isAddedTableKey(row))
        .map((row) => row.column_name), [addedColumn]);
    strict_1.default.ok(actual.columnPrivileges.some((row) => namesAddedColumn(row) &&
        row.grantee === 'north_star_module_runtime' &&
        row.privilege_type === 'UPDATE'));
}
async function reopenServingRuntime(runtime, compiledApplication, databaseUrl, tenantSlug) {
    await runtime.close();
    return createRuntime(compiledApplication, databaseUrl, tenantSlug);
}
function syntheticSourceChangingLineage(compiledApplication) {
    const previous = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
    const bytes = normalizedDefinitionVersion((0, design_in_use_js_1.composedApplicationDefinition)(), '1.0.99');
    const successor = compileSuccessor(previous.application.compiled, bytes);
    return {
        applications: [
            ...previous.applications.map((entry) => serializedRelease(entry.normalizedDefinitionBytes, entry.compiled)),
            serializedRelease(bytes, successor),
        ],
        bootstrap: serializedRelease(previous.bootstrap.normalizedDefinitionBytes, previous.bootstrap.compiled),
        schemaVersion: 'northstar.web:compiled-application-release/v2',
    };
}
function throughProfileSiblingHead(compiledApplication) {
    const previous = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
    const definition = structuredClone((0, design_in_use_js_1.composedApplicationDefinition)());
    // The previous profile cannot admit an explicitly declared newer UI field.
    // Both endpoints use this same synthetic source, so only the profile differs.
    for (const surface of definition.surfaces)
        for (const slot of surface.slots)
            delete slot.disclosureTier;
    const bytes = new TextEncoder().encode((0, index_js_2.canonicalize)((0, index_js_2.normalizeApplicationPackage)(definition)));
    const predecessor = (0, index_js_3.compileApplication)({
        dependencies: [],
        expectedActiveRelease: (0, index_js_3.expectedActiveReleaseFrom)(previous.application.compiled),
        kind: 'compilerInput',
        limits: { ...index_js_3.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: bytes,
        profile: {
            ...profileForNormalizedBytes(bytes),
            compilerSemanticProfileVersion: index_js_3.COMPILER_SEMANTIC_PROFILE_V1_VERSION,
        },
    });
    strict_1.default.equal(predecessor.status, 'compiled', predecessor.status === 'failed'
        ? JSON.stringify(predecessor.diagnostics)
        : undefined);
    const successor = compileSuccessor(predecessor, bytes);
    return {
        applications: [
            ...previous.applications.map((entry) => serializedRelease(entry.normalizedDefinitionBytes, entry.compiled)),
            serializedRelease(bytes, predecessor),
            serializedRelease(bytes, successor),
        ],
        bootstrap: serializedRelease(previous.bootstrap.normalizedDefinitionBytes, previous.bootstrap.compiled),
        schemaVersion: 'northstar.web:compiled-application-release/v2',
    };
}
async function assertConstrainedDomainVerificationCompleted(pool, connection, runtime, compiledApplication) {
    const compiled = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled;
    const storage = storageTarget(compiled);
    const entity = storage.entities.find((candidate) => candidate.legalEntityMaster !== undefined);
    strict_1.default.ok(entity?.legalEntityMaster);
    const constrainedColumn = entity.columns.find((column) => column.physicalName === entity.legalEntityMaster?.fieldColumns.isDefault);
    strict_1.default.ok(constrainedColumn);
    const scenario = (0, release_verification_service_js_1.releaseVerificationBinding)(compiled).plan.scenarios.find((candidate) => candidate.kind === 'searchableExclusion' &&
        candidate.entityId === entity.entityId &&
        candidate.subjectId === constrainedColumn.canonicalFieldId);
    strict_1.default.ok(scenario, 'the compiled plan contains the partial-unique boolean exclusion probe');
    const constructibilityFindings = (0, release_verification_service_js_1.releaseVerificationBinding)(compiled).findings;
    const operations = projectionPayload(compiled, index_js_3.PROJECTION_FAMILY_IDS.operationCatalog).operations;
    const queries = projectionPayload(compiled, index_js_3.PROJECTION_FAMILY_IDS.queryCatalog).queries;
    const createOperations = new Map(operations
        .filter((operation) => operation.effect.kind === 'createRecordEffect')
        .map((operation) => [operation.effect.entity.targetId, operation]));
    const excludedFields = new Map();
    for (const excludedScenario of (0, release_verification_service_js_1.releaseVerificationBinding)(compiled).plan
        .scenarios) {
        if (excludedScenario.kind !== 'searchableExclusion')
            continue;
        const fields = excludedFields.get(excludedScenario.entityId) ?? new Set();
        fields.add(excludedScenario.subjectId);
        excludedFields.set(excludedScenario.entityId, fields);
    }
    const searchQueries = queries.filter((query) => query.queryType === 'search');
    strict_1.default.ok(searchQueries.some((query) => !createOperations.has(query.sourceEntityId)), 'the compiled product includes an append-only searchable source without a generic create operation');
    strict_1.default.deepEqual(constructibilityFindings.filter((finding) => finding.code === 'VERIFICATION_OPERATION_INPUT_UNCONSTRUCTABLE'), [], 'every entity-owned create is constructible from its compiled system input');
    const scenarioSearch = searchQueries.find((query) => query.sourceEntityId === scenario.entityId);
    const scenarioCreate = createOperations.get(scenario.entityId);
    const constructiblePositiveCandidate = scenarioSearch?.selections
        .map((selection) => ({
        entityId: scenario.entityId,
        field: scenarioCreate?.inputContract.fields.find((field) => field.fieldId === selection.fieldId &&
            (field.fieldKind === 'textFieldType' ||
                field.fieldKind === 'enumFieldType') &&
            !excludedFields.get(scenario.entityId)?.has(field.fieldId)),
    }))
        .find((candidate) => candidate.field);
    strict_1.default.ok(constructiblePositiveCandidate?.field, 'the exclusion scenario retains a constructible same-entity searchable source for its positive witness');
    strict_1.default.equal(constructiblePositiveCandidate.entityId, scenario.entityId);
    for (const identifier of [
        entity.physicalTableName,
        entity.archive.archivedAtColumn,
        constrainedColumn.physicalName,
    ]) {
        strict_1.default.match(identifier, /^[a-z][a-z0-9_]{0,62}$/u);
    }
    const rows = await pool.query(`SELECT count(*) FILTER (
              WHERE ${constrainedColumn.physicalName} IS TRUE
                AND ${entity.archive.archivedAtColumn} IS NULL
            )::text AS active_constrained_rows,
            count(*) FILTER (
              WHERE ${constrainedColumn.physicalName} IS FALSE
                AND ${entity.archive.archivedAtColumn} IS NOT NULL
            )::text AS archived_unconstrained_probes
       FROM north_star_module.${entity.physicalTableName}
      WHERE tenant_id = $1 AND environment_id = $2`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    strict_1.default.equal(rows.rows[0]?.active_constrained_rows, '1', 'the legitimate seeded member remains the only active row inside the partial-unique predicate');
    strict_1.default.ok(Number(rows.rows[0]?.archived_unconstrained_probes) > 0, 'semantic verification generated and archived a boolean probe outside the partial-unique predicate');
    const result = await pool.query(`SELECT result.positive_probe_digest
       FROM platform.tenant_release_admissions AS admission
       JOIN platform.release_verification_results AS result
         ON result.tenant_id = admission.tenant_id
        AND result.environment_id = admission.environment_id
        AND result.verification_evidence_id = admission.verification_evidence_id
      WHERE admission.tenant_id = $1
        AND admission.environment_id = $2
        AND admission.release_id = $3
        AND result.scenario_id = $4`, [
        runtime.identity.tenantId,
        runtime.identity.environmentId,
        runtime.activeReleaseId,
        scenario.scenarioId,
    ]);
    const expectedPositiveProbeDigest = (0, node_crypto_1.createHash)('sha256')
        .update('northstar.verification-proof/v1', 'utf8')
        .update(Uint8Array.of(0))
        .update((0, index_js_2.canonicalize)({
        constructibilityFindings,
        searchWitness: {
            entityId: constructiblePositiveCandidate.entityId,
            fieldId: constructiblePositiveCandidate.field.fieldId,
            recordObserved: true,
        },
    }), 'utf8')
        .digest('hex');
    strict_1.default.equal(result.rows[0]?.positive_probe_digest, expectedPositiveProbeDigest, 'the executed searchable-exclusion proof binds a positive witness from the same entity as its negative witness');
    const admission = await pool.query(`SELECT verification_evidence_id
       FROM platform.tenant_release_admissions
      WHERE tenant_id = $1 AND environment_id = $2 AND release_id = $3`, [
        runtime.identity.tenantId,
        runtime.identity.environmentId,
        runtime.activeReleaseId,
    ]);
    const evidenceId = admission.rows[0]?.verification_evidence_id;
    strict_1.default.ok(evidenceId);
    const context = await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => runtime.identity).enter({});
    // The durable reader runs inside a trusted request transaction, which refuses
    // any login role other than the unprivileged runtime role.
    const runtimePool = new pg_1.default.Pool({
        ...connection,
        max: 2,
        user: 'north_star_runtime',
    });
    runtimePool.on('error', () => undefined);
    let evidence;
    try {
        evidence = await new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool).read(context, evidenceId, compiled);
    }
    finally {
        await runtimePool.end();
    }
    strict_1.default.deepEqual(evidence?.findings, constructibilityFindings, 'durable verification evidence reports every witness-selection constructibility finding');
    strict_1.default.ok(evidence);
    await assertExactPartitionEvidence(pool, runtime, evidenceId, evidence, {
        compiled,
        plan: (0, release_verification_service_js_1.releaseVerificationBinding)(compiled).plan,
    });
}
async function assertPurchaseOrderParentGuard(pool, runtime, compiledApplication) {
    const compiled = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled;
    const storage = storageTarget(compiled);
    const master = storage.entities.find((candidate) => candidate.legalEntityMaster !== undefined);
    strict_1.default.ok(master?.legalEntityMaster);
    const defaultEntity = await pool.query(`SELECT "${master.recordIdentity.column}"::text AS legal_entity_id
       FROM north_star_module.${master.physicalTableName}
      WHERE tenant_id = $1 AND environment_id = $2
        AND "${master.legalEntityMaster.fieldColumns.isDefault}" IS TRUE
        AND "${master.archive.archivedAtColumn}" IS NULL`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    const legalEntityId = defaultEntity.rows[0]?.legal_entity_id;
    strict_1.default.ok(legalEntityId);
    const purchasing = exports.RETIRED_PURCHASE_ORDER_IDS;
    // `confirmed` matters for Place order and `archive`, which declare `humanRequired`: the
    // gateway checks the confirmation grant BEFORE the interpreter evaluates any
    // precondition, so without a grant the archive arm would observe
    // `SemanticOperationConfirmationRequiredError` and prove nothing about the
    // parent guard.
    const invoke = (operationId, input, confirmed = false) => runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
        confirmationGrant: confirmed
            ? runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
            : null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input,
        operationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    const orderId = (0, node_crypto_1.randomUUID)();
    await invoke(purchasing.createOperationId, {
        legalEntityId,
        recordId: orderId,
        relations: {},
        values: {
            [purchasing.fieldIds.currency]: 'CAD',
            [purchasing.fieldIds.expectedDate]: '2026-09-01T00:00:00.000Z',
            [purchasing.fieldIds.notes]: 'parent guard vertical',
            [purchasing.fieldIds.orderDate]: '2026-08-22T00:00:00.000Z',
            [purchasing.fieldIds.supplierPartyId]: 'SUP-GUARD-001',
        },
    });
    const lineId = (0, node_crypto_1.randomUUID)();
    const lineValues = {
        [purchasing.fieldIds.itemId]: 'ITEM-GUARD-001',
        [purchasing.fieldIds.lineNumber]: '1',
        [purchasing.fieldIds.orderedQuantity]: '10',
        // Canonical decimal: no trailing zero. `2.50` is refused by the compiled
        // value contract, `2.5` is the same number written canonically.
        [purchasing.fieldIds.unitPrice]: '2.5',
    };
    await invoke(purchasing.lineCreateOperationId, {
        legalEntityId,
        recordId: lineId,
        relations: { [purchasing.lineRelationId]: orderId },
        values: lineValues,
    });
    // THE ADMISSION TWIN. Without it, every refusal below is satisfiable by a
    // line that could never be mutated in any state.
    await invoke(purchasing.lineUpdateOperationId, {
        expectedRevision: 1,
        patch: { [purchasing.fieldIds.orderedQuantity]: '11' },
        recordId: lineId,
    });
    // A SECOND line, archived while the parent is still draft, so the release
    // below can be followed by a RESTORE attempt. Restore is its own generic
    // operation and its own interpreter branch, and an earlier version of this
    // vertical claimed "every line mutation" while never invoking it -- a claim
    // wider than its evidence, and a one-property survivor: deleting only the
    // `requireExistingParentGuards` call from the `restoreRecordEffect` branch
    // would have left this test green.
    const archivedLineId = (0, node_crypto_1.randomUUID)();
    await invoke(purchasing.lineCreateOperationId, {
        legalEntityId,
        recordId: archivedLineId,
        relations: { [purchasing.lineRelationId]: orderId },
        values: { ...lineValues, [purchasing.fieldIds.lineNumber]: '2' },
    });
    await invoke(`${builder_js_1.APPLICATION_IDS.namespace}:operation.purchase_order_line_archive`, { expectedRevision: 1, recordId: archivedLineId }, true);
    const lineEntity = storage.entities.find((candidate) => candidate.entityId === purchasing.entityIds.purchaseOrderLine);
    strict_1.default.ok(lineEntity);
    const quantityColumn = lineEntity.columns.find((column) => column.canonicalFieldId === purchasing.fieldIds.orderedQuantity);
    strict_1.default.ok(quantityColumn);
    const readLine = async (recordId = lineId) => {
        const result = await pool.query(`SELECT "${lineEntity.archive.archivedAtColumn}" IS NOT NULL AS archived,
              "${quantityColumn.physicalName}"::text AS quantity,
              "${lineEntity.optimisticRevision.column}"::text AS revision
         FROM north_star_module.${lineEntity.physicalTableName}
        WHERE "${lineEntity.recordIdentity.column}" = $1`, [recordId]);
        strict_1.default.equal(result.rowCount, 1);
        return result.rows[0];
    };
    const admitted = await readLine();
    const archivedAdmitted = await readLine(archivedLineId);
    strict_1.default.equal(archivedAdmitted.archived, true, 'the archive admission twin must have written');
    strict_1.default.equal(admitted.revision, '2', 'the admission twin must have written');
    strict_1.default.equal(admitted.archived, false);
    await invoke(purchasing.releaseOperationId, {
        arguments: {
            'northstar.app:field.purchase_order_supplier_reference': null,
        },
        expectedRevision: 1,
        recordId: orderId,
    }, true);
    const refused = async (label, operationId, input, confirmed = false) => {
        await strict_1.default.rejects(invoke(operationId, input, confirmed), (error) => {
            strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError, `${label}: ${String(error)}`);
            strict_1.default.equal(error.code, 'MODULE_OPERATION_PRECONDITION_REFUSED', `${label} was refused for the wrong reason: ${error.code}`);
            return true;
        });
    };
    await refused('line update after release', purchasing.lineUpdateOperationId, {
        expectedRevision: 2,
        patch: { [purchasing.fieldIds.orderedQuantity]: '99' },
        recordId: lineId,
    });
    await refused('line archive after release', `${builder_js_1.APPLICATION_IDS.namespace}:operation.purchase_order_line_archive`, { expectedRevision: 2, recordId: lineId }, true);
    await refused('line create after release', purchasing.lineCreateOperationId, {
        legalEntityId,
        recordId: (0, node_crypto_1.randomUUID)(),
        relations: { [purchasing.lineRelationId]: orderId },
        values: lineValues,
    });
    await refused('line restore after release', `${builder_js_1.APPLICATION_IDS.namespace}:operation.purchase_order_line_restore`, { expectedRevision: 2, recordId: archivedLineId });
    // The header itself is closed by the same predicate, evaluated on its own
    // prior image rather than through the relation.
    await refused('header update after release', purchasing.updateOperationId, {
        expectedRevision: 2,
        patch: { [purchasing.fieldIds.notes]: 'edited after release' },
        recordId: orderId,
    });
    // Nothing moved, on EITHER line. Revision, value and archive state are all as
    // the two admission twins left them -- so the archived line is still archived
    // and the active one still active.
    strict_1.default.deepEqual(await readLine(), admitted, 'a refused mutation still changed the active line');
    strict_1.default.deepEqual(await readLine(archivedLineId), archivedAdmitted, 'the refused restore still changed the archived line');
}
async function assertEntityOwnedCreateInput(pool, runtime, compiledApplication) {
    const compiled = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled;
    const storage = storageTarget(compiled);
    const master = storage.entities.find((candidate) => candidate.legalEntityMaster !== undefined);
    const transaction = storage.entities.find((candidate) => candidate.entityId === 'northstar.app:entity.inventory_transaction');
    strict_1.default.ok(master?.legalEntityMaster);
    strict_1.default.ok(transaction?.legalEntity);
    const defaultEntity = await pool.query(`SELECT "${master.recordIdentity.column}"::text AS legal_entity_id
       FROM north_star_module.${master.physicalTableName}
      WHERE tenant_id = $1 AND environment_id = $2
        AND "${master.legalEntityMaster.fieldColumns.isDefault}" IS TRUE
        AND "${master.archive.archivedAtColumn}" IS NULL`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    strict_1.default.equal(defaultEntity.rowCount, 1);
    const legalEntityId = defaultEntity.rows[0]?.legal_entity_id;
    strict_1.default.ok(legalEntityId);
    const values = {
        'northstar.app:field.inventory_transaction_actor_id': 'write-scope-control',
        'northstar.app:field.inventory_transaction_effective_at': '2026-08-01T12:00:00.000Z',
        'northstar.app:field.inventory_transaction_recorded_at': '2026-08-01T12:00:00.000Z',
        'northstar.app:field.inventory_transaction_source_id': 'write-scope-control',
        'northstar.app:field.inventory_transaction_source_type': 'test',
        'northstar.app:field.inventory_transaction_state': 'northstar.app:option.inventory_transaction_state_draft',
        'northstar.app:field.inventory_transaction_type': 'northstar.app:option.inventory_transaction_type_adjustment',
    };
    const invokeCreate = (recordId, input, idempotencyKey = (0, node_crypto_1.randomUUID)(), createValues = values) => runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
        confirmationGrant: null,
        idempotencyKey,
        input: {
            recordId,
            relations: {},
            values: createValues,
            ...input,
        },
        operationId: 'northstar.app:operation.inventory_transaction_create',
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    const omittedRecordId = (0, node_crypto_1.randomUUID)();
    await strict_1.default.rejects(invokeCreate(omittedRecordId, {}), (error) => {
        strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
        strict_1.default.equal(error.code, 'MODULE_REQUIRED_SYSTEM_INPUT_MISSING');
        strict_1.default.equal(error.subjectId, 'legalEntityId');
        return true;
    });
    const omitted = await pool.query(`SELECT count(*)::text AS count
       FROM north_star_module.${transaction.physicalTableName}
      WHERE tenant_id = $1 AND environment_id = $2
        AND "${transaction.recordIdentity.column}" = $3`, [
        runtime.identity.tenantId,
        runtime.identity.environmentId,
        omittedRecordId,
    ]);
    strict_1.default.equal(omitted.rows[0]?.count, '0', 'omission neither defaults nor inserts a partial row');
    const recordId = (0, node_crypto_1.randomUUID)();
    const idempotencyKey = (0, node_crypto_1.randomUUID)();
    const created = await invokeCreate(recordId, { legalEntityId }, idempotencyKey);
    strict_1.default.equal(created.outcome, 'succeeded');
    const replayed = await invokeCreate(recordId, { legalEntityId }, idempotencyKey);
    strict_1.default.deepEqual(replayed.trust, created.trust, 'the same effective input retains one stable idempotency identity');
    await strict_1.default.rejects(invokeCreate(recordId, { legalEntityId: (0, node_crypto_1.randomUUID)() }, idempotencyKey), (error) => {
        strict_1.default.ok(error instanceof postgres_trust_service_js_1.TrustEvidenceError);
        strict_1.default.equal(error.code, 'SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT');
        return true;
    });
    const stored = await pool.query(`SELECT "${transaction.legalEntity.column}"::text AS legal_entity_id
       FROM north_star_module.${transaction.physicalTableName}
      WHERE tenant_id = $1 AND environment_id = $2
        AND "${transaction.recordIdentity.column}" = $3`, [runtime.identity.tenantId, runtime.identity.environmentId, recordId]);
    strict_1.default.deepEqual(stored.rows, [{ legal_entity_id: legalEntityId }]);
    const unscopedValues = {
        'northstar.app:field.legal_entity_code': 'LE-UNSCOPED-TWIN',
        'northstar.app:field.legal_entity_is_default': false,
        'northstar.app:field.legal_entity_name': 'Unscoped admission twin',
        'northstar.app:field.legal_entity_status': master.legalEntityMaster.activeStatusValue,
    };
    const invokeUnscopedCreate = (unscopedRecordId, extra, createValues = unscopedValues) => runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: {
            recordId: unscopedRecordId,
            relations: {},
            values: createValues,
            ...extra,
        },
        operationId: 'northstar.app:operation.legal_entity_create',
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    await strict_1.default.rejects(invokeUnscopedCreate((0, node_crypto_1.randomUUID)(), { legalEntityId }), (error) => {
        strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
        strict_1.default.equal(error.code, 'MODULE_INPUT_MALFORMED');
        return true;
    });
    strict_1.default.equal((await invokeUnscopedCreate((0, node_crypto_1.randomUUID)(), {})).outcome, 'succeeded', 'the unscoped refusal is discriminating rather than a create wall');
    const statusColumn = master.columns.find((column) => column.physicalName === master.legalEntityMaster?.fieldColumns.status);
    strict_1.default.ok(statusColumn);
    const inactiveStatus = statusColumn.fieldContract.enumOptionIds.find((optionId) => optionId !== master.legalEntityMaster?.activeStatusValue);
    strict_1.default.ok(inactiveStatus);
    const inactiveRecordId = (0, node_crypto_1.randomUUID)();
    const inactiveIdempotencyKey = (0, node_crypto_1.randomUUID)();
    // The server numbers each draft, so the twin needs no number of its own.
    const inactiveValues = values;
    await pool.query(`UPDATE north_star_module.${master.physicalTableName}
        SET "${master.legalEntityMaster.fieldColumns.status}" = $1
      WHERE tenant_id = $2 AND environment_id = $3
        AND "${master.recordIdentity.column}" = $4`, [
        inactiveStatus,
        runtime.identity.tenantId,
        runtime.identity.environmentId,
        legalEntityId,
    ]);
    try {
        await strict_1.default.rejects(invokeCreate(inactiveRecordId, { legalEntityId }, inactiveIdempotencyKey, inactiveValues), (error) => {
            strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
            strict_1.default.equal(error.code, 'MODULE_LEGAL_ENTITY_CREATE_INACTIVE');
            strict_1.default.equal(error.subjectId, legalEntityId);
            return true;
        });
        const refused = await pool.query(`SELECT count(*)::text AS count
         FROM north_star_module.${transaction.physicalTableName}
        WHERE tenant_id = $1 AND environment_id = $2
          AND "${transaction.recordIdentity.column}" = $3`, [
            runtime.identity.tenantId,
            runtime.identity.environmentId,
            inactiveRecordId,
        ]);
        strict_1.default.equal(refused.rows[0]?.count, '0');
    }
    finally {
        await pool.query(`UPDATE north_star_module.${master.physicalTableName}
          SET "${master.legalEntityMaster.fieldColumns.status}" = $1
        WHERE tenant_id = $2 AND environment_id = $3
          AND "${master.recordIdentity.column}" = $4`, [
            master.legalEntityMaster.activeStatusValue,
            runtime.identity.tenantId,
            runtime.identity.environmentId,
            legalEntityId,
        ]);
    }
    strict_1.default.equal((await invokeCreate(inactiveRecordId, { legalEntityId }, inactiveIdempotencyKey, inactiveValues)).outcome, 'succeeded', 'the identical request is admitted after the business-status fact changes from inactive to active');
    const invokeArchive = (archivedLegalEntityId) => {
        const input = Object.freeze({
            expectedRevision: 1,
            recordId: archivedLegalEntityId,
        });
        const operationId = 'northstar.app:operation.legal_entity_archive';
        return runtime.entry.run({ headers: { authorization: 'local' } }, (view) => runtime.operationGateway.invoke(view, {
            confirmationGrant: runtime.operationMediation.issueConfirmationGrant(view, operationId, input),
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            input,
            operationId,
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        }, runtime.operationMediation.issueInvocation(view, 'UI')));
    };
    const createLegalEntity = (legalEntityRecordId, code, name) => invokeUnscopedCreate(legalEntityRecordId, {}, {
        ...unscopedValues,
        'northstar.app:field.legal_entity_code': code,
        'northstar.app:field.legal_entity_name': name,
    });
    const lockLegalEntity = async (lockedLegalEntityId) => {
        const blocker = await pool.connect();
        await blocker.query('BEGIN');
        await blocker.query(`SELECT 1
         FROM north_star_module.${master.physicalTableName}
        WHERE tenant_id = $1 AND environment_id = $2
          AND "${master.recordIdentity.column}" = $3
        FOR UPDATE`, [
            runtime.identity.tenantId,
            runtime.identity.environmentId,
            lockedLegalEntityId,
        ]);
        return blocker;
    };
    const archiveFirstLegalEntityId = (0, node_crypto_1.randomUUID)();
    await createLegalEntity(archiveFirstLegalEntityId, 'LE-ARCHIVE-FIRST', 'Archive-first legal entity');
    const archiveFirstRecordId = (0, node_crypto_1.randomUUID)();
    const archiveFirstIdempotencyKey = (0, node_crypto_1.randomUUID)();
    const archiveFirstBlocker = await lockLegalEntity(archiveFirstLegalEntityId);
    let archiveFirstBlockerOpen = true;
    let archiveFirstAttempt;
    let archiveFirstCreate;
    try {
        archiveFirstAttempt = invokeArchive(archiveFirstLegalEntityId);
        void archiveFirstAttempt.catch(() => undefined);
        await waitForLegalEntityMasterLockWaiters(pool, master.physicalTableName, 1);
        archiveFirstCreate = invokeCreate(archiveFirstRecordId, { legalEntityId: archiveFirstLegalEntityId }, archiveFirstIdempotencyKey, values);
        void archiveFirstCreate.catch(() => undefined);
        await waitForLegalEntityMasterLockWaiters(pool, master.physicalTableName, 2);
        await archiveFirstBlocker.query('COMMIT');
        archiveFirstBlockerOpen = false;
        strict_1.default.equal((await archiveFirstAttempt).outcome, 'succeeded');
        await strict_1.default.rejects(archiveFirstCreate, (error) => {
            strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
            strict_1.default.equal(error.code, 'MODULE_LEGAL_ENTITY_CREATE_INACTIVE');
            strict_1.default.equal(error.subjectId, archiveFirstLegalEntityId);
            return true;
        });
    }
    finally {
        if (archiveFirstBlockerOpen) {
            await archiveFirstBlocker.query('ROLLBACK');
        }
        archiveFirstBlocker.release();
        await Promise.allSettled([archiveFirstAttempt, archiveFirstCreate].filter((attempt) => attempt !== undefined));
    }
    const archiveFirstState = await pool.query(`SELECT "${master.legalEntityMaster.fieldColumns.status}"::text AS status,
            "${master.archive.archivedAtColumn}" IS NOT NULL AS archived,
            (SELECT count(*)::text
               FROM north_star_module.${transaction.physicalTableName}
              WHERE tenant_id = $1 AND environment_id = $2
                AND "${transaction.recordIdentity.column}" = $4) AS business_rows,
            (SELECT count(*)::text
               FROM platform.semantic_operation_receipts
              WHERE tenant_id = $1 AND environment_id = $2
                AND action_id = 'northstar.app:operation.inventory_transaction_create'
                AND idempotency_key = $5) AS receipts
       FROM north_star_module.${master.physicalTableName}
      WHERE tenant_id = $1 AND environment_id = $2
        AND "${master.recordIdentity.column}" = $3`, [
        runtime.identity.tenantId,
        runtime.identity.environmentId,
        archiveFirstLegalEntityId,
        archiveFirstRecordId,
        archiveFirstIdempotencyKey,
    ]);
    strict_1.default.deepEqual(archiveFirstState.rows, [
        {
            archived: true,
            business_rows: '0',
            receipts: '0',
            status: master.legalEntityMaster.activeStatusValue,
        },
    ]);
    const createFirstLegalEntityId = (0, node_crypto_1.randomUUID)();
    await createLegalEntity(createFirstLegalEntityId, 'LE-CREATE-FIRST', 'Create-first legal entity');
    const createFirstBlocker = await lockLegalEntity(createFirstLegalEntityId);
    let createFirstBlockerOpen = true;
    let createFirstAttempt;
    let createFirstArchive;
    try {
        createFirstAttempt = invokeCreate((0, node_crypto_1.randomUUID)(), { legalEntityId: createFirstLegalEntityId }, (0, node_crypto_1.randomUUID)(), values);
        void createFirstAttempt.catch(() => undefined);
        await waitForLegalEntityMasterLockWaiters(pool, master.physicalTableName, 1);
        createFirstArchive = invokeArchive(createFirstLegalEntityId);
        void createFirstArchive.catch(() => undefined);
        await waitForLegalEntityMasterLockWaiters(pool, master.physicalTableName, 2);
        await createFirstBlocker.query('COMMIT');
        createFirstBlockerOpen = false;
        strict_1.default.equal((await createFirstAttempt).outcome, 'succeeded');
        strict_1.default.equal((await createFirstArchive).outcome, 'succeeded');
    }
    finally {
        if (createFirstBlockerOpen) {
            await createFirstBlocker.query('ROLLBACK');
        }
        createFirstBlocker.release();
        await Promise.allSettled([createFirstAttempt, createFirstArchive].filter((attempt) => attempt !== undefined));
    }
    const postArchiveRecordId = (0, node_crypto_1.randomUUID)();
    const postArchiveIdempotencyKey = (0, node_crypto_1.randomUUID)();
    await strict_1.default.rejects(invokeCreate(postArchiveRecordId, { legalEntityId: createFirstLegalEntityId }, postArchiveIdempotencyKey, values), (error) => {
        strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
        strict_1.default.equal(error.code, 'MODULE_LEGAL_ENTITY_CREATE_INACTIVE');
        strict_1.default.equal(error.subjectId, createFirstLegalEntityId);
        return true;
    });
    const postArchivePersistence = await pool.query(`SELECT
       (SELECT count(*)::text
          FROM north_star_module.${transaction.physicalTableName}
         WHERE tenant_id = $1 AND environment_id = $2
           AND "${transaction.recordIdentity.column}" = $3) AS business_rows,
       (SELECT count(*)::text
          FROM platform.semantic_operation_receipts
         WHERE tenant_id = $1 AND environment_id = $2
           AND action_id = 'northstar.app:operation.inventory_transaction_create'
           AND idempotency_key = $4) AS receipts`, [
        runtime.identity.tenantId,
        runtime.identity.environmentId,
        postArchiveRecordId,
        postArchiveIdempotencyKey,
    ]);
    strict_1.default.deepEqual(postArchivePersistence.rows, [
        { business_rows: '0', receipts: '0' },
    ]);
}
async function waitForLegalEntityMasterLockWaiters(pool, physicalTableName, expected) {
    const deadline = process.hrtime.bigint() + 10000000000n;
    while (process.hrtime.bigint() < deadline) {
        const waiting = await pool.query(`SELECT count(*)::text AS count
         FROM pg_catalog.pg_stat_activity
        WHERE datname = current_database()
          AND wait_event_type = 'Lock'
          AND query LIKE $1
          AND query LIKE '%FOR NO KEY UPDATE%'`, [`%${physicalTableName}%`]);
        if (Number(waiting.rows[0]?.count ?? 0) >= expected)
            return;
        await new Promise((resolveImmediate) => setImmediate(resolveImmediate));
    }
    throw new Error(`expected ${expected} provider transaction(s) waiting on legal-entity master ${physicalTableName}`);
}
async function assertInventoryPostingCapabilityRoute(pool, runtime, compiledApplication) {
    const compiled = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled;
    const storage = storageTarget(compiled);
    const postingScenario = (0, release_verification_service_js_1.releaseVerificationBinding)(compiled).plan.scenarios.find((scenario) => scenario.kind === 'declaredEvidence' &&
        scenario.assertionId ===
            'northstar.app:assertion.inventory_transaction_post_refusal');
    strict_1.default.ok(postingScenario);
    const executedProbe = await pool.query(`SELECT count(*)::text AS count
       FROM platform.tenant_release_admissions AS admission
       JOIN platform.release_verification_results AS result
         ON result.tenant_id = admission.tenant_id
        AND result.environment_id = admission.environment_id
        AND result.verification_evidence_id = admission.verification_evidence_id
      WHERE admission.tenant_id = $1
        AND admission.environment_id = $2
        AND admission.release_id = $3
        AND result.scenario_id = $4`, [
        runtime.identity.tenantId,
        runtime.identity.environmentId,
        runtime.activeReleaseId,
        postingScenario.scenarioId,
    ]);
    strict_1.default.deepEqual(executedProbe.rows, [{ count: '1' }], 'the capability refusal has an executed result rather than a derivation or skip');
    const transaction = requiredStorageEntity(storage, 'inventory_transaction');
    const movement = requiredStorageEntity(storage, 'inventory_movement');
    strict_1.default.ok(transaction.legalEntity);
    const legalEntityId = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
    const itemId = (0, node_crypto_1.randomUUID)();
    const locationId = (0, node_crypto_1.randomUUID)();
    const transactionId = (0, node_crypto_1.randomUUID)();
    const lineId = (0, node_crypto_1.randomUUID)();
    const suffix = transactionId.slice(0, 8);
    const effectiveAt = new Date().toISOString();
    // A stock document posts as its own source (INVENTORY-PARITY).
    const sourceId = transactionId;
    const create = (operationId, recordId, values, options = {}) => runtime.entry.run({ headers: { authorization: 'postroute-control' } }, (view) => runtime.operationGateway.invoke(view, {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: {
            ...(options.legalEntityId
                ? { legalEntityId: options.legalEntityId }
                : {}),
            recordId,
            relations: options.relations ?? {},
            values,
        },
        operationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    strict_1.default.equal((await create('northstar.app:operation.item_create', itemId, {
        'northstar.app:field.item_base_unit': 'EA',
        'northstar.app:field.item_description': 'Posting route control item',
        'northstar.app:field.item_name': `Posting route ${suffix}`,
        'northstar.app:field.item_sku': `POST-${suffix}`,
    })).outcome, 'succeeded');
    strict_1.default.equal((await create('northstar.app:operation.location_create', locationId, {
        'northstar.app:field.location_code': `POST-${suffix}`,
        'northstar.app:field.location_name': `Posting route ${suffix}`,
        'northstar.app:field.location_type': 'northstar.app:option.warehouse',
    })).outcome, 'succeeded');
    const createdTransaction = await create('northstar.app:operation.inventory_transaction_create', transactionId, {
        'northstar.app:field.inventory_transaction_actor_id': 'postroute-control',
        'northstar.app:field.inventory_transaction_effective_at': effectiveAt,
        'northstar.app:field.inventory_transaction_reason_code': 'adjustment',
        'northstar.app:field.inventory_transaction_reason_narrative': 'Registered capability route control',
        'northstar.app:field.inventory_transaction_recorded_at': effectiveAt,
        'northstar.app:field.inventory_transaction_source_id': sourceId,
        'northstar.app:field.inventory_transaction_source_type': 'inventoryTransaction',
        'northstar.app:field.inventory_transaction_state': 'northstar.app:option.inventory_transaction_state_draft',
        'northstar.app:field.inventory_transaction_type': 'northstar.app:option.inventory_transaction_type_adjustment',
    }, { legalEntityId });
    strict_1.default.equal(createdTransaction.readBack?.revision, 1);
    strict_1.default.equal((await create('northstar.app:operation.inventory_transaction_line_create', lineId, {
        'northstar.app:field.inventory_transaction_line_from_location_id': null,
        'northstar.app:field.inventory_transaction_line_item_id': itemId,
        'northstar.app:field.inventory_transaction_line_line_number': '1',
        'northstar.app:field.inventory_transaction_line_quantity': '7',
        'northstar.app:field.inventory_transaction_line_to_location_id': locationId,
        'northstar.app:field.inventory_transaction_line_unit_id': 'EA',
    }, {
        legalEntityId,
        relations: {
            'northstar.app:relation.inventory_transaction_line_transaction': transactionId,
        },
    })).outcome, 'succeeded');
    const idempotencyKey = (0, node_crypto_1.randomUUID)();
    const input = Object.freeze({ expectedRevision: 1, recordId: transactionId });
    const grants = [];
    const post = () => runtime.entry.run({ headers: { authorization: 'postroute-control' } }, (view) => {
        const confirmationGrant = runtime.operationMediation.issueConfirmationGrant(view, 'northstar.app:operation.inventory_transaction_post', input);
        grants.push(confirmationGrant);
        return runtime.operationGateway.invoke(view, {
            confirmationGrant,
            idempotencyKey,
            input,
            operationId: 'northstar.app:operation.inventory_transaction_post',
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        }, runtime.operationMediation.issueInvocation(view, 'UI'));
    });
    const posted = await post();
    const replayed = await post();
    strict_1.default.equal(posted.outcome, 'succeeded');
    strict_1.default.equal(posted.readBack?.revision, 2);
    strict_1.default.deepEqual(replayed.trust, posted.trust);
    // COUNT-BOOKS-1: every yes to a stock document names itself, so the page
    // that is rendered again carries another grant. What it does is done once:
    // the second answer is the first one's, and one movement stands below.
    strict_1.default.equal(new Set(grants).size, 2, 'each yes is a confirmation of its own');
    strict_1.default.equal(replayed.outcome, 'succeeded');
    strict_1.default.deepEqual(replayed.readBack, posted.readBack);
    const movementSourceColumn = requiredStorageColumn(movement, 'inventory_movement_source_id');
    const movementQuantityColumn = requiredStorageColumn(movement, 'inventory_movement_quantity_delta');
    const movements = await pool.query(`SELECT ${quoteSqlIdentifier(movementQuantityColumn)}::text AS quantity
       FROM north_star_module.${quoteSqlIdentifier(movement.physicalTableName)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoteSqlIdentifier(movementSourceColumn)} = $3`, [runtime.identity.tenantId, runtime.identity.environmentId, sourceId]);
    strict_1.default.deepEqual(movements.rows, [{ quantity: '7.000000000000000000' }], 'the registered route appends one movement and replay appends none');
    const stateColumn = requiredStorageColumn(transaction, 'inventory_transaction_state');
    const storedTransaction = await pool.query(`SELECT ${quoteSqlIdentifier(transaction.optimisticRevision.column)}::integer AS revision,
            ${quoteSqlIdentifier(stateColumn)}::text AS state
       FROM north_star_module.${quoteSqlIdentifier(transaction.physicalTableName)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoteSqlIdentifier(transaction.recordIdentity.column)} = $3`, [runtime.identity.tenantId, runtime.identity.environmentId, transactionId]);
    strict_1.default.deepEqual(storedTransaction.rows, [
        {
            revision: 2,
            state: 'northstar.app:option.inventory_transaction_state_posted',
        },
    ]);
}
async function assertInventoryPostingAuthorizationBoundaries(pool, runtime, compiledApplication) {
    const compiled = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled;
    const storage = storageTarget(compiled);
    const transaction = requiredStorageEntity(storage, 'inventory_transaction');
    const movement = requiredStorageEntity(storage, 'inventory_movement');
    const legalEntity = requiredStorageEntity(storage, 'legal_entity');
    strict_1.default.ok(transaction.legalEntity);
    strict_1.default.ok(legalEntity.legalEntityMaster);
    const tenantEnvironment = [
        runtime.identity.tenantId,
        runtime.identity.environmentId,
    ];
    const role = await pool.query(`SELECT role_id
       FROM platform.current_policy_roles
      WHERE tenant_id = $1 AND environment_id = $2
        AND role_key = 'local-demo-full-release'`, tenantEnvironment);
    const roleId = role.rows[0]?.role_id;
    strict_1.default.ok(roleId);
    const membership = await pool.query(`SELECT membership_id
       FROM platform.current_policy_memberships
      WHERE tenant_id = $1 AND environment_id = $2
        AND principal_id = $3 AND role_id = $4`, [...tenantEnvironment, runtime.identity.principalId, roleId]);
    const membershipId = membership.rows[0]?.membership_id;
    strict_1.default.ok(membershipId);
    const readPermission = 'northstar.app:permission.inventory_transaction_read';
    const postOperation = 'northstar.app:operation.inventory_transaction_post';
    const entityA = composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
    const entityB = (0, node_crypto_1.randomUUID)();
    const itemId = (0, node_crypto_1.randomUUID)();
    const locationId = (0, node_crypto_1.randomUUID)();
    const create = (operationId, recordId, values, options = {}) => runtime.entry.run({ headers: { authorization: 'auth-review' } }, (view) => runtime.operationGateway.invoke(view, {
        confirmationGrant: null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: {
            ...(options.legalEntityId
                ? { legalEntityId: options.legalEntityId }
                : {}),
            recordId,
            relations: options.relations ?? {},
            values,
        },
        operationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    const setReadGrant = (revoked) => pool.query(`UPDATE platform.current_policy_permission_grants
          SET revoked_at = CASE WHEN $5::boolean THEN clock_timestamp() ELSE NULL END
        WHERE tenant_id = $1 AND environment_id = $2 AND role_id = $3
          AND permission_id = $4`, [...tenantEnvironment, roleId, readPermission, revoked]);
    const setMembershipScope = (legalEntityId) => pool.query(`UPDATE platform.current_policy_memberships
          SET legal_entity_id = $4
        WHERE tenant_id = $1 AND environment_id = $2 AND membership_id = $3`, [...tenantEnvironment, membershipId, legalEntityId]);
    const seedDraft = async (legalEntityId, label) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        const lineId = (0, node_crypto_1.randomUUID)();
        // A stock document posts as its own source (INVENTORY-PARITY).
        const sourceId = recordId;
        const effectiveAt = new Date().toISOString();
        await create('northstar.app:operation.inventory_transaction_create', recordId, {
            'northstar.app:field.inventory_transaction_actor_id': 'auth-review',
            'northstar.app:field.inventory_transaction_effective_at': effectiveAt,
            'northstar.app:field.inventory_transaction_reason_code': 'adjustment',
            'northstar.app:field.inventory_transaction_reason_narrative': `Focused authorization review regression (${label})`,
            'northstar.app:field.inventory_transaction_recorded_at': effectiveAt,
            'northstar.app:field.inventory_transaction_source_id': sourceId,
            'northstar.app:field.inventory_transaction_source_type': 'inventoryTransaction',
            'northstar.app:field.inventory_transaction_state': 'northstar.app:option.inventory_transaction_state_draft',
            'northstar.app:field.inventory_transaction_type': 'northstar.app:option.inventory_transaction_type_adjustment',
        }, { legalEntityId });
        await create('northstar.app:operation.inventory_transaction_line_create', lineId, {
            'northstar.app:field.inventory_transaction_line_from_location_id': null,
            'northstar.app:field.inventory_transaction_line_item_id': itemId,
            'northstar.app:field.inventory_transaction_line_line_number': '1',
            'northstar.app:field.inventory_transaction_line_quantity': '3',
            'northstar.app:field.inventory_transaction_line_to_location_id': locationId,
            'northstar.app:field.inventory_transaction_line_unit_id': 'EA',
        }, {
            legalEntityId,
            relations: {
                'northstar.app:relation.inventory_transaction_line_transaction': recordId,
            },
        });
        return Object.freeze({
            input: Object.freeze({ expectedRevision: 1, recordId }),
            recordId,
            sourceId,
        });
    };
    const post = (draft, input = draft.input) => runtime.entry.run({ headers: { authorization: 'auth-review' } }, (view) => runtime.operationGateway.invoke(view, {
        confirmationGrant: runtime.operationMediation.issueConfirmationGrant(view, postOperation, input),
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        input: input,
        operationId: postOperation,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    const movementCount = async (sourceId) => {
        const sourceColumn = requiredStorageColumn(movement, 'inventory_movement_source_id');
        const result = await pool.query(`SELECT count(*)::text AS count
         FROM north_star_module.${quoteSqlIdentifier(movement.physicalTableName)}
        WHERE tenant_id = $1 AND environment_id = $2
          AND ${quoteSqlIdentifier(sourceColumn)} = $3`, [...tenantEnvironment, sourceId]);
        return Number(result.rows[0]?.count ?? '0');
    };
    const revision = async (recordId) => {
        const result = await pool.query(`SELECT ${quoteSqlIdentifier(transaction.optimisticRevision.column)}::integer AS revision
         FROM north_star_module.${quoteSqlIdentifier(transaction.physicalTableName)}
        WHERE tenant_id = $1 AND environment_id = $2
          AND ${quoteSqlIdentifier(transaction.recordIdentity.column)} = $3`, [...tenantEnvironment, recordId]);
        strict_1.default.equal(result.rows.length, 1);
        return result.rows[0].revision;
    };
    const policyVersion = async () => {
        const result = await pool.query(`SELECT policy_version::text AS policy_version
         FROM platform.current_policy_epochs
        WHERE tenant_id = $1 AND environment_id = $2`, tenantEnvironment);
        return `northstar.current-policy/${result.rows[0]?.policy_version ?? '0'}`;
    };
    const rejectionCount = async (outcome) => {
        const result = await pool.query(`SELECT count(*)::text AS count FROM platform.trust_action_invocations
        WHERE tenant_id = $1 AND environment_id = $2 AND outcome = $3`, [...tenantEnvironment, outcome]);
        return Number(result.rows[0]?.count ?? '0');
    };
    const assertOneRejection = async (before, outcome, actionId, failureCode, forbidden) => {
        strict_1.default.equal(await rejectionCount(outcome), before + 1);
        const evidence = await pool.query(`SELECT action_id, failure_code, metadata, policy_inputs, policy_version
         FROM platform.trust_action_invocations
        WHERE tenant_id = $1 AND environment_id = $2 AND outcome = $3
        ORDER BY recorded_at DESC, invocation_id DESC
        LIMIT 1`, [...tenantEnvironment, outcome]);
        strict_1.default.equal(evidence.rows[0]?.action_id, actionId);
        strict_1.default.equal(evidence.rows[0]?.failure_code, failureCode);
        strict_1.default.equal(evidence.rows[0]?.policy_version, await policyVersion());
        const serialized = JSON.stringify([
            evidence.rows[0]?.metadata,
            evidence.rows[0]?.policy_inputs,
        ]);
        for (const value of forbidden)
            strict_1.default.doesNotMatch(serialized, new RegExp(value, 'u'));
    };
    const readBackQuery = 'northstar.app:query.inventory_transaction_get';
    const unavailable = {
        code: 'INVENTORY_DOCUMENT_UNAVAILABLE',
        message: 'Unavailable',
    };
    let revocationTriggerInstalled = false;
    try {
        await create('northstar.app:operation.item_create', itemId, {
            'northstar.app:field.item_base_unit': 'EA',
            'northstar.app:field.item_description': 'AUTH review item',
            'northstar.app:field.item_name': `AUTH review ${itemId.slice(0, 8)}`,
            'northstar.app:field.item_sku': `AUTH-${itemId.slice(0, 8)}`,
        });
        await create('northstar.app:operation.location_create', locationId, {
            'northstar.app:field.location_code': `AUTH-${locationId.slice(0, 8)}`,
            'northstar.app:field.location_name': 'AUTH review location',
            'northstar.app:field.location_type': 'northstar.app:option.warehouse',
        });
        await create('northstar.app:operation.legal_entity_create', entityB, {
            'northstar.app:field.legal_entity_code': `AUTH-${entityB.slice(0, 8)}`,
            'northstar.app:field.legal_entity_is_default': false,
            'northstar.app:field.legal_entity_name': 'AUTH review entity B',
            'northstar.app:field.legal_entity_status': legalEntity.legalEntityMaster.activeStatusValue,
        });
        const missingRead = await seedDraft(entityA, 'MISSING-READ');
        await setReadGrant(true);
        const missingReadDenied = await rejectionCount('DENIED');
        await strict_1.default.rejects(post(missingRead), unavailable);
        strict_1.default.equal(await movementCount(missingRead.sourceId), 0);
        strict_1.default.equal(await revision(missingRead.recordId), 1);
        await assertOneRejection(missingReadDenied, 'DENIED', readBackQuery, 'SEMANTIC_QUERY_POLICY_DENIED', [missingRead.recordId, missingRead.sourceId]);
        await setReadGrant(false);
        const scopedA = await seedDraft(entityA, 'ENTITY-A');
        const scopedB = await seedDraft(entityB, 'ENTITY-B');
        await setMembershipScope(entityA);
        const allowedA = await post(scopedA);
        strict_1.default.equal(allowedA.outcome, 'succeeded');
        strict_1.default.equal(allowedA.readBack?.revision, 2);
        const foreignRejected = await rejectionCount('FAILED');
        await strict_1.default.rejects(post(scopedB), unavailable);
        strict_1.default.equal(await movementCount(scopedB.sourceId), 0);
        strict_1.default.equal(await revision(scopedB.recordId), 1);
        await assertOneRejection(foreignRejected, 'FAILED', postOperation, unavailable.code, [scopedB.recordId, entityB]);
        await strict_1.default.rejects(post(scopedA, { ...scopedA.input, legalEntityId: entityA }), semantic_operation_gateway_js_1.MalformedSemanticOperationRequestError);
        const afterCommit = await seedDraft(entityA, 'AFTER-COMMIT');
        await pool.query(`CREATE FUNCTION platform.auth_review_revoke_read_after_post()
       RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
       SET search_path = pg_catalog, platform AS $$ BEGIN
         UPDATE platform.current_policy_permission_grants
            SET revoked_at = clock_timestamp()
          WHERE tenant_id = NEW.tenant_id
            AND environment_id = NEW.environment_id
            AND permission_id = 'northstar.app:permission.inventory_transaction_read'
            AND revoked_at IS NULL;
         RETURN NEW;
       END $$`);
        await pool.query(`CREATE TRIGGER auth_review_revoke_read_after_post
       AFTER INSERT ON platform.semantic_operation_receipts
       FOR EACH ROW EXECUTE FUNCTION platform.auth_review_revoke_read_after_post()`);
        revocationTriggerInstalled = true;
        const committedDenied = await rejectionCount('DENIED');
        const committed = await post(afterCommit);
        strict_1.default.equal(committed.outcome, 'succeeded');
        strict_1.default.equal(committed.readBack, null);
        strict_1.default.ok(committed.trust);
        strict_1.default.equal(await movementCount(afterCommit.sourceId), 1);
        strict_1.default.equal(await revision(afterCommit.recordId), 2);
        await assertOneRejection(committedDenied, 'DENIED', readBackQuery, 'SEMANTIC_QUERY_POLICY_DENIED', [afterCommit.recordId, afterCommit.sourceId]);
    }
    finally {
        if (revocationTriggerInstalled) {
            await pool.query('DROP TRIGGER auth_review_revoke_read_after_post ON platform.semantic_operation_receipts');
            await pool.query('DROP FUNCTION platform.auth_review_revoke_read_after_post()');
        }
        await setReadGrant(false);
        await setMembershipScope(null);
    }
}
function requiredStorageEntity(storage, localId) {
    const matches = storage.entities.filter((entity) => entity.entityId.endsWith(`:entity.${localId}`));
    strict_1.default.equal(matches.length, 1);
    return matches[0];
}
function requiredStorageColumn(entity, localId) {
    const matches = entity.columns.filter((column) => column.canonicalFieldId.endsWith(`:field.${localId}`));
    strict_1.default.equal(matches.length, 1);
    return matches[0].physicalName;
}
function quoteSqlIdentifier(value) {
    strict_1.default.match(value, /^[a-z][a-z0-9_]{0,62}$/u);
    return `"${value}"`;
}
async function assertVerificationFieldOriginCreates(pool, runtime, compiledApplication) {
    const compiled = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled;
    const storage = storageTarget(compiled);
    const requiredSources = new Set([
        'northstar.app:entity.inventory_transaction_line',
        'northstar.app:entity.stock_count',
        'northstar.app:entity.stock_count_line',
    ]);
    const requiredFieldRelations = storage.relations.filter((relation) => requiredSources.has(relation.sourceEntityId) &&
        relation.relationColumn.origin === 'field' &&
        !relation.relationColumn.nullable);
    strict_1.default.equal(requiredFieldRelations.length, 3);
    const quoted = (identifier) => `"${identifier.replaceAll('"', '""')}"`;
    for (const relation of requiredFieldRelations) {
        const source = storage.entities.find((entity) => entity.entityId === relation.sourceEntityId);
        const target = storage.entities.find((entity) => entity.entityId === relation.targetEntityId);
        strict_1.default.ok(source);
        strict_1.default.ok(target);
        const join = relation.foreignKey.sourceColumns
            .map((sourceColumn, index) => `target.${quoted(relation.foreignKey.targetColumns[index])} = source.${quoted(sourceColumn)}`)
            .join(' AND ');
        const rows = await pool.query(`SELECT source.${quoted(relation.relationColumn.physicalName)}::text AS reference_id,
              target.${quoted(target.recordIdentity.column)}::text AS target_id
         FROM north_star_module.${quoted(source.physicalTableName)} AS source
         LEFT JOIN north_star_module.${quoted(target.physicalTableName)} AS target
           ON ${join}
        WHERE source.tenant_id = $1
          AND source.environment_id = $2
          AND source.${quoted(source.archive.archivedAtColumn)} IS NOT NULL
          AND source.${quoted(relation.relationColumn.physicalName)} IS NOT NULL`, [runtime.identity.tenantId, runtime.identity.environmentId]);
        strict_1.default.ok(rows.rows.length > 0, `${relation.sourceEntityId} produced no archived verification record`);
        strict_1.default.equal(rows.rows.every((row) => row.reference_id === row.target_id), true, `${relation.relationId} did not persist its arranged target UUID`);
    }
    const transactionLine = storage.entities.find((entity) => entity.entityId === 'northstar.app:entity.inventory_transaction_line');
    strict_1.default.ok(transactionLine);
    const optionalFieldRelations = storage.relations.filter((relation) => relation.sourceEntityId === transactionLine.entityId &&
        relation.relationColumn.origin === 'field' &&
        relation.relationColumn.nullable);
    strict_1.default.equal(optionalFieldRelations.length, 2);
    const unset = await pool.query(`SELECT count(*)::text AS count
       FROM north_star_module.${quoted(transactionLine.physicalTableName)}
      WHERE tenant_id = $1
        AND environment_id = $2
        AND ${quoted(transactionLine.archive.archivedAtColumn)} IS NOT NULL
        AND ${optionalFieldRelations
        .map((relation) => `${quoted(relation.relationColumn.physicalName)} IS NULL`)
        .join(' AND ')}`, [runtime.identity.tenantId, runtime.identity.environmentId]);
    strict_1.default.ok(Number(unset.rows[0]?.count ?? 0) > 0, 'ordinary verification creates must persist optional field-origin references as NULL');
}
async function assertExactPartitionEvidence(pool, runtime, evidenceId, evidence, binding) {
    strict_1.default.equal(evidence.schemaVersion, 'northstar.verification-result-set/v2');
    strict_1.default.ok('derivations' in evidence, 'admitted composed evidence carries a derivation array');
    const derivations = evidence.derivations;
    const executedScenarioIds = evidence.results.map((result) => result.scenarioId);
    const derivedScenarioIds = derivations.map((derivation) => derivation.scenarioId);
    strict_1.default.ok(evidence.results.length > 0, 'real PostgreSQL probes still ran');
    strict_1.default.ok(derivations.length > 0);
    strict_1.default.deepEqual([...executedScenarioIds, ...derivedScenarioIds].sort(), binding.plan.scenarios.map((scenario) => scenario.scenarioId).sort(), 'every plan scenario is executed or derived exactly once, by id');
    strict_1.default.equal(binding.plan.scenarios.some((scenario) => scenario.kind === 'resolverAuthority' &&
        scenario.entityId === 'northstar.app:entity.inventory_period_lock'), false, 'inventory_period_lock_resolve is absent from the plan, not reclassified as a derivation');
    strict_1.default.equal(derivations.filter((derivation) => derivation.reason.code ===
        'VERIFICATION_OPERATION_INPUT_UNCONSTRUCTABLE').length, 0, 'no create-input derivation remains after the derived input is executable');
    strict_1.default.equal(derivations.filter((derivation) => derivation.reason.code === 'VERIFICATION_NO_GENERIC_CREATE_OPERATION').length, derivations.length, 'every derivation is a missing generic create operation');
    const executedScenarioIdSet = new Set(executedScenarioIds);
    const holdScenarioIds = binding.plan.scenarios
        .filter((scenario) => scenario.entityId === 'northstar.app:entity.reservation')
        .map((scenario) => scenario.scenarioId);
    // `assertStockHoldVerificationCoverage` pins the count per entity.
    strict_1.default.ok(holdScenarioIds.length > 0);
    strict_1.default.equal(holdScenarioIds.every((scenarioId) => executedScenarioIdSet.has(scenarioId)), true, 'every stock hold verification scenario executes rather than becoming a derivation');
    strict_1.default.deepEqual([...executedScenarioIds, ...derivedScenarioIds].toSorted(), binding.plan.scenarios.map((scenario) => scenario.scenarioId).toSorted(), 'executed results and derivations partition the emitted plan exactly');
    strict_1.default.equal(new Set([...executedScenarioIds, ...derivedScenarioIds]).size, binding.plan.scenarios.length, 'no scenario is both executed and derived');
    assertIndependentConstructibilityPartition(binding.compiled, binding.plan, evidence);
    const constructibleResult = evidence.results[0];
    const derivationTemplate = derivations[0];
    strict_1.default.ok(constructibleResult);
    strict_1.default.ok(derivationTemplate);
    const constructibleScenario = binding.plan.scenarios.find((scenario) => scenario.scenarioId === constructibleResult.scenarioId);
    strict_1.default.ok(constructibleScenario);
    const mislabelledPartition = {
        derivations: [
            ...derivations,
            {
                reason: {
                    code: 'VERIFICATION_NO_GENERIC_CREATE_OPERATION',
                    entityId: constructibleScenario.entityId,
                    message: 'well-formed but false no-create derivation',
                },
                scenarioFingerprint: constructibleScenario.scenarioFingerprint,
                scenarioId: constructibleScenario.scenarioId,
                schemaVersion: derivationTemplate.schemaVersion,
            },
        ],
        results: evidence.results.filter((result) => result.scenarioId !== constructibleScenario.scenarioId),
    };
    strict_1.default.throws(() => assertIndependentConstructibilityPartition(binding.compiled, binding.plan, mislabelledPartition), new RegExp(`constructible scenario ${constructibleScenario.scenarioId} was recorded as derived`, 'u'), 'the independent oracle rejects a structurally valid derivation that mislabels a constructible scenario');
    strict_1.default.equal(derivations.some((derivation) => derivation.reason.code ===
        'VERIFICATION_OPERATION_INPUT_UNCONSTRUCTABLE'), false, 'the compiler-derived system input makes entity-owned scenarios executable');
    strict_1.default.ok(derivations.some((derivation) => derivation.reason.code === 'VERIFICATION_NO_GENERIC_CREATE_OPERATION' &&
        derivation.reason.entityId ===
            'northstar.app:entity.inventory_movement'), 'the append-only fact without a generic create operation is recorded as a derivation');
    const header = await pool.query(`SELECT evidence.evidence_version,
            evidence.execution_scope,
            evidence.skipped_scenario_ids,
            evidence.result_count,
            evidence.impact_analysis_derivation ->> 'schemaVersion'
              AS impact_analysis_version,
            jsonb_array_length(
              evidence.impact_analysis_derivation -> 'derivations'
            ) AS derived_count,
            evidence.impact_analysis_derivation
              - 'schemaVersion' - 'derivations' = '{}'::jsonb
              AS closed_document,
            (
              SELECT count(*)::text
                FROM platform.release_verification_results AS stored
               WHERE stored.tenant_id = evidence.tenant_id
                 AND stored.environment_id = evidence.environment_id
                 AND stored.verification_evidence_id =
                     evidence.verification_evidence_id
            ) AS stored_results
       FROM platform.release_verification_evidence AS evidence
      WHERE evidence.tenant_id = $1
        AND evidence.environment_id = $2
        AND evidence.verification_evidence_id = $3`, [runtime.identity.tenantId, runtime.identity.environmentId, evidenceId]);
    strict_1.default.deepEqual(header.rows[0], {
        closed_document: true,
        derived_count: derivations.length,
        evidence_version: 'northstar.verification-result-set/v2',
        execution_scope: 'EXACT_PARTITION',
        impact_analysis_version: 'northstar.verification-impact-analysis/v1',
        result_count: evidence.results.length,
        skipped_scenario_ids: [],
        stored_results: String(evidence.results.length),
    });
    strict_1.default.notEqual(header.rows[0]?.result_count, header.rows[0]?.derived_count, 'the executed counter and the derivation count are separate durable facts');
}
function equalNormalizedDefinition(left, right) {
    return (left.byteLength === right.byteLength &&
        left.every((value, index) => value === right[index]));
}
function assertStockHoldVerificationCoverage(compiledApplication) {
    const { plan } = (0, release_verification_service_js_1.releaseVerificationBinding)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled);
    for (const [local, count] of Object.entries({
        // CUSTOM-RESERVATION-SOURCE-1: the held-for record and line, each a
        // search exclusion.
        // LOT-SERIAL-2: its lot or serial number, one more.
        // BUILT-IN-OUT-1: less the archive restriction of the built-in order line.
        reservation: 16,
        reservation_balance: 10,
    })) {
        strict_1.default.equal(plan.scenarios.filter((scenario) => scenario.entityId === `northstar.app:entity.${local}`).length, count, `the stock hold entity ${local} contributes its measured verifier scenarios`);
    }
}
/** BOM-6a: the item fields the catalog's planning option adds that are not
 * searchable, each one search-exclusion scenario, read from the catalog
 * definition with and without the option (the product application's other
 * catalog options held). */
function catalogPlanningItemSearchExclusions() {
    const itemFields = (planning) => (0, definition_js_1.catalogModuleDefinition)('northstar.app', {
        catalogExtras: true,
        planning,
        replenishment: true,
        sellingPrices: true,
    }).fields.filter((field) => field.entity.targetId === 'northstar.app:entity.item');
    const without = new Set(itemFields(false).map((field) => field.fieldId));
    return itemFields(true).filter((field) => !without.has(field.fieldId) && !field.searchable).length;
}
function assertCatalogExtrasVerificationCoverage(compiledApplication) {
    const { plan } = (0, release_verification_service_js_1.releaseVerificationBinding)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled);
    for (const [local, count] of Object.entries({
        // CATALOG-EXTRAS: the inventory policy and reorder rule add each enum's
        // rejection and search exclusion to the item's 19. BOM-6a's planning
        // option adds one search exclusion per non-searchable item field it
        // declares (lead time, preferred supplier), counted from the definition.
        // LOT-SERIAL-2: Tracking adds its enum's rejection and search exclusion.
        item: 25 + catalogPlanningItemSearchExclusions(),
        // The alias: its walking slice (six evidence kinds), its folded
        // uniqueness, its kind's rejection and search exclusion, its typed
        // errors, its resolver, and its item's archive refused while it names it.
        item_alias: 12,
        // The company's reorder percentage adds one search exclusion.
        legal_entity: 14,
    })) {
        strict_1.default.equal(plan.scenarios.filter((scenario) => scenario.entityId === `northstar.app:entity.${local}`).length, count, `the catalog-extras entity ${local} contributes its measured verifier scenarios`);
    }
}
function assertPriceListVerificationCoverage(compiledApplication) {
    const { plan } = (0, release_verification_service_js_1.releaseVerificationBinding)((0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication).application.compiled);
    for (const [local, count] of Object.entries({
        // SALES-EXTRAS: a price list, its prices and its customers.
        price_list: 12,
        price_list_entry: 13,
        price_list_assignment: 11,
    })) {
        strict_1.default.equal(plan.scenarios.filter((scenario) => scenario.entityId === `northstar.app:entity.${local}`).length, count, `the price list entity ${local} contributes its measured verifier scenarios`);
    }
}
function assertIndependentConstructibilityPartition(compiled, plan, partition) {
    const storage = storageTarget(compiled);
    const operations = projectionPayload(compiled, index_js_3.PROJECTION_FAMILY_IDS.operationCatalog).operations;
    const createOperations = new Map(operations
        .filter((operation) => operation.effect.kind === 'createRecordEffect')
        .map((operation) => [operation.effect.entity.targetId, operation]));
    const unconstructibleByEntity = new Map();
    for (const entity of storage.entities) {
        const createOperation = createOperations.get(entity.entityId);
        if (!createOperation) {
            unconstructibleByEntity.set(entity.entityId, {
                kind: 'noCreateOperation',
            });
            continue;
        }
        const constructibleColumns = new Set();
        for (const field of createOperation.inputContract.fields) {
            const column = entity.columns.find((candidate) => candidate.canonicalFieldId === field.fieldId);
            if (column)
                constructibleColumns.add(column.physicalName);
        }
        for (const relationInput of createOperation.inputContract.relationInputs) {
            const relation = storage.relations.find((candidate) => candidate.sourceEntityId === entity.entityId &&
                candidate.relationId === relationInput.relationId);
            if (relation) {
                constructibleColumns.add(relation.relationColumn.physicalName);
            }
        }
        // SALES-PARITY: a document number is assigned by the create itself.
        for (const assigned of createOperation.inputContract.assignedFields ?? []) {
            const column = entity.columns.find((candidate) => candidate.canonicalFieldId === assigned.fieldId);
            if (column)
                constructibleColumns.add(column.physicalName);
        }
        const systemInput = createOperation.inputContract.systemInput;
        if (systemInput) {
            strict_1.default.deepEqual(systemInput, {
                argumentKey: 'legalEntityId',
                classification: 'INTERNAL',
                immutableAfterCreate: true,
                physicalColumn: entity.legalEntity?.column,
                required: true,
                valueKind: 'uuid',
            });
            constructibleColumns.add(systemInput.physicalColumn);
        }
        const requiredColumns = new Set(entity.columns
            .filter((column) => !column.nullable && column.defaultSemantics === 'none')
            .map((column) => column.physicalName));
        for (const relation of storage.relations) {
            if (relation.sourceEntityId === entity.entityId &&
                !relation.relationColumn.nullable) {
                requiredColumns.add(relation.relationColumn.physicalName);
            }
        }
        if (entity.legalEntity)
            requiredColumns.add(entity.legalEntity.column);
        const missingStorageColumns = new Set([...requiredColumns].filter((column) => !constructibleColumns.has(column)));
        if (missingStorageColumns.size > 0) {
            unconstructibleByEntity.set(entity.entityId, {
                kind: 'unconstructableInput',
                missingStorageColumns,
                operationId: createOperation.operationId,
            });
        }
    }
    const resultById = new Map(partition.results.map((result) => [result.scenarioId, result]));
    const derivationById = new Map((partition.derivations ?? []).map((derivation) => [
        derivation.scenarioId,
        derivation,
    ]));
    const expectedDerivedScenarioIds = [];
    const expectedExecutedScenarioIds = [];
    for (const scenario of plan.scenarios) {
        const reason = unconstructibleByEntity.get(scenario.entityId);
        const result = resultById.get(scenario.scenarioId);
        const derivation = derivationById.get(scenario.scenarioId);
        if (!reason) {
            strict_1.default.equal(derivation, undefined, `constructible scenario ${scenario.scenarioId} was recorded as derived`);
            strict_1.default.ok(result, `constructible scenario ${scenario.scenarioId} was not executed`);
            expectedExecutedScenarioIds.push(scenario.scenarioId);
            continue;
        }
        strict_1.default.equal(result, undefined, `underivable scenario ${scenario.scenarioId} was reported as executed`);
        strict_1.default.ok(derivation, `underivable scenario ${scenario.scenarioId} has no derivation`);
        strict_1.default.equal(derivation.reason.entityId, scenario.entityId);
        if (reason.kind === 'noCreateOperation') {
            strict_1.default.equal(derivation.reason.code, 'VERIFICATION_NO_GENERIC_CREATE_OPERATION');
        }
        else {
            strict_1.default.equal(derivation.reason.code, 'VERIFICATION_OPERATION_INPUT_UNCONSTRUCTABLE');
            strict_1.default.equal(derivation.reason.operationId, reason.operationId);
            strict_1.default.ok(derivation.reason.requiredStorageColumn !== undefined &&
                reason.missingStorageColumns.has(derivation.reason.requiredStorageColumn), `derivation for ${scenario.scenarioId} does not name an independently missing storage column`);
        }
        expectedDerivedScenarioIds.push(scenario.scenarioId);
    }
    strict_1.default.deepEqual([...derivationById.keys()].toSorted(), expectedDerivedScenarioIds.toSorted(), 'every and only independently underivable scenarios are derived');
    strict_1.default.deepEqual([...resultById.keys()].toSorted(), expectedExecutedScenarioIds.toSorted(), 'every and only independently constructible scenarios execute');
}
function createRuntime(compiledApplication, databaseUrl, tenantSlug, releaseSelection, afterFreshTenantIntermediateActivation, monotonicMilliseconds) {
    return (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
        ...(monotonicMilliseconds ? { monotonicMilliseconds } : {}),
        ...(afterFreshTenantIntermediateActivation
            ? { afterFreshTenantIntermediateActivation }
            : {}),
        compiledApplication,
        capabilityOperationExecutorFactories: [
            inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            receiving_capability_executor_js_1.SUPPLIER_RETURN_CAPABILITY_EXECUTOR_FACTORY,
        ],
        databaseUrl,
        inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        migrationsDirectory: exports.migrationsDirectory,
        providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
        ...(releaseSelection ? { releaseSelection } : {}),
        tenantSlug,
    });
}
function connectionUrl(connection) {
    return `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
}
async function compileCandidateEnvelope(compiledApplication, authoredApplication, storageChange) {
    const candidateDefinition = structuredClone(authoredApplication);
    const packageDefinition = candidateDefinition.package;
    packageDefinition.version = storageChange ? '1.0.2' : '1.0.1';
    if (storageChange) {
        // Version-from-artifact: a node spliced into this candidate must declare
        // the candidate's own version, not a literal.
        const candidateNodeVersion = candidateDefinition.languageVersion;
        const fields = candidateDefinition.fields;
        fields.push({
            classification: 'internal',
            collation: 'unicodeCaseInsensitive',
            defaultSemantics: 'nullable',
            entity: {
                kind: 'entityReference',
                schemaVersion: candidateNodeVersion,
                targetId: 'northstar.app:entity.party',
            },
            fieldId: exports.rollbackFieldId,
            fieldType: {
                kind: 'textFieldType',
                maximumLength: 160,
                schemaVersion: candidateNodeVersion,
            },
            kind: 'fieldDefinition',
            label: 'Rollback note',
            orderKey: 40,
            presence: 'optional',
            reportable: true,
            schemaVersion: candidateNodeVersion,
            searchable: false,
        });
    }
    const directory = await (0, promises_1.mkdtemp)((0, node_path_1.resolve)((0, node_os_1.tmpdir)(), 'northstar-app-release-advancement-'));
    const authoredPath = (0, node_path_1.resolve)(directory, 'app.authored.json');
    const compiledPath = (0, node_path_1.resolve)(directory, 'app.compiled');
    try {
        (0, compiled_release_files_js_1.writeCompiledRelease)(compiledPath, compiledApplication);
        await Promise.all([
            (0, promises_1.writeFile)(authoredPath, JSON.stringify(candidateDefinition)),
            writeAcknowledgementBeside(authoredPath, candidateDefinition),
        ]);
        const environment = {
            ...process.env,
            NORTH_STAR_APP_AUTHORED_PATH: authoredPath,
            NORTH_STAR_APP_COMPILED_PATH: compiledPath,
        };
        for (const arguments_ of [
            ['--import', 'tsx', exports.compileScriptPath],
            ['--import', 'tsx', exports.compileScriptPath, '--check'],
        ]) {
            await (0, exports.execFileAsync)(process.execPath, arguments_, {
                cwd: (0, node_path_1.resolve)('.'),
                encoding: 'utf8',
                env: environment,
                maxBuffer: 2 * 1024 * 1024,
                timeout: 30_000,
            });
        }
        const candidate = (0, compiled_release_files_js_1.readCompiledRelease)(compiledPath);
        const previous = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
        strict_1.default.equal((0, composed_application_runtime_js_1.parseCompiledApplication)(candidate).applications.length, previous.applications.length + 1, 'the rebuild appends one immutable successor to the compiled lineage');
        return candidate;
    }
    finally {
        await (0, promises_1.rm)(directory, { force: true, recursive: true });
    }
}
function appendSameProfileSuccessor(compiledApplication) {
    const previous = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
    const headBytes = previous.application.normalizedDefinitionBytes;
    const successor = compileSuccessor(previous.application.compiled, headBytes);
    return {
        applications: [
            ...previous.applications.map((release) => serializedRelease(release.normalizedDefinitionBytes, release.compiled)),
            serializedRelease(headBytes, successor),
        ],
        bootstrap: serializedRelease(previous.bootstrap.normalizedDefinitionBytes, previous.bootstrap.compiled),
        schemaVersion: 'northstar.web:compiled-application-release/v2',
    };
}
function appendCompanyColumnSuccessor(compiledApplication) {
    const previous = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
    const definition = structuredClone((0, design_in_use_js_1.composedApplicationDefinition)());
    definition.package.version = '1.0.3';
    // Version-from-artifact: the spliced node declares the candidate's own
    // language version, not a literal.
    const nodeVersion = definition.languageVersion;
    definition.fields.push({
        classification: 'internal',
        collation: 'unicodeCaseInsensitive',
        defaultSemantics: 'nullable',
        entity: {
            kind: 'entityReference',
            schemaVersion: nodeVersion,
            targetId: exports.companyColumnEntityId,
        },
        fieldId: exports.companyColumnFieldId,
        fieldType: {
            kind: 'textFieldType',
            maximumLength: 160,
            schemaVersion: nodeVersion,
        },
        kind: 'fieldDefinition',
        label: 'Re-baseline note',
        orderKey: 990,
        presence: 'optional',
        reportable: true,
        schemaVersion: nodeVersion,
        searchable: false,
    });
    const bytes = new TextEncoder().encode((0, index_js_2.canonicalize)((0, index_js_2.normalizeApplicationPackage)(definition)));
    const successor = compileSuccessor(previous.application.compiled, bytes);
    return {
        applications: [
            ...previous.applications.map((release) => serializedRelease(release.normalizedDefinitionBytes, release.compiled)),
            serializedRelease(bytes, successor),
        ],
        bootstrap: serializedRelease(previous.bootstrap.normalizedDefinitionBytes, previous.bootstrap.compiled),
        schemaVersion: 'northstar.web:compiled-application-release/v2',
    };
}
function compileMismatchedEnvelope(compiledApplication, authoredApplication) {
    const previous = (0, composed_application_runtime_js_1.parseCompiledApplication)(compiledApplication);
    const decoyBytes = normalizedDefinitionVersion(authoredApplication, '1.0.8');
    const decoy = compileSuccessor(previous.application.compiled, decoyBytes);
    const mismatchedBytes = normalizedDefinitionVersion(authoredApplication, '1.0.9');
    const mismatched = compileSuccessor(decoy, mismatchedBytes);
    return {
        applications: [
            ...previous.applications.map((release) => serializedRelease(release.normalizedDefinitionBytes, release.compiled)),
            serializedRelease(mismatchedBytes, mismatched),
        ],
        bootstrap: serializedRelease(previous.bootstrap.normalizedDefinitionBytes, previous.bootstrap.compiled),
        schemaVersion: 'northstar.web:compiled-application-release/v2',
    };
}
function normalizedDefinitionVersion(authoredApplication, version) {
    const candidateDefinition = structuredClone(authoredApplication);
    const packageDefinition = candidateDefinition.package;
    packageDefinition.version = version;
    return new TextEncoder().encode((0, index_js_2.canonicalize)((0, index_js_2.normalizeApplicationPackage)(candidateDefinition)));
}
function compileSuccessor(previous, normalizedDefinitionBytes) {
    const result = (0, index_js_3.compileApplication)({
        dependencies: [],
        expectedActiveRelease: (0, index_js_3.expectedActiveReleaseFrom)(previous),
        kind: 'compilerInput',
        limits: { ...index_js_3.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: profileForNormalizedBytes(normalizedDefinitionBytes),
    });
    strict_1.default.equal(result.status, 'compiled');
    return result;
}
function serializedRelease(normalizedDefinitionBytes, compiled) {
    return {
        attestation: compiled.attestation,
        artifacts: compiled.bundle.artifacts.map((artifact) => ({
            ...artifact,
            canonicalBytesBase64: Buffer.from(artifact.canonicalBytes).toString('base64'),
            canonicalBytes: undefined,
        })),
        nodeContracts: compiled.bundle.nodeContracts,
        normalizedDefinitionBytesBase64: Buffer.from(normalizedDefinitionBytes).toString('base64'),
        outputProtocolVersion: compiled.bundle.outputProtocolVersion,
        releaseManifest: compiled.bundle.releaseManifest,
        releaseManifestBytesBase64: Buffer.from(compiled.bundle.releaseManifestBytes).toString('base64'),
        releaseRoot: compiled.releaseRoot,
        stagedArtifactHashes: compiled.stagedArtifacts.map((artifact) => artifact.contentHash),
    };
}
function profileForNormalizedBytes(bytes) {
    const declared = JSON.parse(new TextDecoder().decode(bytes));
    return {
        ...index_js_3.MODULE_COMPILER_PROFILE,
        ...(declared.languageVersion === undefined
            ? {}
            : { languageVersion: declared.languageVersion }),
        ...(declared.normalizationProfileVersion === undefined
            ? {}
            : {
                normalizationProfileVersion: declared.normalizationProfileVersion,
            }),
    };
}
