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
  VersionedNormalizedApplicationPackageSchema,
  LINE_ADDRESS_READER,
  LINE_DATE_TIME_FIELD_READER,
  LINE_RELATION_READER,
  LINE_TRANSITION_OPERATION_READER,
  LONG_LIFECYCLE_READER,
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
  customizationTargets,
  parseCustomizationPatch,
  parseSerializedRelease,
  serializeRelease,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { compileAddressBindings } from '../../packages/compiler/src/address.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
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

test('line rows are refused by name as link targets from headers and lines', () => {
  for (const source of [JOB, TASKS]) {
    assert.deepEqual(
      applyCustomizationPatches(authored, [
        change(job(), tasks, { ...assetLink, entity: source, target: TASKS }),
      ]),
      {
        status: 'unsupported',
        missingCapability: 'links to a line row',
        message:
          'Links to line rows are not supported. Choose the header or another independent record type as the link target.',
        patchIndex: 0,
      },
    );
  }
  const targets = customizationTargets(
    apply(change(job(), tasks)) as Parameters<typeof customizationTargets>[0],
  ).linkTargets;
  assert.ok(targets);
  assert.ok(targets.some(({ entityId }) => entityId === JOB));
  assert.ok(!targets.some(({ entityId }) => entityId === TASKS));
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

// ---------------------------------------------------------------- G7
const lineStarts = {
  kind: 'addDateTimeField',
  schemaVersion: 'northstar.date-time-field/v1',
  target: { kind: 'tenantRecordType', recordTypeId: TASKS },
  fieldId: `${NS}:field.custom_job_lines_starts_at`,
  label: 'Starts at',
  required: false,
  zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
};

test('a line row carries its own date-time, entered with the line and shown in the line table', () => {
  for (const chain of [
    [change(asset(), job(), tasks, lineStarts)],
    // Added to a published line table: a nullable column.
    [change(asset(), job(), tasks), patch(lineStarts)],
  ]) {
    const definition = apply(...chain);
    const surfaces = definition.surfaces as Json[];
    const editor = surfaces.find(
      (surface) => surface.surfaceId === `${NS}:surface.custom_job_form`,
    )!.documentEditor;
    assert.ok(
      editor.lineFields.some(
        (field: Json) => field.fieldId === lineStarts.fieldId,
      ),
    );
    const dataset = surfaces.find(
      (surface) => surface.surfaceId === `${NS}:surface.custom_job_detail`,
    )!.composition.children[0];
    assert.ok(
      dataset.columns.some(
        (column: Json) => column.field === lineStarts.fieldId,
      ),
    );
    const compiled = compileApplied(definition) as Json;
    assert.equal(
      compiled.status,
      'compiled',
      JSON.stringify(compiled.diagnostics?.slice(0, 3)),
    );
    const family = PROJECTION_FAMILY_IDS.surfaceManifest;
    const requirement = (
      compiled.bundle.releaseManifest.projections as Json[]
    ).find(
      (projection) => projection.familyId === family,
    )!.requiredRuntimeCapability;
    assert.equal(requirement.minimumVersion, LINE_DATE_TIME_FIELD_READER);
    assert.match(
      unsupportedRuntimeCapability(family, requirement, {
        [family]: {
          capabilityId: requirement.capabilityId,
          maximumSupportedVersion: LINE_DATE_TIME_FIELD_READER - 1,
        },
      }) ?? '',
      new RegExp(
        `requires version ${String(LINE_DATE_TIME_FIELD_READER)}`,
        'u',
      ),
    );
  }
});

// ---------------------------------------------------------------- G6a
test('a lifecycle takes up to twelve states and no more', () => {
  const states = (count: number) =>
    Array.from({ length: count }, (_, index) => ({
      label: `Stage ${String(index + 1)}`,
    }));
  const lifecycle = (count: number) => ({
    kind: 'declareLifecycle',
    entity: ASSET,
    initial: 'Stage 1',
    states: states(count),
    transitions: states(count)
      .slice(1)
      .map((state, index) => ({
        label: `Advance ${String(index + 1)}`,
        from: `Stage ${String(index + 1)}`,
        to: state.label,
      })),
  });
  const compiled = compileApplied(
    apply(change(asset(), lifecycle(12))),
  ) as Json;
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled));
  const thirteen = parseCustomizationPatch({
    kind: 'changeSet',
    patches: [asset(), lifecycle(13)],
  });
  assert.equal(thirteen.status, 'invalid');
});

