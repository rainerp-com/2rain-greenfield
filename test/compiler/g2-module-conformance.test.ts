import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { dropDanglingReadModels } from '../helpers/drop-dangling-read-models.js';

import {
  ADOPTED_LANGUAGE_VERSION,
  CanonicalModelError,
  LANGUAGE_VERSION,
  LANGUAGE_VERSIONS,
  NORMALIZATION_PROFILE_VERSIONS,
  NORMALIZATION_PROFILE_VERSION,
  PREVIOUS_LANGUAGE_VERSION,
  PREVIOUS_NORMALIZATION_PROFILE_VERSION,
  PROMOTE_STORAGE_CLASS_CAPABILITY_ID,
  canonicalAuthoredProjection,
  canonicalize,
  normalizeApplicationPackage,
  type SurfaceComposition,
  type SurfaceDocumentEditor,
  type SurfaceLauncher,
} from '../../packages/canonical-model/src/index.js';
import {
  DEFAULT_COMPILER_LIMITS,
  MODULE_COMPILER_PROFILE,
  PROJECTION_FAMILY_IDS,
  compileApplication,
  compileApplicationRelease,
  diffCompiledReleases,
  executeVerificationPlan,
  expectedActiveReleaseFrom,
  requiredProjectionFamily,
  validateExecutedVerificationPlan,
  type CompileResult,
  type CompileSuccess,
  type CompilerInput,
  type ExecutedVerificationResult,
  type ProjectionFamilyId,
  type ProjectionManifestEnvelope,
  type StorageTargetPayloadV1,
  type StorageTransitionEnvelope,
  type VerificationPlanPayloadV1,
} from '../../packages/compiler/src/index.js';
import {
  FIXTURE_IDS,
  FIXTURE_LANGUAGE_VERSION,
  ordinaryModuleV1,
  ordinaryModuleV2,
} from '../fixtures/g2/module-conformance/definitions.js';
import { registerInventoryContractCases } from './inventory-contract.cases.js';
import { V3_AGGREGATE_IDS, v3AggregateModule } from './v3-definition.js';
import {
  validateUnboundPermissionAcknowledgement,
  type UnboundPermissionAcknowledgementSubject,
} from '../../packages/compiler/src/conformance.js';
import type { CompilerExecutionOptions } from '../../packages/compiler/src/protocol.js';
import { APPLICATION_NAMESPACE } from '../../packages/domain/src/app/builder.js';
import { composedApplicationDefinition } from '../helpers/design-in-use.js';
import { catalogModuleDefinition } from '../../packages/domain/src/catalog/index.js';
import {
  narrowAcknowledgementToDeclared,
  readAcknowledgementDocument,
  readRetainableAcknowledgementFor,
  readUnboundPermissionAcknowledgementFor,
} from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS } from '../../packages/postgres-provider/src/current-policy.js';

registerInventoryContractCases((name, run) => test(name, run));

/** Canonical refusals are failed compilations with a decode diagnostic, not internal errors. */
function assertCanonicalRefusal(result: CompileResult): void {
  assert.equal(result.status, 'failed');
  assert.ok(result.diagnostics.length > 0);
  for (const diagnostic of result.diagnostics) {
    assert.equal(diagnostic.code, 'CANON_SCHEMA_INVALID');
    assert.equal(diagnostic.phase, 'decodeSchemaCheck');
  }
}

test('INTERACT-1 compiles declared stock impacts and refuses an unavailable stock field', () => {
  const normalized = normalizeApplicationPackage(
    composedApplicationDefinition(),
  );
  const compiled = mustCompile(inputNormalized(normalized));
  const surfaces = projectionPayload<{
    surfaces: Array<{ surfaceId: string; composition?: SurfaceComposition }>;
  }>(compiled, PROJECTION_FAMILY_IDS.surfaceManifest).surfaces;
  const purchase = surfaces.find(
    (surface) =>
      surface.surfaceId === 'northstar.app:surface.purchase_order_detail',
  );
  assert.equal(
    purchase?.composition?.actions.find(
      (action) =>
        action.actionId === 'northstar.app:action.receive_lines_known',
    )?.stockImpacts?.[0]?.onHand,
    'increase',
  );
  const invalid = structuredClone(normalized);
  const surface = invalid.surfaces.find(
    (candidate) =>
      candidate.surfaceId === 'northstar.app:surface.purchase_order_detail',
  );
  assert.ok(surface && 'composition' in surface && surface.composition);
  const action = (surface.composition as SurfaceComposition).actions.find(
    (candidate) =>
      candidate.actionId === 'northstar.app:action.receive_lines_known',
  );
  assert.ok(action?.stockImpacts?.[0]);
  const impact = action.stockImpacts[0];
  impact.fields.onHand =
    'northstar.app:field.missing_stock_quantity' as typeof impact.fields.onHand;
  assertCanonicalRefusal(compileApplication(inputNormalized(invalid)));
  const invalidRows = structuredClone(normalized);
  const stockDocument = invalidRows.surfaces.find(
    (candidate) =>
      candidate.surfaceId ===
      'northstar.app:surface.inventory_transaction_detail',
  );
  assert.ok(
    stockDocument &&
      'composition' in stockDocument &&
      stockDocument.composition,
  );
  const posting = (
    stockDocument.composition as SurfaceComposition
  ).actions.find(
    (candidate) =>
      candidate.actionId === 'northstar.app:action.inventory_post_adjustment',
  )!;
  assert.equal(
    posting.stockImpacts?.[0]?.datasetId,
    'northstar.app:dataset.inventory_transaction_inventory_transaction_line',
  );
  const itemImpact = posting.stockImpacts![0]!;
  itemImpact.datasetId =
    'northstar.app:dataset.missing_stock_lines' as typeof itemImpact.datasetId;
  assertCanonicalRefusal(compileApplication(inputNormalized(invalidRows)));
});

test('INTERACT-1 compiles row defaults and picker details and refuses missing sources', () => {
  const normalized = normalizeApplicationPackage(
    composedApplicationDefinition(),
  );
  const compiled = mustCompile(inputNormalized(normalized));
  const surfaces = projectionPayload<{
    surfaces: Array<{
      surfaceId: string;
      documentEditor?: SurfaceDocumentEditor;
      composition?: SurfaceComposition;
    }>;
  }>(compiled, PROJECTION_FAMILY_IDS.surfaceManifest).surfaces;
  const form = surfaces.find(
    (surface) => surface.surfaceId === 'northstar.app:surface.sales_order_form',
  )!;
  assert.equal(
    form.documentEditor?.lineFields.find((field) => field.reference?.details)
      ?.reference?.details?.listSurfaceId,
    'northstar.app:surface.item_stock_list',
  );
  const purchase = surfaces.find(
    (surface) =>
      surface.surfaceId === 'northstar.app:surface.purchase_order_detail',
  )!;
  assert.ok(
    purchase.composition?.actions.some((action) =>
      action.inputs.some((input) => input.defaultFrom?.source === 'selected'),
    ),
  );
  for (const kind of ['details', 'default'] as const) {
    const invalid = structuredClone(normalized);
    if (kind === 'details') {
      const surface = invalid.surfaces.find(
        (candidate) =>
          candidate.surfaceId === 'northstar.app:surface.sales_order_form',
      )!;
      assert.ok('documentEditor' in surface && surface.documentEditor);
      const detail = (
        surface.documentEditor as SurfaceDocumentEditor
      ).lineFields.find((field) => field.reference?.details)!.reference!
        .details!.values[0]!;
      detail.fieldId =
        'northstar.app:field.missing_picker_price' as typeof detail.fieldId;
    } else {
      const surface = invalid.surfaces.find(
        (candidate) =>
          candidate.surfaceId === 'northstar.app:surface.purchase_order_detail',
      )!;
      assert.ok('composition' in surface && surface.composition);
      const input = (surface.composition as SurfaceComposition).actions
        .flatMap((action) => action.inputs)
        .find((input) => input.defaultFrom?.source === 'selected')!;
      const from = input.defaultFrom!;
      from.field =
        'northstar.app:field.missing_row_default' as typeof from.field;
    }
    assertCanonicalRefusal(compileApplication(inputNormalized(invalid)));
  }
});

test('INTERACT-1 compiles a queue preview and refuses a record page of another entity', () => {
  const normalized = normalizeApplicationPackage(
    composedApplicationDefinition(),
  );
  const compiled = mustCompile(inputNormalized(normalized));
  const surfaces = projectionPayload<{
    surfaces: Array<{ surfaceId: string; launcher?: SurfaceLauncher }>;
  }>(compiled, PROJECTION_FAMILY_IDS.surfaceManifest).surfaces;
  assert.equal(
    surfaces.find(
      (surface) =>
        surface.surfaceId === 'northstar.app:surface.inventory_today',
    )?.launcher?.tiles[0]?.preview?.recordSurface,
    'northstar.app:surface.purchase_order_detail',
  );
  const invalid = structuredClone(normalized);
  const today = invalid.surfaces.find(
    (surface) => surface.surfaceId === 'northstar.app:surface.inventory_today',
  );
  assert.ok(today && 'launcher' in today && today.launcher);
  const launcher = today.launcher as SurfaceLauncher;
  const preview = launcher.tiles[0]!.preview!;
  preview.recordSurface =
    'northstar.app:surface.sales_order_detail' as typeof preview.recordSurface;
  assertCanonicalRefusal(compileApplication(inputNormalized(invalid)));
});

test('INTERACT-1 compiles saveThen and refuses an operation on another document', () => {
  const normalized = normalizeApplicationPackage(
    composedApplicationDefinition(),
  );
  const compiled = mustCompile(inputNormalized(normalized));
  const surfaces = projectionPayload<{
    surfaces: Array<{
      surfaceId: string;
      documentEditor?: SurfaceDocumentEditor;
    }>;
  }>(compiled, PROJECTION_FAMILY_IDS.surfaceManifest).surfaces;
  assert.equal(
    surfaces.find(
      (surface) =>
        surface.surfaceId === 'northstar.app:surface.purchase_order_form',
    )?.documentEditor?.saveThen?.operationId,
    'northstar.app:operation.purchase_order_release',
  );
  const invalid = structuredClone(normalized);
  const form = invalid.surfaces.find(
    (surface) =>
      surface.surfaceId === 'northstar.app:surface.purchase_order_form',
  );
  assert.ok(form && 'documentEditor' in form && form.documentEditor);
  const editor = form.documentEditor as SurfaceDocumentEditor;
  const followUp = editor.saveThen!;
  followUp.operationId =
    'northstar.app:operation.sales_order_release' as typeof followUp.operationId;
  assertCanonicalRefusal(compileApplication(inputNormalized(invalid)));
});

test('ordinary v1 and v2 parent/child definitions compile cleanly and twice identically', () => {
  const first = mustCompile(input(ordinaryModuleV1()));
  const firstAgain = mustCompile(input(ordinaryModuleV1()));
  assert.equal(first.releaseRoot, firstAgain.releaseRoot);
  assert.deepEqual(first.bundle.artifacts, firstAgain.bundle.artifacts);

  const secondInput = input(
    ordinaryModuleV2(),
    expectedActiveReleaseFrom(first),
  );
  const second = mustCompile(secondInput);
  const secondAgain = mustCompile(secondInput);
  assert.equal(second.releaseRoot, secondAgain.releaseRoot);
  assert.deepEqual(second.bundle.artifacts, secondAgain.bundle.artifacts);

  const queryTypes = new Set(
    projectionPayload<{ queries: Array<{ queryType: string }> }>(
      second,
      PROJECTION_FAMILY_IDS.queryCatalog,
    ).queries.map((query) => query.queryType),
  );
  assert.deepEqual([...queryTypes].sort(), [
    'get',
    'list',
    'resolve',
    'search',
  ]);
  const resolveQueries = projectionPayload<{
    queries: Array<{
      queryId: string;
      queryType: string;
      resolveMatchKeys: Array<{
        authority: string;
        fieldId: string;
        matchKeyId: string;
      }>;
    }>;
  }>(second, PROJECTION_FAMILY_IDS.queryCatalog).queries.filter(
    (query) => query.queryType === 'resolve',
  );
  assert.deepEqual(
    resolveQueries.map((query) => ({
      authorities: query.resolveMatchKeys.map((key) => key.authority),
      fields: query.resolveMatchKeys.map((key) => key.fieldId),
      queryId: query.queryId,
    })),
    [
      {
        authorities: ['identifier', 'advisory'],
        fields: [
          FIXTURE_IDS.fieldIds.parentNumber,
          FIXTURE_IDS.fieldIds.parentName,
        ],
        queryId: `${FIXTURE_IDS.namespace}:query.master_resolve`,
      },
      {
        authorities: ['advisory'],
        fields: [FIXTURE_IDS.fieldIds.childRole],
        queryId: `${FIXTURE_IDS.namespace}:query.master_role_resolve`,
      },
    ],
  );
  const transitionReference = second.bundle.releaseManifest.projections.find(
    (projection) =>
      projection.familyId === PROJECTION_FAMILY_IDS.storageTransition,
  )!;
  assert.deepEqual(
    {
      languageVersion: first.bundle.releaseManifest.languageVersion,
      normalizationProfileVersion:
        first.bundle.releaseManifest.normalizationProfileVersion,
      transitionSchemaVersion: transitionReference.payloadSchemaVersion,
      v1ProjectionFamilies: first.bundle.releaseManifest.projections.map(
        (projection) => projection.familyId,
      ),
      v1ReleaseRoot: first.releaseRoot,
      v2ReleaseRoot: second.releaseRoot,
    },
    JSON.parse(
      readFileSync(
        'test/fixtures/g2/module-conformance/v1-v2.release.structural.golden.json',
        'utf8',
      ),
    ),
  );
});

