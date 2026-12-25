import assert from 'node:assert/strict';
import { withoutNumberInputs } from '../helpers/without-line-numbers.js';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { UNIQUE_SCOPE_SURFACE_READER } from '../../packages/canonical-model/src/unique-scope.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
  type StorageTransitionEnvelope,
  type VerificationPlanPayloadV1,
} from '../../packages/compiler/src/index.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
  preparePatchForRecording,
  compileInSandbox,
  parseSerializedRelease,
  serializeRelease,
} from '../../packages/customization/src/index.js';
import { describeDrafterKind } from '../../packages/customization/src/ai-draft-kinds.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import { acknowledgementForBase } from '../helpers/reports-preceding-release.js';
import { projectionPayload } from '../compiler/helpers.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;
delete base.staffRoles;
const entity = 'northstar.app:entity.custom_asset';
const type = {
  kind: 'addRecordType',
  label: 'Asset',
  companyOwnership: 'entityOwned',
  fields: [
    { type: 'text', label: 'Name' },
    { type: 'text', label: 'Plate', unique: 'everywhere' },
  ],
};
const lines = {
  kind: 'addLineTable',
  entity,
  label: 'Checks',
  fields: [{ type: 'text', label: 'Serial', unique: 'parent' }],
};
const add = {
  kind: 'addField',
  entity,
  field: { type: 'number', label: 'Unit', unique: 'company' },
};
const arrange = {
  kind: 'arrangeLayout',
  surface: 'northstar.app:surface.custom_asset_list',
  relabel: [
    { field: 'northstar.app:field.custom_asset_plate', label: 'Plate number' },
  ],
};
const patch = (input: unknown) =>
  preparePatchForRecording(CustomizationPatchSchema.parse(input));

test('a scope applies only to new fields whose value and owner support it', () => {
  const shared = { ...type, companyOwnership: 'tenantShared' };
  for (const [changes, message] of [
    [[shared, add], 'company-owned'],
    [
      [
        type,
        { ...add, field: { type: 'text', label: 'Serial', unique: 'parent' } },
      ],
      'line table',
    ],
    [
      [
        type,
        {
          ...lines,
          fields: [
            { type: 'text', label: 'Name' },
            { type: 'yesNo', label: 'Flag', unique: 'parent' },
          ],
        },
      ],
      'Flag',
    ],
    [[type, { ...add, field: { ...add.field, required: true } }], 'optional'],
    [
      [
        type,
        { ...add, field: { label: 'Name', type: 'text', unique: 'company' } },
      ],
      'already exists',
    ],
    [
      [
        {
          ...type,
          fields: [
            type.fields[0],
            { type: 'date', label: 'Due', unique: 'everywhere' },
          ],
        },
      ],
      'Due',
    ],
  ] as const) {
    const result = applyCustomizationPatches(base, changes.map(patch));
    assert.ok(
      result.status === 'unsupported' && result.message.includes(message),
      JSON.stringify(result),
    );
  }
});

test('the visual field controls and generated drafter schemas carry the scope', () => {
  for (const kind of ['addRecordType', 'addLineTable', 'addField'] as const)
    assert.match(
      describeDrafterKind(kind),
      /unique\?: "everywhere"\|"company"\|"parent"/u,
    );
  assert.deepEqual(
    patchFromForm({
      kind: 'addField',
      entity,
      field_1_type: 'text',
      field_1_label: 'Tag',
      field_1_unique: 'everywhere',
    }),
    {
      kind: 'addField',
      entity,
      field: { type: 'text', label: 'Tag', unique: 'everywhere' },
    },
  );
});

