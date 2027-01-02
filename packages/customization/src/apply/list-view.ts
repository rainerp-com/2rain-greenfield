/**
 * Customize patch application, list-view (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { mustBeGiven } from '../../../canonical-model/src/older-may-lack.js';
import { tellsProblem } from '../../../canonical-model/src/notice-source.js';
import { LIST_FILE_ROWS } from '../../../canonical-model/src/list-file.js';
import {
  fileActOf,
  layoutProblem,
} from '../../../canonical-model/src/file-layout.js';
import {
  CONTEXT_OPERAND_IDS,
  linkedListQueryId,
  type LinkedViewFilter,
  MAXIMUM_LINKED_FILTERS,
  bindCondition,
  comparedFieldIds,
  linkedReadsOf,
  listConditionProblem,
  listConditionValues,
  hasSource,
  SOURCE_LIST_COLUMNS,
  SURFACE_SLOTS,
  RUNNING_CHARGE_PAGE_LIMIT,
  ofTheDesign,
  type BoundCondition,
  type Condition,
  isViewerOperand,
} from '@north-star/canonical-model';
import type { CustomizationPatch, EngineWritten } from '../patch.js';
import { unsupported } from '../patch.js';
import { declareDefaultList, listColumn, listColumnId } from './editor.js';
import { sourceListSurfaceId } from './source-list-id.js';
import { ownRecordsGroup } from './own-records-group.js';
import {
  type Json,
  type Outcome,
  firstDuplicate,
  isTenantId,
  list,
  localOf,
  namespaceOf,
  nextOrder,
  push,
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
        .filter((f) => mustBeGiven(f))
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
  const source = hasSource(surface.list);
  const query = list(authored, 'queries').find(
    (candidate) => candidate.queryId === (surface.dataSource as Json).targetId,
  );
  const entityId = String(
    ((query?.sourceEntity as Json | undefined)?.targetId as string) ?? '',
  );
  const boundary = source ? null : tierBoundary(entityId);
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
  // SMART-LIST-1: what an engine declares, as it was written into the change.
  for (const column of patch.written?.columns ?? [])
    if (!byField.has(column.columnId))
      byField.set(
        column.columnId,
        writtenColumn({ ...column, title: undefined }, columns.length, !source),
      );
  for (const field of source ? [] : list(authored, 'fields')) {
    const id = String(field.fieldId);
    if (
      (field.entity as Json).targetId === entityId &&
      field.lifecycle !== 'retired' &&
      !byField.has(id)
    )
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
  if (
    ordered.some((column) => column.figure) &&
    (query!.legalEntityScope as Json | undefined)?.cardinality !== 'exactlyOne'
  )
    return refusal('CUSTOMIZE_LIST_VIEW_INVALID', ONE_COMPANY);
  if (
    (source || ordered.some((column) => column.figure)) &&
    ordered.length > SOURCE_LIST_COLUMNS
  )
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      `A list shows at most ${String(SOURCE_LIST_COLUMNS)} columns. Hide one first.`,
    );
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
  // SMALL-GAPS-271: a view that goes by a linked record needs its link's column.
  const linkedView = (declared.views as Json[]).find((view) =>
    ((view.linked as LinkedViewFilter[] | undefined) ?? []).some(
      ({ relation }) =>
        !(declared.columns as Json[]).some(
          (column) => column.field === relation,
        ),
    ),
  );
  if (linkedView)
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      `Keep the link column used by the "${String(linkedView.label)}" view.`,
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
  if (patch.written?.page !== undefined)
    declared.pageSize = Math.min(Number(declared.pageSize), patch.written.page);
  return null;
}

/** A column an engine declares, as the change that brings it holds it. */
const writtenColumn = (
  {
    columnId,
    label,
    title,
    sortable,
    format,
  }: Omit<WrittenColumn, 'title'> & { readonly title?: true | undefined },
  index: number,
  figure: boolean,
): Json => ({
  columnId,
  field: columnId,
  ...(figure && { figure: true }),
  label,
  orderKey: (index + 1) * 10,
  role: title ? 'title' : 'value',
  priority: index,
  sortable,
  ...(format && { format }),
});
type WrittenColumn = NonNullable<EngineWritten['columns']>[number];

