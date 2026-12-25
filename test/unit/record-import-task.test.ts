import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  RECORD_IMPORT_SURFACE_READER,
  releaseRecordImports,
} from '../../packages/canonical-model/src/record-import.js';
import {
  RECORD_IMPORT_COMPONENT,
  ReleasedRecordImportSchema,
} from '../../packages/canonical-model/src/schemas.js';
import { assertPinnedOperationDefinition } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { renderRecordImportSlot } from '../../apps/web/src/component-registry.js';
import {
  compilerInput,
  mustCompile,
  normalizedBytes,
  projectionPayload,
} from '../compiler/helpers.js';
import { adoptedScopedModule } from '../compiler/v4-definition.js';

const ns = 'northstar.modulefixture:';
function example() {
  const model = adoptedScopedModule();
  const surfaces = model.surfaces as {
    surfaceId: string;
    slots: { content: unknown }[];
    module: unknown;
    dataSource: unknown;
  }[];
  const list = surfaces.find(
    (s) => s.surfaceId === ns + 'surface.master_list',
  )!;
  const recordImport = {
    component: RECORD_IMPORT_COMPONENT,
    mode: 'create',
    entityId: ns + 'entity.master',
    operationId: ns + 'operation.master_create',
    fields: [
      { fieldId: ns + 'field.master_number' },
      { fieldId: ns + 'field.master_name' },
    ],
  };
  const task = {
    kind: 'surfaceDefinition',
    schemaVersion: 'v6',
    archetype: 'task',
    label: 'Import records',
    surfaceId: ns + 'surface.master_import',
    module: list.module,
    dataSource: list.dataSource,
    statusRoles: [],
    slots: ['decision', 'scanInput', 'primaryAction'].map((slot, index) => ({
      kind: 'surfaceSlot',
      schemaVersion: 'v6',
      orderKey: index + 1,
      slot,
      slotId: ns + 'slot.master_import_' + index,
      content: list.slots[0]!.content,
    })),
    recordImport,
  };
  return { model: { ...model, surfaces: [...surfaces, task] }, task };
}

test('a released import Task binds the scalar Create and renders file, explicit mapping, findings and six-term confirmation', () => {
  const { model, task } = example();
  const compiled = mustCompile(compilerInput(normalizedBytes(model)));
  const manifest = projectionPayload<{
    surfaces: { surfaceId: string; recordImport?: unknown }[];
  }>(compiled, PROJECTION_FAMILY_IDS.surfaceManifest);
  const target = ReleasedRecordImportSchema.parse(
    manifest.surfaces.find((s) => s.surfaceId === task.surfaceId)?.recordImport,
  );
  assert.equal(
    compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )?.requiredRuntimeCapability.minimumVersion,
    RECORD_IMPORT_SURFACE_READER,
  );
  assert.deepEqual(
    target.fields.map((f) => f.fieldId),
    task.recordImport.fields.map((f) => f.fieldId),
  );
  assert.match(
    renderRecordImportSlot(target, 'North', { stage: 'file' }, 'scanInput'),
    /type="file"/,
  );
  assert.match(
    renderRecordImportSlot(
      target,
      'North',
      {
        stage: 'map',
        jobId: 'j',
        revision: 1,
        columns: [{ header: '<Code>', sample: '0.00' }],
      },
      'scanInput',
    ),
    /&lt;Code&gt;.*0\.00.*Choose field.*Ignore column/s,
  );
  const state = {
    stage: 'review' as const,
    jobId: 'j',
    revision: 1,
    rows: [{ row: 2, outcome: 'refused', code: 'MODULE_UNIQUE_VIOLATION' }],
    terms: null,
  };
  assert.match(
    renderRecordImportSlot(target, 'North', state, 'scanInput'),
    />2<.*MODULE_UNIQUE_VIOLATION/s,
  );
  assert.equal(
    renderRecordImportSlot(target, 'North', state, 'primaryAction'),
    '',
  );
  const terms = {
    jobId: 'j',
    revision: 1,
    artifactSha256: 'a',
    mappingHash: 'b',
    rowCount: 3,
    rehearsalResultDigest: 'c',
  };
  const confirm = renderRecordImportSlot(
    target,
    'North',
    { ...state, rows: [], terms },
    'scanInput',
  );
  for (const name of Object.keys(terms))
    assert.ok(confirm.includes('name="' + name + '"'));
  assert.match(
    renderRecordImportSlot(
      target,
      'North',
      { ...state, rows: [], terms },
      'primaryAction',
    ),
    /Confirm import/,
  );
});
test('a declaration cannot bind a scalar from a different entity', () => {
  const { model, task } = example();
  task.recordImport.fields[0]!.fieldId = ns + 'field.master_role_kind';
  assert.throws(
    () => mustCompile(compilerInput(normalizedBytes(model))),
    /distinct writable scalar/,
  );
});