// ---------------------------------------------------------------- G6b, G6c
const jobLifecycle = {
  kind: 'declareLifecycle',
  entity: JOB,
  initial: 'Planned',
  states: [
    { label: 'Planned' },
    { label: 'Active' },
    { label: 'Closed' },
    { label: 'Cancelled' },
  ],
  transitions: [
    { label: 'Start', from: 'Planned', to: 'Active' },
    { label: 'Close', from: 'Active', to: 'Closed' },
    { label: 'Cancel', from: 'Planned', to: 'Cancelled' },
  ],
};
const taskLifecycle = {
  kind: 'declareLifecycle',
  entity: TASKS,
  initial: 'Booked',
  states: [{ label: 'Booked' }, { label: 'Out' }, { label: 'Returned' }],
  transitions: [
    { label: 'Deliver', from: 'Booked', to: 'Out' },
    { label: 'Return', from: 'Out', to: 'Returned' },
  ],
};
const payloads = (compiled: Json) =>
  (compiled.bundle.artifacts as Json[]).map(
    (artifact) =>
      JSON.parse(new TextDecoder().decode(artifact.canonicalBytes)) as Json,
  );
const floorOf = (compiled: Json, family: string) =>
  (compiled.bundle.releaseManifest.projections as Json[]).find(
    (projection) => projection.familyId === family,
  )!.requiredRuntimeCapability.minimumVersion as number;

test('each line moves on its own lifecycle while its header is in a state with an action', () => {
  const definition = apply(
    change(asset(), job(), tasks, jobLifecycle, taskLifecycle),
  );
  const detail = (definition.surfaces as Json[]).find(
    (surface) => surface.surfaceId === `${NS}:surface.custom_job_detail`,
  )!.composition;
  const dataset = detail.children[0];
  assert.equal(dataset.presentation.selection, 'explicit');
  assert.ok(
    dataset.columns.some((column: Json) =>
      String(column.field).endsWith(
        'derived_state_field.machine.custom_job_lines',
      ),
    ),
  );
  assert.deepEqual(
    detail.actions
      .filter((action: Json) => action.datasetId === dataset.datasetId)
      .map((action: Json) => action.label),
    ['Deliver', 'Return'],
  );
  const compiled = compileApplied(definition) as Json;
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled));
  const catalog = payloads(compiled).find(
    (payload) => payload.kind === 'operationCatalogPayload',
  )!;
  const deliver = (catalog.operations as Json[]).find(
    (operation) =>
      operation.operationId ===
      `${NS}:operation.custom_job_lines_action_deliver`,
  )!;
  // Compiled into the release: Planned and Active have actions; Closed and
  // Cancelled have none, so no line moves under a closed or cancelled job.
  assert.deepEqual(deliver.parentStates, {
    relationId: `${NS}:relation.custom_job_lines_parent`,
    stateFieldId: `${NS}:derived_state_field.machine.custom_job`,
    stateIds: [
      `${NS}:state.custom_job_active`,
      `${NS}:state.custom_job_planned`,
    ],
  });
  // The header's own moves keep the header guard path (no parentStates).
  assert.equal(
    (catalog.operations as Json[]).find(
      (operation) =>
        operation.operationId === `${NS}:operation.custom_job_action_start`,
    )!.parentStates,
    undefined,
  );
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  assert.equal(floorOf(compiled, family), LINE_TRANSITION_OPERATION_READER);
  assert.match(
    unsupportedRuntimeCapability(
      family,
      (compiled.bundle.releaseManifest.projections as Json[]).find(
        (projection) => projection.familyId === family,
      )!.requiredRuntimeCapability,
      {
        [family]: {
          capabilityId: 'northstar.runtime:capability.operation-catalog',
          maximumSupportedVersion: LINE_TRANSITION_OPERATION_READER - 1,
        },
      },
    ) ?? '',
    new RegExp(
      `requires version ${String(LINE_TRANSITION_OPERATION_READER)}`,
      'u',
    ),
  );
});

