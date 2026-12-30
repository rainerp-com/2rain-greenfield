"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-inventory
const posting_admission_js_1 = require("../helpers/posting-admission.js");
const empty_application_definition_js_1 = require("../../apps/web/scripts/empty-application-definition.js");
const verified_fixture_release_js_1 = require("../helpers/verified-fixture-release.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const node_util_1 = require("node:util");
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const contracts_js_1 = require("../../packages/domain/src/inventory/contracts.js");
const inventory_posting_service_js_1 = require("../../packages/postgres-provider/src/inventory-posting-service.js");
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
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
const migrations = (0, node_path_1.resolve)('db/migrations');
const tenantId = '19000000-0000-4000-8000-000000000001';
const environmentId = '29000000-0000-4000-8000-000000000002';
const legalEntityId = '39000000-0000-4000-8000-000000000003';
const principalId = '79000000-0000-4000-8000-000000000007';
const itemStock = '49000000-0000-4000-8000-000000000004';
const itemMoved = '49000000-0000-4000-8000-000000000005';
const locationMain = '59000000-0000-4000-8000-000000000006';
const locationFrom = '59000000-0000-4000-8000-000000000007';
const locationTo = '59000000-0000-4000-8000-000000000008';
/**
 * Every movement in the seeded history is recorded at this instant, so the
 * business-period arithmetic the posting service applies is fixed rather than
 * sampled from the wall clock (AGENTS.md section 6).
 */
const recordedAt = '2026-08-04T13:00:00.000Z';
const recordedAtHorizon = '2026-08-05T00:00:00.000Z';
const maximumBackdateDays = 30;
const derivedStoreSchema = 'north_star_internal';
/**
 * The read models this packet rebuilds. Ordered for deletion: the discrepancy
 * table carries a RESTRICT foreign key onto the anchors it explains.
 * `assertDerivedStoreRosterIsComplete` refuses to run if a fourth
 * semantic-aggregate store ever lands, so the roster cannot silently
 * under-clear.
 */
const derivedStores = Object.freeze([
    'semantic_aggregate_anchor_discrepancies',
    'semantic_aggregate_anchors',
    'semantic_aggregate_generations',
]);
/**
 * Effective-time horizons chosen so the adjustments, the transfer and the two
 * stock-count postings each move at least one probe. `empty-stock` is the
 * deliberate zero, and `assertSameBalances` refuses a comparison in which every
 * probe reads zero, so the zero probe cannot make the set vacuous.
 */
const balanceProbes = Object.freeze([
    Object.freeze({
        atTime: '2026-07-24T00:00:00.000Z',
        id: 'main-early',
        itemId: itemStock,
        locationId: locationMain,
    }),
    Object.freeze({
        atTime: '2026-07-26T00:00:00.000Z',
        id: 'main-after-second-adjustment',
        itemId: itemStock,
        locationId: locationMain,
    }),
    Object.freeze({
        atTime: '2026-07-27T12:00:00.000Z',
        id: 'main-after-initial-count',
        itemId: itemStock,
        locationId: locationMain,
    }),
    Object.freeze({
        atTime: '2026-08-01T00:00:00.000Z',
        id: 'main-final',
        itemId: itemStock,
        locationId: locationMain,
    }),
    Object.freeze({
        atTime: '2026-08-01T00:00:00.000Z',
        id: 'transfer-source',
        itemId: itemMoved,
        locationId: locationFrom,
    }),
    Object.freeze({
        atTime: '2026-08-01T00:00:00.000Z',
        id: 'transfer-destination',
        itemId: itemMoved,
        locationId: locationTo,
    }),
    Object.freeze({
        atTime: '2026-08-01T00:00:00.000Z',
        id: 'empty-stock',
        itemId: itemStock,
        locationId: locationTo,
    }),
]);
/**
 * An independent oracle over the authored history, so the two sides of the
 * comparison are anchored to a stated expectation rather than only to each
 * other. A shared bug that moved both sides equally would still fail here.
 */
const expectedSourceBalances = Object.freeze([
    '10.5',
    '14.75',
    '15',
    '14',
    '4',
    '3',
    '0',
]);
(0, node_test_1.default)('a restored backup with the aggregate read models cleared and rebuilt serves byte-identical balances', { timeout: 600_000 }, async (testContext) => {
    const fixture = await compiledFixture();
    const binding = storageBinding(fixture.storage);
    const movementRelation = `${binding.schemaName}.${binding.movement.tableName}`;
    const recordedReds = [];
    const verifyRestore = async (database) => {
        await migrateAndProvision(database.pool, fixture.inventory.releaseRoot);
        const sourceRuntimePool = new pg_1.default.Pool({
            ...database.connection,
            application_name: 'g3-r3-source',
            max: 4,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...database.connection,
            max: 1,
            user: 'north_star_module_materializer',
        });
        const moduleRuntimePool = new pg_1.default.Pool({
            ...database.connection,
            max: 1,
            user: 'north_star_module_runtime',
        });
        try {
            const context = await trustedContext();
            const releases = await persistSequence(sourceRuntimePool, context, [
                [fixture.empty, fixture.emptyDefinition],
                [fixture.inventory, fixture.inventoryDefinition],
            ]);
            await (0, verified_fixture_release_js_1.activateInventoryFixture)(database.pool, sourceRuntimePool, context, releases[0], fixture.empty);
            await grantExecutorAuthority(database.pool);
            const prepared = await new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, moduleRuntimePool).prepare({
                context,
                expiresAt: '2099-01-01T00:00:00.000Z',
                generationId: (0, node_crypto_1.randomUUID)(),
                initiatedBy: principalId,
                preparationId: (0, node_crypto_1.randomUUID)(),
                targetReleaseId: releases[1],
            });
            strict_1.default.equal(prepared.schemaState, 'APPLIED');
            await (0, verified_fixture_release_js_1.activateInventoryFixture)(database.pool, sourceRuntimePool, context, releases[1], fixture.inventory);
            await seedFoundation(sourceRuntimePool, context, binding);
            await assertDerivedStoreRosterIsComplete(database.pool);
            const registration = {
                capabilityId: contracts_js_1.INVENTORY_CONTRACT_V1.capabilityId,
                capabilityVersion: inventory_posting_service_js_1.INVENTORY_POSTING_CAPABILITY_VERSION,
                dependencySetRoot: contracts_js_1.INVENTORY_POSTING_DEPENDENCY_SET_ROOT,
                releaseContentHash: fixture.inventory.releaseRoot,
                releaseId: releases[1],
                storageTarget: fixture.storage,
                storageTargetContentHash: fixture.storageContentHash,
            };
            strict_1.default.equal(contracts_js_1.INVENTORY_POSTING_DEPENDENCY_SET_ROOT, inventory_posting_service_js_1.INVENTORY_POSTING_DEPENDENCY_SET_ROOT);
            const service = new inventory_posting_service_js_1.PostgresInventoryPostingService(sourceRuntimePool, registration, { currentInstant: () => recordedAt });
            const actor = await actorEnvelope(context);
            // Backup one: taken before any posting exists, so restoring it is a
            // genuine restore that carries no history at all.
            const beforeHistoryBackup = await backup(database.containerName, 'before-history');
            await postAdjustment(service, context, actor, {
                effectiveAt: '2026-07-20T09:00:00.000Z',
                itemId: itemStock,
                locationId: locationMain,
                quantityDelta: '10.5',
                sourceId: 'g3-r3-adjustment-1',
            });
            await postAdjustment(service, context, actor, {
                effectiveAt: '2026-07-21T09:00:00.000Z',
                itemId: itemMoved,
                locationId: locationFrom,
                quantityDelta: '7',
                sourceId: 'g3-r3-adjustment-2',
            });
            await postAdjustment(service, context, actor, {
                effectiveAt: '2026-07-25T09:00:00.000Z',
                itemId: itemStock,
                locationId: locationMain,
                quantityDelta: '4.25',
                sourceId: 'g3-r3-adjustment-3',
            });
            await postTransfer(service, context, actor, {
                effectiveAt: '2026-07-26T09:00:00.000Z',
                quantity: '3',
                sourceId: 'g3-r3-transfer-1',
            });
            const initialCount = await postStockCount(service, context, actor, {
                countedQuantity: '15',
                effectiveAt: '2026-07-27T09:00:00.000Z',
                expectedQuantity: '14.75',
                kind: 'initial',
                sequence: 1,
                supersedesStockCountId: null,
                varianceQuantity: '0.25',
            });
            strict_1.default.equal(initialCount.movements[0]?.postingRole, 'count');
            // Backup two: taken with the correction still unposted, so restoring
            // it is a restore that lost exactly one movement.
            const missingOneMovementBackup = await backup(database.containerName, 'missing-one-movement');
            // The correction's variance is a whole number because
            // `canonicalDecimalPattern` (inventory-posting-service.ts:52) admits no
            // negative value with a zero integer part: `-0.5` is refused as
            // non-canonical. Recorded as a finding; not this packet's to fix.
            const correction = await postStockCount(service, context, actor, {
                countedQuantity: '14',
                effectiveAt: '2026-07-28T09:00:00.000Z',
                expectedQuantity: '15',
                kind: 'correction',
                sequence: 2,
                supersedesStockCountId: initialCount.stockCountId,
                varianceQuantity: '-1',
            });
            strict_1.default.equal(correction.movements[0]?.postingRole, 'correction');
            strict_1.default.equal(correction.movements[0]?.quantityDelta, '-1');
            // The expected anchor set is DERIVED from the source, never written
            // down: snapshot the catalogue either side of the probe reads and take
            // the difference, so the expectation is exactly what these reads
            // produced.
            const anchorsBeforeProbes = await anchorCatalogue(database.pool);
            const sourceSeat = await openReadSeat(database.connection, 'postgres', 'g3-r3-source-read');
            let sourceBalances;
            try {
                sourceBalances = await observeBalances(sourceSeat);
                strict_1.default.deepEqual(sourceBalances.map((entry) => decode(entry.bytes)), expectedSourceBalances, 'the authored history must serve the independently stated balances before anything is backed up');
                assertRebuiltFromLedger(sourceBalances, 'source');
                assertDerivedStoresPopulated(await derivedStoreCensus(database.pool), 'source');
            }
            finally {
                await sourceSeat.runtimePool.end();
            }
            const sourceAnchors = await anchorCatalogue(database.pool);
            const probeAnchors = anchorsAddedBy(anchorsBeforeProbes, sourceAnchors);
            strict_1.default.equal(probeAnchors.length, balanceProbes.length, 'each probe read must leave exactly one aggregate anchor behind');
            // Backup three: the complete subject, taken after the balances above
            // were served, so it carries both the ledger and the read models.
            const completeBackup = await backup(database.containerName, 'complete');
            const sourceCensus = await relationCensus(database.pool);
            const sourceMovements = requiredRelation(sourceCensus, movementRelation);
            recordRed(recordedReds, 'empty-comparison', 'G3_R3_ZERO_BALANCES_OBSERVED: the restore comparison requires at least one served balance on each side', () => {
                assertSameBalances([], []);
            });
            recordRed(recordedReds, 'numerically-equal-but-reformatted', 'G3_R3_BALANCE_BYTES_CHANGED: main-early before=10.5 after=10.50', () => {
                assertSameBalances(sourceBalances, reformatFirst(sourceBalances));
            });
            await withRestoredDatabase(database, beforeHistoryBackup, 'g3_r3_restored_before_history', async (restored) => {
                const restoredCensus = await relationCensus(restored.administrativePool);
                recordRed(recordedReds, 'restore-restored-nothing', `G3_R3_RESTORE_RESTORED_NO_HISTORY: ${movementRelation} source=${sourceMovements.rows} restored=0`, () => {
                    assertRestoreCarriedTheHistory(sourceCensus, restoredCensus, movementRelation);
                });
                const seat = await openReadSeat(database.connection, 'g3_r3_restored_before_history', 'g3-r3-before-history-read');
                try {
                    const emptyBalances = await observeBalances(seat);
                    recordRed(recordedReds, 'every-balance-zero', 'G3_R3_BALANCE_SET_DEGENERATE: every compared balance is zero, so agreement observes nothing', () => {
                        assertSameBalances(emptyBalances, emptyBalances);
                    });
                }
                finally {
                    await seat.runtimePool.end();
                }
            });
            await withRestoredDatabase(database, missingOneMovementBackup, 'g3_r3_restored_missing_movement', async (restored) => {
                const damagedCensus = await relationCensus(restored.administrativePool);
                strict_1.default.equal(Number(sourceMovements.rows) -
                    Number(requiredRelation(damagedCensus, movementRelation).rows), 1, 'the damaged restore must be missing exactly one movement');
                await rebuildDerivedStores(restored.administrativePool);
                const seat = await openReadSeat(database.connection, 'g3_r3_restored_missing_movement', 'g3-r3-missing-movement-read');
                try {
                    const damagedBalances = await observeBalances(seat);
                    assertRebuiltFromLedger(damagedBalances, 'missing-one-movement');
                    recordRed(recordedReds, 'one-movement-dropped', 'G3_R3_BALANCE_BYTES_CHANGED: main-final before=14 after=15', () => {
                        assertSameBalances(sourceBalances, damagedBalances);
                    });
                }
                finally {
                    await seat.runtimePool.end();
                }
            });
            // The decoy control runs on its own restored copy and NEVER opens a
            // read seat, so "the set assertion fires before any gateway read" is a
            // structural fact about this block rather than a claim about ordering.
            await withRestoredDatabase(database, completeBackup, 'g3_r3_restored_decoy_anchors', async (restored) => {
                await substituteDecoyAnchors(restored.administrativePool, probeAnchors);
                const decoyed = await anchorCatalogue(restored.administrativePool);
                strict_1.default.equal(decoyed.length, sourceAnchors.length, 'the decoy substitution must preserve the row count it is meant to defeat');
                assertDerivedStoresPopulated(await derivedStoreCensus(restored.administrativePool), 'decoyed');
                recordRed(recordedReds, 'decoy-anchors-preserving-row-count', `G3_R3_RESTORED_ANCHOR_SET_DIVERGED: expected ${String(sourceAnchors.length)} anchors, observed ${String(sourceAnchors.length)}, ${String(balanceProbes.length - 1)} missing and ${String(balanceProbes.length - 1)} unexpected`, () => {
                    assertRestoredAnchorSet(sourceAnchors, decoyed);
                });
            });
            await withRestoredDatabase(database, completeBackup, 'g3_r3_restored_complete', async (restored) => {
                assertRestoreCarriedTheHistory(sourceCensus, await relationCensus(restored.administrativePool), movementRelation);
                await assertDerivedStoreRosterIsComplete(restored.administrativePool);
                // Before any read: the restored anchor set must be exactly the
                // source's, identified by cache key. A row count cannot tell a
                // restored anchor from a decoy.
                assertRestoredAnchorSet(sourceAnchors, await anchorCatalogue(restored.administrativePool));
                const beforeClear = await derivedStoreCensus(restored.administrativePool);
                assertDerivedStoresPopulated(beforeClear, 'restored');
                recordRed(recordedReds, 'rebuild-did-not-clear', `G3_R3_DERIVED_STORE_NOT_EMPTY: ${derivedStoreSchema}.semantic_aggregate_anchors still holds rows where the rebuild requires none`, () => {
                    assertDerivedStoresEmpty(beforeClear);
                });
                const cachedSeat = await openReadSeat(database.connection, 'g3_r3_restored_complete', 'g3-r3-cached-read');
                try {
                    const cachedBalances = await observeBalances(cachedSeat);
                    recordRed(recordedReds, 'served-from-surviving-cache', 'G3_R3_BALANCE_SERVED_FROM_SURVIVING_CACHE: restored-before-clear main-early observed cache-hit', () => {
                        assertRebuiltFromLedger(cachedBalances, 'restored-before-clear');
                    });
                }
                finally {
                    await cachedSeat.runtimePool.end();
                }
                await rebuildDerivedStores(restored.administrativePool);
                const afterClear = await derivedStoreCensus(restored.administrativePool);
                assertDerivedStoresEmpty(afterClear);
                testContext.diagnostic(`G3-R3 derived stores between clear and read: ${afterClear
                    .map((entry) => `${entry.relation}=${entry.rows}`)
                    .join(' ')}`);
                const rebuiltSeat = await openReadSeat(database.connection, 'g3_r3_restored_complete', 'g3-r3-rebuilt-read');
                try {
                    const rebuiltBalances = await observeBalances(rebuiltSeat);
                    assertRebuiltFromLedger(rebuiltBalances, 'restored-and-rebuilt');
                    assertDerivedStoresPopulated(await derivedStoreCensus(restored.administrativePool), 'restored-and-rebuilt');
                    assertSameBalances(sourceBalances, rebuiltBalances);
                    strict_1.default.deepEqual(rebuiltBalances.map((entry) => decode(entry.bytes)), expectedSourceBalances, 'the rebuilt read models must also satisfy the independent oracle');
                    // The read models are rebuilt in full, not partially: every probe
                    // anchor is back, matched on what survives the generation reset —
                    // the query, its operands and the balance it anchors.
                    assertRebuiltAnchorSet(probeAnchors, await anchorCatalogue(restored.administrativePool));
                    // Control: a rebuild that persisted only one of the seven
                    // recomputed anchors satisfies "anchors exist" and is still a
                    // rebuild that did not happen. Six are discarded for real and the
                    // catalogue is re-read, so the observed set is the database's.
                    await discardAllButOneAnchor(restored.administrativePool);
                    const partiallyPersisted = await anchorCatalogue(restored.administrativePool);
                    strict_1.default.equal(partiallyPersisted.length, 1);
                    assertDerivedStoresPopulated(await derivedStoreCensus(restored.administrativePool), 'partially-persisted');
                    recordRed(recordedReds, 'only-one-anchor-persisted', `G3_R3_REBUILT_ANCHOR_SET_DIVERGED: expected ${String(balanceProbes.length)} anchors, observed 1, ${String(balanceProbes.length - 1)} missing and 0 unexpected`, () => {
                        assertRebuiltAnchorSet(probeAnchors, partiallyPersisted);
                    });
                }
                finally {
                    await rebuiltSeat.runtimePool.end();
                }
            });
        }
        finally {
            await Promise.all([
                sourceRuntimePool.end(),
                materializerPool.end(),
                moduleRuntimePool.end(),
            ]);
        }
    };
    // The source lineage, one restored database and their WAL share this volume.
    await (0, postgres_js_1.withEphemeralPostgres)('g3-r3-backup-restore', verifyRestore, postgres_js_1.LINEAGE_INSTALL_VOLUME);
    strict_1.default.equal(recordedReds.length, 9);
    for (const failure of recordedReds) {
        testContext.diagnostic(`G3-R3 EXECUTED RED: ${failure}`);
    }
});
// ---------------------------------------------------------------------------
// The comparison instruments. Each throws one typed message, so each can be
// executed red on its own.
// ---------------------------------------------------------------------------
function assertSameBalances(before, after) {
    if (before.length === 0 || after.length === 0) {
        fail('G3_R3_ZERO_BALANCES_OBSERVED: the restore comparison requires at least one served balance on each side');
    }
    if (before.length !== balanceProbes.length ||
        after.length !== before.length) {
        fail(`G3_R3_BALANCE_OBSERVATION_COUNT_MISMATCH: expected ${String(balanceProbes.length)} before=${String(before.length)} after=${String(after.length)}`);
    }
    if (before.every((entry) => decode(entry.bytes) === '0')) {
        fail('G3_R3_BALANCE_SET_DEGENERATE: every compared balance is zero, so agreement observes nothing');
    }
    for (const [index, probe] of balanceProbes.entries()) {
        const left = before[index];
        const right = after[index];
        if (left.probeId !== probe.id || right.probeId !== probe.id) {
            fail(`G3_R3_BALANCE_PROBE_MISMATCH: ${probe.id}`);
        }
        if (left.queryId !== right.queryId) {
            fail(`G3_R3_BALANCE_QUERY_MISMATCH: ${probe.id} before=${left.queryId} after=${right.queryId}`);
        }
        // Victim, run: replacing this with a numeric comparison
        // (`Number(decode(left)) !== Number(decode(right))`) makes the
        // `numerically-equal-but-reformatted` red stop firing — 10.50 is the same
        // number as 10.5 and a different answer.
        if (!bytesEqual(left.bytes, right.bytes)) {
            fail(`G3_R3_BALANCE_BYTES_CHANGED: ${probe.id} before=${decode(left.bytes)} after=${decode(right.bytes)}`);
        }
    }
}
/**
 * The provenance guard. Reading is itself what regenerates an anchor, so the
 * comparison cannot prove the rebuild by its own result. What it can observe is
 * where each served value came from: the interpreter reports `cache-hit` when a
 * surviving anchor answered, and `ledger-recomputation` when it summed the
 * movements. A rebuild that did not clear reports the former.
 *
 * Victim, run: clearing the derived stores BEFORE the pre-clear read makes the
 * `served-from-surviving-cache` red stop firing, because nothing survives to
 * answer it. Deleting the DELETE loop in `rebuildDerivedStores` instead makes
 * `assertDerivedStoresEmpty` fail after the clear.
 */
