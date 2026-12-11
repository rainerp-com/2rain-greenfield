/**
 * Customize patch application, list-view (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import {
  CONTEXT_OPERAND_IDS,
  isViewerOperand,
  mineThroughOptions,
} from '@north-star/canonical-model';
import type { CustomizationPatch } from '../patch.js';
import { unsupported } from '../patch.js';
import { declareDefaultList, listColumn } from './editor.js';
import {
  type Json,
  type Outcome,
  firstDuplicate,
  isTenantId,
  list,
  localOf,
  namespaceOf,
  nextOrder,
  refusal,
  slug,
  tierBoundary,
  version,
} from './shared.js';

export function arrangeLayout(
  authored: Json,
  patch: Extract<CustomizationPatch, { kind: 'arrangeLayout' }>,
): Outcome | null {
  const surface = list(authored, 'surfaces').find(
    (candidate) => candidate.surfaceId === patch.surface,
  );
  if (!surface) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      `There is no screen ${patch.surface} to arrange.`,
    );
  }
  if (
    surface.layouts ||
    list(authored, 'surfaces').some(
      (s) =>
        s.layouts &&
        (surface.documentEditor as Json | undefined)?.headerFormSurfaceId ===
          s.surfaceId,
    )
  ) {
    return refusal(
      'CUSTOMIZE_LAYOUT_CONFLICT',
      'This surface now uses layout revisions.',
    );
  }
  if (patch.upFront) {
    if (
      surface.surfaceRole !== 'form' ||
      patch.order ||
      patch.hide ||
      patch.relabel
    )
      return unsupported(
        'arrangeLayout.upFront',
        'Choose added fields to show up front on one form.',
      );
    const query = list(authored, 'queries').find(
      (q) => q.queryId === (surface.dataSource as Json).targetId,
    )!;
    const entityId = String((query.sourceEntity as Json).targetId);
    const boundary = tierBoundary(entityId);
    if (boundary) return boundary;
    const fieldsOf = (s: Json) =>
      ((s.documentEditor as Json | undefined)?.headerFields ??
        (s.form as Json | undefined)?.fields ??
        []) as Json[];
    const eligible = fieldsOf(surface).filter((f) =>
      isTenantId(String(f.fieldId)),
    );
    const chosen = new Set(patch.upFront);
    if (patch.upFront.some((id) => !eligible.some((f) => f.fieldId === id)))
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        'Choose a field added to this form.',
      );
    const required = new Set(
      list(authored, 'fields')
        .filter((f) => f.presence === 'required')
        .map((f) => f.fieldId),
    );
    for (const candidate of list(authored, 'surfaces')) {
      if (
        candidate !== surface &&
        (candidate.documentEditor as Json | undefined)?.headerFormSurfaceId !==
          surface.surfaceId
      )
        continue;
      for (const field of fieldsOf(candidate)) {
        if (!eligible.some((f) => f.fieldId === field.fieldId)) continue;
        if (chosen.has(String(field.fieldId)) || required.has(field.fieldId))
          delete field.disclosure;
        else field.disclosure = 'more';
      }
    }
    return null;
  }
  if (surface.surfaceRole !== 'list') {
    return unsupported(
      'arrangeLayout.recordPage',
      'This layout change arranges list columns. For a form, choose which added fields to show up front.',
    );
  }
  const query = list(authored, 'queries').find(
    (candidate) => candidate.queryId === (surface.dataSource as Json).targetId,
  );
  const entityId = String(
    ((query?.sourceEntity as Json | undefined)?.targetId as string) ?? '',
  );
  const boundary = tierBoundary(entityId);
  if (boundary) return boundary;
  const declared =
    (surface.list as Json | undefined) ??
    declareDefaultList(authored, surface, query!, entityId);
  const columns = declared.columns as Json[];
  const byField = new Map(
    columns.map((column) => [String(column.field), column]),
  );
  // Every field of the listed entity may become a column. Only fields used
  // by this arrangement are added to the query, so earlier patches reproduce
  // their original selections and release roots.
  const selected = new Set(
    (query!.selections as Json[]).map((s) => (s.field as Json).targetId),
  );
  for (const field of list(authored, 'fields')) {
    const id = String(field.fieldId);
    if ((field.entity as Json).targetId === entityId && !byField.has(id))
      byField.set(
        id,
        listColumn(
          namespaceOf(authored),
          localOf(entityId),
          field,
          columns.length,
        ),
      );
  }
  for (const fieldId of [
    ...(patch.order ?? []),
    ...(patch.hide ?? []),
    ...(patch.relabel ?? []).map((entry) => entry.field),
  ]) {
    if (!byField.has(fieldId)) {
      return refusal(
        'CUSTOMIZE_FIELD_NOT_ON_LIST',
        `${String(surface.label)} has no column for ${fieldId}.`,
      );
    }
  }
  for (const entry of patch.relabel ?? []) {
    byField.get(entry.field)!.label = entry.label.trim();
  }
  const hidden = new Set(patch.hide ?? []);
  const ordered = [
    ...(patch.order ?? []).map((fieldId) => byField.get(fieldId)!),
    ...columns.filter(
      (column) => !(patch.order ?? []).includes(String(column.field)),
    ),
  ].filter((column) => !hidden.has(String(column.field)));
  if (ordered.length === 0) {
    return refusal(
      'CUSTOMIZE_FIELD_NOT_ON_LIST',
      `${String(surface.label)} must keep at least one column.`,
    );
  }
  for (const column of ordered) {
    if (selected.has(column.field)) continue;
    // Existing columns can also be derived outputs. Those already have a
    // declared provider and never become stored-field selections.
    if (!list(authored, 'fields').some((f) => f.fieldId === column.field))
      continue;
    const selections = query!.selections as Json[];
    selections.push({
      kind: 'querySelection',
      schemaVersion: version,
      selectionId: `${namespaceOf(authored)}:selection.custom_${localOf(String(query!.queryId))}_${localOf(String(column.field))}`,
      field: {
        kind: 'fieldReference',
        schemaVersion: version,
        targetId: column.field,
      },
      orderKey: nextOrder(selections),
    });
    selected.add(column.field);
  }
  const titleKept = ordered.some((column) => column.role === 'title');
  declared.columns = ordered.map((column, index) => ({
    ...column,
    orderKey: (index + 1) * 10,
    priority: index,
    ...(titleKept || index !== 0 ? {} : { role: 'title' }),
  }));
  const keptIds = new Set(
    (declared.columns as Json[]).map((column) => String(column.columnId)),
  );
  const affected = (declared.views as Json[]).find((view) =>
    ((view.layout as { columns: string[] } | undefined)?.columns ?? []).some(
      (id) => !keptIds.has(id),
    ),
  );
  if (affected)
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      `Keep the columns used by the "${String(affected.label)}" view.`,
    );
  // LIST-FILTERS: a view that says 'mine' through a link needs that link's
  // column on the list (the reader floor is judged from it).
  const mineView = (declared.views as Json[]).find((view) =>
    (view.filters as { field: string; value: string }[]).some(
      (filter) =>
        isViewerOperand(filter.value) &&
        columns.some((column) => column.field === filter.field) &&
        !(declared.columns as Json[]).some(
          (column) => column.field === filter.field,
        ),
    ),
  );
  if (mineView)
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      `Keep the link column used by the "${String(mineView.label)}" view.`,
    );
  declared.defaultSort = (declared.defaultSort as Json[]).filter((sort) =>
    keptIds.has(String(sort.columnId)),
  );
  return null;
}

export function saveListView(
  authored: Json,
  patch: Extract<CustomizationPatch, { kind: 'saveListView' }>,
): Outcome | null {
  const surface = list(authored, 'surfaces').find(
    (candidate) =>
      candidate.surfaceId === patch.surface && candidate.surfaceRole === 'list',
  );
  if (!surface)
    return refusal('CUSTOMIZE_TARGET_NOT_FOUND', 'Choose an existing list.');

  const query = list(authored, 'queries').find(
    (candidate) => candidate.queryId === (surface.dataSource as Json).targetId,
  );
  const boundary = tierBoundary(
    String((query?.sourceEntity as Json | undefined)?.targetId ?? ''),
  );
  if (boundary) return boundary;
  if (!surface.list) {
    const arranged = arrangeLayout(authored, {
      kind: 'arrangeLayout',
      surface: patch.surface,
    });
    if (arranged) return arranged;
  }
  const declared = surface.list as Json;
  const views = declared.views as Json[];
  const namespace = namespaceOf(authored);
  const local = localOf(patch.surface);
  const viewId = `${namespace}:list_view.custom_${local}_${slug(patch.label)}`;
  if (
    views.some(
      (view) =>
        view.viewId === viewId ||
        String(view.label).toLowerCase() === patch.label.toLowerCase(),
    ) ||
    (views.length === 0 && patch.label.toLowerCase() === 'all')
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'This list already has a view with that name.',
    );
  if (views.filter((view) => view.layout).length >= 8)
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      'This list already has eight saved views.',
    );

  const columns = new Map(
    (declared.columns as Json[]).map((column) => [
      String(column.columnId),
      column,
    ]),
  );
  if (
    firstDuplicate(patch.columns) ||
    patch.columns.some((id) => !columns.has(id)) ||
    !patch.columns.some((id) => columns.get(id)?.role === 'title')
  )
    return refusal(
      'CUSTOMIZE_FIELD_NOT_ON_LIST',
      'Choose distinct columns from this list and keep its record title.',
    );
  const sort = patch.sort.map(({ column, direction }) => ({
    columnId: column,
    direction,
  }));
  if (
    firstDuplicate(sort.map((entry) => entry.columnId)) ||
    sort.some(
      ({ columnId }) =>
        !patch.columns.includes(columnId) ||
        columns.get(columnId)?.sortable !== true,
    )
  )
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      'Sort by a column shown in this view that supports sorting.',
    );
  const resolved = resolveViewFilters(
    authored,
    surface,
    query!,
    declared,
    patch.filters,
  );
  if ('refusal' in resolved) return resolved.refusal;
  const filters = resolved.filters;

  if (views.length === 0) {
    views.push({
      viewId: `${namespace}:list_view.${local}_all`,
      label: 'All',
      orderKey: 10,
      filters: [],
    });
    (surface.slots as Json[]).push({
      kind: 'surfaceSlot',
      schemaVersion: version,
      slot: 'savedViews',
      slotId: `${namespace}:slot.${local}_saved_views`,
      orderKey: 15,
      content: {
        kind: 'opaqueSurfaceContentReference',
        schemaVersion: version,
        targetId: `${namespace}:capability.standard_surface_content`,
      },
    });
  }
  views.push({
    viewId,
    label: patch.label,
    orderKey: nextOrder(views),
    filters,
    layout: { columns: patch.columns, sort },
  });
  return null;
}

type ViewFilter = {
  field: string;
  value: string;
  through?: {
    relation: string;
    query: { kind: 'queryReference'; schemaVersion: string; targetId: string };
  };
};

/** SDG-S3b: an owner's name for a link: its column heading, else its id. */
function linkName(authored: Json, relationId: string): string {
  for (const surface of list(authored, 'surfaces')) {
    const column = (
      ((surface.list as Json | undefined)?.columns as Json[] | undefined) ?? []
    ).find((candidate) => candidate.field === relationId);
    if (typeof column?.label === 'string') return column.label;
  }
  const words = (localOf(relationId).split('_').at(-1) ?? relationId).trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * SDG-S3b: 'mine' through ONE to-one link (Stop -> Trip -> Driver). The view
 * stores the hop and the linked record's own list query; the person looking
 * must be allowed to read that list, or the view shows them nothing.
 * Eligibility is the canonical rule's (`mineThroughOptions`), so what is
 * admitted here compiles.
 */
function resolveMineThrough(
  authored: Json,
  query: Json,
  recordLabel: string,
  field: string,
  through: string,
): ViewFilter | string {
  const relations = list(authored, 'relations');
  const hop = relations.find((candidate) => candidate.relationId === through);
  const entityId = String((query.sourceEntity as Json).targetId);
  const target = list(authored, 'entities').find(
    (candidate) =>
      candidate.entityId === (hop?.targetEntity as Json | undefined)?.targetId,
  );
  if (
    !hop ||
    (hop.sourceEntity as Json).targetId !== entityId ||
    hop.cardinality !== 'manyToOne' ||
    !target
  )
    return `'Mine' through a link needs a link from ${recordLabel} to one other record. ${linkName(authored, through)} is not one.`;
  const targetLabel = String(target.label ?? 'linked record');
  const options = mineThroughOptions(authored, String(query.queryId)).filter(
    (option) => option.through === through,
  );
  const link = relations.find((candidate) => candidate.relationId === field);
  const workers = list(authored, 'entities').find(
    (candidate) =>
      candidate.entityId === (link?.targetEntity as Json | undefined)?.targetId,
  );
  if (
    !link ||
    (link.sourceEntity as Json).targetId !== target.entityId ||
    link.cardinality !== 'manyToOne' ||
    !workers?.accountLinkTarget
  )
    return `Only a link to your workers can mean 'mine'. ${targetLabel} has no such link named ${linkName(authored, field)}.`;
  const option = options.find((candidate) => candidate.field === field);
  if (!option)
    return `'Mine' through ${targetLabel} needs a link that is in use and a ${targetLabel} list everyone with access can read, in the same company as ${recordLabel}.`;
  return {
    field,
    value: CONTEXT_OPERAND_IDS.currentRecord,
    through: {
      relation: through,
      query: {
        kind: 'queryReference',
        schemaVersion: version,
        targetId: option.queryId,
      },
    },
  };
}

const BAD_FILTER =
  "A view can filter on a choice or on status, or on 'mine' through a worker link. Nothing else yet.";

/**
 * LIST-FILTERS: turn the patch's filter entries into the stored view's
 * `{field, value}` pairs. The reserved operand is written here and nowhere
 * else, so history and AI drafts hold only `viewer: 'linkedRecord'`. Every
 * refusal is a sentence the owner can act on, and nothing is saved on one.
 *
 * Eligible on any tenant list: a declared List filter value (as before), a
 * choice field option, a lifecycle status, and "mine" through a to-one link to
 * the entity that declares the account link (the workers). Eligibility is
 * judged on the field or relation, not on whether its column is shown.
 */
function resolveViewFilters(
  authored: Json,
  surface: Json,
  query: Json,
  declared: Json,
  entries: Extract<CustomizationPatch, { kind: 'saveListView' }>['filters'],
): { filters: ViewFilter[] } | { refusal: Outcome } {
  const bad = (message: string) => ({
    refusal: refusal('CUSTOMIZE_LIST_VIEW_INVALID', message),
  });
  if (entries.length > 3 || firstDuplicate(entries.map((entry) => entry.field)))
    return bad('Choose each filter field once, up to three.');
  if (entries.filter((entry) => 'viewer' in entry).length > 1)
    return bad("Choose one 'mine' filter for a view.");
  const entityId = String((query.sourceEntity as Json).targetId);
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === entityId,
  );
  const recordLabel = String(entity?.label ?? surface.label);
  const declaredFilters = declared.filters as {
    field: string;
    options: { value: string }[];
  }[];
  const machine = list(authored, 'stateMachines').find(
    (candidate) => (candidate.entity as Json).targetId === entityId,
  );
  const stateFieldId = machine
    ? `${namespaceOf(authored)}:derived_state_field.${String(machine.machineId).split(':')[1]}`
    : null;
  const choiceOf = (field: string) => {
    if (machine && field === stateFieldId)
      return {
        kind: 'status',
        label: 'Status',
        options: (machine.states as Json[]).map((state) => ({
          value: String(state.stateId),
          label: String(state.label),
        })),
      };
    const stored = list(authored, 'fields').find(
      (candidate) =>
        candidate.fieldId === field &&
        (candidate.entity as Json).targetId === entityId,
    );
    if (!stored) return undefined;
    const type = stored.fieldType as Json;
    return {
      kind: type.kind === 'enumFieldType' ? 'choice' : 'other',
      label: String(stored.label),
      options:
        type.kind === 'enumFieldType'
          ? (type.options as Json[]).map((option) => ({
              value: String(option.optionId),
              label: String(option.label),
            }))
          : [],
    };
  };
  const selections = query.selections as Json[];
  const out: ViewFilter[] = [];
  for (const entry of entries) {
    const { field } = entry;
    if ('viewer' in entry && entry.through !== undefined) {
      const resolved = resolveMineThrough(
        authored,
        query,
        recordLabel,
        field,
        entry.through,
      );
      if (typeof resolved === 'string') return bad(resolved);
      out.push(resolved);
      continue;
    }
    const relation = list(authored, 'relations').find(
      (candidate) => candidate.relationId === field,
    );
    const onThisList =
      choiceOf(field) !== undefined ||
      (relation !== undefined &&
        (relation.sourceEntity as Json).targetId === entityId);
    if ('viewer' in entry) {
      if (!relation || !onThisList)
        return bad(
          onThisList || choiceOf(field)
            ? "'Mine' needs a link to a worker. Add one first, then choose it here."
            : `${String(surface.label)} has no column for that field.`,
        );
      const target = list(authored, 'entities').find(
        (candidate) =>
          candidate.entityId === (relation.targetEntity as Json).targetId,
      );
      if (!target?.accountLinkTarget || relation.cardinality !== 'manyToOne')
        return bad(
          `Only a link to your workers can mean 'mine'. ${String(target?.label ?? 'That link')} is not one.`,
        );
      if (
        !(declared.columns as Json[]).some(
          (column) => column.field === field && column.relation === true,
        )
      )
        return bad(
          `${String(surface.label)} does not show that link. Show the link as a column first.`,
        );
      out.push({ field, value: CONTEXT_OPERAND_IDS.currentRecord });
      continue;
    }
    const { value } = entry;
    if (isViewerOperand(value))
      return bad(
        "Say 'mine' by choosing a worker link, not with a reserved value.",
      );
    const offered = declaredFilters.find((filter) => filter.field === field);
    if (offered) {
      if (!offered.options.some((option) => option.value === value))
        return bad(
          'Choose one declared filter value for each field you want to filter.',
        );
      out.push({ field, value });
      continue;
    }
    if (!onThisList)
      return bad(`${String(surface.label)} has no column for that field.`);
    const choice = choiceOf(field);
    if (!choice || choice.options.length === 0) return bad(BAD_FILTER);
    const match =
      choice.options.find((option) => option.value === value) ??
      choice.options.find(
        (option) => option.label.toLowerCase() === value.trim().toLowerCase(),
      );
    if (!match)
      return bad(
        `'${value}' is not ${choice.kind === 'status' ? 'a status' : `an option of ${choice.label}`} of ${recordLabel}. Choose one of: ${choice.options.map((option) => option.label).join(', ')}.`,
      );
    // The compared field must be one the list's query reads.
    if (
      !selections.some(
        (selection) => (selection.field as Json).targetId === field,
      )
    )
      selections.push({
        kind: 'querySelection',
        schemaVersion: version,
        selectionId: `${namespaceOf(authored)}:selection.custom_${localOf(String(query.queryId))}_${localOf(field)}`,
        field: {
          kind: 'fieldReference',
          schemaVersion: version,
          targetId: field,
        },
        orderKey: nextOrder(selections),
      });
    out.push({ field, value: match.value });
  }
  return { filters: out };
}