test('the installable release binds company-owned and tenant-shared imports', async () => {
  const { importApplication, customer, keyless, shared, taskId } =
    await import('../helpers/record-import-fixture.js');
  const { parseCompiledApplication } =
    await import('../../packages/postgres-provider/src/composed-application-runtime.js');
  const release = parseCompiledApplication(
    importApplication({ isolateReader: true }),
  );
  const {
    recordImportCapabilities,
    RECORD_IMPORT_OPERATION_READER,
    RECORD_IMPORT_QUERY_READER,
  } = await import('../../packages/canonical-model/src/record-import.js');
  for (const [id, family, floor] of [
    [
      PROJECTION_FAMILY_IDS.operationCatalog,
      'operation',
      RECORD_IMPORT_OPERATION_READER,
    ],
    [PROJECTION_FAMILY_IDS.queryCatalog, 'query', RECORD_IMPORT_QUERY_READER],
  ] as const) {
    assert.equal(
      release.application.compiled.bundle.releaseManifest.projections.find(
        (p) => p.familyId === id,
      )?.requiredRuntimeCapability.minimumVersion,
      floor,
    );
    const catalog = projectionPayload<{ recordImportCapabilities: unknown[] }>(
      release.application.compiled,
      id,
    );
    assert.deepEqual(
      catalog.recordImportCapabilities,
      recordImportCapabilities(
        [taskId(customer), taskId(keyless), taskId(shared)].sort(),
        family,
      ),
    );
  }
  const manifest = projectionPayload<{
    surfaces: { surfaceId: string; recordImport?: unknown }[];
  }>(release.application.compiled, PROJECTION_FAMILY_IDS.surfaceManifest);
  const { operations } = projectionPayload<{
    operations: { operationId: string; importProvisional?: string[][] }[];
  }>(release.application.compiled, PROJECTION_FAMILY_IDS.operationCatalog);
  for (const local of [customer, keyless, shared]) {
    const target = ReleasedRecordImportSchema.parse(
      manifest.surfaces.find((s) => s.surfaceId === taskId(local))
        ?.recordImport,
    );
    assert.equal(
      target.ownership,
      local === shared ? 'tenantShared' : 'entityOwned',
    );
    assert.ok(target.fields.length);
    const create = operations.find((o) => o.operationId === target.operationId);
    assert.ok(create?.importProvisional?.length);
    assert.doesNotThrow(() => assertPinnedOperationDefinition(create));
    assert.throws(
      () =>
        assertPinnedOperationDefinition({
          ...create,
          importProvisional: [
            ...create.importProvisional!,
            ['readBack', 'values', target.fields[0]!.fieldId],
          ],
        }),
      /Provisional import fields disagree/,
    );
  }
});

test('a human confirmation binds all six typed terms, including every row result', async () => {
  const { submittedImportTerms, requireImportReview } =
    await import('../../packages/postgres-provider/src/record-import-decision.js');
  const form = {
    importAction: 'confirm',
    jobId: 'a1000000-0000-4000-8000-000000000001',
    revision: '2',
    rowCount: '3',
    artifactSha256: 'a'.repeat(64),
    mappingHash: 'b'.repeat(64),
    rehearsalResultDigest: 'c'.repeat(64),
  };
  const accepted = submittedImportTerms(form);
  requireImportReview(accepted, accepted);
  for (const [key, value] of Object.entries({
    jobId: 'a1000000-0000-4000-8000-000000000002',
    revision: '3',
    rowCount: '4',
    artifactSha256: '0'.repeat(64),
    mappingHash: '0'.repeat(64),
    rehearsalResultDigest: '0'.repeat(64),
  })) {
    assert.throws(
      () =>
        requireImportReview(
          submittedImportTerms({ ...form, [key]: value }),
          accepted,
        ),
      /import.reviewChanged/,
    );
  }
  assert.throws(
    () => submittedImportTerms({ ...form, revision: '02' }),
    /import.reviewChanged/,
  );
  assert.throws(
    () => requireImportReview(accepted, null),
    /import.reviewChanged/,
  );
});

test('import controls each identify one live production target', () => {
  const result = spawnSync(
    process.execPath,
    [
      'test/helpers/expected-red.mjs',
      'validate',
      '--manifest',
      'test/evidence/ONBOARDING-IMPORT-1-s1.expected-red.json',
    ],
    { encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr + result.stdout);
});

test('a column the program numbers itself is said to be left out, not ignored', () => {
  const state = {
    stage: 'map',
    jobId: 'job',
    revision: 1,
    columns: [
      { header: 'job NUMBER', sample: 'J-0007', choice: null },
      { header: 'Title', sample: 'Gate', choice: null },
    ],
  } as const;
  const target = {
    label: 'Import jobs',
    ownership: 'entityOwned',
    fields: [],
  } as unknown as Parameters<typeof renderRecordImportSlot>[0];
  const page = renderRecordImportSlot(target, 'North', state, 'scanInput', [
    'Job number',
  ]);
  assert.match(
    page,
    /“job NUMBER” is given by the program when a record is saved\. What the file says there is not taken/u,
  );
  assert.equal(page.match(/data-import-numbered/gu)?.length, 1);
  assert.doesNotMatch(
    renderRecordImportSlot(target, 'North', state, 'scanInput'),
    /data-import-numbered/u,
  );
});

test('SALES-TAX-T4A: a file never gives the reason for another tax code', () => {
  const { model, task } = example();
  const { operationId, fields } = task.recordImport;
  const taken = (rules: object | undefined) =>
    releaseRecordImports(
      {
        ...normalizeApplicationPackage(structuredClone(model) as never),
        ...(rules && { documentTaxes: [{ rules }] }),
      } as never,
      [
        {
          operationId,
          inputContract: { writableFieldIds: fields.map((f) => f.fieldId) },
        },
      ],
    ).size;
  assert.equal(taken(undefined), 1);
  assert.throws(
    () => taken({ lineReasonFieldId: fields[1]!.fieldId }),
    /distinct writable scalar/u,
    'an import may write a reason in the name of a person',
  );
});