test('compiler-derived conformance names the entity and missing family', () => {
  const candidate = ordinaryModuleV1() as {
    queries: Array<{ queryId: string }>;
  } & Record<string, unknown>;
  candidate.queries = candidate.queries.filter(
    (query) =>
      query.queryId !== `${FIXTURE_IDS.namespace}:query.master_role_search`,
  );
  const result = compileApplication(input(candidate));
  assert.equal(result.status, 'failed');
  assert.deepEqual(structuralDiagnostics(result), [
    {
      code: 'COMPILER_SEARCH_QUERY_REQUIRED',
      path: '$.entities.searchQuery',
      subjectId: FIXTURE_IDS.entityIds.child,
    },
  ]);
});

test('executable conformance survives serialization and rejects missing or tampered results', async () => {
  const compiled = mustCompile(input(ordinaryModuleV1()));
  const plan = projectionPayload<VerificationPlanPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.verificationPlan,
  );
  const binding = {
    artifactClosureDigest: 'a'.repeat(64),
    providerRunId: 'compiler-durable-round-trip',
    releaseRoot: 'b'.repeat(64),
    verificationPlanArtifactRoot: 'c'.repeat(64),
    verificationPlanSemanticDigest: 'd'.repeat(64),
  };
  const executed = await executeVerificationPlan(plan, binding, (scenario) => ({
    negativeProbe:
      scenario.probePolarity === 'positiveAndNegative'
        ? { observed: 'negative', scenarioId: scenario.scenarioId }
        : undefined,
    positiveProbe: { observed: 'positive', scenarioId: scenario.scenarioId },
  }));
  const serialized = JSON.parse(JSON.stringify(executed)) as typeof executed;
  const expectedBinding = {
    artifactClosureDigest: binding.artifactClosureDigest,
    releaseRoot: binding.releaseRoot,
    verificationPlanArtifactRoot: binding.verificationPlanArtifactRoot,
    verificationPlanSemanticDigest: binding.verificationPlanSemanticDigest,
  };
  assert.deepEqual(
    validateExecutedVerificationPlan(plan, serialized, expectedBinding),
    { diagnostics: [], status: 'passed' },
  );

  const differentlyRooted = validateExecutedVerificationPlan(plan, serialized, {
    ...expectedBinding,
    releaseRoot: 'e'.repeat(64),
  });
  assert.equal(differentlyRooted.status, 'failed');
  assert.equal(
    differentlyRooted.diagnostics.some(
      (diagnostic) => diagnostic.code === 'VERIFICATION_RESULT_SET_INVALID',
    ),
    true,
  );

  const next = mustCompile(
    input(ordinaryModuleV2(), expectedActiveReleaseFrom(compiled)),
  );
  const nextPlan = projectionPayload<VerificationPlanPayloadV1>(
    next,
    PROJECTION_FAMILY_IDS.verificationPlan,
  );
  const stale = validateExecutedVerificationPlan(nextPlan, serialized);
  assert.equal(stale.status, 'failed');
  assert.ok(
    stale.diagnostics.some(
      (diagnostic) =>
        diagnostic.code === 'VERIFICATION_RESULT_SET_INVALID' ||
        diagnostic.code === 'VERIFICATION_EXECUTED_RESULT_MISSING' ||
        diagnostic.code === 'VERIFICATION_EXECUTED_RESULT_UNDECLARED',
    ),
  );

  const labelsOnly = validateExecutedVerificationPlan(plan, {
    ...serialized,
    resultSetDigest: '0'.repeat(64),
    results: [],
  });
  assert.equal(labelsOnly.status, 'failed');
  assert.equal(
    labelsOnly.diagnostics.filter(
      (diagnostic) =>
        diagnostic.code === 'VERIFICATION_EXECUTED_RESULT_MISSING',
    ).length,
    plan.scenarios.length,
  );

  const partial = validateExecutedVerificationPlan(plan, {
    ...serialized,
    results: serialized.results.slice(1),
  });
  assert.equal(partial.status, 'failed');
  assert.equal(
    partial.diagnostics.filter(
      (diagnostic) =>
        diagnostic.code === 'VERIFICATION_EXECUTED_RESULT_MISSING',
    ).length,
    1,
  );

  const tamperedResult = validateExecutedVerificationPlan(plan, {
    ...serialized,
    results: serialized.results.map((result, index) =>
      index === 0
        ? ({
            ...result,
            positiveProbeDigest: '1'.repeat(64),
          } satisfies ExecutedVerificationResult)
        : result,
    ),
  });
  assert.equal(tamperedResult.status, 'failed');
  assert.equal(
    tamperedResult.diagnostics.some(
      (diagnostic) => diagnostic.code === 'VERIFICATION_RESULT_SET_INVALID',
    ),
    true,
  );

  for (const forbidden of [
    { skipVerification: true },
    { sampleSize: 1 },
    { timeBoxMs: 1 },
  ]) {
    await assert.rejects(
      executeVerificationPlan(plan, { ...binding, ...forbidden }, () => ({
        positiveProbe: true,
      })),
      /command is closed/,
    );
  }
});

test('parent-scoped children receive the complete Q0/O0 and surface quartet', () => {
  const compiled = mustCompile(input(ordinaryModuleV1()));
  const queries = projectionPayload<{
    queries: Array<{ queryType: string; sourceEntityId: string }>;
  }>(compiled, PROJECTION_FAMILY_IDS.queryCatalog).queries.filter(
    (query) => query.sourceEntityId === FIXTURE_IDS.entityIds.child,
  );
  assert.deepEqual(queries.map((query) => query.queryType).sort(), [
    'get',
    'list',
    'resolve',
    'search',
  ]);
  const operations = projectionPayload<{
    operations: Array<{
      effect: { entity: { targetId: string }; kind: string };
    }>;
  }>(compiled, PROJECTION_FAMILY_IDS.operationCatalog).operations.filter(
    (operation) =>
      operation.effect.entity?.targetId === FIXTURE_IDS.entityIds.child,
  );
  assert.deepEqual(
    operations.map((operation) => operation.effect.kind).sort(),
    [
      'archiveRecordEffect',
      'createRecordEffect',
      'restoreRecordEffect',
      'updateRecordEffect',
    ],
  );
  const surfaces = projectionPayload<{
    surfaces: Array<{ surfaceId: string; surfaceRole: string }>;
  }>(compiled, PROJECTION_FAMILY_IDS.surfaceManifest).surfaces.filter(
    (surface) => surface.surfaceId.includes('master_role'),
  );
  assert.deepEqual(surfaces.map((surface) => surface.surfaceRole).sort(), [
    'form',
    'list',
    'record',
  ]);
  const agent = projectionPayload<{
    operations: Array<{ operationId: string }>;
    queries: Array<{ queryId: string }>;
  }>(compiled, PROJECTION_FAMILY_IDS.agentDiscovery);
  assert.equal(
    agent.queries.filter((query) => query.queryId.includes('master_role_'))
      .length,
    4,
  );
  assert.equal(
    agent.operations.filter((operation) =>
      operation.operationId.includes('master_role_'),
    ).length,
    4,
  );
});

test('compiled field/input contracts and enum defenses preserve declared semantics generically', () => {
  const compiled = mustCompile(input(ordinaryModuleV1()));
  const operations = projectionPayload<{
    operations: Array<{
      inputContract?: {
        closedArgumentKeys: string[];
        fields: Array<{
          classification: string;
          enumOptionIds: string[];
          fieldId: string;
          fieldKind: string;
          normalization: string;
          required: boolean;
          temporal: {
            precision: string | null;
            timezoneSemantics: string | null;
          };
        }>;
        schemaVersion: string;
        writableFieldIds: string[];
      };
      operationId: string;
    }>;
  }>(compiled, PROJECTION_FAMILY_IDS.operationCatalog).operations;
  const childCreate = operations.find((operation) =>
    operation.operationId.endsWith(':operation.master_role_create'),
  );
  assert.deepEqual(childCreate?.inputContract, {
    closedArgumentKeys: ['recordId', 'relations', 'values'],
    fields: [
      {
        bounds: {
          maximumLength: null,
          precision: null,
          scale: null,
        },
        classification: 'INTERNAL',
        enumOptionIds: [
          FIXTURE_IDS.optionIds.owner,
          FIXTURE_IDS.optionIds.buyer,
        ],
        fieldId: FIXTURE_IDS.fieldIds.childRole,
        fieldKind: 'enumFieldType',
        normalization: 'none',
        required: true,
        temporal: { precision: null, timezoneSemantics: null },
        writable: true,
      },
    ],
    // GREW BY `profile-v2-adoption`. This expectation compiles at the DEFAULT
    // profile, which is now v2, so the required relation carries its target and
    // the contract version names the shape it carries. `targetEntityId` is the
    // field `relation-scoped-enumeration` needs in order to resolve a picker
    // list at all: under v1 this relation input had exactly three keys and no
    // target, which is why no record picker could render against the shipped
    // application no matter how well it was built.
    //
    // The v1 shape is not lost. `relation-target-projection.test.ts` pins it
    // literally at an explicit v1 profile, because recorded lineage entries 0-8
    // must keep reproducing it.
    relationInputs: [
      {
        archiveBehavior: 'restrict',
        relationId: `${FIXTURE_IDS.namespace}:relation.master_role_parent`,
        required: true,
        targetEntityId: FIXTURE_IDS.entityIds.parent,
      },
    ],
    schemaVersion: 'northstar.module-input-contract/v3',
    writableFieldIds: [FIXTURE_IDS.fieldIds.childRole],
  });
  const parentCreate = operations.find((operation) =>
    operation.operationId.endsWith(':operation.master_create'),
  );
  assert.equal(
    parentCreate?.inputContract?.fields.find(
      (field) => field.fieldId === FIXTURE_IDS.fieldIds.parentNumber,
    )?.normalization,
    'unicodeCaseFoldNoCompatibilityNormalization',
  );

  const storage = projectionPayload<StorageTargetPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const child = storage.entities.find(
    (entity) => entity.entityId === FIXTURE_IDS.entityIds.child,
  );
  const childRole = child?.columns.find(
    (column) => column.canonicalFieldId === FIXTURE_IDS.fieldIds.childRole,
  );
  assert.deepEqual(childRole?.fieldContract, {
    bounds: { maximumLength: null, precision: null, scale: null },
    enumOptionIds: [FIXTURE_IDS.optionIds.buyer, FIXTURE_IDS.optionIds.owner],
    fieldId: FIXTURE_IDS.fieldIds.childRole,
    fieldKind: 'enumFieldType',
    normalization: 'none',
    required: true,
    schemaVersion: 'northstar.module-field-contract/v1',
    temporal: { precision: null, timezoneSemantics: null },
    writable: true,
  });
  assert.deepEqual(child?.checkConstraints, [
    {
      canonicalFieldId: FIXTURE_IDS.fieldIds.childRole,
      checkKind: 'enumDomain',
      enumOptionIds: [FIXTURE_IDS.optionIds.buyer, FIXTURE_IDS.optionIds.owner],
      physicalName: child?.checkConstraints[0]?.physicalName,
      validated: false,
    },
  ]);
  assert.equal(storage.relations[0]?.archiveBehavior, 'restrict');

  const temporalCompiled = mustCompile(input(ordinaryModuleV2()));
  const temporalOperations = projectionPayload<{
    operations: Array<{
      inputContract?: {
        fields: Array<{
          bounds: {
            precision: number | null;
            scale: number | null;
          };
          fieldId: string;
          temporal: {
            precision: string | null;
            timezoneSemantics: string | null;
          };
        }>;
      };
      operationId: string;
    }>;
  }>(temporalCompiled, PROJECTION_FAMILY_IDS.operationCatalog).operations;
  const temporalFields = temporalOperations
    .find((operation) =>
      operation.operationId.endsWith(':operation.master_update'),
    )
    ?.inputContract?.fields.filter((field) =>
      new Set<string>([
        FIXTURE_IDS.fieldIds.parentLocalTime,
        FIXTURE_IDS.fieldIds.parentUtcInstant,
      ]).has(field.fieldId),
    )
    .map((field) => ({ fieldId: field.fieldId, temporal: field.temporal }));
  assert.deepEqual(temporalFields, [
    {
      fieldId: FIXTURE_IDS.fieldIds.parentLocalTime,
      temporal: {
        precision: 'second',
        timezoneSemantics: 'localWallTime',
      },
    },
    {
      fieldId: FIXTURE_IDS.fieldIds.parentUtcInstant,
      temporal: {
        precision: 'millisecond',
        timezoneSemantics: 'utcInstant',
      },
    },
  ]);
  assert.deepEqual(
    temporalOperations
      .find((operation) =>
        operation.operationId.endsWith(':operation.master_update'),
      )
      ?.inputContract?.fields.find(
        (field) => field.fieldId === FIXTURE_IDS.fieldIds.parentAmount,
      )?.bounds,
    { maximumLength: null, precision: 5, scale: 2 },
  );
});

