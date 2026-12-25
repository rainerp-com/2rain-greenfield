import { taxReasonFieldIds } from './document-tax-schema.js';
import { CanonicalModelError, diagnostic } from './diagnostics.js';
import type {
  ReleasedRecordImport,
  VersionedNormalizedApplicationPackage,
} from './schemas.js';

export const RECORD_IMPORT_SURFACE_READER = 77;
export const RECORD_IMPORT_OPERATION_READER = 31;
export const RECORD_IMPORT_QUERY_READER = 15;

export function declaresRecordImport(model: unknown): boolean {
  return (
    typeof model === 'object' &&
    model !== null &&
    'surfaces' in model &&
    Array.isArray(model.surfaces) &&
    model.surfaces.some(
      (s) => s && typeof s === 'object' && Object.hasOwn(s, 'recordImport'),
    )
  );
}

/** Each released Task owns a separate current-policy resource. */
export function recordImportPermission(declarationId: string) {
  return {
    permissionId: declarationId.replace(':surface.', ':permission.import_'),
    resourceId: declarationId,
    action: 'import',
  };
}

export function recordImportCapabilities(
  declarations: Iterable<string>,
  family: 'operation' | 'query',
) {
  const actions =
    family === 'operation' ? ['upload', 'rehearse', 'confirm'] : ['result'];
  return [...declarations].flatMap((declarationId) =>
    actions.map((action) => ({
      declarationId,
      action,
      capabilityId: 'northstar.runtime:capability.record_import_' + action,
      permissionId: recordImportPermission(declarationId).permissionId,
    })),
  );
}

/** The scalar Create writer declares its generated trust identities and
 * assigned fields. Every other result or read-back field participates. */
export function scalarCreateProvisional(
  assigned: readonly { fieldId: string }[] = [],
) {
  return [
    ...['changeDocumentId', 'domainEventId', 'invocationId', 'outboxId'].map(
      (id) => ['trust', id],
    ),
    ...assigned.flatMap(({ fieldId }) => [
      ['readBack', 'values', fieldId],
      ['readBack', 'displayValues', fieldId],
    ]),
  ];
}

interface CreateContract {
  operationId: string;
  inputContract?: {
    writableFieldIds: readonly string[];
    systemInput?: unknown;
    assignedFields?: readonly { fieldId: string }[];
  };
}

/** Bind the Task to the actual writer contract after numbering, state, and
 * computed fields have been removed. The Task id identifies the declaration. */
export function releaseRecordImports(
  model: VersionedNormalizedApplicationPackage,
  catalog: readonly CreateContract[],
) {
  const imports = new Map<string, ReleasedRecordImport>();
  if (model.languageVersion !== 'v6') return imports;
  for (const surface of model.surfaces) {
    const declaration = surface.recordImport;
    if (!declaration) continue;
    const fail = (reason: string): never => {
      throw new CanonicalModelError([
        diagnostic(
          'CANON_SCHEMA_INVALID',
          '$.surfaces.recordImport',
          reason,
          'bind an import Task to the scalar inputs of its active create operation',
          surface.surfaceId,
        ),
      ]);
    };
    const entity = model.entities.find(
      (e) => e.entityId === declaration.entityId,
    );
    const create = model.operations.find(
      (o) => o.operationId === declaration.operationId,
    );
    const contract = catalog.find(
      (o) => o.operationId === declaration.operationId,
    )?.inputContract;
    const query = model.queries.find(
      (q) => q.queryId === surface.dataSource.targetId,
    );
    const get = model.queries.find(
      (q) => q.queryId === create?.readBack.targetId,
    );
    if (
      surface.archetype !== 'task' ||
      surface.surfaceRole ||
      surface.launcher ||
      surface.documentEditor ||
      !entity ||
      entity.lifecycle !== 'active' ||
      create?.effect.kind !== 'createRecordEffect' ||
      create.lifecycle !== 'active' ||
      create.effect.entity.targetId !== entity.entityId ||
      create.module.targetId !== surface.module.targetId ||
      !contract ||
      query?.sourceEntity.targetId !== entity.entityId ||
      query.queryType !== 'list' ||
      query.lifecycle !== 'active' ||
      get?.queryType !== 'get' ||
      get.sourceEntity.targetId !== entity.entityId ||
      get.lifecycle !== 'active'
    ) {
      fail(
        'The import Task needs an active Create, List and Get on the same record type.',
      );
    }
    const seen = new Set<string>();
    const fields = declaration.fields.map((choice) => {
      const field = model.fields.find((f) => f.fieldId === choice.fieldId);
      if (
        !field ||
        field.lifecycle !== 'active' ||
        field.entity.targetId !== declaration.entityId ||
        seen.has(choice.fieldId) ||
        !contract!.writableFieldIds.includes(choice.fieldId) ||
        // SALES-TAX-T4A: a person types it, a file never gives it.
        taxReasonFieldIds(model).has(choice.fieldId) ||
        field.fieldType.kind === 'addressFieldType' ||
        !['public', 'internal'].includes(field.classification)
      )
        return fail(
          'Each import field must be a distinct writable scalar on the target.',
        );
      if (
        choice.signed &&
        ![
          'integerFieldType',
          'quantityFieldType',
          'exactDecimalFieldType',
          'moneyFieldType',
        ].includes(field.fieldType.kind)
      )
        return fail('Only a numeric import field can declare signed input.');
      seen.add(choice.fieldId);
      const dateTime = model.dateTimeFields?.find(
        (d) => d.fieldId === choice.fieldId,
      )?.zoneSource.kind;
      return {
        ...choice,
        label: field.label,
        type: field.fieldType,
        ...(dateTime ? { dateTime } : {}),
      };
    });
    imports.set(surface.surfaceId, {
      ...declaration,
      fields,
      label: entity!.label,
      ownership: contract!.systemInput ? 'entityOwned' : 'tenantShared',
    });
  }
  return imports;
}
