import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { canonicalize } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { composedApplicationDefinition } from '../../packages/domain/src/app/builder.js';
import { applyFirstPartyChain } from '../../packages/domain/src/app/first-party-chain.js';
import { firstPartyLocation } from '../../packages/domain/src/location/definition.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PROJECTION_FAMILY_IDS,
  type StorageTransitionEnvelope,
} from '../../packages/compiler/src/index.js';
import {
  LOCATION_IDS,
  locationModuleDefinition,
} from '../../packages/domain/src/location/index.js';
import {
  normalizeResolverText,
  rankResolverCandidates,
  resolverTextSimilarity,
} from '../../packages/runtime/src/resolve-by-name.js';
import type { SemanticRecordDto } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  compileLocationFixture,
  projectionPayload,
} from '../fixtures/g2/location/compiler.js';
import { withoutDrawnIds } from '../helpers/drawn-ids.js';

test('Location definition compiles into every walking-slice projection with lifecycle but no inventory', () => {
  const first = compileLocationFixture();
  const second = compileLocationFixture();
  assert.equal(first.compiled.releaseRoot, second.compiled.releaseRoot);
  assert.deepEqual(
    first.compiled.bundle.releaseManifest,
    second.compiled.bundle.releaseManifest,
  );

  const definition = locationModuleDefinition() as {
    assertions: Array<Record<string, unknown>>;
    entities: Array<Record<string, unknown>>;
    languageVersion: string;
    fields: Array<{
      fieldId: string;
      fieldType: {
        kind: string;
        options?: Array<{ label: string; optionId: string }>;
      };
      label: string;
      presence: 'optional' | 'required';
    }>;
    capabilityRequirements: Array<{
      capabilityId: string;
      supportStatus: string;
    }>;
    operations: Array<{ effect: { kind: string }; operationId: string }>;
    queries: Array<{
      queryId: string;
      queryType: string;
      resolveMatchKeys?: Array<{
        authority: 'advisory' | 'identifier';
        field: { targetId: string };
      }>;
    }>;
    relations: Array<Record<string, unknown>>;
    surfaces: Array<Record<string, unknown>>;
  };
  assert.equal(definition.entities.length, 1);
  assert.equal(definition.fields.length, 3);
  assert.equal(definition.queries.length, 4);
  assert.equal(definition.operations.length, 4);
  assert.equal(definition.surfaces.length, 3);
  assert.equal(definition.assertions.length, 1);
  assert.deepEqual(definition.relations, []);
  assert.deepEqual(
    new Set(definition.queries.map((query) => query.queryType)),
    new Set(['get', 'list', 'search', 'resolve']),
  );
  assert.deepEqual(
    definition.queries
      .find(
        (query) =>
          query.queryId === `${LOCATION_IDS.namespace}:query.location_resolve`,
      )
      ?.resolveMatchKeys?.map((key) => ({
        authority: key.authority,
        fieldId: key.field.targetId,
      })),
    [
      { authority: 'identifier', fieldId: LOCATION_IDS.fieldIds.code },
      { authority: 'advisory', fieldId: LOCATION_IDS.fieldIds.name },
    ],
  );
  assert.deepEqual(
    definition.fields.map((field) => field.fieldId),
    [
      LOCATION_IDS.fieldIds.code,
      LOCATION_IDS.fieldIds.name,
      LOCATION_IDS.fieldIds.locationType,
    ],
  );
  const locationType = definition.fields.find(
    (field) => field.fieldId === LOCATION_IDS.fieldIds.locationType,
  );
  assert.ok(locationType, 'Location type descriptor is absent');
  assert.equal(locationType.label, 'Location type');
  assert.equal(locationType.presence, 'required');
  assert.equal(locationType.fieldType.kind, 'enumFieldType');
  // `schemaVersion` is derived from the definition under test, not written by
  // hand: node-version purity means every node in this package carries the
  // package's own version, so the fact under test is that these options are
  // NODES OF THIS PACKAGE -- which a literal states only by coincidence.
  assert.deepEqual(locationType.fieldType.options, [
    {
      kind: 'enumOption',
      label: 'Warehouse',
      optionId: `${LOCATION_IDS.namespace}:option.warehouse`,
      orderKey: 10,
      schemaVersion: definition.languageVersion,
    },
    {
      kind: 'enumOption',
      label: 'Store',
      optionId: `${LOCATION_IDS.namespace}:option.store`,
      orderKey: 20,
      schemaVersion: definition.languageVersion,
    },
  ]);
  assert.deepEqual(definition.capabilityRequirements, [
    {
      capabilityId: LOCATION_IDS.contentCapabilityId,
      capabilityVersion: 1,
      declaredEffects: ['read'],
      kind: 'capabilityRequirement',
      requiredProjections: [
        'storage',
        'policy',
        'query',
        'operation',
        'surface',
        'agent',
        'reporting',
        'verification',
      ],
      schemaVersion: definition.languageVersion,
      supportStatus: 'supported',
    },
  ]);
  assert.doesNotMatch(
    JSON.stringify(definition),
    /hierarch|parent[_ -]?location|location[_ -]?tree/i,
  );
  assert.equal(
    JSON.stringify(definition.fields).match(/on[-_ ]?hand|quantity|stock/giu),
    null,
  );
  assert.equal(
    definition.operations.some((operation) =>
      /delete|purge|destroy/i.test(
        `${operation.operationId} ${operation.effect.kind}`,
      ),
    ),
    false,
  );
  assert.deepEqual(
    definition.operations.map((operation) => operation.effect.kind).sort(),
    [
      'archiveRecordEffect',
      'createRecordEffect',
      'restoreRecordEffect',
      'updateRecordEffect',
    ],
  );

  const familyIds = new Set(
    first.compiled.bundle.releaseManifest.projections.map(
      (projection) => projection.familyId,
    ),
  );
  for (const familyId of [
    PROJECTION_FAMILY_IDS.storageTarget,
    PROJECTION_FAMILY_IDS.storageTransition,
    PROJECTION_FAMILY_IDS.queryCatalog,
    PROJECTION_FAMILY_IDS.operationCatalog,
    PROJECTION_FAMILY_IDS.surfaceManifest,
    PROJECTION_FAMILY_IDS.agentDiscovery,
    PROJECTION_FAMILY_IDS.reporting,
    PROJECTION_FAMILY_IDS.verificationPlan,
  ]) {
    assert.equal(familyIds.has(familyId), true, familyId);
  }
  const transition = projectionPayload<StorageTransitionEnvelope>(
    first.compiled,
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  assert.ok(transition.elements.length > 0);
  assert.equal(
    transition.elements.some((element) =>
      /delete|drop|truncate|destroy/i.test(element.kind),
    ),
    false,
  );
});

test('Location projections carry one location DTO field identity to query, surface, agent, and read-back', () => {
  const { compiled } = compileLocationFixture();
  const expectedFields = [
    LOCATION_IDS.fieldIds.code,
    LOCATION_IDS.fieldIds.name,
    LOCATION_IDS.fieldIds.locationType,
  ];
  const query = projectionPayload<{
    queries: Array<{
      queryId: string;
      resolveMatchKeys?: Array<{
        authority: 'advisory' | 'identifier';
        fieldId: string;
      }>;
      selections: Array<{ fieldId: string }>;
    }>;
  }>(compiled, PROJECTION_FAMILY_IDS.queryCatalog);
  const agent = projectionPayload<{
    operations: Array<{ operationId: string; readBackQueryId: string }>;
    queries: Array<{ fieldIds: string[]; queryId: string }>;
  }>(compiled, PROJECTION_FAMILY_IDS.agentDiscovery);
  const surfaces = projectionPayload<{
    surfaces: Array<{ fieldIds: string[]; surfaceId: string }>;
  }>(compiled, PROJECTION_FAMILY_IDS.surfaceManifest);
  assert.equal(query.queries.length, 4);
  assert.equal(agent.queries.length, 4);
  assert.equal(agent.operations.length, 4);
  assert.equal(surfaces.surfaces.length, 3);
  for (const queryDefinition of query.queries) {
    assert.deepEqual(
      queryDefinition.selections.map((selection) => selection.fieldId),
      expectedFields,
    );
    assert.deepEqual(
      agent.queries.find((entry) => entry.queryId === queryDefinition.queryId)
        ?.fieldIds,
      expectedFields,
    );
  }
  for (const surface of surfaces.surfaces) {
    assert.deepEqual(surface.fieldIds, expectedFields);
  }
  for (const operation of agent.operations) {
    assert.equal(
      operation.readBackQueryId,
      `${LOCATION_IDS.namespace}:query.location_get`,
    );
  }
});

test('Location name resolution primitives are deterministic and never choose a weak advisory name', () => {
  assert.equal(normalizeResolverText('  NORTH-Dock__01 '), 'north dock 01');
  assert.ok(resolverTextSimilarity('North Warehous', 'North Warehouse') > 0.8);
  const records = [
    dto('00000000-0000-4000-8000-000000000002', 'North Warehouse'),
    dto('00000000-0000-4000-8000-000000000001', 'North Warehouses'),
  ];
  const first = rankResolverCandidates(
    'North Warehous',
    records,
    [LOCATION_IDS.fieldIds.name],
    0.7,
  );
  const second = rankResolverCandidates(
    'North Warehous',
    [...records].reverse(),
    [LOCATION_IDS.fieldIds.name],
    0.7,
  );
  assert.deepEqual(first, second);
  assert.equal(first.length, 2);
});

function dto(recordId: string, name: string): SemanticRecordDto {
  return {
    archived: false,
    entityId: LOCATION_IDS.entityIds.location,
    recordId,
    revision: 1,
    values: { [LOCATION_IDS.fieldIds.name]: name },
  };
}

test('LOCATIONS: the product mounts Location with an inventory status, the reason and time it changed and the widened types; the harness keeps its Location', () => {
  type Definition = {
    fields: Array<{
      fieldId: string;
      presence: string;
      defaultSemantics: string;
      defaultValue?: { value: string };
      fieldType: { kind: string; options?: Array<{ optionId: string }> };
    }>;
    queries: Array<{
      queryId: string;
      selections: Array<{ field: { targetId: string } }>;
    }>;
  };
  const ns = LOCATION_IDS.namespace;
  const plain = locationModuleDefinition() as unknown as Definition;
  const product = locationModuleDefinition(ns, {
    inventoryStatus: true,
  }) as unknown as Definition;
  const type = (definition: Definition) =>
    definition.fields
      .find((value) => value.fieldId === LOCATION_IDS.fieldIds.locationType)!
      .fieldType.options!.map((option) => option.optionId);
  // The harness compiles the Location it always has.
  assert.deepEqual(
    plain.fields.map((value) => value.fieldId),
    [
      LOCATION_IDS.fieldIds.code,
      LOCATION_IDS.fieldIds.name,
      LOCATION_IDS.fieldIds.locationType,
    ],
  );
  assert.deepEqual(type(plain), [
    `${ns}:option.warehouse`,
    `${ns}:option.store`,
  ]);
  // The product adds three fields and appends seven types.
  assert.deepEqual(
    product.fields.map((value) => value.fieldId),
    [
      LOCATION_IDS.fieldIds.code,
      LOCATION_IDS.fieldIds.name,
      LOCATION_IDS.fieldIds.locationType,
      LOCATION_IDS.fieldIds.status,
      LOCATION_IDS.fieldIds.statusReason,
      LOCATION_IDS.fieldIds.statusChangedAt,
    ],
  );
  assert.deepEqual(
    type(product),
    [
      'warehouse',
      'store',
      'location_type_storage',
      'location_type_receiving',
      'location_type_shipping',
      'location_type_quarantine',
      'location_type_in_transit',
      'location_type_scrap',
      'location_type_yard',
    ].map((local) => `${ns}:option.${local}`),
  );
  const status = product.fields.find(
    (value) => value.fieldId === LOCATION_IDS.fieldIds.status,
  )!;
  assert.equal(status.presence, 'optional');
  assert.equal(status.defaultSemantics, 'declaredDefault');
  assert.equal(status.defaultValue?.value, LOCATION_IDS.statusOptionIds.usable);
  assert.deepEqual(
    status.fieldType.options!.map((option) => option.optionId),
    Object.values({
      usable: LOCATION_IDS.statusOptionIds.usable,
      quarantine: LOCATION_IDS.statusOptionIds.quarantine,
      damaged: LOCATION_IDS.statusOptionIds.damaged,
      inTransit: LOCATION_IDS.statusOptionIds.inTransit,
      returnPending: LOCATION_IDS.statusOptionIds.returnPending,
    }),
  );
  // Every query reads them; all three are optional, so a create need not
  // state them.
  for (const query of product.queries)
    assert.equal(query.selections.length, 6, query.queryId);
  for (const fieldId of [
    LOCATION_IDS.fieldIds.status,
    LOCATION_IDS.fieldIds.statusReason,
    LOCATION_IDS.fieldIds.statusChangedAt,
  ])
    assert.equal(
      product.fields.find((value) => value.fieldId === fieldId)!.presence,
      'optional',
    );
});

test('LOCATIONS slice 2: the product mounts Location with an optional parent location, chosen at creation; the harness has no relation', () => {
  type Relation = {
    relationId: string;
    required: boolean;
    ownership: string;
    archiveBehavior: string;
    sourceEntity: { targetId: string };
    targetEntity: { targetId: string };
  };
  const ns = LOCATION_IDS.namespace;
  const plain = locationModuleDefinition() as { relations: Relation[] };
  const product = locationModuleDefinition(ns, {
    hierarchy: true,
    inventoryStatus: true,
  }) as { relations: Relation[] };
  assert.deepEqual(plain.relations, []);
  assert.deepEqual(
    product.relations.map((relation) => [
      relation.relationId,
      relation.sourceEntity.targetId,
      relation.targetEntity.targetId,
      relation.required,
      relation.ownership,
      relation.archiveBehavior,
    ]),
    [
      [
        `${ns}:relation.location_parent`,
        LOCATION_IDS.entityIds.location,
        LOCATION_IDS.entityIds.location,
        // A top-level warehouse names none.
        false,
        'reference',
        // A location holding others cannot be archived first.
        'restrict',
      ],
    ],
  );
});

test('PKG-CHAIN-1 regenerates the released app byte for byte and preserves owner extensions', () => {
  const file = readFileSync('apps/web/release/app.authored.json', 'utf8');
  const prior = JSON.parse(file) as Parameters<typeof customizationTargets>[0];
  const built = composedApplicationDefinition() as Parameters<
    typeof customizationTargets
  >[0];
  assert.equal(
    JSON.stringify(built) + '\n' === file,
    true,
    'composed authored bytes changed',
  );
  assert.equal(
    withoutDrawnIds(customizationTargets(built)),
    withoutDrawnIds(customizationTargets(prior)),
  );
  const extend = (base: Record<string, unknown>) =>
    applyCustomizationPatches(base, [
      {
        kind: 'addField',
        entity: 'northstar.app:entity.location',
        field: { label: 'Receiving note', type: 'text' },
      },
    ]);
  const current = extend(built);
  assert.equal(current.status, 'applied');
  assert.deepEqual(current, extend(prior));

  // The two extensions above run the same Customize code. Pin the original
  // Location in isolation, so an unrelated application change can never move
  // this comparison. All three values come from the old generators at 9d51dad6e.
  const digest = (value: unknown) =>
    createHash('sha256').update(canonicalize(value)).digest('hex');
  assert.equal(
    digest(locationModuleDefinition()),
    'b5902102e8b69f8458a13e6c8c0bc9efa30bf3631feae59baa2ed040f2744034',
  );
  const product = locationModuleDefinition('northstar.app', {
    hierarchy: true,
    inventoryStatus: true,
  });
  assert.equal(
    digest(product),
    'bd6a3ae8be8622a8b00c33dbb106e2767fcf5cc0e706e5075fdd8bdd778fe2b3',
    'the published Location definition changed',
  );
  const extended = extend(product);
  assert.equal(extended.status, 'applied');
  assert.equal(
    digest(extended.authored),
    '9cc8249d8b136ec94d38078c89c3e2410e5d2b43fe5d328207ba063fe627075c',
    'the historical Location extension changed',
  );
});

test('PKG-CHAIN-1 source members share owner syntax and cannot claim tenant ids', () => {
  const ns = LOCATION_IDS.namespace;
  const source = firstPartyLocation(ns, {
    inventoryStatus: true,
    hierarchy: true,
  });
  for (const step of source.members) {
    assert.equal(parseCustomizationPatch(step).status, 'parsed');
    for (const extra of [
      { provenance: 'firstParty' },
      { origin: 'firstParty' },
      { placement: source.placement },
    ])
      assert.equal(
        parseCustomizationPatch({ ...step, ...extra }).status,
        'invalid',
      );
  }
  const [record, ...rest] = source.members;
  assert.throws(
    () =>
      applyFirstPartyChain(ns, {
        ...source,
        members: [
          record,
          ...rest.filter(
            (step) =>
              step.kind !== 'addField' || step.field.label !== 'Status reason',
          ),
        ],
      }),
    /Published field count/,
  );
  const placement = [...source.placement];
  const type = placement[2]!;
  placement[2] = {
    ...type,
    optionIds: [ns + ':option.custom_warehouse', ...type.optionIds!.slice(1)],
  };
  assert.throws(
    () => applyFirstPartyChain(ns, { ...source, placement }),
    /FIRST_PARTY_NAMESPACE/,
    'a package minted a tenant option',
  );
  assert.throws(
    () => applyFirstPartyChain(ns, { ...source, local: 'custom_location' }),
    /FIRST_PARTY_NAMESPACE/,
  );
  for (const fieldId of [
    ns + ':field.custom_code',
    'another.app:field.location_code',
    ns + ':field.location_!',
  ]) {
    assert.throws(
      () =>
        applyFirstPartyChain(ns, {
          ...source,
          placement: [{ fieldId }, ...source.placement.slice(1)],
        }),
      /FIRST_PARTY_NAMESPACE/,
    );
  }
  assert.throws(
    () =>
      applyFirstPartyChain(ns, {
        ...source,
        placement: [
          source.placement[0]!,
          source.placement[0]!,
          ...source.placement.slice(2),
        ],
      }),
    /Duplicate package id/,
  );
  const changed = applyFirstPartyChain(ns, {
    ...source,
    members: [
      record,
      ...rest.map((step) =>
        step.kind === 'addField' && step.field.label === 'Status reason'
          ? {
              ...step,
              field: { ...step.field, label: 'Reason for this change' },
            }
          : step,
      ),
    ],
  });
  assert.equal(
    changed.fields.find((f) => f.fieldId === LOCATION_IDS.fieldIds.statusReason)
      ?.label,
    'Reason for this change',
  );
});

test('PKG-CHAIN-1 the same record member can be authored by an owner only in the custom namespace', () => {
  const base = composedApplicationDefinition();
  const [member] = firstPartyLocation('northstar.app', {}).members;
  const record = { ...member, label: 'Depot' };
  assert.equal(
    parseCustomizationPatch({
      ...record,
      entityId: 'northstar.app:entity.location',
    }).status,
    'invalid',
    'a record specified a reserved entity id',
  );
  const result = applyCustomizationPatches(base, [record]);
  assert.equal(result.status, 'applied');
  const entityId = 'northstar.app:entity.custom_depot';
  const fields = (
    result.authored.fields as Array<{
      fieldId: string;
      entity: { targetId: string };
      label: string;
    }>
  ).filter((f) => f.entity.targetId === entityId);
  assert.deepEqual(
    fields.map((f) => f.label),
    member.fields.map((f) => f.label),
  );
  assert.ok(
    fields.every((f) =>
      f.fieldId.startsWith('northstar.app:field.custom_depot_'),
    ),
  );
  // EXT-FIELDS-1: an owner may link the shared built-in location to a shared
  // record type of their own. The link is the owner's too: it takes a custom ID
  // beside the module's own "parent", and leaves every module member as it was.
  const link = {
    kind: 'addLink' as const,
    entity: 'northstar.app:entity.location',
    target: entityId,
    label: 'Parent',
  };
  const linked = applyCustomizationPatches(result.authored, [link]);
  assert.equal(linked.status, 'applied', JSON.stringify(linked));
  const relations = (definition: unknown) =>
    (definition as { relations: Array<{ relationId: string }> }).relations;
  const before = relations(result.authored);
  assert.ok(
    before.some(
      (r) => r.relationId === 'northstar.app:relation.location_parent',
    ),
  );
  const added = relations(linked.authored).filter(
    (r) => !before.some((b) => b.relationId === r.relationId),
  );
  assert.deepEqual(
    added.map((r) => r.relationId),
    ['northstar.app:relation.custom_location_parent'],
  );
  for (const r of before)
    assert.deepEqual(
      relations(linked.authored).find((l) => l.relationId === r.relationId),
      r,
    );
  // A link that belongs to one company, or that is required, stays refused.
  assert.notEqual(
    applyCustomizationPatches(result.authored, [{ ...link, required: true }])
      .status,
    'applied',
  );
  const companyDepot = applyCustomizationPatches(base, [
    { ...record, companyOwnership: 'entityOwned' as const },
  ]);
  assert.equal(companyDepot.status, 'applied');
  assert.notEqual(
    applyCustomizationPatches(companyDepot.authored, [link]).status,
    'applied',
  );
});