test('sales compiler scenarios execute input refinements and operation/storage effects', () => {
  const compiled = mustCompile(input(composedApplicationDefinition()));
  const operations = projectionPayload<{
    operations: Array<{
      effect: Record<string, unknown>;
      inputContract: {
        fields: Array<{
          bounds: {
            maximumLength: number | null;
            precision: number | null;
            scale: number | null;
          };
          fieldId: string;
          fieldKind: string;
          required: boolean;
          writable: boolean;
        }>;
        relationInputs: Array<Record<string, unknown>>;
        writableFieldIds: string[];
      };
      operationId: string;
    }>;
  }>(compiled, PROJECTION_FAMILY_IDS.operationCatalog).operations;
  const orderCreate = operations.find((operation) =>
    operation.operationId.endsWith(':operation.sales_order_create'),
  );
  const lineCreate = operations.find((operation) =>
    operation.operationId.endsWith(':operation.sales_order_line_create'),
  );
  // Confirm is the receivables capability's (SALES-EXTRAS: it reads the
  // customer's credit), so the state transition exercised here is a draft's
  // cancel, the other driven transition.
  const release = operations.find((operation) =>
    operation.operationId.endsWith(':operation.sales_order_draft_cancel'),
  );
  const confirm = operations.find((operation) =>
    operation.operationId.endsWith(':operation.sales_order_release'),
  );
  assert.ok(orderCreate);
  assert.ok(lineCreate);
  assert.ok(release);
  assert.ok(confirm);
  assert.deepEqual(confirm.effect, {
    capability: {
      kind: 'capabilityReference',
      schemaVersion: ADOPTED_LANGUAGE_VERSION,
      targetId: 'northstar.sales:capability.receivables',
    },
    kind: 'registeredCapabilityEffect',
    schemaVersion: ADOPTED_LANGUAGE_VERSION,
  });
  assert.deepEqual(confirm.inputContract.fields, []);

  // The semantic-non-empty branch is observed from compiler output, not from
  // the authored declaration: both ordinary create operations have actual
  // writable fields, while transition input remains closed and fieldless.
  for (const create of [orderCreate, lineCreate]) {
    assert.ok(create.inputContract.fields.length > 0);
    assert.deepEqual(
      create.inputContract.writableFieldIds,
      create.inputContract.fields.map((field) => field.fieldId).sort(),
    );
  }
  assert.deepEqual(release.inputContract.fields, []);
  assert.deepEqual(release.inputContract.writableFieldIds, []);

  // Exercise the field-type refinement invariants on the emitted line input:
  // text length, exact-decimal precision/scale, requiredness and writability.
  assert.deepEqual(
    lineCreate.inputContract.fields.map((field) => ({
      bounds: field.bounds,
      fieldId: field.fieldId,
      fieldKind: field.fieldKind,
      required: field.required,
      writable: field.writable,
    })),
    [
      salesInputField(
        'line_number',
        'integerFieldType',
        true,
        null,
        null,
        null,
      ),
      salesInputField('item_id', 'textFieldType', true, 80, null, null),
      salesInputField('unit_id', 'textFieldType', true, 32, null, null),
      salesInputField(
        'ordered_quantity',
        'exactDecimalFieldType',
        true,
        null,
        38,
        18,
      ),
      // G15 resolves the stored price even when the caller omits it.
      salesInputField(
        'unit_price',
        'exactDecimalFieldType',
        false,
        null,
        38,
        18,
      ),
      // SALES-PARITY (ruling B): the list price, discount, tax code and the
      // rate frozen from it -- optional inputs of the line.
      salesInputField(
        'list_price',
        'exactDecimalFieldType',
        false,
        null,
        38,
        18,
      ),
      salesInputField(
        'discount_percent',
        'exactDecimalFieldType',
        false,
        null,
        38,
        18,
      ),
      salesInputField('tax_code_id', 'textFieldType', false, 80, null, null),
      salesInputField(
        'tax_rate_percent',
        'exactDecimalFieldType',
        false,
        null,
        38,
        18,
      ),
      // SALES-EXTRAS: the price list that priced the line.
      salesInputField('price_list_id', 'textFieldType', false, 80, null, null),
      salesInputField('price_basis', 'textFieldType', false, 80, null, null),
      salesInputField(
        'price_source_row_id',
        'textFieldType',
        false,
        80,
        null,
        null,
      ),
      salesInputField(
        'price_source_revision',
        'integerFieldType',
        false,
        null,
        null,
        null,
      ),
      salesInputField(
        'price_override_actor',
        'textFieldType',
        false,
        240,
        null,
        null,
      ),
    ],
  );
  assert.deepEqual(lineCreate.inputContract.relationInputs, [
    {
      archiveBehavior: 'restrict',
      relationId: 'northstar.app:relation.sales_order_line_order',
      required: true,
      targetEntityId: 'northstar.app:entity.sales_order',
    },
  ]);

  // Operation effect lowering is exercised for both ordinary mutation and the
  // state transition; the transition has no inventory or capability effect.
  assert.equal(orderCreate.effect.kind, 'createRecordEffect');
  assert.deepEqual(release.effect, {
    entity: {
      kind: 'entityReference',
      schemaVersion: ADOPTED_LANGUAGE_VERSION,
      targetId: 'northstar.app:entity.sales_order',
    },
    fromStateId: 'northstar.app:state.sales_order_draft',
    kind: 'transitionStateEffect',
    schemaVersion: ADOPTED_LANGUAGE_VERSION,
    stateFieldId:
      'northstar.app:derived_state_field.machine.sales_order_lifecycle',
    toStateId: 'northstar.app:state.sales_order_cancelled',
    transition: {
      kind: 'transitionReference',
      schemaVersion: ADOPTED_LANGUAGE_VERSION,
      targetId: 'northstar.app:transition.sales_order_draft_cancel',
    },
  });

  // The storage semantic-effect branch is exercised on a real transition from
  // the same composed application without Sales to the shipped application.
  const prior = mustCompile(input(composedApplicationWithoutSales()));
  const candidate = mustCompile(
    input(composedApplicationDefinition(), expectedActiveReleaseFrom(prior)),
  );
  const transition = projectionPayload<StorageTransitionEnvelope>(
    candidate,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  const effects = transition.elements.map((element) => ({
    kind: element.kind,
    semanticEffect: element.classification.semanticEffect,
    subjectId: element.subjectId,
  }));
  for (const local of [
    'sales_order',
    'sales_order_line',
    'reservation',
    'reservation_balance',
    'shipment',
    'shipment_line',
    'sales_order_shipped',
  ])
    assert.ok(
      effects.some(
        (effect) =>
          effect.kind === 'createTable' &&
          effect.semanticEffect === 'additive' &&
          effect.subjectId.endsWith(`:entity.${local}`),
      ),
      `missing additive table for ${local}`,
    );
  for (const local of [
    'sales_order_line_order',
    'reservation_order_line',
    'reservation_balance_reservation',
    'shipment_order',
    'shipment_supersedes',
    'shipment_line_shipment',
    'shipment_line_order_line',
    'shipment_line_reservation',
    'sales_order_shipped_order_line',
  ])
    assert.ok(
      effects.some(
        (effect) =>
          effect.kind === 'addForeignKey' &&
          effect.semanticEffect === 'additive' &&
          effect.subjectId.endsWith(`:relation.${local}`),
      ),
      `missing additive relation for ${local}`,
    );
  assert.equal(
    effects.every((effect) =>
      ['additive', 'none'].includes(effect.semanticEffect),
    ),
    true,
  );
});

test('unsupported field classifications fail closed with one stable compiler diagnostic', () => {
  for (const classification of ['confidential', 'restricted'] as const) {
    const definition = ordinaryModuleV1() as {
      fields: Array<{ classification: string; fieldId: string }>;
    };
    const field = definition.fields[0]!;
    field.classification = classification;
    const result = compileApplication(input(definition));
    assert.equal(result.status, 'failed');
    assert.deepEqual(structuralDiagnostics(result), [
      {
        code: 'MODULE_CLASSIFICATION_UNSUPPORTED',
        path: '$.fields.classification',
        subjectId: field.fieldId,
      },
    ]);
  }

  const supported = ordinaryModuleV1() as {
    fields: Array<{ classification: string }>;
  };
  supported.fields[0]!.classification = 'public';
  assert.equal(compileApplication(input(supported)).status, 'compiled');
});

test('reporting is a sanctioned required family and has per-entity lineage', () => {
  assert.equal(
    requiredProjectionFamily('reporting'),
    PROJECTION_FAMILY_IDS.reporting,
  );
  const first = mustCompile(input(ordinaryModuleV1()));
  const reporting = projectionPayload<{
    entities: Array<{
      entityId: string;
      fields: Array<{
        fieldId: string;
        lineage: { canonicalEntityId: string; canonicalFieldId: string };
      }>;
    }>;
  }>(first, PROJECTION_FAMILY_IDS.reporting);
  assert.deepEqual(
    reporting.entities.map((entity) => entity.entityId).sort(),
    [FIXTURE_IDS.entityIds.child, FIXTURE_IDS.entityIds.parent].sort(),
  );
  for (const entity of reporting.entities) {
    for (const field of entity.fields) {
      assert.deepEqual(field.lineage, {
        canonicalEntityId: entity.entityId,
        canonicalFieldId: field.fieldId,
      });
    }
  }
  const second = mustCompile(
    input(ordinaryModuleV2(), expectedActiveReleaseFrom(first)),
  );
  assert.ok(
    diffCompiledReleases(first, second).impactCodes.includes(
      'reporting-projection-changed',
    ),
  );
});

test('adoption retains the explicit v2 and v1 compatibility authorities', () => {
  assert.equal(PREVIOUS_LANGUAGE_VERSION, 'v1');
  assert.equal(
    PREVIOUS_NORMALIZATION_PROFILE_VERSION,
    'northstar.normalization/v1',
  );
  assert.equal(LANGUAGE_VERSION, 'v2');
  assert.equal(NORMALIZATION_PROFILE_VERSION, 'northstar.normalization/v2');
  // Derived, not pinned: this control is about adoption LEAVING the older
  // authorities alone, so it must not itself name the adopted version. The
  // adopted value is pinned once, in normalization.test.ts's adoption ratchet.
  assert.equal(
    MODULE_COMPILER_PROFILE.languageVersion,
    ADOPTED_LANGUAGE_VERSION,
  );
  const legacy = replaceVersion(
    ordinaryModuleV1(),
    FIXTURE_LANGUAGE_VERSION,
    'v0-experimental',
  ) as Record<string, unknown>;
  delete legacy.impactAnalyses;
  legacy.normalizationProfileVersion =
    'northstar.normalization/v0-experimental';
  assert.throws(
    () => normalizeApplicationPackage(legacy),
    (error: unknown) =>
      error instanceof CanonicalModelError &&
      error.diagnostics.some(
        (diagnostic) =>
          diagnostic.code === 'CANON_QUERY_TYPE_VERSION_UNSUPPORTED',
      ),
  );
});

test('v3 compiles through explicit profile dispatch with the complete v2 projection structure', () => {
  const authoredV2 = replaceVersion(
    ordinaryModuleV1(),
    FIXTURE_LANGUAGE_VERSION,
    LANGUAGE_VERSION,
  ) as Record<string, unknown>;
  delete authoredV2.impactAnalyses;
  authoredV2.normalizationProfileVersion = NORMALIZATION_PROFILE_VERSION;
  const normalizedV2 = normalizeApplicationPackage(authoredV2);
  const v2Input = inputNormalized(normalizedV2);
  v2Input.profile = {
    ...MODULE_COMPILER_PROFILE,
    languageVersion: LANGUAGE_VERSION,
    normalizationProfileVersion: NORMALIZATION_PROFILE_VERSION,
  };
  const v2 = mustCompile(v2Input);

  const authoredV3 = ordinaryModuleV1();
  const authoredOperation = (
    authoredV3.operations as Array<Record<string, unknown>>
  )[0]!;
  authoredOperation.precondition = {
    kind: 'booleanPredicate',
    schemaVersion: LANGUAGE_VERSIONS.v3,
    value: false,
  };
  const normalizedV3 = normalizeApplicationPackage(authoredV3);
  const v3Input = inputNormalized(normalizedV3);
  v3Input.profile = {
    ...MODULE_COMPILER_PROFILE,
    languageVersion: LANGUAGE_VERSIONS.v3,
    normalizationProfileVersion: NORMALIZATION_PROFILE_VERSIONS.v3,
  };
  const v3 = mustCompile(v3Input);

  const v3TransitionInput = inputNormalized(
    normalizedV3,
    expectedActiveReleaseFrom(v2),
  );
  v3TransitionInput.profile = { ...v3Input.profile };
  const v3Transitioned = mustCompile(v3TransitionInput);
  const versionOnlyTransition = projectionPayload<StorageTransitionEnvelope>(
    v3Transitioned,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  assert.deepEqual(versionOnlyTransition.elements, []);

  assert.deepEqual(
    v3.bundle.releaseManifest.projections.map((entry) => entry.familyId),
    v2.bundle.releaseManifest.projections.map((entry) => entry.familyId),
  );
  for (const projection of v2.bundle.releaseManifest.projections) {
    assert.deepEqual(
      structuralShape(projectionPayload(v3, projection.familyId)),
      structuralShape(projectionPayload(v2, projection.familyId)),
      projection.familyId,
    );
  }
  assert.equal(v3.bundle.releaseManifest.languageVersion, LANGUAGE_VERSIONS.v3);
  assert.equal(
    v3.bundle.releaseManifest.normalizationProfileVersion,
    NORMALIZATION_PROFILE_VERSIONS.v3,
  );
  const operationCatalog = projectionPayload<{
    operations: Array<{ operationId: string; precondition: unknown }>;
  }>(v3, PROJECTION_FAMILY_IDS.operationCatalog);
  const normalizedPrecondition = normalizedV3.operations.find(
    (operation) => operation.operationId === authoredOperation.operationId,
  )?.precondition;
  assert.deepEqual(normalizedPrecondition, {
    kind: 'booleanPredicate',
    schemaVersion: LANGUAGE_VERSIONS.v3,
    value: false,
  });
  assert.deepEqual(
    operationCatalog.operations.find(
      (operation) => operation.operationId === authoredOperation.operationId,
    )?.precondition,
    normalizedPrecondition,
  );

  const invalidV3 = structuredClone(normalizedV3);
  invalidV3.queries.find(
    (query) => query.queryType === 'resolve',
  )!.resolveMatchKeys = [];
  const invalidInput = inputNormalized(invalidV3);
  invalidInput.profile = { ...v3Input.profile };
  const rejected = compileApplication(invalidInput);
  assert.equal(rejected.status, 'failed');
  assert.ok(
    rejected.diagnostics.some(
      (diagnostic) =>
        diagnostic.code === 'COMPILER_RESOLVE_MATCH_AUTHORITY_REQUIRED',
    ),
  );
});

test('v3 aggregate catalog metadata is derived from one canonical source', () => {
  const normalized = normalizeApplicationPackage(v3AggregateModule());
  const compilerInput = inputNormalized(normalized);
  compilerInput.profile = {
    ...MODULE_COMPILER_PROFILE,
    languageVersion: LANGUAGE_VERSIONS.v3,
    normalizationProfileVersion: NORMALIZATION_PROFILE_VERSIONS.v3,
  };
  const compiled = mustCompile(compilerInput);
  const catalog = projectionPayload<{
    queries: Array<{
      aggregate?: {
        fieldId: string;
        measureFieldType: Record<string, unknown>;
        operator: string;
        resultType: Record<string, unknown>;
        selectionId: string;
      };
      parameters?: Array<{
        parameterId: string;
        parameterType: { kind: string };
      }>;
      queryId: string;
      queryType: string;
      resultContract?: Record<string, unknown>;
    }>;
  }>(compiled, PROJECTION_FAMILY_IDS.queryCatalog);
  const aggregate = catalog.queries.find(
    (query) => query.queryId === V3_AGGREGATE_IDS.aggregateQuery,
  );
  assert.deepEqual(aggregate, {
    aggregate: {
      fieldId: FIXTURE_IDS.fieldIds.parentAmount,
      measureFieldType: {
        kind: 'exactDecimalFieldType',
        precision: 5,
        representation: 'canonicalString',
        scale: 2,
        schemaVersion: LANGUAGE_VERSIONS.v3,
      },
      operator: 'sum',
      resultType: {
        kind: 'exactDecimalAggregateResultType',
        precision: 38,
        scale: 2,
        schemaVersion: LANGUAGE_VERSIONS.v3,
      },
      selectionId: V3_AGGREGATE_IDS.aggregateSelection,
    },
    aggregatePlan: {
      costClass: 'tenantBoundedScan',
      kind: 'queryAggregateLoweringPlan',
      loweringRowId: 'northstar.query-aggregate-lowering/required-sum-v1',
      providerProbeId: 'Q1-P3b/required-sum-tenant-bounded-scan',
      schemaVersion: 'northstar.query-aggregate-lowering-plan/postgres-v1',
      sourceFieldType: {
        kind: 'exactDecimalFieldType',
        precision: 5,
        representation: 'canonicalString',
        scale: 2,
        schemaVersion: LANGUAGE_VERSIONS.v3,
      },
    },
    filter: (
      normalized.queries.find(
        (query) => query.queryId === V3_AGGREGATE_IDS.aggregateQuery,
      ) as { filter: unknown }
    ).filter,
    filterPlan: {
      costClass: 'tenantBoundedScan',
      kind: 'predicateLoweringPlan',
      positionProfileVersion: 'northstar.predicate-position-profile/v1',
      predicateDigest:
        'dcb40bb99f3a2cb9845832fa096bf3a981d26a07aec198a66a7e03d8450f1e2f',
      root: {
        kind: 'allPredicate',
        terms: [
          {
            comparisonMode: 'unicodeCaseFold',
            costClass: 'indexedFoldedEquality',
            fieldId: FIXTURE_IDS.fieldIds.parentNumber,
            kind: 'fieldComparisonPredicate',
            loweringRowId: 'northstar.predicate-lowering/folded-equality-v1',
            operator: 'equals',
            sourceFieldType: {
              kind: 'textFieldType',
              maximumLength: 40,
              schemaVersion: LANGUAGE_VERSIONS.v3,
            },
            value: {
              kind: 'queryParameterReference',
              parameterId: V3_AGGREGATE_IDS.stockParameter,
              schemaVersion: LANGUAGE_VERSIONS.v3,
            },
          },
          {
            comparisonMode: 'binary',
            costClass: 'tenantBoundedScan',
            fieldId: FIXTURE_IDS.fieldIds.parentUtcInstant,
            kind: 'fieldComparisonPredicate',
            loweringRowId:
              'northstar.predicate-lowering/parameterized-comparison-v1',
            operator: 'lessThanOrEqual',
            sourceFieldType: {
              kind: 'dateTimeFieldType',
              precision: 'millisecond',
              schemaVersion: LANGUAGE_VERSIONS.v3,
              timezoneSemantics: 'utcInstant',
            },
            value: {
              kind: 'queryParameterReference',
              parameterId: V3_AGGREGATE_IDS.atTimeParameter,
              schemaVersion: LANGUAGE_VERSIONS.v3,
            },
          },
        ],
      },
      schemaVersion:
        'northstar.predicate-lowering-plan/postgres-parameterized-v1',
    },
    lifecycle: 'active',
    maximumResultCount: 1,
    parameters: [
      {
        orderKey: 10,
        parameterId: V3_AGGREGATE_IDS.stockParameter,
        parameterType: {
          kind: 'textFieldType',
          maximumLength: 40,
          schemaVersion: LANGUAGE_VERSIONS.v3,
        },
      },
      {
        orderKey: 20,
        parameterId: V3_AGGREGATE_IDS.atTimeParameter,
        parameterType: {
          kind: 'dateTimeFieldType',
          precision: 'millisecond',
          schemaVersion: LANGUAGE_VERSIONS.v3,
          timezoneSemantics: 'utcInstant',
        },
      },
    ],
    permissionId: `${FIXTURE_IDS.namespace}:permission.master_read`,
    queryId: V3_AGGREGATE_IDS.aggregateQuery,
    queryType: 'aggregate',
    resultContract: {
      kind: 'semanticAggregateResult',
      outcome: 'exact',
      schemaVersion: 'northstar.semantic-aggregate-result/v1',
    },
    sourceEntityId: FIXTURE_IDS.entityIds.parent,
    tier: 'q1',
  });

  const semantic = projectionPayload<{
    constructs: Array<{ constructKind: string; subjectId: string }>;
  }>(compiled, PROJECTION_FAMILY_IDS.semanticModel);
  assert.deepEqual(
    semantic.constructs
      .filter(
        (construct) => construct.subjectId === V3_AGGREGATE_IDS.aggregateQuery,
      )
      .map(({ constructKind, subjectId }) => ({ constructKind, subjectId })),
    [
      {
        constructKind: 'queryDefinition',
        subjectId: V3_AGGREGATE_IDS.aggregateQuery,
      },
    ].sort((left, right) =>
      left.subjectId < right.subjectId
        ? -1
        : left.subjectId > right.subjectId
          ? 1
          : 0,
    ),
  );

  const tamperedResultType = structuredClone(normalized) as unknown as {
    queries: Array<Record<string, unknown>>;
  };
  const tamperedAggregate = tamperedResultType.queries.find(
    (query) => query.queryId === V3_AGGREGATE_IDS.aggregateQuery,
  )!.aggregate as { resultType: Record<string, unknown> };
  tamperedAggregate.resultType.scale = 3;
  const tamperedResultInput = inputNormalized(tamperedResultType);
  tamperedResultInput.profile = { ...compilerInput.profile };
  const tamperedResult = compileApplication(tamperedResultInput);
  assert.equal(tamperedResult.status, 'failed');
  assert.ok(
    tamperedResult.diagnostics.some(
      (diagnostic) => diagnostic.code === 'CANON_NORMALIZED_DERIVED_MISMATCH',
    ),
  );

  const tamperedParameter = structuredClone(normalized) as unknown as {
    queries: Array<Record<string, unknown>>;
  };
  const tamperedFilter = tamperedParameter.queries.find(
    (query) => query.queryId === V3_AGGREGATE_IDS.aggregateQuery,
  )!.filter as { terms: Array<Record<string, unknown>> };
  (tamperedFilter.terms[0]!.value as Record<string, unknown>).parameterId =
    'northstar.modulefixture:parameter.missing';
  const tamperedParameterInput = inputNormalized(tamperedParameter);
  tamperedParameterInput.profile = { ...compilerInput.profile };
  const unresolvedParameter = compileApplication(tamperedParameterInput);
  assert.equal(unresolvedParameter.status, 'failed');
  assert.ok(
    unresolvedParameter.diagnostics.some(
      (diagnostic) => diagnostic.code === 'CANON_QUERY_PARAMETER_UNRESOLVED',
    ),
  );
});

test('aggregate assertions emit declared-evidence verification scenarios', () => {
  const assertionId = `${FIXTURE_IDS.namespace}:assertion.aggregate_verification`;
  const withoutAssertion = mustCompile(input(v3AggregateModule()));
  const withoutPlan = projectionPayload<VerificationPlanPayloadV1>(
    withoutAssertion,
    PROJECTION_FAMILY_IDS.verificationPlan,
  );
  assert.deepEqual(declaredEvidenceFor(withoutPlan, assertionId), []);

  const definition = v3AggregateModule() as {
    assertions: Array<Record<string, unknown>>;
  } & Record<string, unknown>;
  definition.assertions.push(
    queryAssertion(assertionId, V3_AGGREGATE_IDS.aggregateQuery),
  );
  const compiled = mustCompile(input(definition));
  const plan = projectionPayload<VerificationPlanPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.verificationPlan,
  );
  assert.deepEqual(
    declaredEvidenceFor(plan, assertionId).map((scenario) => ({
      assertionId: scenario.assertionId,
      entityId: scenario.entityId,
      evidenceKind: scenario.evidenceKind,
      invocation: scenario.invocation,
      kind: scenario.kind,
      subjectId: scenario.subjectId,
    })),
    [
      {
        assertionId,
        entityId: FIXTURE_IDS.entityIds.parent,
        evidenceKind: 'provider',
        invocation: {
          kind: 'queryInvocation',
          query: {
            kind: 'queryReference',
            schemaVersion: LANGUAGE_VERSIONS.v3,
            targetId: V3_AGGREGATE_IDS.aggregateQuery,
          },
          schemaVersion: LANGUAGE_VERSIONS.v3,
        },
        kind: 'declaredEvidence',
        subjectId: FIXTURE_IDS.entityIds.parent,
      },
    ],
  );
});

test('unresolvable assertion queries fail compilation with the assertion identity', () => {
  const assertionId = `${FIXTURE_IDS.namespace}:assertion.unresolvable_query`;
  const valid = v3AggregateModule() as {
    assertions: Array<Record<string, unknown>>;
  } & Record<string, unknown>;
  valid.assertions.push(
    queryAssertion(assertionId, `${FIXTURE_IDS.namespace}:query.master_get`),
  );
  const validCompiled = mustCompile(input(valid));
  const validPlan = projectionPayload<VerificationPlanPayloadV1>(
    validCompiled,
    PROJECTION_FAMILY_IDS.verificationPlan,
  );
  assert.equal(declaredEvidenceFor(validPlan, assertionId).length, 1);

  const unresolved = structuredClone(
    normalizeApplicationPackage(valid),
  ) as unknown as {
    assertions: Array<{
      assertionId: string;
      invocation: { query: { targetId: string } };
    }>;
  };
  unresolved.assertions.find(
    (assertion) => assertion.assertionId === assertionId,
  )!.invocation.query.targetId = `${FIXTURE_IDS.namespace}:query.missing`;
  const rejected = compileApplication(inputNormalized(unresolved));
  assert.equal(rejected.status, 'failed');
  assert.deepEqual(structuralDiagnostics(rejected), [
    {
      code: 'CANON_REFERENCE_UNRESOLVED',
      path: '$.assertions.invocation.query',
      subjectId: assertionId,
    },
  ]);
});

test('capability operation assertions derive their scenario subject from read-back', () => {
  const assertionId = `${FIXTURE_IDS.namespace}:assertion.capability_operation`;
  const operationId = `${FIXTURE_IDS.namespace}:operation.capability_verification`;
  const definition = v3AggregateModule() as {
    assertions: Array<Record<string, unknown>>;
    operations: Array<Record<string, unknown>>;
  } & Record<string, unknown>;
  const operation = structuredClone(definition.operations[0]!);
  operation.operationId = operationId;
  operation.effect = {
    capability: {
      kind: 'capabilityReference',
      schemaVersion: LANGUAGE_VERSIONS.v3,
      targetId: `${FIXTURE_IDS.namespace}:capability.standard_surface_content`,
    },
    kind: 'registeredCapabilityEffect',
    schemaVersion: LANGUAGE_VERSIONS.v3,
  };
  operation.tier = 'o1';
  definition.operations.push(operation);
  const assertion = operationAssertion(assertionId, operationId);
  assertion.expectedDiagnosticCode = 'EXPECTED_CAPABILITY_REFUSAL';
  assertion.expectedOutcome = 'fails';
  definition.assertions.push(assertion);

  const compiled = mustCompile(input(definition));
  const operationCatalog = projectionPayload<{
    readonly operations: readonly {
      readonly effect: unknown;
      readonly inputContract: unknown;
      readonly operationId: string;
      readonly tier: string;
    }[];
  }>(compiled, PROJECTION_FAMILY_IDS.operationCatalog);
  const capabilityOperation = operationCatalog.operations.find(
    (candidate) => candidate.operationId === operationId,
  );
  assert.deepEqual(capabilityOperation, {
    confirmation: 'none',
    effect: {
      capability: {
        kind: 'capabilityReference',
        schemaVersion: LANGUAGE_VERSIONS.v3,
        targetId: `${FIXTURE_IDS.namespace}:capability.standard_surface_content`,
      },
      kind: 'registeredCapabilityEffect',
      schemaVersion: LANGUAGE_VERSIONS.v3,
    },
    inputContract: {
      closedArgumentKeys: ['expectedRevision', 'recordId'],
      fields: [],
      relationInputs: [],
      schemaVersion: 'northstar.module-input-contract/v1',
      writableFieldIds: [],
    },
    infrastructure: {
      archiveRepresentation: 'nullableArchivedAt',
      optimisticRevision: 'compareAndIncrement',
      recordIdentity: 'canonicalUuid',
    },
    lifecycle: 'active',
    operationId,
    permissionId: `${FIXTURE_IDS.namespace}:permission.master_create`,
    precondition: {
      kind: 'booleanPredicate',
      schemaVersion: LANGUAGE_VERSIONS.v3,
      value: true,
    },
    readBackQueryId: `${FIXTURE_IDS.namespace}:query.master_get`,
    tier: 'o1',
  });
  const plan = projectionPayload<VerificationPlanPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.verificationPlan,
  );
  assert.deepEqual(
    declaredEvidenceFor(plan, assertionId).map((scenario) => ({
      entityId: scenario.entityId,
      expectedDiagnosticCode: scenario.expectedDiagnosticCode,
      expectedOutcome: scenario.expectedOutcome,
      subjectId: scenario.subjectId,
    })),
    [
      {
        entityId: FIXTURE_IDS.entityIds.parent,
        expectedDiagnosticCode: 'EXPECTED_CAPABILITY_REFUSAL',
        expectedOutcome: 'fails',
        subjectId: FIXTURE_IDS.entityIds.parent,
      },
    ],
  );
});

