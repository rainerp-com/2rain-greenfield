import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  ADOPTED_LANGUAGE_VERSION,
  ADOPTED_NORMALIZATION_PROFILE_VERSION,
} from '../../packages/canonical-model/src/index.js';
import {
  PROJECTION_FAMILY_IDS,
  compileApplication,
  type StorageTargetPayloadV1,
  type StorageTransitionEnvelope,
} from '../../packages/compiler/src/index.js';
import {
  normalizeResolverText,
  rankResolverCandidates,
  resolverTextSimilarity,
} from '../../packages/runtime/src/resolve-by-name.js';
import type { SemanticRecordDto } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  PARTY_IDS,
  partyModuleDefinition,
} from '../fixtures/g2/party/definition.js';
import {
  compilePartyFixture,
  partyCompilerInput,
  projectionPayload,
} from '../fixtures/g2/party/compiler.js';

test('Party definition compiles into every walking-slice projection with no delete', () => {
  const first = compilePartyFixture();
  const second = compilePartyFixture();
  assert.equal(first.compiled.releaseRoot, second.compiled.releaseRoot);
  assert.deepEqual(
    first.compiled.bundle.releaseManifest,
    second.compiled.bundle.releaseManifest,
  );

  const definition = partyModuleDefinition() as {
    assertions: Array<Record<string, unknown>>;
    entities: Array<Record<string, unknown>>;
    operations: Array<{ effect: { kind: string }; operationId: string }>;
    languageVersion: string;
    normalizationProfileVersion: string;
    queries: Array<{
      queryId: string;
      queryType: string;
      resolveMatchKeys?: Array<{
        authority: 'advisory' | 'identifier';
        field: { targetId: string };
      }>;
      selections: Array<{ field: { targetId: string } }>;
    }>;
    relations: Array<Record<string, unknown>>;
    surfaces: Array<Record<string, unknown>>;
  };
  assert.equal(definition.entities.length, 2);
  assert.equal(definition.queries.length, 8);
  assert.equal(definition.operations.length, 8);
  assert.equal(definition.surfaces.length, 6);
  assert.equal(definition.assertions.length, 2);
  assert.equal(definition.relations.length, 1);
  // Derived from the ADOPTED constants rather than written by hand. The check
  // depends on "this module declares the version the application adopted", not
  // on which version that happens to be, so the literal was the defect and the
  // pairing is the fact: a module that moves without the constant, or a
  // constant that moves without the module, fails here.
  assert.equal(definition.languageVersion, ADOPTED_LANGUAGE_VERSION);
  assert.equal(
    definition.normalizationProfileVersion,
    ADOPTED_NORMALIZATION_PROFILE_VERSION,
  );
  assert.deepEqual(
    new Set(definition.queries.map((query) => query.queryType)),
    new Set(['get', 'list', 'search', 'resolve']),
  );
  assert.deepEqual(
    definition.queries
      .find(
        (query) =>
          query.queryId === `${PARTY_IDS.namespace}:query.party_resolve`,
      )
      ?.resolveMatchKeys?.map((key) => ({
        authority: key.authority,
        fieldId: key.field.targetId,
      })),
    [
      { authority: 'identifier', fieldId: PARTY_IDS.fieldIds.number },
      { authority: 'advisory', fieldId: PARTY_IDS.fieldIds.name },
    ],
  );
  assert.equal(
    definition.operations.some((operation) =>
      /delete|purge|destroy/i.test(operation.effect.kind),
    ),
    false,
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
  assert.equal(transition.elements.length > 0, true);
  assert.equal(
    transition.elements.some((element) =>
      /delete|drop|truncate|destroy/i.test(element.kind),
    ),
    false,
  );
});

test('Party and role queries expose one DTO field identity to UI, query, agent and read-back', () => {
  const { compiled } = compilePartyFixture();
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
    surfaces: Array<{
      dataSourceQueryId: string;
      fieldIds: string[];
      surfaceId: string;
    }>;
  }>(compiled, PROJECTION_FAMILY_IDS.surfaceManifest);
  const partyFields = [
    PARTY_IDS.fieldIds.number,
    PARTY_IDS.fieldIds.name,
    PARTY_IDS.fieldIds.contactSummary,
  ];
  assert.deepEqual(
    query.queries
      .find(
        (entry) =>
          entry.queryId === `${PARTY_IDS.namespace}:query.party_resolve`,
      )
      ?.resolveMatchKeys?.map((key) => ({
        authority: key.authority,
        fieldId: key.fieldId,
      })),
    [
      { authority: 'identifier', fieldId: PARTY_IDS.fieldIds.number },
      { authority: 'advisory', fieldId: PARTY_IDS.fieldIds.name },
    ],
  );
  for (const queryDefinition of query.queries.filter((entry) =>
    entry.queryId.includes(':query.party_'),
  )) {
    if (queryDefinition.queryId.includes('party_role_')) continue;
    assert.deepEqual(
      queryDefinition.selections.map((selection) => selection.fieldId),
      partyFields,
    );
    assert.deepEqual(
      agent.queries.find((entry) => entry.queryId === queryDefinition.queryId)
        ?.fieldIds,
      partyFields,
    );
  }
  for (const surface of surfaces.surfaces.filter(
    (entry) => !entry.surfaceId.includes('party_role_'),
  )) {
    assert.deepEqual(surface.fieldIds, partyFields);
  }
  for (const operation of agent.operations.filter(
    (entry) =>
      entry.operationId.includes(':operation.party_') &&
      !entry.operationId.includes('party_role_'),
  )) {
    assert.equal(
      operation.readBackQueryId,
      `${PARTY_IDS.namespace}:query.party_get`,
    );
  }
});

