"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-inventory
require("../helpers/use-orders-design.js");
const posting_admission_js_1 = require("../helpers/posting-admission.js");
const empty_application_definition_js_1 = require("../../apps/web/scripts/empty-application-definition.js");
const verified_fixture_release_js_1 = require("../helpers/verified-fixture-release.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_child_process_1 = require("node:child_process");
const node_util_1 = require("node:util");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const design_in_use_js_1 = require("../helpers/design-in-use.js");
const contracts_js_1 = require("../../packages/domain/src/inventory/contracts.js");
const inventory_posting_service_js_1 = require("../../packages/postgres-provider/src/inventory-posting-service.js");
const inventory_reconciliation_service_js_1 = require("../../packages/postgres-provider/src/inventory-reconciliation-service.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const trusted_actor_envelope_js_1 = require("../../packages/postgres-provider/src/trust/trusted-actor-envelope.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const postgres_js_1 = require("../helpers/postgres.js");
const migrationsDirectory = (0, node_path_1.resolve)('db/migrations');
const tenantA = '1a000000-0000-4000-8000-00000000000a';
const environmentA = '2a000000-0000-4000-8000-00000000000a';
const legalEntityA = '3a000000-0000-4000-8000-00000000000a';
const quietLegalEntityA = '3a000000-0000-4000-8000-00000000000b';
const witnessLegalEntityA = '3a000000-0000-4000-8000-00000000000c';
const principalA = '4a000000-0000-4000-8000-00000000000a';
const tenantB = '1b000000-0000-4000-8000-00000000000b';
const environmentB = '2b000000-0000-4000-8000-00000000000b';
const principalB = '4b000000-0000-4000-8000-00000000000b';
const itemPrimary = '5a000000-0000-4000-8000-000000000001';
const locationPrimary = '6a000000-0000-4000-8000-000000000001';
const locationSecondary = '6a000000-0000-4000-8000-000000000002';
const locationOrphan = '6a000000-0000-4000-8000-000000000003';
const effectiveAt = '2026-07-29T12:00:00.000Z';
const recordedAt = '2026-07-29T13:00:00.000Z';
const businessPeriod = '2026-07-29';
const horizon = '2026-12-31T00:00:00.000Z';
const plantedAnchorCacheKey = 'ab'.repeat(32);
const unrecognizedAnchorCacheKey = 'cd'.repeat(32);
const scopeDivergedAnchorCacheKey = '0a'.repeat(32);
const overflowingAnchorCacheKey = '1b'.repeat(32);
const partiallyCorruptAnchorCacheKey = '2c'.repeat(32);
const fullyCorruptAnchorCacheKey = '3d'.repeat(32);
const authorityLessAnchorCacheKey = '4e'.repeat(32);
const nestedScopeAnchorCacheKey = '5f'.repeat(32);
const corruptDigestAnchorCacheKey = '6a'.repeat(32);
const divergedBalanceAnchorCacheKey = '7b'.repeat(32);
const liveOverflowAnchorCacheKey = '8c'.repeat(32);
const liveUnplaceableAnchorCacheKey = '9d'.repeat(32);
const plantedFilterPlanDigest = 'ef'.repeat(32);
const plantedReleaseContentHash = '12'.repeat(32);
const plantedAnchorDigest = '34'.repeat(32);
const unrecognizedQueryId = `${design_in_use_js_1.APPLICATION_NAMESPACE}:query.unreconciled-probe`;
const onHandSelectionId = `${design_in_use_js_1.APPLICATION_NAMESPACE}:selection.inventory_movement_on_hand`;
const reconciliationIds = Object.freeze({
    onHandQueryId: `${design_in_use_js_1.APPLICATION_NAMESPACE}:query.inventory_movement_on_hand`,
    parameterIds: Object.freeze({
        atTime: `${design_in_use_js_1.APPLICATION_NAMESPACE}:parameter.on_hand_at_time`,
        itemId: `${design_in_use_js_1.APPLICATION_NAMESPACE}:parameter.on_hand_item_id`,
        legalEntityId: `${design_in_use_js_1.APPLICATION_NAMESPACE}:parameter.on_hand_legal_entity_id`,
        locationId: `${design_in_use_js_1.APPLICATION_NAMESPACE}:parameter.on_hand_location_id`,
        recordedAtHorizon: `${design_in_use_js_1.APPLICATION_NAMESPACE}:parameter.on_hand_recorded_at_horizon`,
    }),
});
(0, node_test_1.default)('reconciliation names divergence, confirms consistency, repairs nothing, and never reports a scope it cannot see as clean', async (t) => {
    const fixture = buildFixture();
    const binding = testStorageBinding(fixture.storage);
    await (0, postgres_js_1.withEphemeralPostgres)('inventory-reconcile', async (database) => {
        await migrateAndProvision(database.pool, fixture.inventory.releaseRoot);
        const runtimePool = new pg_1.default.Pool({
            ...database.connection,
            application_name: 'g3-r1-reconciliation',
            max: 6,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...database.connection,
            max: 1,
            user: 'north_star_module_materializer',
        });
        const modulePool = new pg_1.default.Pool({
            ...database.connection,
            max: 1,
            user: 'north_star_module_runtime',
        });
        try {
            const scopeA = {
                context: await trustedContext(tenantA, environmentA, principalA),
                environmentId: environmentA,
                legalEntityId: legalEntityA,
                tenantId: tenantA,
            };
            const scopeB = {
                context: await trustedContext(tenantB, environmentB, principalB),
                environmentId: environmentB,
                legalEntityId: legalEntityA,
                tenantId: tenantB,
            };
            const releases = await persistSequence(runtimePool, scopeA.context, [
                [fixture.empty, fixture.emptyDefinition],
                [fixture.inventory, fixture.inventoryDefinition],
            ]);
            await (0, verified_fixture_release_js_1.activateInventoryFixture)(database.pool, runtimePool, scopeA.context, releases[0], fixture.empty);
            await grantExecutorAuthority(database.pool, scopeA);
            const prepared = await new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool).prepare({
                context: scopeA.context,
                expiresAt: '2099-01-01T00:00:00.000Z',
                generationId: (0, node_crypto_1.randomUUID)(),
                initiatedBy: principalA,
                preparationId: (0, node_crypto_1.randomUUID)(),
                targetReleaseId: releases[1],
            });
            strict_1.default.equal(prepared.schemaState, 'APPLIED');
            await (0, verified_fixture_release_js_1.activateInventoryFixture)(database.pool, runtimePool, scopeA.context, releases[1], fixture.inventory);
            await seedFoundation(runtimePool, scopeA, binding, {
                legalEntityIds: [legalEntityA, quietLegalEntityA, witnessLegalEntityA],
            });
            // Tenant B reuses tenant A's legal-entity identifier deliberately: it
            // makes the separation below a tenancy fact rather than an identifier
            // filter, because both scopes name the same legal entity.
            await seedFoundation(runtimePool, scopeB, binding, {
                legalEntityIds: [legalEntityA],
            });
            const registration = {
                capabilityId: contracts_js_1.INVENTORY_CONTRACT_V1.capabilityId,
                capabilityVersion: inventory_posting_service_js_1.INVENTORY_POSTING_CAPABILITY_VERSION,
                dependencySetRoot: inventory_posting_service_js_1.INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
                releaseContentHash: fixture.inventory.releaseRoot,
                releaseId: releases[1],
                storageTarget: fixture.storage,
                storageTargetContentHash: fixture.storageContentHash,
            };
            const postingService = new inventory_posting_service_js_1.PostgresInventoryPostingService(runtimePool, registration, { currentInstant: () => recordedAt });
            const actor = await actorEnvelope(scopeA.context, principalA);
            const reconciliationRegistration = {
                aggregateParameterIds: reconciliationIds.parameterIds,
                aggregateQueryId: reconciliationIds.onHandQueryId,
                storageTarget: fixture.storage,
            };
            const observations = [];
            const reconciliation = new inventory_reconciliation_service_js_1.PostgresInventoryReconciliationService(runtimePool, reconciliationRegistration, (observation) => observations.push(observation));
            // --- posted documents produced by the real posting capability ---------
            const consistentTransactionId = (0, node_crypto_1.randomUUID)();
            const consistentLineId = (0, node_crypto_1.randomUUID)();
            const divergentTransactionId = (0, node_crypto_1.randomUUID)();
            const divergentLineId = (0, node_crypto_1.randomUUID)();
            const transferTransactionId = (0, node_crypto_1.randomUUID)();
            const transferLineId = (0, node_crypto_1.randomUUID)();
            const consistentAdjustment = adjustmentCommand({
                lineId: consistentLineId,
                locationId: locationPrimary,
                quantityDelta: '5',
                sourceId: 'reconcile-consistent',
                transactionId: consistentTransactionId,
            });
            await seedAdjustmentDraft(runtimePool, scopeA, binding, consistentAdjustment);
            await postingService.postAdjustment(scopeA.context, actor, consistentAdjustment, await (0, posting_admission_js_1.liveAdmission)(postingService, scopeA.context));
            const divergentAdjustment = adjustmentCommand({
                lineId: divergentLineId,
                locationId: locationPrimary,
                quantityDelta: '4',
                sourceId: 'reconcile-divergent',
                transactionId: divergentTransactionId,
            });
            await seedAdjustmentDraft(runtimePool, scopeA, binding, divergentAdjustment);
            await postingService.postAdjustment(scopeA.context, actor, divergentAdjustment, await (0, posting_admission_js_1.liveAdmission)(postingService, scopeA.context));
            const transfer = transferCommand({
                lineId: transferLineId,
                quantity: '3',
                sourceId: 'reconcile-transfer',
                transactionId: transferTransactionId,
            });
            await seedTransferDraft(runtimePool, scopeA, binding, transfer);
            await postingService.postTransfer(scopeA.context, actor, transfer, await (0, posting_admission_js_1.liveAdmission)(postingService, scopeA.context));
            // --- a real aggregate read, so one anchor exists that somebody read ---
            const cacheObservations = [];
            const policy = new AllowPolicy();
            const view = await issuedView(runtimePool, scopeA, policy);
            const interpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, actorIssuer(principalA), [], (observation) => cacheObservations.push(observation));
            const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(policy, interpreter);
            const readBalance = await invokeOnHand(gateway, view, {
                itemId: itemPrimary,
                legalEntityId: legalEntityA,
                locationId: locationPrimary,
            });
            strict_1.default.equal(readBalance.value.value, '6');
            const readAnchorKey = await onlyAnchorCacheKey(database.pool, scopeA, reconciliationIds.onHandQueryId);
            await t.test('populated stock witnesses remain consistent while an empty receiving scope is explicitly indeterminate', async () => {
                observations.length = 0;
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [legalEntityA],
                    scopeId: 'consistent-scope',
                });
                strict_1.default.equal(report.schemaVersion, inventory_reconciliation_service_js_1.INVENTORY_RECONCILIATION_REPORT_VERSION);
                strict_1.default.equal(report.outcome, 'indeterminate');
                strict_1.default.deepEqual(report.findings.map((row) => [row.armId, row.code]), [
                    ['receivedQuantities', 'SCOPE_OBSERVED_NO_SUBJECTS'],
                    ['reservationCoverage', 'SCOPE_OBSERVED_NO_SUBJECTS'],
                    ['salesOrderShipped', 'SCOPE_OBSERVED_NO_SUBJECTS'],
                ]);
                strict_1.default.equal(arm(report, 'receivedQuantities').subjectCount, 0);
                const sourceDocuments = arm(report, 'sourceDocuments');
                strict_1.default.deepEqual(sourceDocuments.consistentSubjectIds.toSorted(), [consistentLineId, divergentLineId, transferLineId].toSorted(), 'every posted line produced by the posting capability reconciles');
                strict_1.default.equal(sourceDocuments.outcome, 'consistent');
                const anchors = arm(report, 'aggregateAnchors');
                strict_1.default.deepEqual(anchors.consistentSubjectIds, [readAnchorKey]);
                strict_1.default.equal(anchors.outcome, 'consistent');
                const postedStock = arm(report, 'postedStockBalances');
                strict_1.default.deepEqual(postedStock.consistentSubjectIds, [
                    postedStockSubject(legalEntityA, itemPrimary, locationPrimary),
                    postedStockSubject(legalEntityA, itemPrimary, locationSecondary),
                ]);
                strict_1.default.equal(postedStock.outcome, 'consistent');
                strict_1.default.equal(report.subjectCount, 6);
                strict_1.default.equal(observations.filter((observation) => observation.kind === 'reconciled').length, 1);
            });
            await t.test('one corrupted posted quantity is named as ledger divergence and never repaired', async () => {
                const subjectId = postedStockSubject(legalEntityA, itemPrimary, locationPrimary);
                await setPostedStockQuantity(database.pool, scopeA, binding, locationPrimary, '999');
                const before = await readPostedStockQuantity(database.pool, scopeA, binding, locationPrimary);
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [legalEntityA],
                    scopeId: 'posted-stock-corruption',
                });
                const finding = findingFor(report, 'POSTED_STOCK_BALANCE_LEDGER_DIVERGED', subjectId);
                strict_1.default.equal(finding.declaredValue, '999');
                strict_1.default.equal(finding.observedValue, '6');
                await strict_1.default.rejects(() => (0, node_util_1.promisify)(node_child_process_1.execFile)(process.execPath, [
                    '--import',
                    'tsx',
                    'scripts/reconcile-inventory.ts',
                    tenantA,
                    environmentA,
                    principalA,
                    legalEntityA,
                ], {
                    env: {
                        ...process.env,
                        DATABASE_URL: `postgresql://north_star_runtime@${database.connection.host}:${database.connection.port}/${database.connection.database}`,
                    },
                }), (error) => {
                    const result = error;
                    strict_1.default.equal(result.code, 2, 'operator command exits discrepant, not success');
                    strict_1.default.match(result.stdout ?? '', /DISCREPANT/u);
                    strict_1.default.match(result.stdout ?? '', /repaired=0 transactionReadOnly=on/u);
                    return true;
                });
                strict_1.default.equal(await readPostedStockQuantity(database.pool, scopeA, binding, locationPrimary), before, 'the read-only reconciliation must preserve the corrupted projection for explicit repair');
                strict_1.default.equal(report.transactionReadOnly, 'on');
                strict_1.default.equal(report.repairedSubjectCount, 0);
                const factsBefore = await database.pool.query(`SELECT * FROM ${table(binding, binding.movement)} ORDER BY record_id`);
                const evidenceBefore = await database.pool.query('SELECT count(*)::integer AS count FROM north_star_internal.inventory_projection_discrepancies');
                await new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool).rebuildPostedStockBalances(scopeA.context);
                strict_1.default.equal(await readPostedStockQuantity(database.pool, scopeA, binding, locationPrimary), '6.000000000000000000');
                const evidence = await database.pool.query('SELECT stored_row, recomputed_row FROM north_star_internal.inventory_projection_discrepancies WHERE tenant_id=$1 AND environment_id=$2', [tenantA, environmentA]);
                strict_1.default.equal(evidence.rows.length, Number(evidenceBefore.rows[0].count) + 1, 'rebuild must persist the observed discrepancy before replacing derived values');
                strict_1.default.equal(evidence.rows[0].stored_row[field(binding.postedStockBalance, 'posted_stock_balance_posted_quantity').physicalName], 999, 'persist the discrepancy before repair overwrites it');
                strict_1.default.equal(evidence.rows[0].recomputed_row.quantity, 6);
                strict_1.default.deepEqual((await database.pool.query(`SELECT * FROM ${table(binding, binding.movement)} ORDER BY record_id`)).rows, factsBefore.rows, 'rebuilding may not change movement facts');
                await new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool).rebuildPostedStockBalances(scopeA.context);
                strict_1.default.equal((await database.pool.query('SELECT count(*)::integer AS count FROM north_star_internal.inventory_projection_discrepancies')).rows[0].count, evidence.rows.length, 'a clean repeat rebuild produces no invented discrepancy');
            });
            // --- plant the divergences -------------------------------------------
            const shadowMovementId = (0, node_crypto_1.randomUUID)();
            await seedShadowMovement(runtimePool, scopeA, binding, {
                legalEntityId: legalEntityA,
                locationId: locationPrimary,
                movementId: shadowMovementId,
                quantityDelta: '7',
                sourceId: 'reconcile-divergent',
                transactionId: divergentTransactionId,
                transactionLineId: divergentLineId,
            });
            const orphanTransactionId = (0, node_crypto_1.randomUUID)();
            const orphanLineId = (0, node_crypto_1.randomUUID)();
            const orphanMovementId = (0, node_crypto_1.randomUUID)();
            await seedUnpostedDocumentWithMovement(runtimePool, scopeA, binding, {
                legalEntityId: legalEntityA,
                locationId: locationOrphan,
                movementId: orphanMovementId,
                quantityDelta: '2',
                transactionId: orphanTransactionId,
                transactionLineId: orphanLineId,
            });
            await plantAnchor(runtimePool, scopeA, {
                balanceValue: '999',
                cacheKey: plantedAnchorCacheKey,
                itemId: itemPrimary,
                legalEntityId: legalEntityA,
                locationId: locationSecondary,
                principalId: principalA,
                queryId: reconciliationIds.onHandQueryId,
            });
            await plantAnchor(runtimePool, scopeA, {
                balanceValue: '17',
                cacheKey: unrecognizedAnchorCacheKey,
                itemId: itemPrimary,
                legalEntityId: legalEntityA,
                locationId: locationSecondary,
                principalId: principalA,
                queryId: unrecognizedQueryId,
            });
            let divergentReport;
            let recordedDiscrepancyAnchorKey;
            let witnessTransactionIdForLink;
            const before = await snapshotState(database.pool, binding);
            await t.test('a planted movement/source-document divergence is detected and named', async () => {
                observations.length = 0;
                divergentReport = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [legalEntityA],
                    scopeId: 'divergent-scope',
                });
                strict_1.default.equal(divergentReport.outcome, 'discrepant');
                const sourceDocuments = arm(divergentReport, 'sourceDocuments');
                strict_1.default.equal(sourceDocuments.outcome, 'discrepant');
                const quantity = onlyFinding(divergentReport, 'SOURCE_DOCUMENT_QUANTITY_DIVERGED');
                strict_1.default.equal(quantity.subjectId, divergentLineId);
                strict_1.default.equal(quantity.declaredValue, '4');
                strict_1.default.equal(quantity.observedValue, '11');
                strict_1.default.equal(quantity.detail.transactionId, divergentTransactionId);
                strict_1.default.equal(quantity.detail.locationId, locationPrimary);
                strict_1.default.equal(quantity.detail.itemId, itemPrimary);
                const count = onlyFinding(divergentReport, 'SOURCE_DOCUMENT_MOVEMENT_COUNT_DIVERGED');
                strict_1.default.equal(count.subjectId, divergentLineId);
                strict_1.default.equal(count.declaredValue, '1');
                strict_1.default.equal(count.observedValue, '2');
                const orphan = onlyFinding(divergentReport, 'SOURCE_DOCUMENT_MISSING_FOR_MOVEMENT');
                strict_1.default.equal(orphan.subjectId, orphanMovementId);
                strict_1.default.equal(orphan.observedValue, '2');
                // With no document there is nothing to compare its reason, source
                // line, posting role or transaction key against, so integrity must
                // report it unverified rather than defaulting it to clean.
                strict_1.default.ok(divergentReport.integrity.unverifiableSubjectIds.includes(orphanMovementId));
                strict_1.default.equal(divergentReport.integrity.consistentSubjectIds.includes(orphanMovementId), false, 'a movement with no document is never integrity-consistent');
                strict_1.default.ok(divergentReport.balances.discrepantSubjectIds.includes(orphanMovementId));
                strict_1.default.deepEqual(sourceDocuments.discrepantSubjectIds.toSorted(), [divergentLineId, orphanMovementId].toSorted());
                strict_1.default.deepEqual(sourceDocuments.consistentSubjectIds.toSorted(), [consistentLineId, transferLineId].toSorted(), 'the positive witness is bound to the same legal entity and the same run as the negative one');
            });
            await t.test('the sweep detects an anchor nobody has ever read, and refuses to call an unreadable one clean', async () => {
                strict_1.default.ok(divergentReport);
                const anchors = arm(divergentReport, 'aggregateAnchors');
                strict_1.default.equal(anchors.outcome, 'discrepant');
                const diverged = onlyFinding(divergentReport, 'AGGREGATE_ANCHOR_LEDGER_DIVERGED');
                strict_1.default.equal(diverged.subjectId, plantedAnchorCacheKey);
                strict_1.default.equal(diverged.declaredValue, '999');
                strict_1.default.equal(diverged.observedValue, '3');
                strict_1.default.deepEqual(anchors.discrepantSubjectIds, [
                    plantedAnchorCacheKey,
                ]);
                const unrecognized = onlyFinding(divergentReport, 'AGGREGATE_ANCHOR_QUERY_UNRECOGNIZED');
                strict_1.default.equal(unrecognized.subjectId, unrecognizedAnchorCacheKey);
                strict_1.default.equal(unrecognized.observedValue, null);
                strict_1.default.deepEqual(anchors.unverifiableSubjectIds, [
                    unrecognizedAnchorCacheKey,
                ]);
                strict_1.default.equal(anchors.consistentSubjectIds.includes(unrecognizedAnchorCacheKey), false, 'ADR-0044: an anchor the sweep cannot check is never counted as consistent');
                strict_1.default.ok(anchors.excludedSubjects.length >= 1, 'the read anchor is superseded by the planted movements and is named as excluded');
                // The whole point of R1-b: no read reached these keys, and the
                // read-path guard therefore never fired on them.
                strict_1.default.equal(cacheObservations.some((observation) => observation.cacheKey === plantedAnchorCacheKey ||
                    observation.cacheKey === unrecognizedAnchorCacheKey), false);
                const recorded = await database.pool.query(`SELECT count(*)::text AS count
               FROM north_star_internal.semantic_aggregate_anchor_discrepancies
              WHERE cache_key = ANY($1::text[])`, [[plantedAnchorCacheKey, unrecognizedAnchorCacheKey]]);
                strict_1.default.equal(recorded.rows[0]?.count, '0');
            });
            await t.test('reconciliation repairs nothing: the bad anchor and the source document are unmodified', async () => {
                strict_1.default.ok(divergentReport);
                const after = await snapshotState(database.pool, binding);
                strict_1.default.deepEqual(after, before, 'reconciliation wrote nothing');
                strict_1.default.equal(divergentReport.repairedSubjectCount, 0);
                strict_1.default.equal(divergentReport.transactionReadOnly, 'on', 'deleting the read-only guard\'s refusal makes this observe "off"; deleting the SET LOCAL itself makes every reconcile refuse');
                const anchor = await database.pool.query(`SELECT balance_value
               FROM north_star_internal.semantic_aggregate_anchors
              WHERE tenant_id = $1 AND environment_id = $2 AND cache_key = $3`, [tenantA, environmentA, plantedAnchorCacheKey]);
                strict_1.default.equal(anchor.rows[0]?.balance_value, '999');
                const line = await database.pool.query(`SELECT ${quoted(field(binding.transactionLine, 'inventory_transaction_line_quantity').physicalName)}::text
                      AS quantity
               FROM ${table(binding, binding.transactionLine)}
              WHERE tenant_id = $1 AND environment_id = $2
                AND ${quoted(binding.transactionLine.recordIdColumn)} = $3`, [tenantA, environmentA, divergentLineId]);
                strict_1.default.equal(normalizeDatabaseDecimal(line.rows[0]?.quantity ?? ''), '4');
            });
            await t.test('the operator report names the line, both quantities, and every count', async () => {
                strict_1.default.ok(divergentReport);
                const rendered = (0, inventory_reconciliation_service_js_1.renderInventoryReconciliationReport)(divergentReport);
                const text = rendered.join('\n');
                strict_1.default.equal(rendered[0], 'inventory reconciliation divergent-scope: DISCREPANT');
                strict_1.default.match(text, new RegExp(`\\[SOURCE_DOCUMENT_QUANTITY_DIVERGED\\] ${divergentLineId}: document declares 4, movement ledger observes 11`, 'u'));
                strict_1.default.match(text, new RegExp(`\\[AGGREGATE_ANCHOR_LEDGER_DIVERGED\\] ${plantedAnchorCacheKey}: document declares 999, movement ledger observes 3`, 'u'));
                strict_1.default.ok(text.includes(`consistent ${transferLineId}`));
                strict_1.default.ok(text.includes('repaired=0 transactionReadOnly=on'), 'the operator sees that nothing was repaired without having to trust it');
            });
            await t.test('the sweep surfaces a read-path discrepancy that previously reached only a table', async () => {
                const refreshed = await invokeOnHand(gateway, view, {
                    itemId: itemPrimary,
                    legalEntityId: legalEntityA,
                    locationId: locationPrimary,
                });
                strict_1.default.equal(refreshed.value.value, '13');
                const cacheKey = await currentAnchorCacheKey(database.pool, scopeA, reconciliationIds.onHandQueryId, [plantedAnchorCacheKey, unrecognizedAnchorCacheKey]);
                recordedDiscrepancyAnchorKey = cacheKey;
                await corruptAnchor(database.pool, scopeA, cacheKey, '777');
                cacheObservations.length = 0;
                const afterCorruption = await invokeOnHand(gateway, view, {
                    itemId: itemPrimary,
                    legalEntityId: legalEntityA,
                    locationId: locationPrimary,
                });
                strict_1.default.equal(afterCorruption.value.value, '13');
                strict_1.default.deepEqual(cacheObservations.map((observation) => observation.kind), ['ledger-recomputation', 'anchor-discrepancy']);
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [legalEntityA],
                    scopeId: 'surfaced-scope',
                });
                const preserved = onlyFinding(report, 'RECORDED_ANCHOR_DISCREPANCY_PRESERVED');
                strict_1.default.equal(preserved.subjectId, cacheKey);
                strict_1.default.equal(preserved.detail.recordedDiscrepancyCount, '1');
                strict_1.default.equal(preserved.declaredValue, '777');
                // Deliberately NOT the ledger sum. That a discrepancy was recorded is
                // an integrity fact; what the ledger currently says is a balance fact
                // and is reported by AGGREGATE_ANCHOR_LEDGER_DIVERGED. Carrying the
                // sum here conflated the two instruments this packet separates.
                strict_1.default.equal(preserved.observedValue, null);
                strict_1.default.equal(findingFor(report, 'AGGREGATE_ANCHOR_LEDGER_DIVERGED', cacheKey)
                    .observedValue, '13');
                const rendered = (0, inventory_reconciliation_service_js_1.renderInventoryReconciliationReport)(report).join('\n');
                strict_1.default.ok(rendered.includes(`[RECORDED_ANCHOR_DISCREPANCY_PRESERVED] ${cacheKey}`), 'the discrepancy the read path buried in a table is now readable by a human');
            });
            await t.test('reconciliation is tenant-scoped and cannot read across tenants', async () => {
                const seeded = await seedPostedDocumentWithDivergentMovement(runtimePool, scopeB, binding, {
                    legalEntityId: legalEntityA,
                    locationId: locationPrimary,
                    lineQuantity: '6',
                    movementQuantity: '60',
                });
                await assertForcedRowLevelSecurity(database.pool, binding);
                // Both tenants' rows live in one physical table under one legal
                // entity identifier, so tenant separation is decisive rather than
                // incidental: an unscoped reader observes both.
                const unscoped = await database.pool.query(`SELECT count(*)::text AS count
               FROM ${table(binding, binding.movement)}
              WHERE ${quoted(binding.movement.legalEntityColumn)} = $1
                AND tenant_id = ANY($2::uuid[])`, [legalEntityA, [tenantA, tenantB]]);
                strict_1.default.equal(Number(unscoped.rows[0]?.count) >= 5, true, 'the fixture places both tenants under one legal entity in one table');
                const fromA = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [legalEntityA],
                    scopeId: 'tenant-a-scope',
                });
                const renderedA = (0, inventory_reconciliation_service_js_1.renderInventoryReconciliationReport)(fromA).join('\n');
                for (const tenantBIdentifier of [
                    seeded.movementId,
                    seeded.transactionId,
                    seeded.transactionLineId,
                ]) {
                    strict_1.default.equal(renderedA.includes(tenantBIdentifier), false, `tenant A must not observe the tenant B record ${tenantBIdentifier}`);
                }
                strict_1.default.equal(fromA.findings.some((finding) => finding.observedValue === '60'), false, 'tenant A must not observe the tenant B movement quantity');
                const fromB = await reconciliation.reconcile(scopeB.context, {
                    legalEntityIds: [legalEntityA],
                    scopeId: 'tenant-b-scope',
                });
                strict_1.default.equal(fromB.outcome, 'discrepant');
                const quantity = onlyFinding(fromB, 'SOURCE_DOCUMENT_QUANTITY_DIVERGED');
                strict_1.default.equal(quantity.subjectId, seeded.transactionLineId);
                strict_1.default.equal(quantity.declaredValue, '6');
                strict_1.default.equal(quantity.observedValue, '60');
                const renderedB = (0, inventory_reconciliation_service_js_1.renderInventoryReconciliationReport)(fromB).join('\n');
                for (const tenantAIdentifier of [
                    consistentLineId,
                    divergentLineId,
                    transferLineId,
                    plantedAnchorCacheKey,
                ]) {
                    strict_1.default.equal(renderedB.includes(tenantAIdentifier), false, `tenant B must not observe the tenant A record ${tenantAIdentifier}`);
                }
            });
            await t.test('a scope with no subjects is indeterminate, never clean', async () => {
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [quietLegalEntityA],
                    scopeId: 'quiet-scope',
                });
                strict_1.default.equal(report.outcome, 'indeterminate', 'reporting a zero-subject scope as consistent is the vacuity vector this control exists for');
                strict_1.default.equal(report.subjectCount, 0);
                strict_1.default.deepEqual(report.findings.map((finding) => finding.code), [
                    'SCOPE_OBSERVED_NO_SUBJECTS',
                    'SCOPE_OBSERVED_NO_SUBJECTS',
                    'SCOPE_OBSERVED_NO_SUBJECTS',
                    'SCOPE_OBSERVED_NO_SUBJECTS',
                    'SCOPE_OBSERVED_NO_SUBJECTS',
                    'SCOPE_OBSERVED_NO_SUBJECTS',
                ]);
                for (const armReport of report.arms) {
                    strict_1.default.equal(armReport.outcome, 'indeterminate');
                    strict_1.default.deepEqual(armReport.consistentSubjectIds, []);
                }
                strict_1.default.ok(arm(report, 'aggregateAnchors').excludedSubjects.length > 0, 'the anchors this scope excludes are counted, not silently dropped');
                for (const verdict of [report.balances, report.integrity]) {
                    strict_1.default.equal(verdict.outcome, 'indeterminate', `${verdict.axis} must be indeterminate over zero subjects, never clean`);
                    strict_1.default.equal(verdict.subjectCount, 0);
                    strict_1.default.deepEqual(verdict.consistentSubjectIds, []);
                }
            });
            await t.test('an unnamed or empty scope is refused', async () => {
                await strict_1.default.rejects(reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [],
                    scopeId: 'empty',
                }), (error) => error instanceof inventory_reconciliation_service_js_1.InventoryReconciliationError &&
                    error.code === 'INVENTORY_RECONCILIATION_SCOPE_INVALID');
                await strict_1.default.rejects(reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [legalEntityA],
                    scopeId: '   ',
                }), (error) => error instanceof inventory_reconciliation_service_js_1.InventoryReconciliationError &&
                    error.code === 'INVENTORY_RECONCILIATION_SCOPE_INVALID');
            });
            await t.test('an anchor whose stored scope or balance is out of contract is never called clean', async () => {
                await plantAnchor(runtimePool, scopeA, {
                    balanceValue: '3',
                    cacheKey: scopeDivergedAnchorCacheKey,
                    itemId: itemPrimary,
                    legalEntityId: legalEntityA,
                    locationId: locationSecondary,
                    principalId: principalA,
                    queryId: reconciliationIds.onHandQueryId,
                    // Stored scope names ONLY the other legal entity. Deciding
                    // membership from the stored column alone would exclude this anchor
                    // from the reconciliation below and never compare it at all.
                    scopeLegalEntityIds: [quietLegalEntityA],
                });
                await plantAnchor(runtimePool, scopeA, {
                    // Twenty-one integer digits: inside migration 0020's lexical check
                    // and outside numeric(38,18), which is the gap a lexical check
                    // cannot see.
                    balanceValue: `1${'0'.repeat(20)}`,
                    cacheKey: overflowingAnchorCacheKey,
                    itemId: itemPrimary,
                    legalEntityId: legalEntityA,
                    locationId: locationSecondary,
                    principalId: principalA,
                    queryId: reconciliationIds.onHandQueryId,
                });
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [legalEntityA],
                    scopeId: 'out-of-contract-scope',
                });
                const scopeDiverged = findingFor(report, 'AGGREGATE_ANCHOR_SCOPE_DIVERGED', scopeDivergedAnchorCacheKey);
                strict_1.default.equal(scopeDiverged.declaredValue, quietLegalEntityA);
                strict_1.default.equal(scopeDiverged.observedValue, legalEntityA);
                const anchors = arm(report, 'aggregateAnchors');
                strict_1.default.equal(anchors.consistentSubjectIds.includes(scopeDivergedAnchorCacheKey), false, 'an anchor answering a different scope than its key claims is never consistent');
                strict_1.default.ok(anchors.discrepantSubjectIds.includes(scopeDivergedAnchorCacheKey));
                const overflowing = findingFor(report, 'AGGREGATE_ANCHOR_BALANCE_UNRECOGNIZED', overflowingAnchorCacheKey);
                strict_1.default.equal(overflowing.declaredValue, `1${'0'.repeat(20)}`);
                strict_1.default.equal(overflowing.observedValue, null);
                strict_1.default.ok(anchors.unverifiableSubjectIds.includes(overflowingAnchorCacheKey), 'a stored balance outside numeric(38,18) is unverifiable, not clean');
                strict_1.default.equal(anchors.consistentSubjectIds.includes(overflowingAnchorCacheKey), false);
            });
            await t.test('the sweep holds the aggregate-generation guard, so a concurrent append cannot split its snapshot', async () => {
                const holder = await database.pool.connect();
                let pending;
                let holderOpen = false;
                try {
                    await holder.query('BEGIN');
                    holderOpen = true;
                    await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [(0, module_runtime_interpreter_js_1.aggregateGenerationLockKey)(tenantA, environmentA)]);
                    pending = reconciliation.reconcile(scopeA.context, {
                        legalEntityIds: [legalEntityA],
                        scopeId: 'guarded-scope',
                    });
                    void pending.catch(() => undefined);
                    const waiterPid = await waitForGenerationLockWaiter(database.pool);
                    strict_1.default.equal(typeof waiterPid, 'number');
                    await holder.query('ROLLBACK');
                    holderOpen = false;
                }
                finally {
                    if (holderOpen)
                        await holder.query('ROLLBACK');
                    holder.release();
                }
                strict_1.default.ok(pending);
                const report = await pending;
                strict_1.default.equal(report.scopeId, 'guarded-scope');
            });
            await t.test('a document-side change that no movement matches is detected', async () => {
                // A transaction line is an ordinary updatable entity and its updates
                // do not advance the aggregate generation, so the ledger guard alone
                // cannot see this writer. The arm reads both sides in one statement
                // for exactly that reason.
                await withModuleRole(runtimePool, scopeA, async (client) => {
                    const updated = await client.query(`UPDATE ${table(binding, binding.transactionLine)}
                  SET ${quoted(field(binding.transactionLine, 'inventory_transaction_line_quantity').physicalName)} = $4
                WHERE tenant_id = $1 AND environment_id = $2
                  AND ${quoted(binding.transactionLine.recordIdColumn)} = $3`, [tenantA, environmentA, consistentLineId, '8']);
                    strict_1.default.equal(updated.rowCount, 1);
                });
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [legalEntityA],
                    scopeId: 'document-drift-scope',
                });
                const drift = findingFor(report, 'SOURCE_DOCUMENT_QUANTITY_DIVERGED', consistentLineId);
                strict_1.default.equal(drift.declaredValue, '8');
                strict_1.default.equal(drift.observedValue, '5');
                strict_1.default.equal(arm(report, 'sourceDocuments').consistentSubjectIds.includes(consistentLineId), false);
            });
            await t.test('a partly corrupt anchor cannot hide from the scope its own operand names', async () => {
                // A clean scope of its own, so the pre-fix verdict is `consistent`
                // rather than being masked by the divergences planted above.
                const witnessTransactionId = (0, node_crypto_1.randomUUID)();
                witnessTransactionIdForLink = witnessTransactionId;
                const witnessLineId = (0, node_crypto_1.randomUUID)();
                const witnessAdjustment = adjustmentCommand({
                    legalEntityId: witnessLegalEntityA,
                    lineId: witnessLineId,
                    locationId: locationPrimary,
                    quantityDelta: '5',
                    sourceId: 'reconcile-witness',
                    transactionId: witnessTransactionId,
                });
                await seedAdjustmentDraft(runtimePool, scopeA, binding, witnessAdjustment);
                await postingService.postAdjustment(scopeA.context, actor, witnessAdjustment, await (0, posting_admission_js_1.liveAdmission)(postingService, scopeA.context));
                const witnessBalance = await invokeOnHand(gateway, view, {
                    itemId: itemPrimary,
                    legalEntityId: witnessLegalEntityA,
                    locationId: locationPrimary,
                });
                strict_1.default.equal(witnessBalance.value.value, '5');
                // THE EXACT SCENARIO. Stored scope names another legal entity, the
                // legal-entity operand validly names the witness scope, and one
                // sibling parameter is malformed.
                await plantAnchor(runtimePool, scopeA, {
                    balanceValue: '4',
                    cacheKey: partiallyCorruptAnchorCacheKey,
                    itemId: itemPrimary,
                    legalEntityId: witnessLegalEntityA,
                    locationId: locationPrimary,
                    parameterOverrides: {
                        [reconciliationIds.parameterIds.atTime]: 'not-an-instant',
                    },
                    principalId: principalA,
                    queryId: reconciliationIds.onHandQueryId,
                    scopeLegalEntityIds: [legalEntityA],
                });
                // No attributable operand at all: the scope authority is unreadable
                // too, so nothing links it to the witness scope except doubt.
                await plantAnchor(runtimePool, scopeA, {
                    balanceValue: '4',
                    cacheKey: fullyCorruptAnchorCacheKey,
                    itemId: itemPrimary,
                    legalEntityId: witnessLegalEntityA,
                    locationId: locationPrimary,
                    parameterOverrides: {
                        [reconciliationIds.parameterIds.legalEntityId]: 'not-a-uuid',
                    },
                    principalId: principalA,
                    queryId: reconciliationIds.onHandQueryId,
                    // Its stored scope is the only authority left, and it names this
                    // scope. Excluding it here would drop it from every report.
                    scopeLegalEntityIds: [witnessLegalEntityA],
                });
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [witnessLegalEntityA],
                    scopeId: 'witness-scope',
                });
                const anchors = arm(report, 'aggregateAnchors');
                strict_1.default.equal(report.outcome, 'indeterminate', 'an anchor the sweep could not check must never leave the scope reading clean');
                for (const cacheKey of [
                    partiallyCorruptAnchorCacheKey,
                    fullyCorruptAnchorCacheKey,
                ]) {
                    strict_1.default.ok(anchors.unverifiableSubjectIds.includes(cacheKey), `${cacheKey} must be reported, not excluded`);
                    strict_1.default.equal(anchors.excludedSubjects.some((excluded) => excluded.subjectId === cacheKey), false, `${cacheKey} must not be silently excluded`);
                    const finding = findingFor(report, 'AGGREGATE_ANCHOR_PARAMETERS_UNRECOGNIZED', cacheKey);
                    strict_1.default.equal(finding.observedValue, null);
                }
                // The positive witness, in the same run: a clean anchor with all
                // parameters valid is still attributed and reconciled normally, so
                // the fix is not "mark everything indeterminate".
                const witnessAnchorKey = await currentAnchorCacheKey(database.pool, scopeA, reconciliationIds.onHandQueryId, [
                    plantedAnchorCacheKey,
                    unrecognizedAnchorCacheKey,
                    scopeDivergedAnchorCacheKey,
                    overflowingAnchorCacheKey,
                    partiallyCorruptAnchorCacheKey,
                    fullyCorruptAnchorCacheKey,
                ]);
                strict_1.default.deepEqual(anchors.consistentSubjectIds, [witnessAnchorKey]);
                strict_1.default.deepEqual(arm(report, 'sourceDocuments').consistentSubjectIds, [witnessLineId]);
                strict_1.default.equal(arm(report, 'sourceDocuments').outcome, 'consistent');
                // Exclusion still names what it dropped and why.
                strict_1.default.ok(anchors.excludedSubjects.length > 0);
                for (const excluded of anchors.excludedSubjects) {
                    strict_1.default.match(excluded.reason, /^(?:outOfScope|supersededGeneration)$/u);
                    strict_1.default.match(excluded.subjectId, /^[0-9a-f]{64}$/u);
                }
                const rendered = (0, inventory_reconciliation_service_js_1.renderInventoryReconciliationReport)(report).join('\n');
                strict_1.default.ok(rendered.includes(`excluded ${anchors.excludedSubjects[0].subjectId} (${anchors.excludedSubjects[0].reason})`), 'the operator can read what the sweep left out and why');
            });
            await t.test('an anchor with no readable attribution authority is still reported', async () => {
                // `legal_entity_ids uuid[] NOT NULL` forbids a null ARRAY, not null
                // ELEMENTS, and the zero-uuid predicate evaluates to NULL for one,
                // which a CHECK accepts. Whether that row is insertable is a fact
                // about PostgreSQL, so it is executed rather than argued.
                const planted = await plantNullScopeAnchor(runtimePool, scopeA, {
                    cacheKey: authorityLessAnchorCacheKey,
                    itemId: itemPrimary,
                    locationId: locationPrimary,
                    principalId: principalA,
                    queryId: reconciliationIds.onHandQueryId,
                });
                strict_1.default.equal(planted, true, 'the storage contract admits an anchor whose stored scope names nothing');
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [witnessLegalEntityA],
                    scopeId: 'authority-less-scope',
                });
                const anchors = arm(report, 'aggregateAnchors');
                strict_1.default.ok(anchors.unverifiableSubjectIds.includes(authorityLessAnchorCacheKey), 'an anchor no authority can place must be reported by every scope, or it is reported by none');
                strict_1.default.equal(anchors.excludedSubjects.some((excluded) => excluded.subjectId === authorityLessAnchorCacheKey), false);
                strict_1.default.notEqual(report.outcome, 'consistent');
                // Its stored scope is not an identity, so no digest can be derived
                // for it. Saying nothing would let the integrity verdict count it as
                // consistent while never having checked it.
                const unchecked = findingFor(report, 'AGGREGATE_ANCHOR_INTEGRITY_UNVERIFIABLE', authorityLessAnchorCacheKey);
                strict_1.default.equal(unchecked.observedValue, null);
                strict_1.default.ok(report.integrity.unverifiableSubjectIds.includes(authorityLessAnchorCacheKey));
                strict_1.default.equal(report.integrity.consistentSubjectIds.includes(authorityLessAnchorCacheKey), false, 'an anchor whose digest was never checked is never integrity-consistent');
                // The same trusted-shape assumption one step downstream: attribution
                // recovers the scope from a valid operand, and the scope-agreement
                // comparison then reads the stored member. A nested array reaches it
                // with every parameter valid, which the null-element case never does.
                await plantNestedScopeAnchor(runtimePool, scopeA, {
                    cacheKey: nestedScopeAnchorCacheKey,
                    itemId: itemPrimary,
                    legalEntityId: witnessLegalEntityA,
                    locationId: locationPrimary,
                    principalId: principalA,
                    queryId: reconciliationIds.onHandQueryId,
                });
                const nested = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [witnessLegalEntityA],
                    scopeId: 'nested-scope',
                });
                const divergence = findingFor(nested, 'AGGREGATE_ANCHOR_SCOPE_DIVERGED', nestedScopeAnchorCacheKey);
                strict_1.default.equal(divergence.observedValue, witnessLegalEntityA);
                strict_1.default.match(divergence.declaredValue ?? '', /\[\[/u);
                strict_1.default.ok(arm(nested, 'aggregateAnchors').discrepantSubjectIds.includes(nestedScopeAnchorCacheKey));
                strict_1.default.notEqual(nested.outcome, 'consistent');
                // This anchor is classified on BOTH severities of the same axis --
                // integrity unverifiable because its stored scope is not an identity,
                // then scope-diverged because that scope contradicts its operand. The
                // three states must partition: one subject, one state, counted once.
                strict_1.default.ok(arm(nested, 'aggregateAnchors').discrepantSubjectIds.includes(nestedScopeAnchorCacheKey));
                for (const verdict of [nested.balances, nested.integrity]) {
                    strict_1.default.deepEqual(verdict.discrepantSubjectIds.filter((subjectId) => verdict.unverifiableSubjectIds.includes(subjectId)), [], `${verdict.axis} must not report one subject as both discrepant and unverifiable`);
                }
                const nestedAnchors = arm(nested, 'aggregateAnchors');
                strict_1.default.deepEqual(nestedAnchors.discrepantSubjectIds.filter((subjectId) => nestedAnchors.unverifiableSubjectIds.includes(subjectId)), [], 'the arm must not report one subject in two states');
                strict_1.default.equal(nestedAnchors.subjectCount, new Set(nestedAnchors.subjectIds).size, 'a subject classified on both severities is counted once');
            });
            await t.test('the returned anchor object carries no raw stored scope', async () => {
                // Asserted on the OBJECT, never on the type: the whole defect was that
                // `AnchorRow` already claimed the property was gone while the spread
                // kept putting it back at runtime.
                const anchors = await withModuleRole(runtimePool, scopeA, (client) => (0, inventory_reconciliation_service_js_1.selectAnchors)(client, scopeA.context));
                strict_1.default.ok(anchors.length > 0, 'the control must observe real anchors, not an empty set');
                for (const anchor of anchors) {
                    strict_1.default.equal(Object.hasOwn(anchor, 'legalEntityIds'), false, `${anchor.cacheKey} still carries the raw stored scope`);
                    strict_1.default.deepEqual(Object.keys(anchor).filter((key) => /legal/iu.test(key)), ['legalEntityScope']);
                }
                // The normalized form is still there and still validated, so this is
                // an absence control rather than a "delete the field" control.
                const nested = anchors.find((anchor) => anchor.cacheKey === nestedScopeAnchorCacheKey);
                strict_1.default.ok(nested);
                strict_1.default.equal(nested.legalEntityScope.wellFormed, false);
                strict_1.default.deepEqual(nested.legalEntityScope.ids, []);
            });
            await t.test('a movement effective on a different day than its document is detected', async () => {
                // Every quantity, item, unit, location and source identity agrees.
                // Only the date the movement takes effect differs, which decides the
                // period it lands in and every as-of balance that contains it.
                const transactionId = (0, node_crypto_1.randomUUID)();
                const transactionLineId = (0, node_crypto_1.randomUUID)();
                const movementId = (0, node_crypto_1.randomUUID)();
                await withModuleRole(runtimePool, scopeA, async (client) => {
                    await insertTransactionHeader(client, scopeA, binding, {
                        legalEntityId: witnessLegalEntityA,
                        number: `EFF-${transactionId.slice(0, 12)}`,
                        reasonCode: 'RECONCILE',
                        reasonNarrative: 'Effective-date control',
                        sourceId: 'reconcile-effective',
                        sourceType: 'adjustment',
                        state: 'posted',
                        transactionId,
                        type: 'adjustment',
                    });
                    await insertEntity(client, scopeA, binding, binding.transactionLine, {
                        legalEntityId: witnessLegalEntityA,
                        overrides: {
                            inventory_transaction_line_from_location_id: null,
                            inventory_transaction_line_item_id: itemPrimary,
                            inventory_transaction_line_line_number: 1,
                            inventory_transaction_line_quantity: '2',
                            inventory_transaction_line_to_location_id: locationSecondary,
                            inventory_transaction_line_unit_id: 'EA',
                        },
                        recordId: transactionLineId,
                        relationIds: {
                            [binding.transaction.entity.entityId]: transactionId,
                        },
                    });
                    await insertMovement(client, scopeA, binding, {
                        businessPeriod: '2026-07-28',
                        effectiveAt: '2026-07-28T12:00:00.000Z',
                        itemId: itemPrimary,
                        legalEntityId: witnessLegalEntityA,
                        locationId: locationSecondary,
                        movementId,
                        quantityDelta: '2',
                        sourceId: 'reconcile-effective',
                        sourceLine: '1',
                        sourceType: 'adjustment',
                        transactionId,
                        transactionLineId,
                    });
                });
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [witnessLegalEntityA],
                    scopeId: 'effective-date-scope',
                });
                const drift = findingFor(report, 'SOURCE_DOCUMENT_EFFECTIVE_AT_DIVERGED', transactionLineId);
                strict_1.default.equal(drift.declaredValue, effectiveAt);
                strict_1.default.equal(drift.observedValue, '2026-07-28T12:00:00.000Z');
                strict_1.default.equal(drift.detail.movementId, movementId);
                strict_1.default.ok(arm(report, 'sourceDocuments').discrepantSubjectIds.includes(transactionLineId));
                strict_1.default.equal(report.findings.filter((finding) => finding.subjectId === transactionLineId &&
                    finding.code === 'SOURCE_DOCUMENT_QUANTITY_DIVERGED').length, 0, 'the quantities agree; only the effective date diverges');
            });
            await t.test('a movement filed under the wrong line or posted in the wrong role is detected', async () => {
                const transactionId = (0, node_crypto_1.randomUUID)();
                const transactionLineId = (0, node_crypto_1.randomUUID)();
                const movementId = (0, node_crypto_1.randomUUID)();
                await withModuleRole(runtimePool, scopeA, async (client) => {
                    await insertTransactionHeader(client, scopeA, binding, {
                        legalEntityId: witnessLegalEntityA,
                        number: `PRV-${transactionId.slice(0, 12)}`,
                        reasonCode: 'RECONCILE',
                        reasonNarrative: 'Provenance control',
                        sourceId: 'reconcile-provenance',
                        sourceType: 'adjustment',
                        state: 'posted',
                        transactionId,
                        type: 'adjustment',
                    });
                    await insertEntity(client, scopeA, binding, binding.transactionLine, {
                        legalEntityId: witnessLegalEntityA,
                        overrides: {
                            inventory_transaction_line_from_location_id: null,
                            inventory_transaction_line_item_id: itemPrimary,
                            inventory_transaction_line_line_number: 1,
                            inventory_transaction_line_quantity: '2',
                            inventory_transaction_line_to_location_id: locationOrphan,
                            inventory_transaction_line_unit_id: 'EA',
                        },
                        recordId: transactionLineId,
                        relationIds: {
                            [binding.transaction.entity.entityId]: transactionId,
                        },
                    });
                    // Quantity, item, location, unit, source identity and effective
                    // date all agree. Only the provenance differs.
                    await insertMovement(client, scopeA, binding, {
                        itemId: itemPrimary,
                        legalEntityId: witnessLegalEntityA,
                        locationId: locationOrphan,
                        movementId,
                        postingRole: 'transfer',
                        quantityDelta: '2',
                        sourceId: 'reconcile-provenance',
                        sourceLine: '2',
                        sourceType: 'adjustment',
                        transactionId,
                        transactionLineId,
                    });
                });
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [witnessLegalEntityA],
                    scopeId: 'provenance-scope',
                });
                const sourceLine = findingFor(report, 'SOURCE_DOCUMENT_SOURCE_LINE_DIVERGED', transactionLineId);
                strict_1.default.equal(sourceLine.declaredValue, '1');
                strict_1.default.equal(sourceLine.observedValue, '2');
                const postingRole = findingFor(report, 'SOURCE_DOCUMENT_POSTING_ROLE_DIVERGED', transactionLineId);
                strict_1.default.equal(postingRole.observedValue?.endsWith('_transfer'), true);
                strict_1.default.equal(postingRole.declaredValue?.endsWith('_adjustment'), true);
                strict_1.default.equal(report.findings.filter((finding) => finding.subjectId === transactionLineId &&
                    finding.code === 'SOURCE_DOCUMENT_QUANTITY_DIVERGED').length, 0, 'the quantities agree; only the provenance diverges');
            });
            await t.test('a discrepancy recorded against a now-superseded anchor is still surfaced', async () => {
                strict_1.default.ok(recordedDiscrepancyAnchorKey);
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [legalEntityA],
                    scopeId: 'superseded-discrepancy-scope',
                });
                const anchors = arm(report, 'aggregateAnchors');
                const preserved = findingFor(report, 'RECORDED_ANCHOR_DISCREPANCY_PRESERVED', recordedDiscrepancyAnchorKey);
                strict_1.default.equal(preserved.detail.recordedDiscrepancyCount, '1');
                strict_1.default.notEqual(preserved.detail.movementGeneration, preserved.detail.supersededBy, 'the control is only meaningful once the generation has moved on');
                strict_1.default.equal(anchors.excludedSubjects.some((excluded) => excluded.subjectId === recordedDiscrepancyAnchorKey), false, 'excluding it would bury every recorded discrepancy the next posting supersedes');
                strict_1.default.ok(anchors.discrepantSubjectIds.includes(recordedDiscrepancyAnchorKey));
            });
            await t.test('the balance and integrity verdicts are independent in both directions', async () => {
                // A: correct balance, corrupt digest. Integrity only.
                await plantAnchor(runtimePool, scopeA, {
                    anchorDigest: 'fe'.repeat(32),
                    balanceValue: '5',
                    cacheKey: corruptDigestAnchorCacheKey,
                    itemId: itemPrimary,
                    legalEntityId: witnessLegalEntityA,
                    locationId: locationPrimary,
                    principalId: principalA,
                    queryId: reconciliationIds.onHandQueryId,
                });
                // B: wrong balance, self-consistent digest. Balance only.
                await plantAnchor(runtimePool, scopeA, {
                    balanceValue: '77',
                    cacheKey: divergedBalanceAnchorCacheKey,
                    itemId: itemPrimary,
                    legalEntityId: witnessLegalEntityA,
                    locationId: locationOrphan,
                    principalId: principalA,
                    queryId: reconciliationIds.onHandQueryId,
                });
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [witnessLegalEntityA],
                    scopeId: 'independence-scope',
                });
                // A corrupt digest is an INTEGRITY fact and must not move balance.
                const digest = findingFor(report, 'AGGREGATE_ANCHOR_DIGEST_DIVERGED', corruptDigestAnchorCacheKey);
                strict_1.default.equal(digest.declaredValue, 'fe'.repeat(32));
                strict_1.default.match(digest.observedValue ?? '', /^[0-9a-f]{64}$/u);
                strict_1.default.ok(report.integrity.discrepantSubjectIds.includes(corruptDigestAnchorCacheKey));
                strict_1.default.ok(report.balances.consistentSubjectIds.includes(corruptDigestAnchorCacheKey), 'a corrupt digest over a correct balance must leave the balance verdict clean');
                // A wrong balance is a BALANCE fact and must not move integrity.
                const ledger = findingFor(report, 'AGGREGATE_ANCHOR_LEDGER_DIVERGED', divergedBalanceAnchorCacheKey);
                strict_1.default.equal(ledger.declaredValue, '77');
                strict_1.default.equal(ledger.observedValue, '2');
                strict_1.default.ok(report.balances.discrepantSubjectIds.includes(divergedBalanceAnchorCacheKey));
                strict_1.default.ok(report.integrity.consistentSubjectIds.includes(divergedBalanceAnchorCacheKey), 'a wrong balance with an intact digest must leave the integrity verdict clean');
                strict_1.default.equal(report.balances.outcome, 'discrepant');
                strict_1.default.equal(report.integrity.outcome, 'discrepant');
                const rendered = (0, inventory_reconciliation_service_js_1.renderInventoryReconciliationReport)(report).join('\n');
                strict_1.default.ok(rendered.includes('balances=DISCREPANT integrity=DISCREPANT'));
            });
            await t.test('a movement column nobody classified fails construction', async () => {
                // Planted, not read: the compiled contract is mutated so a column
                // exists that the classification map has never heard of.
                const mutated = structuredClone(fixture.storage);
                const movement = mutated.entities.find((entity) => entity.entityId.endsWith(':entity.inventory_movement'));
                strict_1.default.ok(movement);
                const template = movement.columns[0];
                strict_1.default.ok(template);
                movement.columns = [
                    ...movement.columns,
                    {
                        ...structuredClone(template),
                        canonicalFieldId: `${design_in_use_js_1.APPLICATION_NAMESPACE}:field.inventory_movement_unclassified_probe`,
                        physicalName: 'unclassified_probe',
                    },
                ];
                strict_1.default.throws(() => new inventory_reconciliation_service_js_1.PostgresInventoryReconciliationService(runtimePool, {
                    ...reconciliationRegistration,
                    storageTarget: mutated,
                }), (error) => error instanceof inventory_reconciliation_service_js_1.InventoryReconciliationError &&
                    error.code === 'INVENTORY_RECONCILIATION_STORAGE_INVALID' &&
                    /unclassified: .*unclassified_probe/u.test(error.message));
                // The same ratchet over the INFRASTRUCTURE columns, which live
                // outside `entity.columns` and which a confirm review found the
                // field-column ratchet structurally cannot see.
                const rebound = structuredClone(fixture.storage);
                const reboundMovement = rebound.entities.find((entity) => entity.entityId.endsWith(':entity.inventory_movement'));
                strict_1.default.ok(reboundMovement?.legalEntity);
                reboundMovement.legalEntity = {
                    ...reboundMovement.legalEntity,
                    column: 'legal_entity_id',
                };
                reboundMovement.recordIdentity = {
                    ...reboundMovement.recordIdentity,
                    column: 'unclassified_infrastructure',
                };
                strict_1.default.throws(() => new inventory_reconciliation_service_js_1.PostgresInventoryReconciliationService(runtimePool, {
                    ...reconciliationRegistration,
                    storageTarget: rebound,
                }), (error) => error instanceof inventory_reconciliation_service_js_1.InventoryReconciliationError &&
                    /infrastructure columns are unclassified: .*unclassified_infrastructure/u.test(error.message));
                // The unmutated contract still constructs, so the ratchet is not
                // simply refusing everything.
                strict_1.default.doesNotThrow(() => new inventory_reconciliation_service_js_1.PostgresInventoryReconciliationService(runtimePool, reconciliationRegistration));
            });
            await t.test('a movement whose reason or transaction link contradicts its document is detected', async () => {
                const transactionId = (0, node_crypto_1.randomUUID)();
                const transactionLineId = (0, node_crypto_1.randomUUID)();
                const movementId = (0, node_crypto_1.randomUUID)();
                await withModuleRole(runtimePool, scopeA, async (client) => {
                    await insertTransactionHeader(client, scopeA, binding, {
                        legalEntityId: witnessLegalEntityA,
                        number: `AUD-${transactionId.slice(0, 12)}`,
                        reasonCode: 'AUDIT',
                        reasonNarrative: 'Audited reason',
                        sourceId: 'reconcile-audit',
                        sourceType: 'adjustment',
                        state: 'posted',
                        transactionId,
                        type: 'adjustment',
                    });
                    await insertEntity(client, scopeA, binding, binding.transactionLine, {
                        legalEntityId: witnessLegalEntityA,
                        overrides: {
                            inventory_transaction_line_from_location_id: null,
                            inventory_transaction_line_item_id: itemPrimary,
                            inventory_transaction_line_line_number: 1,
                            inventory_transaction_line_quantity: '1',
                            inventory_transaction_line_to_location_id: locationSecondary,
                            inventory_transaction_line_unit_id: 'EA',
                        },
                        recordId: transactionLineId,
                        relationIds: {
                            [binding.transaction.entity.entityId]: transactionId,
                        },
                    });
                    // Quantity, item, location, unit, effective date, source line and
                    // posting role all agree. The reason contradicts the header, and
                    // the movement's own transaction key names a DIFFERENT posted
                    // transaction than the line it belongs to.
                    await insertMovement(client, scopeA, binding, {
                        itemId: itemPrimary,
                        legalEntityId: witnessLegalEntityA,
                        locationId: locationSecondary,
                        movementId,
                        quantityDelta: '1',
                        reasonCode: 'WRONG',
                        reasonNarrative: null,
                        sourceId: 'reconcile-audit',
                        sourceLine: '1',
                        sourceType: 'adjustment',
                        transactionId: witnessTransactionIdForLink,
                        transactionLineId,
                    });
                });
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [witnessLegalEntityA],
                    scopeId: 'audit-scope',
                });
                const reason = findingFor(report, 'SOURCE_DOCUMENT_REASON_DIVERGED', transactionLineId);
                strict_1.default.equal(reason.declaredValue, 'AUDIT/Audited reason');
                strict_1.default.equal(reason.observedValue, 'WRONG/');
                const link = findingFor(report, 'SOURCE_DOCUMENT_TRANSACTION_LINK_DIVERGED', transactionLineId);
                strict_1.default.equal(link.declaredValue, transactionId);
                strict_1.default.equal(link.observedValue, witnessTransactionIdForLink);
                // Both are provenance: no balance moved, so the balance verdict must
                // still count this line as consistent.
                strict_1.default.ok(report.integrity.discrepantSubjectIds.includes(transactionLineId));
                strict_1.default.ok(report.balances.consistentSubjectIds.includes(transactionLineId), 'neither a wrong reason nor a wrong transaction key changes a balance');
            });
            await t.test('an arm that observed nothing makes both verdicts indeterminate', async () => {
                // One clean posted line, and no live anchors at all: every anchor
                // attributable to this scope is superseded by now. Reading the axes
                // off subjects alone let the anchor sweep's blindness disappear.
                const transactionId = (0, node_crypto_1.randomUUID)();
                const transactionLineId = (0, node_crypto_1.randomUUID)();
                await withModuleRole(runtimePool, scopeA, async (client) => {
                    await insertTransactionHeader(client, scopeA, binding, {
                        legalEntityId: quietLegalEntityA,
                        number: `BLD-${transactionId.slice(0, 12)}`,
                        reasonCode: 'RECONCILE',
                        reasonNarrative: null,
                        sourceId: 'reconcile-blind',
                        sourceType: 'adjustment',
                        state: 'posted',
                        transactionId,
                        type: 'adjustment',
                    });
                    await insertEntity(client, scopeA, binding, binding.transactionLine, {
                        legalEntityId: quietLegalEntityA,
                        overrides: {
                            inventory_transaction_line_from_location_id: null,
                            inventory_transaction_line_item_id: itemPrimary,
                            inventory_transaction_line_line_number: 1,
                            inventory_transaction_line_quantity: '4',
                            inventory_transaction_line_to_location_id: locationPrimary,
                            inventory_transaction_line_unit_id: 'EA',
                        },
                        recordId: transactionLineId,
                        relationIds: {
                            [binding.transaction.entity.entityId]: transactionId,
                        },
                    });
                    await insertMovement(client, scopeA, binding, {
                        itemId: itemPrimary,
                        legalEntityId: quietLegalEntityA,
                        locationId: locationPrimary,
                        movementId: (0, node_crypto_1.randomUUID)(),
                        quantityDelta: '4',
                        sourceId: 'reconcile-blind',
                        sourceLine: '1',
                        sourceType: 'adjustment',
                        transactionId,
                        transactionLineId,
                    });
                });
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [quietLegalEntityA],
                    scopeId: 'blind-arm-scope',
                });
                // The document really is clean -- that is what makes this decisive.
                strict_1.default.deepEqual(arm(report, 'sourceDocuments').consistentSubjectIds, [transactionLineId]);
                strict_1.default.equal(arm(report, 'sourceDocuments').outcome, 'consistent');
                strict_1.default.equal(arm(report, 'aggregateAnchors').subjectCount, 0);
                for (const verdict of [report.balances, report.integrity]) {
                    strict_1.default.equal(verdict.outcome, 'indeterminate', `${verdict.axis} must not read clean while an arm observed nothing`);
                }
            });
            await t.test('a verdict is derived from what ran, so silence is never a clean bill of health', async () => {
                // FINDING 2, structurally impossible: a posted line with NO movements.
                // The per-movement comparison loop never runs, so nothing on the
                // integrity axis was examined for this line.
                const emptyTransactionId = (0, node_crypto_1.randomUUID)();
                const emptyLineId = (0, node_crypto_1.randomUUID)();
                await withModuleRole(runtimePool, scopeA, async (client) => {
                    await insertTransactionHeader(client, scopeA, binding, {
                        legalEntityId: witnessLegalEntityA,
                        number: `NIL-${emptyTransactionId.slice(0, 12)}`,
                        reasonCode: 'RECONCILE',
                        reasonNarrative: null,
                        sourceId: 'reconcile-empty',
                        sourceType: 'adjustment',
                        state: 'posted',
                        transactionId: emptyTransactionId,
                        type: 'adjustment',
                    });
                    await insertEntity(client, scopeA, binding, binding.transactionLine, {
                        legalEntityId: witnessLegalEntityA,
                        overrides: {
                            inventory_transaction_line_from_location_id: null,
                            inventory_transaction_line_item_id: itemPrimary,
                            inventory_transaction_line_line_number: 1,
                            inventory_transaction_line_quantity: '9',
                            inventory_transaction_line_to_location_id: locationSecondary,
                            inventory_transaction_line_unit_id: 'EA',
                        },
                        recordId: emptyLineId,
                        relationIds: {
                            [binding.transaction.entity.entityId]: emptyTransactionId,
                        },
                    });
                });
                // Fresh and LIVE in this scope: the earlier planted anchors are
                // superseded by now, and a superseded anchor is excluded rather than
                // examined, which would make these assertions vacuous.
                await plantAnchor(runtimePool, scopeA, {
                    balanceValue: `1${'0'.repeat(20)}`,
                    cacheKey: liveOverflowAnchorCacheKey,
                    itemId: itemPrimary,
                    legalEntityId: witnessLegalEntityA,
                    locationId: locationSecondary,
                    principalId: principalA,
                    queryId: reconciliationIds.onHandQueryId,
                });
                await plantNullScopeAnchor(runtimePool, scopeA, {
                    cacheKey: liveUnplaceableAnchorCacheKey,
                    itemId: itemPrimary,
                    locationId: locationSecondary,
                    principalId: principalA,
                    queryId: reconciliationIds.onHandQueryId,
                });
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [witnessLegalEntityA],
                    scopeId: 'derived-verdict-scope',
                });
                const documents = arm(report, 'sourceDocuments');
                const anchors = arm(report, 'aggregateAnchors');
                // The balance check DID run for it and found a count divergence.
                strict_1.default.ok(documents.examinedBalanceSubjectIds.includes(emptyLineId), 'the balance comparison ran for this line');
                strict_1.default.ok(report.balances.discrepantSubjectIds.includes(emptyLineId));
                // Nothing on the integrity axis ran, so it cannot be clean there.
                strict_1.default.equal(documents.examinedIntegritySubjectIds.includes(emptyLineId), false, 'no movement means no integrity comparison executed');
                strict_1.default.equal(report.integrity.consistentSubjectIds.includes(emptyLineId), false, 'a line whose provenance was never examined is never integrity-consistent');
                strict_1.default.ok(report.integrity.unverifiableSubjectIds.includes(emptyLineId));
                // FINDING 1, structurally impossible: the superseded anchor carrying a
                // recorded discrepancy. Its branch never re-derives a balance.
                strict_1.default.ok(recordedDiscrepancyAnchorKey);
                const supersededReport = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [legalEntityA],
                    scopeId: 'superseded-axis-scope',
                });
                const supersededAnchors = arm(supersededReport, 'aggregateAnchors');
                strict_1.default.ok(supersededAnchors.discrepantSubjectIds.includes(recordedDiscrepancyAnchorKey));
                strict_1.default.equal(supersededAnchors.examinedBalanceSubjectIds.includes(recordedDiscrepancyAnchorKey), false, 'the superseded branch re-derives nothing, so no balance check ran');
                strict_1.default.equal(supersededReport.balances.consistentSubjectIds.includes(recordedDiscrepancyAnchorKey), false, 'an anchor whose balance was never re-derived is never balance-consistent');
                // FINDING 3, structurally impossible: integrity that RAN and succeeded
                // reports itself verified, so an unrelated balance failure on the same
                // subject cannot contaminate it. The overflowing anchor's balance is
                // out of contract; its digest derives perfectly.
                strict_1.default.ok(anchors.examinedIntegritySubjectIds.includes(liveOverflowAnchorCacheKey));
                strict_1.default.ok(report.integrity.consistentSubjectIds.includes(liveOverflowAnchorCacheKey), 'a balance the sweep cannot read must not make integrity indeterminate');
                strict_1.default.equal(anchors.examinedBalanceSubjectIds.includes(liveOverflowAnchorCacheKey), false, 'the balance was out of contract, so no ledger comparison ran');
                strict_1.default.ok(report.balances.unverifiableSubjectIds.includes(liveOverflowAnchorCacheKey));
                // Examined on NEITHER axis: unverifiable on both, never consistent.
                strict_1.default.equal(anchors.examinedBalanceSubjectIds.includes(liveUnplaceableAnchorCacheKey), false);
                strict_1.default.equal(anchors.examinedIntegritySubjectIds.includes(liveUnplaceableAnchorCacheKey), false);
                for (const verdict of [report.balances, report.integrity]) {
                    strict_1.default.ok(verdict.unverifiableSubjectIds.includes(liveUnplaceableAnchorCacheKey), `${verdict.axis} must not call an unexamined subject consistent`);
                }
                // That anchor is classified twice -- integrity unverifiable, then
                // parameters unrecognized -- and must still be ONE subject. Counting
                // the classifications rather than the subjects inflated the arm's
                // count and listed the same cache key twice.
                strict_1.default.equal(anchors.unverifiableSubjectIds.filter((subjectId) => subjectId === liveUnplaceableAnchorCacheKey).length, 1, 'a subject classified twice is still one subject');
                strict_1.default.equal(anchors.subjectCount, new Set(anchors.subjectIds).size, 'the arm counts distinct subjects, not classifications');
                // The three states must PARTITION. A subject classified on both
                // severities -- integrity unverifiable and scope diverged, which the
                // nested-scope fixture produces for one cache key -- was counted once
                // in each set and appeared in both lists.
                for (const armReport of report.arms) {
                    const overlap = armReport.discrepantSubjectIds.filter((subjectId) => armReport.unverifiableSubjectIds.includes(subjectId));
                    strict_1.default.deepEqual(overlap, [], `${armReport.armId} must not report one subject as both discrepant and unverifiable`);
                }
                for (const verdict of [report.balances, report.integrity]) {
                    strict_1.default.deepEqual(verdict.discrepantSubjectIds.filter((subjectId) => verdict.unverifiableSubjectIds.includes(subjectId)), [], `${verdict.axis} must not report one subject in two states`);
                }
            });
            await t.test('a movement booked to another legal entity is detected, restore or not', async () => {
                // A confirm review reasoned that a movement with a correct line link
                // and a different legal entity would reconcile clean in a scope naming
                // both entities -- every other column agreeing. The scenario is real
                // in the reconciler and UNREACHABLE in storage: the movement-to-line
                // relation's foreign key is entity-scoped, so the state cannot exist.
                // Observed here rather than argued, and rather than guarding it with a
                // branch nothing could ever execute.
                const transactionId = (0, node_crypto_1.randomUUID)();
                const transactionLineId = (0, node_crypto_1.randomUUID)();
                const crossEntityMovementId = (0, node_crypto_1.randomUUID)();
                await withModuleRole(runtimePool, scopeA, async (client) => {
                    await insertTransactionHeader(client, scopeA, binding, {
                        legalEntityId: witnessLegalEntityA,
                        number: `XLE-${transactionId.slice(0, 12)}`,
                        reasonCode: 'RECONCILE',
                        reasonNarrative: null,
                        sourceId: 'reconcile-cross-entity',
                        sourceType: 'adjustment',
                        state: 'posted',
                        transactionId,
                        type: 'adjustment',
                    });
                    await insertEntity(client, scopeA, binding, binding.transactionLine, {
                        legalEntityId: witnessLegalEntityA,
                        overrides: {
                            inventory_transaction_line_from_location_id: null,
                            inventory_transaction_line_item_id: itemPrimary,
                            inventory_transaction_line_line_number: 1,
                            inventory_transaction_line_quantity: '8',
                            inventory_transaction_line_to_location_id: locationSecondary,
                            inventory_transaction_line_unit_id: 'EA',
                        },
                        recordId: transactionLineId,
                        relationIds: {
                            [binding.transaction.entity.entityId]: transactionId,
                        },
                    });
                });
                // Ordinary writes are refused by the entity-scoped relation foreign
                // key, and that alone was once taken as proof the state could not
                // exist.
                await strict_1.default.rejects(withModuleRole(runtimePool, scopeA, (client) => insertMovement(client, scopeA, binding, {
                    itemId: itemPrimary,
                    legalEntityId: quietLegalEntityA,
                    locationId: locationSecondary,
                    movementId: (0, node_crypto_1.randomUUID)(),
                    quantityDelta: '8',
                    sourceId: 'reconcile-cross-entity',
                    sourceLine: '1',
                    sourceType: 'adjustment',
                    transactionId,
                    transactionLineId,
                })), (error) => error.code === '23503', 'an ordinary write must be refused by the entity-scoped foreign key');
                // But a constraint-disabled restore creates it, which is named in the
                // threat model and which this repository already uses to build
                // adversarial fixtures. A guarantee that holds only while constraints
                // are enabled is not a guarantee against a restore.
                const restored = await database.pool.connect();
                try {
                    await restored.query('SET session_replication_role = replica');
                    await restored.query(`SELECT set_config('north_star.tenant_id',$1,false),
                      set_config('north_star.environment_id',$2,false),
                      set_config('north_star.principal_id',$3,false),
                      set_config('north_star.request_id',$4,false)`, [tenantA, environmentA, principalA, (0, node_crypto_1.randomUUID)()]);
                    await insertMovement(restored, scopeA, binding, {
                        itemId: itemPrimary,
                        legalEntityId: quietLegalEntityA,
                        locationId: locationSecondary,
                        movementId: crossEntityMovementId,
                        quantityDelta: '8',
                        sourceId: 'reconcile-cross-entity',
                        sourceLine: '1',
                        sourceType: 'adjustment',
                        transactionId,
                        transactionLineId,
                    });
                }
                finally {
                    await restored.query('RESET session_replication_role');
                    restored.release();
                }
                const report = await reconciliation.reconcile(scopeA.context, {
                    legalEntityIds: [witnessLegalEntityA, quietLegalEntityA],
                    scopeId: 'cross-entity-scope',
                });
                const diverged = findingFor(report, 'SOURCE_DOCUMENT_LEGAL_ENTITY_DIVERGED', transactionLineId);
                strict_1.default.equal(diverged.declaredValue, witnessLegalEntityA);
                strict_1.default.equal(diverged.observedValue, quietLegalEntityA);
                strict_1.default.equal(diverged.detail.movementId, crossEntityMovementId);
                // Balances are entity-keyed, so this is a BALANCE fact.
                strict_1.default.ok(report.balances.discrepantSubjectIds.includes(transactionLineId));
                strict_1.default.equal(report.balances.consistentSubjectIds.includes(transactionLineId), false, 'a movement booked to another entity must never read balance-consistent');
                // Nothing else diverges, which is what makes the control decisive.
                strict_1.default.equal(report.findings.filter((finding) => finding.subjectId === transactionLineId &&
                    finding.code === 'SOURCE_DOCUMENT_QUANTITY_DIVERGED').length, 0, 'the quantity agrees at the location; only the entity differs');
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
});
function arm(report, armId) {
    const found = report.arms.find((candidate) => candidate.armId === armId);
    strict_1.default.ok(found, `missing arm ${armId}`);
    return found;
}
function findingFor(report, code, subjectId) {
    const matches = report.findings.filter((finding) => finding.code === code && finding.subjectId === subjectId);
    strict_1.default.equal(matches.length, 1, `expected exactly one ${code} for ${subjectId}`);
    return matches[0];
}
async function waitForGenerationLockWaiter(pool) {
    const deadline = process.hrtime.bigint() + 15000000000n;
    while (process.hrtime.bigint() < deadline) {
        const result = await pool.query(`SELECT activity.pid
         FROM pg_catalog.pg_stat_activity AS activity
         JOIN pg_catalog.pg_locks AS lock_record
           ON lock_record.pid = activity.pid
        WHERE activity.datname = current_database()
          AND activity.application_name = 'g3-r1-reconciliation'
          AND activity.wait_event_type = 'Lock'
          AND activity.wait_event = 'advisory'
          AND lock_record.locktype = 'advisory'
          AND lock_record.mode = 'ShareLock'
          AND NOT lock_record.granted
        ORDER BY activity.pid
        LIMIT 1`);
        const pid = result.rows[0]?.pid;
        if (typeof pid === 'number')
            return pid;
        await new Promise((resolveTurn) => setImmediate(resolveTurn));
    }
    throw new Error('the reconciliation never waited on the aggregate-generation guard');
}
function onlyFinding(report, code) {
    const matches = report.findings.filter((finding) => finding.code === code);
    strict_1.default.equal(matches.length, 1, `expected exactly one ${code}`);
    return matches[0];
}
async function assertForcedRowLevelSecurity(pool, binding) {
    const relations = [
        binding.movement.tableName,
        binding.transaction.tableName,
        binding.transactionLine.tableName,
    ];
    const managed = await pool.query(`SELECT relation.relname AS relation,
            relation.relrowsecurity AS enabled,
            relation.relforcerowsecurity AS forced
       FROM pg_class AS relation
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'north_star_module'
        AND relation.relname = ANY($1::text[])`, [relations]);
    strict_1.default.equal(managed.rowCount, relations.length);
    for (const row of managed.rows) {
        strict_1.default.equal(row.enabled, true, `${row.relation} lacks row-level security`);
        strict_1.default.equal(row.forced, true, `${row.relation} does not force it`);
    }
    const internal = await pool.query(`SELECT relation.relname AS relation,
            relation.relrowsecurity AS enabled,
            relation.relforcerowsecurity AS forced
       FROM pg_class AS relation
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'north_star_internal'
        AND relation.relname IN (
          'semantic_aggregate_anchors',
          'semantic_aggregate_anchor_discrepancies'
        )`);
    strict_1.default.equal(internal.rowCount, 2);
    for (const row of internal.rows) {
        strict_1.default.equal(row.enabled, true, `${row.relation} lacks row-level security`);
        strict_1.default.equal(row.forced, true, `${row.relation} does not force it`);
    }
}
async function snapshotState(pool, binding) {
    const movements = await pool.query(`SELECT to_jsonb(movement) AS row FROM ${table(binding, binding.movement)} AS movement
      ORDER BY ${quoted(binding.movement.recordIdColumn)}`);
    const transactionLines = await pool.query(`SELECT to_jsonb(line) AS row FROM ${table(binding, binding.transactionLine)} AS line
      ORDER BY ${quoted(binding.transactionLine.recordIdColumn)}`);
    const postedStockBalances = await pool.query(`SELECT to_jsonb(balance) AS row
       FROM ${table(binding, binding.postedStockBalance)} AS balance
      ORDER BY ${quoted(binding.postedStockBalance.recordIdColumn)}`);
    const anchors = await pool.query(`SELECT to_jsonb(anchor) AS row
       FROM north_star_internal.semantic_aggregate_anchors AS anchor
      ORDER BY tenant_id, environment_id, cache_key`);
    const discrepancies = await pool.query(`SELECT to_jsonb(recorded) AS row
       FROM north_star_internal.semantic_aggregate_anchor_discrepancies
              AS recorded
      ORDER BY tenant_id, environment_id, discrepancy_id`);
    return {
        anchors: anchors.rows,
        discrepancies: discrepancies.rows,
        movements: movements.rows,
        postedStockBalances: postedStockBalances.rows,
        transactionLines: transactionLines.rows,
    };
}
function postedStockSubject(legalEntityId, itemId, locationId) {
    return `posted-stock:${legalEntityId}:${itemId}:${locationId}`;
}
async function readPostedStockQuantity(pool, scope, binding, locationId) {
    const result = await pool.query(`SELECT ${quoted(field(binding.postedStockBalance, 'posted_stock_balance_posted_quantity').physicalName)}::text AS quantity
       FROM ${table(binding, binding.postedStockBalance)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.postedStockBalance.legalEntityColumn)} = $3
        AND ${quoted(field(binding.postedStockBalance, 'posted_stock_balance_item_id').physicalName)} = $4
        AND ${quoted(field(binding.postedStockBalance, 'posted_stock_balance_location_id').physicalName)} = $5`, [
        scope.tenantId,
        scope.environmentId,
        scope.legalEntityId,
        itemPrimary,
        locationId,
    ]);
    strict_1.default.ok(result.rowCount === 0 || result.rowCount === 1);
    return result.rows[0]?.quantity ?? null;
}
async function setPostedStockQuantity(pool, scope, binding, locationId, quantity) {
    const result = await pool.query(`UPDATE ${table(binding, binding.postedStockBalance)}
        SET ${quoted(field(binding.postedStockBalance, 'posted_stock_balance_posted_quantity').physicalName)} = $6
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(binding.postedStockBalance.legalEntityColumn)} = $3
        AND ${quoted(field(binding.postedStockBalance, 'posted_stock_balance_item_id').physicalName)} = $4
        AND ${quoted(field(binding.postedStockBalance, 'posted_stock_balance_location_id').physicalName)} = $5`, [
        scope.tenantId,
        scope.environmentId,
        scope.legalEntityId,
        itemPrimary,
        locationId,
        quantity,
    ]);
    strict_1.default.equal(result.rowCount, 1);
}
async function onlyAnchorCacheKey(pool, scope, queryId) {
    const result = await pool.query(`SELECT cache_key
       FROM north_star_internal.semantic_aggregate_anchors
      WHERE tenant_id = $1 AND environment_id = $2 AND query_id = $3`, [scope.tenantId, scope.environmentId, queryId]);
    strict_1.default.equal(result.rowCount, 1, 'exactly one anchor was read into existence');
    return result.rows[0].cache_key;
}
async function currentAnchorCacheKey(pool, scope, queryId, excludedCacheKeys) {
    const result = await pool.query(`SELECT anchor.cache_key
       FROM north_star_internal.semantic_aggregate_anchors AS anchor
       JOIN north_star_internal.semantic_aggregate_generations AS generation
         ON generation.tenant_id = anchor.tenant_id
        AND generation.environment_id = anchor.environment_id
        AND generation.movement_generation = anchor.movement_generation
      WHERE anchor.tenant_id = $1 AND anchor.environment_id = $2
        AND anchor.query_id = $3
        AND NOT (anchor.cache_key = ANY($4::text[]))`, [scope.tenantId, scope.environmentId, queryId, [...excludedCacheKeys]]);
    strict_1.default.equal(result.rowCount, 1, 'exactly one live anchor was produced by the read path');
    return result.rows[0].cache_key;
}
async function corruptAnchor(administrativePool, scope, cacheKey, balance) {
    const rule = 'semantic_aggregate_anchors_reject_update';
    await administrativePool.query(`ALTER TABLE north_star_internal.semantic_aggregate_anchors DISABLE RULE ${rule}`);
    try {
        const updated = await administrativePool.query(`UPDATE north_star_internal.semantic_aggregate_anchors
          SET balance_value = $4
        WHERE tenant_id = $1 AND environment_id = $2 AND cache_key = $3`, [scope.tenantId, scope.environmentId, cacheKey, balance]);
        strict_1.default.equal(updated.rowCount, 1);
    }
    finally {
        await administrativePool.query(`ALTER TABLE north_star_internal.semantic_aggregate_anchors ENABLE RULE ${rule}`);
    }
}
/**
 * The anchor is written straight into the cache, exactly as a defective compute
 * path would leave it, and it is never read afterwards. Only a sweep can find
 * it: the read path verifies an anchor when somebody asks for it.
 */