test('aggregate verification registration preserves row-query assertion scenarios', () => {
  const rowAssertionId = `${FIXTURE_IDS.namespace}:assertion.row_regression`;
  const aggregateAssertionId = `${FIXTURE_IDS.namespace}:assertion.aggregate_regression`;
  const definition = v3AggregateModule() as {
    assertions: Array<Record<string, unknown>>;
  } & Record<string, unknown>;
  definition.assertions.push(
    queryAssertion(rowAssertionId, `${FIXTURE_IDS.namespace}:query.master_get`),
    queryAssertion(aggregateAssertionId, V3_AGGREGATE_IDS.aggregateQuery),
  );
  const compiled = mustCompile(input(definition));
  const plan = projectionPayload<VerificationPlanPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.verificationPlan,
  );
  const rowScenario = declaredEvidenceFor(plan, rowAssertionId);
  assert.equal(rowScenario.length, 1);
  assert.equal(rowScenario[0]!.entityId, FIXTURE_IDS.entityIds.parent);

  const retargeted = structuredClone(definition);
  const rowAssertion = (
    retargeted.assertions as Array<{
      assertionId: string;
      invocation: { query: { targetId: string } };
    }>
  ).find((assertion) => assertion.assertionId === rowAssertionId)!;
  rowAssertion.invocation.query.targetId = `${FIXTURE_IDS.namespace}:query.master_role_get`;
  const retargetedPlan = projectionPayload<VerificationPlanPayloadV1>(
    mustCompile(input(retargeted)),
    PROJECTION_FAMILY_IDS.verificationPlan,
  );
  const retargetedScenario = declaredEvidenceFor(
    retargetedPlan,
    rowAssertionId,
  );
  assert.equal(retargetedScenario.length, 1);
  assert.equal(retargetedScenario[0]!.entityId, FIXTURE_IDS.entityIds.child);
});

