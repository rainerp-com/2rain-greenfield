/**
 * Customize patch application, editor (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { calledByNumber } from '../../../canonical-model/src/called-by-number.js';
import {
  type Json,
  LIST_COLUMN_DISPLAY_LIMIT,
  isTenantId,
  list,
  localOf,
  namespaceOf,
  nextOrder,
  version,
} from './shared.js';

/** A record type whose rows belong to a parent record: a line table. */
export function isLineEntity(
  authored: Readonly<Json>,
  entityId: string,
): boolean {
  return list(authored, 'relations').some(
    (relation) =>
      relation.ownership === 'parentScopedChild' &&
      (relation.sourceEntity as Json).targetId === entityId,
  );
}

export function linkTarget(authored: Readonly<Json>, entityId: string) {
  const namespace = entityId.split(':')[0];
  const local = localOf(entityId);
  const queries = list(authored, 'queries');
  const query = queries.find(
    (candidate) => candidate.queryId === `${namespace}:query.${local}_list`,
  );
  const get = queries.find(
    (candidate) => candidate.queryId === `${namespace}:query.${local}_get`,
  );
  if (!query || !get) return null;
  const recordQueries = new Set(
    queries
      .filter(
        (candidate) =>
          candidate.queryType === 'get' &&
          (candidate.sourceEntity as Json).targetId === entityId,
      )
      .map((candidate) => candidate.queryId),
  );
  const detail = list(authored, 'surfaces').find(
    (surface) =>
      surface.surfaceRole === 'record' &&
      recordQueries.has((surface.dataSource as Json).targetId),
  );
  if (!detail) return null;
  const fields = new Map(
    list(authored, 'fields').map((field) => [field.fieldId, field]),
  );
  const selected = (query.selections as Json[]).map((selection) =>
    String((selection.field as Json).targetId),
  );
  const exactFields = new Set(
    (get.selections as Json[]).map((selection) =>
      String((selection.field as Json).targetId),
    ),
  );
  const usable = selected.filter(
    (fieldId) =>
      exactFields.has(fieldId) &&
      (fields.get(fieldId)?.fieldType as Json | undefined)?.kind ===
        'textFieldType',
  );
  // NUMBER-OWN-1: records called by their number are linked by it too.
  const called = calledByNumber(authored, entityId)?.numberFieldId;
  const fieldId =
    usable.find((id) => id === called) ??
    usable.find((id) => id.endsWith('_name')) ??
    usable[0];
  return fieldId
    ? {
        fieldId,
        queryId: String(query.queryId),
        getQueryId: String(get.queryId),
        pageQueryId: String((detail.dataSource as Json).targetId),
        surfaceId: String(detail.surfaceId),
        companyOwned: get.legalEntityScope !== undefined,
      }
    : null;
}

export function appendEditorLink(
  editor: Json,
  fieldId: string,
  label: string,
  target: NonNullable<ReturnType<typeof linkTarget>>,
): void {
  const links = (editor.headerRelations ??= []) as Json[];
  links.push({
    fieldId,
    label,
    reference: {
      queryId: target.queryId,
      getQueryId: target.getQueryId,
      labelFieldIds: [target.fieldId],
    },
  });
}

export function editorLifecycle(
  authored: Json,
  entityId: string,
  machine: Json,
): Json {
  const namespace = namespaceOf(authored);
  const editableState = String((machine.initialState as Json).targetId);
  const stateFieldId = `${namespace}:derived_state_field.${String(machine.machineId).split(':')[1]}`;
  const updateId = `${namespace}:operation.${localOf(entityId)}_update`;
  const update = list(authored, 'operations').find(
    (operation) => operation.operationId === updateId,
  )!;
  update.precondition = statePrecondition(stateFieldId, editableState);
  return { stateFieldId, editableStateIds: [editableState] };
}

export function recordComposition(
  authored: Json,
  surface: Json,
  entityId: string,
): Json {
  if (surface.composition) return surface.composition as Json;
  const namespace = namespaceOf(authored);
  const fields = list(authored, 'fields')
    .filter(
      (field) =>
        (field.entity as Json).targetId === entityId &&
        field.lifecycle !== 'retired',
    )
    .map((field) => ({
      columnId: `${namespace}:column.${localOf(String(field.fieldId))}`,
      field: field.fieldId,
      label: field.label,
      orderKey: field.orderKey,
      showWhenEmpty: true,
    }));
  ensureChildTables(authored, surface);
  const composition = {
    kind: 'surfaceComposition',
    schemaVersion: version,
    fields,
    children: [],
    actions: [],
    presentation: {
      header: { title: fields[0]!.columnId, facts: [], subtitle: [] },
      recordActions: 'progressive',
      technicalDetails: 'progressive',
    },
  };
  surface.composition = composition;
  return composition;
}

export function ensureChildTables(authored: Json, surface: Json): void {
  const slots = surface.slots as Json[];
  if (slots.some((slot) => slot.slot === 'childTables')) return;
  const namespace = namespaceOf(authored);
  slots.push({
    content: {
      kind: 'opaqueSurfaceContentReference',
      schemaVersion: version,
      targetId: `${namespace}:capability.standard_surface_content`,
    },
    kind: 'surfaceSlot',
    orderKey: nextOrder(slots),
    schemaVersion: version,
    slot: 'childTables',
    slotId: `${namespace}:slot.${localOf(String(surface.surfaceId))}_child_tables`,
  });
}