test('ported generic text primitives are deterministic and never choose a weak name', () => {
  assert.equal(
    normalizeResolverText('  ACME-Réntals__Ltd. '),
    'acme rentals ltd',
  );
  assert.equal(
    resolverTextSimilarity('Maxmium Constructon', 'Maximum Construction') > 0.8,
    true,
  );
  const records = [
    dto('00000000-0000-4000-8000-000000000002', 'Maximum Construction'),
    dto('00000000-0000-4000-8000-000000000001', 'Maximum Constructors'),
  ];
  const first = rankResolverCandidates(
    'Maxmium Constructon',
    records,
    [PARTY_IDS.fieldIds.name],
    0.7,
  );
  const second = rankResolverCandidates(
    'Maxmium Constructon',
    [...records].reverse(),
    [PARTY_IDS.fieldIds.name],
    0.7,
  );
  assert.deepEqual(first, second);
  assert.equal(first.length, 2);
});

function dto(recordId: string, name: string): SemanticRecordDto {
  return {
    archived: false,
    entityId: PARTY_IDS.entityIds.party,
    recordId,
    revision: 1,
    values: { [PARTY_IDS.fieldIds.name]: name },
  };
}

test('SALES-EXTRAS: the product Party carries an optional credit limit and hold; the standalone Party does not', () => {
  type Definition = {
    fields: Array<{
      fieldId: string;
      fieldType: { kind: string };
      presence: string;
    }>;
    queries: Array<{
      queryId: string;
      selections: Array<{ field: { targetId: string } }>;
    }>;
  };
  const product = partyModuleDefinition(PARTY_IDS.namespace, {
    salesMasterData: true,
  }) as unknown as Definition;
  const standalone = partyModuleDefinition() as unknown as Definition;
  const credit = [
    [PARTY_IDS.fieldIds.creditLimit, 'exactDecimalFieldType'],
    [PARTY_IDS.fieldIds.creditHold, 'booleanFieldType'],
  ] as const;
  for (const [fieldId, kind] of credit) {
    const field = product.fields.find((value) => value.fieldId === fieldId);
    assert.equal(field?.fieldType.kind, kind, fieldId);
    assert.equal(field?.presence, 'optional', fieldId);
    assert.ok(
      product.queries
        .find(
          (query) => query.queryId === `${PARTY_IDS.namespace}:query.party_get`,
        )
        ?.selections.some((selection) => selection.field.targetId === fieldId),
      `party_get selects ${fieldId}`,
    );
    assert.equal(
      standalone.fields.some((value) => value.fieldId === fieldId),
      false,
      `the standalone Party has no ${fieldId}`,
    );
  }
});

