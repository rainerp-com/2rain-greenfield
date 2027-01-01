import { asDeclared } from './older-may-lack.js';
import type { LinkMember, RecordTypeMember } from './record-members.js';
const version = 'v6' as const;
type Json = Record<string, unknown>;

export function recordLink(
  patch: LinkMember,
  relationId: string,
  orderKey: number,
) {
  const { required, mark } = asDeclared(patch);
  return {
    archiveBehavior: 'restrict',
    cardinality: 'manyToOne',
    joinEligibility: 'query',
    kind: 'relationDefinition',
    orderKey,
    ownership: 'reference',
    relationId,
    required,
    ...mark,
    ...(patch.recipientScope ? { recipientScope: patch.recipientScope } : {}),
    schemaVersion: version,
    sourceEntity: {
      kind: 'entityReference',
      schemaVersion: version,
      targetId: patch.entity,
    },
    targetEntity: {
      kind: 'entityReference',
      schemaVersion: version,
      targetId: patch.target,
    },
  };
}

type ResolveKey = {
  readonly localId: string;
  readonly fieldId: string;
  readonly authority: 'identifier' | 'advisory';
};

/**
 * Both authoring channels use this expansion. Placement is supplied by the
 * caller after applying its own namespace and storage rules, never read
 * from an owner patch. Navigation and list presentations are composed later.
 */
