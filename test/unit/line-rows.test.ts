/**
 * LINE-ROWS-1: line rows are records like any other. G3: a line carries a
 * to-one link to any record type with a list and record page -- a job's task
 * line to an asset, an invoice line to an item, a receipt line to a lot.
 * The link is a reference relation of the line, so the compiler classifies
 * its company semantics and storage keeps a company-owned line on targets of
 * its own company; it is chosen when the line is added (create-only).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  canonicalize,
  LINE_RELATION_READER,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  compileApplicationRelease,
  DEFAULT_COMPILER_LIMITS,
  expectedActiveReleaseFrom,
  MODULE_COMPILER_PROFILE,
  PROJECTION_FAMILY_IDS,
} from '../../packages/compiler/src/index.js';
import {
  applyCustomizationPatches,
  checkCreateTimeLinks,
  compileInSandbox,
  customPermissionBindings,
  parseCustomizationPatch,
  parseSerializedRelease,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  SUPPORTED_RUNTIME_CAPABILITIES,
  unsupportedRuntimeCapability,
} from '../../packages/runtime/src/request-runtime-view.js';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const NS = 'northstar.app';
const authoredPath = resolve('apps/web/release/app.authored.json');
const authored = JSON.parse(readFileSync(authoredPath, 'utf8')) as Json;
const tip = parseCompiledApplication(
  JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
);
const acknowledgement = readUnboundPermissionAcknowledgementFor(
  authoredPath,
  `${NS}:package.application`,
);

const JOB = `${NS}:entity.custom_job`;
const TASKS = `${NS}:entity.custom_job_lines`;
const ASSET = `${NS}:entity.custom_asset`;
const ASSET_LINK = `${NS}:relation.custom_job_lines_asset`;
const ITEM_LINK = `${NS}:relation.custom_job_lines_item`;

const asset = (companyOwnership = 'entityOwned') => ({
  kind: 'addRecordType',
  label: 'Asset',
  companyOwnership,
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const job = (companyOwnership = 'entityOwned') => ({
  kind: 'addRecordType',
  label: 'Job',
  companyOwnership,
  fields: [{ label: 'Name', type: 'text', required: true }],
});
const tasks = {
  kind: 'addLineTable',
  entity: JOB,
  label: 'Tasks',
  fields: [
    { label: 'Description', type: 'text' },
    { label: 'Hours', type: 'number' },
  ],
};
const assetLink = {
  kind: 'addLink',
  entity: TASKS,
  label: 'Asset',
  target: ASSET,
  required: true,
};
const itemLink = {
  kind: 'addLink',
  entity: TASKS,
  label: 'Item',
  target: `${NS}:entity.item`,
};

function patch(input: unknown): CustomizationPatch {
  const parsed = parseCustomizationPatch(input);
  if (parsed.status !== 'parsed')
    throw new Error(`test patch did not parse: ${JSON.stringify(parsed)}`);
  return parsed.patch;
}
const change = (...members: object[]) =>
  patch({ kind: 'changeSet', patches: members });

/** The probe route: the applied definition compiled as the fixtures do. */
function compileApplied(applied: Json) {
  const normalized = normalizeApplicationPackage({
    ...applied,
    package: { ...applied.package, provenance: 'firstParty' },
  });
  return compileApplicationRelease(
    {
      kind: 'compilerInput',
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(tip.bootstrap.compiled),
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes: new TextEncoder().encode(
        canonicalize(normalized),
      ),
      profile: {
        ...MODULE_COMPILER_PROFILE,
        languageVersion: normalized.languageVersion,
        normalizationProfileVersion: normalized.normalizationProfileVersion,
      },
    },
    {
      ...acknowledgement,
      evaluatorBindings: [
        ...(acknowledgement.evaluatorBindings ?? []),
        ...(customPermissionBindings(applied) as NonNullable<
          typeof acknowledgement.evaluatorBindings
        >),
      ],
    },
  );
}

function apply(...chain: CustomizationPatch[]): Json {
  const applied = applyCustomizationPatches(authored, chain);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return (applied as { authored: Json }).authored;
}

const decoded = (artifact: Json) =>
  JSON.parse(
    Buffer.from(String(artifact.canonicalBytesBase64), 'base64').toString(
      'utf8',
    ),
  ) as Json;

test('a line links to a tenant record type and to a first-party one, chosen when the line is added', () => {
  const definition = apply(change(asset(), job(), tasks, assetLink, itemLink));
  const relation = (definition.relations as Json[]).find(
    (value) => value.relationId === ASSET_LINK,
  )!;
  assert.equal(relation.ownership, 'reference');
  assert.equal(relation.sourceEntity.targetId, TASKS);
  assert.equal(relation.targetEntity.targetId, ASSET);
  assert.equal(relation.required, true);
  const surfaces = definition.surfaces as Json[];
  const editor = surfaces.find(
    (surface) => surface.surfaceId === `${NS}:surface.custom_job_form`,
  )!.documentEditor;
  assert.deepEqual(
    editor.lineRelations.map((value: Json) => [
      value.fieldId,
      value.reference.queryId,
    ]),
    [
      [ASSET_LINK, `${NS}:query.custom_asset_list`],
      [ITEM_LINK, `${NS}:query.item_list`],
    ],
  );
  // The link is not a line field: the line's update carries no relations.
  assert.ok(
    !editor.lineFields.some((field: Json) => field.fieldId === ASSET_LINK),
  );
  const dataset = surfaces.find(
    (surface) => surface.surfaceId === `${NS}:surface.custom_job_detail`,
  )!.composition.children[0];
  const column = dataset.columns.find(
    (value: Json) => value.field === ASSET_LINK,
  );
  assert.equal(
    column.reference.query.targetId,
    `${NS}:query.custom_asset_list`,
  );
  const compiled = compileApplied(definition);
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled));
});