test('a lifecycle id that would collide is refused, never re-pointed', () => {
  // A header state "Lines out" and a line state "Out" would share one id.
  const outcome = applyCustomizationPatches(authored, [
    change(
      asset(),
      job(),
      tasks,
      {
        ...jobLifecycle,
        states: [...jobLifecycle.states, { label: 'Lines out' }],
      },
      taskLifecycle,
    ),
  ]);
  assert.equal(outcome.status, 'refused', JSON.stringify(outcome));
  assert.equal(
    outcome.status === 'refused' && outcome.code,
    'CUSTOMIZE_DUPLICATE_LABEL',
  );
});

test('a header lifecycle of nine states raises the surface floor to the long-lifecycle rung', () => {
  const nine = {
    kind: 'declareLifecycle',
    entity: ASSET,
    initial: 'S1',
    states: Array.from({ length: 9 }, (_, index) => ({
      label: `S${String(index + 1)}`,
    })),
    transitions: [{ label: 'Go', from: 'S1', to: 'S9' }],
  };
  const compiled = compileApplied(apply(change(asset(), nine))) as Json;
  assert.equal(compiled.status, 'compiled', JSON.stringify(compiled));
  assert.equal(
    floorOf(compiled, PROJECTION_FAMILY_IDS.surfaceManifest),
    LONG_LIFECYCLE_READER,
  );
  // This binary serves it: the surface reader reaches LONG_LIFECYCLE_READER.
  assert.equal(
    unsupportedRuntimeCapability(
      PROJECTION_FAMILY_IDS.surfaceManifest,
      (compiled.bundle.releaseManifest.projections as Json[]).find(
        (projection) =>
          projection.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
      )!.requiredRuntimeCapability,
    ),
    null,
  );
});

const unitLifecycle = {
  kind: 'declareLifecycle',
  entity: ASSET,
  initial: 'Available',
  states: [{ label: 'Available' }, { label: 'On rent' }],
  transitions: [{ label: 'Send out', from: 'Available', to: 'On rent' }],
};
const softDown = {
  kind: 'extendLifecycle',
  entity: ASSET,
  states: [{ label: 'Soft down', role: 'attention' }],
  transitions: [
    { label: 'Flag soft down', from: 'Available', to: 'Soft down' },
    { label: 'Clear soft down', from: 'Soft down', to: 'Available' },
  ],
};

test('a published lifecycle grows add-only and the release transition admits it', async () => {
  const before = apply(change(asset(), unitLifecycle));
  const after = apply(change(asset(), unitLifecycle), patch(softDown));
  const machine = (value: Json) =>
    (value.stateMachines as Json[]).find(
      (candidate) => candidate.entity.targetId === ASSET,
    )!;
  // Every existing state and action keeps its id, label and order.
  for (const key of ['states', 'transitions'] as const)
    for (const [index, entry] of (machine(before)[key] as Json[]).entries()) {
      const kept = { ...(machine(after)[key] as Json[])[index] };
      const original = { ...entry };
      delete kept.terminal;
      delete original.terminal;
      assert.deepEqual(kept, original);
    }
  assert.deepEqual(
    (machine(after).states as Json[]).map((state) => [
      state.label,
      state.orderKey,
    ]),
    [
      ['Available', 10],
      ['On rent', 20],
      ['Soft down', 30],
    ],
  );
  assert.equal(
    machine(after).initialState.targetId,
    machine(before).initialState.targetId,
  );
  const detail = (after.surfaces as Json[]).find(
    (surface) => surface.surfaceId === `${NS}:surface.custom_asset_detail`,
  )!.composition;
  assert.deepEqual(
    detail.presentation.progression.steps.map((step: Json) => step.label),
    ['Available', 'On rent', 'Soft down'],
  );
  // Compiled as a release transition from the published lifecycle: the
  // stored state field widens by one option, which storage admits.
  const result = await compileInSandbox({
    acknowledgement,
    base: authored,
    chain: [change(asset(), unitLifecycle), patch(softDown)],
    tip: serializeRelease(tip.application),
  });
  assert.equal(
    result.status,
    'compiled',
    JSON.stringify(result.status === 'compiled' ? [] : result),
  );
});