function assertRebuiltFromLedger(served, label) {
    if (served.length === 0) {
        fail(`G3_R3_BALANCE_PROVENANCE_UNOBSERVED: ${label} served no balance`);
    }
    for (const entry of served) {
        if (entry.cacheKinds.length === 0) {
            fail(`G3_R3_BALANCE_PROVENANCE_UNOBSERVED: ${label} ${entry.probeId} reported no aggregate-cache observation`);
        }
        for (const kind of entry.cacheKinds) {
            if (kind !== 'ledger-recomputation') {
                fail(`G3_R3_BALANCE_SERVED_FROM_SURVIVING_CACHE: ${label} ${entry.probeId} observed ${kind}`);
            }
        }
    }
}
function assertRestoreCarriedTheHistory(source, restored, movementRelation) {
    const sourceMovements = source.find((entry) => entry.relation === movementRelation);
    if (!sourceMovements || sourceMovements.rows === '0') {
        fail(`G3_R3_SUBJECT_HAS_NO_HISTORY: ${movementRelation} holds no posted movement to restore`);
    }
    const restoredMovements = restored.find((entry) => entry.relation === movementRelation);
    if (!restoredMovements || restoredMovements.rows === '0') {
        fail(`G3_R3_RESTORE_RESTORED_NO_HISTORY: ${movementRelation} source=${sourceMovements.rows} restored=${restoredMovements?.rows ?? 'absent'}`);
    }
    if (source.length !== restored.length) {
        fail(`G3_R3_RESTORE_ROW_COUNT_DIVERGED: relation count source=${String(source.length)} restored=${String(restored.length)}`);
    }
    for (const [index, expected] of source.entries()) {
        const observed = restored[index];
        if (observed.relation !== expected.relation) {
            fail(`G3_R3_RESTORE_ROW_COUNT_DIVERGED: expected relation ${expected.relation}, observed ${observed.relation}`);
        }
        if (observed.rows !== expected.rows) {
            fail(`G3_R3_RESTORE_ROW_COUNT_DIVERGED: ${expected.relation} source=${expected.rows} restored=${observed.rows}`);
        }
    }
}
/**
 * Identity of an anchor as the RESTORE must preserve it. The cache key is the
 * anchor's whole identity — release, principal, query, operands and movement
 * generation are all folded into it — so a restored set that matches key for
 * key cannot be a set of decoys with the right cardinality.
 */