test('compiler rejects a v2 resolve query with no declared match authority', () => {
  const normalized = structuredClone(
    normalizeApplicationPackage(ordinaryModuleV1()),
  );
  const resolve = normalized.queries.find(
    (query) =>
      query.queryId === `${FIXTURE_IDS.namespace}:query.master_resolve`,
  )!;
  resolve.resolveMatchKeys = [];
  const result = compileApplication(inputNormalized(normalized));
  assert.equal(result.status, 'failed');
  assert.deepEqual(structuralDiagnostics(result), [
    {
      code: 'COMPILER_RESOLVE_MATCH_AUTHORITY_REQUIRED',
      path: '$.queries.resolveMatchKeys',
      subjectId: resolve.queryId,
    },
  ]);
});

test('missing and null storageClass produce the same stable compiler diagnostic', () => {
  for (const mode of ['missing', 'null'] as const) {
    const candidate = ordinaryModuleV1() as {
      storageMappings: Array<Record<string, unknown>>;
    };
    if (mode === 'missing') delete candidate.storageMappings[0]!.storageClass;
    else candidate.storageMappings[0]!.storageClass = null;
    const result = compileApplication(input(candidate));
    assert.equal(result.status, 'failed');
    assert.deepEqual(structuralDiagnostics(result), [
      {
        code: 'COMPILER_STORAGE_CLASS_REQUIRED',
        path: '$.storageMappings.storageClass',
        subjectId: `${FIXTURE_IDS.namespace}:storage.master`,
      },
    ]);
  }
});

test('delete operations and renderer forms fail with compiler-owned diagnostics', () => {
  const destructive = ordinaryModuleV1() as {
    operations: Array<{
      effect: Record<string, unknown>;
      operationId: string;
    }>;
  };
  const create = destructive.operations.find((operation) =>
    operation.operationId.endsWith('master_create'),
  )!;
  create.effect.kind = 'deleteRecordEffect';
  const deleteResult = compileApplication(input(destructive));
  assert.equal(deleteResult.status, 'failed');
  assert.ok(
    structuralDiagnostics(deleteResult).some(
      (diagnostic) =>
        diagnostic.code === 'COMPILER_DESTRUCTIVE_OPERATION_UNSUPPORTED' &&
        diagnostic.subjectId === create.operationId,
    ),
  );

  const rendered = ordinaryModuleV1() as {
    surfaces: Array<Record<string, unknown>>;
  };
  rendered.surfaces[0]!.renderer = {
    kind: 'rendererForm',
    rendererId: `${FIXTURE_IDS.namespace}:renderer.destructive_form`,
    schemaVersion: FIXTURE_LANGUAGE_VERSION,
  };
  const rendererResult = compileApplication(input(rendered));
  assert.equal(rendererResult.status, 'failed');
  assert.deepEqual(structuralDiagnostics(rendererResult), [
    {
      code: 'COMPILER_RENDERER_FORM_UNSUPPORTED',
      path: '$.surfaces.renderer',
      subjectId: `${FIXTURE_IDS.namespace}:surface.master_list`,
    },
  ]);
});

test('retype and rename-as-add fail with distinct stable diagnostics', () => {
  const first = mustCompile(input(ordinaryModuleV1()));
  const retype = ordinaryModuleV1() as {
    fields: Array<{
      fieldId: string;
      fieldType: { kind: string; maximumLength?: number };
    }>;
  };
  const name = retype.fields.find(
    (field) => field.fieldId === FIXTURE_IDS.fieldIds.parentName,
  )!;
  name.fieldType.maximumLength = 241;
  const retypeResult = compileApplication(
    input(retype, expectedActiveReleaseFrom(first)),
  );
  assert.equal(retypeResult.status, 'failed');
  assert.deepEqual(structuralDiagnostics(retypeResult), [
    {
      code: 'COMPILER_STORAGE_RETYPE_UNSUPPORTED',
      path: '$.fields.fieldType',
      subjectId: FIXTURE_IDS.fieldIds.parentName,
    },
  ]);

  const renamedId = `${FIXTURE_IDS.namespace}:field.master_display_name`;
  const renamed = replaceVersion(
    ordinaryModuleV1(),
    FIXTURE_IDS.fieldIds.parentName,
    renamedId,
  );
  const renameResult = compileApplication(
    input(renamed, expectedActiveReleaseFrom(first)),
  );
  assert.equal(renameResult.status, 'failed');
  assert.deepEqual(structuralDiagnostics(renameResult), [
    {
      code: 'COMPILER_STORAGE_RENAME_AS_ADD_UNSUPPORTED',
      path: '$.fields',
      subjectId: [FIXTURE_IDS.fieldIds.parentName, renamedId].sort()[0],
    },
  ]);
});

test('generatedTyped and promotion reserves normalize and round-trip but compile unsupported', () => {
  const generated = ordinaryModuleV1() as {
    storageMappings: Array<Record<string, unknown>>;
  };
  generated.storageMappings[0]!.storageClass = 'generatedTyped';
  assertCanonicalRoundTrip(generated);
  const generatedResult = compileApplication(input(generated));
  assert.equal(generatedResult.status, 'failed');
  assert.deepEqual(structuralDiagnostics(generatedResult), [
    {
      code: 'COMPILER_GENERATED_STORAGE_UNSUPPORTED',
      path: '$.storageMappings.storageClass',
      subjectId: `${FIXTURE_IDS.namespace}:storage.master`,
    },
  ]);

  const promotion = ordinaryModuleV1() as {
    storageMappings: Array<Record<string, unknown>>;
  };
  promotion.storageMappings[0]!.promotion = {
    capabilityId: PROMOTE_STORAGE_CLASS_CAPABILITY_ID,
    invariantVersion: 'northstar.storage-class-promotion-invariant/v1',
    kind: 'storageClassPromotionReserve',
    schemaVersion: FIXTURE_LANGUAGE_VERSION,
  };
  assertCanonicalRoundTrip(promotion);
  const promotionResult = compileApplication(input(promotion));
  assert.equal(promotionResult.status, 'failed');
  assert.deepEqual(structuralDiagnostics(promotionResult), [
    {
      code: 'COMPILER_STORAGE_PROMOTION_UNSUPPORTED',
      path: '$.storageMappings.promotion.capabilityId',
      subjectId: `${FIXTURE_IDS.namespace}:storage.master`,
    },
  ]);
});