export function expandRecordType(
  patch: RecordTypeMember,
  placement: {
    readonly namespace: string;
    readonly local: string;
    readonly packageId: string;
    readonly moduleOrder: number;
    readonly contentCapability: string;
    readonly fieldDefinitions: readonly Json[];
    readonly resolveKeys: readonly ResolveKey[];
    readonly permissionLabel: string;
    readonly listLabel: string;
  },
) {
  const {
    namespace,
    local,
    packageId,
    moduleOrder,
    contentCapability,
    fieldDefinitions,
    resolveKeys,
    permissionLabel,
    listLabel,
  } = placement;
  const { label, one, companyOwnership } = patch;
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${local}${suffix}`;
  const moduleId = id('module');
  const entityId = id('entity');
  const fieldIds = fieldDefinitions.map((field) => String(field.fieldId));
  const reference = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: version,
    targetId,
  });

  const module = {
    composition: {
      kind: 'compositionSeam',
      schemaVersion: version,
      status: 'unsupported',
    },
    kind: 'moduleDefinition',
    label: label.trim(),
    moduleId,
    orderKey: moduleOrder,
    ownerPackageId: packageId,
    schemaVersion: version,
  };
  const entity = {
    ...(companyOwnership === undefined ? {} : { companyOwnership }),
    ...(patch.companyAccessIndex && {
      companyAccessIndex: patch.companyAccessIndex,
    }),
    entityId,
    kind: 'entityDefinition',
    label: label.trim(),
    module: reference('moduleReference', moduleId),
    orderKey: 10,
    schemaVersion: version,
    storage: reference('storageMappingReference', id('storage')),
  };
  const storage = {
    entity: reference('entityReference', entityId),
    kind: 'storageMappingDefinition',
    schemaVersion: version,
    storageClass: 'dedicatedTable',
    storageMappingId: id('storage'),
  };
  const surfaces = (
    [
      ['list', 'list', ['title', 'dataGrid', 'bulkActions'], 'list'],
      [
        'detail',
        'record',
        ['breadcrumb', 'titleStatus', 'commandBar', 'keyFacts', 'sections'],
        'record',
      ],
      [
        'form',
        'record',
        ['breadcrumb', 'titleStatus', 'commandBar', 'keyFacts', 'sections'],
        'form',
      ],
    ] as const
  ).map(([suffix, archetype, slots, surfaceRole]) => ({
    archetype,
    dataSource: reference(
      'queryReference',
      id('query', surfaceRole === 'list' ? '_list' : '_get'),
    ),
    kind: 'surfaceDefinition',
    label:
      suffix === 'list'
        ? listLabel
        : // LIST-LOOK-1: the form makes one, and is called as one is.
          `${suffix === 'form' && one ? one.trim() : label.trim()} ${suffix}`,
    module: reference('moduleReference', moduleId),
    schemaVersion: version,
    slots: slots.map((slot, index) => ({
      content: reference('opaqueSurfaceContentReference', contentCapability),
      kind: 'surfaceSlot',
      orderKey: (index + 1) * 10,
      schemaVersion: version,
      slot,
      slotId: id(
        'slot',
        `_${suffix}_${slot.replace(/[A-Z]/gu, (character) => `_${character.toLowerCase()}`)}`,
      ),
    })),
    statusRoles: [],
    surfaceId: id('surface', `_${suffix}`),
    surfaceRole,
  }));
  const assertion = {
    assertionId: id('assertion', '_walking_slice'),
    evidenceKinds: [
      'structure',
      'provider',
      'userInterface',
      'agent',
      'migration',
      'recovery',
    ],
    expectedDiagnosticCode: null,
    expectedOutcome: 'succeeds',
    invocation: {
      kind: 'queryInvocation',
      query: reference('queryReference', id('query', '_get')),
      schemaVersion: version,
    },
    kind: 'assertionDefinition',
    schemaVersion: version,
  };

  return {
    modules: [module],
    entities: [entity],
    fields: fieldDefinitions,
    storageMappings: [storage],
    ...recordOperations(
      namespace,
      local,
      entityId,
      moduleId,
      permissionLabel,
      fieldIds,
      companyOwnership === 'entityOwned',
      resolveKeys,
    ),
    surfaces,
    assertions: [assertion],
  };
}

export function recordOperations(
  namespace: string,
  local: string,
  entityId: string,
  moduleId: string,
  label: string,
  fieldIds: readonly string[],
  companyOwned: boolean,
  resolveKeys: readonly ResolveKey[],
) {
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${local}${suffix}`;
  const reference = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: version,
    targetId,
  });
  const permissions = ['create', 'read', 'update', 'archive', 'restore'].map(
    (action) => ({
      action,
      kind: 'permissionDefinition',
      label: `${label.trim()} ${action}`,
      permissionId: id('permission', `_${action}`),
      resource: reference('entityReference', entityId),
      schemaVersion: version,
    }),
  );
  const queries = ['get', 'list', 'search', 'resolve'].map((queryType) => {
    const parameterId = id('parameter', `_${queryType}_legal_entity_scope`);
    return {
      kind: 'queryDefinition',
      ...(companyOwned
        ? {
            legalEntityScope: {
              cardinality: 'exactlyOne',
              kind: 'queryLegalEntityScope',
              operand: {
                kind: 'queryParameterReference',
                parameterId,
                schemaVersion: version,
              },
              schemaVersion: version,
            },
            parameters: [
              {
                kind: 'queryParameterDefinition',
                orderKey: 10,
                parameterId,
                schemaVersion: version,
              },
            ],
          }
        : {}),
      maximumResultCount: queryType === 'get' ? 1 : 100,
      module: reference('moduleReference', moduleId),
      permission: reference('permissionReference', id('permission', '_read')),
      queryId: id('query', `_${queryType}`),
      queryType,
      ...(queryType === 'resolve'
        ? {
            resolveMatchKeys: resolveKeys.map((key, index) => ({
              authority: key.authority,
              field: reference('fieldReference', key.fieldId),
              kind: 'resolveMatchKey',
              matchKeyId: id('resolve-key', '_' + key.localId),
              orderKey: (index + 1) * 10,
              schemaVersion: version,
            })),
          }
        : {}),
      schemaVersion: version,
      selections: fieldIds.map((fieldId, index) => ({
        field: reference('fieldReference', fieldId),
        kind: 'querySelection',
        orderKey: (index + 1) * 10,
        schemaVersion: version,
        selectionId: id('selection', `_${queryType}_${String(index + 1)}`),
      })),
      sourceEntity: reference('entityReference', entityId),
      tier: 'q0',
    };
  });
  const operations = (
    [
      ['create', 'createRecordEffect'],
      ['update', 'updateRecordEffect'],
      ['archive', 'archiveRecordEffect'],
      ['restore', 'restoreRecordEffect'],
    ] as const
  ).map(([action, kind]) => ({
    confirmation: action === 'archive' ? 'humanRequired' : 'none',
    effect: {
      entity: reference('entityReference', entityId),
      kind,
      schemaVersion: version,
    },
    kind: 'operationDefinition',
    module: reference('moduleReference', moduleId),
    operationId: id('operation', `_${action}`),
    permission: reference(
      'permissionReference',
      id('permission', `_${action}`),
    ),
    readBack: reference('queryReference', id('query', '_get')),
    schemaVersion: version,
    tier: 'o0',
  }));
  return { permissions, queries, operations };
}