function assertRestoredAnchorSet(expected, observed) {
    assertAnchorSet('G3_R3_RESTORED_ANCHOR_SET_DIVERGED', expected.map((row) => row.cacheKey), observed.map((row) => row.cacheKey));
}
/**
 * Identity of an anchor as the REBUILD must reproduce it. The cache key cannot
 * serve here: clearing `semantic_aggregate_generations` resets the movement
 * generation the key folds in, so every rebuilt key legitimately differs. What
 * must be reproduced exactly is the query, the operands it was asked with, and
 * the balance it anchors.
 */
function assertRebuiltAnchorSet(expected, observed) {
    assertAnchorSet('G3_R3_REBUILT_ANCHOR_SET_DIVERGED', expected.map(anchorSemanticIdentity), observed.map(anchorSemanticIdentity));
}
function assertAnchorSet(code, expected, observed) {
    const expectedSet = new Set(expected);
    const observedSet = new Set(observed);
    strict_1.default.equal(expectedSet.size, expected.length, `${code}: the expected set must not repeat an identity`);
    strict_1.default.equal(observedSet.size, observed.length, `${code}: the observed set must not repeat an identity`);
    const missing = expected.filter((entry) => !observedSet.has(entry)).length;
    const unexpected = observed.filter((entry) => !expectedSet.has(entry)).length;
    if (missing > 0 || unexpected > 0) {
        fail(`${code}: expected ${String(expected.length)} anchors, observed ${String(observed.length)}, ${String(missing)} missing and ${String(unexpected)} unexpected`);
    }
}
function anchorSemanticIdentity(row) {
    return [
        row.queryId,
        row.parameterValues,
        row.temporalHorizons,
        row.resultKind,
        String(row.resultScale),
        row.baseUnitId ?? '',
        row.balanceValue,
    ].join(' ');
}
function anchorsAddedBy(before, after) {
    const already = new Set(before.map((row) => row.cacheKey));
    return after.filter((row) => !already.has(row.cacheKey));
}
async function anchorCatalogue(pool) {
    const result = await pool.query(`SELECT balance_value,
            base_unit_id,
            cache_key,
            parameter_values::text AS parameter_values,
            query_id,
            result_kind,
            result_scale,
            temporal_horizons::text AS temporal_horizons
       FROM ${quoted(derivedStoreSchema)}.semantic_aggregate_anchors
      ORDER BY cache_key`);
    return result.rows.map((row) => ({
        balanceValue: row.balance_value,
        baseUnitId: row.base_unit_id,
        cacheKey: row.cache_key,
        parameterValues: row.parameter_values,
        queryId: row.query_id,
        resultKind: row.result_kind,
        resultScale: row.result_scale,
        temporalHorizons: row.temporal_horizons,
    }));
}
/**
 * Replace all but one probe anchor with copies carrying a different cache key.
 * The row count is unchanged, so every count-shaped check still passes — which
 * is exactly the point.
 */
