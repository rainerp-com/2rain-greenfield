"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-inventory
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const empty_application_definition_js_1 = require("../../apps/web/scripts/empty-application-definition.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const stock_serializer_js_1 = require("../../packages/postgres-provider/src/stock-serializer.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const assert_composed_inventory_js_1 = require("../helpers/assert-composed-inventory.js");
const postgres_js_1 = require("../helpers/postgres.js");
const checkedInMigrations = (0, node_path_1.resolve)('db/migrations');
const applicationBuilderImport = '../../packages/domain/src/app/builder.js';
const inventoryModuleImport = '../../packages/domain/src/inventory/definition.js';
const tenantId = '11000000-0000-4000-8000-000000000001';
const environmentId = '22000000-0000-4000-8000-000000000002';
const legalEntityId = '33000000-0000-4000-8000-000000000003';
const itemId = '44000000-0000-4000-8000-000000000004';
const locationA = '55000000-0000-4000-8000-000000000005';
const locationB = '66000000-0000-4000-8000-000000000006';
const principalId = '77000000-0000-4000-8000-000000000007';
const stockA = stockIdentity(locationA);
const stockB = stockIdentity(locationB);
(0, node_test_1.default)('stock lock plan is canonical, total, stable, and duplicate-free', () => {
    const forward = (0, stock_serializer_js_1.planStockIdentityLocks)([stockA, stockB, stockA]);
    const reverse = (0, stock_serializer_js_1.planStockIdentityLocks)([stockB, stockA]);
    strict_1.default.deepEqual(forward, reverse);
    strict_1.default.equal(forward.length, 2);
    strict_1.default.equal(forward[0].identityKey < forward[1].identityKey, true);
    const periodOne = { ...stockA, businessPeriod: '2026-07-01' };
    const periodTwo = { ...stockA, businessPeriod: '2026-08-01' };
    strict_1.default.deepEqual((0, stock_serializer_js_1.planStockIdentityLocks)([periodOne]), (0, stock_serializer_js_1.planStockIdentityLocks)([periodTwo]));
    for (const target of forward) {
        strict_1.default.equal(Number.isInteger(target.identityKey), true);
        strict_1.default.equal(target.identityKey >= -2_147_483_648 &&
            target.identityKey <= 2_147_483_647, true);
    }
    strict_1.default.throws(() => (0, stock_serializer_js_1.planStockIdentityLocks)([
        { ...stockA, locationId: 'AA000000-0000-4000-8000-000000000005' },
    ]), /locationId must be a canonical lowercase UUID/u);
});
(0, node_test_1.default)('same-stock posting checks visibly wait for the transaction-scoped lock', { timeout: 30_000 }, async (context) => {
    await withSerializerDatabase('stock-lock-wait', async ({ movement, pool }) => {
        const holder = await pool.connect();
        const waiter = await pool.connect();
        const observer = await pool.connect();
        try {
            const holderPid = await backendPid(holder);
            const waiterPid = await backendPid(waiter);
            const target = (0, stock_serializer_js_1.planStockIdentityLocks)([stockA])[0];
            strict_1.default.ok(target);
            await holder.query('BEGIN');
            await waiter.query('BEGIN');
            await (0, stock_serializer_js_1.acquireStockIdentityLocks)(holder, [stockA]);
            strict_1.default.equal(await movementBalance(holder, movement, stockA), '0');
            const waitingAcquire = (0, stock_serializer_js_1.acquireStockIdentityLocks)(waiter, [stockA]);
            void waitingAcquire.catch(() => undefined);
            const blocked = await waitForAdvisoryLock(observer, waiterPid, target.identityKey, false);
            strict_1.default.deepEqual(blocked, {
                granted: false,
                identityKey: unsignedInt32(target.identityKey),
                namespace: stock_serializer_js_1.STOCK_IDENTITY_LOCK_NAMESPACE,
                pid: waiterPid,
            });
            strict_1.default.deepEqual(await advisoryLock(observer, holderPid, target.identityKey, true), {
                granted: true,
                identityKey: unsignedInt32(target.identityKey),
                namespace: stock_serializer_js_1.STOCK_IDENTITY_LOCK_NAMESPACE,
                pid: holderPid,
            });
            context.diagnostic(`executed wait red: ${JSON.stringify({ holderPid, waitingLock: blocked })}`);
            await holder.query('COMMIT');
            await waitingAcquire;
            strict_1.default.equal(await movementBalance(waiter, movement, stockA), '0');
            strict_1.default.equal((await advisoryLock(observer, waiterPid, target.identityKey, true))
                ?.granted, true);
            await waiter.query('COMMIT');
            strict_1.default.equal(await advisoryLock(observer, waiterPid, target.identityKey, true), undefined);
        }
        finally {
            await rollbackQuietly(holder);
            await rollbackQuietly(waiter);
            holder.release();
            waiter.release();
            observer.release();
        }
    });
});
(0, node_test_1.default)('unordered opposite transfers deadlock, while the serializer total order does not', { timeout: 30_000 }, async (context) => {
    await withSerializerDatabase('stock-lock-order', async ({ movement, pool }) => {
        const left = await pool.connect();
        const right = await pool.connect();
        const observer = await pool.connect();
        try {
            const leftPid = await backendPid(left);
            const rightPid = await backendPid(right);
            const orderedTargets = (0, stock_serializer_js_1.planStockIdentityLocks)([stockA, stockB]);
            const targetA = orderedTargets.find(({ identity }) => identity.locationId === locationA);
            const targetB = orderedTargets.find(({ identity }) => identity.locationId === locationB);
            const firstTarget = orderedTargets[0];
            strict_1.default.ok(targetA);
            strict_1.default.ok(targetB);
            strict_1.default.ok(firstTarget);
            strict_1.default.notEqual(targetA.identityKey, targetB.identityKey);
            // Executed red: transfer A->B and transfer B->A each take their input
            // order directly. Once each holds its first lock, the second pair is a
            // real PostgreSQL deadlock, not a source-text proxy.
            await left.query('BEGIN');
            await right.query('BEGIN');
            await left.query("SET LOCAL deadlock_timeout = '20ms'");
            await right.query("SET LOCAL deadlock_timeout = '20ms'");
            await rawStockLock(left, targetA.identityKey);
            await rawStockLock(right, targetB.identityKey);
            const unordered = await Promise.allSettled([
                rawStockLock(left, targetB.identityKey),
                rawStockLock(right, targetA.identityKey),
            ]);
            strict_1.default.equal(unordered.filter((result) => result.status === 'rejected' &&
                postgresCode(result.reason) === '40P01').length, 1);
            strict_1.default.equal(unordered.filter((result) => result.status === 'fulfilled').length, 1);
            context.diagnostic(`ordering removed: ${JSON.stringify(unordered.map((result) => result.status === 'rejected'
                ? { code: postgresCode(result.reason), status: result.status }
                : { status: result.status }))}`);
            await rollbackQuietly(left);
            await rollbackQuietly(right);
            // Restored control: opposite caller order produces the same lock plan.
            // One transaction waits on the common first key, then proceeds after
            // the winner commits; PostgreSQL never reports a deadlock.
            await left.query('BEGIN');
            await right.query('BEGIN');
            await left.query("SET LOCAL deadlock_timeout = '20ms'");
            await right.query("SET LOCAL deadlock_timeout = '20ms'");
            const leftAcquire = trackedAcquire(left, [stockA, stockB]);
            const rightAcquire = trackedAcquire(right, [stockB, stockA]);
            const first = await Promise.race([
                leftAcquire.settled.then((result) => ({
                    side: 'left',
                    result,
                })),
                rightAcquire.settled.then((result) => ({
                    side: 'right',
                    result,
                })),
            ]);
            strict_1.default.equal(first.result.status, 'fulfilled');
            const winner = first.side === 'left' ? left : right;
            const loser = first.side === 'left' ? right : left;
            const loserPid = first.side === 'left' ? rightPid : leftPid;
            const loserAcquire = first.side === 'left' ? rightAcquire : leftAcquire;
            await waitForAdvisoryLock(observer, loserPid, firstTarget.identityKey, false);
            strict_1.default.equal(await movementBalance(winner, movement, stockA), '0');
            strict_1.default.equal(await movementBalance(winner, movement, stockB), '0');
            await winner.query('COMMIT');
            const second = await loserAcquire.settled;
            strict_1.default.equal(second.status, 'fulfilled');
            if (second.status === 'fulfilled') {
                strict_1.default.deepEqual(second.value.map(({ identityKey }) => identityKey), orderedTargets.map(({ identityKey }) => identityKey));
            }
            strict_1.default.equal(await movementBalance(loser, movement, stockA), '0');
            strict_1.default.equal(await movementBalance(loser, movement, stockB), '0');
            await loser.query('COMMIT');
            context.diagnostic(`ordering restored: ${JSON.stringify({
                firstIdentityKey: firstTarget.identityKey,
                loserPid,
                statuses: [first.result.status, second.status],
            })}`);
        }
        finally {
            await rollbackQuietly(left);
            await rollbackQuietly(right);
            left.release();
            right.release();
            observer.release();
        }
    });
});
(0, node_test_1.default)('the reserved two-key lock is real, transaction-only, and disjoint from bigint locks', { timeout: 30_000 }, async (context) => {
    await withSerializerDatabase('stock-lock-control', async ({ pool }) => {
        const stockClient = await pool.connect();
        const bigintClient = await pool.connect();
        const generationClient = await pool.connect();
        const observer = await pool.connect();
        try {
            await strict_1.default.rejects((0, stock_serializer_js_1.acquireStockIdentityLocks)(stockClient, [stockA]), (error) => postgresCode(error) === '25P01');
            const stockPid = await backendPid(stockClient);
            const bigintPid = await backendPid(bigintClient);
            const generationPid = await backendPid(generationClient);
            const target = (0, stock_serializer_js_1.planStockIdentityLocks)([stockA])[0];
            strict_1.default.ok(target);
            await stockClient.query('BEGIN');
            await (0, stock_serializer_js_1.acquireStockIdentityLocks)(stockClient, [stockA]);
            await bigintClient.query('BEGIN');
            await bigintClient.query("SET LOCAL statement_timeout = '2s'");
            await bigintClient.query('SELECT pg_advisory_xact_lock($1::bigint)', [
                packedBigintKey(stock_serializer_js_1.STOCK_IDENTITY_LOCK_NAMESPACE, target.identityKey),
            ]);
            const generationNamespaceResult = await generationClient.query(`SELECT hashtext(
             'north-star:module-storage-generation:v1'
           ) AS namespace`);
            const generationNamespace = generationNamespaceResult.rows[0]?.namespace;
            strict_1.default.equal(generationNamespace, -1_322_922_032);
            strict_1.default.notEqual(generationNamespace, stock_serializer_js_1.STOCK_IDENTITY_LOCK_NAMESPACE);
            await generationClient.query('BEGIN');
            await generationClient.query("SET LOCAL statement_timeout = '2s'");
            // Reproduce the accepted materializer's first two-key namespace while
            // deliberately sharing the stock lock's second key. Simultaneous grant
            // proves the reserved NSST first key keeps the families disjoint.
            await generationClient.query(`SELECT pg_advisory_xact_lock(
             hashtext('north-star:module-storage-generation:v1'),
             $1::integer
           )`, [target.identityKey]);
            const locks = await observer.query(`SELECT pid, objsubid, granted
             FROM pg_locks
            WHERE locktype = 'advisory'
              AND pid = ANY($1::integer[])
              AND classid::bigint = $2::bigint
              AND objid::bigint = $3::bigint
            ORDER BY pid`, [
                [stockPid, bigintPid],
                stock_serializer_js_1.STOCK_IDENTITY_LOCK_NAMESPACE,
                unsignedInt32(target.identityKey),
            ]);
            strict_1.default.deepEqual(locks.rows, [
                { granted: true, objsubid: 2, pid: stockPid },
                { granted: true, objsubid: 1, pid: bigintPid },
            ].sort((left, right) => left.pid - right.pid));
            context.diagnostic(`genuine lock control: ${JSON.stringify(locks.rows)}`);
            const generationLock = await advisoryLock(observer, generationPid, target.identityKey, true, generationNamespace);
            strict_1.default.deepEqual(generationLock, {
                granted: true,
                identityKey: unsignedInt32(target.identityKey),
                namespace: generationNamespace,
                pid: generationPid,
            });
            context.diagnostic(`existing two-key namespace control: ${JSON.stringify(generationLock)}`);
            await stockClient.query('COMMIT');
            strict_1.default.equal(await advisoryLock(observer, stockPid, target.identityKey, true), undefined);
            await bigintClient.query('COMMIT');
            await generationClient.query('COMMIT');
            strict_1.default.equal(await advisoryLock(observer, generationPid, target.identityKey, true, generationNamespace), undefined);
            // Executed contract red: a caller savepoint created before the
            // serializer would let ROLLBACK TO release its lock without ending the
            // outer transaction. G3-P3 must therefore acquire immediately after
            // BEGIN; the production helper documents that placement explicitly.
            await stockClient.query('BEGIN');
            const transactionIdBefore = await currentTransactionId(stockClient);
            await stockClient.query('SAVEPOINT caller_scope');
            await (0, stock_serializer_js_1.acquireStockIdentityLocks)(stockClient, [stockA]);
            strict_1.default.equal((await advisoryLock(observer, stockPid, target.identityKey, true))
                ?.granted, true);
            await stockClient.query('ROLLBACK TO SAVEPOINT caller_scope');
            const transactionIdAfter = await currentTransactionId(stockClient);
            strict_1.default.equal(transactionIdAfter, transactionIdBefore);
            strict_1.default.equal(await advisoryLock(observer, stockPid, target.identityKey, true), undefined);
            context.diagnostic(`caller savepoint red: ${JSON.stringify({
                lockAfterRollback: false,
                lockBeforeRollback: true,
                outerTransactionId: transactionIdAfter,
            })}`);
            await stockClient.query('COMMIT');
        }
        finally {
            await rollbackQuietly(stockClient);
            await rollbackQuietly(bigintClient);
            await rollbackQuietly(generationClient);
            stockClient.release();
            bigintClient.release();
            generationClient.release();
            observer.release();
        }
    });
});
function stockIdentity(locationId) {
    return { environmentId, itemId, legalEntityId, locationId, tenantId };
}
let compiledInventoryFixturePromise;
async function withSerializerDatabase(label, run) {
    const fixture = await compiledInventoryFixture();
    await (0, postgres_js_1.withEphemeralPostgres)(label, async (database) => {
        await migrateAndSeed(database.pool, fixture.inventory.releaseRoot);
        const runtimePool = new pg_1.default.Pool({
            ...database.connection,
            max: 2,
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
            const releases = await persistSequence(runtimePool, context, [
                [fixture.empty, fixture.emptyDefinition],
                [fixture.inventory, fixture.inventoryDefinition],
            ]);
            const sourceReleaseId = releases[0];
            const targetReleaseId = releases[1];
            strict_1.default.ok(sourceReleaseId);
            strict_1.default.ok(targetReleaseId);
            await setPointer(database.pool, sourceReleaseId);
            await grantExecutorAuthority(database.pool);
            const materializer = new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, moduleRuntimePool);
            const prepared = await materializer.prepare({
                context,
                expiresAt: '2099-01-01T00:00:00.000Z',
                generationId: randomUuid(),
                initiatedBy: principalId,
                preparationId: randomUuid(),
                targetReleaseId,
            });
            strict_1.default.equal(prepared.schemaState, 'APPLIED');
            await assertMovementRelation(database.pool, fixture.movement);
            await run({ movement: fixture.movement, pool: database.pool });
        }
        finally {
            await Promise.all([
                runtimePool.end(),
                materializerPool.end(),
                moduleRuntimePool.end(),
            ]);
        }
    });
}
async function movementBalance(client, movement, identity) {
    const table = `${quoted(movement.schemaName)}.${quoted(movement.tableName)}`;
    const result = await client.query(`SELECT COALESCE(sum(${quoted(movement.quantityColumn)}), 0)::text AS balance
       FROM ${table}
      WHERE ${quoted(movement.tenantColumn)} = $1::uuid
        AND ${quoted(movement.environmentColumn)} = $2::uuid
        AND ${quoted(movement.legalEntityColumn)} = $3::uuid
        AND ${quoted(movement.itemColumn)} = $4::uuid
        AND ${quoted(movement.locationColumn)} = $5::uuid`, [
        identity.tenantId,
        identity.environmentId,
        identity.legalEntityId,
        identity.itemId,
        identity.locationId,
    ]);
    return result.rows[0]?.balance ?? 'missing';
}
async function compiledInventoryFixture() {
    compiledInventoryFixturePromise ??= buildCompiledInventoryFixture();
    return compiledInventoryFixturePromise;
}
async function buildCompiledInventoryFixture() {
    const definition = await loadInventoryDefinition();
    const emptyDefinition = (0, empty_application_definition_js_1.emptyApplicationDefinition)(definition);
    const empty = mustCompile(moduleInput(emptyDefinition));
    const inventory = mustCompile(moduleInput(definition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const storage = compiledProjectionPayload(inventory, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    return {
        empty,
        emptyDefinition,
        inventory,
        inventoryDefinition: definition,
        movement: resolveMovementStorage(storage),
    };
}
async function loadInventoryDefinition() {
    const [loaded, applicationBuilder] = await Promise.all([
        import(inventoryModuleImport),
        import(applicationBuilderImport),
    ]);
    if (!isRecord(loaded)) {
        throw new TypeError('inventory definition module did not load');
    }
    if (!isRecord(applicationBuilder)) {
        throw new TypeError('application definition module did not load');
    }
    const factory = loaded.inventoryModuleDefinition;
    if (typeof factory !== 'function') {
        throw new TypeError('inventory definition factory is unavailable');
    }
    const applicationFactory = applicationBuilder.composedApplicationDefinition;
    const applicationNamespace = applicationBuilder.APPLICATION_NAMESPACE;
    if (typeof applicationFactory !== 'function' ||
        typeof applicationNamespace !== 'string') {
        throw new TypeError('composed application definition is unavailable');
    }
    const definition = Reflect.apply(applicationFactory, undefined, []);
    // As the product mounts it: with stock documents (INVENTORY-PARITY)
    // and a company's reorder rule (CATALOG-EXTRAS).
    const inventory = Reflect.apply(factory, undefined, [
        applicationNamespace,
        { companyReorderRule: true, listPricingPolicy: true, documentEntry: true },
    ]);
    if (!isRecord(definition) || !isRecord(inventory)) {
        throw new TypeError('inventory definition factory returned a non-object');
    }
    for (const collection of [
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
        const applicationMembers = definition[collection];
        const inventoryMembers = inventory[collection];
        if (!Array.isArray(applicationMembers) ||
            !Array.isArray(inventoryMembers)) {
            throw new TypeError(`module collection ${collection} is unavailable`);
        }
        const composedEntries = applicationMembers;
        const inventoryEntries = inventoryMembers;
        (0, assert_composed_inventory_js_1.assertComposedInventoryCollection)(collection, composedEntries, inventoryEntries, String(applicationBuilder.APPLICATION_NAMESPACE));
    }
    const applicationModules = definition.modules;
    const inventoryModules = inventory.modules;
    const packageDefinition = definition.package;
    if (!Array.isArray(applicationModules) ||
        !Array.isArray(inventoryModules) ||
        !isRecord(inventoryModules[0]) ||
        !isRecord(packageDefinition) ||
        typeof packageDefinition.packageId !== 'string') {
        throw new TypeError('inventory module ownership is unavailable');
    }
    const inventoryModuleId = inventoryModules[0].moduleId;
    strict_1.default.equal(applicationModules.filter((candidate) => isRecord(candidate) && candidate.moduleId === inventoryModuleId).length, 1, 'composed application must contain the inventory module exactly once');
    return definition;
}
function resolveMovementStorage(storage) {
    const factEntities = storage.entities
        .map((entity) => entity)
        .filter((entity) => entity.factStorage !== undefined);
    strict_1.default.equal(factEntities.length, 1, 'compiled target must have one fact');
    const movement = factEntities[0];
    const factStorage = movement?.factStorage;
    strict_1.default.ok(factStorage, 'compiled target has no inventory fact');
    strict_1.default.deepEqual(movement.scopeKeyColumns, ['tenant_id', 'environment_id']);
    strict_1.default.ok(movement.legalEntity, 'compiled movement lacks its derived legal-entity column');
    const fieldColumn = (fieldSuffix) => {
        const columns = movement.columns.filter((candidate) => candidate.canonicalFieldId.endsWith(fieldSuffix));
        strict_1.default.equal(columns.length, 1, `compiled movement lacks unique field ${fieldSuffix}`);
        return columns[0].physicalName;
    };
    return {
        environmentColumn: movement.scopeKeyColumns[1],
        itemColumn: factStorage.fieldColumns.itemId,
        legalEntityColumn: movement.legalEntity.column,
        locationColumn: factStorage.fieldColumns.locationId,
        quantityColumn: fieldColumn(':field.inventory_movement_quantity_delta'),
        schemaName: storage.providerAbi.managedSchema,
        tableName: movement.physicalTableName,
        tenantColumn: movement.scopeKeyColumns[0],
    };
}
async function assertMovementRelation(pool, movement) {
    const qualifiedName = `${movement.schemaName}.${movement.tableName}`;
    const relation = await pool.query(`SELECT relation.relkind AS kind
       FROM pg_class AS relation
      WHERE relation.oid = to_regclass($1)`, [qualifiedName]);
    strict_1.default.deepEqual(relation.rows, [{ kind: 'p' }]);
    const columns = await pool.query(`SELECT attribute.attname AS name
       FROM pg_attribute AS attribute
      WHERE attribute.attrelid = to_regclass($1)
        AND attribute.attnum > 0
        AND NOT attribute.attisdropped
        AND attribute.attname = ANY($2::text[])
      ORDER BY attribute.attname`, [
        qualifiedName,
        [
            movement.tenantColumn,
            movement.environmentColumn,
            movement.legalEntityColumn,
            movement.itemColumn,
            movement.locationColumn,
            movement.quantityColumn,
        ],
    ]);
    strict_1.default.deepEqual(columns.rows.map(({ name }) => name), [
        movement.tenantColumn,
        movement.environmentColumn,
        movement.legalEntityColumn,
        movement.itemColumn,
        movement.locationColumn,
        movement.quantityColumn,
    ].sort(compareCodeUnits));
}
async function migrateAndSeed(pool, contractReleaseRoot) {
    const client = await pool.connect();
    try {
        const migrations = await (0, migrations_js_1.loadMigrations)(checkedInMigrations);
        const result = await (0, migrations_js_1.runMigrations)(client, migrations);
        strict_1.default.equal(result.applied.length, migrations.length);
        strict_1.default.equal(result.verified.length, migrations.length);
        await client.query('INSERT INTO platform.tenants (id, slug) VALUES ($1,$2)', [tenantId, 'stock-serializer']);
        await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
       VALUES ($1,$2,'production')`, [tenantId, environmentId]);
        await client.query(`SELECT platform.provision_inventory_scope(
         $1, $2, $3, $4, $5, $6, $7, $8,
         $9::smallint, $10, $11, $12, $13, $14, $15, $16,
         $17, $18, $19, $20, $21
       )`, [
            tenantId,
            environmentId,
            legalEntityId,
            'SERIALIZER',
            'Serializer control legal entity',
            'UTC',
            '00:00:00',
            contractReleaseRoot,
            1,
            'reject',
            0,
            'codeAndNarrative',
            'codeOnly',
            'codeAndNarrative',
            'codeAndNarrative',
            'codeAndNarrative',
            null,
            null,
            null,
            null,
            null,
        ]);
    }
    finally {
        client.release();
    }
}
async function trustedContext() {
    const identity = {
        environmentId,
        principalId,
        tenantId,
    };
    const entry = new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity);
    return entry.enter({ headers: { authorization: 'stock-serializer' } });
}
async function persistSequence(runtimePool, context, entries) {
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(runtimePool);
    const releases = [];
    for (const [compiled, definition] of entries) {
        const revisionId = minted(randomUuid());
        const releaseId = minted(randomUuid());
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
function releaseCommand(context, releaseId, revisionId, verificationEvidenceId, compiledRelease) {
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
async function setPointer(pool, releaseId) {
    await pool.query('ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap');
    try {
        const result = await pool.query(`UPDATE platform.active_release_pointers
          SET release_id = $3, fence = fence + 1
        WHERE tenant_id = $1 AND environment_id = $2`, [tenantId, environmentId, releaseId]);
        strict_1.default.equal(result.rowCount, 1);
    }
    finally {
        await pool.query('ALTER TABLE platform.active_release_pointers ENABLE TRIGGER active_release_pointer_exact_swap');
    }
}
async function grantExecutorAuthority(pool) {
    await pool.query('SELECT platform.set_release_executor_authority($1,$2,true,$2,$3)', [tenantId, principalId, randomUuid()]);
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
function compiledProjectionPayload(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === familyId);
    strict_1.default.ok(reference);
    const manifestArtifact = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === reference.artifactRoot);
    strict_1.default.ok(manifestArtifact);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    const chunk = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === manifest.chunks[0]?.contentHash);
    strict_1.default.ok(chunk);
    return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes));
}
function minted(value) {
    return value;
}
function randomUuid() {
    return (0, node_crypto_1.randomUUID)();
}
function quoted(identifier) {
    if (!/^[a-z][a-z0-9_]*$/u.test(identifier)) {
        throw new TypeError(`unsafe emitted PostgreSQL identifier: ${identifier}`);
    }
    return `"${identifier}"`;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function compareCodeUnits(left, right) {
    return left < right ? -1 : left > right ? 1 : 0;
}
async function backendPid(client) {
    const result = await client.query('SELECT pg_backend_pid() AS pid');
    const pid = result.rows[0]?.pid;
    strict_1.default.ok(pid);
    return pid;
}
async function currentTransactionId(client) {
    const result = await client.query('SELECT txid_current()::text AS "transactionId"');
    const transactionId = result.rows[0]?.transactionId;
    strict_1.default.ok(transactionId);
    return transactionId;
}
async function advisoryLock(observer, pid, identityKey, granted, namespace = stock_serializer_js_1.STOCK_IDENTITY_LOCK_NAMESPACE) {
    const result = await observer.query(`SELECT pid,
            classid::bigint AS namespace,
            objid::bigint AS "identityKey",
            granted
       FROM pg_locks
      WHERE locktype = 'advisory'
        AND objsubid = 2
        AND pid = $1
        AND classid::bigint = $2::bigint
        AND objid::bigint = $3::bigint
        AND granted = $4`, [pid, unsignedInt32(namespace), unsignedInt32(identityKey), granted]);
    const row = result.rows[0];
    if (!row)
        return undefined;
    return {
        granted: row.granted,
        identityKey: Number(row.identityKey),
        namespace: signedInt32(Number(row.namespace)),
        pid: row.pid,
    };
}
async function waitForAdvisoryLock(observer, pid, identityKey, granted) {
    for (let attempt = 0; attempt < 250; attempt += 1) {
        const lock = await advisoryLock(observer, pid, identityKey, granted);
        if (lock)
            return lock;
        await new Promise((resolveTurn) => setImmediate(resolveTurn));
    }
    const activity = await observer.query(`SELECT state, wait_event_type, wait_event
       FROM pg_stat_activity
      WHERE pid = $1`, [pid]);
    throw new Error(`backend ${String(pid)} did not expose the expected advisory lock: ${JSON.stringify(activity.rows)}`);
}
async function rawStockLock(client, identityKey) {
    await client.query('SELECT pg_advisory_xact_lock($1::integer, $2::integer)', [
        stock_serializer_js_1.STOCK_IDENTITY_LOCK_NAMESPACE,
        identityKey,
    ]);
}
function trackedAcquire(client, identities) {
    return {
        settled: (0, stock_serializer_js_1.acquireStockIdentityLocks)(client, identities).then((value) => ({ status: 'fulfilled', value }), (reason) => ({ reason, status: 'rejected' })),
    };
}
function packedBigintKey(namespace, identityKey) {
    const packed = (BigInt(unsignedInt32(namespace)) << 32n) |
        BigInt(unsignedInt32(identityKey));
    return packed.toString();
}
function unsignedInt32(value) {
    return value >>> 0;
}
function signedInt32(value) {
    return value > 2_147_483_647 ? value - 4_294_967_296 : value;
}
function postgresCode(error) {
    if (typeof error !== 'object' || error === null || !('code' in error)) {
        return undefined;
    }
    return typeof error.code === 'string' ? error.code : undefined;
}
async function rollbackQuietly(client) {
    try {
        await client.query('ROLLBACK');
    }
    catch {
        // Best-effort cleanup; the ephemeral database is destroyed after the test.
    }
}
/**
 * Version-from-artifact: compile a fixture at the version it declares rather
 * than at whichever version is currently adopted. A pinned profile makes every
 * control here fail the moment adoption moves, for reasons unrelated to what
 * they measure.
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
            : {
                normalizationProfileVersion: declared.normalizationProfileVersion,
            }),
    };
}
