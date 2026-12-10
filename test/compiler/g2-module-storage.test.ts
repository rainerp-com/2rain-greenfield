import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  CanonicalModelError,
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  DEFAULT_COMPILER_LIMITS,
  MODULE_COMPILER_PROFILE,
  MODULE_RLS_GRANT_TEMPLATE,
  PHYSICAL_MAPPING_VERSION,
  POSTGRESQL_FIELD_TYPE_TABLE,
  PROJECTION_FAMILY_IDS,
  STORAGE_COMPATIBILITY_MATRIX,
  STORAGE_ELEMENT_CONTRACT_VERSION,
  STORAGE_TRANSITION_ENVELOPE_VERSION,
  buildStorageTransitionEnvelope,
  classifyStorageTransitionElement,
  compileApplication,
  diffCompiledReleases,
  expectedActiveReleaseFrom,
  lowerStorageTargetV1,
  physicalNameFor,
  validatePhysicalMappingRecords,
  validateStorageRendererStatements,
  type CompileSuccess,
  type CompilerInput,
  type PhysicalMappingRecord,
  type ProjectionFamilyId,
  type ProjectionManifestEnvelope,
  type StorageRendererStatement,
  type StorageTargetPayloadV1,
  type StorageTransitionEnvelope,
} from '../../packages/compiler/src/index.js';
import { composedApplicationDefinition } from '../../packages/domain/src/app/builder.js';
import { inventoryModuleDefinition } from '../../packages/domain/src/inventory/definition.js';
import {
  FIXTURE_IDS,
  FIXTURE_LANGUAGE_VERSION,
  ordinaryModuleV1,
  ordinaryModuleV2,
} from '../fixtures/g2/module-conformance/definitions.js';

test('v1 storage lowering is deterministic across schedules and authored permutations', () => {
  const authored = ordinaryModuleV2();
  const canonical = mustCompile(input(authored), 'canonical');
  const reverse = mustCompile(input(authored), 'reverse');
  const interleaved = mustCompile(input(authored), 'interleaved');
  assert.equal(canonical.releaseRoot, reverse.releaseRoot);
  assert.equal(canonical.releaseRoot, interleaved.releaseRoot);
  assert.deepEqual(canonical.bundle.artifacts, reverse.bundle.artifacts);
  assert.deepEqual(canonical.bundle.artifacts, interleaved.bundle.artifacts);

  for (let seed = 1; seed <= 8; seed += 1) {
    const candidate = structuredClone(authored) as Record<string, unknown[]>;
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
      const value = query as { selections: unknown[] };
      return { ...value, selections: permute(value.selections, seed + 11) };
    });
    candidate.surfaces = (candidate.surfaces ?? []).map((surface) => {
      const value = surface as { slots: unknown[] };
      return { ...value, slots: permute(value.slots, seed + 17) };
    });
    const compiled = mustCompile(input(candidate));
    assert.equal(compiled.releaseRoot, canonical.releaseRoot);
    assert.deepEqual(
      compiled.bundle.releaseManifestBytes,
      canonical.bundle.releaseManifestBytes,
    );
  }
});