/** Whether a query can say in which company a list of its own is. */
export const saysWhichCompany = (query: Json): boolean =>
  query.queryType === 'list' &&
  query.lifecycle !== 'retired' &&
  (query.legalEntityScope as Json | undefined)?.cardinality === 'exactlyOne';

/** The query of the page of a list over a source: it only says in which company
 * the page is. One that the source rests on; START-1: an engine that asks its own
 * rights for each row rests on none, and then any list of ours says it, and is
 * asked for nothing else. */
export function sourcePageQuery(
  source: {
    readonly parts: readonly {
      readonly rests: { readonly queryIds: readonly string[] };
    }[];
    /** ASK-PERSON-1: the lists by which such a page can say it. */
    readonly companyBy?: readonly string[];
  },
  queries: readonly Json[],
): string | undefined {
  const byId = new Map(queries.map((one) => [String(one.queryId), one]));
  const rests = [
    ...source.parts.flatMap((part) => part.rests.queryIds),
    ...(source.companyBy ?? []),
  ];
  return (
    rests.length
      ? rests
      : queries
          .filter(
            (one) =>
              one.queryType === 'list' &&
              one.lifecycle !== 'retired' &&
              !String(one.queryId).includes(':query.custom_'),
          )
          .map((one) => String(one.queryId))
          .sort()
  ).find((id) => {
    const query = byId.get(id);
    return query !== undefined && saysWhichCompany(query);
  });
}

/** What a view may add up. */
export const ADDS =
  'Add up only columns this view shows and that can be added up.';

/** A list of its own over a source: the ordinary List page, listed beside the
 * company's own record types. */
function sourceListPage(
  authored: Json,
  sourceId: string,
  name: string,
  written: EngineWritten,
  days: number | undefined,
): { readonly surface: Json } | { readonly refusal: Outcome } {
  const namespace = namespaceOf(authored);
  const surfaceId = sourceListSurfaceId(namespace, name);
  const surfaces = list(authored, 'surfaces');
  const prior = surfaces.find((one) => one.surfaceId === surfaceId);
  if (
    surfaces.some(
      (one) =>
        one.lifecycle !== 'retired' &&
        one.surfaceRole === 'list' &&
        (one === prior ||
          String(one.label).toLowerCase() === name.toLowerCase()),
    ) ||
    (prior && !hasSource(prior.list))
  )
    return {
      refusal: refusal(
        'CUSTOMIZE_DUPLICATE_LABEL',
        `There is already a list called “${name}”. Choose another name.`,
      ),
    };
  // The query only says in which company the page is.
  const query = list(authored, 'queries').find(
    (one) => one.queryId === written.query && saysWhichCompany(one),
  );
  const columns = written.columns ?? [];
  if (!query || columns.length === 0)
    return {
      refusal: refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        'Choose an existing list.',
      ),
    };
  const local = surfaceId.split(':surface.')[1]!;
  const surface: Json = {
    kind: 'surfaceDefinition',
    schemaVersion: version,
    archetype: 'list',
    surfaceId,
    surfaceRole: 'list',
    label: name,
    module: query.module,
    dataSource: {
      kind: 'queryReference',
      schemaVersion: version,
      targetId: query.queryId,
    },
    workspace: {
      membership: 'operational',
      entry: {
        companyQueryId: `${namespace}:query.legal_entity_list`,
        companyNameFieldId: `${namespace}:field.legal_entity_name`,
        companyStateFieldId: `${namespace}:field.legal_entity_status`,
        activeStateId: `${namespace}:option.legal_entity_status_active`,
        policy: 'authorizedSingleOrPreference',
        authorizationQueryId: query.queryId,
      },
      ...((query.module as Json).targetId !== ownRecordsGroup(authored) && {
        navigationModuleId: ownRecordsGroup(authored),
      }),
    },
    slots: SURFACE_SLOTS.list.map((slot, index) => ({
      kind: 'surfaceSlot',
      schemaVersion: version,
      slot,
      slotId: `${namespace}:slot.${local}_${slot.replaceAll(/[A-Z]/gu, (letter) => `_${letter.toLowerCase()}`)}`,
      orderKey: (index + 1) * 10,
      content: {
        kind: 'opaqueSurfaceContentReference',
        schemaVersion: version,
        targetId: `${namespace}:capability.standard_surface_content`,
      },
    })),
    statusRoles: [],
    list: {
      kind: 'surfaceList',
      schemaVersion: version,
      source: { sourceId, ...(days !== undefined && { days }) },
      pageSize: 50,
      columns: columns.map((column, index) =>
        writtenColumn(column, index, false),
      ),
      defaultSort: [],
      filters: [],
      views: [],
      export: { format: 'csv' },
    },
  };
  if (prior) surfaces[surfaces.indexOf(prior)] = surface;
  else push(authored, 'surfaces', surface);
  return { surface };
}

