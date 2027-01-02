/**
 * CHANGE-FILL-2. An ordinary edit can wake a workflow or feed another
 * record. For the first closed run admit only a type whose references can
 * all be accounted for in the verified definition. Unknown uses refuse.
 */

const ordinary = new Set([
  'assertions.invocation.query.targetId',
  'entities.entityId',
  'fields.entity.targetId',
  'fields.fieldId',
  'operations.effect.entity.targetId',
  'operations.operationId',
  'operations.precondition.field.targetId',
  'operations.precondition.terms.field.targetId',
  'operations.readBack.targetId',
  'permissions.resource.targetId',
  'queries.queryId',
  'queries.resolveMatchKeys.field.targetId',
  'queries.selections.field.targetId',
  'queries.sourceEntity.targetId',
  'stateMachines.entity.targetId',
  'stateMachines.stateField.fieldId',
  'storageMappings.entity.targetId',
  'surfaces.composition.fields.field',
  'surfaces.composition.presentation.progression.steps.current.value.field',
  'surfaces.dataSource.targetId',
  'surfaces.form.fields.fieldId',
  'surfaces.list.columns.field',
  'surfaces.workspace.entry.authorizationQueryId',
]);
const readers = new Map([
  ['queries.selections.field.targetId', 'Queries'],
  ['surfaces.composition.fields.field', 'Record page'],
  ['surfaces.form.fields.fieldId', 'Form'],
  ['surfaces.list.columns.field', 'List'],
]);
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const rows = (value: unknown): readonly Record<string, unknown>[] =>
  Array.isArray(value) && value.every(object) ? value : [];
const target = (value: unknown) => (object(value) ? value.targetId : null);

export function readersOfOlderFill(
  definition: unknown,
  entity: {
    readonly entityId: string;
    readonly derivedStateFields: readonly { readonly fieldId: string }[];
  },
  fieldId: string,
  operationId: string,
  queryId: string,
): readonly string[] | null {
  if (!object(definition)) return null;
  const { entityId } = entity;
  const ids = new Set([entityId]);
  const stages = new Set(entity.derivedStateFields.map((one) => one.fieldId));
  // From v5 the compiler stores a stage as an ordinary enum column.
  // Its own active machine identifies it in the verified definition.
  for (const machine of rows(definition.stateMachines)) {
    const state = machine.stateField;
    if (
      machine.kind === 'stateMachineDefinition' &&
      machine.lifecycle === 'active' &&
      target(machine.entity) === entityId &&
      object(state) &&
      state.kind === 'derivedStateField' &&
      state.valueKind === 'stateId' &&
      typeof state.fieldId === 'string'
    )
      stages.add(state.fieldId);
  }
  for (const field of rows(definition.fields)) {
    if (target(field.entity) !== entityId) continue;
    if (
      typeof field.fieldId !== 'string' ||
      !object(field.fieldType) ||
      (field.fieldType.kind !== 'textFieldType' &&
        (field.fieldType.kind !== 'enumFieldType' ||
          !stages.has(field.fieldId)))
    )
      return null;
    ids.add(field.fieldId);
  }
  for (const entry of rows(definition.queries))
    if (
      target(entry.sourceEntity) === entityId &&
      typeof entry.queryId === 'string'
    )
      ids.add(entry.queryId);
  for (const operation of rows(definition.operations)) {
    const { effect } = operation;
    if (!object(effect) || target(effect.entity) !== entityId) continue;
    if (
      typeof operation.operationId !== 'string' ||
      ![
        'createRecordEffect',
        'updateRecordEffect',
        'archiveRecordEffect',
        'restoreRecordEffect',
      ].includes(String(effect.kind)) ||
      Object.keys(effect).some(
        (key) => !['kind', 'schemaVersion', 'entity'].includes(key),
      )
    )
      return null;
    ids.add(operation.operationId);
  }
  if (!ids.has(fieldId) || !ids.has(operationId) || !ids.has(queryId))
    return null;

  const found = new Set<string>();
  function known(value: unknown, path: string): boolean {
    if (typeof value === 'string' && ids.has(value)) {
      if (!ordinary.has(path)) return false;
      if (value === fieldId && path !== 'fields.fieldId') {
        const reader = readers.get(path);
        if (!reader) return false;
        found.add(reader);
      }
    }
    if (Array.isArray(value)) return value.every((one) => known(one, path));
    if (object(value))
      return Object.entries(value).every(
        ([key, child]) =>
          !ids.has(key) && known(child, path ? path + '.' + key : key),
      );
    return true;
  }
  return known(definition, '') && found.size ? [...found].sort() : null;
}