test('the v1 transition envelope matches its structural golden and has no provisional lineage', () => {
  const first = mustCompile(input(ordinaryModuleV1()));
  const second = mustCompile(
    input(ordinaryModuleV2(), expectedActiveReleaseFrom(first)),
  );
  const transition = projectionPayload<StorageTransitionEnvelope>(
    second,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  assert.equal(transition.kind, 'storageTransitionEnvelope');
  assert.equal(transition.schemaVersion, STORAGE_TRANSITION_ENVELOPE_VERSION);
  assert.doesNotMatch(canonicalize(transition), /v0-provisional/);
  assert.doesNotMatch(canonicalize(transition), /storageTransitionPayload/);
  assert.equal(transition.fromReleaseRoot, first.releaseRoot);
  // Six storage elements plus, since compiler profile v4 (LIST-SEARCH-1), the
  // deferred rebuild of the master's grown search key (pinned in the golden).
  assert.equal(transition.elements.length, 7);
  assert.deepEqual(
    structuralTransition(transition),
    JSON.parse(
      readFileSync(
        'test/fixtures/g2/module-conformance/v1-v2.transition.structural.golden.json',
        'utf8',
      ),
    ),
  );
});

test('release diff rejects every non-envelope transition schema and payload kind', () => {
  const first = mustCompile(input(ordinaryModuleV1()));
  const second = mustCompile(
    input(ordinaryModuleV2(), expectedActiveReleaseFrom(first)),
  );

  const wrongSchema = structuredClone(second);
  const wrongSchemaReference =
    wrongSchema.bundle.releaseManifest.projections.find(
      (projection) =>
        projection.familyId === PROJECTION_FAMILY_IDS.storageTransition,
    )!;
  wrongSchemaReference.payloadSchemaVersion =
    'northstar.storage-transition-payload/v0-provisional';
  assert.throws(
    () => diffCompiledReleases(first, wrongSchema),
    /accepts only storage transition envelope v1/,
  );

  const wrongManifestSchema = structuredClone(second);
  const wrongManifestReference =
    wrongManifestSchema.bundle.releaseManifest.projections.find(
      (projection) =>
        projection.familyId === PROJECTION_FAMILY_IDS.storageTransition,
    )!;
  const wrongManifestArtifact = wrongManifestSchema.bundle.artifacts.find(
    (artifact) => artifact.contentHash === wrongManifestReference.artifactRoot,
  )!;
  const wrongManifest = JSON.parse(
    new TextDecoder().decode(wrongManifestArtifact.canonicalBytes),
  ) as Record<string, unknown>;
  wrongManifest.payloadSchemaVersion =
    'northstar.storage-transition-payload/v0-provisional';
  wrongManifestArtifact.canonicalBytes = new TextEncoder().encode(
    canonicalize(wrongManifest),
  );
  assert.throws(
    () => diffCompiledReleases(first, wrongManifestSchema),
    /accepts only storage transition envelope v1/,
  );

  const wrongKind = structuredClone(second);
  const transitionReference = wrongKind.bundle.releaseManifest.projections.find(
    (projection) =>
      projection.familyId === PROJECTION_FAMILY_IDS.storageTransition,
  )!;
  const manifestArtifact = wrongKind.bundle.artifacts.find(
    (artifact) => artifact.contentHash === transitionReference.artifactRoot,
  )!;
  const manifest = JSON.parse(
    new TextDecoder().decode(manifestArtifact.canonicalBytes),
  ) as ProjectionManifestEnvelope;
  const chunk = wrongKind.bundle.artifacts.find(
    (artifact) => artifact.contentHash === manifest.chunks[0]?.contentHash,
  )!;
  const payload = JSON.parse(
    new TextDecoder().decode(chunk.canonicalBytes),
  ) as Record<string, unknown>;
  payload.kind = 'storageTransitionPayload';
  chunk.canonicalBytes = new TextEncoder().encode(canonicalize(payload));
  assert.throws(
    () => diffCompiledReleases(first, wrongKind),
    /accepts only storage transition envelope v1/,
  );
});

test('physical names, reverse mappings, PostgreSQL types, scope, RLS, and grants are explicit', () => {
  const compiled = mustCompile(input(ordinaryModuleV1()));
  const storage = projectionPayload<StorageTargetPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  assert.deepEqual(storage.fieldTypeTable, POSTGRESQL_FIELD_TYPE_TABLE);
  assert.deepEqual(storage.rlsGrantTemplate, MODULE_RLS_GRANT_TEMPLATE);
  assert.deepEqual(storage.rlsGrantTemplate.grants, [
    'SELECT',
    'INSERT',
    'UPDATE',
  ]);
  assert.equal(storage.rlsGrantTemplate.forcedRowLevelSecurity, true);
  assert.deepEqual(storage.rlsGrantTemplate.scopeKeyColumns, [
    'tenant_id',
    'environment_id',
  ]);
  assert.ok(storage.physicalMapping.records.length > 0);
  for (const record of storage.physicalMapping.records) {
    assert.ok(Buffer.byteLength(record.physicalName, 'utf8') <= 63);
    assert.match(record.physicalName, /^nsm_[ctik]_[a-z2-7]{52}$/);
    assert.match(record.shapeFingerprint, /^[0-9a-f]{64}$/);
  }
  for (const entity of storage.entities) {
    assert.deepEqual(entity.primaryKey.columns.slice(0, 2), [
      'tenant_id',
      'environment_id',
    ]);
    for (const unique of entity.uniqueKeys) {
      assert.deepEqual(unique.columns.slice(0, 2), [
        'tenant_id',
        'environment_id',
      ]);
      assert.equal(
        unique.predicate,
        `${entity.archive.archivedAtColumn} IS NULL`,
      );
    }
    for (const foldedColumn of entity.foldedColumns) {
      assert.equal(foldedColumn.collation, 'C');
      assert.equal(
        foldedColumn.foldFunction,
        'north_star_module.nsm_unicode_case_fold_v1',
      );
      assert.equal(foldedColumn.postgresqlType, 'text');
      assert.equal(foldedColumn.stored, true);
      assert.ok(
        entity.columns.some(
          (column) => column.physicalName === foldedColumn.sourceColumn,
        ),
      );
      assert.ok(
        storage.physicalMapping.records.some(
          (record) =>
            record.objectKind === 'column' &&
            record.physicalName === foldedColumn.physicalName &&
            record.canonicalId ===
              `${foldedColumn.canonicalFieldId}#unicode-case-fold-v1`,
        ),
      );
    }
    assert.equal(
      entity.indexes.some((index) => (index.indexKind as string) === 'search'),
      false,
    );
    for (const index of entity.indexes) {
      assert.equal(
        index.predicate,
        index.indexKind === 'caseInsensitiveUnique'
          ? `${entity.archive.archivedAtColumn} IS NULL`
          : null,
      );
    }
  }
  for (const relation of storage.relations) {
    assert.deepEqual(relation.foreignKey.sourceColumns.slice(0, 2), [
      'tenant_id',
      'environment_id',
    ]);
    assert.deepEqual(relation.foreignKey.targetColumns.slice(0, 2), [
      'tenant_id',
      'environment_id',
    ]);
    assert.equal(relation.foreignKey.onDelete, 'restrict');
    assert.equal(relation.foreignKey.onUpdate, 'restrict');
    const source = storage.entities.find(
      (entity) => entity.entityId === relation.sourceEntityId,
    );
    const relationIndex = source?.indexes.find(
      (index) =>
        index.indexKind === 'relation' &&
        index.columnNames.includes(relation.relationColumn.physicalName),
    );
    assert.deepEqual(relationIndex?.columnNames, [
      'tenant_id',
      'environment_id',
      relation.relationColumn.physicalName,
    ]);
  }
  const requiredColumns = storage.entities.flatMap((entity) =>
    entity.columns.filter((column) =>
      [
        FIXTURE_IDS.fieldIds.parentNumber,
        FIXTURE_IDS.fieldIds.parentName,
        FIXTURE_IDS.fieldIds.childRole,
      ].includes(column.canonicalFieldId as never),
    ),
  );
  assert.equal(requiredColumns.length, 3);
  assert.ok(
    requiredColumns.every(
      (column) => !column.nullable && column.coexistenceImpact === 'none',
    ),
  );
});

test('pinned family ownership derives legal-entity storage and both business-key enforcers', () => {
  const entityOwnedId = `${FIXTURE_IDS.namespace}:entity.inventory_transaction`;
  const entityOwnedTarget = lowerStorageTargetV1(
    normalizeApplicationPackage(
      definitionWithParentFamily('inventory_transaction'),
    ),
  );
  assert.equal(
    entityOwnedTarget.schemaVersion,
    'northstar.storage-target-payload/v2',
  );
  const entityOwned = entityOwnedTarget.entities.find(
    (entity) => entity.entityId === entityOwnedId,
  );
  assert.ok(entityOwned);
  assert.deepEqual(entityOwned.legalEntity, {
    column: 'legal_entity_id',
    familyClassification: 'entityOwned',
    immutableAfterCreate: true,
    nullable: false,
    postgresqlType: 'uuid',
    referencedFamilyId: 'legal_entity',
  });
  assert.deepEqual(entityOwned.businessKeyScopeColumns, [
    'tenant_id',
    'environment_id',
    'legal_entity_id',
  ]);
  assert.deepEqual(entityOwned.scopeKeyColumns, [
    'tenant_id',
    'environment_id',
  ]);
  assert.deepEqual(entityOwned.primaryKey.columns, [
    'tenant_id',
    'environment_id',
    'legal_entity_id',
    'record_id',
  ]);

  assert.equal(entityOwned.uniqueKeys.length, 1);
  assert.deepEqual(entityOwned.uniqueKeys[0]?.columns.slice(0, 3), [
    'tenant_id',
    'environment_id',
    'legal_entity_id',
  ]);
  const caseInsensitive = entityOwned.indexes.filter(
    (index) => index.indexKind === 'caseInsensitiveUnique',
  );
  assert.equal(caseInsensitive.length, 1);
  assert.deepEqual(
    caseInsensitive[0]?.columnNames,
    entityOwned.uniqueKeys[0]?.columns,
  );
  assert.equal(
    caseInsensitive[0]?.predicate,
    `${entityOwned.archive.archivedAtColumn} IS NULL`,
  );

  const tenantSharedId = `${FIXTURE_IDS.namespace}:entity.item`;
  const tenantShared = lowerStorageTargetV1(
    normalizeApplicationPackage(definitionWithParentFamily('item')),
  ).entities.find((entity) => entity.entityId === tenantSharedId);
  assert.ok(tenantShared);
  assert.equal(Object.hasOwn(tenantShared, 'legalEntity'), false);
  assert.equal(Object.hasOwn(tenantShared, 'businessKeyScopeColumns'), false);
  assert.equal(
    tenantShared.uniqueKeys.every(
      (unique) => !unique.columns.includes('legal_entity_id'),
    ),
    true,
  );
  assert.equal(
    tenantShared.indexes
      .filter((index) => index.indexKind === 'caseInsensitiveUnique')
      .every((index) => !index.columnNames.includes('legal_entity_id')),
    true,
  );
});

test('entity ownership derives one create-only system input while tenant-shared families cannot author it', () => {
  const entityOwnedId = 'northstar.app:entity.inventory_transaction';
  const entityOwnedDefinition = composedApplicationDefinition();
  const entityOwned = mustCompile(input(entityOwnedDefinition));
  const entityOwnedOperations = projectionPayload<{
    operations: Array<{
      effect: { entity?: { targetId: string }; kind: string };
      inputContract?: {
        closedArgumentKeys: string[];
        schemaVersion: string;
        systemInput?: {
          argumentKey: string;
          classification: string;
          immutableAfterCreate: boolean;
          physicalColumn: string;
          required: boolean;
          valueKind: string;
        };
      };
    }>;
  }>(entityOwned, PROJECTION_FAMILY_IDS.operationCatalog).operations;
  const entityOwnedCreate = entityOwnedOperations.find(
    (operation) =>
      operation.effect.entity?.targetId === entityOwnedId &&
      operation.effect.kind === 'createRecordEffect',
  );
  assert.deepEqual(entityOwnedCreate?.inputContract?.systemInput, {
    argumentKey: 'legalEntityId',
    classification: 'INTERNAL',
    immutableAfterCreate: true,
    physicalColumn: 'legal_entity_id',
    required: true,
    valueKind: 'uuid',
  });
  assert.equal(
    entityOwnedCreate?.inputContract?.schemaVersion,
    'northstar.module-input-contract/v2',
  );
  assert.deepEqual(entityOwnedCreate?.inputContract?.closedArgumentKeys, [
    'legalEntityId',
    'recordId',
    'relations',
    'values',
  ]);
  for (const operation of entityOwnedOperations.filter(
    (candidate) =>
      candidate.effect.entity?.targetId === entityOwnedId &&
      candidate.effect.kind !== 'createRecordEffect',
  )) {
    assert.equal(
      Object.hasOwn(operation.inputContract ?? {}, 'systemInput'),
      false,
      `${operation.effect.kind} gained the create-only system input`,
    );
    assert.equal(
      operation.inputContract?.closedArgumentKeys.includes('legalEntityId'),
      false,
    );
  }

  const tenantSharedId = 'northstar.app:entity.item';
  const tenantShared = entityOwned;
  const tenantSharedCreate = projectionPayload<{
    operations: Array<{
      effect: { entity?: { targetId: string }; kind: string };
      inputContract?: {
        closedArgumentKeys: string[];
        schemaVersion: string;
        systemInput?: unknown;
      };
    }>;
  }>(tenantShared, PROJECTION_FAMILY_IDS.operationCatalog).operations.find(
    (operation) =>
      operation.effect.entity?.targetId === tenantSharedId &&
      operation.effect.kind === 'createRecordEffect',
  );
  assert.equal(
    Object.hasOwn(tenantSharedCreate?.inputContract ?? {}, 'systemInput'),
    false,
  );
  assert.equal(
    tenantSharedCreate?.inputContract?.closedArgumentKeys.includes(
      'legalEntityId',
    ),
    false,
  );
  assert.equal(
    tenantSharedCreate?.inputContract?.schemaVersion,
    'northstar.module-input-contract/v1',
  );

  const authoredAttempt = structuredClone(entityOwnedDefinition) as {
    operations: Array<Record<string, unknown>>;
  };
  const authoredCreate = authoredAttempt.operations.find(
    (operation) =>
      (operation.effect as { kind?: string } | undefined)?.kind ===
      'createRecordEffect',
  );
  assert.ok(authoredCreate);
  authoredCreate.systemInput = {
    argumentKey: 'author-chosen-entity',
    valueKind: 'uuid',
  };
  assert.throws(
    () => normalizeApplicationPackage(authoredAttempt),
    (error: unknown) =>
      error instanceof CanonicalModelError &&
      error.diagnostics.some(
        (diagnostic) => diagnostic.code === 'CANON_SCHEMA_INVALID',
      ),
    'the authored operation shape admitted a second system-input authority',
  );
});

test('resolve conformance is derived from lowered text storage in both directions', () => {
  const compiled = mustCompile(input(composedApplicationDefinition()));
  const storage = projectionPayload<StorageTargetPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const queries = projectionPayload<{
    queries: Array<{
      queryId: string;
      queryType: string;
      resolveMatchKeys: Array<{ fieldId: string; matchKeyId: string }>;
      sourceEntityId: string;
    }>;
  }>(compiled, PROJECTION_FAMILY_IDS.queryCatalog).queries;
  const resolveByEntity = new Map(
    queries
      .filter((query) => query.queryType === 'resolve')
      .map((query) => [query.sourceEntityId, query] as const),
  );
  for (const entity of storage.entities) {
    const textBackedColumns = entity.columns.filter((column) =>
      /^(?:text|character varying|varchar)/u.test(column.postgresqlType),
    );
    const resolve = resolveByEntity.get(entity.entityId);
    assert.equal(
      resolve !== undefined,
      textBackedColumns.length > 0,
      `${entity.entityId} resolve presence must match lowered text storage`,
    );
    for (const matchKey of resolve?.resolveMatchKeys ?? []) {
      const column = entity.columns.find(
        (candidate) => candidate.canonicalFieldId === matchKey.fieldId,
      );
      assert.ok(column, `${matchKey.matchKeyId} has no lowered column`);
      assert.match(
        column.postgresqlType,
        /^(?:text|character varying|varchar)/u,
      );
    }
  }
  assert.equal(
    resolveByEntity.has('northstar.app:entity.inventory_period_lock'),
    false,
  );
  const surfaces = projectionPayload<unknown>(
    compiled,
    PROJECTION_FAMILY_IDS.surfaceManifest,
  );
  assert.doesNotMatch(
    canonicalize(surfaces),
    /northstar\.app:query\.inventory_period_lock_resolve/u,
    'no compiled surface depends on the removed unusable resolver',
  );

  const unsupported = structuredClone(composedApplicationDefinition()) as {
    queries: Array<{
      queryId: string;
      resolveMatchKeys?: Array<{ field: { targetId: string } }>;
    }>;
  };
  const transactionLineResolve = unsupported.queries.find(
    (query) =>
      query.queryId ===
      'northstar.app:query.inventory_transaction_line_resolve',
  );
  assert.ok(transactionLineResolve?.resolveMatchKeys?.[0]);
  transactionLineResolve.resolveMatchKeys[0].field.targetId =
    'northstar.app:field.inventory_transaction_line_from_location_id';
  const unsupportedResult = compileApplication(input(unsupported));
  assert.equal(unsupportedResult.status, 'failed');
  assert.deepEqual(
    unsupportedResult.diagnostics.map((diagnostic) => ({
      code: diagnostic.code,
      path: diagnostic.path,
      subjectId: diagnostic.subjectId,
    })),
    [
      {
        code: 'COMPILER_RESOLVE_MATCH_KEY_STORAGE_UNSUPPORTED',
        path: '$.queries.resolveMatchKeys.field',
        subjectId: 'northstar.app:resolve-key.inventory_transaction_line',
      },
    ],
  );

  const missing = structuredClone(composedApplicationDefinition()) as {
    assertions: Array<{
      invocation?: { query?: { targetId: string } };
    }>;
    queries: Array<{ queryId: string }>;
    surfaces: Array<{
      launcher?: { scan?: { targets: Array<{ query: string }> } };
    }>;
  };
  const itemResolveId = 'northstar.app:query.item_resolve';
  const itemGetId = 'northstar.app:query.item_get';
  missing.queries = missing.queries.filter(
    (query) => query.queryId !== itemResolveId,
  );
  // The warehouse launcher scans a SKU through that resolve query
  // (WAREHOUSE-MODE); the compiler's own refusal is the one under test.
  for (const surface of missing.surfaces)
    if (surface.launcher?.scan)
      surface.launcher.scan.targets = surface.launcher.scan.targets.filter(
        (target) => target.query !== itemResolveId,
      );
  for (const assertion of missing.assertions) {
    if (assertion.invocation?.query?.targetId === itemResolveId) {
      assertion.invocation.query.targetId = itemGetId;
    }
  }
  const missingResult = compileApplication(input(missing));
  assert.equal(missingResult.status, 'failed');
  assert.deepEqual(
    missingResult.diagnostics.map((diagnostic) => ({
      code: diagnostic.code,
      path: diagnostic.path,
      subjectId: diagnostic.subjectId,
    })),
    [
      {
        code: 'COMPILER_RESOLVE_QUERY_REQUIRED',
        path: '$.entities.resolveQuery',
        subjectId: 'northstar.app:entity.item',
      },
    ],
  );
});

test('search conformance is derived from lowered supported text storage in both directions', () => {
  const definition = composedApplicationDefinition();
  const compiled = mustCompile(input(definition));
  const storage = projectionPayload<StorageTargetPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const queries = projectionPayload<{
    queries: Array<{
      queryId: string;
      queryType: string;
      selections: Array<{ fieldId: string }>;
      sourceEntityId: string;
    }>;
  }>(compiled, PROJECTION_FAMILY_IDS.queryCatalog).queries;
  const searchByEntity = new Map(
    queries
      .filter((query) => query.queryType === 'search')
      .map((query) => [query.sourceEntityId, query] as const),
  );
  for (const entity of storage.entities) {
    const capableColumns = entity.columns.filter(
      (column) =>
        (column.fieldContract.fieldKind === 'textFieldType' ||
          column.fieldContract.fieldKind === 'enumFieldType') &&
        /^(?:text|character varying|varchar)/u.test(column.postgresqlType),
    );
    const search = searchByEntity.get(entity.entityId);
    assert.equal(
      search !== undefined,
      capableColumns.length > 0,
      `${entity.entityId} search presence must match lowered capability`,
    );
    if (!search) continue;
    const selected = new Set(
      search.selections.map((selection) => selection.fieldId),
    );
    assert.ok(
      capableColumns.some(
        (column) =>
          selected.has(column.canonicalFieldId) &&
          column.searchMapping === 'normalizedTextIndex',
      ),
      `${search.queryId} must select a usable normalized-text index`,
    );
  }
  assert.equal(
    searchByEntity.has('northstar.app:entity.inventory_period_lock'),
    false,
  );

  const unusable = structuredClone(definition) as {
    fields: Array<{ fieldId: string; searchable: boolean }>;
  };
  const transactionLineUnit = unusable.fields.find(
    (field) =>
      field.fieldId ===
      'northstar.app:field.inventory_transaction_line_unit_id',
  );
  assert.ok(transactionLineUnit);
  transactionLineUnit.searchable = false;
  const unusableResult = compileApplication(input(unusable));
  assert.equal(unusableResult.status, 'failed');
  assert.deepEqual(
    unusableResult.diagnostics.map((diagnostic) => ({
      code: diagnostic.code,
      path: diagnostic.path,
      subjectId: diagnostic.subjectId,
    })),
    [
      {
        code: 'COMPILER_SEARCH_SELECTION_STORAGE_UNUSABLE',
        path: '$.queries.selections',
        subjectId: 'northstar.app:query.inventory_transaction_line_search',
      },
    ],
  );

  const missing = structuredClone(definition) as {
    queries: Array<{ queryId: string }>;
  };
  missing.queries = missing.queries.filter(
    (query) => query.queryId !== 'northstar.app:query.item_search',
  );
  const missingResult = compileApplication(input(missing));
  assert.equal(missingResult.status, 'failed');
  assert.deepEqual(
    missingResult.diagnostics.map((diagnostic) => ({
      code: diagnostic.code,
      path: diagnostic.path,
      subjectId: diagnostic.subjectId,
    })),
    [
      {
        code: 'COMPILER_SEARCH_QUERY_REQUIRED',
        path: '$.entities.searchQuery',
        subjectId: 'northstar.app:entity.item',
      },
    ],
  );

  const unsupported = structuredClone(definition) as {
    queries: Array<Record<string, unknown>>;
  };
  const periodGet = unsupported.queries.find(
    (query) =>
      query.queryId === 'northstar.app:query.inventory_period_lock_get',
  );
  assert.ok(periodGet);
  const periodSearch = structuredClone(periodGet) as {
    queryId: string;
    queryType: string;
    selections: Array<{ selectionId: string }>;
  };
  periodSearch.queryId = 'northstar.app:query.inventory_period_lock_search';
  periodSearch.queryType = 'search';
  for (const [index, selection] of periodSearch.selections.entries()) {
    selection.selectionId = `northstar.app:selection.inventory_period_lock_search_${String(index + 1)}`;
  }
  unsupported.queries.push(periodSearch);
  const unsupportedResult = compileApplication(input(unsupported));
  assert.equal(unsupportedResult.status, 'failed');
  assert.deepEqual(
    unsupportedResult.diagnostics.map((diagnostic) => ({
      code: diagnostic.code,
      path: diagnostic.path,
      subjectId: diagnostic.subjectId,
    })),
    [
      {
        code: 'COMPILER_SEARCH_QUERY_STORAGE_UNSUPPORTED',
        path: '$.queries.queryType',
        subjectId: 'northstar.app:query.inventory_period_lock_search',
      },
    ],
  );
});

test('storage-target payload versions expose the pinned v1/v2/v3 split in release artifacts', () => {
  const entityOwnedDefinition = inventoryModuleDefinition();
  const entityOwned = mustCompile(input(entityOwnedDefinition));
  const entityOwnedStorage = projectionPayload<StorageTargetPayloadV1>(
    entityOwned,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const entityOwnedReference = projectionReference(
    entityOwned,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const entityOwnedManifest = projectionManifest(
    entityOwned,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  assert.equal(
    entityOwnedStorage.schemaVersion,
    'northstar.storage-target-payload/v3',
  );
  assert.equal(
    entityOwnedReference.payloadSchemaVersion,
    entityOwnedStorage.schemaVersion,
  );
  assert.equal(
    entityOwnedManifest.payloadSchemaVersion,
    entityOwnedStorage.schemaVersion,
  );
  const entityOwnedNext = mustCompile(
    input(entityOwnedDefinition, expectedActiveReleaseFrom(entityOwned)),
  );
  const entityOwnedTransition = projectionPayload<StorageTransitionEnvelope>(
    entityOwnedNext,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  assert.equal(
    entityOwnedTransition.schemaVersion,
    STORAGE_TRANSITION_ENVELOPE_VERSION,
  );
  assert.deepEqual(entityOwnedTransition.elements, []);

  const tenantShared = mustCompile(
    input(definitionWithFamilies('party', 'party_role')),
  );
  const tenantSharedStorage = projectionPayload<StorageTargetPayloadV1>(
    tenantShared,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const tenantSharedReference = projectionReference(
    tenantShared,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const tenantSharedManifest = projectionManifest(
    tenantShared,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  assert.equal(
    tenantSharedStorage.schemaVersion,
    'northstar.storage-target-payload/v1',
  );
  assert.equal(
    tenantSharedReference.payloadSchemaVersion,
    tenantSharedStorage.schemaVersion,
  );
  assert.equal(
    tenantSharedManifest.payloadSchemaVersion,
    tenantSharedStorage.schemaVersion,
  );
});

test('entity-owned table creation depends on a new legal-entity master regardless of target order', () => {
  const packageRevision = normalizeApplicationPackage(
    inventoryModuleDefinition(),
  );
  const candidate = lowerStorageTargetV1(packageRevision);
  candidate.entities = candidate.entities.toSorted(
    (left, right) =>
      Number(left.legalEntityMaster !== undefined) -
      Number(right.legalEntityMaster !== undefined),
  );
  const previous = structuredClone(candidate);
  previous.entities = [];
  previous.relations = [];
  previous.physicalMapping.records = [];
  const transition = buildStorageTransitionEnvelope(
    packageRevision,
    previous,
    candidate,
    transitionBinding(),
  );
  assert.equal('diagnostic' in transition, false);
  if ('diagnostic' in transition) return;
  const master = candidate.entities.find(
    (entity) => entity.legalEntityMaster !== undefined,
  );
  assert.ok(master);
  const masterTable = transition.elements.find(
    (element) =>
      element.kind === 'createTable' && element.subjectId === master.entityId,
  );
  assert.ok(masterTable);
  for (const entity of candidate.entities.filter(
    (candidateEntity) => candidateEntity.legalEntity !== undefined,
  )) {
    const table = transition.elements.find(
      (element) =>
        element.kind === 'createTable' && element.subjectId === entity.entityId,
    );
    assert.ok(table);
    assert.ok(
      table.declaredDependencyIds.includes(masterTable.elementId),
      `${entity.entityId} must depend on ${master.entityId}`,
    );
  }
});

test('ratified storage targets evolve additively with relation-index elements', () => {
  const packageRevision = normalizeApplicationPackage(ordinaryModuleV1());
  const candidate = lowerStorageTargetV1(packageRevision);
  const previous = structuredClone(candidate);
  for (const entity of previous.entities) {
    entity.indexes = entity.indexes.filter(
      (index) => index.indexKind !== 'relation',
    );
  }
  const transition = buildStorageTransitionEnvelope(
    packageRevision,
    previous,
    candidate,
    transitionBinding(),
  );
  assert.equal('diagnostic' in transition, false);
  if ('diagnostic' in transition) return;
  const expectedNames = candidate.entities
    .flatMap((entity) => entity.indexes)
    .filter((index) => index.indexKind === 'relation')
    .map((index) => index.physicalName)
    .sort();
  const additions = transition.elements.filter(
    (element) => element.kind === 'createIndex',
  );
  assert.deepEqual(
    additions.map((element) => element.physicalObjectName).sort(),
    expectedNames,
  );
  assert.ok(
    additions.every(
      (element) =>
        element.classification.preparationValidity === 'deferredOnlineFamily' &&
        element.classification.operationalRisk === 'onlineStrategyRequired',
    ),
  );
});

test('folded access covers advisory resolve keys and defers populated-table rewrites', () => {
  const authored = ordinaryModuleV1() as {
    fields: Array<Record<string, unknown>>;
  };
  const advisoryField = authored.fields.find(
    (field) => field.fieldId === FIXTURE_IDS.fieldIds.parentName,
  );
  assert.ok(advisoryField);
  advisoryField.searchable = false;
  const packageRevision = normalizeApplicationPackage(authored);
  const candidate = lowerStorageTargetV1(packageRevision);
  const entity = candidate.entities.find(
    (entry) => entry.entityId === FIXTURE_IDS.entityIds.parent,
  );
  assert.ok(entity);
  const foldedColumn = entity.foldedColumns.find(
    (column) => column.canonicalFieldId === FIXTURE_IDS.fieldIds.parentName,
  );
  assert.ok(foldedColumn);
  const foldedIndex = entity.indexes.find(
    (index) =>
      index.indexKind === 'foldedAccess' &&
      index.columnNames.includes(foldedColumn.physicalName),
  );
  assert.ok(foldedIndex);

  const previous = structuredClone(candidate);
  for (const previousEntity of previous.entities) {
    previousEntity.foldedColumns = [];
    previousEntity.indexes = previousEntity.indexes.filter(
      (index) => index.indexKind !== 'foldedAccess',
    );
  }
  const transition = buildStorageTransitionEnvelope(
    packageRevision,
    previous,
    candidate,
    transitionBinding(),
  );
  assert.equal('diagnostic' in transition, false);
  if ('diagnostic' in transition) return;
  const addFoldedColumn = transition.elements.find(
    (element) =>
      element.kind === 'addColumn' &&
      element.physicalObjectName === foldedColumn.physicalName,
  );
  assert.ok(addFoldedColumn);
  assert.deepEqual(addFoldedColumn.classification, {
    dataEffect: 'rowMutation',
    operationalRisk: 'onlineStrategyRequired',
    preparationValidity: 'deferredOnlineFamily',
    semanticEffect: 'additive',
  });
  assert.equal(addFoldedColumn.coexistence.admission, 'deferred');
  assert.equal(addFoldedColumn.coexistenceImpact, 'requiresReadFallback');
  const addFoldedIndex = transition.elements.find(
    (element) =>
      element.kind === 'createIndex' &&
      element.physicalObjectName === foldedIndex.physicalName,
  );
  assert.ok(addFoldedIndex);
  assert.deepEqual(addFoldedIndex.declaredDependencyIds, [
    addFoldedColumn.elementId,
  ]);
  assert.equal(
    addFoldedIndex.classification.preparationValidity,
    'deferredOnlineFamily',
  );
});

test('search-only fields receive stored folds and prefix indexes', () => {
  const authored = ordinaryModuleV2() as {
    fields: Array<Record<string, unknown>>;
  };
  const searchOnlyField = authored.fields.find(
    (field) => field.fieldId === FIXTURE_IDS.fieldIds.parentNotes,
  );
  assert.ok(searchOnlyField);
  searchOnlyField.searchable = true;
  const storage = lowerStorageTargetV1(normalizeApplicationPackage(authored));
  const entity = storage.entities.find(
    (entry) => entry.entityId === FIXTURE_IDS.entityIds.parent,
  );
  assert.ok(entity);
  const foldedColumn = entity.foldedColumns.find(
    (column) => column.canonicalFieldId === FIXTURE_IDS.fieldIds.parentNotes,
  );
  assert.ok(foldedColumn);
  assert.equal(
    entity.indexes.some(
      (index) =>
        index.indexKind === 'foldedAccess' &&
        index.columnNames.includes(foldedColumn.physicalName),
    ),
    true,
  );
});

test('physical mapping validation rejects collisions, incompatible reuse, and overlength names stably', () => {
  const base: PhysicalMappingRecord = {
    canonicalId: 'northstar.fixture:field.a',
    mappingVersion: PHYSICAL_MAPPING_VERSION,
    objectKind: 'column',
    physicalName: `nsm_c_${'a'.repeat(52)}`,
    shapeFingerprint: '1'.repeat(64),
    storageDomain: 'managedModule',
  };
  const collisions = validatePhysicalMappingRecords([
    base,
    { ...base, canonicalId: 'northstar.fixture:field.b' },
  ]);
  assert.deepEqual(
    collisions.map(({ code, subjectId }) => ({ code, subjectId })),
    [
      {
        code: 'COMPILER_PHYSICAL_NAME_COLLISION',
        subjectId: 'northstar.fixture:field.b',
      },
    ],
  );
  const reuse = validatePhysicalMappingRecords([
    base,
    { ...base, shapeFingerprint: '2'.repeat(64) },
  ]);
  assert.deepEqual(
    reuse.map((entry) => entry.code),
    ['COMPILER_PHYSICAL_NAME_REUSE_INCOMPATIBLE'],
  );
  const overlength = validatePhysicalMappingRecords([
    { ...base, physicalName: 'x'.repeat(64) },
  ]);
  assert.deepEqual(
    overlength.map((entry) => entry.code),
    ['COMPILER_PHYSICAL_NAME_TOO_LONG'],
  );
});

test('A2/A4 classification axes and compatibility carve-outs are exact', () => {
  assert.deepEqual(
    classifyStorageTransitionElement('createTable', 'samePlan'),
    {
      classification: {
        dataEffect: 'catalogOnly',
        operationalRisk: 'boundedCatalogLock',
        preparationValidity: 'preApprovalInert',
        semanticEffect: 'additive',
      },
      coexistence: STORAGE_COMPATIBILITY_MATRIX.createTable,
      coexistenceImpact: 'none',
    },
  );
  assert.deepEqual(
    classifyStorageTransitionElement('createIndex', 'samePlan'),
    {
      classification: {
        dataEffect: 'catalogOnly',
        operationalRisk: 'none',
        preparationValidity: 'preApprovalInert',
        semanticEffect: 'none',
      },
      coexistence: {
        ...STORAGE_COMPATIBILITY_MATRIX.createIndex,
        admission: 'additive',
        oldRead: 'notApplicable',
        oldWrite: 'notApplicable',
      },
      coexistenceImpact: 'none',
    },
  );
  assert.deepEqual(
    classifyStorageTransitionElement('createIndex', 'existing').classification,
    {
      dataEffect: 'dataScan',
      operationalRisk: 'onlineStrategyRequired',
      preparationValidity: 'deferredOnlineFamily',
      semanticEffect: 'none',
    },
  );
  const notValid = classifyStorageTransitionElement(
    'addNotValidConstraint',
    'existing',
  );
  assert.equal(notValid.classification.preparationValidity, 'inAttemptOnly');
  assert.equal(notValid.coexistence.oldWrite, 'mayReject');
  assert.equal(
    notValid.coexistence.admission,
    'blockingWhileAffectedWritersLive',
  );
  assert.deepEqual(
    classifyStorageTransitionElement('validateConstraint', 'existing')
      .classification,
    {
      dataEffect: 'dataScan',
      operationalRisk: 'longRunning',
      preparationValidity: 'deferredTightening',
      semanticEffect: 'tightening',
    },
  );
  assert.equal(
    classifyStorageTransitionElement('duplicateScan', 'existing').classification
      .preparationValidity,
    'deferredTightening',
  );

  // Relaxation is the counterpart of `tightenNotNull` and shares none of its
  // axes: no scan, no tightening, and inert before approval because it cannot
  // reject a write. Its `oldRead` is the ruling this packet owns.
  const relax = classifyStorageTransitionElement('relaxNotNull', 'existing');
  assert.deepEqual(relax.classification, {
    dataEffect: 'catalogOnly',
    operationalRisk: 'boundedCatalogLock',
    preparationValidity: 'preApprovalInert',
    semanticEffect: 'additive',
  });
  assert.deepEqual(relax.coexistence, {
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
  assert.equal(relax.coexistenceImpact, 'requiresReadFallback');
  assert.equal(
    classifyStorageTransitionElement('relaxNotNull', 'samePlan')
      .coexistenceImpact,
    'requiresReadFallback',
  );
  // ... and the wider derivation is inert for every kind that existed before
  // it, because no other cell carries `oldRead: 'requiresReadFallback'`.
  for (const [kind, cell] of Object.entries(STORAGE_COMPATIBILITY_MATRIX)) {
    if (kind === 'relaxNotNull' || kind === 'widenEnumDomain') continue;
    assert.notEqual(cell.oldRead, 'requiresReadFallback');
  }
});

test('new-in-plan entities create required NOT NULL storage with coexistence impact none', () => {
  const empty = ordinaryModuleV1() as Record<string, unknown>;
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
  const candidate = mustCompile(
    input(ordinaryModuleV1(), expectedActiveReleaseFrom(base)),
  );
  const transition = projectionPayload<StorageTransitionEnvelope>(
    candidate,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  const tableElements = transition.elements.filter(
    (element) => element.kind === 'createTable',
  );
  assert.equal(tableElements.length, 2);
  assert.ok(
    tableElements.every(
      (element) =>
        element.coexistenceImpact === 'none' &&
        element.classification.preparationValidity === 'preApprovalInert',
    ),
  );
  const storage = projectionPayload<StorageTargetPayloadV1>(
    candidate,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  assert.ok(
    storage.entities
      .flatMap((entity) => entity.columns)
      .filter((column) => column.defaultSemantics === 'none')
      .every(
        (column) =>
          column.nullable === false && column.coexistenceImpact === 'none',
      ),
  );
});

test('required fields added to existing tables stay nullable until deferred tightening', () => {
  const first = mustCompile(input(ordinaryModuleV1()));
  const candidate = ordinaryModuleV2() as {
    fields: Array<Record<string, unknown>>;
  };
  const added = candidate.fields.find(
    (field) => field.fieldId === FIXTURE_IDS.fieldIds.parentNotes,
  )!;
  added.presence = 'required';
  added.defaultSemantics = 'coalesceAtRead';
  added.defaultValue = {
    kind: 'textValue',
    schemaVersion: FIXTURE_LANGUAGE_VERSION,
    value: '',
  };

  const compiled = mustCompile(
    input(candidate, expectedActiveReleaseFrom(first)),
  );
  const storage = projectionPayload<StorageTargetPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const column = storage.entities
    .flatMap((entity) => entity.columns)
    .find(
      (candidateColumn) =>
        candidateColumn.canonicalFieldId === FIXTURE_IDS.fieldIds.parentNotes,
    );
  assert.deepEqual(
    {
      coexistenceImpact: column?.coexistenceImpact,
      defaultSemantics: column?.defaultSemantics,
      nullable: column?.nullable,
      requiredAfterTightening: column?.requiredAfterTightening,
    },
    {
      coexistenceImpact: 'requiresReadFallback',
      defaultSemantics: 'coalesceAtRead',
      nullable: true,
      requiredAfterTightening: true,
    },
  );

  const transition = projectionPayload<StorageTransitionEnvelope>(
    compiled,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  const addColumn = transition.elements.find(
    (entry) =>
      entry.kind === 'addColumn' &&
      entry.fieldId === FIXTURE_IDS.fieldIds.parentNotes,
  );
  const tighten = transition.elements.find(
    (entry) =>
      entry.kind === 'tightenNotNull' &&
      entry.fieldId === FIXTURE_IDS.fieldIds.parentNotes,
  );
  assert.equal(addColumn?.coexistenceImpact, 'requiresReadFallback');
  assert.equal(
    addColumn?.classification.preparationValidity,
    'preApprovalInert',
  );
  assert.deepEqual(tighten?.declaredDependencyIds, [addColumn?.elementId]);
  assert.equal(tighten?.coexistence.oldWrite, 'mayReject');
  assert.equal(
    tighten?.coexistence.admission,
    'blockingWhileAffectedWritersLive',
  );
  assert.equal(
    tighten?.classification.preparationValidity,
    'deferredTightening',
  );
  assert.equal(
    transition.elements.some(
      (entry) =>
        entry.coexistenceImpact === 'oldWritesMayReject' &&
        entry.coexistence.admission === 'additive',
    ),
    false,
  );
  const debt = transition.tighteningDebt.find(
    (entry) => entry.elementId === tighten?.elementId,
  );
  assert.deepEqual(debt?.blockingRootIds, [first.releaseRoot]);
  assert.equal(
    debt?.liveRootResolution,
    'materializerResolvesActiveAndNonTerminalPreparationUnion',
  );
});

test('relation mapping fingerprints include nullability and existing physical mutations fail closed', () => {
  const optional = ordinaryModuleV1() as {
    relations: Array<Record<string, unknown>>;
  };
  optional.relations.push(secondaryParentRelation(false));
  const required = ordinaryModuleV1() as {
    relations: Array<Record<string, unknown>>;
  };
  required.relations.push(secondaryParentRelation(true));
  const relationMappingId = `${FIXTURE_IDS.namespace}:relation.master_role_secondary_parent#target-record-id`;
  const optionalMapping = lowerStorageTargetV1(
    normalizeApplicationPackage(optional),
  ).physicalMapping.records.find(
    (record) => record.canonicalId === relationMappingId,
  );
  const requiredMapping = lowerStorageTargetV1(
    normalizeApplicationPackage(required),
  ).physicalMapping.records.find(
    (record) => record.canonicalId === relationMappingId,
  );
  assert.ok(optionalMapping);
  assert.ok(requiredMapping);
  assert.notEqual(
    optionalMapping.shapeFingerprint,
    requiredMapping.shapeFingerprint,
  );

  const packageRevision = normalizeApplicationPackage(ordinaryModuleV1());
  const previous = lowerStorageTargetV1(packageRevision);
  const relationId = previous.relations[0]!.relationId;
  // The fixture relation is REQUIRED, so toggling `nullable` here would be a
  // relaxation, which is planned rather than refused from this packet onward.
  // The tightening direction is asserted below and the widening direction in
  // 'a released required relation widens through one relaxNotNull element'.
  assert.equal(previous.relations[0]!.relationColumn.nullable, false);
  const mutations: Array<(target: StorageTargetPayloadV1) => void> = [
    (target) => {
      target.relations.splice(0, 1);
    },
    // Relaxation is admitted only when NOTHING ELSE about the physical shape
    // moves. Each of these carries the widening AND a second change, and each
    // must still fail closed -- otherwise the new element becomes a channel for
    // smuggling an unrelated mutation past the guard.
    (target) => {
      target.relations[0]!.relationColumn.nullable = true;
      target.relations[0]!.ownership = 'reference';
    },
    (target) => {
      target.relations[0]!.relationColumn.nullable = true;
      target.relations[0]!.targetEntityId = FIXTURE_IDS.entityIds.child;
    },
    (target) => {
      target.relations[0]!.relationColumn.nullable = true;
      target.relations[0]!.relationColumn.physicalName = `${target.relations[0]!.relationColumn.physicalName}_changed`;
    },
    (target) => {
      target.relations[0]!.ownership = 'reference';
    },
    (target) => {
      target.relations[0]!.targetEntityId = FIXTURE_IDS.entityIds.child;
    },
    (target) => {
      (
        target.relations[0]!.foreignKey as {
          onDelete: string;
        }
      ).onDelete = 'cascade';
    },
    (target) => {
      target.relations[0]!.relationColumn.physicalName = `${target.relations[0]!.relationColumn.physicalName}_changed`;
    },
  ];
  for (const mutate of mutations) {
    const candidate = structuredClone(previous);
    mutate(candidate);
    const result = buildStorageTransitionEnvelope(
      packageRevision,
      previous,
      candidate,
      transitionBinding(),
    );
    assert.ok('diagnostic' in result);
    if (!('diagnostic' in result)) continue;
    assert.deepEqual(
      {
        code: result.diagnostic.code,
        path: result.diagnostic.path,
        subjectId: result.diagnostic.subjectId,
      },
      {
        code: 'COMPILER_STORAGE_RELATION_MUTATION_UNSUPPORTED',
        path: '$.relations',
        subjectId: relationId,
      },
    );
  }
});

test('a released required relation widens through one relaxNotNull element', () => {
  const requiredDefinition = ordinaryModuleV1() as {
    relations: Array<Record<string, unknown>>;
  };
  requiredDefinition.relations.push(secondaryParentRelation(true));
  const optionalDefinition = ordinaryModuleV1() as {
    relations: Array<Record<string, unknown>>;
  };
  optionalDefinition.relations.push(secondaryParentRelation(false));

  const first = mustCompile(input(requiredDefinition));
  const second = mustCompile(
    input(optionalDefinition, expectedActiveReleaseFrom(first)),
  );
  const transition = projectionPayload<StorageTransitionEnvelope>(
    second,
    PROJECTION_FAMILY_IDS.storageTransition,
  );

  const relationId = `${FIXTURE_IDS.namespace}:relation.master_role_secondary_parent`;
  const physicalObjectName = physicalNameFor(
    'column',
    `${relationId}/target-record-id`,
  );
  // ONE element, and it is the whole plan. A widening that also emitted an
  // addColumn or a createIndex would mean the planner had stopped recognising
  // the relation as already-present, which is the failure this element exists
  // to remove.
  assert.deepEqual(
    transition.elements.map(({ elementId, ...entry }) => {
      void elementId;
      return entry;
    }),
    [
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
        schemaVersion: STORAGE_ELEMENT_CONTRACT_VERSION,
        scope: {
          keyColumns: ['tenant_id', 'environment_id'],
          kind: 'tenantEnvironment',
        },
        storageDomain: 'managedModule',
        storageGeneration: 'dedicatedTyped/v1',
        subjectId: relationId,
      },
    ],
  );
  // A widening is not a tightening, so it raises no debt and blocks nothing.
  assert.deepEqual(transition.tighteningDebt, []);

  const target = projectionPayload<StorageTargetPayloadV1>(
    second,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const relation = target.relations.find(
    (entry) => entry.relationId === relationId,
  );
  assert.equal(relation?.relationColumn.nullable, true);
  assert.equal(relation?.relationColumn.physicalName, physicalObjectName);
});

test('a widening that also moves archiveBehavior is refused', () => {
  // Round-1 finding F1. `relaxesRelationRequiredness` used to delegate to
  // `sameRelationShape`, whose comparison object is a HAND-MAINTAINED SUBSET
  // that omits `archiveBehavior` as a legacy bridge. The carve-out inherited
  // the omission, so this transition was ADMITTED as a pure widening and the
  // provider then refused the same release at PREPARE with
  // LIVE_SET_SHAPE_CONFLICT -- the compiler emitting what its own materializer
  // rejects.
  const requiredDefinition = ordinaryModuleV1() as {
    relations: Array<Record<string, unknown>>;
  };
  requiredDefinition.relations.push(secondaryParentRelation(true));
  const packageRevision = normalizeApplicationPackage(requiredDefinition);
  const previous = lowerStorageTargetV1(packageRevision);
  const relationId = `${FIXTURE_IDS.namespace}:relation.master_role_secondary_parent`;
  const subject = previous.relations.find(
    (entry) => entry.relationId === relationId,
  )!;
  assert.equal(subject.relationColumn.nullable, false);
  assert.equal(subject.archiveBehavior, 'retainReference');

  const candidate = structuredClone(previous);
  const moved = candidate.relations.find(
    (entry) => entry.relationId === relationId,
  )!;
  moved.relationColumn.nullable = true;
  moved.archiveBehavior = 'restrict';

  const result = buildStorageTransitionEnvelope(
    packageRevision,
    previous,
    candidate,
    transitionBinding(),
  );
  assert.ok('diagnostic' in result);
  if (!('diagnostic' in result)) return;
  assert.deepEqual(
    {
      code: result.diagnostic.code,
      path: result.diagnostic.path,
      subjectId: result.diagnostic.subjectId,
    },
    {
      code: 'COMPILER_STORAGE_RELATION_MUTATION_UNSUPPORTED',
      path: '$.relations',
      subjectId: relationId,
    },
  );

  // ... and the legacy bridge still holds: a previous root that predates the
  // property entirely is compared without it, so the widening is admitted.
  const legacyPrevious = structuredClone(previous);
  delete (
    legacyPrevious.relations.find(
      (entry) => entry.relationId === relationId,
    )! as Partial<StorageTargetPayloadV1['relations'][number]>
  ).archiveBehavior;
  const widenedOnly = structuredClone(previous);
  widenedOnly.relations.find(
    (entry) => entry.relationId === relationId,
  )!.relationColumn.nullable = true;
  const bridged = buildStorageTransitionEnvelope(
    packageRevision,
    legacyPrevious,
    widenedOnly,
    transitionBinding(),
  );
  assert.equal('diagnostic' in bridged, false);
  if ('diagnostic' in bridged) return;
  assert.deepEqual(
    bridged.elements.map((entry) => ({
      kind: entry.kind,
      subjectId: entry.subjectId,
    })),
    [{ kind: 'relaxNotNull', subjectId: relationId }],
  );
});

test('the renderer allowlist is derived from the element vocabulary and fails closed', () => {
  // Round-1 finding F3. The check named six destructive kinds and admitted
  // everything else, so the four element kinds absent from
  // `StorageRendererStatement` -- backfill, duplicateScan, tightenNotNull and
  // now relaxNotNull -- reached it as values outside its own declared type and
  // fell through. It is an allowlist now, derived from the type-forced matrix.
  const admitted = Object.keys(STORAGE_COMPATIBILITY_MATRIX);
  assert.equal(
    validateStorageRendererStatements(
      admitted.map((kind) => ({ kind }) as StorageRendererStatement),
    ).length,
    0,
  );
  // Every element kind is admitted -- including the four the renderer union
  // does not carry, which is what the provider actually hands it.
  for (const kind of [
    'backfill',
    'duplicateScan',
    'tightenNotNull',
    'relaxNotNull',
  ]) {
    assert.ok(admitted.includes(kind));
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
  ] as const;
  assert.deepEqual(
    validateStorageRendererStatements(
      destructive.map((kind) => ({ kind }) as StorageRendererStatement),
    ).map(({ code, subjectId }) => ({ code, subjectId })),
    destructive.map((kind) => ({
      code: 'COMPILER_DESTRUCTIVE_STORAGE_DDL_UNSUPPORTED',
      subjectId: kind,
    })),
  );

  // An unrecognised kind is REFUSED rather than waved through. This is the
  // fail-closed claim, and it is the assertion the manifest's mutation must
  // kill -- the round-2 review found the first version killing the admission
  // assertion above instead, which proves the opposite property.
  const unknown = validateStorageRendererStatements([
    { kind: 'createTable' },
    {
      kind: 'someFutureUnclassifiedStatement',
    } as unknown as StorageRendererStatement,
  ]);
  assert.deepEqual(
    unknown.map(({ code, subjectId }) => ({ code, subjectId })),
    [
      {
        code: 'COMPILER_DESTRUCTIVE_STORAGE_DDL_UNSUPPORTED',
        subjectId: 'someFutureUnclassifiedStatement',
      },
    ],
  );
});

test('relaxation is one-way: re-tightening a released relation is refused', () => {
  const optionalDefinition = ordinaryModuleV1() as {
    relations: Array<Record<string, unknown>>;
  };
  optionalDefinition.relations.push(secondaryParentRelation(false));
  const requiredDefinition = ordinaryModuleV1() as {
    relations: Array<Record<string, unknown>>;
  };
  requiredDefinition.relations.push(secondaryParentRelation(true));

  const packageRevision = normalizeApplicationPackage(requiredDefinition);
  const previous = lowerStorageTargetV1(
    normalizeApplicationPackage(optionalDefinition),
  );
  const candidate = lowerStorageTargetV1(packageRevision);
  const relationId = `${FIXTURE_IDS.namespace}:relation.master_role_secondary_parent`;
  assert.equal(
    previous.relations.find((entry) => entry.relationId === relationId)
      ?.relationColumn.nullable,
    true,
  );
  assert.equal(
    candidate.relations.find((entry) => entry.relationId === relationId)
      ?.relationColumn.nullable,
    false,
  );

  const result = buildStorageTransitionEnvelope(
    packageRevision,
    previous,
    candidate,
    transitionBinding(),
  );
  // The round trip is REFUSED, not planned. `tightenNotNull` is only ever
  // emitted in this planner for a column created inside the same transition,
  // with an optional backfill ahead of it, so it carries no admissibility story
  // for rows a live release already wrote as NULL under the optional relation.
  // Routing a re-tightening through it would plan a `SET NOT NULL` scan against
  // exactly the rows the relaxation made legal. Re-tightening therefore needs
  // machinery this element does not supply, and until it exists the diagnostic
  // is the honest answer.
  assert.ok('diagnostic' in result);
  if (!('diagnostic' in result)) return;
  assert.deepEqual(
    {
      code: result.diagnostic.code,
      path: result.diagnostic.path,
      subjectId: result.diagnostic.subjectId,
    },
    {
      code: 'COMPILER_STORAGE_RELATION_MUTATION_UNSUPPORTED',
      path: '$.relations',
      subjectId: relationId,
    },
  );
});

// BILLING-BINDINGS-1B (S22): a released required FIELD relaxes to optional
// through the same `relaxNotNull` element a relation uses. `DROP NOT NULL`
// rewrites no row, so every value already stored is kept; nothing else about
// the column may move in the same transition.
function relaxableNameDefinition(presence: 'required' | 'optional'): {
  fields: Array<Record<string, unknown>>;
} {
  const definition = ordinaryModuleV1() as {
    fields: Array<Record<string, unknown>>;
  };
  const name = definition.fields.find(
    (field) => field.fieldId === FIXTURE_IDS.fieldIds.parentName,
  )!;
  name.presence = presence;
  return definition;
}

test('a released required field widens through one relaxNotNull element', () => {
  const first = mustCompile(input(relaxableNameDefinition('required')));
  const second = mustCompile(
    input(
      relaxableNameDefinition('optional'),
      expectedActiveReleaseFrom(first),
    ),
  );
  const transition = projectionPayload<StorageTransitionEnvelope>(
    second,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  const fieldId = FIXTURE_IDS.fieldIds.parentName;
  const physicalObjectName = physicalNameFor('column', fieldId);
  assert.deepEqual(
    transition.elements.map(({ elementId, ...entry }) => {
      void elementId;
      return entry;
    }),
    [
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
        schemaVersion: STORAGE_ELEMENT_CONTRACT_VERSION,
        scope: {
          keyColumns: ['tenant_id', 'environment_id'],
          kind: 'tenantEnvironment',
        },
        storageDomain: 'managedModule',
        storageGeneration: 'dedicatedTyped/v1',
        subjectId: FIXTURE_IDS.entityIds.parent,
      },
    ],
  );
  assert.deepEqual(transition.tighteningDebt, []);
  const column = projectionPayload<StorageTargetPayloadV1>(
    second,
    PROJECTION_FAMILY_IDS.storageTarget,
  )
    .entities.flatMap((entity) => entity.columns)
    .find((entry) => entry.canonicalFieldId === fieldId);
  assert.equal(column?.nullable, true);
  assert.equal(column?.fieldContract.required, false);
});

test('a field relaxation that also moves anything else about the column is refused', () => {
  const previousRevision = normalizeApplicationPackage(
    relaxableNameDefinition('required'),
  );
  const previous = lowerStorageTargetV1(previousRevision);
  const fieldId = FIXTURE_IDS.fieldIds.parentName;
  const changes: Array<(field: Record<string, unknown>) => void> = [
    (field) => {
      field.fieldType = {
        ...(field.fieldType as Record<string, unknown>),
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
    change(definition.fields.find((field) => field.fieldId === fieldId)!);
    const packageRevision = normalizeApplicationPackage(definition);
    const result = buildStorageTransitionEnvelope(
      packageRevision,
      previous,
      lowerStorageTargetV1(packageRevision),
      transitionBinding(),
    );
    assert.ok('diagnostic' in result, JSON.stringify(change.toString()));
    if (!('diagnostic' in result)) continue;
    assert.equal(result.diagnostic.subjectId, fieldId);
    assert.match(result.diagnostic.code, /^COMPILER_STORAGE_/u);
  }
});

test('a field relaxation that also relabels an option, or relaxes a business key, is refused', () => {
  // Each change below is invisible to the lowered column and visible only to
  // the fingerprint (an option label), or excluded by name (a business key).
  const relaxed = (
    fieldId: string,
    change: (field: Record<string, unknown>) => void,
  ) => {
    const definition = ordinaryModuleV1() as {
      fields: Array<Record<string, unknown>>;
    };
    const field = definition.fields.find((entry) => entry.fieldId === fieldId)!;
    field.presence = 'optional';
    change(field);
    return definition;
  };
  const previousRevision = normalizeApplicationPackage(ordinaryModuleV1());
  const previous = lowerStorageTargetV1(previousRevision);
  for (const [fieldId, change] of [
    [
      FIXTURE_IDS.fieldIds.childRole,
      (field: Record<string, unknown>) => {
        const type = field.fieldType as {
          options: Array<{ label: string }>;
        };
        type.options[0]!.label = 'Proprietor';
      },
    ],
    [FIXTURE_IDS.fieldIds.parentNumber, () => undefined],
  ] as const) {
    const packageRevision = normalizeApplicationPackage(
      relaxed(fieldId, change),
    );
    const result = buildStorageTransitionEnvelope(
      packageRevision,
      previous,
      lowerStorageTargetV1(packageRevision),
      transitionBinding(),
    );
    assert.ok('diagnostic' in result, `${fieldId} relaxation was planned`);
    if (!('diagnostic' in result)) continue;
    assert.deepEqual(
      [result.diagnostic.code, result.diagnostic.subjectId],
      ['COMPILER_STORAGE_RETYPE_UNSUPPORTED', fieldId],
    );
  }
});

test('field relaxation is one-way: re-tightening a released field is refused', () => {
  const packageRevision = normalizeApplicationPackage(
    relaxableNameDefinition('required'),
  );
  const previous = lowerStorageTargetV1(
    normalizeApplicationPackage(relaxableNameDefinition('optional')),
  );
  const result = buildStorageTransitionEnvelope(
    packageRevision,
    previous,
    lowerStorageTargetV1(packageRevision),
    transitionBinding(),
  );
  assert.ok('diagnostic' in result);
  if (!('diagnostic' in result)) return;
  assert.deepEqual(
    [result.diagnostic.code, result.diagnostic.subjectId],
    ['COMPILER_STORAGE_RETYPE_UNSUPPORTED', FIXTURE_IDS.fieldIds.parentName],
  );
});

test('a field-origin relation column is never widened from the relation side', () => {
  const packageRevision = normalizeApplicationPackage(
    inventoryModuleDefinition(),
  );
  const previous = lowerStorageTargetV1(packageRevision);
  const fieldOrigin = previous.relations.filter(
    (relation) =>
      relation.relationColumn.origin === 'field' &&
      !relation.relationColumn.nullable,
  );
  // The inventory module is the only definition in the tree that lowers
  // field-origin relations, so an empty set here means the exclusion below is
  // being asserted against nothing.
  assert.ok(fieldOrigin.length > 0);

  for (const subject of fieldOrigin) {
    const candidate = structuredClone(previous);
    candidate.relations.find(
      (relation) => relation.relationId === subject.relationId,
    )!.relationColumn.nullable = true;
    const result = buildStorageTransitionEnvelope(
      packageRevision,
      previous,
      candidate,
      transitionBinding(),
    );
    // Their physical column is an ordinary entity column, whose NOT NULL comes
    // from `entity.columns` and is what `createManagedTable` renders on a fresh
    // install. Widening from the relation side would drop the constraint for a
    // migrating tenant while a fresh install of the same release still creates
    // it NOT NULL: one release, two physical shapes.
    assert.ok('diagnostic' in result);
    if (!('diagnostic' in result)) continue;
    assert.equal(
      result.diagnostic.code,
      'COMPILER_STORAGE_RELATION_MUTATION_UNSUPPORTED',
    );
    assert.equal(result.diagnostic.subjectId, subject.relationId);
  }
});

test('the PR-2 metadata bridge adds enum checks without retyping persisted columns', () => {
  const packageRevision = normalizeApplicationPackage(ordinaryModuleV1());
  const current = lowerStorageTargetV1(packageRevision);
  const previous = structuredClone(current) as StorageTargetPayloadV1;
  for (const entity of previous.entities) {
    delete (entity as Partial<typeof entity>).checkConstraints;
    for (const column of entity.columns) {
      delete (column as Partial<typeof column>).fieldContract;
    }
  }
  for (const relation of previous.relations) {
    delete (relation as Partial<typeof relation>).archiveBehavior;
  }

  const candidate = lowerStorageTargetV1(packageRevision, previous);
  const result = buildStorageTransitionEnvelope(
    packageRevision,
    previous,
    candidate,
    transitionBinding(),
  );
  assert.equal('diagnostic' in result, false);
  if ('diagnostic' in result) return;
  assert.deepEqual(
    result.elements.map((element) => ({
      fieldId: element.fieldId,
      kind: element.kind,
      subjectId: element.subjectId,
    })),
    [
      {
        fieldId: FIXTURE_IDS.fieldIds.childRole,
        kind: 'addNotValidConstraint',
        subjectId: FIXTURE_IDS.entityIds.child,
      },
    ],
  );
});

test('the compatibility matrix is closed and old-writes-may-reject is never additive', () => {
  assert.deepEqual(Object.keys(STORAGE_COMPATIBILITY_MATRIX).sort(), [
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
  for (const cell of Object.values(STORAGE_COMPATIBILITY_MATRIX)) {
    if (cell.oldWrite === 'mayReject') {
      assert.equal(cell.admission, 'blockingWhileAffectedWritersLive');
    }
  }
});

test('backfill completeness cannot become load-bearing', () => {
  const first = mustCompile(input(ordinaryModuleV1()));
  const admissible = ordinaryModuleV2() as {
    fields: Array<Record<string, unknown>>;
  };
  const admissibleField = admissible.fields.find(
    (field) => field.fieldId === FIXTURE_IDS.fieldIds.parentNotes,
  )!;
  admissibleField.defaultSemantics = 'coalesceAtRead';
  admissibleField.defaultValue = {
    kind: 'textValue',
    schemaVersion: FIXTURE_LANGUAGE_VERSION,
    value: '',
  };
  admissibleField.storageEvolution = {
    kind: 'backfillEvolution',
    residualReadSemantics: 'coalesceAtRead',
    schemaVersion: FIXTURE_LANGUAGE_VERSION,
  };
  const admissibleResult = mustCompile(
    input(admissible, expectedActiveReleaseFrom(first)),
  );
  const admissibleTransition = projectionPayload<StorageTransitionEnvelope>(
    admissibleResult,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  const backfill = admissibleTransition.elements.find(
    (element) => element.kind === 'backfill',
  );
  const column = admissibleTransition.elements.find(
    (element) =>
      element.kind === 'addColumn' &&
      element.fieldId === FIXTURE_IDS.fieldIds.parentNotes,
  );
  assert.deepEqual(backfill?.declaredDependencyIds, [column?.elementId]);
  assert.equal(backfill?.classification.preparationValidity, 'inAttemptOnly');

  const candidate = ordinaryModuleV2() as {
    fields: Array<Record<string, unknown>>;
  };
  const added = candidate.fields.find(
    (field) => field.fieldId === FIXTURE_IDS.fieldIds.parentNotes,
  )!;
  added.storageEvolution = {
    kind: 'backfillEvolution',
    residualReadSemantics: 'requiresCompleteness',
    schemaVersion: FIXTURE_LANGUAGE_VERSION,
  };
  const result = compileApplication(
    input(candidate, expectedActiveReleaseFrom(first)),
  );
  assert.equal(result.status, 'failed');
  assert.deepEqual(
    result.diagnostics.map(({ code, path, subjectId }) => ({
      code,
      path,
      subjectId,
    })),
    [
      {
        code: 'COMPILER_BACKFILL_INADMISSIBLE',
        path: '$.fields.storageEvolution.residualReadSemantics',
        subjectId: FIXTURE_IDS.fieldIds.parentNotes,
      },
    ],
  );
});

test('destructive renderer statements fail the compiler-owned allowlist', () => {
  const diagnostics = validateStorageRendererStatements([
    { kind: 'createTable' },
    { kind: 'onDeleteCascade' },
    { kind: 'deleteCapableTrigger' },
    { kind: 'deleteCapableRule' },
    { kind: 'truncateTable' },
    { kind: 'removePartition' },
    { kind: 'dropBusinessObject' },
  ]);
  assert.deepEqual(
    diagnostics.map(({ code, subjectId }) => ({ code, subjectId })),
    [
      ['onDeleteCascade', 1],
      ['deleteCapableTrigger', 2],
      ['deleteCapableRule', 3],
      ['truncateTable', 4],
      ['removePartition', 5],
      ['dropBusinessObject', 6],
    ].map(([subjectId]) => ({
      code: 'COMPILER_DESTRUCTIVE_STORAGE_DDL_UNSUPPORTED',
      subjectId,
    })),
  );
});

function input(
  definition: unknown,
  expectedActiveRelease: CompilerInput['expectedActiveRelease'] = null,
): CompilerInput {
  const normalized = normalizeApplicationPackage(definition);
  return {
    dependencies: [],
    expectedActiveRelease,
    kind: 'compilerInput',
    limits: { ...DEFAULT_COMPILER_LIMITS },
    normalizedDefinitionBytes: new TextEncoder().encode(
      canonicalize(normalized),
    ),
    // Version-from-artifact: the profile follows the definition's own declared
    // version, never a pinned constant. Supported profiles differ only in these
    // two fields, so this reconstructs exactly the supported profile for it.
    profile: {
      ...MODULE_COMPILER_PROFILE,
      languageVersion: normalized.languageVersion,
      normalizationProfileVersion: normalized.normalizationProfileVersion,
    },
  };
}

function mustCompile(
  compilerInput: CompilerInput,
  projectionSchedule: 'canonical' | 'interleaved' | 'reverse' = 'canonical',
): CompileSuccess {
  const result = compileApplication(compilerInput, { projectionSchedule });
  if (result.status !== 'compiled')
    throw new Error(JSON.stringify(result.diagnostics));
  return result;
}

function projectionPayload<T>(
  compiled: CompileSuccess,
  familyId: ProjectionFamilyId,
): T {
  const manifest = projectionManifest(compiled, familyId);
  const chunk = compiled.bundle.artifacts.find(
    (entry) => entry.contentHash === manifest.chunks[0]?.contentHash,
  )!;
  return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes)) as T;
}

function projectionReference(
  compiled: CompileSuccess,
  familyId: ProjectionFamilyId,
) {
  return compiled.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === familyId,
  )!;
}

function projectionManifest(
  compiled: CompileSuccess,
  familyId: ProjectionFamilyId,
): ProjectionManifestEnvelope {
  const reference = projectionReference(compiled, familyId);
  const manifestArtifact = compiled.bundle.artifacts.find(
    (entry) => entry.contentHash === reference.artifactRoot,
  )!;
  return JSON.parse(
    new TextDecoder().decode(manifestArtifact.canonicalBytes),
  ) as ProjectionManifestEnvelope;
}

function structuralTransition(transition: StorageTransitionEnvelope): unknown {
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

function secondaryParentRelation(required: boolean): Record<string, unknown> {
  return {
    archiveBehavior: 'retainReference',
    cardinality: 'manyToOne',
    foreignKeyActions: {
      onDelete: 'restrict',
      onUpdate: 'restrict',
      schemaVersion: FIXTURE_LANGUAGE_VERSION,
    },
    joinEligibility: 'query',
    kind: 'relationDefinition',
    orderKey: 20,
    ownership: 'reference',
    relationId: `${FIXTURE_IDS.namespace}:relation.master_role_secondary_parent`,
    required,
    schemaVersion: FIXTURE_LANGUAGE_VERSION,
    sourceEntity: {
      kind: 'entityReference',
      schemaVersion: FIXTURE_LANGUAGE_VERSION,
      targetId: FIXTURE_IDS.entityIds.child,
    },
    targetEntity: {
      kind: 'entityReference',
      schemaVersion: FIXTURE_LANGUAGE_VERSION,
      targetId: FIXTURE_IDS.entityIds.parent,
    },
  };
}

function definitionWithParentFamily(familyId: string): unknown {
  return replaceExactString(
    ordinaryModuleV2(),
    FIXTURE_IDS.entityIds.parent,
    `${FIXTURE_IDS.namespace}:entity.${familyId}`,
  );
}

function definitionWithFamilies(
  parentFamilyId: string,
  childFamilyId: string,
): unknown {
  return replaceExactString(
    replaceExactString(
      ordinaryModuleV2(),
      FIXTURE_IDS.entityIds.parent,
      `${FIXTURE_IDS.namespace}:entity.${parentFamilyId}`,
    ),
    FIXTURE_IDS.entityIds.child,
    `${FIXTURE_IDS.namespace}:entity.${childFamilyId}`,
  );
}

function replaceExactString(value: unknown, from: string, to: string): unknown {
  if (value === from) return to;
  if (Array.isArray(value)) {
    return value.map((entry) => replaceExactString(entry, from, to));
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        replaceExactString(entry, from, to),
      ]),
    );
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

function permute<T>(values: T[], seed: number): T[] {
  const result = [...values];
  let state = seed >>> 0;
  for (let index = result.length - 1; index > 0; index -= 1) {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    const target = state % (index + 1);
    [result[index], result[target]] = [result[target]!, result[index]!];
  }
  return result;
}