async function plantAnchor(pool, scope, input) {
    await withModuleRole(pool, scope, async (client) => {
        const generation = await client.query(`SELECT movement_generation::text AS movement_generation
         FROM north_star_internal.semantic_aggregate_generations
        WHERE tenant_id = $1 AND environment_id = $2`, [scope.tenantId, scope.environmentId]);
        strict_1.default.equal(generation.rowCount, 1);
        const scopeIds = [...(input.scopeLegalEntityIds ?? [input.legalEntityId])];
        const parameterValues = {
            [reconciliationIds.parameterIds.atTime]: horizon,
            [reconciliationIds.parameterIds.itemId]: input.itemId,
            [reconciliationIds.parameterIds.legalEntityId]: input.legalEntityId,
            [reconciliationIds.parameterIds.locationId]: input.locationId,
            [reconciliationIds.parameterIds.recordedAtHorizon]: horizon,
            ...(input.parameterOverrides ?? {}),
        };
        const temporalHorizons = {
            [reconciliationIds.parameterIds.atTime]: horizon,
            [reconciliationIds.parameterIds.recordedAtHorizon]: horizon,
        };
        // A real compute path leaves a self-consistent digest, so the fixture does
        // too. A control that wants a corrupt one asks for it explicitly.
        const derived = (0, module_runtime_interpreter_js_1.expectedAggregateAnchorIntegrity)({
            anchorDigest: '',
            balanceValue: input.balanceValue,
            baseUnitId: null,
            cacheKey: input.cacheKey,
            environmentId: scope.environmentId,
            filterPlanDigest: plantedFilterPlanDigest,
            legalEntityIds: scopeIds,
            movementGeneration: generation.rows[0].movement_generation,
            parameterValues: parameterValues,
            principalId: input.principalId,
            queryId: input.queryId,
            releaseContentHash: plantedReleaseContentHash,
            resultKind: 'exactDecimalResult',
            resultPrecision: 38,
            resultScale: 0,
            selectionId: onHandSelectionId,
            temporalHorizons: temporalHorizons,
            tenantId: scope.tenantId,
        });
        await client.query(`INSERT INTO north_star_internal.semantic_aggregate_anchors (
         tenant_id, environment_id, cache_key, movement_generation, query_id,
         principal_id, release_content_hash, legal_entity_ids,
         parameter_values, temporal_horizons, filter_plan_digest, result_kind,
         selection_id, balance_value, result_precision, result_scale,
         base_unit_id, anchor_digest
       ) VALUES (
         $1, $2, $3, $4::bigint, $5, $6, $7, $8::uuid[], $9::jsonb, $10::jsonb,
         $11, 'exactDecimalResult', $12, $13, 38, 0, NULL, $14
       )`, [
            scope.tenantId,
            scope.environmentId,
            input.cacheKey,
            generation.rows[0].movement_generation,
            input.queryId,
            input.principalId,
            plantedReleaseContentHash,
            scopeIds,
            JSON.stringify({
                [reconciliationIds.parameterIds.atTime]: horizon,
                [reconciliationIds.parameterIds.itemId]: input.itemId,
                [reconciliationIds.parameterIds.legalEntityId]: input.legalEntityId,
                [reconciliationIds.parameterIds.locationId]: input.locationId,
                [reconciliationIds.parameterIds.recordedAtHorizon]: horizon,
                ...(input.parameterOverrides ?? {}),
            }),
            JSON.stringify({
                [reconciliationIds.parameterIds.atTime]: horizon,
                [reconciliationIds.parameterIds.recordedAtHorizon]: horizon,
            }),
            plantedFilterPlanDigest,
            onHandSelectionId,
            input.balanceValue,
            input.anchorDigest ?? derived.anchorDigest,
        ]);
    });
}
async function plantNestedScopeAnchor(pool, scope, input) {
    await withModuleRole(pool, scope, async (client) => {
        const generation = await client.query(`SELECT movement_generation::text AS movement_generation
         FROM north_star_internal.semantic_aggregate_generations
        WHERE tenant_id = $1 AND environment_id = $2`, [scope.tenantId, scope.environmentId]);
        strict_1.default.equal(generation.rowCount, 1);
        // cardinality() counts members across every dimension, so a 1x1 nested
        // array satisfies migration 0020's BETWEEN 1 AND 64 exactly as a flat one
        // does. Dimensionality is unconstrained.
        await client.query(`INSERT INTO north_star_internal.semantic_aggregate_anchors (
         tenant_id, environment_id, cache_key, movement_generation, query_id,
         principal_id, release_content_hash, legal_entity_ids,
         parameter_values, temporal_horizons, filter_plan_digest, result_kind,
         selection_id, balance_value, result_precision, result_scale,
         base_unit_id, anchor_digest
       ) VALUES (
         $1, $2, $3, $4::bigint, $5, $6, $7, ARRAY[ARRAY[$8::uuid]],
         $9::jsonb, $10::jsonb, $11, 'exactDecimalResult', $12, '3', 38, 0,
         NULL, $13
       )`, [
            scope.tenantId,
            scope.environmentId,
            input.cacheKey,
            generation.rows[0].movement_generation,
            input.queryId,
            input.principalId,
            plantedReleaseContentHash,
            input.legalEntityId,
            JSON.stringify({
                [reconciliationIds.parameterIds.atTime]: horizon,
                [reconciliationIds.parameterIds.itemId]: input.itemId,
                [reconciliationIds.parameterIds.legalEntityId]: input.legalEntityId,
                [reconciliationIds.parameterIds.locationId]: input.locationId,
                [reconciliationIds.parameterIds.recordedAtHorizon]: horizon,
            }),
            JSON.stringify({
                [reconciliationIds.parameterIds.atTime]: horizon,
                [reconciliationIds.parameterIds.recordedAtHorizon]: horizon,
            }),
            plantedFilterPlanDigest,
            onHandSelectionId,
            plantedAnchorDigest,
        ]);
    });
}
async function plantNullScopeAnchor(pool, scope, input) {
    return withModuleRole(pool, scope, async (client) => {
        const generation = await client.query(`SELECT movement_generation::text AS movement_generation
         FROM north_star_internal.semantic_aggregate_generations
        WHERE tenant_id = $1 AND environment_id = $2`, [scope.tenantId, scope.environmentId]);
        strict_1.default.equal(generation.rowCount, 1);
        await client.query(`INSERT INTO north_star_internal.semantic_aggregate_anchors (
         tenant_id, environment_id, cache_key, movement_generation, query_id,
         principal_id, release_content_hash, legal_entity_ids,
         parameter_values, temporal_horizons, filter_plan_digest, result_kind,
         selection_id, balance_value, result_precision, result_scale,
         base_unit_id, anchor_digest
       ) VALUES (
         $1, $2, $3, $4::bigint, $5, $6, $7, ARRAY[NULL]::uuid[], $8::jsonb,
         $9::jsonb, $10, 'exactDecimalResult', $11, '4', 38, 0, NULL, $12
       )`, [
            scope.tenantId,
            scope.environmentId,
            input.cacheKey,
            generation.rows[0].movement_generation,
            input.queryId,
            input.principalId,
            plantedReleaseContentHash,
            JSON.stringify({
                [reconciliationIds.parameterIds.atTime]: horizon,
                [reconciliationIds.parameterIds.itemId]: input.itemId,
                [reconciliationIds.parameterIds.legalEntityId]: 'not-a-uuid',
                [reconciliationIds.parameterIds.locationId]: input.locationId,
                [reconciliationIds.parameterIds.recordedAtHorizon]: horizon,
            }),
            JSON.stringify({
                [reconciliationIds.parameterIds.atTime]: horizon,
                [reconciliationIds.parameterIds.recordedAtHorizon]: horizon,
            }),
            plantedFilterPlanDigest,
            onHandSelectionId,
            plantedAnchorDigest,
        ]);
        return true;
    });
}
function adjustmentCommand(input) {
    return {
        authorization: {
            decision: 'ALLOW',
            evaluatorVersion: 'northstar.test-policy-evaluator/v1',
            policyVersion: 'northstar.test-policy/v1',
        },
        channel: 'API',
        effectiveAt,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        legalEntityId: input.legalEntityId ?? legalEntityA,
        lines: [
            {
                itemId: itemPrimary,
                locationId: input.locationId,
                quantityDelta: input.quantityDelta,
                sourceLine: '1',
                transactionLineId: input.lineId,
                unitId: 'EA',
            },
        ],
        reason: { code: 'RECONCILE', narrative: 'Reconciliation fixture' },
        sourceId: input.sourceId,
        sourceRevision: 1,
        sourceType: 'adjustment',
        stockDimensionSetVersion: 'v1',
        transactionId: input.transactionId,
    };
}
function transferCommand(input) {
    return {
        authorization: {
            decision: 'ALLOW',
            evaluatorVersion: 'northstar.test-policy-evaluator/v1',
            policyVersion: 'northstar.test-policy/v1',
        },
        channel: 'API',
        effectiveAt,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        legalEntityId: legalEntityA,
        lines: [
            {
                fromLocationId: locationPrimary,
                itemId: itemPrimary,
                quantity: input.quantity,
                sourceLine: '1',
                toLocationId: locationSecondary,
                transactionLineId: input.lineId,
                unitId: 'EA',
            },
        ],
        reason: { code: 'RECONCILE-TRANSFER', narrative: null },
        sourceId: input.sourceId,
        sourceRevision: 1,
        sourceType: 'transfer',
        stockDimensionSetVersion: 'v1',
        transactionId: input.transactionId,
    };
}
async function seedAdjustmentDraft(pool, scope, binding, command) {
    await withModuleRole(pool, scope, async (client) => {
        await insertTransactionHeader(client, scope, binding, {
            legalEntityId: command.legalEntityId,
            number: `ADJ-${command.transactionId.slice(0, 12)}`,
            reasonCode: command.reason.code,
            reasonNarrative: command.reason.narrative,
            sourceId: command.sourceId,
            sourceType: command.sourceType,
            state: 'draft',
            transactionId: command.transactionId,
            type: 'adjustment',
        });
        for (const line of command.lines) {
            const negative = line.quantityDelta.startsWith('-');
            await insertEntity(client, scope, binding, binding.transactionLine, {
                legalEntityId: command.legalEntityId,
                overrides: {
                    inventory_transaction_line_from_location_id: negative
                        ? line.locationId
                        : null,
                    inventory_transaction_line_item_id: line.itemId,
                    inventory_transaction_line_line_number: Number(line.sourceLine),
                    inventory_transaction_line_quantity: line.quantityDelta,
                    inventory_transaction_line_to_location_id: negative
                        ? null
                        : line.locationId,
                    inventory_transaction_line_unit_id: line.unitId,
                },
                recordId: line.transactionLineId,
                relationIds: {
                    [binding.transaction.entity.entityId]: command.transactionId,
                },
            });
        }
    });
}
async function seedTransferDraft(pool, scope, binding, command) {
    await withModuleRole(pool, scope, async (client) => {
        await insertTransactionHeader(client, scope, binding, {
            legalEntityId: command.legalEntityId,
            number: `TRF-${command.transactionId.slice(0, 12)}`,
            reasonCode: command.reason.code,
            reasonNarrative: command.reason.narrative,
            sourceId: command.sourceId,
            sourceType: command.sourceType,
            state: 'draft',
            transactionId: command.transactionId,
            type: 'transfer',
        });
        for (const line of command.lines) {
            await insertEntity(client, scope, binding, binding.transactionLine, {
                legalEntityId: command.legalEntityId,
                overrides: {
                    inventory_transaction_line_from_location_id: line.fromLocationId,
                    inventory_transaction_line_item_id: line.itemId,
                    inventory_transaction_line_line_number: Number(line.sourceLine),
                    inventory_transaction_line_quantity: line.quantity,
                    inventory_transaction_line_to_location_id: line.toLocationId,
                    inventory_transaction_line_unit_id: line.unitId,
                },
                recordId: line.transactionLineId,
                relationIds: {
                    [binding.transaction.entity.entityId]: command.transactionId,
                },
            });
        }
    });
}
/**
 * The exact failure the source-document arm exists for: the header and the line
 * are the real posting capability's output, and a second movement was appended
 * against that line. Nothing else in the system notices.
 */
