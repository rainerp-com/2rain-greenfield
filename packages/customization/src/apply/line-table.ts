/**
 * Customize patch application, line-table (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import type { SingleCustomizationPatch } from '../patch.js';
import { unsupported } from '../patch.js';
import {
  appendEditorLink,
  editorField,
  editorLifecycle,
  ensureChildTables,
  linkTarget,
  longTextFields,
  recordComposition,
} from './editor.js';
import {
  declareLogicalFields,
  fieldDefinition,
  uniqueFieldProblem,
} from './field-definition.js';
import { addRecordOperations } from './record-type.js';
import {
  type Json,
  type Outcome,
  LINE_TABLE_LIMIT,
  lineTableEntityId,
  firstDuplicate,
  isTenantId,
  list,
  localOf,
  namespaceOf,
  nextOrder,
  push,
  refusal,
  slug,
  version,
} from './shared.js';

export function addLineTable(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addLineTable' }>,
  // Internal storage slots inherited from a trusted price source. They are
  // not logical decimals and their precision is never supplied by an owner.
  priceSlots?: ReadonlyMap<string, Json>,
): Outcome | null {
  const entities = list(authored, 'entities');
  const parent = entities.find((entity) => entity.entityId === patch.entity);
  const machine = list(authored, 'stateMachines').find(
    (candidate) => (candidate.entity as Json).targetId === patch.entity,
  );
  if (!parent || !isTenantId(patch.entity))
    return unsupported(
      'line tables on first-party record types',
      'Choose a tenant record type for this line table.',
    );

  // ROLLUPS-S1: line tables are one level deep (a child is never a parent,
  // normalize.ts); say so here instead of failing at normalization.
  if (
    list(authored, 'relations').some(
      (relation) =>
        relation.ownership === 'parentScopedChild' &&
        (relation.sourceEntity as Json).targetId === patch.entity,
    )
  )
    return unsupported(
      'line tables on a line table',
      'A line table cannot have its own line table: make it a record type that links here, and add its lines there.',
    );
  const namespace = namespaceOf(authored);
  const parentLocal = localOf(patch.entity);
  const childRelations = list(authored, 'relations').filter(
    (relation) =>
      relation.ownership === 'parentScopedChild' &&
      (relation.targetEntity as Json).targetId === patch.entity,
  );
  const childIds = new Set(
    childRelations.map((relation) => (relation.sourceEntity as Json).targetId),
  );
  if (
    entities.some(
      (entity) =>
        childIds.has(entity.entityId) &&
        String(entity.label).trim().toLowerCase() ===
          patch.label.trim().toLowerCase(),
    )
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `"${String(parent.label)}" already has a line table called "${patch.label}".`,
    );
  if (childRelations.length >= LINE_TABLE_LIMIT)
    return unsupported(
      'line table limit',
      `"${String(parent.label)}" already has the maximum of ${LINE_TABLE_LIMIT} line tables.`,
    );
  const entityId = lineTableEntityId(
    patch.entity,
    childRelations.length ? patch.label : undefined,
    patch.key,
  );
  if (entities.some((entity) => entity.entityId === entityId))
    return refusal(
      'CUSTOMIZE_RECORD_TYPE_EXISTS',
      `Line table "${patch.label}" would use the existing record type ${entityId}.`,
    );
  const local = localOf(entityId);
  const id = (kind: string, suffix = '') =>
    `${namespace}:${kind}.${local}${suffix}`;
  const reference = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: version,
    targetId,
  });
  const surfaces = list(authored, 'surfaces');
  const parentSurface = (role: string) =>
    surfaces.find(
      (surface) =>
        surface.surfaceId === `${namespace}:surface.${parentLocal}_${role}`,
    );
  const parentForm = parentSurface('form');
  const parentDetail = parentSurface('detail');
  const parentList = parentSurface('list');
  // A type kept for older records can outlive its pages during replay.
  // Refuse before writing any part of the new table.
  if (!parentForm || !parentDetail || !parentList)
    return unsupported(
      'line tables on a record type without its pages',
      'Bring back the record type with its form, record page and list before adding a line table.',
    );
  // Preserve the original positions when declaring logical fields beside
  // codes and exact decimals. Neither plain scalar has a logical binding.
  const ordinary = patch.fields.flatMap((field, index) =>
    field.type === 'code' || field.type === 'exactDecimal'
      ? []
      : [{ field, index }],
  );
  const problem = uniqueFieldProblem(
    ordinary.map(({ field }) => field),
    parent.companyOwnership,
    true,
  );
  if (problem) return problem;
  const nameIndex = patch.fields.findIndex((field) => field.type === 'text');
  if (nameIndex < 0)
    return unsupported(
      'line tables without a text field',
      'Add a text field such as Characteristic to identify the line.',
    );
  const duplicate = firstDuplicate([
    'line_number',
    ...patch.fields.map((field) => slug(field.label)),
  ]);
  if (duplicate)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `Two line fields would share the name "${duplicate}".`,
    );

  const moduleId = String((parent.module as Json).targetId);
  const lineNumberId = id('field', '_line_number');
  const fields = [
    { label: 'Line number', type: 'number', required: true } as const,
    ...patch.fields,
  ];
  const lineFields = fields.map((field, index) =>
    fieldDefinition(namespace, entityId, `${local}_${slug(field.label)}`, {
      ...field,
      orderKey: (index + 1) * 10,
      // A line currency code is searchable, as on a record (addRecordType):
      // a 3-character value cannot be held out of search.
      searchable: index === nameIndex + 1 || field.type === 'currency',
    }),
  );
  for (const field of lineFields) {
    const slot = priceSlots?.get(String(field.fieldId));
    if (slot) field.fieldType = structuredClone(slot);
  }
  push(authored, 'entities', {
    ...(parent.companyOwnership === undefined
      ? {}
      : { companyOwnership: parent.companyOwnership }),
    entityId,
    kind: 'entityDefinition',
    label: patch.label,
    module: parent.module,
    orderKey: nextOrder(
      list(authored, 'entities').filter(
        (entity) => (entity.module as Json).targetId === moduleId,
      ),
    ),
    schemaVersion: version,
    storage: reference('storageMappingReference', id('storage')),
  });
  push(authored, 'fields', ...lineFields);
  push(authored, 'storageMappings', {
    entity: reference('entityReference', entityId),
    kind: 'storageMappingDefinition',
    schemaVersion: version,
    storageClass: 'dedicatedTable',
    storageMappingId: id('storage'),
  });
  const parentRelationId = id('relation', '_parent');
  push(authored, 'relations', {
    archiveBehavior: 'restrict',
    cardinality: 'manyToOne',
    joinEligibility: 'query',
    kind: 'relationDefinition',
    orderKey: 10,
    ownership: 'parentScopedChild',
    relationId: parentRelationId,
    required: true,
    schemaVersion: version,
    sourceEntity: reference('entityReference', entityId),
    targetEntity: reference('entityReference', patch.entity),
  });
  // CUSTOMIZE-6 slice 2: line fields hold the same logical kinds as their
  // header, and line money may read the header's currency.
  const declared = declareLogicalFields(
    authored,
    entityId,
    ordinary
      .map(({ field, index }) => ({
        fieldId: String(lineFields[index + 1]!.fieldId),
        field,
      }))
      .filter(({ fieldId }) => !priceSlots?.has(fieldId)),
  );
  if (declared) return declared;
  addRecordOperations(
    authored,
    entityId,
    moduleId,
    patch.label,
    lineFields.map((field) => String(field.fieldId)),
    parent.companyOwnership === 'entityOwned',
    String(lineFields[nameIndex + 1]!.fieldId),
  );
  for (const [role, suffix, source] of [
    ['form', '_form', parentForm],
    ['record', '_detail', parentDetail],
    ['list', '_list', parentList],
  ] as const) {
    push(authored, 'surfaces', {
      archetype: role === 'list' ? 'list' : 'record',
      dataSource: reference(
        'queryReference',
        id('query', role === 'list' ? '_list' : '_get'),
      ),
      kind: 'surfaceDefinition',
      label: `${patch.label} ${suffix.slice(1)}`,
      module: parent.module,
      schemaVersion: version,
      slots: (source.slots as Json[])
        .filter((slot) => slot.slot !== 'childTables')
        .map((slot) => ({
          ...slot,
          slotId: id(
            'slot',
            `${suffix}_${String(slot.slot).replace(/[A-Z]/gu, (character) => `_${character.toLowerCase()}`)}`,
          ),
        })),
      statusRoles: [],
      surfaceId: id('surface', suffix),
      surfaceRole: role,
      workspace: {
        ...(parentForm.workspace as Json),
        ownerSurfaceId: `${namespace}:surface.${parentLocal}_list`,
      },
    });
  }
  push(authored, 'assertions', {
    assertionId: id('assertion', '_read_line'),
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
  const composition = recordComposition(authored, parentDetail, patch.entity);
  if (parentForm.documentEditor) {
    ensureChildTables(authored, parentForm);
  } else {
    const headerFields = list(authored, 'fields').filter(
      (field) =>
        (field.entity as Json).targetId === patch.entity &&
        field.lifecycle !== 'retired',
    );
    parentForm.documentEditor = {
      ...(machine ? editorLifecycle(authored, patch.entity, machine) : {}),
      ...(parent.companyOwnership === 'entityOwned'
        ? {}
        : { scope: 'tenantShared' }),
      headerFields: headerFields.map((field) =>
        editorField(field, longTextFields(authored)),
      ),
      headerFormSurfaceId: parentForm.surfaceId,
      kind: 'draftDocumentEditor',
      lineFields: lineFields
        .slice(1)
        .map((field) => editorField(field, longTextFields(authored))),
      lineFormSurfaceId: id('surface', '_form'),
      lineNumberFieldId: lineNumberId,
      lineQueryId: id('query', '_list'),
      linesLabel: patch.label,
      parentRelationId,
      recordSurfaceId: parentDetail.surfaceId,
      saveMode: 'sequential',
    };
    for (const column of composition.fields as Json[]) {
      const relation = list(authored, 'relations').find(
        (candidate) => candidate.relationId === column.field,
      );
      if (!relation || relation.ownership !== 'reference') continue;
      const target = linkTarget(
        authored,
        String((relation.targetEntity as Json).targetId),
      );
      if (!target) throw new Error('A declared link has no picker target');
      appendEditorLink(
        parentForm.documentEditor as Json,
        String(relation.relationId),
        String(column.label),
        target,
      );
    }
  }
  (composition.children as Json[]).push({
    columns: lineFields.map((field) => ({
      columnId: id('column', `_${slug(String(field.label))}`),
      field: field.fieldId,
      label: field.label,
      orderKey: field.orderKey,
    })),
    datasetId: id('dataset'),
    label: patch.label,
    orderKey: nextOrder(composition.children as Json[]),
    parent: {
      relationId: parentRelationId,
      value: { source: 'record', field: 'recordId' },
      ownership: 'parentScopedChild',
    },
    presentation: { selection: 'none', compact: 'scrollTable' },
    query: reference('queryReference', id('query', '_list')),
    sort: [{ fieldId: lineNumberId, direction: 'ascending' }],
  });
  return null;
}
