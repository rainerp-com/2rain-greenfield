import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  compileInSandbox,
  customizationTargets,
  parseSerializedRelease,
  serializeRelease,
} from '../../packages/customization/src/index.js';
import { addChoice } from '../../packages/customization/src/apply/choice.js';
import { EXTENSIBLE_PLATFORM_CHOICE_FIELDS } from '../../packages/customization/src/apply/shared.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { StorageTransitionEnvelope } from '../../packages/compiler/src/index.js';

const authoredPath = 'apps/web/release/app.authored.json';
const base: {
  fields: {
    fieldId: string;
    label: string;
    fieldType: {
      kind: string;
      options?: { optionId: string; label: string }[];
    };
  }[];
} = JSON.parse(readFileSync(authoredPath, 'utf8'));
const field = 'northstar.app:field.location_type';
const option = 'northstar.app:option.custom_location_type_van';
const van = { kind: 'addChoice', enumField: field, option: 'Van' } as const;

test('Van compiles with a tenant option ID and one widening at the existing reader floors', async () => {
  const tip = parseCompiledApplication(
    JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
  ).application;
  const result = await compileInSandbox({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base,
    chain: [van],
    tip: serializeRelease(tip),
  });
  assert.ok(
    result.status === 'compiled',
    result.status === 'compiled' ? '' : JSON.stringify(result),
  );
  const release = parseSerializedRelease(result.steps[0]!.release);
  const definition = JSON.parse(
    new TextDecoder().decode(release.normalizedDefinitionBytes),
  );
  const fields: typeof base.fields = definition.fields;
  const offered = customizationTargets(definition).choiceFields;
  assert.deepEqual(
    offered.map((f) => f.fieldId),
    [field],
  );
  assert.ok(offered[0]!.options.includes('Van'));
  assert.equal(
    fields
      .find((f) => f.fieldId === field)
      ?.fieldType.options?.find((o) => o.label === 'Van')?.optionId,
    option,
  );
  const transition = release.compiled.bundle.artifacts
    .map(
      (a) =>
        JSON.parse(
          new TextDecoder().decode(a.canonicalBytes),
        ) as StorageTransitionEnvelope,
    )
    .find((a) => a.kind === 'storageTransitionEnvelope');
  assert.deepEqual(
    transition?.elements.map((e) => [e.kind, e.fieldId]),
    [['widenEnumDomain', field]],
  );
  const floors = (compiled: typeof tip.compiled) =>
    compiled.bundle.releaseManifest.projections.map((p) => [
      p.familyId,
      p.requiredRuntimeCapability.minimumVersion,
    ]);
  assert.deepEqual(floors(release.compiled), floors(tip.compiled));
});

test('every other first-party choice and currency field returns the platform-owned refusal', () => {
  for (const f of base.fields.filter(
    (f) =>
      f.fieldId !== field &&
      (f.fieldType.kind === 'enumFieldType' ||
        /_(currency|state|kind)$/u.test(f.fieldId)),
  )) {
    const refusal = addChoice(base, f.fieldId, 'Net 90');
    assert.equal(
      refusal?.status === 'refused' && refusal.code,
      'CUSTOMIZE_CHOICE_PLATFORM_OWNED',
      f.fieldId,
    );
  }
});

test('adding an option to a tenant field preserves its existing ID format', () => {
  const tenantField = structuredClone(
    base.fields.find((f) => f.fieldId === field)!,
  );
  tenantField.fieldId = 'northstar.app:field.custom_location_category';
  assert.equal(
    addChoice(
      { fields: [tenantField], package: { namespace: 'northstar.app' } },
      tenantField.fieldId,
      'Service van',
    ),
    null,
  );
  assert.equal(
    tenantField.fieldType.options!.at(-1)?.optionId,
    'northstar.app:option.custom_location_category_service_van',
  );
});

test('a label-only base upgrade replays the stored choice with the same ID', () => {
  const relabelled = structuredClone(base);
  const type = relabelled.fields.find((f) => f.fieldId === field)!;
  type.label = 'Location category';
  type.fieldType.options![0]!.label = 'Warehouse storage';
  const result = replayCustomizationPatches(
    relabelled,
    [van],
    [{ patchId: 'van', differentBase: true, parent: base }],
  );
  assert.ok(
    result.status === 'applied',
    result.status === 'applied' ? '' : JSON.stringify(result),
  );
  const fields = result.authored.fields as typeof base.fields;
  assert.deepEqual(
    fields
      .find((f) => f.fieldId === field)
      ?.fieldType.options?.map((o) => [o.optionId, o.label]),
    [
      ...type.fieldType.options!.map((o) => [o.optionId, o.label]),
      [option, 'Van'],
    ],
  );
});

test('engines do not read a platform field that admits tenant choices', () => {
  // Only mask existing non-engine uses outside the location definition and list declarations.
  const declarations: Record<string, string[]> = {
    'packages/domain/src/app/builder.ts': [
      'locationType: `${APPLICATION_NAMESPACE}:field.location_type`,',
    ],
    'packages/domain/src/app/seed.ts': [
      '...demoLocations.map(([code, name, locationType], index) =>',
      'locationRecord(index + 21, code, name, locationType),',
      '...distributorLocations.map(([code, name, locationType], index) =>',
      'locationRecord(3001 + index, code, name, locationType),',
      'locationType: string,',
      '[APPLICATION_IDS.location.fieldIds.locationType]: locationType,',
    ],
    'packages/domain/src/location/workspace.ts': [
      "id('column', 'location_type'),",
    ],
    // Google geocoder precision.
    'packages/postgres-provider/src/address-provider.ts': [
      'location_type: z.enum([',
      '}[first.geometry.location_type],',
    ],
  };
  const files = globSync(
    'packages/{postgres-provider,domain}/src/**/*.{ts,js,mjs,cjs,sql}',
  );
  assert.ok(
    files.includes(
      'packages/postgres-provider/src/inventory-posting-service.ts',
    ),
  );
  assert.ok(files.includes('packages/domain/src/inventory/contracts.ts'));
  for (const file of files) {
    if (
      file === 'packages/domain/src/location/definition.ts' ||
      file === 'packages/domain/src/app/list-declarations.ts'
    )
      continue;
    const source = readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => !declarations[file]?.includes(line.trim()))
      .join('\n')
      .toLowerCase();
    for (const id of EXTENSIBLE_PLATFORM_CHOICE_FIELDS) {
      assert.ok(
        !source.includes(id) && !source.includes(id.replaceAll('_', '')),
        `${file} refers to extensible platform field ${id}`,
      );
    }
  }
});