const NUMBERS: ReadonlySet<unknown> = new Set([
  'exactDecimalFieldType',
  'integerFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);
/** PAY-FILE-1: why the file of this view cannot be written as it asks. */
function fileProblem(
  authored: Json,
  patch: Extract<CustomizationPatch, { kind: 'saveListView' }>,
  shown: readonly string[],
  columns: ReadonlyMap<string, Json>,
  of: { readonly overSource: boolean; readonly entityId: string },
): string | null {
  if (!patch.fileLayout && !patch.fileOnce) return null;
  if (!patch.fileDates)
    return 'Say how the file writes a day; without it the view is no file.';
  if (patch.fileOnce && of.overSource)
    return 'Only records can be kept to one file. The rows of this list are worked out anew each time, so its files are not kept.';
  if (patch.fileOnce && !fileActOf(authored, of.entityId))
    return 'Nobody can change or post these records, so nobody could make a file of them that is kept.';
  if (!patch.fileLayout) return null;
  const kinds = new Map(
    list(authored, 'fields').map((field) => [
      field.fieldId,
      (field.fieldType as Json | undefined)?.kind,
    ]),
  );
  return layoutProblem(
    patch.fileLayout,
    shown.map((id) => {
      const column = columns.get(id);
      return {
        columnId: id,
        label: String(column?.label ?? id),
        // What an engine works out says itself what it is, when it is written.
        number:
          of.overSource ||
          column?.figure === true ||
          NUMBERS.has(kinds.get(column?.field)),
      };
    }),
    patch.fileOnce === true,
  );
}

function viewIsUnfiltered(view: Json): boolean {
  return (
    !(view.filters as unknown[]).length &&
    !view.conditions &&
    !(view.linked as unknown[] | undefined)?.length &&
    !view.before &&
    !view.file
  );
}

/** Keep the ordinary way to all records when a chosen unfiltered tab
 * is removed or narrowed and only filtered tabs are left. Older implicit
 * All tabs never enter the edit/remove path. */
function restoreAllView(views: Json[], viewId: string, former: Json): void {
  if (
    !views.length ||
    !viewIsUnfiltered(former) ||
    views.some(viewIsUnfiltered) ||
    views.some(
      (view) =>
        view.viewId === viewId || String(view.label).toLowerCase() === 'all',
    )
  )
    return;
  const keys = new Set(views.map((view) => Number(view.orderKey)));
  const prior = Number(former.orderKey);
  const least = Math.min(...keys);
  const orderKey = !keys.has(prior)
    ? prior
    : least > 0
      ? least - 1
      : nextOrder(views);
  views.push({ viewId, label: 'All', orderKey, filters: [] });
}

export function saveListView(
  authored: Json,
  patch: Extract<CustomizationPatch, { kind: 'saveListView' }>,
): Outcome | null {
  const { written = {} } = patch;
  const name = patch.listLabel?.trim();
  const from = patch.surface.includes(':source.');
  if (from && (patch.view || patch.off))
    return refusal('CUSTOMIZE_TARGET_NOT_FOUND', 'Choose an existing list.');
  const made = from
    ? sourceListPage(
        authored,
        patch.surface,
        name ?? patch.label,
        written,
        patch.days ?? written.days,
      )
    : null;
  if (made && 'refusal' in made) return made.refusal;
  const surface =
    made?.surface ??
    list(authored, 'surfaces').find(
      (candidate) =>
        candidate.surfaceId === patch.surface &&
        candidate.surfaceRole === 'list' &&
        candidate.lifecycle !== 'retired',
    );
  if (!surface)
    return refusal('CUSTOMIZE_TARGET_NOT_FOUND', 'Choose an existing list.');
  const overSource = hasSource(surface.list);
  if (name && !overSource)
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      'This list has the name of its record type.',
    );
  if (patch.days !== undefined && !made) {
    if (!overSource || !name)
      return refusal(
        'CUSTOMIZE_LIST_VIEW_INVALID',
        'How far back it goes is said of a list whose rows an engine gives, together with its name.',
      );
    const declared = surface.list as { source: Json };
    declared.source = { ...declared.source, days: patch.days };
  }
  if (name && !made) {
    if (
      list(authored, 'surfaces').some(
        (one) =>
          one !== surface &&
          one.lifecycle !== 'retired' &&
          one.surfaceRole === 'list' &&
          String(one.label).toLowerCase() === name.toLowerCase(),
      )
    )
      return refusal(
        'CUSTOMIZE_DUPLICATE_LABEL',
        `There is already a list called “${name}”. Choose another name.`,
      );
    surface.label = name;
  }

  const query = list(authored, 'queries').find(
    (candidate) => candidate.queryId === (surface.dataSource as Json).targetId,
  );
  const boundary = overSource
    ? null
    : tierBoundary(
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
  const local = localOf(String(surface.surfaceId));
  const changed = patch.view
    ? views.find((view) => view.viewId === patch.view && view.layout)
    : undefined;
  if ((patch.view || patch.off) && !changed)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose a saved view of this list.',
    );
  if (patch.off) {
    views.splice(views.indexOf(changed!), 1);
    if (overSource && views.length === 0) {
      // Its last view keeps the list whole for the history of the design.
      views.push(changed!);
      surface.lifecycle = 'retired';
    } else if (!overSource && views.length === 0) {
      // The first explicit unfiltered view can be taken off as any other.
      // A later first saved view must install, not duplicate, this slot.
      surface.slots = (surface.slots as Json[]).filter(
        (slot) => slot.slot !== 'savedViews',
      );
    } else if (!overSource) {
      restoreAllView(views, `${namespace}:list_view.${local}_all`, changed!);
    }
    return null;
  }
  const charge = patch.chargeSoFar
    ? runningChargeColumn(authored, declared, query!)
    : undefined;
  if (charge && 'refusal' in charge) return charge.refusal;
  const viewId = `${namespace}:list_view.custom_${local}_${slug(patch.label)}`;
  // A new list can explicitly choose its unfiltered first view and columns.
  // Before, the implicit All had no editable layout. Older valid patches
  // (the first named filtered view) still produce the very same implicit All.
  const firstAll =
    !overSource &&
    views.length === 0 &&
    patch.label.toLowerCase() === 'all' &&
    patch.filters.length === 0 &&
    !patch.conditions &&
    !patch.fileDates &&
    !patch.tells;
  if (
    views.some(
      (view) =>
        view !== changed &&
        (view.viewId === viewId ||
          String(view.label).toLowerCase() === patch.label.toLowerCase()),
    ) ||
    (!overSource &&
      views.length === 0 &&
      patch.label.toLowerCase() === 'all' &&
      !firstAll)
  )
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'This list already has a view with that name.',
    );
  if (!changed && views.filter((view) => view.layout).length >= 8)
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
  // SMART-LIST-1: a view shows a figure an engine declares of these records;
  // the list then has it as one more column.
  const figures = from
    ? []
    : (written.columns ?? []).filter(({ columnId }) => !columns.has(columnId));
  if (
    figures.length &&
    (query!.legalEntityScope as Json | undefined)?.cardinality !== 'exactlyOne'
  )
    return refusal('CUSTOMIZE_LIST_VIEW_INVALID', ONE_COMPANY);
  if (figures.length && columns.size + figures.length > SOURCE_LIST_COLUMNS)
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      `This list already has ${String(columns.size)} columns, and it shows at most ${String(SOURCE_LIST_COLUMNS)}. Hide one first.`,
    );
  const last = Math.max(
    0,
    ...(declared.columns as Json[]).map((one) => Number(one.orderKey)),
  );
  const added = figures.map((figure, index): Json => ({
    ...writtenColumn(figure, columns.size + index, true),
    role: 'value',
    orderKey: last + (index + 1) * 10,
  }));
  for (const column of added) columns.set(String(column.columnId), column);
  // The charge column follows the chosen ones, unless they already name it.
  const shown =
    charge && !patch.columns.includes(String(charge.column.columnId))
      ? [...patch.columns, String(charge.column.columnId)]
      : patch.columns;
  if (charge) {
    if (!columns.has(String(charge.column.columnId))) {
      if (columns.size >= 16)
        return refusal(
          'CUSTOMIZE_LIST_VIEW_INVALID',
          'This list already has sixteen columns; the charge so far needs one more.',
        );
      columns.set(String(charge.column.columnId), charge.column);
    }
    if (shown.length > 16)
      return refusal(
        'CUSTOMIZE_LIST_VIEW_INVALID',
        'Choose at most fifteen columns besides the charge so far.',
      );
  }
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
  const { filters, linked } = resolved;
  const compared = patch.conditions
    ? boundConditions(
        authored,
        query!,
        surface,
        patch.conditions,
        written.currencies ?? [],
      )
    : null;
  if (compared && 'refusal' in compared) return compared.refusal;

  const wrongFile = fileProblem(authored, patch, shown, columns, {
    overSource,
    entityId: String((query?.sourceEntity as Json | undefined)?.targetId ?? ''),
  });
  if (wrongFile) return refusal('CUSTOMIZE_LIST_VIEW_INVALID', wrongFile);
  // BILL-CONTROL-1: only that view is downloaded; the list reads that many.
  if (patch.fileDates && !overSource)
    query!.exportMaximumResultCount ??= LIST_FILE_ROWS;
  // Whether a column can be added up was judged when the change was drafted.
  if (
    patch.totals &&
    (firstDuplicate(patch.totals) ||
      patch.totals.some(
        (id) => !shown.includes(id) || !(overSource || columns.get(id)?.figure),
      ))
  )
    return refusal('CUSTOMIZE_LIST_VIEW_INVALID', ADDS);

  // Without a condition there is nothing a list over a source starts with.
  if (views.length === 0 && !overSource) {
    if (!firstAll)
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
  (declared.columns as Json[]).push(...added);
  // Where a figure costs a read for each row, a page stays small.
  if (figures.length && written.page !== undefined)
    declared.pageSize = Math.min(Number(declared.pageSize), written.page);
  if (
    charge &&
    !(declared.columns as Json[]).some(
      (column) => column.columnId === charge.column.columnId,
    )
  ) {
    (declared.columns as Json[]).push(charge.column);
    // A quote is read per row shown: the page stays within the read's cap.
    declared.pageSize = Math.min(
      Number(declared.pageSize),
      RUNNING_CHARGE_PAGE_LIMIT,
    );
  }
  const view = {
    viewId: changed?.viewId ?? viewId,
    label: patch.label,
    orderKey: changed?.orderKey ?? nextOrder(views),
    filters,
    ...(linked.length && { linked }),
    ...(compared && { conditions: compared.conditions }),
    ...(patch.totals && { totals: patch.totals }),
    ...(patch.tells !== undefined && { tells: patch.tells }),
    ...(patch.fileDates && {
      file: {
        dates: patch.fileDates,
        ...(patch.fileLayout && { layout: patch.fileLayout }),
        ...(patch.fileOnce && { once: patch.fileOnce }),
      },
    }),
    layout: { columns: shown, sort },
  };
  const telling = tellsProblem(view as never, overSource);
  if (telling) return refusal('CUSTOMIZE_LIST_VIEW_INVALID', telling);
  if (
    !overSource &&
    changed &&
    viewIsUnfiltered(changed) &&
    patch.label.toLowerCase() === 'all' &&
    !viewIsUnfiltered(view)
  )
    return refusal(
      'CUSTOMIZE_LIST_VIEW_INVALID',
      'The All view keeps all records. Give a filtered view another name.',
    );
  if (changed) {
    views[views.indexOf(changed)] = view;
    if (!overSource)
      restoreAllView(views, `${namespace}:list_view.${local}_all`, changed);
  } else views.push(view);
  return null;
}