test('an extension that would rename, collide or overflow is refused, typed', () => {
  const published = patch(change(asset(), unitLifecycle));
  const outcome = (extension: object) =>
    applyCustomizationPatches(authored, [published, patch(extension)]);
  const existing = outcome({ ...softDown, states: [{ label: 'On rent' }] });
  assert.equal(
    existing.status === 'refused' && existing.code,
    'CUSTOMIZE_DUPLICATE_LABEL',
  );
  const action = outcome({
    ...softDown,
    transitions: [{ label: 'Send out', from: 'Available', to: 'Soft down' }],
  });
  assert.equal(
    action.status === 'refused' && action.code,
    'CUSTOMIZE_DUPLICATE_LABEL',
  );
  const overflow = applyCustomizationPatches(authored, [
    published,
    patch({
      kind: 'extendLifecycle',
      entity: ASSET,
      states: Array.from({ length: 10 }, (_, index) => ({
        label: `Extra ${String(index + 1)}`,
      })),
      transitions: [],
    }),
    patch({ ...softDown, transitions: [] }),
  ]);
  assert.equal(
    overflow.status === 'unsupported' && overflow.missingCapability,
    'lifecycles over twelve states',
  );
  const none = applyCustomizationPatches(authored, [
    patch(asset()),
    patch(softDown),
  ]);
  assert.equal(
    none.status === 'unsupported' && none.missingCapability,
    'extending a lifecycle that does not exist',
  );
  // Declaring again is still an edit, refused by name.
  const again = outcome({ ...unitLifecycle, initial: 'On rent' });
  assert.equal(
    again.status === 'unsupported' && again.missingCapability,
    'editing a declared lifecycle',
  );
});

test('a field added to a line table that has its own lifecycle keeps the line list status column and compiles', () => {
  // The PostgreSQL suite's change set: a line lifecycle, then a line
  // date-time (with the table, and later). The line list selects the derived
  // state field, which is no stored field; declaring that list's columns once
  // crashed the drafter (TypeError reading fieldId).
  const later = {
    kind: 'addField',
    entity: TASKS,
    field: { label: 'Notes', type: 'text' },
  };
  for (const chain of [
    [
      change(
        asset(),
        job(),
        tasks,
        assetLink,
        jobLifecycle,
        taskLifecycle,
        lineStarts,
      ),
    ],
    [change(asset(), job(), tasks, jobLifecycle, taskLifecycle), patch(later)],
    // A later line field labelled "Status" keeps its own column id.
    [
      change(asset(), job(), tasks, jobLifecycle, taskLifecycle),
      patch(later),
      patch({ ...later, field: { label: 'Status', type: 'text' } }),
    ],
  ]) {
    const definition = apply(...chain);
    const listing = (definition.surfaces as Json[]).find(
      (surface) => surface.surfaceId === `${NS}:surface.custom_job_lines_list`,
    )!.list;
    assert.ok(
      listing.columns.some(
        (column: Json) =>
          column.field ===
            `${NS}:derived_state_field.machine.custom_job_lines` &&
          column.role === 'status',
      ),
      JSON.stringify(listing.columns),
    );
    const ids = listing.columns.map((column: Json) => column.columnId);
    assert.equal(new Set(ids).size, ids.length, JSON.stringify(ids));
    const compiled = compileApplied(definition) as Json;
    assert.equal(
      compiled.status,
      'compiled',
      JSON.stringify(compiled.diagnostics?.slice(0, 3)),
    );
  }
});

