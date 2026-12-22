import {
  expandRecordType,
  recordOperations,
} from '../../../canonical-model/src/record-expansion.js';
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
  // FIELD-ID-CHOICE-1: an explicit key replaces the label's own identity.
  const local = `${TENANT_LOCAL_PREFIX}${patch.key ?? slug(label)}`;
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${local}${suffix}`;
  const entityId = recordTypeEntityId(namespace, label, patch.key);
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
  const record = expandRecordType(patch, {
    namespace,
    local,
    packageId,
    moduleOrder: orderKey + 5,
    contentCapability: namespace + ':capability.standard_surface_content',
    fieldDefinitions,
    resolveKeys: [
      { fieldId: fieldIds[0]!, authority: 'advisory', localId: 'name' },
    ],
    listLabel: label.trim(),
    permissionLabel: label,
  });
  push(authored, 'modules', ...record.modules);
  push(authored, 'entities', ...record.entities);
  push(authored, 'fields', ...record.fields);
  const declared = declareLogicalFields(
    authored,
    entityId,
    fields.map((field, index) => ({ field, fieldId: fieldIds[index]! })),
  );
  if (declared) return declared;
  push(authored, 'storageMappings', ...record.storageMappings);
  push(authored, 'permissions', ...record.permissions);
  push(authored, 'queries', ...record.queries);
  push(authored, 'operations', ...record.operations);
  const surfaces = record.surfaces.map((surface) => {
    const { surfaceRole } = surface;
    return {
      ...surface,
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
    };
  });
  push(authored, 'surfaces', ...surfaces);
  push(authored, 'assertions', ...record.assertions);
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

  const record = recordOperations(
    namespace,
    localOf(entityId),
    entityId,
    moduleId,
    label,
    fieldIds,
    companyOwned,
    [{ fieldId: nameFieldId, authority: 'advisory', localId: 'name' }],
  );
  push(authored, 'permissions', ...record.permissions);
  push(authored, 'queries', ...record.queries);
  push(authored, 'operations', ...record.operations);
}
