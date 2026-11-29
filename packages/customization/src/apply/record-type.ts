/**
 * Customize patch application, record-type (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import type { SingleCustomizationPatch } from '../patch.js';
import {
  declareLogicalFields,
  fieldDefinition,
  uniqueFieldProblem,
} from './field-definition.js';
import {
  type Json,
  LIST_COLUMN_DISPLAY_LIMIT,
  type Outcome,
  TENANT_LOCAL_PREFIX,
  firstDuplicate,
  list,
  localOf,
  namespaceOf,
  push,
  recordTypeEntityId,
  refusal,
  slug,
  version,
} from './shared.js';

export function addRecordType(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addRecordType' }>,
): Outcome | null {
  const { companyOwnership, fields, label } = patch;
  const namespace = namespaceOf(authored);
  const local = `${TENANT_LOCAL_PREFIX}${slug(label)}`;
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${local}${suffix}`;
  const entityId = recordTypeEntityId(namespace, label);
  // The one menu group every record type a tenant adds is listed under
  // (LOOK-1 round 2): declared by the expansion, never guessed from ids. Its
  // local id has a hyphen, which no record type's slug can produce.
  const groupId = `${namespace}:module.${TENANT_LOCAL_PREFIX}record-types`;
  if (
    list(authored, 'entities').some((entity) => entity.entityId === entityId) ||
    list(authored, 'modules').some(
      (module) =>
        module.moduleId !== groupId &&
        String(module.label).toLowerCase() === label.trim().toLowerCase(),
    )
  ) {
    return refusal(
      'CUSTOMIZE_RECORD_TYPE_EXISTS',
      `A record type called "${label.trim()}" already exists.`,
    );
  }
  const problem = uniqueFieldProblem(fields, companyOwnership, false);
  if (problem) return problem;
  const duplicate = firstDuplicate(fields.map((field) => slug(field.label)));
  if (duplicate) {
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `Two fields of "${label.trim()}" would share the name "${duplicate}".`,
    );
  }
  const moduleId = id('module');
  const packageId = String((authored.package as Json).packageId);
  const orderKey =
    Math.max(
      0,
      ...list(authored, 'modules').map((module) => Number(module.orderKey)),
    ) + 10;
  const fieldDefinitions = fields.map((field, index) =>
    fieldDefinition(namespace, entityId, `${local}_${slug(field.label)}`, {
      ...field,
      // The first field names the record: always present, searchable.
      ...(index === 0 ? { required: true } : {}),
      orderKey: (index + 1) * 10,
      // A currency code is searchable too: a 3-character value is a
      // substring of the record name's search text, so it cannot be held
      // out of search, and finding records by their currency is wanted.
      searchable: index === 0 || field.type === 'currency',
    }),
  );
  const fieldIds = fieldDefinitions.map((field) => String(field.fieldId));
  const reference = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: version,
    targetId,
  });

  if (!list(authored, 'modules').some((module) => module.moduleId === groupId))
    push(authored, 'modules', {
      composition: {
        kind: 'compositionSeam',
        schemaVersion: version,
        status: 'unsupported',
      },
      kind: 'moduleDefinition',
      label: 'Custom',
      moduleId: groupId,
      orderKey,
      ownerPackageId: packageId,
      schemaVersion: version,
    });
  push(authored, 'modules', {
    composition: {
      kind: 'compositionSeam',
      schemaVersion: version,
      status: 'unsupported',
    },
    kind: 'moduleDefinition',
    label: label.trim(),
    moduleId,
    orderKey: orderKey + 5,
    ownerPackageId: packageId,
    schemaVersion: version,
  });
  push(authored, 'entities', {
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
  });
  push(authored, 'fields', ...fieldDefinitions);
  const declared = declareLogicalFields(
    authored,
    entityId,
    fields.map((field, index) => ({ field, fieldId: fieldIds[index]! })),
  );
  if (declared) return declared;
  push(authored, 'storageMappings', {
    entity: reference('entityReference', entityId),
    kind: 'storageMappingDefinition',
    schemaVersion: version,
    storageClass: 'dedicatedTable',
    storageMappingId: id('storage'),
  });
  addRecordOperations(
    authored,
    entityId,
    moduleId,
    label,
    fieldIds,
    companyOwnership === 'entityOwned',
  );
  const contentCapability = `${namespace}:capability.standard_surface_content`;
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
    label: suffix === 'list' ? label.trim() : `${label.trim()} ${suffix}`,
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
    workspace: {
      membership: surfaceRole === 'list' ? 'operational' : 'contextual',
      ...(companyOwnership === 'entityOwned'
        ? {
            entry: {
              companyQueryId: `${namespace}:query.legal_entity_list`,
              companyNameFieldId: `${namespace}:field.legal_entity_name`,
              companyStateFieldId: `${namespace}:field.legal_entity_status`,
              activeStateId: `${namespace}:option.legal_entity_status_active`,
              policy: 'authorizedSingleOrPreference',
              authorizationQueryId: id('query', '_list'),
            },
          }
        : {}),
      // Listed in the Custom group, not a group of its own (LOOK-1 round 2).
      ...(surfaceRole === 'list' ? { navigationModuleId: groupId } : {}),
    },
    ...(surfaceRole === 'list'
      ? {
          list: {
            columns: fieldIds
              .slice(0, LIST_COLUMN_DISPLAY_LIMIT)
              .map((fieldId, index) => ({
                columnId: id(
                  'list_column',
                  `_list_${fieldId
                    .split('.')
                    .at(-1)!
                    .slice(local.length + 1)}`,
                ),
                field: fieldId,
                label: fields[index]!.label.trim(),
                orderKey: (index + 1) * 10,
                priority: index,
                role: index === 0 ? 'title' : 'value',
                sortable: true,
                ...(fields[index]!.type === 'date' ? { format: 'date' } : {}),
              })),
            defaultSort: [],
            filters: [],
            kind: 'surfaceList',
            pageSize: 50,
            schemaVersion: version,
            views: [],
          },
        }
      : {}),
  }));
  push(authored, 'surfaces', ...surfaces);
  push(authored, 'assertions', {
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
  });
  return null;
}

export function addRecordOperations(
  authored: Json,
  entityId: string,
  moduleId: string,
  label: string,
  fieldIds: readonly string[],
  companyOwned: boolean,
  nameFieldId = fieldIds[0]!,
): void {
  const namespace = namespaceOf(authored);
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${localOf(entityId)}${suffix}`;
  const reference = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: version,
    targetId,
  });
  push(
    authored,
    'permissions',
    ...['create', 'read', 'update', 'archive', 'restore'].map((action) => ({
      action,
      kind: 'permissionDefinition',
      label: `${label.trim()} ${action}`,
      permissionId: id('permission', `_${action}`),
      resource: reference('entityReference', entityId),
      schemaVersion: version,
    })),
  );
  push(
    authored,
    'queries',
    ...['get', 'list', 'search', 'resolve'].map((queryType) => {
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
              resolveMatchKeys: [
                {
                  authority: 'advisory',
                  field: reference('fieldReference', nameFieldId),
                  kind: 'resolveMatchKey',
                  matchKeyId: id('resolve-key', '_name'),
                  orderKey: 10,
                  schemaVersion: version,
                },
              ],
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
    }),
  );
  push(
    authored,
    'operations',
    ...(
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
    })),
  );
}