async function substituteDecoyAnchors(pool, probeAnchors) {
    const replaced = probeAnchors.slice(1).map((row) => row.cacheKey);
    await withAnchorDeleteRulesDisabled(pool, async () => {
        const inserted = await pool.query(`INSERT INTO ${quoted(derivedStoreSchema)}.semantic_aggregate_anchors
       SELECT tenant_id, environment_id,
              md5(cache_key) || md5(cache_key || 'g3-r3-decoy') AS cache_key,
              movement_generation, query_id, principal_id, release_content_hash,
              legal_entity_ids, parameter_values, temporal_horizons,
              filter_plan_digest, result_kind, selection_id, balance_value,
              result_precision, result_scale, base_unit_id, anchor_digest,
              computed_at
         FROM ${quoted(derivedStoreSchema)}.semantic_aggregate_anchors
        WHERE cache_key = ANY($1::text[])`, [replaced]);
        strict_1.default.equal(inserted.rowCount, replaced.length);
        const removed = await pool.query(`DELETE FROM ${quoted(derivedStoreSchema)}.semantic_aggregate_anchors
        WHERE cache_key = ANY($1::text[])`, [replaced]);
        strict_1.default.equal(removed.rowCount, replaced.length);
    });
}
async function discardAllButOneAnchor(pool) {
    await withAnchorDeleteRulesDisabled(pool, async () => {
        await pool.query(`DELETE FROM ${quoted(derivedStoreSchema)}.semantic_aggregate_anchors
        WHERE cache_key <> (
          SELECT min(cache_key)
            FROM ${quoted(derivedStoreSchema)}.semantic_aggregate_anchors
        )`);
    });
}
function assertDerivedStoresEmpty(census) {
    if (census.length !== derivedStores.length) {
        fail(`G3_R3_DERIVED_STORE_ROSTER_MISMATCH: expected ${String(derivedStores.length)} stores, observed ${String(census.length)}`);
    }
    for (const entry of census) {
        if (entry.rows !== '0') {
            fail(`G3_R3_DERIVED_STORE_NOT_EMPTY: ${entry.relation} still holds rows where the rebuild requires none`);
        }
    }
}
function assertDerivedStoresPopulated(census, label) {
    const anchors = census.find((entry) => entry.relation.endsWith('.semantic_aggregate_anchors'));
    if (!anchors || anchors.rows === '0') {
        fail(`G3_R3_DERIVED_STORE_EMPTY: ${label} carries no aggregate anchor, so the rebuild subject does not exist`);
    }
}
/**
 * Construction-time ratchet. The rebuild clears a named roster; this refuses to
 * proceed if the schema grows a semantic-aggregate store the roster does not
 * name, so silent under-clearing fails closed instead of passing quietly.
 */