test('the surface floor rises to the line-link rung and an older reader refuses it by name', () => {
  const compiled = compileApplied(
    apply(change(asset(), job(), tasks, assetLink)),
  ) as Json;
  assert.equal(compiled.status, 'compiled');
  const family = PROJECTION_FAMILY_IDS.surfaceManifest;
  const requirement = (
    compiled.bundle.releaseManifest.projections as Json[]
  ).find(
    (projection) => projection.familyId === family,
  )!.requiredRuntimeCapability;
  assert.equal(requirement.minimumVersion, LINE_RELATION_READER);
  assert.equal(unsupportedRuntimeCapability(family, requirement), null);
  assert.match(
    unsupportedRuntimeCapability(family, requirement, {
      [family]: {
        capabilityId: requirement.capabilityId,
        maximumSupportedVersion: LINE_RELATION_READER - 1,
      },
    }) ?? '',
    new RegExp(`requires version ${String(LINE_RELATION_READER)}`, 'u'),
  );
  assert.equal(
    SUPPORTED_RUNTIME_CAPABILITIES[family]!.maximumSupportedVersion >=
      LINE_RELATION_READER,
    true,
  );
  // Without a line link the release keeps the floor it had.
  const plain = compileApplied(apply(change(asset(), job(), tasks))) as Json;
  assert.ok(
    (plain.bundle.releaseManifest.projections as Json[]).find(
      (projection) => projection.familyId === family,
    )!.requiredRuntimeCapability.minimumVersion < LINE_RELATION_READER,
  );
});

test('a company-owned line keeps its link inside its own company and a shared line cannot reach a company-owned record', () => {
  const compiled = compileApplied(
    apply(change(asset(), job(), tasks, assetLink, itemLink)),
  ) as Json;
  assert.equal(compiled.status, 'compiled');
  const storage = (compiled.bundle.artifacts as Json[])
    .map(
      (artifact) =>
        JSON.parse(new TextDecoder().decode(artifact.canonicalBytes)) as Json,
    )
    .filter((payload) => payload.kind === 'storageTargetPayload')
    .flatMap((payload) => payload.relations as Json[]);
  const link = storage.find((value) => value.relationId === ASSET_LINK);
  assert.ok(link, 'the compiled storage names the line link');
  // The foreign key carries the company column on both sides: a line of one
  // company cannot point at an asset of another (rule 2: same tenant).
  assert.deepEqual(link.foreignKey.sourceColumns.slice(0, 3), [
    'tenant_id',
    'environment_id',
    'legal_entity_id',
  ]);
  assert.deepEqual(link.foreignKey.targetColumns.slice(0, 3), [
    'tenant_id',
    'environment_id',
    'legal_entity_id',
  ]);
  const shared = compileApplied(
    apply(change(asset(), job('tenantShared'), tasks, assetLink)),
  );
  assert.notEqual(shared.status, 'compiled');
  assert.match(
    JSON.stringify(shared),
    /INVENTORY_RELATION_ENTITY_SEMANTICS_UNDECLARED/u,
  );
});

test('a line link is created with its line table; a later one stays refused', () => {
  assert.equal(
    checkCreateTimeLinks(change(asset(), job(), tasks, assetLink)),
    null,
  );
  assert.equal(
    checkCreateTimeLinks(patch(assetLink))?.missingCapability,
    'links on a published record type',
  );
  // A line table created earlier is published: its link is a later one.
  assert.equal(
    checkCreateTimeLinks(change(asset(), assetLink))?.missingCapability,
    'links on a published record type',
  );
});

test('a required line link must be offered by the editor', () => {
  const definition = apply(change(asset(), job(), tasks, assetLink));
  const form = (definition.surfaces as Json[]).find(
    (surface) => surface.surfaceId === `${NS}:surface.custom_job_form`,
  )!;
  delete form.documentEditor.lineRelations;
  assert.throws(
    () => normalizeApplicationPackage(definition),
    (error: unknown) =>
      /picker for each required line relation/u.test(JSON.stringify(error)),
  );
});

test('a line link compiles through Customize and the serving binary reads the release', async () => {
  const result = await compileInSandbox({
    acknowledgement,
    base: authored,
    chain: [change(asset(), job(), tasks, assetLink, itemLink)],
    tip: serializeRelease(tip.application),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result.status === 'compiled' ? [] : result),
  );
  if (result.status !== 'compiled') return;
  const release = parseSerializedRelease(result.steps[0]!.release);
  const surfaces = release.compiled.bundle.releaseManifest.projections.find(
    (projection) =>
      projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
  )!;
  assert.equal(
    unsupportedRuntimeCapability(
      PROJECTION_FAMILY_IDS.surfaceManifest,
      surfaces.requiredRuntimeCapability,
    ),
    null,
  );
  const payload = result.steps[0]!.release.artifacts.map(decoded).find(
    (artifact) => artifact.kind === 'surfaceManifestPayload',
  )!;
  const form = (payload.surfaces as Json[]).find(
    (surface) => surface.surfaceId === `${NS}:surface.custom_job_form`,
  )!;
  assert.deepEqual(
    form.documentEditor.lineRelations.map((value: Json) => value.fieldId),
    [ASSET_LINK, ITEM_LINK],
  );
  // A later link on the published lines is refused before it is applied.
  const later = await compileInSandbox({
    acknowledgement,
    base: authored,
    chain: [change(asset(), job(), tasks), patch(assetLink)],
    tip: serializeRelease(tip.application),
  });
  assert.equal(
    later.status === 'unsupported' && later.missingCapability,
    'links on a published record type',
  );
});