test('relation additions order the column before the FK and debt preserves both release writer sets', () => {
  const first = mustCompile(input(ordinaryModuleV1()));
  const previousReaderIds = ['get', 'list', 'resolve', 'search'].map(
    (suffix) => `${FIXTURE_IDS.namespace}:query.master_role_${suffix}`,
  );
  const previousWriterIds = ['archive', 'create', 'restore', 'update'].map(
    (suffix) => `${FIXTURE_IDS.namespace}:operation.master_role_${suffix}`,
  );
  const candidateReaderIds = previousReaderIds.map((id) => `${id}_v2`);
  const candidateWriterIds = previousWriterIds.map((id) => `${id}_v2`);
  let renamedCandidate: unknown = ordinaryModuleV2();
  for (const id of [...previousReaderIds, ...previousWriterIds]) {
    renamedCandidate = replaceVersion(renamedCandidate, id, `${id}_v2`);
  }
  const candidate = renamedCandidate as {
    relations: Array<Record<string, unknown>>;
  };
  candidate.relations.push({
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
    required: false,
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
  });
  const compiled = mustCompile(
    input(candidate, expectedActiveReleaseFrom(first)),
  );
  const transition = projectionPayload<StorageTransitionEnvelope>(
    compiled,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  const relationId = `${FIXTURE_IDS.namespace}:relation.master_role_secondary_parent`;
  const relationColumn = transition.elements.find(
    (entry) => entry.kind === 'addColumn' && entry.subjectId === relationId,
  );
  const foreignKey = transition.elements.find(
    (entry) => entry.kind === 'addForeignKey' && entry.subjectId === relationId,
  );
  assert.ok(relationColumn);
  assert.ok(foreignKey);
  assert.ok(
    transition.elements.indexOf(relationColumn) <
      transition.elements.indexOf(foreignKey),
  );
  assert.deepEqual(foreignKey.declaredDependencyIds, [
    relationColumn.elementId,
  ]);
  assert.equal(transition.tighteningDebt.length, 1);
  const debt = transition.tighteningDebt[0]!;
  assert.equal(
    debt.admissionConsequence,
    'blocksTenantAccessibleModuleCreation',
  );
  assert.deepEqual(debt.blockingRootIds, [first.releaseRoot]);
  assert.equal(debt.schemaVersion, 'northstar.tightening-debt/v2');
  assert.deepEqual(debt.priorAffectedReaderQueryIds, previousReaderIds);
  assert.deepEqual(debt.candidateAffectedReaderQueryIds, candidateReaderIds);
  assert.deepEqual(debt.priorAffectedWriterOperationIds, previousWriterIds);
  assert.deepEqual(
    debt.candidateAffectedWriterOperationIds,
    candidateWriterIds,
  );
  for (const ids of [
    debt.priorAffectedReaderQueryIds,
    debt.candidateAffectedReaderQueryIds,
    debt.priorAffectedWriterOperationIds,
    debt.candidateAffectedWriterOperationIds,
  ]) {
    assert.deepEqual(ids, [...new Set(ids)].sort());
  }
  assert.equal('affectedReaderQueryIds' in debt, false);
  assert.equal('affectedWriterOperationIds' in debt, false);
  assert.equal(
    debt.liveRootResolution,
    'materializerResolvesActiveAndNonTerminalPreparationUnion',
  );
});

function input(
  definition: unknown,
  expectedActiveRelease: CompilerInput['expectedActiveRelease'] = null,
): CompilerInput {
  return inputNormalized(
    normalizeApplicationPackage(definition),
    expectedActiveRelease,
  );
}

function inputNormalized(
  normalizedDefinition: unknown,
  expectedActiveRelease: CompilerInput['expectedActiveRelease'] = null,
): CompilerInput {
  return {
    dependencies: [],
    expectedActiveRelease,
    kind: 'compilerInput',
    limits: { ...DEFAULT_COMPILER_LIMITS },
    normalizedDefinitionBytes: new TextEncoder().encode(
      canonicalize(normalizedDefinition),
    ),
    // Version-from-artifact: when the normalized definition declares its own
    // version, the profile follows it rather than a pinned constant. The
    // parameter stays `unknown` because several callers pass deliberately
    // partial packages to probe tampering; those declare no version, fall back
    // to the adopted profile, and override `profile` themselves anyway.
    profile: profileForNormalized(normalizedDefinition),
  };
}

function profileForNormalized(
  normalizedDefinition: unknown,
): CompilerInput['profile'] {
  const declared =
    typeof normalizedDefinition === 'object' && normalizedDefinition !== null
      ? (normalizedDefinition as Partial<CompilerInput['profile']>)
      : {};
  return {
    ...MODULE_COMPILER_PROFILE,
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

function mustCompile(compilerInput: CompilerInput): CompileSuccess {
  const result = compileApplication(compilerInput);
  if (result.status !== 'compiled')
    throw new Error(JSON.stringify(result.diagnostics));
  return result;
}

function projectionPayload<T>(
  compiled: CompileSuccess,
  familyId: ProjectionFamilyId,
): T {
  const reference = compiled.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === familyId,
  )!;
  const manifestArtifact = compiled.bundle.artifacts.find(
    (entry) => entry.contentHash === reference.artifactRoot,
  )!;
  const manifest = JSON.parse(
    new TextDecoder().decode(manifestArtifact.canonicalBytes),
  ) as ProjectionManifestEnvelope;
  const chunk = compiled.bundle.artifacts.find(
    (entry) => entry.contentHash === manifest.chunks[0]?.contentHash,
  )!;
  return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes)) as T;
}

function structuralDiagnostics(result: CompileResult): Array<{
  code: string;
  path: string;
  subjectId: string | null;
}> {
  return result.diagnostics.map(({ code, path, subjectId }) => ({
    code,
    path,
    subjectId,
  }));
}

function salesInputField(
  localId: string,
  fieldKind: string,
  required: boolean,
  maximumLength: number | null,
  precision: number | null,
  scale: number | null,
): unknown {
  return {
    bounds: { maximumLength, precision, scale },
    fieldId: `northstar.app:field.sales_order_line_${localId}`,
    fieldKind,
    required,
    writable: true,
  };
}

function composedApplicationWithoutSales(): Record<string, unknown> {
  const definition = structuredClone(composedApplicationDefinition());
  const salesModuleId = 'northstar.app:module.sales';
  const salesEntityIds = new Set(
    (definition.entities as Array<Record<string, unknown>>)
      .filter((entry) => referenceTarget(entry.module) === salesModuleId)
      .map((entry) => String(entry.entityId)),
  );
  const belongsToSales = (
    collectionName: string,
    entry: Record<string, unknown>,
  ): boolean => {
    switch (collectionName) {
      case 'assertions':
        return [...salesEntityIds].some((entityId) =>
          String(entry.assertionId).includes(entityId.split(':entity.')[1]!),
        );
      case 'entities':
        return salesEntityIds.has(String(entry.entityId));
      case 'fields':
      case 'stateMachines':
      case 'storageMappings':
        return salesEntityIds.has(referenceTarget(entry.entity) ?? '');
      case 'modules':
        return String(entry.moduleId) === salesModuleId;
      case 'operations':
      case 'surfaces':
        return referenceTarget(entry.module) === salesModuleId;
      case 'queries':
        return salesEntityIds.has(referenceTarget(entry.sourceEntity) ?? '');
      case 'relations':
        return (
          salesEntityIds.has(referenceTarget(entry.sourceEntity) ?? '') ||
          salesEntityIds.has(referenceTarget(entry.targetEntity) ?? '')
        );
      case 'permissions':
        return salesEntityIds.has(referenceTarget(entry.resource) ?? '');
      default:
        return false;
    }
  };
  for (const collectionName of [
    'assertions',
    'entities',
    'fields',
    'modules',
    'operations',
    'permissions',
    'queries',
    'relations',
    'stateMachines',
    'storageMappings',
    'surfaces',
  ] as const) {
    const entries = definition[collectionName];
    assert.ok(Array.isArray(entries));
    definition[collectionName] = entries.filter(
      (entry) =>
        !belongsToSales(collectionName, entry as Record<string, unknown>),
    );
  }
  // SALES-EXTRAS: the customer's credit reads Sales' invoices and orders;
  // without Sales its read model goes and the party page reads its plain
  // get (dropDanglingReadModels), before the passes below.
  dropDanglingReadModels(definition);
  // INVENTORY-PARITY: the item page's stock reads what Sales' reservations
  // still hold, through Sales' fulfillment read model over its own copy of
  // the posted stock list. Without Sales that read model has no reservation
  // query to read, so the copy goes with Sales (read models do not nest, so
  // one pass finds every such query), and the item page is Catalog's plain
  // record page, as it was before.
  const queries = definition.queries as Array<Record<string, unknown>>;
  const remaining = new Set(queries.map((query) => String(query.queryId)));
  definition.queries = queries.filter((query) =>
    Object.values(
      (query.readModel as { queries?: Record<string, unknown> } | undefined)
        ?.queries ?? {},
    ).every((dependency) => remaining.has(referenceTarget(dependency) ?? '')),
  );
  // REPLENISHMENT: Stock by item and the Buying worklist add up Sales' order
  // lines and reservations. Without Sales they go too, with the queries they
  // read through, as the builder cuts a List whose figures' queries are not
  // composed.
  const kept = new Set(
    (definition.queries as Array<Record<string, unknown>>).map((query) =>
      String(query.queryId),
    ),
  );
  // This partial fixture has no Sales reservation read model, so its stock
  // previews cannot claim to read those absent query results.
  for (const surface of definition.surfaces as Array<Record<string, unknown>>) {
    const composition = surface.composition as SurfaceComposition | undefined;
    for (const action of composition?.actions ?? []) {
      if (
        action.stockImpacts?.some((impact) => !kept.has(impact.query.targetId))
      )
        delete action.stockImpacts;
    }
  }
  const figured = (
    definition.surfaces as Array<Record<string, unknown>>
  ).filter((surface) => {
    const figures = (surface.list as { figures?: unknown } | undefined)
      ?.figures;
    return (
      figures !== undefined &&
      [...JSON.stringify(figures).matchAll(/"targetId":"([^"]+)"/gu)].some(
        ([, queryId]) => !kept.has(queryId!),
      )
    );
  });
  const cut = new Set(figured.map((surface) => String(surface.surfaceId)));
  // The fixture removes figure Lists; its remaining editors cannot read them.
  for (const surface of definition.surfaces as Array<Record<string, unknown>>) {
    const editor = surface.documentEditor as SurfaceDocumentEditor | undefined;
    for (const field of [
      ...(editor?.headerFields ?? []),
      ...(editor?.lineFields ?? []),
    ]) {
      if (
        field.reference?.details &&
        cut.has(field.reference.details.listSurfaceId)
      )
        delete field.reference.details;
    }
  }
  const cutQueries = new Set(
    figured.map((surface) => referenceTarget(surface.dataSource) ?? ''),
  );
  definition.surfaces = (
    definition.surfaces as Array<Record<string, unknown>>
  ).filter((surface) => !cut.has(String(surface.surfaceId)));
  definition.queries = (
    definition.queries as Array<Record<string, unknown>>
  ).filter((query) => !cutQueries.has(String(query.queryId)));
  const itemPage = `${APPLICATION_NAMESPACE}:surface.item_detail`;
  const plainItemPage = (
    catalogModuleDefinition(APPLICATION_NAMESPACE, { sellingPrices: true })
      .surfaces as Array<Record<string, unknown>>
  ).find((surface) => surface.surfaceId === itemPage);
  assert.ok(plainItemPage);
  definition.surfaces = (
    definition.surfaces as Array<Record<string, unknown>>
  ).map((surface) =>
    surface.surfaceId === itemPage
      ? { ...plainItemPage, workspace: { membership: 'contextual' } }
      : surface,
  );
  // WAREHOUSE-MODE: the warehouse launcher's Pick and ship tile and its
  // sales order and shipment scan targets open Sales' pages; without Sales
  // it keeps the tiles and targets whose Lists, queries and pages remain.
  const surfaceIds = new Set(
    (definition.surfaces as Array<Record<string, unknown>>).map((surface) =>
      String(surface.surfaceId),
    ),
  );
  const queryIds = new Set(
    (definition.queries as Array<Record<string, unknown>>).map((query) =>
      String(query.queryId),
    ),
  );
  definition.surfaces = (
    definition.surfaces as Array<Record<string, unknown>>
  ).map((surface) => {
    const launcher = surface.launcher as
      | {
          tiles: Array<{ surface: string }>;
          scan?: { targets: Array<{ query: string; surface: string }> };
        }
      | undefined;
    return launcher
      ? {
          ...surface,
          launcher: {
            ...launcher,
            tiles: launcher.tiles.filter((tile) =>
              surfaceIds.has(tile.surface),
            ),
            ...(launcher.scan
              ? {
                  scan: {
                    ...launcher.scan,
                    targets: launcher.scan.targets.filter(
                      (target) =>
                        queryIds.has(target.query) &&
                        surfaceIds.has(target.surface),
                    ),
                  },
                }
              : {}),
          },
        }
      : surface;
  });
  return definition;
}

function referenceTarget(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const targetId = (value as Record<string, unknown>).targetId;
  return typeof targetId === 'string' ? targetId : null;
}

function declaredEvidenceFor(
  plan: VerificationPlanPayloadV1,
  assertionId: string,
): VerificationPlanPayloadV1['scenarios'][number][] {
  return plan.scenarios.filter(
    (scenario) =>
      scenario.kind === 'declaredEvidence' &&
      scenario.assertionId === assertionId,
  );
}

function queryAssertion(
  assertionId: string,
  queryId: string,
): Record<string, unknown> {
  return {
    assertionId,
    evidenceKinds: ['provider'],
    expectedDiagnosticCode: null,
    expectedOutcome: 'succeeds',
    invocation: {
      kind: 'queryInvocation',
      query: {
        kind: 'queryReference',
        schemaVersion: LANGUAGE_VERSIONS.v3,
        targetId: queryId,
      },
      schemaVersion: LANGUAGE_VERSIONS.v3,
    },
    kind: 'assertionDefinition',
    schemaVersion: LANGUAGE_VERSIONS.v3,
  };
}

function operationAssertion(
  assertionId: string,
  operationId: string,
): Record<string, unknown> {
  return {
    assertionId,
    evidenceKinds: ['provider'],
    expectedDiagnosticCode: null,
    expectedOutcome: 'succeeds',
    invocation: {
      kind: 'operationInvocation',
      operation: {
        kind: 'operationReference',
        schemaVersion: LANGUAGE_VERSIONS.v3,
        targetId: operationId,
      },
      schemaVersion: LANGUAGE_VERSIONS.v3,
    },
    kind: 'assertionDefinition',
    schemaVersion: LANGUAGE_VERSIONS.v3,
  };
}

function assertCanonicalRoundTrip(definition: unknown): void {
  const normalized = normalizeApplicationPackage(definition);
  const roundTripped = normalizeApplicationPackage(
    canonicalAuthoredProjection(normalized),
  );
  assert.equal(canonicalize(roundTripped), canonicalize(normalized));
}

function replaceVersion(value: unknown, from: string, to: string): unknown {
  if (typeof value === 'string') return value === from ? to : value;
  if (Array.isArray(value)) {
    return value.map((entry) => replaceVersion(entry, from, to));
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        replaceVersion(entry, from, to),
      ]),
    );
  }
  return value;
}