test('the compiler uses exact scope columns and a partial index, and replays independent edits after a label change', async () => {
  const stage1 = patch({
    kind: 'changeSet',
    patches: [
      {
        ...type,
        fields: [
          ...type.fields,
          { type: 'number', label: 'Sequence', unique: 'company' },
        ],
      },
      lines,
    ],
  });
  const tag = {
    ...add,
    field: { type: 'text', label: 'Tag', unique: 'everywhere' },
  };
  const stage2 = patch({ kind: 'changeSet', patches: [add, tag, arrange] });
  const chain = [stage1, stage2];
  const prior = applyCustomizationPatches(base, [stage1]);
  assert.ok(prior.status === 'applied');
  const target = structuredClone(prior.authored);
  const plate = (target.fields as { fieldId: string; label: string }[]).find(
    (f) => f.fieldId === 'northstar.app:field.custom_asset_plate',
  )!;
  plate.label = 'Registration plate';
  const replay = replayCustomizationPatches(
    target,
    [stage2],
    [{ patchId: 'follow-up', differentBase: true, parent: prior.authored }],
  );
  assert.equal(
    replay.status,
    'applied',
    JSON.stringify(replay.status === 'applied' ? null : replay),
  );
  const response = await compileInSandbox({
    acknowledgement: acknowledgementForBase(base),
    // LOT-SERIAL-2: without the later rung the shipped number inputs need.
    base: withoutNumberInputs(base),
    tip: serializeRelease(
      parseCompiledApplication(
        readCompiledRelease('apps/web/release/app.compiled'),
      ).application,
    ),
    chain,
  });
  assert.ok(
    response.status === 'compiled',
    JSON.stringify(response.status === 'compiled' ? null : response),
  );
  const { compiled } = parseSerializedRelease(response.steps.at(-1)!.release);
  const scenarios = projectionPayload<VerificationPlanPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.verificationPlan,
  ).scenarios;
  const probes = scenarios
    .filter((s) => s.kind === 'uniquenessFold')
    .map((s) => s.subjectId);
  assert.ok(probes.includes('northstar.app:field.custom_asset_lines_serial'));
  assert.ok(probes.includes('northstar.app:field.custom_asset_plate'));
  assert.ok(!probes.includes('northstar.app:field.custom_asset_tag'));
  assert.deepEqual(
    scenarios
      .filter((s) => s.kind === 'uniquenessExact')
      .map((s) => s.subjectId),
    ['northstar.app:field.custom_asset_sequence'],
  );
  const ref = compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  );
  assert.equal(
    ref?.requiredRuntimeCapability.minimumVersion,
    UNIQUE_SCOPE_SURFACE_READER,
  );
  const storage = projectionPayload<StorageTargetPayloadV1>(
    compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const header = storage.entities.find((e) => e.entityId === entity)!;
  const line = storage.entities.find((e) => e.entityId === entity + '_lines')!;
  const parent = storage.relations.find(
    (r) =>
      r.sourceEntityId === line.entityId && r.ownership === 'parentScopedChild',
  )!;
  const unit = header.columns.find((c) =>
    c.canonicalFieldId.endsWith('_unit'),
  )!;
  assert.ok(unit.nullable);
  const wanted = [
    [
      header,
      [
        'tenant_id',
        'environment_id',
        header.foldedColumns.find((c) => c.canonicalFieldId.endsWith('_plate'))!
          .physicalName,
      ],
    ],
    [
      header,
      ['tenant_id', 'environment_id', 'legal_entity_id', unit.physicalName],
    ],
    [
      line,
      [
        ...parent.foreignKey.sourceColumns,
        line.foldedColumns.find((c) => c.canonicalFieldId.endsWith('_serial'))!
          .physicalName,
      ],
    ],
  ] as const;
  for (const [table, columns] of wanted) {
    const index = table.indexes.find(
      (i) =>
        i.indexKind === 'scopedUnique' &&
        i.columnNames.at(-1) === columns.at(-1),
    );
    assert.deepEqual(index?.columnNames, columns);
    assert.equal(index?.predicate, 'archived_at IS NULL');
  }
  const transition = projectionPayload<StorageTransitionEnvelope>(
    compiled,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  const column = transition.elements.find(
    (e) => e.physicalObjectName === unit.physicalName,
  )!;
  const key = transition.elements.find(
    (e) => e.kind === 'createIndex' && e.fieldId === unit.canonicalFieldId,
  )!;
  assert.ok(key.declaredDependencyIds.includes(column.elementId));
});