async function assertDerivedStoreRosterIsComplete(pool) {
    const result = await pool.query(`SELECT table_name
       FROM information_schema.tables
      WHERE table_schema = $1
        AND table_type = 'BASE TABLE'
        AND table_name LIKE 'semantic\\_aggregate%'
      ORDER BY table_name`, [derivedStoreSchema]);
    strict_1.default.deepEqual(result.rows.map((row) => row.table_name), [...derivedStores].toSorted(), 'a new semantic-aggregate derived store must join the rebuild roster');
}
// ---------------------------------------------------------------------------
// Backup, restore, and the derived-store rebuild.
// ---------------------------------------------------------------------------
async function backup(containerName, label) {
    const path = `/tmp/g3-r3-${label}.dump`;
    const outcome = await dockerExec([
        'exec',
        containerName,
        'pg_dump',
        '--username=postgres',
        '--format=custom',
        `--file=${path}`,
        'postgres',
    ]);
    if (outcome.code !== 0) {
        fail(`G3_R3_BACKUP_FAILED: ${label} ${outcome.stderr.trim()}`);
    }
    return path;
}
async function withRestoredDatabase(database, dumpPath, databaseName, run) {
    await database.pool.query(`CREATE DATABASE ${quoted(databaseName)} TEMPLATE template0`);
    const administrativePool = new pg_1.default.Pool({
        ...database.connection,
        database: databaseName,
        max: 2,
    });
    try {
        // Three passes, because a single-pass restore of this database FAILS.
        //
        // The movement fact table carries a CHECK constraint that calls
        // `north_star_internal.inventory_business_period`, which READS
        // `platform.inventory_tenant_calendars`. A CHECK that reads another table
        // is re-validated on every COPY row, so a single-pass restore raises
        // INVENTORY_TENANT_CALENDAR_UNDECLARED whenever the calendar has not
        // happened to load first. Detaching it around the data pass and
        // re-attaching it afterwards VALIDATES every restored business period
        // against the derivation, rather than leaving it unchecked.
        //
        // Splitting the passes also puts the data load before post-data, where the
        // fact table's effect trigger is created, so that trigger cannot re-derive
        // companion rows or re-advance the aggregate generation during COPY.
        // `--disable-triggers` is belt-and-braces for that and is NOT load-bearing:
        // removing it leaves this test green, because the trigger does not yet
        // exist when the data pass runs.
        await runRestorePass(database.containerName, databaseName, dumpPath, [
            '--section=pre-data',
        ]);
        const detached = await detachCalendarDependentChecks(administrativePool);
        strict_1.default.ok(detached.length > 0, 'the movement fact table must carry the calendar-reading business-period check');
        await runRestorePass(database.containerName, databaseName, dumpPath, [
            '--data-only',
            '--disable-triggers',
        ]);
        await reattachChecks(administrativePool, detached);
        await runRestorePass(database.containerName, databaseName, dumpPath, [
            '--section=post-data',
        ]);
        await run({ administrativePool });
    }
    finally {
        await administrativePool.end();
        // Release each restored copy before allocating the next one.
        await database.pool.query(`DROP DATABASE ${quoted(databaseName)}`);
    }
}
async function runRestorePass(containerName, databaseName, dumpPath, passArguments) {
    const outcome = await dockerExec([
        'exec',
        containerName,
        'pg_restore',
        '--username=postgres',
        `--dbname=${databaseName}`,
        '--exit-on-error',
        ...passArguments,
        dumpPath,
    ]);
    if (outcome.code !== 0) {
        fail(`G3_R3_RESTORE_FAILED: ${databaseName} ${passArguments.join(' ')} exit=${String(outcome.code)} ${outcome.stderr.trim()}`);
    }
}
async function detachCalendarDependentChecks(pool) {
    const result = await pool.query(`SELECT pg_catalog.pg_get_constraintdef(constraint_record.oid) AS definition,
            constraint_record.conname AS name,
            relation.relname AS relation,
            namespace.nspname AS schema
       FROM pg_catalog.pg_constraint AS constraint_record
       JOIN pg_catalog.pg_class AS relation
         ON relation.oid = constraint_record.conrelid
       JOIN pg_catalog.pg_namespace AS namespace
         ON namespace.oid = relation.relnamespace
      WHERE constraint_record.contype = 'c'
        -- Only the declaring relation: the fact table is partitioned, so its
        -- partitions carry inherited copies that follow the parent.
        AND constraint_record.coninhcount = 0
        AND pg_catalog.pg_get_constraintdef(constraint_record.oid)
              LIKE '%inventory\\_business\\_period%'
      ORDER BY namespace.nspname, relation.relname, constraint_record.conname`);
    for (const check of result.rows) {
        await pool.query(`ALTER TABLE ${quoted(check.schema)}.${quoted(check.relation)} DROP CONSTRAINT ${quoted(check.name)}`);
    }
    return result.rows;
}
async function reattachChecks(pool, checks) {
    for (const check of checks) {
        await pool.query(`ALTER TABLE ${quoted(check.schema)}.${quoted(check.relation)} ADD CONSTRAINT ${quoted(check.name)} ${check.definition}`);
    }
}
async function rebuildDerivedStores(pool) {
    await withDeleteRulesDisabled(pool, derivedStores, async () => {
        for (const store of derivedStores) {
            await pool.query(`DELETE FROM ${quoted(derivedStoreSchema)}.${quoted(store)}`);
        }
    });
}
function withAnchorDeleteRulesDisabled(pool, run) {
    return withDeleteRulesDisabled(pool, ['semantic_aggregate_anchors'], run);
}
/**
 * The anchor stores answer DELETE with a DO INSTEAD rule that records the
 * attempt, so a controlled rebuild has to lift the rules it is written to
 * enforce and put them back. The rule names are read from the catalogue, never
 * listed here.
 */
async function withDeleteRulesDisabled(pool, tables, run) {
    const rules = await pool.query(`SELECT rulename, tablename
       FROM pg_catalog.pg_rules
      WHERE schemaname = $1 AND tablename = ANY($2::text[])
      ORDER BY tablename, rulename`, [derivedStoreSchema, [...tables]]);
    for (const rule of rules.rows) {
        await pool.query(`ALTER TABLE ${quoted(derivedStoreSchema)}.${quoted(rule.tablename)} DISABLE RULE ${quoted(rule.rulename)}`);
    }
    try {
        await run();
    }
    finally {
        for (const rule of rules.rows) {
            await pool.query(`ALTER TABLE ${quoted(derivedStoreSchema)}.${quoted(rule.tablename)} ENABLE RULE ${quoted(rule.rulename)}`);
        }
    }
}
/**
 * CARDINALITY ONLY. Row counts for every base table in every non-system schema,
 * read from the catalogue rather than from a list this test maintains. Nothing
 * here decides which relations matter, so a relation the restore silently
 * dropped or truncated cannot go unnoticed — but equal counts are NOT equal
 * content, and this census never claims they are. Content equality is proven
 * only where it is separately observed: the balances byte for byte, the anchor
 * set by identity, and every business period by the re-attached CHECK.
 */