function structuralShape(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(structuralShape).sort((left, right) => {
      const leftShape = JSON.stringify(left);
      const rightShape = JSON.stringify(right);
      return leftShape < rightShape ? -1 : leftShape > rightShape ? 1 : 0;
    });
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [
          key,
          structuralShape((value as Record<string, unknown>)[key]),
        ]),
    );
  }
  return typeof value;
}

// ---------------------------------------------------------------------------
// The acknowledged-unbound permission ratchet (program review R7, small a).
// Rule-level and compiler-level tests carry the prefix
// `unbound-permission acknowledgement:`; the two that spawn the real release
// script carry `unbound-permission release script:`. Those prefixes are the
// name patterns test/evidence/policy-unbound-refusal.expected-red.json runs.
// ---------------------------------------------------------------------------

const COMPOSED_PACKAGE_ID = `${APPLICATION_NAMESPACE}:package.application`;
const PARTY_ENTITY_ID = `${APPLICATION_NAMESPACE}:entity.party`;
const PARTY_ROLE_ENTITY_ID = `${APPLICATION_NAMESPACE}:entity.party_role`;
const PARTY_CREATE_PERMISSION_ID = `${APPLICATION_NAMESPACE}:permission.party_create`;
const APP_AUTHORED_PATH = 'apps/web/release/app.authored.json';
const SHELL_AUTHORED_PATH = 'apps/web/release/shell.authored.json';
const RELEASE_SCRIPT = 'apps/web/scripts/compile-app-release.ts';

type AcknowledgementEntry = { permissionId: string; resource: string };

test('unbound-permission acknowledgement: the unchanged composed application builds only with its exact evaluator-binding census', () => {
  const normalized = normalizeApplicationPackage(
    composedApplicationDefinition(),
  );
  // The loader refuses before any compile when the checked-in list has no
  // entry for the package; on the unchanged tree it must return the entries.
  const acknowledgement = readUnboundPermissionAcknowledgementFor(
    APP_AUTHORED_PATH,
    COMPOSED_PACKAGE_ID,
  );
  assert.equal(acknowledgement.packageId, COMPOSED_PACKAGE_ID);
  const result = compileApplication(inputNormalized(normalized), {
    unboundPermissionAcknowledgement: acknowledgement,
  });
  assert.equal(
    result.status,
    'compiled',
    `the unchanged composed application must build with every declared permission acknowledged: ${JSON.stringify(
      result.status === 'failed' ? result.diagnostics : [],
    )}`,
  );
  // The unbound list is empty and every normalized declaration is instead
  // bound by exact action, id and resource.
  const declared = composedPermissionCensus(normalized);
  assert.deepEqual(acknowledgement.entries, []);
  const declaredIds = new Set(
    declared.map((permission) => permission.permissionId),
  );
  const activeBindings = (acknowledgement.evaluatorBindings ?? [])
    .filter(
      (binding) =>
        binding.availability !== 'compatibleExtension' ||
        declaredIds.has(binding.permissionId),
    )
    .map(({ action, permissionId, resource }) => ({
      action,
      permissionId,
      resource,
    }));
  const receiptPermissionIds = new Set(
    RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS.map(
      (binding) => binding.permissionId,
    ),
  );
  const receiptBindings = activeBindings.filter((binding) =>
    receiptPermissionIds.has(binding.permissionId),
  );
  assert.deepEqual(
    [...activeBindings].sort(byPermissionId),
    normalized.permissions
      .map((permission) => ({
        action: permission.action,
        permissionId: permission.permissionId,
        resource: permission.resource.targetId,
      }))
      .sort(byPermissionId),
    'the binding registry must name exactly the action, id and resource of every declared permission',
  );
  assert.equal(
    new Set(
      (acknowledgement.evaluatorBindings ?? []).map(
        (entry) => entry.permissionId,
      ),
    ).size,
    acknowledgement.evaluatorBindings?.length,
  );
  assert.ok(declared.length > 0);
  assert.deepEqual(
    receiptBindings
      .map(({ action, permissionId, resource }) => ({
        action,
        permissionId,
        resource,
      }))
      .sort(byPermissionId),
    RECEIPT_AUTHORIZATION_DEPENDENCY_BINDINGS.map((binding) => ({
      action: binding.action,
      permissionId: binding.permissionId,
      resource: binding.resourceId,
    })).sort(byPermissionId),
    'the 14 receiving contracts must be compiler-visible and backed by the real evaluator registry',
  );
  assert.equal(receiptBindings.length, 14);
  const withReceivingDeclarations: UnboundPermissionAcknowledgementSubject = {
    package: normalized.package,
    permissions: normalized.permissions,
  };
  assert.deepEqual(
    validateUnboundPermissionAcknowledgement(
      withReceivingDeclarations,
      acknowledgement,
    ),
    [],
    'the integrated receiving declarations must use active bindings without growing the unbound list',
  );
  // `compileApplication` is the FIXTURE entry point and is ungoverned unless a
  // caller supplies an acknowledgement; that is what keeps synthetic packages
  // compiling. It is not reachable from a release path -- see the two controls
  // below, which are round 3's answer to round 2's review.
  assert.equal(
    compileApplication(inputNormalized(normalized)).status,
    'compiled',
  );
});

test('unbound-permission acknowledgement: the release entry point governs unconditionally, so casting around its required parameter is refused rather than ungoverned', () => {
  const normalized = composedNormalized();
  // The parameter is required, so omitting it is a TYPE error: a release path
  // cannot reach an ungoverned compile by forgetting an argument. This control
  // covers the only way past the type -- a cast -- and proves the runtime
  // refuses it too, by the package's own name.
  for (const forced of [undefined, null, {}]) {
    const result = compileApplicationRelease(
      inputNormalized(normalized),
      forced as unknown as Parameters<typeof compileApplicationRelease>[1],
    );
    assert.equal(
      result.status,
      'failed',
      `a release compile handed ${JSON.stringify(forced)} must be refused, never ungoverned`,
    );
    assert.deepEqual(structuralDiagnostics(result), [
      {
        code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_INVALID',
        path: '$.options.unboundPermissionAcknowledgement',
        subjectId: COMPOSED_PACKAGE_ID,
      },
    ]);
  }
  // And the same entry point admits the real thing.
  assert.equal(
    compileApplicationRelease(
      inputNormalized(normalized),
      readUnboundPermissionAcknowledgementFor(
        APP_AUTHORED_PATH,
        COMPOSED_PACKAGE_ID,
      ),
    ).status,
    'compiled',
  );
});

test('unbound-permission acknowledgement: a recorded revision from an unlisted package is judged unretainable, not crashed on', () => {
  // Truncation must be able to JUDGE a recorded entry to decide whether to drop
  // it. The head loader throws for an unlisted package -- that is what stops a
  // build -- but the retainable reader returns an empty acknowledgement, which
  // is stricter at that entry: every permission the revision declares is then
  // unbound, the compile is refused, and truncation drops it.
  assert.throws(
    () =>
      readUnboundPermissionAcknowledgementFor(
        APP_AUTHORED_PATH,
        'northstar.unlisted:package.fixture',
      ),
    /names no entries for package northstar\.unlisted:package\.fixture;/u,
    'the head loader must still stop a build whose package is unlisted',
  );
  const retainable = readRetainableAcknowledgementFor(
    APP_AUTHORED_PATH,
    'northstar.unlisted:package.fixture',
  );
  assert.deepEqual(retainable, {
    entries: [],
    evaluatorBindings: [],
    packageId: 'northstar.unlisted:package.fixture',
  });
  // Empty is not permissive: a package declaring a permission under it is
  // refused as unbound, which is what makes the entry unretainable.
  const normalized = composedNormalized();
  const refused = validateUnboundPermissionAcknowledgement(normalized, {
    entries: [],
    packageId: COMPOSED_PACKAGE_ID,
  });
  assert.equal(
    refused.length,
    normalized.permissions.length,
    'an empty acknowledgement refuses every declared permission by name',
  );
  assert.ok(
    refused.every(
      (diagnostic) =>
        diagnostic.code === 'COMPILER_PERMISSION_EVALUATOR_UNBOUND',
    ),
    'an empty acknowledgement refuses every declared permission by name',
  );
});

test('unbound-permission acknowledgement: a recorded revision is governed by the checked-in list narrowed to its own census, which can only shrink it', () => {
  const acknowledgement = readUnboundPermissionAcknowledgementFor(
    APP_AUTHORED_PATH,
    COMPOSED_PACKAGE_ID,
  );
  const declared = new Set([PARTY_CREATE_PERMISSION_ID]);
  const narrowed = narrowAcknowledgementToDeclared(acknowledgement, declared);
  assert.equal(narrowed.packageId, COMPOSED_PACKAGE_ID);
  assert.deepEqual(
    narrowed.evaluatorBindings?.map((entry) => entry.permissionId),
    [PARTY_CREATE_PERMISSION_ID],
    'narrowing keeps exactly the evaluator bindings the revision declares',
  );
  // It can only remove. A permission the revision declares that the checked-in
  // list does not name stays ABSENT, so the compiler refuses it as unbound --
  // which is the correct outcome for a recorded release that declared a
  // permission nothing ever acknowledged.
  const invented = narrowAcknowledgementToDeclared(acknowledgement, {
    has: () => true,
  } as unknown as ReadonlySet<string>);
  assert.equal(
    invented.evaluatorBindings?.length,
    acknowledgement.evaluatorBindings?.length,
  );
  assert.ok(
    !invented.entries.some(
      (entry) =>
        entry.permissionId ===
        `${APPLICATION_NAMESPACE}:permission.never_declared`,
    ),
    'narrowing never invents an entry, so it cannot certify a revision against itself',
  );
});

test('unbound-permission acknowledgement: a permission the composed application declares and nothing acknowledges refuses the release by name', () => {
  const definition = composedApplicationDefinition() as {
    permissions: unknown[];
  } & Record<string, unknown>;
  const probe = `${APPLICATION_NAMESPACE}:permission.party_probe_unbound`;
  definition.permissions.push(composedPermission(probe, PARTY_ENTITY_ID));
  const result = compileApplication(input(definition), {
    unboundPermissionAcknowledgement: readUnboundPermissionAcknowledgementFor(
      APP_AUTHORED_PATH,
      COMPOSED_PACKAGE_ID,
    ),
  });
  assert.equal(
    result.status,
    'failed',
    'a declared permission that nothing binds and nothing acknowledges must refuse compilation',
  );
  assert.deepEqual(
    structuralDiagnostics(result),
    [
      {
        code: 'COMPILER_PERMISSION_EVALUATOR_UNBOUND',
        path: '$.permissions.permissionId',
        subjectId: probe,
      },
    ],
    'the refusal must name exactly the one unacknowledged permission and nothing else',
  );
});

test('unbound-permission acknowledgement: the rule runs at language v0 too — the shell demo builds under its acknowledgement and refuses an unacknowledged permission by name', () => {
  const authored = parseAuthoredShell();
  const normalized = normalizeApplicationPackage(authored);
  assert.equal(normalized.languageVersion, 'v0-experimental');
  const acknowledgement = readUnboundPermissionAcknowledgementFor(
    SHELL_AUTHORED_PATH,
    normalized.package.packageId,
  );
  assert.equal(
    compileApplication(inputNormalized(normalized), {
      unboundPermissionAcknowledgement: acknowledgement,
    }).status,
    'compiled',
  );
  const probe = 'northstar.shell:permission.workspace_probe_unbound';
  (authored.permissions as unknown[]).push({
    action: 'read',
    kind: 'permissionDefinition',
    label: 'workspace probe',
    permissionId: probe,
    resource: {
      kind: 'entityReference',
      schemaVersion: 'v0-experimental',
      targetId: 'northstar.shell:entity.workspace',
    },
    schemaVersion: 'v0-experimental',
  });
  const refused = compileApplication(input(authored), {
    unboundPermissionAcknowledgement: acknowledgement,
  });
  assert.equal(
    refused.status,
    'failed',
    'a v0 package declaring an unacknowledged permission must refuse compilation',
  );
  assert.deepEqual(structuralDiagnostics(refused), [
    {
      code: 'COMPILER_PERMISSION_EVALUATOR_UNBOUND',
      path: '$.permissions.permissionId',
      subjectId: probe,
    },
  ]);
});

test('unbound-permission acknowledgement: removing the acknowledgement of a permission the package still declares refuses it by name', () => {
  const normalized = composedNormalized();
  const census = composedPermissionCensus(normalized);
  const withoutPartyCreate = census.filter(
    (entry) => entry.permissionId !== PARTY_CREATE_PERMISSION_ID,
  );
  assert.equal(withoutPartyCreate.length, census.length - 1);
  assert.deepEqual(
    structuralOf(
      validateUnboundPermissionAcknowledgement(
        normalized,
        acknowledging(withoutPartyCreate),
      ),
    ),
    [
      {
        code: 'COMPILER_PERMISSION_EVALUATOR_UNBOUND',
        path: '$.permissions.permissionId',
        subjectId: PARTY_CREATE_PERMISSION_ID,
      },
    ],
    'a declared permission whose acknowledgement was removed must be refused by name',
  );
});

