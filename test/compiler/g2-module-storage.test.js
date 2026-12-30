"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
const definition_js_1 = require("../../packages/domain/src/inventory/definition.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
(0, node_test_1.default)('v1 storage lowering is deterministic across schedules and authored permutations', () => {
    const authored = (0, definitions_js_1.ordinaryModuleV2)();
    const canonical = mustCompile(input(authored), 'canonical');
    const reverse = mustCompile(input(authored), 'reverse');
    const interleaved = mustCompile(input(authored), 'interleaved');
    strict_1.default.equal(canonical.releaseRoot, reverse.releaseRoot);
    strict_1.default.equal(canonical.releaseRoot, interleaved.releaseRoot);
    strict_1.default.deepEqual(canonical.bundle.artifacts, reverse.bundle.artifacts);
    strict_1.default.deepEqual(canonical.bundle.artifacts, interleaved.bundle.artifacts);
    for (let seed = 1; seed <= 8; seed += 1) {
        const candidate = structuredClone(authored);
        for (const family of [
            'assertions',
            'capabilityRequirements',
            'entities',
            'fields',
            'modules',
            'operations',
            'permissions',
            'queries',
            'relations',
            'storageMappings',
            'surfaces',
        ]) {
            candidate[family] = permute(candidate[family] ?? [], seed);
        }
        candidate.queries = (candidate.queries ?? []).map((query) => {
            const value = query;
            return { ...value, selections: permute(value.selections, seed + 11) };
        });
        candidate.surfaces = (candidate.surfaces ?? []).map((surface) => {
            const value = surface;
            return { ...value, slots: permute(value.slots, seed + 17) };
        });
        const compiled = mustCompile(input(candidate));
        strict_1.default.equal(compiled.releaseRoot, canonical.releaseRoot);
        strict_1.default.deepEqual(compiled.bundle.releaseManifestBytes, canonical.bundle.releaseManifestBytes);
    }
});
(0, node_test_1.default)('the v1 transition envelope matches its structural golden and has no provisional lineage', () => {
    const first = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    const second = mustCompile(input((0, definitions_js_1.ordinaryModuleV2)(), (0, index_js_2.expectedActiveReleaseFrom)(first)));
    const transition = projectionPayload(second, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    strict_1.default.equal(transition.kind, 'storageTransitionEnvelope');
    strict_1.default.equal(transition.schemaVersion, index_js_2.STORAGE_TRANSITION_ENVELOPE_VERSION);
    strict_1.default.doesNotMatch((0, index_js_1.canonicalize)(transition), /v0-provisional/);
    strict_1.default.doesNotMatch((0, index_js_1.canonicalize)(transition), /storageTransitionPayload/);
    strict_1.default.equal(transition.fromReleaseRoot, first.releaseRoot);
    // Six storage elements plus, since compiler profile v4 (LIST-SEARCH-1), the
    // deferred rebuild of the master's grown search key (pinned in the golden).
    strict_1.default.equal(transition.elements.length, 7);
    strict_1.default.deepEqual(structuralTransition(transition), JSON.parse((0, node_fs_1.readFileSync)('test/fixtures/g2/module-conformance/v1-v2.transition.structural.golden.json', 'utf8')));
});
(0, node_test_1.default)('release diff rejects every non-envelope transition schema and payload kind', () => {
    const first = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    const second = mustCompile(input((0, definitions_js_1.ordinaryModuleV2)(), (0, index_js_2.expectedActiveReleaseFrom)(first)));
    const wrongSchema = structuredClone(second);
    const wrongSchemaReference = wrongSchema.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    wrongSchemaReference.payloadSchemaVersion =
        'northstar.storage-transition-payload/v0-provisional';
    strict_1.default.throws(() => (0, index_js_2.diffCompiledReleases)(first, wrongSchema), /accepts only storage transition envelope v1/);
    const wrongManifestSchema = structuredClone(second);
    const wrongManifestReference = wrongManifestSchema.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    const wrongManifestArtifact = wrongManifestSchema.bundle.artifacts.find((artifact) => artifact.contentHash === wrongManifestReference.artifactRoot);
    const wrongManifest = JSON.parse(new TextDecoder().decode(wrongManifestArtifact.canonicalBytes));
    wrongManifest.payloadSchemaVersion =
        'northstar.storage-transition-payload/v0-provisional';
    wrongManifestArtifact.canonicalBytes = new TextEncoder().encode((0, index_js_1.canonicalize)(wrongManifest));
    strict_1.default.throws(() => (0, index_js_2.diffCompiledReleases)(first, wrongManifestSchema), /accepts only storage transition envelope v1/);
    const wrongKind = structuredClone(second);
    const transitionReference = wrongKind.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    const manifestArtifact = wrongKind.bundle.artifacts.find((artifact) => artifact.contentHash === transitionReference.artifactRoot);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    const chunk = wrongKind.bundle.artifacts.find((artifact) => artifact.contentHash === manifest.chunks[0]?.contentHash);
    const payload = JSON.parse(new TextDecoder().decode(chunk.canonicalBytes));
    payload.kind = 'storageTransitionPayload';
    chunk.canonicalBytes = new TextEncoder().encode((0, index_js_1.canonicalize)(payload));
    strict_1.default.throws(() => (0, index_js_2.diffCompiledReleases)(first, wrongKind), /accepts only storage transition envelope v1/);
});
(0, node_test_1.default)('physical names, reverse mappings, PostgreSQL types, scope, RLS, and grants are explicit', () => {
    const compiled = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    const storage = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.deepEqual(storage.fieldTypeTable, index_js_2.POSTGRESQL_FIELD_TYPE_TABLE);
    strict_1.default.deepEqual(storage.rlsGrantTemplate, index_js_2.MODULE_RLS_GRANT_TEMPLATE);
    strict_1.default.deepEqual(storage.rlsGrantTemplate.grants, [
        'SELECT',
        'INSERT',
        'UPDATE',
    ]);
    strict_1.default.equal(storage.rlsGrantTemplate.forcedRowLevelSecurity, true);
    strict_1.default.deepEqual(storage.rlsGrantTemplate.scopeKeyColumns, [
        'tenant_id',
        'environment_id',
    ]);
    strict_1.default.ok(storage.physicalMapping.records.length > 0);
    for (const record of storage.physicalMapping.records) {
        strict_1.default.ok(Buffer.byteLength(record.physicalName, 'utf8') <= 63);
        strict_1.default.match(record.physicalName, /^nsm_[ctik]_[a-z2-7]{52}$/);
        strict_1.default.match(record.shapeFingerprint, /^[0-9a-f]{64}$/);
    }
    for (const entity of storage.entities) {
        strict_1.default.deepEqual(entity.primaryKey.columns.slice(0, 2), [
            'tenant_id',
            'environment_id',
        ]);
        for (const unique of entity.uniqueKeys) {
            strict_1.default.deepEqual(unique.columns.slice(0, 2), [
                'tenant_id',
                'environment_id',
            ]);
            strict_1.default.equal(unique.predicate, `${entity.archive.archivedAtColumn} IS NULL`);
        }
        for (const foldedColumn of entity.foldedColumns) {
            strict_1.default.equal(foldedColumn.collation, 'C');
            strict_1.default.equal(foldedColumn.foldFunction, 'north_star_module.nsm_unicode_case_fold_v1');
            strict_1.default.equal(foldedColumn.postgresqlType, 'text');
            strict_1.default.equal(foldedColumn.stored, true);
            strict_1.default.ok(entity.columns.some((column) => column.physicalName === foldedColumn.sourceColumn));
            strict_1.default.ok(storage.physicalMapping.records.some((record) => record.objectKind === 'column' &&
                record.physicalName === foldedColumn.physicalName &&
                record.canonicalId ===
                    `${foldedColumn.canonicalFieldId}#unicode-case-fold-v1`));
        }
        strict_1.default.equal(entity.indexes.some((index) => index.indexKind === 'search'), false);
        for (const index of entity.indexes) {
            strict_1.default.equal(index.predicate, index.indexKind === 'caseInsensitiveUnique'
                ? `${entity.archive.archivedAtColumn} IS NULL`
                : null);
        }
    }
    for (const relation of storage.relations) {
        strict_1.default.deepEqual(relation.foreignKey.sourceColumns.slice(0, 2), [
            'tenant_id',
            'environment_id',
        ]);
        strict_1.default.deepEqual(relation.foreignKey.targetColumns.slice(0, 2), [
            'tenant_id',
            'environment_id',
        ]);
        strict_1.default.equal(relation.foreignKey.onDelete, 'restrict');
        strict_1.default.equal(relation.foreignKey.onUpdate, 'restrict');
        const source = storage.entities.find((entity) => entity.entityId === relation.sourceEntityId);
        const relationIndex = source?.indexes.find((index) => index.indexKind === 'relation' &&
            index.columnNames.includes(relation.relationColumn.physicalName));
        strict_1.default.deepEqual(relationIndex?.columnNames, [
            'tenant_id',
            'environment_id',
            relation.relationColumn.physicalName,
        ]);
    }
    const requiredColumns = storage.entities.flatMap((entity) => entity.columns.filter((column) => [
        definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber,
        definitions_js_1.FIXTURE_IDS.fieldIds.parentName,
        definitions_js_1.FIXTURE_IDS.fieldIds.childRole,
    ].includes(column.canonicalFieldId)));
    strict_1.default.equal(requiredColumns.length, 3);
    strict_1.default.ok(requiredColumns.every((column) => !column.nullable && column.coexistenceImpact === 'none'));
});
(0, node_test_1.default)('pinned family ownership derives legal-entity storage and both business-key enforcers', () => {
    const entityOwnedId = `${definitions_js_1.FIXTURE_IDS.namespace}:entity.inventory_transaction`;
    const entityOwnedTarget = (0, index_js_2.lowerStorageTargetV1)((0, index_js_1.normalizeApplicationPackage)(definitionWithParentFamily('inventory_transaction')));
    strict_1.default.equal(entityOwnedTarget.schemaVersion, 'northstar.storage-target-payload/v2');
    const entityOwned = entityOwnedTarget.entities.find((entity) => entity.entityId === entityOwnedId);
    strict_1.default.ok(entityOwned);
    strict_1.default.deepEqual(entityOwned.legalEntity, {
        column: 'legal_entity_id',
        familyClassification: 'entityOwned',
        immutableAfterCreate: true,
        nullable: false,
        postgresqlType: 'uuid',
        referencedFamilyId: 'legal_entity',
    });
    strict_1.default.deepEqual(entityOwned.businessKeyScopeColumns, [
        'tenant_id',
        'environment_id',
        'legal_entity_id',
    ]);
    strict_1.default.deepEqual(entityOwned.scopeKeyColumns, [
        'tenant_id',
        'environment_id',
    ]);
    strict_1.default.deepEqual(entityOwned.primaryKey.columns, [
        'tenant_id',
        'environment_id',
        'legal_entity_id',
        'record_id',
    ]);
    strict_1.default.equal(entityOwned.uniqueKeys.length, 1);
    strict_1.default.deepEqual(entityOwned.uniqueKeys[0]?.columns.slice(0, 3), [
        'tenant_id',
        'environment_id',
        'legal_entity_id',
    ]);
    const caseInsensitive = entityOwned.indexes.filter((index) => index.indexKind === 'caseInsensitiveUnique');
    strict_1.default.equal(caseInsensitive.length, 1);
    strict_1.default.deepEqual(caseInsensitive[0]?.columnNames, entityOwned.uniqueKeys[0]?.columns);
    strict_1.default.equal(caseInsensitive[0]?.predicate, `${entityOwned.archive.archivedAtColumn} IS NULL`);
    const tenantSharedId = `${definitions_js_1.FIXTURE_IDS.namespace}:entity.item`;
    const tenantShared = (0, index_js_2.lowerStorageTargetV1)((0, index_js_1.normalizeApplicationPackage)(definitionWithParentFamily('item'))).entities.find((entity) => entity.entityId === tenantSharedId);
    strict_1.default.ok(tenantShared);
    strict_1.default.equal(Object.hasOwn(tenantShared, 'legalEntity'), false);
    strict_1.default.equal(Object.hasOwn(tenantShared, 'businessKeyScopeColumns'), false);
    strict_1.default.equal(tenantShared.uniqueKeys.every((unique) => !unique.columns.includes('legal_entity_id')), true);
    strict_1.default.equal(tenantShared.indexes
        .filter((index) => index.indexKind === 'caseInsensitiveUnique')
        .every((index) => !index.columnNames.includes('legal_entity_id')), true);
});
(0, node_test_1.default)('entity ownership derives one create-only system input while tenant-shared families cannot author it', () => {
    const entityOwnedId = 'northstar.app:entity.inventory_transaction';
    const entityOwnedDefinition = (0, builder_js_1.composedApplicationDefinition)();
    const entityOwned = mustCompile(input(entityOwnedDefinition));
    const entityOwnedOperations = projectionPayload(entityOwned, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).operations;
    const entityOwnedCreate = entityOwnedOperations.find((operation) => operation.effect.entity?.targetId === entityOwnedId &&
        operation.effect.kind === 'createRecordEffect');
    strict_1.default.deepEqual(entityOwnedCreate?.inputContract?.systemInput, {
        argumentKey: 'legalEntityId',
        classification: 'INTERNAL',
        immutableAfterCreate: true,
        physicalColumn: 'legal_entity_id',
        required: true,
        valueKind: 'uuid',
    });
    strict_1.default.equal(entityOwnedCreate?.inputContract?.schemaVersion, 'northstar.module-input-contract/v2');
    strict_1.default.deepEqual(entityOwnedCreate?.inputContract?.closedArgumentKeys, [
        'legalEntityId',
        'recordId',
        'relations',
        'values',
    ]);
    for (const operation of entityOwnedOperations.filter((candidate) => candidate.effect.entity?.targetId === entityOwnedId &&
        candidate.effect.kind !== 'createRecordEffect')) {
        strict_1.default.equal(Object.hasOwn(operation.inputContract ?? {}, 'systemInput'), false, `${operation.effect.kind} gained the create-only system input`);
        strict_1.default.equal(operation.inputContract?.closedArgumentKeys.includes('legalEntityId'), false);
    }
    const tenantSharedId = 'northstar.app:entity.item';
    const tenantShared = entityOwned;
    const tenantSharedCreate = projectionPayload(tenantShared, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog).operations.find((operation) => operation.effect.entity?.targetId === tenantSharedId &&
        operation.effect.kind === 'createRecordEffect');
    strict_1.default.equal(Object.hasOwn(tenantSharedCreate?.inputContract ?? {}, 'systemInput'), false);
    strict_1.default.equal(tenantSharedCreate?.inputContract?.closedArgumentKeys.includes('legalEntityId'), false);
    strict_1.default.equal(tenantSharedCreate?.inputContract?.schemaVersion, 'northstar.module-input-contract/v1');
    const authoredAttempt = structuredClone(entityOwnedDefinition);
    const authoredCreate = authoredAttempt.operations.find((operation) => operation.effect?.kind ===
        'createRecordEffect');
    strict_1.default.ok(authoredCreate);
    authoredCreate.systemInput = {
        argumentKey: 'author-chosen-entity',
        valueKind: 'uuid',
    };
    strict_1.default.throws(() => (0, index_js_1.normalizeApplicationPackage)(authoredAttempt), (error) => error instanceof index_js_1.CanonicalModelError &&
        error.diagnostics.some((diagnostic) => diagnostic.code === 'CANON_SCHEMA_INVALID'), 'the authored operation shape admitted a second system-input authority');
});
(0, node_test_1.default)('resolve conformance is derived from lowered text storage in both directions', () => {
    const compiled = mustCompile(input((0, builder_js_1.composedApplicationDefinition)()));
    const storage = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const queries = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog).queries;
    const resolveByEntity = new Map(queries
        .filter((query) => query.queryType === 'resolve')
        .map((query) => [query.sourceEntityId, query]));
    for (const entity of storage.entities) {
        const textBackedColumns = entity.columns.filter((column) => /^(?:text|character varying|varchar)/u.test(column.postgresqlType));
        const resolve = resolveByEntity.get(entity.entityId);
        strict_1.default.equal(resolve !== undefined, textBackedColumns.length > 0, `${entity.entityId} resolve presence must match lowered text storage`);
        for (const matchKey of resolve?.resolveMatchKeys ?? []) {
            const column = entity.columns.find((candidate) => candidate.canonicalFieldId === matchKey.fieldId);
            strict_1.default.ok(column, `${matchKey.matchKeyId} has no lowered column`);
            strict_1.default.match(column.postgresqlType, /^(?:text|character varying|varchar)/u);
        }
    }
    strict_1.default.equal(resolveByEntity.has('northstar.app:entity.inventory_period_lock'), false);
    const surfaces = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    strict_1.default.doesNotMatch((0, index_js_1.canonicalize)(surfaces), /northstar\.app:query\.inventory_period_lock_resolve/u, 'no compiled surface depends on the removed unusable resolver');
    const unsupported = structuredClone((0, builder_js_1.composedApplicationDefinition)());
    const transactionLineResolve = unsupported.queries.find((query) => query.queryId ===
        'northstar.app:query.inventory_transaction_line_resolve');
    strict_1.default.ok(transactionLineResolve?.resolveMatchKeys?.[0]);
    transactionLineResolve.resolveMatchKeys[0].field.targetId =
        'northstar.app:field.inventory_transaction_line_from_location_id';
    const unsupportedResult = (0, index_js_2.compileApplication)(input(unsupported));
    strict_1.default.equal(unsupportedResult.status, 'failed');
    strict_1.default.deepEqual(unsupportedResult.diagnostics.map((diagnostic) => ({
        code: diagnostic.code,
        path: diagnostic.path,
        subjectId: diagnostic.subjectId,
    })), [
        {
            code: 'COMPILER_RESOLVE_MATCH_KEY_STORAGE_UNSUPPORTED',
            path: '$.queries.resolveMatchKeys.field',
            subjectId: 'northstar.app:resolve-key.inventory_transaction_line',
        },
    ]);
    const missing = structuredClone((0, builder_js_1.composedApplicationDefinition)());
    const itemResolveId = 'northstar.app:query.item_resolve';
    const itemGetId = 'northstar.app:query.item_get';
    missing.queries = missing.queries.filter((query) => query.queryId !== itemResolveId);
    // The warehouse launcher scans a SKU through that resolve query
    // (WAREHOUSE-MODE); the compiler's own refusal is the one under test.
    for (const surface of missing.surfaces)
        if (surface.launcher?.scan)
            surface.launcher.scan.targets = surface.launcher.scan.targets.filter((target) => target.query !== itemResolveId);
    for (const assertion of missing.assertions) {
        if (assertion.invocation?.query?.targetId === itemResolveId) {
            assertion.invocation.query.targetId = itemGetId;
        }
    }
    const missingResult = (0, index_js_2.compileApplication)(input(missing));
    strict_1.default.equal(missingResult.status, 'failed');
    strict_1.default.deepEqual(missingResult.diagnostics.map((diagnostic) => ({
        code: diagnostic.code,
        path: diagnostic.path,
        subjectId: diagnostic.subjectId,
    })), [
        {
            code: 'COMPILER_RESOLVE_QUERY_REQUIRED',
            path: '$.entities.resolveQuery',
            subjectId: 'northstar.app:entity.item',
        },
    ]);
});
(0, node_test_1.default)('search conformance is derived from lowered supported text storage in both directions', () => {
    const definition = (0, builder_js_1.composedApplicationDefinition)();
    const compiled = mustCompile(input(definition));
    const storage = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const queries = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.queryCatalog).queries;
    const searchByEntity = new Map(queries
        .filter((query) => query.queryType === 'search')
        .map((query) => [query.sourceEntityId, query]));
    for (const entity of storage.entities) {
        const capableColumns = entity.columns.filter((column) => (column.fieldContract.fieldKind === 'textFieldType' ||
            column.fieldContract.fieldKind === 'enumFieldType') &&
            /^(?:text|character varying|varchar)/u.test(column.postgresqlType));
        const search = searchByEntity.get(entity.entityId);
        strict_1.default.equal(search !== undefined, capableColumns.length > 0, `${entity.entityId} search presence must match lowered capability`);
        if (!search)
            continue;
        const selected = new Set(search.selections.map((selection) => selection.fieldId));
        strict_1.default.ok(capableColumns.some((column) => selected.has(column.canonicalFieldId) &&
            column.searchMapping === 'normalizedTextIndex'), `${search.queryId} must select a usable normalized-text index`);
    }
    strict_1.default.equal(searchByEntity.has('northstar.app:entity.inventory_period_lock'), false);
    const unusable = structuredClone(definition);
    const transactionLineUnit = unusable.fields.find((field) => field.fieldId ===
        'northstar.app:field.inventory_transaction_line_unit_id');
    strict_1.default.ok(transactionLineUnit);
    transactionLineUnit.searchable = false;
    const unusableResult = (0, index_js_2.compileApplication)(input(unusable));
    strict_1.default.equal(unusableResult.status, 'failed');
    strict_1.default.deepEqual(unusableResult.diagnostics.map((diagnostic) => ({
        code: diagnostic.code,
        path: diagnostic.path,
        subjectId: diagnostic.subjectId,
    })), [
        {
            code: 'COMPILER_SEARCH_SELECTION_STORAGE_UNUSABLE',
            path: '$.queries.selections',
            subjectId: 'northstar.app:query.inventory_transaction_line_search',
        },
    ]);
    const missing = structuredClone(definition);
    missing.queries = missing.queries.filter((query) => query.queryId !== 'northstar.app:query.item_search');
    const missingResult = (0, index_js_2.compileApplication)(input(missing));
    strict_1.default.equal(missingResult.status, 'failed');
    strict_1.default.deepEqual(missingResult.diagnostics.map((diagnostic) => ({
        code: diagnostic.code,
        path: diagnostic.path,
        subjectId: diagnostic.subjectId,
    })), [
        {
            code: 'COMPILER_SEARCH_QUERY_REQUIRED',
            path: '$.entities.searchQuery',
            subjectId: 'northstar.app:entity.item',
        },
    ]);
    const unsupported = structuredClone(definition);
    const periodGet = unsupported.queries.find((query) => query.queryId === 'northstar.app:query.inventory_period_lock_get');
    strict_1.default.ok(periodGet);
    const periodSearch = structuredClone(periodGet);
    periodSearch.queryId = 'northstar.app:query.inventory_period_lock_search';
    periodSearch.queryType = 'search';
    for (const [index, selection] of periodSearch.selections.entries()) {
        selection.selectionId = `northstar.app:selection.inventory_period_lock_search_${String(index + 1)}`;
    }
    unsupported.queries.push(periodSearch);
    const unsupportedResult = (0, index_js_2.compileApplication)(input(unsupported));
    strict_1.default.equal(unsupportedResult.status, 'failed');
    strict_1.default.deepEqual(unsupportedResult.diagnostics.map((diagnostic) => ({
        code: diagnostic.code,
        path: diagnostic.path,
        subjectId: diagnostic.subjectId,
    })), [
        {
            code: 'COMPILER_SEARCH_QUERY_STORAGE_UNSUPPORTED',
            path: '$.queries.queryType',
            subjectId: 'northstar.app:query.inventory_period_lock_search',
        },
    ]);
});
(0, node_test_1.default)('storage-target payload versions expose the pinned v1/v2/v3 split in release artifacts', () => {
    const entityOwnedDefinition = (0, definition_js_1.inventoryModuleDefinition)();
    const entityOwned = mustCompile(input(entityOwnedDefinition));
    const entityOwnedStorage = projectionPayload(entityOwned, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const entityOwnedReference = projectionReference(entityOwned, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const entityOwnedManifest = projectionManifest(entityOwned, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.equal(entityOwnedStorage.schemaVersion, 'northstar.storage-target-payload/v3');
    strict_1.default.equal(entityOwnedReference.payloadSchemaVersion, entityOwnedStorage.schemaVersion);
    strict_1.default.equal(entityOwnedManifest.payloadSchemaVersion, entityOwnedStorage.schemaVersion);
    const entityOwnedNext = mustCompile(input(entityOwnedDefinition, (0, index_js_2.expectedActiveReleaseFrom)(entityOwned)));
    const entityOwnedTransition = projectionPayload(entityOwnedNext, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    strict_1.default.equal(entityOwnedTransition.schemaVersion, index_js_2.STORAGE_TRANSITION_ENVELOPE_VERSION);
    strict_1.default.deepEqual(entityOwnedTransition.elements, []);
    const tenantShared = mustCompile(input(definitionWithFamilies('party', 'party_role')));
    const tenantSharedStorage = projectionPayload(tenantShared, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const tenantSharedReference = projectionReference(tenantShared, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const tenantSharedManifest = projectionManifest(tenantShared, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.equal(tenantSharedStorage.schemaVersion, 'northstar.storage-target-payload/v1');
    strict_1.default.equal(tenantSharedReference.payloadSchemaVersion, tenantSharedStorage.schemaVersion);
    strict_1.default.equal(tenantSharedManifest.payloadSchemaVersion, tenantSharedStorage.schemaVersion);
});
(0, node_test_1.default)('entity-owned table creation depends on a new legal-entity master regardless of target order', () => {
    const packageRevision = (0, index_js_1.normalizeApplicationPackage)((0, definition_js_1.inventoryModuleDefinition)());
    const candidate = (0, index_js_2.lowerStorageTargetV1)(packageRevision);
    candidate.entities = candidate.entities.toSorted((left, right) => Number(left.legalEntityMaster !== undefined) -
        Number(right.legalEntityMaster !== undefined));
    const previous = structuredClone(candidate);
    previous.entities = [];
    previous.relations = [];
    previous.physicalMapping.records = [];
    const transition = (0, index_js_2.buildStorageTransitionEnvelope)(packageRevision, previous, candidate, transitionBinding());
    strict_1.default.equal('diagnostic' in transition, false);
    if ('diagnostic' in transition)
        return;
    const master = candidate.entities.find((entity) => entity.legalEntityMaster !== undefined);
    strict_1.default.ok(master);
    const masterTable = transition.elements.find((element) => element.kind === 'createTable' && element.subjectId === master.entityId);
    strict_1.default.ok(masterTable);
    for (const entity of candidate.entities.filter((candidateEntity) => candidateEntity.legalEntity !== undefined)) {
        const table = transition.elements.find((element) => element.kind === 'createTable' && element.subjectId === entity.entityId);
        strict_1.default.ok(table);
        strict_1.default.ok(table.declaredDependencyIds.includes(masterTable.elementId), `${entity.entityId} must depend on ${master.entityId}`);
    }
});
(0, node_test_1.default)('ratified storage targets evolve additively with relation-index elements', () => {
    const packageRevision = (0, index_js_1.normalizeApplicationPackage)((0, definitions_js_1.ordinaryModuleV1)());
    const candidate = (0, index_js_2.lowerStorageTargetV1)(packageRevision);
    const previous = structuredClone(candidate);
    for (const entity of previous.entities) {
        entity.indexes = entity.indexes.filter((index) => index.indexKind !== 'relation');
    }
    const transition = (0, index_js_2.buildStorageTransitionEnvelope)(packageRevision, previous, candidate, transitionBinding());
    strict_1.default.equal('diagnostic' in transition, false);
    if ('diagnostic' in transition)
        return;
    const expectedNames = candidate.entities
        .flatMap((entity) => entity.indexes)
        .filter((index) => index.indexKind === 'relation')
        .map((index) => index.physicalName)
        .sort();
    const additions = transition.elements.filter((element) => element.kind === 'createIndex');
    strict_1.default.deepEqual(additions.map((element) => element.physicalObjectName).sort(), expectedNames);
    strict_1.default.ok(additions.every((element) => element.classification.preparationValidity === 'deferredOnlineFamily' &&
        element.classification.operationalRisk === 'onlineStrategyRequired'));
});
(0, node_test_1.default)('folded access covers advisory resolve keys and defers populated-table rewrites', () => {
    const authored = (0, definitions_js_1.ordinaryModuleV1)();
    const advisoryField = authored.fields.find((field) => field.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentName);
    strict_1.default.ok(advisoryField);
    advisoryField.searchable = false;
    const packageRevision = (0, index_js_1.normalizeApplicationPackage)(authored);
    const candidate = (0, index_js_2.lowerStorageTargetV1)(packageRevision);
    const entity = candidate.entities.find((entry) => entry.entityId === definitions_js_1.FIXTURE_IDS.entityIds.parent);
    strict_1.default.ok(entity);
    const foldedColumn = entity.foldedColumns.find((column) => column.canonicalFieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentName);
    strict_1.default.ok(foldedColumn);
    const foldedIndex = entity.indexes.find((index) => index.indexKind === 'foldedAccess' &&
        index.columnNames.includes(foldedColumn.physicalName));
    strict_1.default.ok(foldedIndex);
    const previous = structuredClone(candidate);
    for (const previousEntity of previous.entities) {
        previousEntity.foldedColumns = [];
        previousEntity.indexes = previousEntity.indexes.filter((index) => index.indexKind !== 'foldedAccess');
    }
    const transition = (0, index_js_2.buildStorageTransitionEnvelope)(packageRevision, previous, candidate, transitionBinding());
    strict_1.default.equal('diagnostic' in transition, false);
    if ('diagnostic' in transition)
        return;
    const addFoldedColumn = transition.elements.find((element) => element.kind === 'addColumn' &&
        element.physicalObjectName === foldedColumn.physicalName);
    strict_1.default.ok(addFoldedColumn);
    strict_1.default.deepEqual(addFoldedColumn.classification, {
        dataEffect: 'rowMutation',
        operationalRisk: 'onlineStrategyRequired',
        preparationValidity: 'deferredOnlineFamily',
        semanticEffect: 'additive',
    });
    strict_1.default.equal(addFoldedColumn.coexistence.admission, 'deferred');
    strict_1.default.equal(addFoldedColumn.coexistenceImpact, 'requiresReadFallback');
    const addFoldedIndex = transition.elements.find((element) => element.kind === 'createIndex' &&
        element.physicalObjectName === foldedIndex.physicalName);
    strict_1.default.ok(addFoldedIndex);
    strict_1.default.deepEqual(addFoldedIndex.declaredDependencyIds, [
        addFoldedColumn.elementId,
    ]);
    strict_1.default.equal(addFoldedIndex.classification.preparationValidity, 'deferredOnlineFamily');
});
(0, node_test_1.default)('search-only fields receive stored folds and prefix indexes', () => {
    const authored = (0, definitions_js_1.ordinaryModuleV2)();
    const searchOnlyField = authored.fields.find((field) => field.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes);
    strict_1.default.ok(searchOnlyField);
    searchOnlyField.searchable = true;
    const storage = (0, index_js_2.lowerStorageTargetV1)((0, index_js_1.normalizeApplicationPackage)(authored));
    const entity = storage.entities.find((entry) => entry.entityId === definitions_js_1.FIXTURE_IDS.entityIds.parent);
    strict_1.default.ok(entity);
    const foldedColumn = entity.foldedColumns.find((column) => column.canonicalFieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes);
    strict_1.default.ok(foldedColumn);
    strict_1.default.equal(entity.indexes.some((index) => index.indexKind === 'foldedAccess' &&
        index.columnNames.includes(foldedColumn.physicalName)), true);
});
(0, node_test_1.default)('physical mapping validation rejects collisions, incompatible reuse, and overlength names stably', () => {
    const base = {
        canonicalId: 'northstar.fixture:field.a',
        mappingVersion: index_js_2.PHYSICAL_MAPPING_VERSION,
        objectKind: 'column',
        physicalName: `nsm_c_${'a'.repeat(52)}`,
        shapeFingerprint: '1'.repeat(64),
        storageDomain: 'managedModule',
    };
    const collisions = (0, index_js_2.validatePhysicalMappingRecords)([
        base,
        { ...base, canonicalId: 'northstar.fixture:field.b' },
    ]);
    strict_1.default.deepEqual(collisions.map(({ code, subjectId }) => ({ code, subjectId })), [
        {
            code: 'COMPILER_PHYSICAL_NAME_COLLISION',
            subjectId: 'northstar.fixture:field.b',
        },
    ]);
    const reuse = (0, index_js_2.validatePhysicalMappingRecords)([
        base,
        { ...base, shapeFingerprint: '2'.repeat(64) },
    ]);
    strict_1.default.deepEqual(reuse.map((entry) => entry.code), ['COMPILER_PHYSICAL_NAME_REUSE_INCOMPATIBLE']);
    const overlength = (0, index_js_2.validatePhysicalMappingRecords)([
        { ...base, physicalName: 'x'.repeat(64) },
    ]);
    strict_1.default.deepEqual(overlength.map((entry) => entry.code), ['COMPILER_PHYSICAL_NAME_TOO_LONG']);
});
(0, node_test_1.default)('A2/A4 classification axes and compatibility carve-outs are exact', () => {
    strict_1.default.deepEqual((0, index_js_2.classifyStorageTransitionElement)('createTable', 'samePlan'), {
        classification: {
            dataEffect: 'catalogOnly',
            operationalRisk: 'boundedCatalogLock',
            preparationValidity: 'preApprovalInert',
            semanticEffect: 'additive',
        },
        coexistence: index_js_2.STORAGE_COMPATIBILITY_MATRIX.createTable,
        coexistenceImpact: 'none',
    });
    strict_1.default.deepEqual((0, index_js_2.classifyStorageTransitionElement)('createIndex', 'samePlan'), {
        classification: {
            dataEffect: 'catalogOnly',
            operationalRisk: 'none',
            preparationValidity: 'preApprovalInert',
            semanticEffect: 'none',
        },
        coexistence: {
            ...index_js_2.STORAGE_COMPATIBILITY_MATRIX.createIndex,
            admission: 'additive',
            oldRead: 'notApplicable',
            oldWrite: 'notApplicable',
        },
        coexistenceImpact: 'none',
    });
    strict_1.default.deepEqual((0, index_js_2.classifyStorageTransitionElement)('createIndex', 'existing').classification, {
        dataEffect: 'dataScan',
        operationalRisk: 'onlineStrategyRequired',
        preparationValidity: 'deferredOnlineFamily',
        semanticEffect: 'none',
    });
    const notValid = (0, index_js_2.classifyStorageTransitionElement)('addNotValidConstraint', 'existing');
    strict_1.default.equal(notValid.classification.preparationValidity, 'inAttemptOnly');
    strict_1.default.equal(notValid.coexistence.oldWrite, 'mayReject');
    strict_1.default.equal(notValid.coexistence.admission, 'blockingWhileAffectedWritersLive');
    strict_1.default.deepEqual((0, index_js_2.classifyStorageTransitionElement)('validateConstraint', 'existing')
        .classification, {
        dataEffect: 'dataScan',
        operationalRisk: 'longRunning',
        preparationValidity: 'deferredTightening',
        semanticEffect: 'tightening',
    });
    strict_1.default.equal((0, index_js_2.classifyStorageTransitionElement)('duplicateScan', 'existing').classification
        .preparationValidity, 'deferredTightening');
    // Relaxation is the counterpart of `tightenNotNull` and shares none of its
    // axes: no scan, no tightening, and inert before approval because it cannot
    // reject a write. Its `oldRead` is the ruling this packet owns.
    const relax = (0, index_js_2.classifyStorageTransitionElement)('relaxNotNull', 'existing');
    strict_1.default.deepEqual(relax.classification, {
        dataEffect: 'catalogOnly',
        operationalRisk: 'boundedCatalogLock',
        preparationValidity: 'preApprovalInert',
        semanticEffect: 'additive',
    });
    strict_1.default.deepEqual(relax.coexistence, {
        admission: 'additive',
        newRead: 'compatible',
        newWrite: 'compatible',
        oldRead: 'requiresReadFallback',
        oldWrite: 'compatible',
    });
    // `coexistenceImpact` used to read `newRead` alone. `relaxNotNull` is the
    // first kind whose fallback burden falls on the OLD reader, so an impact
    // derived from `newRead` only would publish 'none' beside a cell that says a
    // live reader needs a fallback -- the element's own summary contradicting its
    // own matrix row.
    strict_1.default.equal(relax.coexistenceImpact, 'requiresReadFallback');
    strict_1.default.equal((0, index_js_2.classifyStorageTransitionElement)('relaxNotNull', 'samePlan')
        .coexistenceImpact, 'requiresReadFallback');
    // ... and the wider derivation is inert for every kind that existed before
    // it, because no other cell carries `oldRead: 'requiresReadFallback'`.
    for (const [kind, cell] of Object.entries(index_js_2.STORAGE_COMPATIBILITY_MATRIX)) {
        if (kind === 'relaxNotNull' || kind === 'widenEnumDomain')
            continue;
        strict_1.default.notEqual(cell.oldRead, 'requiresReadFallback');
    }
});
(0, node_test_1.default)('new-in-plan entities create required NOT NULL storage with coexistence impact none', () => {
    const empty = (0, definitions_js_1.ordinaryModuleV1)();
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
        empty[family] = [];
    }
    const base = mustCompile(input(empty));
    const candidate = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)(), (0, index_js_2.expectedActiveReleaseFrom)(base)));
    const transition = projectionPayload(candidate, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    const tableElements = transition.elements.filter((element) => element.kind === 'createTable');
    strict_1.default.equal(tableElements.length, 2);
    strict_1.default.ok(tableElements.every((element) => element.coexistenceImpact === 'none' &&
        element.classification.preparationValidity === 'preApprovalInert'));
    const storage = projectionPayload(candidate, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.ok(storage.entities
        .flatMap((entity) => entity.columns)
        .filter((column) => column.defaultSemantics === 'none')
        .every((column) => column.nullable === false && column.coexistenceImpact === 'none'));
});
(0, node_test_1.default)('required fields added to existing tables stay nullable until deferred tightening', () => {
    const first = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    const candidate = (0, definitions_js_1.ordinaryModuleV2)();
    const added = candidate.fields.find((field) => field.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes);
    added.presence = 'required';
    added.defaultSemantics = 'coalesceAtRead';
    added.defaultValue = {
        kind: 'textValue',
        schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
        value: '',
    };
    const compiled = mustCompile(input(candidate, (0, index_js_2.expectedActiveReleaseFrom)(first)));
    const storage = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const column = storage.entities
        .flatMap((entity) => entity.columns)
        .find((candidateColumn) => candidateColumn.canonicalFieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes);
    strict_1.default.deepEqual({
        coexistenceImpact: column?.coexistenceImpact,
        defaultSemantics: column?.defaultSemantics,
        nullable: column?.nullable,
        requiredAfterTightening: column?.requiredAfterTightening,
    }, {
        coexistenceImpact: 'requiresReadFallback',
        defaultSemantics: 'coalesceAtRead',
        nullable: true,
        requiredAfterTightening: true,
    });
    const transition = projectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    const addColumn = transition.elements.find((entry) => entry.kind === 'addColumn' &&
        entry.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes);
    const tighten = transition.elements.find((entry) => entry.kind === 'tightenNotNull' &&
        entry.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes);
    strict_1.default.equal(addColumn?.coexistenceImpact, 'requiresReadFallback');
    strict_1.default.equal(addColumn?.classification.preparationValidity, 'preApprovalInert');
    strict_1.default.deepEqual(tighten?.declaredDependencyIds, [addColumn?.elementId]);
    strict_1.default.equal(tighten?.coexistence.oldWrite, 'mayReject');
    strict_1.default.equal(tighten?.coexistence.admission, 'blockingWhileAffectedWritersLive');
    strict_1.default.equal(tighten?.classification.preparationValidity, 'deferredTightening');
    strict_1.default.equal(transition.elements.some((entry) => entry.coexistenceImpact === 'oldWritesMayReject' &&
        entry.coexistence.admission === 'additive'), false);
    const debt = transition.tighteningDebt.find((entry) => entry.elementId === tighten?.elementId);
    strict_1.default.deepEqual(debt?.blockingRootIds, [first.releaseRoot]);
    strict_1.default.equal(debt?.liveRootResolution, 'materializerResolvesActiveAndNonTerminalPreparationUnion');
});
(0, node_test_1.default)('relation mapping fingerprints include nullability and existing physical mutations fail closed', () => {
    const optional = (0, definitions_js_1.ordinaryModuleV1)();
    optional.relations.push(secondaryParentRelation(false));
    const required = (0, definitions_js_1.ordinaryModuleV1)();
    required.relations.push(secondaryParentRelation(true));
    const relationMappingId = `${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_secondary_parent#target-record-id`;
    const optionalMapping = (0, index_js_2.lowerStorageTargetV1)((0, index_js_1.normalizeApplicationPackage)(optional)).physicalMapping.records.find((record) => record.canonicalId === relationMappingId);
    const requiredMapping = (0, index_js_2.lowerStorageTargetV1)((0, index_js_1.normalizeApplicationPackage)(required)).physicalMapping.records.find((record) => record.canonicalId === relationMappingId);
    strict_1.default.ok(optionalMapping);
    strict_1.default.ok(requiredMapping);
    strict_1.default.notEqual(optionalMapping.shapeFingerprint, requiredMapping.shapeFingerprint);
    const packageRevision = (0, index_js_1.normalizeApplicationPackage)((0, definitions_js_1.ordinaryModuleV1)());
    const previous = (0, index_js_2.lowerStorageTargetV1)(packageRevision);
    const relationId = previous.relations[0].relationId;
    // The fixture relation is REQUIRED, so toggling `nullable` here would be a
    // relaxation, which is planned rather than refused from this packet onward.
    // The tightening direction is asserted below and the widening direction in
    // 'a released required relation widens through one relaxNotNull element'.
    strict_1.default.equal(previous.relations[0].relationColumn.nullable, false);
    const mutations = [
        (target) => {
            target.relations.splice(0, 1);
        },
        // Relaxation is admitted only when NOTHING ELSE about the physical shape
        // moves. Each of these carries the widening AND a second change, and each
        // must still fail closed -- otherwise the new element becomes a channel for
        // smuggling an unrelated mutation past the guard.
        (target) => {
            target.relations[0].relationColumn.nullable = true;
            target.relations[0].ownership = 'reference';
        },
        (target) => {
            target.relations[0].relationColumn.nullable = true;
            target.relations[0].targetEntityId = definitions_js_1.FIXTURE_IDS.entityIds.child;
        },
        (target) => {
            target.relations[0].relationColumn.nullable = true;
            target.relations[0].relationColumn.physicalName = `${target.relations[0].relationColumn.physicalName}_changed`;
        },
        (target) => {
            target.relations[0].ownership = 'reference';
        },
        (target) => {
            target.relations[0].targetEntityId = definitions_js_1.FIXTURE_IDS.entityIds.child;
        },
        (target) => {
            target.relations[0].foreignKey.onDelete = 'cascade';
        },
        (target) => {
            target.relations[0].relationColumn.physicalName = `${target.relations[0].relationColumn.physicalName}_changed`;
        },
    ];
    for (const mutate of mutations) {
        const candidate = structuredClone(previous);
        mutate(candidate);
        const result = (0, index_js_2.buildStorageTransitionEnvelope)(packageRevision, previous, candidate, transitionBinding());
        strict_1.default.ok('diagnostic' in result);
        if (!('diagnostic' in result))
            continue;
        strict_1.default.deepEqual({
            code: result.diagnostic.code,
            path: result.diagnostic.path,
            subjectId: result.diagnostic.subjectId,
        }, {
            code: 'COMPILER_STORAGE_RELATION_MUTATION_UNSUPPORTED',
            path: '$.relations',
            subjectId: relationId,
        });
    }
});
(0, node_test_1.default)('a released required relation widens through one relaxNotNull element', () => {
    const requiredDefinition = (0, definitions_js_1.ordinaryModuleV1)();
    requiredDefinition.relations.push(secondaryParentRelation(true));
    const optionalDefinition = (0, definitions_js_1.ordinaryModuleV1)();
    optionalDefinition.relations.push(secondaryParentRelation(false));
    const first = mustCompile(input(requiredDefinition));
    const second = mustCompile(input(optionalDefinition, (0, index_js_2.expectedActiveReleaseFrom)(first)));
    const transition = projectionPayload(second, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    const relationId = `${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_secondary_parent`;
    const physicalObjectName = (0, index_js_2.physicalNameFor)('column', `${relationId}/target-record-id`);
    // ONE element, and it is the whole plan. A widening that also emitted an
    // addColumn or a createIndex would mean the planner had stopped recognising
    // the relation as already-present, which is the failure this element exists
    // to remove.
    strict_1.default.deepEqual(transition.elements.map(({ elementId, ...entry }) => {
        void elementId;
        return entry;
    }), [
        {
            classification: {
                dataEffect: 'catalogOnly',
                operationalRisk: 'boundedCatalogLock',
                preparationValidity: 'preApprovalInert',
                semanticEffect: 'additive',
            },
            coexistence: {
                admission: 'additive',
                newRead: 'compatible',
                newWrite: 'compatible',
                oldRead: 'requiresReadFallback',
                oldWrite: 'compatible',
            },
            coexistenceImpact: 'requiresReadFallback',
            declaredDependencyIds: [],
            fieldId: null,
            kind: 'relaxNotNull',
            physicalObjectName,
            schemaVersion: index_js_2.STORAGE_ELEMENT_CONTRACT_VERSION,
            scope: {
                keyColumns: ['tenant_id', 'environment_id'],
                kind: 'tenantEnvironment',
            },
            storageDomain: 'managedModule',
            storageGeneration: 'dedicatedTyped/v1',
            subjectId: relationId,
        },
    ]);
    // A widening is not a tightening, so it raises no debt and blocks nothing.
    strict_1.default.deepEqual(transition.tighteningDebt, []);
    const target = projectionPayload(second, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const relation = target.relations.find((entry) => entry.relationId === relationId);
    strict_1.default.equal(relation?.relationColumn.nullable, true);
    strict_1.default.equal(relation?.relationColumn.physicalName, physicalObjectName);
});
(0, node_test_1.default)('a widening that also moves archiveBehavior is refused', () => {
    // Round-1 finding F1. `relaxesRelationRequiredness` used to delegate to
    // `sameRelationShape`, whose comparison object is a HAND-MAINTAINED SUBSET
    // that omits `archiveBehavior` as a legacy bridge. The carve-out inherited
    // the omission, so this transition was ADMITTED as a pure widening and the
    // provider then refused the same release at PREPARE with
    // LIVE_SET_SHAPE_CONFLICT -- the compiler emitting what its own materializer
    // rejects.
    const requiredDefinition = (0, definitions_js_1.ordinaryModuleV1)();
    requiredDefinition.relations.push(secondaryParentRelation(true));
    const packageRevision = (0, index_js_1.normalizeApplicationPackage)(requiredDefinition);
    const previous = (0, index_js_2.lowerStorageTargetV1)(packageRevision);
    const relationId = `${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_secondary_parent`;
    const subject = previous.relations.find((entry) => entry.relationId === relationId);
    strict_1.default.equal(subject.relationColumn.nullable, false);
    strict_1.default.equal(subject.archiveBehavior, 'retainReference');
    const candidate = structuredClone(previous);
    const moved = candidate.relations.find((entry) => entry.relationId === relationId);
    moved.relationColumn.nullable = true;
    moved.archiveBehavior = 'restrict';
    const result = (0, index_js_2.buildStorageTransitionEnvelope)(packageRevision, previous, candidate, transitionBinding());
    strict_1.default.ok('diagnostic' in result);
    if (!('diagnostic' in result))
        return;
    strict_1.default.deepEqual({
        code: result.diagnostic.code,
        path: result.diagnostic.path,
        subjectId: result.diagnostic.subjectId,
    }, {
        code: 'COMPILER_STORAGE_RELATION_MUTATION_UNSUPPORTED',
        path: '$.relations',
        subjectId: relationId,
    });
    // ... and the legacy bridge still holds: a previous root that predates the
    // property entirely is compared without it, so the widening is admitted.
    const legacyPrevious = structuredClone(previous);
    delete legacyPrevious.relations.find((entry) => entry.relationId === relationId).archiveBehavior;
    const widenedOnly = structuredClone(previous);
    widenedOnly.relations.find((entry) => entry.relationId === relationId).relationColumn.nullable = true;
    const bridged = (0, index_js_2.buildStorageTransitionEnvelope)(packageRevision, legacyPrevious, widenedOnly, transitionBinding());
    strict_1.default.equal('diagnostic' in bridged, false);
    if ('diagnostic' in bridged)
        return;
    strict_1.default.deepEqual(bridged.elements.map((entry) => ({
        kind: entry.kind,
        subjectId: entry.subjectId,
    })), [{ kind: 'relaxNotNull', subjectId: relationId }]);
});
(0, node_test_1.default)('the renderer allowlist is derived from the element vocabulary and fails closed', () => {
    // Round-1 finding F3. The check named six destructive kinds and admitted
    // everything else, so the four element kinds absent from
    // `StorageRendererStatement` -- backfill, duplicateScan, tightenNotNull and
    // now relaxNotNull -- reached it as values outside its own declared type and
    // fell through. It is an allowlist now, derived from the type-forced matrix.
    const admitted = Object.keys(index_js_2.STORAGE_COMPATIBILITY_MATRIX);
    strict_1.default.equal((0, index_js_2.validateStorageRendererStatements)(admitted.map((kind) => ({ kind }))).length, 0);
    // Every element kind is admitted -- including the four the renderer union
    // does not carry, which is what the provider actually hands it.
    for (const kind of [
        'backfill',
        'duplicateScan',
        'tightenNotNull',
        'relaxNotNull',
    ]) {
        strict_1.default.ok(admitted.includes(kind));
    }
    // Every name the retired six-kind DENYLIST refused is still refused, stated
    // literally rather than left to follow from "not a matrix key". Replacing a
    // denylist with an allowlist is only safe if nothing it used to catch escapes.
    const destructive = [
        'deleteCapableRule',
        'deleteCapableTrigger',
        'dropBusinessObject',
        'onDeleteCascade',
        'removePartition',
        'truncateTable',
    ];
    strict_1.default.deepEqual((0, index_js_2.validateStorageRendererStatements)(destructive.map((kind) => ({ kind }))).map(({ code, subjectId }) => ({ code, subjectId })), destructive.map((kind) => ({
        code: 'COMPILER_DESTRUCTIVE_STORAGE_DDL_UNSUPPORTED',
        subjectId: kind,
    })));
    // An unrecognised kind is REFUSED rather than waved through. This is the
    // fail-closed claim, and it is the assertion the manifest's mutation must
    // kill -- the round-2 review found the first version killing the admission
    // assertion above instead, which proves the opposite property.
    const unknown = (0, index_js_2.validateStorageRendererStatements)([
        { kind: 'createTable' },
        {
            kind: 'someFutureUnclassifiedStatement',
        },
    ]);
    strict_1.default.deepEqual(unknown.map(({ code, subjectId }) => ({ code, subjectId })), [
        {
            code: 'COMPILER_DESTRUCTIVE_STORAGE_DDL_UNSUPPORTED',
            subjectId: 'someFutureUnclassifiedStatement',
        },
    ]);
});
(0, node_test_1.default)('relaxation is one-way: re-tightening a released relation is refused', () => {
    const optionalDefinition = (0, definitions_js_1.ordinaryModuleV1)();
    optionalDefinition.relations.push(secondaryParentRelation(false));
    const requiredDefinition = (0, definitions_js_1.ordinaryModuleV1)();
    requiredDefinition.relations.push(secondaryParentRelation(true));
    const packageRevision = (0, index_js_1.normalizeApplicationPackage)(requiredDefinition);
    const previous = (0, index_js_2.lowerStorageTargetV1)((0, index_js_1.normalizeApplicationPackage)(optionalDefinition));
    const candidate = (0, index_js_2.lowerStorageTargetV1)(packageRevision);
    const relationId = `${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_secondary_parent`;
    strict_1.default.equal(previous.relations.find((entry) => entry.relationId === relationId)
        ?.relationColumn.nullable, true);
    strict_1.default.equal(candidate.relations.find((entry) => entry.relationId === relationId)
        ?.relationColumn.nullable, false);
    const result = (0, index_js_2.buildStorageTransitionEnvelope)(packageRevision, previous, candidate, transitionBinding());
    // The round trip is REFUSED, not planned. `tightenNotNull` is only ever
    // emitted in this planner for a column created inside the same transition,
    // with an optional backfill ahead of it, so it carries no admissibility story
    // for rows a live release already wrote as NULL under the optional relation.
    // Routing a re-tightening through it would plan a `SET NOT NULL` scan against
    // exactly the rows the relaxation made legal. Re-tightening therefore needs
    // machinery this element does not supply, and until it exists the diagnostic
    // is the honest answer.
    strict_1.default.ok('diagnostic' in result);
    if (!('diagnostic' in result))
        return;
    strict_1.default.deepEqual({
        code: result.diagnostic.code,
        path: result.diagnostic.path,
        subjectId: result.diagnostic.subjectId,
    }, {
        code: 'COMPILER_STORAGE_RELATION_MUTATION_UNSUPPORTED',
        path: '$.relations',
        subjectId: relationId,
    });
});
// BILLING-BINDINGS-1B (S22): a released required FIELD relaxes to optional
// through the same `relaxNotNull` element a relation uses. `DROP NOT NULL`
// rewrites no row, so every value already stored is kept; nothing else about
// the column may move in the same transition.
function relaxableNameDefinition(presence) {
    const definition = (0, definitions_js_1.ordinaryModuleV1)();
    const name = definition.fields.find((field) => field.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentName);
    name.presence = presence;
    return definition;
}
(0, node_test_1.default)('a released required field widens through one relaxNotNull element', () => {
    const first = mustCompile(input(relaxableNameDefinition('required')));
    const second = mustCompile(input(relaxableNameDefinition('optional'), (0, index_js_2.expectedActiveReleaseFrom)(first)));
    const transition = projectionPayload(second, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    const fieldId = definitions_js_1.FIXTURE_IDS.fieldIds.parentName;
    const physicalObjectName = (0, index_js_2.physicalNameFor)('column', fieldId);
    strict_1.default.deepEqual(transition.elements.map(({ elementId, ...entry }) => {
        void elementId;
        return entry;
    }), [
        {
            classification: {
                dataEffect: 'catalogOnly',
                operationalRisk: 'boundedCatalogLock',
                preparationValidity: 'preApprovalInert',
                semanticEffect: 'additive',
            },
            coexistence: {
                admission: 'additive',
                newRead: 'compatible',
                newWrite: 'compatible',
                oldRead: 'requiresReadFallback',
                oldWrite: 'compatible',
            },
            coexistenceImpact: 'requiresReadFallback',
            declaredDependencyIds: [],
            fieldId,
            kind: 'relaxNotNull',
            physicalObjectName,
            schemaVersion: index_js_2.STORAGE_ELEMENT_CONTRACT_VERSION,
            scope: {
                keyColumns: ['tenant_id', 'environment_id'],
                kind: 'tenantEnvironment',
            },
            storageDomain: 'managedModule',
            storageGeneration: 'dedicatedTyped/v1',
            subjectId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
        },
    ]);
    strict_1.default.deepEqual(transition.tighteningDebt, []);
    const column = projectionPayload(second, index_js_2.PROJECTION_FAMILY_IDS.storageTarget)
        .entities.flatMap((entity) => entity.columns)
        .find((entry) => entry.canonicalFieldId === fieldId);
    strict_1.default.equal(column?.nullable, true);
    strict_1.default.equal(column?.fieldContract.required, false);
});
(0, node_test_1.default)('a field relaxation that also moves anything else about the column is refused', () => {
    const previousRevision = (0, index_js_1.normalizeApplicationPackage)(relaxableNameDefinition('required'));
    const previous = (0, index_js_2.lowerStorageTargetV1)(previousRevision);
    const fieldId = definitions_js_1.FIXTURE_IDS.fieldIds.parentName;
    const changes = [
        (field) => {
            field.fieldType = {
                ...field.fieldType,
                maximumLength: 300,
            };
        },
        (field) => {
            field.collation = 'binary';
        },
        (field) => {
            field.searchable = false;
        },
        (field) => {
            field.defaultSemantics = 'nullable';
        },
    ];
    for (const change of changes) {
        const definition = relaxableNameDefinition('optional');
        change(definition.fields.find((field) => field.fieldId === fieldId));
        const packageRevision = (0, index_js_1.normalizeApplicationPackage)(definition);
        const result = (0, index_js_2.buildStorageTransitionEnvelope)(packageRevision, previous, (0, index_js_2.lowerStorageTargetV1)(packageRevision), transitionBinding());
        strict_1.default.ok('diagnostic' in result, JSON.stringify(change.toString()));
        if (!('diagnostic' in result))
            continue;
        strict_1.default.equal(result.diagnostic.subjectId, fieldId);
        strict_1.default.match(result.diagnostic.code, /^COMPILER_STORAGE_/u);
    }
});
(0, node_test_1.default)('a field relaxation that also relabels an option, or relaxes a business key, is refused', () => {
    // Each change below is invisible to the lowered column and visible only to
    // the fingerprint (an option label), or excluded by name (a business key).
    const relaxed = (fieldId, change) => {
        const definition = (0, definitions_js_1.ordinaryModuleV1)();
        const field = definition.fields.find((entry) => entry.fieldId === fieldId);
        field.presence = 'optional';
        change(field);
        return definition;
    };
    const previousRevision = (0, index_js_1.normalizeApplicationPackage)((0, definitions_js_1.ordinaryModuleV1)());
    const previous = (0, index_js_2.lowerStorageTargetV1)(previousRevision);
    for (const [fieldId, change] of [
        [
            definitions_js_1.FIXTURE_IDS.fieldIds.childRole,
            (field) => {
                const type = field.fieldType;
                type.options[0].label = 'Proprietor';
            },
        ],
        [definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber, () => undefined],
    ]) {
        const packageRevision = (0, index_js_1.normalizeApplicationPackage)(relaxed(fieldId, change));
        const result = (0, index_js_2.buildStorageTransitionEnvelope)(packageRevision, previous, (0, index_js_2.lowerStorageTargetV1)(packageRevision), transitionBinding());
        strict_1.default.ok('diagnostic' in result, `${fieldId} relaxation was planned`);
        if (!('diagnostic' in result))
            continue;
        strict_1.default.deepEqual([result.diagnostic.code, result.diagnostic.subjectId], ['COMPILER_STORAGE_RETYPE_UNSUPPORTED', fieldId]);
    }
});
(0, node_test_1.default)('field relaxation is one-way: re-tightening a released field is refused', () => {
    const packageRevision = (0, index_js_1.normalizeApplicationPackage)(relaxableNameDefinition('required'));
    const previous = (0, index_js_2.lowerStorageTargetV1)((0, index_js_1.normalizeApplicationPackage)(relaxableNameDefinition('optional')));
    const result = (0, index_js_2.buildStorageTransitionEnvelope)(packageRevision, previous, (0, index_js_2.lowerStorageTargetV1)(packageRevision), transitionBinding());
    strict_1.default.ok('diagnostic' in result);
    if (!('diagnostic' in result))
        return;
    strict_1.default.deepEqual([result.diagnostic.code, result.diagnostic.subjectId], ['COMPILER_STORAGE_RETYPE_UNSUPPORTED', definitions_js_1.FIXTURE_IDS.fieldIds.parentName]);
});
(0, node_test_1.default)('a field-origin relation column is never widened from the relation side', () => {
    const packageRevision = (0, index_js_1.normalizeApplicationPackage)((0, definition_js_1.inventoryModuleDefinition)());
    const previous = (0, index_js_2.lowerStorageTargetV1)(packageRevision);
    const fieldOrigin = previous.relations.filter((relation) => relation.relationColumn.origin === 'field' &&
        !relation.relationColumn.nullable);
    // The inventory module is the only definition in the tree that lowers
    // field-origin relations, so an empty set here means the exclusion below is
    // being asserted against nothing.
    strict_1.default.ok(fieldOrigin.length > 0);
    for (const subject of fieldOrigin) {
        const candidate = structuredClone(previous);
        candidate.relations.find((relation) => relation.relationId === subject.relationId).relationColumn.nullable = true;
        const result = (0, index_js_2.buildStorageTransitionEnvelope)(packageRevision, previous, candidate, transitionBinding());
        // Their physical column is an ordinary entity column, whose NOT NULL comes
        // from `entity.columns` and is what `createManagedTable` renders on a fresh
        // install. Widening from the relation side would drop the constraint for a
        // migrating tenant while a fresh install of the same release still creates
        // it NOT NULL: one release, two physical shapes.
        strict_1.default.ok('diagnostic' in result);
        if (!('diagnostic' in result))
            continue;
        strict_1.default.equal(result.diagnostic.code, 'COMPILER_STORAGE_RELATION_MUTATION_UNSUPPORTED');
        strict_1.default.equal(result.diagnostic.subjectId, subject.relationId);
    }
});
(0, node_test_1.default)('the PR-2 metadata bridge adds enum checks without retyping persisted columns', () => {
    const packageRevision = (0, index_js_1.normalizeApplicationPackage)((0, definitions_js_1.ordinaryModuleV1)());
    const current = (0, index_js_2.lowerStorageTargetV1)(packageRevision);
    const previous = structuredClone(current);
    for (const entity of previous.entities) {
        delete entity.checkConstraints;
        for (const column of entity.columns) {
            delete column.fieldContract;
        }
    }
    for (const relation of previous.relations) {
        delete relation.archiveBehavior;
    }
    const candidate = (0, index_js_2.lowerStorageTargetV1)(packageRevision, previous);
    const result = (0, index_js_2.buildStorageTransitionEnvelope)(packageRevision, previous, candidate, transitionBinding());
    strict_1.default.equal('diagnostic' in result, false);
    if ('diagnostic' in result)
        return;
    strict_1.default.deepEqual(result.elements.map((element) => ({
        fieldId: element.fieldId,
        kind: element.kind,
        subjectId: element.subjectId,
    })), [
        {
            fieldId: definitions_js_1.FIXTURE_IDS.fieldIds.childRole,
            kind: 'addNotValidConstraint',
            subjectId: definitions_js_1.FIXTURE_IDS.entityIds.child,
        },
    ]);
});
(0, node_test_1.default)('the compatibility matrix is closed and old-writes-may-reject is never additive', () => {
    strict_1.default.deepEqual(Object.keys(index_js_2.STORAGE_COMPATIBILITY_MATRIX).sort(), [
        'addAbiFunctionCheck',
        'addColumn',
        'addForeignKey',
        'addNotValidConstraint',
        'backfill',
        'createCompanionTable',
        'createIndex',
        'createPartition',
        'createRejectMutationTrigger',
        'createTable',
        'duplicateScan',
        'relaxNotNull',
        'tightenNotNull',
        'validateConstraint',
        'widenEnumDomain',
    ]);
    for (const cell of Object.values(index_js_2.STORAGE_COMPATIBILITY_MATRIX)) {
        if (cell.oldWrite === 'mayReject') {
            strict_1.default.equal(cell.admission, 'blockingWhileAffectedWritersLive');
        }
    }
});
(0, node_test_1.default)('backfill completeness cannot become load-bearing', () => {
    const first = mustCompile(input((0, definitions_js_1.ordinaryModuleV1)()));
    const admissible = (0, definitions_js_1.ordinaryModuleV2)();
    const admissibleField = admissible.fields.find((field) => field.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes);
    admissibleField.defaultSemantics = 'coalesceAtRead';
    admissibleField.defaultValue = {
        kind: 'textValue',
        schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
        value: '',
    };
    admissibleField.storageEvolution = {
        kind: 'backfillEvolution',
        residualReadSemantics: 'coalesceAtRead',
        schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
    };
    const admissibleResult = mustCompile(input(admissible, (0, index_js_2.expectedActiveReleaseFrom)(first)));
    const admissibleTransition = projectionPayload(admissibleResult, index_js_2.PROJECTION_FAMILY_IDS.storageTransition);
    const backfill = admissibleTransition.elements.find((element) => element.kind === 'backfill');
    const column = admissibleTransition.elements.find((element) => element.kind === 'addColumn' &&
        element.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes);
    strict_1.default.deepEqual(backfill?.declaredDependencyIds, [column?.elementId]);
    strict_1.default.equal(backfill?.classification.preparationValidity, 'inAttemptOnly');
    const candidate = (0, definitions_js_1.ordinaryModuleV2)();
    const added = candidate.fields.find((field) => field.fieldId === definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes);
    added.storageEvolution = {
        kind: 'backfillEvolution',
        residualReadSemantics: 'requiresCompleteness',
        schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
    };
    const result = (0, index_js_2.compileApplication)(input(candidate, (0, index_js_2.expectedActiveReleaseFrom)(first)));
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.deepEqual(result.diagnostics.map(({ code, path, subjectId }) => ({
        code,
        path,
        subjectId,
    })), [
        {
            code: 'COMPILER_BACKFILL_INADMISSIBLE',
            path: '$.fields.storageEvolution.residualReadSemantics',
            subjectId: definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes,
        },
    ]);
});
(0, node_test_1.default)('destructive renderer statements fail the compiler-owned allowlist', () => {
    const diagnostics = (0, index_js_2.validateStorageRendererStatements)([
        { kind: 'createTable' },
        { kind: 'onDeleteCascade' },
        { kind: 'deleteCapableTrigger' },
        { kind: 'deleteCapableRule' },
        { kind: 'truncateTable' },
        { kind: 'removePartition' },
        { kind: 'dropBusinessObject' },
    ]);
    strict_1.default.deepEqual(diagnostics.map(({ code, subjectId }) => ({ code, subjectId })), [
        ['onDeleteCascade', 1],
        ['deleteCapableTrigger', 2],
        ['deleteCapableRule', 3],
        ['truncateTable', 4],
        ['removePartition', 5],
        ['dropBusinessObject', 6],
    ].map(([subjectId]) => ({
        code: 'COMPILER_DESTRUCTIVE_STORAGE_DDL_UNSUPPORTED',
        subjectId,
    })));
});
function input(definition, expectedActiveRelease = null) {
    const normalized = (0, index_js_1.normalizeApplicationPackage)(definition);
    return {
        dependencies: [],
        expectedActiveRelease,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)(normalized)),
        // Version-from-artifact: the profile follows the definition's own declared
        // version, never a pinned constant. Supported profiles differ only in these
        // two fields, so this reconstructs exactly the supported profile for it.
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    };
}
function mustCompile(compilerInput, projectionSchedule = 'canonical') {
    const result = (0, index_js_2.compileApplication)(compilerInput, { projectionSchedule });
    if (result.status !== 'compiled')
        throw new Error(JSON.stringify(result.diagnostics));
    return result;
}
function projectionPayload(compiled, familyId) {
    const manifest = projectionManifest(compiled, familyId);
    const chunk = compiled.bundle.artifacts.find((entry) => entry.contentHash === manifest.chunks[0]?.contentHash);
    return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes));
}
function projectionReference(compiled, familyId) {
    return compiled.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId);
}
function projectionManifest(compiled, familyId) {
    const reference = projectionReference(compiled, familyId);
    const manifestArtifact = compiled.bundle.artifacts.find((entry) => entry.contentHash === reference.artifactRoot);
    return JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
}
function structuralTransition(transition) {
    return {
        backfillAdmissibilityVersion: transition.backfillAdmissibilityVersion,
        compatibilityMatrixVersion: transition.compatibilityMatrixVersion,
        elements: transition.elements.map(({ elementId, ...entry }) => {
            void elementId;
            return entry;
        }),
        kind: transition.kind,
        rendererPolicyVersion: transition.rendererPolicyVersion,
        schemaVersion: transition.schemaVersion,
        tighteningDebt: transition.tighteningDebt,
        totalOrdering: transition.totalOrdering,
    };
}
function secondaryParentRelation(required) {
    return {
        archiveBehavior: 'retainReference',
        cardinality: 'manyToOne',
        foreignKeyActions: {
            onDelete: 'restrict',
            onUpdate: 'restrict',
            schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
        },
        joinEligibility: 'query',
        kind: 'relationDefinition',
        orderKey: 20,
        ownership: 'reference',
        relationId: `${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_secondary_parent`,
        required,
        schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
        sourceEntity: {
            kind: 'entityReference',
            schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
            targetId: definitions_js_1.FIXTURE_IDS.entityIds.child,
        },
        targetEntity: {
            kind: 'entityReference',
            schemaVersion: definitions_js_1.FIXTURE_LANGUAGE_VERSION,
            targetId: definitions_js_1.FIXTURE_IDS.entityIds.parent,
        },
    };
}
function definitionWithParentFamily(familyId) {
    return replaceExactString((0, definitions_js_1.ordinaryModuleV2)(), definitions_js_1.FIXTURE_IDS.entityIds.parent, `${definitions_js_1.FIXTURE_IDS.namespace}:entity.${familyId}`);
}
function definitionWithFamilies(parentFamilyId, childFamilyId) {
    return replaceExactString(replaceExactString((0, definitions_js_1.ordinaryModuleV2)(), definitions_js_1.FIXTURE_IDS.entityIds.parent, `${definitions_js_1.FIXTURE_IDS.namespace}:entity.${parentFamilyId}`), definitions_js_1.FIXTURE_IDS.entityIds.child, `${definitions_js_1.FIXTURE_IDS.namespace}:entity.${childFamilyId}`);
}
function replaceExactString(value, from, to) {
    if (value === from)
        return to;
    if (Array.isArray(value)) {
        return value.map((entry) => replaceExactString(entry, from, to));
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
            key,
            replaceExactString(entry, from, to),
        ]));
    }
    return value;
}
function transitionBinding() {
    return {
        fromNormalizedDefinitionDigest: '0'.repeat(64),
        fromReleaseRoot: '1'.repeat(64),
        fromStorageTargetArtifactRoot: '2'.repeat(64),
        fromStorageTargetSemanticDigest: '3'.repeat(64),
        toNormalizedDefinitionDigest: '4'.repeat(64),
        toStorageTargetArtifactRoot: '5'.repeat(64),
        toStorageTargetSemanticDigest: '6'.repeat(64),
    };
}
function permute(values, seed) {
    const result = [...values];
    let state = seed >>> 0;
    for (let index = result.length - 1; index > 0; index -= 1) {
        state = (state * 1_664_525 + 1_013_904_223) >>> 0;
        const target = state % (index + 1);
        [result[index], result[target]] = [result[target], result[index]];
    }
    return result;
}