test('a release whose only rule consumer is a line lifecycle is not read as rule-carried at its floor', async () => {
  const { operationConsumesRules } =
    await import('../../packages/postgres-provider/src/request-runtime-view-service.js');
  const none = { lineTransitions: false, otherFeature: false };
  // The floor is the line-transition reader and nothing else carries it: the
  // serving check must not demand a rule projection (it was refused before).
  assert.equal(
    operationConsumesRules({
      ...none,
      lineTransitions: true,
      operationFloor: LINE_TRANSITION_OPERATION_READER,
    }),
    false,
  );
  // An older floor with no line lifecycle still reads as rule-carried.
  assert.equal(
    operationConsumesRules({
      ...none,
      operationFloor: LINE_TRANSITION_OPERATION_READER,
    }),
    true,
  );
  assert.equal(operationConsumesRules({ ...none, operationFloor: 0 }), false);
});

test('named line tables compile, arrange and replay independently of the document grid', () => {
  const parts = { ...tasks, label: 'Spare parts' };
  const partsId = JOB + '_spare_parts';
  const first = change(asset(), job(), tasks, assetLink, jobLifecycle);
  const more = change(
    parts,
    { ...assetLink, entity: partsId },
    { ...tasks, label: 'Stops' },
  );
  assert.equal(checkCreateTimeLinks(more, [JOB]), null);
  const members = (entity: string) => {
    const local = entity.split(':entity.')[1]!;
    const surface = `${NS}:surface.${local}_list`;
    return [
      { ...taskLifecycle, entity },
      {
        kind: 'extendLifecycle',
        entity,
        states: [{ label: 'Reviewed' }],
        transitions: [{ label: 'Review', from: 'Returned', to: 'Reviewed' }],
      },
      {
        kind: 'arrangeLayout',
        surface,
        order: [`${NS}:field.${local}_description`],
      },
      {
        kind: 'saveListView',
        surface,
        label: 'Summary',
        columns: [`${NS}:list_column.${local}_list_${local}_line_number`],
        sort: [],
        filters: [],
      },
      {
        kind: 'addCalculatedDisplayField',
        field: {
          kind: 'calculatedDisplayField',
          schemaVersion: 'v6',
          entityId: entity,
          fieldId: `${NS}:field.${local}_double`,
          label: 'Double hours',
          expression: {
            kind: 'decimalArithmetic',
            schemaVersion: 'v6',
            operator: 'add',
            left: {
              kind: 'field',
              schemaVersion: 'v6',
              fieldId: `${NS}:field.${local}_hours`,
            },
            right: {
              kind: 'field',
              schemaVersion: 'v6',
              fieldId: `${NS}:field.${local}_hours`,
            },
          },
          resultType: { precision: 20, scale: 0, currency: null, unit: null },
          displaySinks: [
            { kind: 'record', surfaceId: `${NS}:surface.${local}_detail` },
            { kind: 'list', surfaceId: surface },
          ],
        },
      },
      { kind: 'addField', entity, field: { label: 'Notes', type: 'longText' } },
      {
        ...lineStarts,
        target: { kind: 'tenantRecordType', recordTypeId: entity },
        fieldId: `${NS}:field.${local}_starts_at`,
      },
    ].map(patch);
  };
  const followup = [
    ...members(TASKS),
    ...members(partsId),
    patch({
      kind: 'arrangeLayout',
      surface: NS + ':surface.custom_job_list',
      relabel: [{ field: NS + ':field.custom_job_name', label: 'Job title' }],
    }),
  ];
  const result = apply(first, more, ...followup);
  const surface = (local: string) =>
    (result.surfaces as Json[]).find(
      (s) => s.surfaceId === NS + ':surface.' + local,
    )!;
  const editor = surface('custom_job_form').documentEditor;
  assert.equal(
    editor.parentRelationId,
    NS + ':relation.custom_job_lines_parent',
  );
  assert.ok(
    surface('custom_job_form').slots.some(
      (slot: Json) => slot.slot === 'childTables',
    ),
  );
  assert.deepEqual(
    editor.lineRelations.map((r: Json) => r.fieldId),
    [ASSET_LINK],
  );
  assert.deepEqual(
    editor.lineFields.map((f: Json) => f.fieldId),
    ['description', 'hours', 'notes', 'starts_at'].map(
      (s) => NS + ':field.custom_job_lines_' + s,
    ),
  );
  const composition = surface('custom_job_detail').composition;
  assert.deepEqual(
    composition.children.map((c: Json) => [c.label, c.orderKey]),
    [
      ['Tasks', 10],
      ['Spare parts', 20],
      ['Stops', 30],
    ],
  );
  for (const local of ['custom_job_lines', 'custom_job_spare_parts']) {
    const dataset = composition.children.find(
      (c: Json) => c.parent.relationId === `${NS}:relation.${local}_parent`,
    );
    for (const id of [
      `field.${local}_notes`,
      `field.${local}_starts_at`,
      `relation.${local}_asset`,
      `derived_state_field.machine.${local}`,
    ])
      assert.ok(
        dataset.columns.some((c: Json) => c.field === NS + ':' + id),
        id,
      );
    assert.ok(
      composition.actions.some(
        (a: Json) => a.datasetId === dataset.datasetId && a.label === 'Review',
      ),
    );
    assert.ok(
      surface(local + '_list').list.views.some(
        (v: Json) => v.label === 'Summary',
      ),
    );
  }
  const compiled = compileApplied(result) as Json;
  assert.equal(
    compiled.status,
    'compiled',
    JSON.stringify(compiled.diagnostics?.slice(0, 3)),
  );

  const before = apply(first);
  const relabelled = structuredClone(before);
  (relabelled.entities as Json[]).find((e) => e.entityId === TASKS)!.label =
    'Tasks performed';
  const replay = replayCustomizationPatches(
    relabelled,
    [more, ...followup],
    [{ parent: before, patchId: 'rename', differentBase: true }],
  );
  assert.equal(
    replay.status,
    'applied',
    JSON.stringify(replay.status === 'applied' ? null : replay),
  );
  if (replay.status === 'applied')
    assert.equal(compileApplied(replay.authored).status, 'compiled');
});