test('unbound-permission acknowledgement: an entry naming a permission the package does not declare is stale, whether or not its resource exists', () => {
  const normalized = composedNormalized();
  const census = composedPermissionCensus(normalized);
  const stale = `${APPLICATION_NAMESPACE}:permission.party_probe_stale`;
  const gone = `${APPLICATION_NAMESPACE}:permission.absent_probe_read`;
  assert.deepEqual(
    structuralOf(
      validateUnboundPermissionAcknowledgement(
        normalized,
        acknowledging([
          ...census,
          { permissionId: stale, resource: PARTY_ENTITY_ID },
          {
            permissionId: gone,
            resource: `${APPLICATION_NAMESPACE}:entity.absent_probe`,
          },
        ]),
      ),
    ),
    [
      {
        code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE',
        path: '$.permissions.permissionId',
        subjectId: stale,
      },
      {
        code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE',
        path: '$.permissions.permissionId',
        subjectId: gone,
      },
    ],
    'an acknowledgement naming a permission the package does not declare must be refused as stale',
  );
});

test('unbound-permission acknowledgement: an entry whose resource disagrees with the declaration is stale', () => {
  const normalized = composedNormalized();
  const census = composedPermissionCensus(normalized).map((entry) =>
    entry.permissionId === PARTY_CREATE_PERMISSION_ID
      ? { ...entry, resource: PARTY_ROLE_ENTITY_ID }
      : entry,
  );
  assert.deepEqual(
    structuralOf(
      validateUnboundPermissionAcknowledgement(
        normalized,
        acknowledging(census),
      ),
    ),
    [
      {
        code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE',
        path: '$.permissions.resource',
        subjectId: PARTY_CREATE_PERMISSION_ID,
      },
    ],
  );
});

test('unbound-permission acknowledgement: a permission an evaluator binds leaves the list, and stays listed only as rot', () => {
  const normalized = composedNormalized();
  const census = composedPermissionCensus(normalized);
  const bound = new Set([PARTY_CREATE_PERMISSION_ID]);
  assert.deepEqual(
    structuralOf(
      validateUnboundPermissionAcknowledgement(
        normalized,
        acknowledging(census),
        bound,
      ),
    ),
    [
      {
        code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE',
        path: '$.permissions.permissionId',
        subjectId: PARTY_CREATE_PERMISSION_ID,
      },
    ],
  );
  assert.deepEqual(
    validateUnboundPermissionAcknowledgement(
      normalized,
      acknowledging(
        census.filter(
          (entry) => entry.permissionId !== PARTY_CREATE_PERMISSION_ID,
        ),
      ),
      bound,
    ),
    [],
  );
});

test('unbound-permission acknowledgement: evaluator bindings match the declared action and resource exactly', () => {
  const normalized = composedNormalized();
  const census = composedPermissionCensus(normalized);
  assert.deepEqual(
    structuralOf(
      validateUnboundPermissionAcknowledgement(normalized, {
        entries: census.filter(
          (entry) => entry.permissionId !== PARTY_CREATE_PERMISSION_ID,
        ),
        evaluatorBindings: [
          {
            action: 'read',
            permissionId: PARTY_CREATE_PERMISSION_ID,
            resource: PARTY_ENTITY_ID,
          },
        ],
        packageId: COMPOSED_PACKAGE_ID,
      }),
    ),
    [
      {
        code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE',
        path: '$.permissions.permissionId',
        subjectId: PARTY_CREATE_PERMISSION_ID,
      },
    ],
  );
});

test('unbound-permission acknowledgement: a duplicated entry is stale', () => {
  const normalized = composedNormalized();
  const census = composedPermissionCensus(normalized);
  const duplicate = census.find(
    (entry) => entry.permissionId === PARTY_CREATE_PERMISSION_ID,
  )!;
  assert.deepEqual(
    structuralOf(
      validateUnboundPermissionAcknowledgement(
        normalized,
        acknowledging([...census, duplicate]),
      ),
    ),
    [
      {
        code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE',
        path: '$.permissions.permissionId',
        subjectId: PARTY_CREATE_PERMISSION_ID,
      },
    ],
  );
});

test('unbound-permission acknowledgement: an acknowledgement for another package, or an unreadable one, fails closed rather than ungoverning', () => {
  const normalized = composedNormalized();
  const census = composedPermissionCensus(normalized);
  // The subject is explicit: a mislabelled acknowledgement is refused by the
  // package's name, never read as "this package is not governed".
  assert.deepEqual(
    structuralOf(
      validateUnboundPermissionAcknowledgement(
        normalized,
        acknowledging(census, `${APPLICATION_NAMESPACE}:package.applicatio`),
      ),
    ),
    [
      {
        code: 'COMPILER_PERMISSION_ACKNOWLEDGEMENT_INVALID',
        path: '$.options.unboundPermissionAcknowledgement.packageId',
        subjectId: COMPOSED_PACKAGE_ID,
      },
    ],
    'an acknowledgement naming another package must refuse this one by name',
  );
  const mismatched = compileApplication(inputNormalized(normalized), {
    unboundPermissionAcknowledgement: acknowledging(
      census,
      `${APPLICATION_NAMESPACE}:package.applicatio`,
    ),
  });
  assert.equal(
    mismatched.status,
    'failed',
    'a mislabelled acknowledgement must refuse the compile rather than ungovern it',
  );
  for (const malformed of [
    undefined,
    null,
    {},
    { packageId: COMPOSED_PACKAGE_ID },
    { entries: census },
    { entries: census, packageId: COMPOSED_PACKAGE_ID, extra: true },
    {
      entries: [{ permissionId: PARTY_CREATE_PERMISSION_ID }],
      packageId: COMPOSED_PACKAGE_ID,
    },
    {
      entries: [{ permissionId: PARTY_CREATE_PERMISSION_ID, resource: 7 }],
      packageId: COMPOSED_PACKAGE_ID,
    },
    {
      entries: [
        {
          permissionId: PARTY_CREATE_PERMISSION_ID,
          resource: PARTY_ENTITY_ID,
          note: 'x',
        },
      ],
      packageId: COMPOSED_PACKAGE_ID,
    },
  ]) {
    const diagnostics = validateUnboundPermissionAcknowledgement(
      normalized,
      malformed,
    );
    assert.equal(diagnostics.length, 1, JSON.stringify(malformed));
    assert.equal(
      diagnostics[0]?.code,
      'COMPILER_PERMISSION_ACKNOWLEDGEMENT_INVALID',
    );
    assert.equal(diagnostics[0]?.subjectId, COMPOSED_PACKAGE_ID);
  }
});

test('unbound-permission acknowledgement: the checked-in document is read strictly and a package with no key is refused before any compile', () => {
  const path = 'apps/web/release/unbound-permission-acknowledgement.json';
  const document = JSON.parse(readFileSync(path, 'utf8')) as Record<
    string,
    unknown
  >;
  assert.ok(
    readAcknowledgementDocument(document, path).packages.has(
      COMPOSED_PACKAGE_ID,
    ),
    'the checked-in list must key the composed application package',
  );
  assert.throws(
    () =>
      readUnboundPermissionAcknowledgementFor(
        APP_AUTHORED_PATH,
        `${APPLICATION_NAMESPACE}:package.applicatio`,
      ),
    /names no entries for package northstar\.app:package\.applicatio;/u,
  );
  const packages = document.packages as Record<string, unknown[]>;
  const composed = packages[COMPOSED_PACKAGE_ID]!;
  for (const [label, broken] of [
    ['missing header', { ...document, header: undefined }],
    ['empty header', { ...document, header: [] }],
    ['extra top-level key', { ...document, note: 'x' }],
    [
      'other schemaVersion',
      {
        ...document,
        schemaVersion: 'northstar.web:unbound-permission-acknowledgement/v0',
      },
    ],
    ['packages not an object', { ...document, packages: [] }],
    [
      'entries not an array',
      { ...document, packages: { [COMPOSED_PACKAGE_ID]: {} } },
    ],
    [
      'entry with an extra key',
      {
        ...document,
        packages: {
          [COMPOSED_PACKAGE_ID]: [{ ...(composed[0] as object), note: 'x' }],
        },
      },
    ],
    [
      'entry with a non-string resource',
      {
        ...document,
        packages: {
          [COMPOSED_PACKAGE_ID]: [
            { permissionId: PARTY_CREATE_PERMISSION_ID, resource: 7 },
          ],
        },
      },
    ],
    [
      'entry with an empty permission id',
      {
        ...document,
        packages: {
          [COMPOSED_PACKAGE_ID]: [
            { permissionId: '', resource: PARTY_ENTITY_ID },
          ],
        },
      },
    ],
  ] as const) {
    assert.throws(
      () => readAcknowledgementDocument(broken, path),
      /is not the versioned shape/u,
      label,
    );
  }
});

test('unbound-permission release script: check:app-release on an untouched copy of the release inputs is green', () => {
  const copy = releaseInputsCopy();
  try {
    const run = runReleaseScriptCheck(copy);
    assert.equal(
      run.status,
      0,
      `the untouched release inputs must pass --check under their acknowledgement:\n${run.stderr.slice(-2000)}`,
    );
  } finally {
    rmSync(copy, { force: true, recursive: true });
  }
});

test('unbound-permission release script: a list with no key for the composed package makes check:app-release refuse before compiling', () => {
  const copy = releaseInputsCopy();
  try {
    const listPath = join(copy, 'unbound-permission-acknowledgement.json');
    const document = JSON.parse(readFileSync(listPath, 'utf8')) as {
      packages: Record<string, unknown>;
    };
    const entries = document.packages[COMPOSED_PACKAGE_ID];
    delete document.packages[COMPOSED_PACKAGE_ID];
    document.packages[`${APPLICATION_NAMESPACE}:package.applicatio`] = entries;
    writeFileSync(listPath, JSON.stringify(document, null, 2));
    const run = runReleaseScriptCheck(copy);
    assert.notEqual(run.status, 0, 'the release script must refuse');
    assert.match(
      run.stderr,
      /names no entries for package northstar\.app:package\.application;/u,
      'the release script must refuse for the missing subject, not for anything else',
    );
  } finally {
    rmSync(copy, { force: true, recursive: true });
  }
});

function releaseInputsCopy(): string {
  const directory = mkdtempSync(join(tmpdir(), 'unbound-permission-release-'));
  for (const file of [
    'app.authored.json',
    'app.compiled',
    'current-policy-bindings.json',
    'unbound-permission-acknowledgement.json',
  ]) {
    cpSync(resolve('apps/web/release', file), join(directory, file), {
      recursive: true,
    });
  }
  return directory;
}

function runReleaseScriptCheck(directory: string): {
  status: number | null;
  stderr: string;
} {
  const run = spawnSync(
    process.execPath,
    ['--import', 'tsx', RELEASE_SCRIPT, '--check'],
    {
      cwd: resolve('.'),
      encoding: 'utf8',
      env: {
        ...process.env,
        NORTH_STAR_APP_AUTHORED_PATH: join(directory, 'app.authored.json'),
        NORTH_STAR_APP_COMPILED_PATH: join(directory, 'app.compiled'),
      },
      maxBuffer: 64 * 1024 * 1024,
    },
  );
  return { status: run.status, stderr: `${run.stdout}\n${run.stderr}` };
}

function parseAuthoredShell(): Record<string, unknown> & {
  permissions: unknown[];
} {
  const authored = JSON.parse(
    readFileSync(SHELL_AUTHORED_PATH, 'utf8'),
  ) as Record<string, unknown> & { permissions: unknown[] };
  assert.ok(Array.isArray(authored.permissions));
  return authored;
}

function composedNormalized(): UnboundPermissionAcknowledgementSubject & {
  permissions: ReadonlyArray<{
    permissionId: string;
    resource: { targetId: string };
  }>;
} {
  return normalizeApplicationPackage(composedApplicationDefinition());
}

function composedPermission(
  permissionId: string,
  resource: string,
): Record<string, unknown> {
  return {
    action: 'read',
    kind: 'permissionDefinition',
    label: 'probe permission',
    permissionId,
    resource: {
      kind: 'entityReference',
      schemaVersion: ADOPTED_LANGUAGE_VERSION,
      targetId: resource,
    },
    schemaVersion: ADOPTED_LANGUAGE_VERSION,
  };
}

function composedPermissionCensus(normalized: {
  permissions: ReadonlyArray<{
    permissionId: string;
    resource: { targetId: string };
  }>;
}): AcknowledgementEntry[] {
  return normalized.permissions
    .map((permission) => ({
      permissionId: permission.permissionId,
      resource: permission.resource.targetId,
    }))
    .sort(byPermissionId);
}

function acknowledging(
  entries: readonly AcknowledgementEntry[],
  packageId: string = COMPOSED_PACKAGE_ID,
): NonNullable<CompilerExecutionOptions['unboundPermissionAcknowledgement']> {
  return { entries, packageId };
}

function byPermissionId(
  left: AcknowledgementEntry,
  right: AcknowledgementEntry,
): number {
  return left.permissionId < right.permissionId
    ? -1
    : left.permissionId > right.permissionId
      ? 1
      : 0;
}

function structuralOf(
  diagnostics: ReadonlyArray<{
    code: string;
    path: string;
    subjectId: string | null;
  }>,
): Array<{ code: string; path: string; subjectId: string | null }> {
  return diagnostics.map(({ code, path, subjectId }) => ({
    code,
    path,
    subjectId,
  }));
}