/**
 * SMART-LIST-1: the view's comparisons as they are stored, and what they read
 * among what the list's query reads. Every refusal is a sentence. What goes by a
 * value of an engine was judged when the change was drafted.
 */
function boundConditions(
  authored: Json,
  query: Json,
  surface: Json,
  where: Condition,
  written: NonNullable<EngineWritten['currencies']>,
): { conditions: BoundCondition } | { refusal: Outcome } {
  const entityId = String((query.sourceEntity as Json).targetId);
  const overSource = hasSource(surface.list);
  const values = overSource
    ? []
    : listConditionValues(
        authored as unknown as Parameters<typeof listConditionValues>[0],
        entityId,
        (surface.list as { columns: never }).columns,
        undefined,
        // Of a record type the owner may change, its list can be made to read
        // it.
        (linked) => tierBoundary(linked) === null,
      );
  const bound = bindCondition(where, values);
  const currencies = [...(bound.currencies ?? []), ...written];
  const conditions = {
    ...bound,
    ...(currencies.length && { currencies }),
  } as BoundCondition;
  const own = ofTheDesign(conditions);
  const problem =
    own &&
    listConditionProblem(values, own, {
      rowLabel: String(
        (overSource
          ? undefined
          : list(authored, 'entities').find((e) => e.entityId === entityId)
              ?.label) ?? surface.label,
      ),
      ofCompany: query.legalEntityScope !== undefined,
    });
  if (problem)
    return { refusal: refusal('CUSTOMIZE_LIST_VIEW_INVALID', problem) };
  for (const field of comparedFieldIds(conditions))
    readByList(authored, query, field);
  for (const { queryId, fieldId } of linkedReadsOf(conditions))
    readByList(
      authored,
      list(authored, 'queries').find((one) => one.queryId === queryId)!,
      fieldId,
    );
  return { conditions };
}