test('account links compile only for the declared shared type and refuse an ambiguous target', () => {
  const definition = partyModuleDefinition();
  const entities = definition.entities as {
    entityId: string;
    accountLinkTarget?: object;
  }[];
  const first = entities[0]!;
  first.accountLinkTarget = {};
  const compiled = compilePartyFixture(definition);
  const storage = projectionPayload<StorageTargetPayloadV1>(
    compiled.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  assert.deepEqual(storage.accountLinkTarget, {
    entityId: first.entityId,
    table: storage.entities.find((e) => e.entityId === first.entityId)!
      .physicalTableName,
    id: 'record_id',
    archivedAt: 'archived_at',
  });
  const product = partyModuleDefinition(PARTY_IDS.namespace, {
    salesMasterData: true,
  });
  first.accountLinkTarget = (product.entities as typeof entities).find(
    (e) => e.entityId === first.entityId,
  )!.accountLinkTarget!;
  const staged = compilePartyFixture(definition);
  const dormant = projectionPayload<StorageTargetPayloadV1>(
    staged.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  assert.equal(
    dormant.accountLinkTarget?.eligibility?.optionsDeclared,
    false,
    'a release without the qualifying option must refuse retained rows',
  );
  entities[1]!.accountLinkTarget = {};
  const invalid = compileApplication(partyCompilerInput(definition));
  assert.equal(invalid.status, 'failed');
  assert.ok(
    invalid.diagnostics.some(
      (d) =>
        d.rule === 'An account link requires one active tenant-shared target.',
    ),
  );
});

test('X6 W2: the worker option is appended behind the sales gate, the older choice is unchanged, and the release widens it once', () => {
  const kinds = (definition: Record<string, unknown>) =>
    (
      (
        definition.fields as {
          fieldId: string;
          fieldType: {
            options: { optionId: string; label: string; orderKey: number }[];
          };
        }[]
      ).find((field) => field.fieldId === PARTY_IDS.fieldIds.roleKind) as {
        fieldType: {
          options: { optionId: string; label: string; orderKey: number }[];
        };
      }
    ).fieldType.options;
  const option = (name: string) => `${PARTY_IDS.namespace}:option.${name}`;
  assert.deepEqual(
    kinds(partyModuleDefinition()).map((o) => o.optionId),
    [option('supplier'), option('customer')],
    'the standalone Party gained a role',
  );
  const product = kinds(
    partyModuleDefinition(PARTY_IDS.namespace, { salesMasterData: true }),
  );
  assert.deepEqual(
    product.map((o) => o.optionId),
    ['supplier', 'customer', 'salesperson', 'worker'].map(option),
    'the worker option was not appended after the released choices',
  );
  const orderKeys = product.map((o) => o.orderKey);
  assert.deepEqual(
    orderKeys,
    [...orderKeys].sort((a, b) => a - b),
  );

  // The shipped lineage: the entry before W2 and the one W2 adds.
  const release = JSON.parse(
    readFileSync('apps/web/release/app.compiled.json', 'utf8'),
  ) as {
    applications: {
      normalizedDefinitionBytesBase64: string;
      artifacts: { canonicalBytesBase64: string }[];
    }[];
  };
  const decoded = (entry: (typeof release.applications)[number]) =>
    JSON.parse(
      Buffer.from(entry.normalizedDefinitionBytesBase64, 'base64').toString(),
    ) as Record<string, unknown>;
  const app = `northstar.app:option.`;
  const appKinds = (entry: (typeof release.applications)[number]) =>
    (
      (decoded(entry).fields as { fieldId: string; fieldType: unknown }[]).find(
        (field) => field.fieldId === 'northstar.app:field.party_role_kind',
      )!.fieldType as { options: { optionId: string; orderKey: number }[] }
    ).options;
  const first = release.applications.findIndex((entry) =>
    appKinds(entry).some((o) => o.optionId === app + 'worker'),
  );
  assert.ok(first > 0, 'the lineage must hold both sides of the worker option');
  const last = release.applications[first]!;
  const before = release.applications[first - 1]!;
  const olderOptions = appKinds(before);
  const newerOptions = appKinds(last);
  assert.deepEqual(
    newerOptions.slice(0, olderOptions.length),
    olderOptions,
    'a released option was renamed, reordered or removed',
  );
  assert.deepEqual(
    newerOptions.slice(olderOptions.length).map((o) => o.optionId),
    [app + 'worker'],
  );
  const widenings = last.artifacts.flatMap((artifact) => {
    const text = Buffer.from(
      artifact.canonicalBytesBase64,
      'base64',
    ).toString();
    return text.includes('"kind":"widenEnumDomain"')
      ? [text.split('"kind":"widenEnumDomain"').length - 1]
      : [];
  });
  assert.deepEqual(
    widenings,
    [1],
    'the release must plan exactly one enum widening',
  );
  const target = JSON.stringify(
    last.artifacts.map((artifact) =>
      Buffer.from(artifact.canonicalBytesBase64, 'base64').toString(),
    ),
  );
  assert.match(target, /\\"optionsDeclared\\":true/u);
});