async function relationCensus(pool) {
    const result = await pool.query(`SELECT format('%I.%I', tables.table_schema, tables.table_name) AS relation,
            (xpath(
               '/row/count/text()',
               query_to_xml(
                 format(
                   'SELECT count(*) AS count FROM %I.%I',
                   tables.table_schema,
                   tables.table_name
                 ),
                 false,
                 true,
                 ''
               )
             ))[1]::text AS rows
       FROM information_schema.tables AS tables
      WHERE tables.table_type = 'BASE TABLE'
        AND tables.table_schema NOT IN ('information_schema', 'pg_catalog')
      ORDER BY tables.table_schema, tables.table_name`);
    strict_1.default.ok(result.rows.length > 0, 'the census must observe at least one relation');
    return result.rows;
}
async function derivedStoreCensus(pool) {
    const census = await relationCensus(pool);
    return derivedStores.map((store) => requiredRelation(census, `${derivedStoreSchema}.${store}`));
}
function requiredRelation(census, relation) {
    const found = census.find((entry) => entry.relation === relation);
    strict_1.default.ok(found, `the census must observe ${relation}`);
    return found;
}
async function dockerExec(arguments_) {
    try {
        const { stdout, stderr } = await execFileAsync('docker', [...arguments_], {
            encoding: 'utf8',
            maxBuffer: 8 * 1024 * 1024,
        });
        return { code: 0, stderr, stdout };
    }
    catch (error) {
        const cause = error;
        return {
            code: typeof cause.code === 'number' ? cause.code : -1,
            stderr: typeof cause.stderr === 'string' ? cause.stderr : '',
            stdout: typeof cause.stdout === 'string' ? cause.stdout : '',
        };
    }
}
// ---------------------------------------------------------------------------
// The real read path: the same gateway, interpreter and runtime view on both
// sides of the restore.
// ---------------------------------------------------------------------------
async function openReadSeat(connection, databaseName, applicationName) {
    const runtimePool = new pg_1.default.Pool({
        ...connection,
        application_name: applicationName,
        database: databaseName,
        max: 2,
        user: 'north_star_runtime',
    });
    try {
        const policy = new AllowPolicy();
        const view = await new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity()), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool), policy).run({}, async (issued) => issued);
        const observations = [];
        const interpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, actorIssuer(), [], (observation) => observations.push(observation));
        return {
            gateway: new semantic_query_gateway_js_1.SemanticQueryGateway(policy, interpreter),
            observations,
            onHand: onHandBinding(view),
            runtimePool,
            view,
        };
    }
    catch (error) {
        await runtimePool.end();
        throw error;
    }
}
async function observeBalances(seat) {
    const served = [];
    for (const probe of balanceProbes) {
        seat.observations.length = 0;
        const result = await seat.gateway.invokeAggregate(seat.view, {
            arguments: onHandArguments(seat.onHand, probe),
            queryId: seat.onHand.queryId,
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
        });
        strict_1.default.equal(result.outcome, 'exact', probe.id);
        strict_1.default.equal(result.value.kind, 'exactDecimalResult', probe.id);
        served.push({
            bytes: new TextEncoder().encode(result.value.value),
            cacheKinds: seat.observations.map((observation) => observation.kind),
            probeId: probe.id,
            queryId: result.queryId,
        });
    }
    return served;
}
function onHandArguments(onHand, probe) {
    return {
        [onHand.atTime]: probe.atTime,
        [onHand.itemId]: probe.itemId,
        [onHand.legalEntityId]: legalEntityId,
        [onHand.locationId]: probe.locationId,
        [onHand.recordedAtHorizon]: recordedAtHorizon,
    };
}
/**
 * The on-hand query identifier and its parameter identifiers are read out of
 * the release the database under test actually serves, so both sides of the
 * restore address the same declared query rather than a literal this test
 * carries.
 */