/** Adds a field to what a list's query reads, once. */
function readByList(authored: Json, query: Json, field: string): void {
  const selections = query.selections as Json[];
  if (selections.some((s) => (s.field as Json).targetId === field)) return;
  selections.push({
    kind: 'querySelection',
    schemaVersion: version,
    selectionId: `${namespaceOf(authored)}:selection.custom_${localOf(String(query.queryId))}_${localOf(field)}`,
    field: { kind: 'fieldReference', schemaVersion: version, targetId: field },
    orderKey: nextOrder(selections),
  });
}

const ONE_COMPANY =
  'A figure is worked out in one company, and these records are not kept for each company.';

/** The label every charge so far column carries (BILLING-BINDINGS Q7). */
const RUNNING_CHARGE_LABEL = 'Charge so far (before tax)';

/**
 * RUNNING-CHARGE-2: the price rules one Generate drafts for a record type, by
 * plan ID; empty when nothing bills it onto an invoice. The column names the
 * first rule's quote and reads them all, so a rule added later counts too.
 */
function draftingQuotes(authored: Json, entityId: string): string[] {
  const queries = list(authored, 'queries');
  // A package with no price rule has no `billingPlans` key at all.
  return ((authored.billingPlans as Json[] | undefined) ?? [])
    .filter((plan) => (plan.bindings as Json | undefined)?.drafts)
    .map((plan) => ({
      id: String(plan.id),
      quote: String((plan.bindings as Json).quoteQueryId),
    }))
    .filter(({ quote }) =>
      queries.some(
        (q) =>
          q.queryId === quote && (q.sourceEntity as Json).targetId === entityId,
      ),
    )
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map(({ quote }) => quote);
}