test('a later table can gain create-time links without reopening links on its published sibling', () => {
  const published = apply(change(asset(), job(), tasks));
  const parts = { ...tasks, label: 'Parts' };
  const applyNew = (link: object) =>
    applyCustomizationPatches(
      published,
      [change(parts, link)],
      undefined,
      true,
    );
  assert.equal(
    applyNew({ ...assetLink, entity: JOB + '_parts' }).status,
    'applied',
  );
  assert.equal(applyNew(assetLink).status, 'unsupported');
});

test('line tables refuse duplicate labels, existing entity IDs and the thirteenth table by name', () => {
  const result = (...members: object[]) =>
    applyCustomizationPatches(authored, [change(job(), ...members)]);
  const duplicate = result(tasks, { ...tasks, label: 'tAsKs' });
  assert.equal(
    duplicate.status === 'refused' && duplicate.code,
    'CUSTOMIZE_DUPLICATE_LABEL',
  );
  const collision = result({ ...asset(), label: 'Job Parts' }, tasks, {
    ...tasks,
    label: 'Parts',
  });
  assert.ok(
    collision.status === 'refused' &&
      collision.code === 'CUSTOMIZE_RECORD_TYPE_EXISTS',
  );
  assert.match(collision.message, /custom_job_parts/u);
  const tables = Array.from({ length: 12 }, (_, index) => ({
    ...tasks,
    label: 'Table ' + String(index + 1),
  }));
  assert.equal(result(...tables).status, 'applied');
  const over = result(...tables, { ...tasks, label: 'Thirteenth' });
  assert.ok(
    over.status === 'unsupported' &&
      over.missingCapability === 'line table limit',
  );
  assert.match(over.message, /12/u);
});