function onHandBinding(view) {
    const payload = view.projections.query.payload;
    const matches = payload.queries.filter((query) => typeof query.queryId === 'string' &&
        query.queryId.endsWith(':query.inventory_movement_on_hand'));
    strict_1.default.equal(matches.length, 1, 'exactly one on-hand aggregate must exist');
    const query = matches[0];
    strict_1.default.ok(Array.isArray(query.parameters));
    const byLocalName = new Map();
    for (const parameter of query.parameters) {
        strict_1.default.ok(isRecord(parameter));
        strict_1.default.equal(typeof parameter.parameterId, 'string');
        const parameterId = String(parameter.parameterId);
        byLocalName.set(parameterId.split(':parameter.').at(-1), parameterId);
    }
    strict_1.default.equal(byLocalName.size, 5, 'the on-hand aggregate must declare exactly its five operands');
    const required = (local) => {
        const found = byLocalName.get(local);
        strict_1.default.ok(found, `the on-hand aggregate must declare parameter ${local}`);
        return found;
    };
    return {
        atTime: required('on_hand_at_time'),
        itemId: required('on_hand_item_id'),
        legalEntityId: required('on_hand_legal_entity_id'),
        locationId: required('on_hand_location_id'),
        queryId: String(query.queryId),
        recordedAtHorizon: required('on_hand_recorded_at_horizon'),
    };
}
class AllowPolicy {
    async authorize(_request) {
        void _request;
        return {
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'g3-r3-backup-restore-policy/v1',
        };
    }
    async readCurrentVersion(_subject) {
        void _subject;
        return { policyVersion: 'g3-r3-backup-restore-policy/v1' };
    }
}
async function postAdjustment(service, context, actor, input) {
    const command = {
        authorization: {
            decision: 'ALLOW',
            evaluatorVersion: 'g3-r3-evaluator/v1',
            policyVersion: 'g3-r3-policy/v1',
        },
        channel: 'API',
        effectiveAt: input.effectiveAt,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        legalEntityId,
        lines: [
            {
                itemId: input.itemId,
                locationId: input.locationId,
                quantityDelta: input.quantityDelta,
                sourceLine: '1',
                transactionLineId: (0, node_crypto_1.randomUUID)(),
                unitId: 'EA',
            },
        ],
        reason: {
            code: 'OPENING-BALANCE',
            narrative: 'Seeded restore-drill adjustment',
        },
        sourceId: input.sourceId,
        sourceRevision: 1,
        sourceType: 'adjustment',
        stockDimensionSetVersion: 'v1',
        transactionId: (0, node_crypto_1.randomUUID)(),
    };
    await seedDraft(context, command, 'adjustment');
    const posted = await service.postAdjustment(context, actor, command, await (0, posting_admission_js_1.liveAdmission)(service, context));
    strict_1.default.equal(posted.replayed, false, input.sourceId);
    strict_1.default.equal(posted.movements.length, 1, input.sourceId);
}
async function postTransfer(service, context, actor, input) {
    const command = {
        authorization: {
            decision: 'ALLOW',
            evaluatorVersion: 'g3-r3-evaluator/v1',
            policyVersion: 'g3-r3-policy/v1',
        },
        channel: 'API',
        effectiveAt: input.effectiveAt,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
        legalEntityId,
        lines: [
            {
                fromLocationId: locationFrom,
                itemId: itemMoved,
                quantity: input.quantity,
                sourceLine: '1',
                toLocationId: locationTo,
                transactionLineId: (0, node_crypto_1.randomUUID)(),
                unitId: 'EA',
            },
        ],
        reason: { code: 'WAREHOUSE-TRANSFER', narrative: 'Seeded restore drill' },
        sourceId: input.sourceId,
        sourceRevision: 1,
        sourceType: 'transfer',
        stockDimensionSetVersion: 'v1',
        transactionId: (0, node_crypto_1.randomUUID)(),
    };
    await seedDraft(context, command, 'transfer');
    const posted = await service.postTransfer(context, actor, command, await (0, posting_admission_js_1.liveAdmission)(service, context));
    strict_1.default.equal(posted.replayed, false, input.sourceId);
    strict_1.default.equal(posted.movements.length, 2, 'a transfer must post the paired debit and credit');
}
async function postStockCount(service, context, actor, input) {
    const suffix = String(input.sequence).padStart(2, '0');
    const stockCountId = `69000000-0000-4000-8000-0000000000${suffix}`;
    const command = {
        authorization: {
            decision: 'ALLOW',
            evaluatorVersion: 'g3-r3-evaluator/v1',
            policyVersion: 'g3-r3-policy/v1',
        },
        channel: 'API',
        effectiveAt: input.effectiveAt,
        idempotencyKey: `6a000000-0000-4000-8000-0000000000${suffix}`,
        kind: input.kind,
        legalEntityId,
        lines: [
            {
                countedQuantity: input.countedQuantity,
                expectedQuantity: input.expectedQuantity,
                itemId: itemStock,
                reversalOfMovementId: null,
                sourceLine: String(input.sequence),
                stockCountLineId: `6b000000-0000-4000-8000-0000000000${suffix}`,
                unitId: 'EA',
                varianceQuantity: input.varianceQuantity,
            },
        ],
        locationId: locationMain,
        reason: { code: 'PHYSICAL_COUNT', narrative: 'Reviewed physical count' },
        sourceId: stockCountId,
        sourceRevision: 1,
        sourceType: 'stockCount',
        stockCountId,
        stockDimensionSetVersion: 'v1',
        supersedesStockCountId: input.supersedesStockCountId,
    };
    await seedReviewedCount(context, command);
    const posted = await service.postStockCount(context, actor, command, await (0, posting_admission_js_1.liveAdmission)(service, context));
    strict_1.default.equal(posted.replayed, false, stockCountId);
    strict_1.default.equal(posted.movements.length, 1, stockCountId);
    return { movements: posted.movements, stockCountId };
}
// ---------------------------------------------------------------------------
// Draft seeding — the document side the posting service transitions.
// ---------------------------------------------------------------------------
let seedingPool;
let seedingBinding;
async function seedDraft(context, command, transactionType) {
    const binding = requiredBinding();
    await withModuleRole(requiredSeedingPool(), context, async (client) => {
        await insertEntity(client, binding, binding.transaction, {
            inventory_transaction_actor_id: principalId,
            inventory_transaction_effective_at: command.effectiveAt,
            inventory_transaction_number: `G3R3-${command.transactionId.slice(0, 12)}`,
            inventory_transaction_reason_code: command.reason.code || null,
            inventory_transaction_reason_narrative: command.reason.narrative,
            inventory_transaction_recorded_at: recordedAt,
            inventory_transaction_source_id: command.sourceId,
            inventory_transaction_source_type: command.sourceType,
            inventory_transaction_state: enumOption(field(binding.transaction, 'inventory_transaction_state'), 'draft'),
            inventory_transaction_type: enumOption(field(binding.transaction, 'inventory_transaction_type'), transactionType),
        }, command.transactionId, command.legalEntityId, {});
        for (const line of command.lines) {
            const transfer = 'fromLocationId' in line;
            const negative = !transfer && line.quantityDelta.startsWith('-');
            await insertEntity(client, binding, binding.transactionLine, {
                inventory_transaction_line_from_location_id: transfer
                    ? line.fromLocationId
                    : negative
                        ? line.locationId
                        : null,
                inventory_transaction_line_item_id: line.itemId,
                inventory_transaction_line_line_number: Number(line.sourceLine),
                inventory_transaction_line_quantity: transfer
                    ? line.quantity
                    : line.quantityDelta,
                inventory_transaction_line_to_location_id: transfer
                    ? line.toLocationId
                    : negative
                        ? null
                        : line.locationId,
                inventory_transaction_line_unit_id: line.unitId,
            }, line.transactionLineId, command.legalEntityId, { [binding.transaction.entity.entityId]: command.transactionId });
        }
    });
}
async function seedReviewedCount(context, command) {
    const binding = requiredBinding();
    // PUR-2a. No pre-staged companion transaction: the posting kernel writes it.
    await withModuleRole(requiredSeedingPool(), context, async (client) => {
        await insertEntity(client, binding, binding.stockCount, {
            stock_count_actor_id: null,
            stock_count_counted_at: command.effectiveAt,
            stock_count_kind: enumOption(field(binding.stockCount, 'stock_count_kind'), command.kind),
            stock_count_location_id: command.locationId,
            stock_count_number: `G3R3-SESSION-${command.lines[0].sourceLine}`,
            stock_count_reason_code: command.reason.code,
            stock_count_reason_narrative: command.reason.narrative,
            stock_count_recorded_at: null,
            stock_count_state: enumOption(field(binding.stockCount, 'stock_count_state'), 'reviewed'),
        }, command.stockCountId, command.legalEntityId, {
            [binding.stockCount.entity.entityId]: command.supersedesStockCountId ?? '',
        });
        for (const line of command.lines) {
            await insertEntity(client, binding, binding.stockCountLine, {
                stock_count_line_counted_quantity: line.countedQuantity,
                stock_count_line_expected_quantity: line.expectedQuantity,
                stock_count_line_item_id: line.itemId,
                stock_count_line_line_number: Number(line.sourceLine),
                stock_count_line_reversal_of_movement_id: line.reversalOfMovementId,
                stock_count_line_unit_id: line.unitId,
                stock_count_line_variance_quantity: line.varianceQuantity,
            }, line.stockCountLineId, command.legalEntityId, {
                [binding.stockCount.entity.entityId]: command.stockCountId,
            });
        }
    });
}
async function seedFoundation(pool, context, binding) {
    seedingBinding = binding;
    seedingPool = pool;
    await withModuleRole(pool, context, async (client) => {
        const present = await client.query(`SELECT 1 FROM ${table(binding, binding.legalEntity)}
        WHERE tenant_id=$1 AND environment_id=$2
          AND ${quoted(binding.legalEntity.recordIdColumn)}=$3`, [tenantId, environmentId, legalEntityId]);
        if (present.rowCount === 0) {
            await insertEntity(client, binding, binding.legalEntity, {
                legal_entity_code: 'LE-R3',
                legal_entity_is_default: false,
                legal_entity_name: 'Restore drill legal entity',
                legal_entity_status: enumOption(field(binding.legalEntity, 'legal_entity_status'), 'active'),
            }, legalEntityId, null, {});
        }
        for (const [index, item] of [itemStock, itemMoved].entries()) {
            await insertEntity(client, binding, binding.item, {
                item_base_unit: 'EA',
                item_code: `ITEM-R3-${String(index + 1)}`,
                item_name: `Restore drill item ${String(index + 1)}`,
            }, item, null, {});
        }
        for (const [index, location] of [
            locationMain,
            locationFrom,
            locationTo,
        ].entries()) {
            await insertEntity(client, binding, binding.location, {
                location_code: `LOC-R3-${String(index + 1)}`,
                location_name: `Restore drill location ${String(index + 1)}`,
            }, location, null, {});
        }
    });
}
function requiredSeedingPool() {
    strict_1.default.ok(seedingPool, 'the seeding pool must be bound before posting');
    return seedingPool;
}
function requiredBinding() {
    strict_1.default.ok(seedingBinding, 'the storage binding must be bound before posting');
    return seedingBinding;
}
// ---------------------------------------------------------------------------
// Fixture, release and provisioning plumbing.
// ---------------------------------------------------------------------------
let fixturePromise;
async function compiledFixture() {
    fixturePromise ??= buildFixture();
    return fixturePromise;
}
async function buildFixture() {
    const inventoryDefinition = await loadInventoryDefinition();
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
async function loadInventoryDefinition() {
    const applicationBuilder = await import('../../packages/domain/src/app/builder.js');
    strict_1.default.ok(isRecord(applicationBuilder));
    strict_1.default.equal(typeof applicationBuilder.composedApplicationDefinition, 'function');
    const definition = applicationBuilder.composedApplicationDefinition();
    strict_1.default.ok(isRecord(definition));
    return definition;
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
/**
 * Version-from-artifact: compile the fixture at the version it declares rather
 * than at whichever version is currently adopted.
 */
function profileForNormalizedBytes(bytes) {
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
async function migrateAndProvision(pool, contractReleaseRoot) {
    const client = await pool.connect();
    try {
        await (0, migrations_js_1.runMigrations)(client, await (0, migrations_js_1.loadMigrations)(migrations));
        await client.query('INSERT INTO platform.tenants (id, slug) VALUES ($1,$2)', [tenantId, 'inventory-backup-restore']);
        await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
       VALUES ($1,$2,'production')`, [tenantId, environmentId]);
        await client.query(`SELECT platform.provision_inventory_scope(
         $1,$2,$3,'LE-R3','Restore drill legal entity','UTC','00:00:00',$4,
         1::smallint,'reject',$5,'codeAndNarrative','codeOnly',
         'codeAndNarrative','codeAndNarrative','codeAndNarrative',
         NULL,NULL,NULL,NULL,NULL
       )`, [
            tenantId,
            environmentId,
            legalEntityId,
            contractReleaseRoot,
            maximumBackdateDays,
        ]);
    }
    finally {
        client.release();
    }
}
function identity() {
    return { environmentId, principalId, tenantId };
}
async function trustedContext() {
    return new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity()).enter({
        headers: { authorization: 'inventory-backup-restore' },
    });
}
function actorIssuer() {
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
async function actorEnvelope(context) {
    return actorIssuer().issue(context);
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
async function grantExecutorAuthority(pool) {
    await pool.query('SELECT platform.set_release_executor_authority($1,$2,true,$2,$3)', [tenantId, principalId, (0, node_crypto_1.randomUUID)()]);
}
async function withModuleRole(pool, context, run) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("SELECT set_config('lock_timeout',$1,true)", ['3s']);
        await client.query(`SELECT set_config('north_star.tenant_id',$1,true),
              set_config('north_star.environment_id',$2,true),
              set_config('north_star.principal_id',$3,true),
              set_config('north_star.request_id',$4,true)`, [
            context.tenantId,
            context.environmentId,
            context.principalId,
            context.requestId,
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
async function insertEntity(client, binding, entity, overrides, recordId, scopedLegalEntityId, relationIds) {
    const relationColumns = binding.storageTarget.relations.filter((relation) => relation.sourceEntityId === entity.entity.entityId &&
        relation.relationColumn.origin !== 'field');
    const columns = [
        'tenant_id',
        'environment_id',
        ...(entity.legalEntityColumn ? [entity.legalEntityColumn] : []),
        entity.recordIdColumn,
        ...entity.entity.columns.map((column) => column.physicalName),
        ...relationColumns.map((relation) => relation.relationColumn.physicalName),
    ];
    const values = [
        tenantId,
        environmentId,
        ...(entity.legalEntityColumn ? [scopedLegalEntityId] : []),
        recordId,
        ...entity.entity.columns.map((column) => Object.hasOwn(overrides, localField(column))
            ? overrides[localField(column)]
            : defaultFieldValue(column, recordId)),
        ...relationColumns.map((relation) => {
            const value = relationIds[relation.targetEntityId];
            if (value)
                return value;
            strict_1.default.equal(relation.relationColumn.nullable, true, `missing required relation ${relation.relationId}`);
            return null;
        }),
    ];
    await client.query(`INSERT INTO ${table(binding, entity)} (${columns.map(quoted).join(',')})
     VALUES (${values.map((_, index) => `$${String(index + 1)}`).join(',')})`, values);
}
function storageBinding(target) {
    const bind = (suffix) => {
        const entity = target.entities.find((candidate) => candidate.entityId.endsWith(`:entity.${suffix}`));
        strict_1.default.ok(entity, `missing ${suffix}`);
        return {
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
        schemaName: target.providerAbi.managedSchema,
        stockCount: bind('stock_count'),
        stockCountLine: bind('stock_count_line'),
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
function defaultFieldValue(column, recordId) {
    if (!column.fieldContract.required)
        return null;
    switch (column.fieldContract.fieldKind) {
        case 'booleanFieldType':
            return false;
        case 'dateFieldType':
            return '2026-08-04';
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
            return `${localField(column)}-${recordId.slice(-8)}`.slice(0, maximum);
        }
        case 'timeFieldType':
            return '00:00:00';
    }
}
// ---------------------------------------------------------------------------
// Small shared helpers.
// ---------------------------------------------------------------------------
function recordRed(recorded, label, expectedMessage, run) {
    try {
        run();
    }
    catch (error) {
        strict_1.default.ok(error instanceof Error, `${label} did not throw an Error`);
        strict_1.default.equal(error.message, expectedMessage, label);
        recorded.push(error.message);
        return;
    }
    strict_1.default.fail(`${label} did not execute red`);
}
/**
 * The byte-versus-number control: `10.50` is the same number as `10.5` and a
 * different answer. Comparing decoded numbers instead of bytes would accept it.
 */
function reformatFirst(source) {
    return source.map((entry, index) => index === 0
        ? {
            ...entry,
            bytes: new TextEncoder().encode(`${decode(entry.bytes)}0`),
        }
        : entry);
}
function bytesEqual(left, right) {
    return (left.length === right.length &&
        left.every((value, index) => value === right[index]));
}
function decode(value) {
    return new TextDecoder().decode(value);
}
function localField(column) {
    return column.canonicalFieldId.split(':field.').at(-1);
}
function table(binding, entity) {
    return `${quoted(binding.schemaName)}.${quoted(entity.tableName)}`;
}
function quoted(identifier) {
    strict_1.default.match(identifier, /^[a-z][a-z0-9_]{0,62}$/u);
    return `"${identifier}"`;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function fail(message) {
    throw new Error(message);
}