/** The List column that shows the charge so far per row: the one already
 * declared, or a new one. Refused in the owner's words when nothing bills
 * this list's record type. */
function runningChargeColumn(
  authored: Json,
  declared: Json,
  query: Json,
): { column: Json } | { refusal: Outcome } {
  const entityId = String((query.sourceEntity as Json).targetId);
  const quotes = draftingQuotes(authored, entityId);
  const quoteQueryId = quotes[0];
  const quote = list(authored, 'queries').find(
    (candidate) => candidate.queryId === quoteQueryId,
  );
  const explanation = (
    (quote?.readModel as Json | undefined)?.resultFields as Json | undefined
  )?.explanation;
  if (typeof explanation !== 'string')
    return {
      refusal: refusal(
        'CUSTOMIZE_LIST_VIEW_INVALID',
        "Nothing bills this list's record type yet. Add a price rule that drafts onto an invoice first.",
      ),
    };
  const existing = (declared.columns as Json[]).find((column) =>
    quotes.includes(
      ((column.charge as Json | undefined)?.query as Json | undefined)
        ?.targetId as string,
    ),
  );
  if (existing) return { column: existing };
  const columns = declared.columns as Json[];
  return {
    column: {
      columnId: listColumnId(
        namespaceOf(authored),
        localOf(entityId),
        quoteQueryId!,
      ),
      label: RUNNING_CHARGE_LABEL,
      orderKey: nextOrder(columns),
      field: explanation,
      role: 'value',
      priority: columns.length,
      sortable: false,
      format: 'money',
      charge: {
        query: {
          kind: 'queryReference',
          schemaVersion: version,
          targetId: quoteQueryId,
        },
      },
    },
  };
}