test('company-owned line addresses compile on either published table, survive relabelling and require their own reader', () => {
  const first = change(job(), tasks, { ...tasks, label: 'Parts' });
  const before = apply(first);
  const renamed = structuredClone(before);
  renamed.entities.find((e: Json) => e.entityId === JOB).label =
    'Renamed dispatch';
  renamed.entities.find((e: Json) => e.entityId === TASKS).label = 'Visits';
  const addresses = [TASKS, JOB + '_parts'].map((entity, index) =>
    patch({
      kind: 'addAddressField',
      schemaVersion: 'v6',
      entity,
      label: 'Arrival',
      fieldId: NS + ':field.custom_arrival_' + index,
      required: false,
    }),
  );
  for (const chain of [[addresses[0]!], [addresses[1]!], addresses]) {
    const replay = replayCustomizationPatches(renamed, chain, [
      { parent: before, patchId: 'rename', differentBase: true },
    ]);
    assert.equal(
      replay.status,
      'applied',
      JSON.stringify(replay.status === 'applied' ? null : replay),
    );
    if (replay.status !== 'applied') continue;
    const result = compileApplied(replay.authored) as Json;
    assert.equal(result.status, 'compiled', JSON.stringify(result.diagnostics));
    assert.equal(
      result.bundle.releaseManifest.projections.find(
        (p: Json) => p.familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
      ).requiredRuntimeCapability.minimumVersion,
      LINE_ADDRESS_READER,
    );
    const connector = result.bundle.artifacts
      .map((a: Json) => JSON.parse(new TextDecoder().decode(a.canonicalBytes)))
      .find((p: Json) => p.kind === 'connectorPayload');
    assert.equal(connector.bindings.length, chain.length);
    for (const b of connector.bindings) {
      const local = b.entityId.split(':entity.')[1];
      assert.equal(b.recordQueryId, NS + ':query.' + local + '_get');
      assert.deepEqual(
        b.editOperationIds,
        ['create', 'update'].map(
          (action) => NS + ':operation.' + local + '_' + action,
        ),
      );
    }
    assert.deepEqual(connector.layouts, []);
  }
  const shared = applyCustomizationPatches(authored, [
    change(job('tenantShared'), tasks),
    addresses[0]!,
  ]);
  assert.equal(
    shared.status === 'refused' && shared.code,
    'CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET',
  );
});

test('a line address needs its scoped exact read, active create and update, and cannot host a map placement', () => {
  const fieldId = NS + ':field.custom_stop_address';
  const definition = VersionedNormalizedApplicationPackageSchema.parse(
    normalizeApplicationPackage(
      apply(
        change(job(), tasks, {
          kind: 'addAddressField',
          schemaVersion: 'v6',
          entity: TASKS,
          label: 'Site',
          fieldId,
          required: false,
        }),
      ),
    ),
  );
  assert.equal(definition.languageVersion, 'v6');
  if (definition.languageVersion !== 'v6') return;
  for (const effect of ['createRecordEffect', 'updateRecordEffect']) {
    const bad = {
      ...definition,
      operations: definition.operations.filter(
        (op) =>
          !(
            op.effect.kind === effect &&
            'entity' in op.effect &&
            op.effect.entity.targetId === TASKS
          ),
      ),
    };
    const result = compileAddressBindings(bad);
    assert.ok(result && 'message' in result);
  }
  const missing = {
    ...definition,
    queries: definition.queries.filter(
      (q) =>
        !(
          q.queryType === 'get' &&
          q.sourceEntity.targetId === TASKS &&
          q.legalEntityScope
        ),
    ),
  };
  const noRead = compileAddressBindings(missing);
  assert.ok(noRead && 'message' in noRead);
  const map = compileAddressBindings({
    ...definition,
    mapPlacements: [
      {
        schemaVersion: 'v6',
        placementId: NS + ':placement.custom_bad_map',
        fieldId,
        surfaceId: NS + ':surface.custom_job_lines_detail',
        sectionId: 'details',
      },
    ],
  });
  assert.ok(map && 'message' in map);
  assert.match(map.message, /map must name/u);
  const interval = parseCustomizationPatch({
    kind: 'addIntervalField',
    entity: TASKS,
  });
  assert.equal(
    interval.status === 'unsupported' && interval.missingCapability,
    'addIntervalField',
  );
});