async function seedShadowMovement(pool, scope, binding, input) {
    await withModuleRole(pool, scope, (client) => insertMovement(client, scope, binding, {
        itemId: itemPrimary,
        legalEntityId: input.legalEntityId,
        locationId: input.locationId,
        movementId: input.movementId,
        quantityDelta: input.quantityDelta,
        sourceId: input.sourceId,
        sourceLine: '1-shadow',
        sourceType: 'adjustment',
        transactionId: input.transactionId,
        transactionLineId: input.transactionLineId,
    }));
}
async function seedUnpostedDocumentWithMovement(pool, scope, binding, input) {
    await withModuleRole(pool, scope, async (client) => {
        await insertTransactionHeader(client, scope, binding, {
            legalEntityId: input.legalEntityId,
            number: `ORP-${input.transactionId.slice(0, 12)}`,
            reasonCode: 'RECONCILE',
            reasonNarrative: 'Never posted',
            sourceId: 'reconcile-orphan',
            sourceType: 'adjustment',
            state: 'draft',
            transactionId: input.transactionId,
            type: 'adjustment',
        });
        await insertEntity(client, scope, binding, binding.transactionLine, {
            legalEntityId: input.legalEntityId,
            overrides: {
                inventory_transaction_line_from_location_id: null,
                inventory_transaction_line_item_id: itemPrimary,
                inventory_transaction_line_line_number: 1,
                inventory_transaction_line_quantity: input.quantityDelta,
                inventory_transaction_line_to_location_id: input.locationId,
                inventory_transaction_line_unit_id: 'EA',
            },
            recordId: input.transactionLineId,
            relationIds: {
                [binding.transaction.entity.entityId]: input.transactionId,
            },
        });
        await insertMovement(client, scope, binding, {
            itemId: itemPrimary,
            legalEntityId: input.legalEntityId,
            locationId: input.locationId,
            movementId: input.movementId,
            quantityDelta: input.quantityDelta,
            sourceId: 'reconcile-orphan',
            sourceLine: '1',
            sourceType: 'adjustment',
            transactionId: input.transactionId,
            transactionLineId: input.transactionLineId,
        });
    });
}
async function seedPostedDocumentWithDivergentMovement(pool, scope, binding, input) {
    const transactionId = (0, node_crypto_1.randomUUID)();
    const transactionLineId = (0, node_crypto_1.randomUUID)();
    const movementId = (0, node_crypto_1.randomUUID)();
    await withModuleRole(pool, scope, async (client) => {
        await insertTransactionHeader(client, scope, binding, {
            legalEntityId: input.legalEntityId,
            number: `TEN-${transactionId.slice(0, 12)}`,
            reasonCode: 'RECONCILE',
            reasonNarrative: 'Cross-tenant control',
            sourceId: 'reconcile-tenant-b',
            sourceType: 'adjustment',
            state: 'posted',
            transactionId,
            type: 'adjustment',
        });
        await insertEntity(client, scope, binding, binding.transactionLine, {
            legalEntityId: input.legalEntityId,
            overrides: {
                inventory_transaction_line_from_location_id: null,
                inventory_transaction_line_item_id: itemPrimary,
                inventory_transaction_line_line_number: 1,
                inventory_transaction_line_quantity: input.lineQuantity,
                inventory_transaction_line_to_location_id: input.locationId,
                inventory_transaction_line_unit_id: 'EA',
            },
            recordId: transactionLineId,
            relationIds: { [binding.transaction.entity.entityId]: transactionId },
        });
        await insertMovement(client, scope, binding, {
            itemId: itemPrimary,
            legalEntityId: input.legalEntityId,
            locationId: input.locationId,
            movementId,
            quantityDelta: input.movementQuantity,
            sourceId: 'reconcile-tenant-b',
            sourceLine: '1',
            sourceType: 'adjustment',
            transactionId,
            transactionLineId,
        });
    });
    return { movementId, transactionId, transactionLineId };
}
async function insertTransactionHeader(client, scope, binding, input) {
    await insertEntity(client, scope, binding, binding.transaction, {
        legalEntityId: input.legalEntityId,
        overrides: {
            inventory_transaction_actor_id: scope.context.principalId,
            inventory_transaction_effective_at: effectiveAt,
            inventory_transaction_number: input.number,
            inventory_transaction_reason_code: input.reasonCode || null,
            inventory_transaction_reason_narrative: input.reasonNarrative,
            inventory_transaction_recorded_at: recordedAt,
            inventory_transaction_source_id: input.sourceId,
            inventory_transaction_source_type: input.sourceType,
            inventory_transaction_state: enumOption(field(binding.transaction, 'inventory_transaction_state'), input.state),
            inventory_transaction_type: enumOption(field(binding.transaction, 'inventory_transaction_type'), input.type),
        },
        recordId: input.transactionId,
        relationIds: {},
    });
}
async function insertMovement(client, scope, binding, input) {
    await insertEntity(client, scope, binding, binding.movement, {
        factBusinessPeriod: input.businessPeriod ?? businessPeriod,
        legalEntityId: input.legalEntityId,
        overrides: {
            inventory_movement_actor_id: scope.context.principalId,
            inventory_movement_effective_at: input.effectiveAt ?? effectiveAt,
            inventory_movement_item_id: input.itemId,
            inventory_movement_location_id: input.locationId,
            inventory_movement_posting_role: enumOption(field(binding.movement, 'inventory_movement_posting_role'), input.postingRole ?? 'adjustment'),
            inventory_movement_quantity_delta: input.quantityDelta,
            inventory_movement_reason_code: input.reasonCode ?? 'RECONCILE',
            inventory_movement_reason_narrative: input.reasonNarrative ?? null,
            inventory_movement_recorded_at: recordedAt,
            inventory_movement_reversal_of_movement_id: null,
            inventory_movement_source_id: input.sourceId,
            inventory_movement_source_line: input.sourceLine,
            inventory_movement_source_revision: 1,
            inventory_movement_source_type: input.sourceType,
            inventory_movement_stock_dimension_set_version: enumOption(field(binding.movement, 'inventory_movement_stock_dimension_set_version'), 'v1'),
            inventory_movement_unit_id: 'EA',
        },
        recordId: input.movementId,
        relationIds: {
            [binding.transaction.entity.entityId]: input.transactionId,
            [binding.transactionLine.entity.entityId]: input.transactionLineId,
        },
    });
}
async function seedFoundation(pool, scope, binding, input) {
    await withModuleRole(pool, scope, async (client) => {
        for (const [index, legalEntityId] of input.legalEntityIds.entries()) {
            const present = await client.query(`SELECT 1 FROM ${table(binding, binding.legalEntity)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${quoted(binding.legalEntity.recordIdColumn)} = $3`, [scope.tenantId, scope.environmentId, legalEntityId]);
            if (present.rowCount !== 0)
                continue;
            await insertEntity(client, scope, binding, binding.legalEntity, {
                overrides: {
                    legal_entity_code: `LE-${String(index + 1)}`,
                    legal_entity_is_default: false,
                    legal_entity_name: `Legal entity ${String(index + 1)}`,
                    legal_entity_status: enumOption(field(binding.legalEntity, 'legal_entity_status'), 'active'),
                },
                recordId: legalEntityId,
                relationIds: {},
            });
        }
        await insertEntity(client, scope, binding, binding.item, {
            overrides: {
                item_base_unit: 'EA',
                item_code: 'ITEM-RECONCILE',
                item_name: 'Reconciliation item',
            },
            recordId: itemPrimary,
            relationIds: {},
        });
        for (const [index, locationId] of [
            locationPrimary,
            locationSecondary,
            locationOrphan,
        ].entries()) {
            await insertEntity(client, scope, binding, binding.location, {
                overrides: {
                    location_code: `LOC-${String(index + 1)}`,
                    location_name: `Location ${String(index + 1)}`,
                },
                recordId: locationId,
                relationIds: {},
            });
        }
    });
}
async function insertEntity(client, scope, binding, entity, input) {
    const relationColumns = binding.storageTarget.relations.filter((relation) => relation.sourceEntityId === entity.entity.entityId &&
        relation.relationColumn.origin !== 'field');
    const businessPeriodColumn = entity.entity.factStorage?.businessPeriod.column;
    if (businessPeriodColumn)
        strict_1.default.ok(input.factBusinessPeriod);
    const columns = [
        'tenant_id',
        'environment_id',
        ...(entity.legalEntityColumn ? [entity.legalEntityColumn] : []),
        ...(businessPeriodColumn ? [businessPeriodColumn] : []),
        entity.recordIdColumn,
        ...entity.entity.columns.map((column) => column.physicalName),
        ...relationColumns.map((relation) => relation.relationColumn.physicalName),
    ];
    const values = [
        scope.tenantId,
        scope.environmentId,
        ...(entity.legalEntityColumn ? [input.legalEntityId ?? null] : []),
        ...(businessPeriodColumn ? [input.factBusinessPeriod] : []),
        input.recordId,
        ...entity.entity.columns.map((column) => Object.hasOwn(input.overrides, localField(column))
            ? input.overrides[localField(column)]
            : defaultFieldValue(column, input.recordId)),
        ...relationColumns.map((relation) => {
            const value = input.relationIds[relation.targetEntityId];
            if (value)
                return value;
            strict_1.default.equal(relation.relationColumn.nullable, true, `missing required relation ${relation.relationId}`);
            return null;
        }),
    ];
    await client.query(`INSERT INTO ${table(binding, entity)} (${columns.map(quoted).join(',')})
     VALUES (${values.map((_, index) => `$${String(index + 1)}`).join(',')})`, values);
}
async function withModuleRole(pool, scope, run) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('lock_timeout',$1,true)", ['5s']);
        await client.query(`SELECT set_config('north_star.tenant_id',$1,true),
              set_config('north_star.environment_id',$2,true),
              set_config('north_star.principal_id',$3,true),
              set_config('north_star.request_id',$4,true)`, [
            scope.tenantId,
            scope.environmentId,
            scope.context.principalId,
            scope.context.requestId,
        ]);
        await client.query('SET LOCAL ROLE north_star_module_runtime');
        const value = await run(client);
        await client.query('COMMIT');
        return value;
    }
    catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }
    finally {
        client.release();
    }
}
function invokeOnHand(gateway, view, input) {
    return gateway.invokeAggregate(view, {
        arguments: {
            [reconciliationIds.parameterIds.atTime]: horizon,
            [reconciliationIds.parameterIds.itemId]: input.itemId,
            [reconciliationIds.parameterIds.legalEntityId]: input.legalEntityId,
            [reconciliationIds.parameterIds.locationId]: input.locationId,
            [reconciliationIds.parameterIds.recordedAtHorizon]: horizon,
        },
        queryId: reconciliationIds.onHandQueryId,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    });
}
class AllowPolicy {
    async authorize(request) {
        void request;
        return {
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'inventory-reconciliation-policy/v1',
        };
    }
    async readCurrentVersion(subject) {
        void subject;
        return { policyVersion: 'inventory-reconciliation-policy/v1' };
    }
}
async function issuedView(pool, scope, policy) {
    const identity = {
        environmentId: scope.environmentId,
        principalId: scope.context.principalId,
        tenantId: scope.tenantId,
    };
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(pool), policy);
    return entry.run({}, async (view) => view);
}
function actorIssuer(principalId) {
    return new trusted_actor_envelope_js_1.TrustedActorEnvelopeIssuer({
        async resolve() {
            return {
                approvingHumanId: null,
                delegation: null,
                executionPrincipal: { kind: 'HUMAN', principalId },
                initiatingHumanId: principalId,
                subject: null,
            };
        },
    });
}
async function actorEnvelope(context, principalId) {
    return actorIssuer(principalId).issue(context);
}
async function trustedContext(tenantId, environmentId, principalId) {
    const identity = {
        environmentId,
        principalId,
        tenantId,
    };
    return new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity).enter({
        headers: { authorization: 'inventory-reconciliation' },
    });
}
async function migrateAndProvision(pool, contractReleaseRoot) {
    const client = await pool.connect();
    try {
        await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)(migrationsDirectory));
        for (const tenant of [
            { environmentId: environmentA, slug: 'reconcile-a', tenantId: tenantA },
            { environmentId: environmentB, slug: 'reconcile-b', tenantId: tenantB },
        ]) {
            await client.query('INSERT INTO platform.tenants (id, slug) VALUES ($1,$2)', [tenant.tenantId, tenant.slug]);
            await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
         VALUES ($1,$2,'production')`, [tenant.tenantId, tenant.environmentId]);
        }
        for (const provision of [
            {
                code: 'LE-A',
                environmentId: environmentA,
                legalEntityId: legalEntityA,
                tenantId: tenantA,
            },
            {
                code: 'LE-QUIET',
                environmentId: environmentA,
                legalEntityId: quietLegalEntityA,
                tenantId: tenantA,
            },
            {
                code: 'LE-WITNESS',
                environmentId: environmentA,
                legalEntityId: witnessLegalEntityA,
                tenantId: tenantA,
            },
            {
                code: 'LE-B',
                environmentId: environmentB,
                legalEntityId: legalEntityA,
                tenantId: tenantB,
            },
        ]) {
            await client.query(`SELECT platform.provision_inventory_scope(
           $1,$2,$3,$4,$5,'UTC','00:00:00',$6,1::smallint,'reject',0,
           'codeAndNarrative','codeOnly','codeAndNarrative',
           'codeAndNarrative','codeAndNarrative',NULL,NULL,NULL,NULL,NULL
         )`, [
                provision.tenantId,
                provision.environmentId,
                provision.legalEntityId,
                provision.code,
                `Legal entity ${provision.code}`,
                contractReleaseRoot,
            ]);
        }
    }
    finally {
        client.release();
    }
}
async function persistSequence(runtimePool, context, entries) {
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(runtimePool);
    const releases = [];
    for (const [compiled, definition] of entries) {
        const revisionId = (0, node_crypto_1.randomUUID)();
        const releaseId = (0, node_crypto_1.randomUUID)();
        const desiredState = definitionBytes(definition);
        await repository.storeAppPackageRevision(context, revisionCommand(context, revisionId, desiredState));
        const staged = await repository.stageTenantReleaseCandidate(context, {
            appPackageRevisionId: revisionId,
            compiledRelease: compiled,
            createdBy: context.principalId,
            environmentId: context.environmentId,
            releaseId,
            tenantId: context.tenantId,
        });
        if ((0, release_verification_service_js_1.releaseVerificationBinding)(compiled).plan.scenarios.length === 0) {
            await new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool).executeSemanticCandidateAndPersist(context, {
                compiledRelease: compiled,
                evidenceId: staged.verificationEvidenceId,
                releaseId,
            });
            await repository.registerTenantRelease(context, releaseCommand(context, releaseId, revisionId, staged.verificationEvidenceId, compiled));
        }
        releases.push(releaseId);
    }
    return releases;
}
function revisionCommand(context, revisionId, desiredState) {
    const normalized = (0, index_js_1.parseNormalizedApplicationPackageJson)(desiredState);
    const digest = (0, index_js_1.canonicalizeAndHash)(normalized);
    return {
        canonicalizationProfileVersion: index_js_1.CANONICALIZATION_PROFILE_VERSION,
        contentHash: digest.contentHash,
        createdBy: context.principalId,
        desiredState,
        hashAlgorithm: index_js_1.CONTENT_HASH_ALGORITHM,
        languageVersion: normalized.languageVersion,
        normalizationProfileVersion: normalized.normalizationProfileVersion,
        parentRevisionId: null,
        provenance: 'firstParty',
        revisionId,
        schemaVersion: normalized.schemaVersion,
        tenantId: context.tenantId,
    };
}
function releaseCommand(context, releaseId, revisionId, evidenceId, compiledRelease) {
    return {
        appPackageRevisionId: revisionId,
        compiledRelease,
        createdBy: context.principalId,
        environmentId: context.environmentId,
        releaseId,
        tenantId: context.tenantId,
        verificationEvidenceId: evidenceId,
    };
}
async function grantExecutorAuthority(pool, scope) {
    await pool.query('SELECT platform.set_release_executor_authority($1,$2,true,$2,$3)', [scope.tenantId, scope.context.principalId, (0, node_crypto_1.randomUUID)()]);
}
function buildFixture() {
    const inventoryDefinition = (0, design_in_use_js_1.composedApplicationDefinition)();
    const emptyDefinition = (0, empty_application_definition_js_1.emptyApplicationDefinition)(inventoryDefinition);
    const empty = mustCompile(moduleInput(emptyDefinition));
    const inventory = mustCompile(moduleInput(inventoryDefinition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const storage = projectionPayload(inventory, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    return {
        empty,
        emptyDefinition,
        inventory,
        inventoryDefinition,
        storage: storage.payload,
        storageContentHash: storage.contentHash,
    };
}
function definitionBytes(definition) {
    return new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(definition)));
}
function moduleInput(definition, expectedActiveRelease = null) {
    return {
        dependencies: [],
        expectedActiveRelease,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: definitionBytes(definition),
        profile: profileForNormalizedBytes(definitionBytes(definition)),
    };
}
function profileForNormalizedBytes(bytes) {
    const declared = JSON.parse(new TextDecoder().decode(bytes));
    return {
        ...index_js_2.MODULE_COMPILER_PROFILE,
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
function mustCompile(input) {
    const result = (0, index_js_2.compileApplication)(input);
    if (result.status !== 'compiled') {
        throw new Error(JSON.stringify(result.diagnostics));
    }
    return result;
}
function projectionPayload(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === familyId);
    strict_1.default.ok(reference);
    const manifestArtifact = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === reference.artifactRoot);
    strict_1.default.ok(manifestArtifact);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    const chunk = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === manifest.chunks[0]?.contentHash);
    strict_1.default.ok(chunk);
    return {
        contentHash: chunk.contentHash,
        payload: JSON.parse(new TextDecoder().decode(chunk.canonicalBytes)),
    };
}
function testStorageBinding(target) {
    const bind = (suffix) => {
        const entity = target.entities.find((candidate) => candidate.entityId.endsWith(`:entity.${suffix}`));
        strict_1.default.ok(entity, `missing ${suffix}`);
        return {
            archiveColumn: entity.archive.archivedAtColumn,
            entity,
            fields: new Map(entity.columns.map((column) => [localField(column), column])),
            legalEntityColumn: entity.legalEntity?.column ?? null,
            recordIdColumn: entity.recordIdentity.column,
            tableName: entity.physicalTableName,
        };
    };
    return {
        item: bind('item'),
        legalEntity: bind('legal_entity'),
        location: bind('location'),
        movement: bind('inventory_movement'),
        postedStockBalance: bind('posted_stock_balance'),
        schemaName: target.providerAbi.managedSchema,
        storageTarget: target,
        transaction: bind('inventory_transaction'),
        transactionLine: bind('inventory_transaction_line'),
    };
}
function field(entity, localId) {
    const value = entity.fields.get(localId);
    strict_1.default.ok(value, `missing field ${localId}`);
    return value;
}
function enumOption(column, suffix) {
    const options = column.fieldContract.enumOptionIds.filter((option) => option.endsWith(`_${suffix}`));
    strict_1.default.equal(options.length, 1, `missing enum option ${suffix}`);
    return options[0];
}
function localField(column) {
    return column.canonicalFieldId.split(':field.').at(-1);
}
function defaultFieldValue(column, recordId) {
    if (!column.fieldContract.required)
        return null;
    switch (column.fieldContract.fieldKind) {
        case 'booleanFieldType':
            return false;
        case 'dateFieldType':
            return businessPeriod;
        case 'dateTimeFieldType':
            return recordedAt;
        case 'enumFieldType':
            return (column.fieldContract.enumOptionIds.find((option) => option.endsWith('_active')) ?? column.fieldContract.enumOptionIds[0]);
        case 'exactDecimalFieldType':
        case 'moneyFieldType':
        case 'quantityFieldType':
            return '1';
        case 'integerFieldType':
            return 1;
        case 'textFieldType': {
            const maximum = column.fieldContract.bounds.maximumLength ?? 80;
            return `${localField(column)}-${recordId.slice(0, 8)}`.slice(0, maximum);
        }
        case 'timeFieldType':
            return '00:00:00';
    }
}
function table(binding, entity) {
    return `${quoted(binding.schemaName)}.${quoted(entity.tableName)}`;
}
function quoted(identifier) {
    strict_1.default.match(identifier, /^[a-z][a-z0-9_]{0,62}$/u);
    return `"${identifier}"`;
}
function normalizeDatabaseDecimal(value) {
    if (!value.includes('.'))
        return value;
    return value.replace(/0+$/u, '').replace(/\.$/u, '');
}