/** A stage or choice of a linked record that a view can go by. */
export interface LinkedViewChoice {
  readonly link: string;
  readonly linkLabel: string;
  readonly field: string;
  readonly label: string;
  readonly options: readonly { value: string; label: string }[];
}

/**
 * SMALL-GAPS-271: what the links a List shows can be asked: the stage and the
 * choices of the record each one names. Of a record type an owner may not
 * change, only what its own list reads already.
 */
export function linkedViewChoices(
  authored: Json,
  entityId: string,
  columns: readonly Json[],
): LinkedViewChoice[] {
  return columns.flatMap((column) => {
    const relation = list(authored, 'relations').find(
      (candidate) => candidate.relationId === column.field,
    );
    const queryId = linkedListQueryId(
      columns as unknown as Parameters<typeof linkedListQueryId>[0],
      String(column.field),
    );
    if (
      !relation ||
      queryId === null ||
      relation.cardinality !== 'manyToOne' ||
      (relation.sourceEntity as Json).targetId !== entityId
    )
      return [];
    const target = String((relation.targetEntity as Json).targetId);
    const query = list(authored, 'queries').find((q) => q.queryId === queryId);
    const read = new Set(
      ((query?.selections ?? []) as Json[]).map(
        (selection) => (selection.field as Json).targetId,
      ),
    );
    const machine = list(authored, 'stateMachines').find(
      (candidate) => (candidate.entity as Json).targetId === target,
    );
    const stage = machine
      ? `${namespaceOf(authored)}:derived_state_field.${String(machine.machineId).split(':')[1]}`
      : null;
    const own = { link: String(column.field), linkLabel: String(column.label) };
    return [
      ...(machine && stage
        ? [
            {
              ...own,
              field: stage,
              label: 'Status',
              options: (machine.states as Json[]).map((state) => ({
                value: String(state.stateId),
                label: String(state.label),
              })),
            },
          ]
        : []),
      ...list(authored, 'fields').flatMap((field) => {
        const type = field.fieldType as Json;
        return (field.entity as Json).targetId === target &&
          field.fieldId !== stage &&
          field.lifecycle !== 'retired' &&
          type.kind === 'enumFieldType'
          ? [
              {
                ...own,
                field: String(field.fieldId),
                label: String(field.label),
                options: (type.options as Json[]).map((option) => ({
                  value: String(option.optionId),
                  label: String(option.label),
                })),
              },
            ]
          : [];
      }),
    ].filter(({ field }) => read.has(field) || tierBoundary(target) === null);
  });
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
):
  | {
      filters: { field: string; value: string }[];
      linked: LinkedViewFilter[];
    }
  | { refusal: Outcome } {
  const bad = (message: string) => ({
    refusal: refusal('CUSTOMIZE_LIST_VIEW_INVALID', message),
  });
  if (
    entries.length > 3 ||
    firstDuplicate(
      entries.map((entry) =>
        'link' in entry ? `${entry.link} ${entry.field}` : entry.field,
      ),
    )
  )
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
  const out: { field: string; value: string }[] = [];
  const linked: LinkedViewFilter[] = [];
  for (const entry of entries) {
    const { field } = entry;
    if ('link' in entry) {
      const found = linkedViewFilter(
        authored,
        entityId,
        declared.columns as Json[],
        recordLabel,
        entry,
      );
      if ('problem' in found) return bad(found.problem);
      linked.push(found.linked);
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
    readByList(authored, query, field);
    out.push({ field, value: match.value });
  }
  if (linked.length > MAXIMUM_LINKED_FILTERS)
    return bad(
      `A view goes by at most ${String(MAXIMUM_LINKED_FILTERS)} stages or choices of linked records.`,
    );
  return { filters: out, linked };
}

/** One condition on a linked record, with its values by ID or by label. */
function linkedViewFilter(
  authored: Json,
  entityId: string,
  columns: readonly Json[],
  recordLabel: string,
  entry: {
    readonly link: string;
    readonly field: string;
    readonly values: readonly string[];
    readonly except?: true | undefined;
  },
): { readonly linked: LinkedViewFilter } | { readonly problem: string } {
  const choices = linkedViewChoices(authored, entityId, columns);
  const ofLink = choices.filter(({ link }) => link === entry.link);
  if (!ofLink.length)
    return {
      problem: `${recordLabel} shows no such link, or the record it names has neither a stage nor a choice to go by. Show the link as a column first.`,
    };
  const choice = ofLink.find(({ field }) => field === entry.field);
  const names = (all: readonly { readonly label: string }[]) =>
    all.map(({ label }) => label).join(', ');
  if (!choice)
    return {
      problem: `Choose what the view goes by on ${ofLink[0]!.linkLabel}: ${names(ofLink)}.`,
    };
  const values: string[] = [];
  for (const value of entry.values) {
    const option =
      choice.options.find((o) => o.value === value) ??
      choice.options.find(
        (o) => o.label.toLowerCase() === value.trim().toLowerCase(),
      );
    if (!option)
      return {
        problem: `'${value}' is not a ${choice.label} of ${choice.linkLabel}. Choose from: ${names(choice.options)}.`,
      };
    if (!values.includes(option.value)) values.push(option.value);
  }
  if (values.length === choice.options.length)
    return {
      problem: `Every ${choice.label} of ${choice.linkLabel} is chosen, so nothing would be told apart. Leave one out.`,
    };
  // The compared value must be one the linked record's own list reads.
  const query = list(authored, 'queries').find(
    (candidate) =>
      candidate.queryId ===
      linkedListQueryId(
        columns as unknown as Parameters<typeof linkedListQueryId>[0],
        entry.link,
      ),
  )!;
  readByList(authored, query, entry.field);
  return {
    linked: {
      relation: entry.link,
      field: entry.field,
      values,
      ...(entry.except && { except: true as const }),
    },
  };
}