export function editorField(field: Json, longText?: ReadonlySet<string>): Json {
  const type = field.fieldType as Json;
  return {
    fieldId: field.fieldId,
    label: field.label,
    ...(longText?.has(String(field.fieldId))
      ? { presentation: { kind: 'multiline' } }
      : {}),
    ...(type.kind === 'enumFieldType'
      ? {
          presentation: {
            kind: 'choice',
            options: (type.options as Json[]).map((option) => ({
              label: option.label,
              value: option.optionId,
            })),
          },
        }
      : {}),
  };
}

export function statePrecondition(fieldId: string, stateId: string): Json {
  return {
    field: {
      kind: 'fieldReference',
      schemaVersion: version,
      targetId: fieldId,
    },
    kind: 'fieldComparisonPredicate',
    operator: 'equals',
    schemaVersion: version,
    value: { kind: 'textValue', schemaVersion: version, value: stateId },
  };
}

/** A line table's header editor and the header page's dataset of its lines. */
export function lineTableHeader(
  authored: Json,
  entityId: string,
): { editor: Json | undefined; dataset: Json | undefined } | null {
  const parent = list(authored, 'relations').find(
    (relation) =>
      relation.ownership === 'parentScopedChild' &&
      (relation.sourceEntity as Json).targetId === entityId,
  );
  if (!parent || !isTenantId(entityId)) return null;
  const namespace = namespaceOf(authored);
  const headerLocal = localOf(String((parent.targetEntity as Json).targetId));
  const surfaces = list(authored, 'surfaces');
  const surface = (role: string) =>
    surfaces.find(
      (candidate) =>
        candidate.surfaceId === `${namespace}:surface.${headerLocal}_${role}`,
    );
  const editor = surface('form')?.documentEditor as Json | undefined;
  return {
    editor: editor?.parentRelationId === parent.relationId ? editor : undefined,
    dataset: (
      (surface('detail')?.composition as Json | undefined)?.children as
        Json[] | undefined
    )?.find(
      (child) =>
        (child.parent as Json | undefined)?.relationId === parent.relationId,
    ),
  };
}

/** Default columns for a generic list, including a line lifecycle’s derived status. */
export function declareDefaultList(
  authored: Json,
  surface: Json,
  query: Json,
  entityId: string,
  excludeFieldId?: string,
): Json {
  const namespace = namespaceOf(authored);
  const entityLocal = localOf(entityId);
  const fields = new Map(
    list(authored, 'fields').map((field) => [field.fieldId, field]),
  );
  const columns = (query.selections as Json[])
    .filter(
      (selection) => (selection.field as Json).targetId !== excludeFieldId,
    )
    .slice(0, LIST_COLUMN_DISPLAY_LIMIT)
    .map((selection, index) => {
      const id = (selection.field as Json).targetId;
      const sibling = fields.get(id);
      // LINE-ROWS-1: a line table's list selects its lifecycle's
      // derived state field, which is no stored field: its status.
      if (
        !sibling &&
        id === `${namespace}:derived_state_field.machine.${entityLocal}` &&
        list(authored, 'stateMachines').some(
          (machine) => (machine.entity as Json).targetId === entityId,
        )
      )
        return {
          columnId: `${namespace}:column.${entityLocal}-status`,
          field: id,
          label: 'Status',
          orderKey: (index + 1) * 10,
          priority: index,
          role: 'status',
          sortable: true,
          statusRoles: [],
        };
      return {
        ...listColumn(namespace, entityLocal, sibling!, index),
        role: index === 0 ? 'title' : 'value',
      };
    });
  return declareList(
    surface,
    columns,
    Math.min(50, Number(query.maximumResultCount)),
  );
}

/** A list's first columns, with no order, filter or view of its own. */
export function declareList(
  surface: Json,
  columns: readonly Json[],
  pageSize: number,
): Json {
  // A generic line surface may have inherited its header’s savedViews slot.
  // Its first explicit list starts with no saved views of its own.
  surface.slots = (surface.slots as Json[]).filter(
    (slot) => slot.slot !== 'savedViews',
  );
  const declared = {
    kind: 'surfaceList',
    schemaVersion: version,
    columns,
    defaultSort: [],
    filters: [],
    views: [],
    pageSize,
  };
  surface.list = declared;
  return declared;
}

export function listColumn(
  namespace: string,
  entityLocal: string,
  field: Json,
  index: number,
): Json {
  return {
    columnId: listColumnId(namespace, entityLocal, String(field.fieldId)),
    field: field.fieldId,
    label: field.label,
    orderKey: (index + 1) * 10,
    priority: index,
    role: 'value',
    sortable: true,
    ...((field.fieldType as Json).kind === 'dateFieldType'
      ? { format: 'date' }
      : {}),
  };
}

export function listColumnId(
  namespace: string,
  entityLocal: string,
  fieldId: string,
): string {
  return `${namespace}:list_column.${entityLocal}_list_${localOf(fieldId)}`;
}

/** The field IDs the record type declares as long text. */
export function longTextFields(authored: Readonly<Json>): Set<string> {
  return new Set(
    ((authored.logicalFields ?? []) as Json[])
      .filter((d) => d.logicalType === 'longText')
      .map((d) => String(d.fieldId)),
  );
}
