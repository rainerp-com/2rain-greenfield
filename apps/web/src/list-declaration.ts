import { reachWords } from '../../../packages/canonical-model/src/source-list.js';
import { moneyText } from '../../../packages/canonical-model/src/money-text.js';
import type { FileCell } from '../../../packages/runtime/src/excel-file.js';
import { fileDay } from '../../../packages/canonical-model/src/list-file.js';
import { comparedFigures } from '../../../packages/canonical-model/src/figure-columns.js';
import {
  isViewerBoundView,
  isViewerOperand,
  linkedListQueryId,
  linkedReadsOf,
  SavedAddressSchema,
} from '@north-star/canonical-model';
import type {
  SurfaceList,
  SurfaceListRowAction,
} from '../../../packages/canonical-model/src/index.js';
import type * as RuntimeViewContract from '@north-star/runtime/request-runtime-view';
import {
  evaluableTones,
  presentRow,
  type EvaluableTone,
} from '../../../packages/canonical-model/src/surface-presentation.js';
import {
  workedOutWords,
  type WorkedOutMark,
} from '../../../packages/canonical-model/src/company-code.js';
import type { CompiledPresentation } from '../../../packages/canonical-model/src/schemas.js';
import {
  encodeSharedListCursor,
  SHARED_LIST_QUERY_VERSION,
  type SharedListLinkedFilter,
  type SharedListQueryRequest,
  type SharedListTreeScope,
  type SharedListViewCount,
  type SharedListViewerFilter,
  type SharedListCoverage,
} from '../../../packages/runtime/src/list-behavior/index.js';
import {
  SemanticQueryPolicyDeniedError,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { figuresArgument } from '../../../packages/runtime/src/list-figures-argument.js';
import {
  linkedField,
  linkedRead,
  NAME_NOT_SHOWN,
  NOT_ALL_SHOWN,
} from './withheld-names.js';

export { figuresArgument };

/**
 * A declared List (canonical `surface.list`) read from the request URL. The
 * declaration is the only authority for what may be asked: a view, filter
 * value or sort the declaration does not offer falls back to the declared
 * default, and everything chosen becomes query-gateway arguments that are
 * re-authorized on every request. Nothing is filtered, sorted or counted in
 * the browser or over a fetched page.
 */
export interface DeclaredListState {
  /** SCREENS-UPGRADE-1: the column the rows are grouped by, sorted first. */
  readonly group?: string | undefined;
  /** The columns this person chose to see; absent, the List's own. */
  readonly shown?: readonly string[] | undefined;
  /** Values are typed into: `on`, or the one row that is open. */
  readonly typing?: string | undefined;
  readonly filterValues: Readonly<Record<string, string>>;
  /** PAGES-1: only rows with this value in a column the list shows. */
  readonly holds?: readonly HeldValue[] | undefined;
  readonly referenceScope?: SharedListQueryRequest['referenceScope'];
  /** RECORD-TREE-3: only what stands under one record of a tree. */
  readonly treeScope?: SharedListTreeScope | undefined;
  readonly includeArchived: boolean;
  readonly page: number;
  readonly search: string;
  /** BILL-CONTROL-1: only these records, such as what one press made. */
  readonly only?: readonly string[] | undefined;
  /** MARK-SENT-1: only issued documents nobody marked as sent. */
  readonly sort: readonly {
    readonly columnId: string;
    readonly direction: 'ascending' | 'descending';
  }[];
  readonly sortIsExplicit: boolean;
  readonly viewId: string | null;
}

export type DeclaredListColumn = SurfaceList['columns'][number];
interface HeldValue {
  readonly field: DeclaredListColumn['field'];
  readonly value: string;
}
/** `is=<field>~<value>`: a stage or choice a column of the list has. A field
 * the list does not show this person narrows nothing and says nothing. */
export const HOLDS = 'is';
const MOST_HELD = 4;
export const heldValue = (one: {
  readonly field: string;
  readonly value: string;
}) => `${one.field}~${one.value}`;
export function readHeld(
  columns: readonly DeclaredListColumn[],
  given: readonly string[],
): readonly HeldValue[] {
  const held = new Map<string, HeldValue>();
  for (const one of given) {
    const [field = '', value = ''] = one.split('~');
    const column = columns.find(
      (candidate) =>
        candidate.field === field &&
        !candidate.relation &&
        !candidate.reference &&
        !candidate.figure,
    );
    if (
      column &&
      held.size < MOST_HELD &&
      /^[\w.-]{1,120}:[\w.-]{1,120}$/u.test(value)
    )
      held.set(field, { field: column.field, value });
  }
  return Object.freeze([...held.values()]);
}

export function orderedColumns(
  list: SurfaceList,
  viewId: string | null = null,
): readonly DeclaredListColumn[] {
  const layout = list.views.find((view) => view.viewId === viewId)?.layout;
  if (layout) {
    const byId = new Map(
      list.columns.map((column) => [column.columnId, column]),
    );
    return layout.columns.map((id, priority) => ({
      ...byId.get(id)!,
      priority,
    }));
  }
  return [...list.columns].sort(
    (left, right) =>
      left.orderKey - right.orderKey ||
      left.columnId.localeCompare(right.columnId),
  );
}

/** What a List may be grouped by: a sortable value that repeats. */
export function groupableColumns(
  columns: readonly DeclaredListColumn[],
): readonly DeclaredListColumn[] {
  return columns.filter(
    (column) =>
      column.sortable &&
      column.role !== 'title' &&
      column.format !== 'money' &&
      column.format !== 'date' &&
      !column.total,
  );
}

/** The state's order as the server reads it: the groups, then the rows. */
function groupedSort(state: DeclaredListState): DeclaredListState['sort'] {
  if (!state.group) return state.sort;
  const own = state.sort.find((sort) => sort.columnId === state.group);
  return [
    { columnId: state.group, direction: own?.direction ?? 'ascending' },
    ...state.sort.filter((sort) => sort !== own),
  ].slice(0, 3);
}

export function orderedViews(list: SurfaceList): SurfaceList['views'] {
  return [...list.views].sort(
    (left, right) =>
      left.orderKey - right.orderKey || left.viewId.localeCompare(right.viewId),
  );
}

export function orderedFilters(list: SurfaceList): SurfaceList['filters'] {
  return [...list.filters].sort(
    (left, right) =>
      left.orderKey - right.orderKey ||
      left.filterId.localeCompare(right.filterId),
  );
}

export function readDeclaredListState(
  list: SurfaceList,
  url: URL,
): DeclaredListState {
  const views = orderedViews(list);
  const requestedView = url.searchParams.get('view');
  // A list with only filtered tabs can still link to its unfiltered rows.
  // Declared view IDs are namespaced, so "all" cannot name a saved view.
  const view =
    requestedView === 'all'
      ? undefined
      : (views.find((view) => view.viewId === requestedView) ?? views[0]);
  const viewId = requestedView === 'all' ? 'all' : (view?.viewId ?? null);
  const filterValues = Object.fromEntries(
    orderedFilters(list).flatMap((filter) => {
      const value = url.searchParams.get(filter.filterId);
      return filter.options.some((option) => option.value === value)
        ? [[filter.filterId, value as string]]
        : [];
    }),
  );
  const requestedSort = orderedColumns(list, viewId).find(
    (column) =>
      column.sortable && column.columnId === url.searchParams.get('sort'),
  );
  const page = Number(url.searchParams.get('page') ?? '1');
  const columns = orderedColumns(list, viewId);
  const group = groupableColumns(columns).find(
    (column) => column.columnId === url.searchParams.get('group'),
  )?.columnId;
  const chosen = new Set(url.searchParams.getAll('column'));
  const shown = columns
    .filter((column) => column.role === 'title' || chosen.has(column.columnId))
    .map((column) => column.columnId);
  const typing = url.searchParams.get('typing');
  const relationId = url.searchParams.get('link');
  const recordId = url.searchParams.get('linkedRecord');
  const referenceScope =
    relationId &&
    recordId &&
    /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/iu.test(recordId) &&
    list.columns.some(
      (column) => column.relation && column.field === relationId,
    )
      ? { relationId, recordId }
      : undefined;
  const treeScope = list.source ? undefined : treeScopeOf(url);
  // Rows of an engine are no records of the list; there it narrows nothing.
  const only = list.source ? [] : onlyRecords(url.searchParams);
  const holds = list.source
    ? []
    : readHeld(list.columns, url.searchParams.getAll(HOLDS));
  return Object.freeze({
    ...(only.length ? { only } : {}),
    filterValues: Object.freeze(filterValues),
    ...(holds.length ? { holds } : {}),
    ...(group ? { group } : {}),
    // An explicit all-columns choice is still a choice, as is title only.
    // Reset (no valid column parameter) returns to the authored view.
    ...(columns.some((column) => chosen.has(column.columnId))
      ? { shown: Object.freeze(shown) }
      : {}),
    ...(typing &&
    /^(?:on|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/iu.test(typing)
      ? { typing }
      : {}),
    ...(referenceScope ? { referenceScope } : {}),
    ...(treeScope ? { treeScope } : {}),
    includeArchived: url.searchParams.get('archived') === 'yes',
    page:
      Number.isSafeInteger(page) && page >= 1 && page <= 1_000_000 ? page : 1,
    search: url.searchParams.get('q') ?? '',
    sort: Object.freeze(
      requestedSort
        ? [
            {
              columnId: requestedSort.columnId,
              direction:
                url.searchParams.get('dir') === 'desc'
                  ? ('descending' as const)
                  : ('ascending' as const),
            },
          ]
        : (view?.layout?.sort ?? list.defaultSort).map((sort) => ({ ...sort })),
    ),
    sortIsExplicit: requestedSort !== undefined,
    viewId,
  });
}

const TREE_SCOPE = {
  treeId: 'tree',
  queryId: 'treeOf',
  recordId: 'treeRecord',
  relationId: 'treeBy',
} as const;
/** RECORD-TREE-3: the address of a list that is kept to what stands under one
 * record of a tree. Who may read what is asked where the list is read. */
export const treeScopeParameters = (
  scope: SharedListTreeScope,
): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(TREE_SCOPE).flatMap(([key, name]) => {
      const value = scope[key as keyof typeof TREE_SCOPE];
      return value === undefined ? [] : [[name, value]];
    }),
  );
/** An address that says a tree and no record is kept to nothing: it never
 * shows every record as if they stood there. */
function treeScopeOf({ searchParams }: URL): SharedListTreeScope | undefined {
  const treeId = searchParams.get(TREE_SCOPE.treeId);
  if (!treeId) return undefined;
  const recordId = searchParams.get(TREE_SCOPE.recordId) ?? '';
  const relationId = searchParams.get(TREE_SCOPE.relationId);
  return {
    treeId,
    queryId: searchParams.get(TREE_SCOPE.queryId) ?? '',
    recordId: RECORD_ID.test(recordId) ? recordId : NO_RECORD,
    ...(relationId && { relationId }),
  };
}

/** The URL parameters that reproduce a state, for links and the filter form. */
/** BILL-CONTROL-1: the records an address keeps the list to, or the ticked
 * ones of its own form: a hundred at most, as the query takes them. */
export const ONLY_RECORDS = 'only';
export const ONLY_TICKED = 'onlyTicked';
const RECORD_ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/u;
/** No record has it: a list kept to nothing shows nothing, never everything. */
export const NO_RECORD = '00000000-0000-0000-0000-000000000000';

/** A list that is kept to named records shows each of them, whatever its view
 * keeps out: its columns and its order stay, and no payment of a press is left
 * out of its file because the view shows another stage. Rights are not asked
 * here and stay as they are. */
export const viewOf = (
  list: SurfaceList,
  state: Pick<DeclaredListState, 'only'>,
  viewId: string | null,
): SurfaceList['views'][number] | undefined => {
  const view = list.views.find((one) => one.viewId === viewId);
  if (!view || !state.only?.length) return view;
  const {
    linked: _linked,
    conditions: _conditions,
    open: _open,
    supply: _supply,
    before: _before,
    band: _band,
    ...kept
  } = view;
  void [_linked, _conditions, _open, _supply, _before, _band];
  return { ...kept, filters: [] };
};

function onlyRecords(parameters: URLSearchParams): readonly string[] {
  if (!parameters.has(ONLY_TICKED) && !parameters.has(ONLY_RECORDS)) return [];
  const named = parameters.has(ONLY_TICKED)
    ? [
        ...parameters.getAll('recordId'),
        ...[...parameters.keys()].flatMap((name) =>
          name.startsWith('tick_') ? [name.slice(5)] : [],
        ),
      ]
    : (parameters.get(ONLY_RECORDS) ?? '').split(',');
  const known = [...new Set(named.filter((id) => RECORD_ID.test(id)))];
  return Object.freeze(known.length ? known.slice(0, 100) : [NO_RECORD]);
}

export function declaredListParameters(
  state: DeclaredListState,
  base: URLSearchParams,
  change: Partial<DeclaredListState> = {},
): URLSearchParams {
  const next = { ...state, ...change };
  const parameters = new URLSearchParams(base);
  if (next.viewId) parameters.set('view', next.viewId);
  for (const [filterId, value] of Object.entries(next.filterValues))
    parameters.set(filterId, value);
  for (const one of next.holds ?? []) parameters.append(HOLDS, heldValue(one));
  if (next.referenceScope) {
    parameters.set('link', next.referenceScope.relationId);
    parameters.set('linkedRecord', next.referenceScope.recordId);
  }
  if (next.treeScope)
    for (const [name, value] of Object.entries(
      treeScopeParameters(next.treeScope),
    ))
      parameters.set(name, value);
  if (next.only?.length) parameters.set(ONLY_RECORDS, next.only.join(','));
  else parameters.delete(ONLY_RECORDS);
  if (next.search.length > 0) parameters.set('q', next.search);
  if (next.includeArchived) parameters.set('archived', 'yes');
  if (next.sortIsExplicit && next.sort[0]) {
    parameters.set('sort', next.sort[0].columnId);
    parameters.set(
      'dir',
      next.sort[0].direction === 'descending' ? 'desc' : 'asc',
    );
  }
  if (next.page > 1) parameters.set('page', String(next.page));
  if (next.group) parameters.set('group', next.group);
  for (const column of next.shown ?? []) parameters.append('column', column);
  // One row is open at a time, and only on the page it was opened on.
  if (next.typing)
    parameters.set('typing', change.typing === undefined ? 'on' : next.typing);
  return parameters;
}

interface ListArgumentOptions {
  readonly exportMaximumResultCount?: number;
  readonly mode: 'count' | 'export' | 'page';
  /**
   * The request's clock, read once per request and injectable -- as the
   * editor's "N days from today" default is -- so the page, every tab count
   * and the export compare against the same "before today".
   */
  readonly now: Date;
  readonly pageOffset?: number;
  readonly queryId: string;
  readonly scopeArguments: Readonly<
    Record<string, RuntimeViewContract.ImmutableJsonValue>
  >;
  /** For a view count, the view counted instead of the selected one. */
  readonly viewId?: string | null;
  readonly viewCounts?: readonly SharedListViewCount[];
  readonly sumField?: string;
  /**
   * The List's progress withheld by current policy (`whenDenied: 'omit'`):
   * the request carries none, so its figures read "—". A view that keeps
   * only open rows cannot be asked this way -- it would count every row.
   */
  readonly withoutProgress?: boolean;
  /**
   * The progress supply withheld by current policy (SUPPLY-WARNINGS,
   * `whenDenied: 'omit'`): the progress is sent without it, so its figures
   * read "—". A view that keeps covered or short rows cannot be asked this
   * way, and neither can it without the progress the supply extends.
   */
  readonly withoutSupply?: boolean;
  /**
   * SHARED-LISTS-2: the label queries current policy withholds. Their names
   * are not asked for, and a request that needs one cannot be made this way.
   */
  readonly withoutLabels?: ReadonlySet<string>;
}

const NO_LABELS: ReadonlySet<string> = new Set();

/** Whether a column shows a linked record's name that is withheld. */
export function columnNameWithheld(
  column: DeclaredListColumn,
  withoutLabels: ReadonlySet<string>,
): boolean {
  return (
    column.reference !== undefined &&
    withoutLabels.has(column.reference.query.targetId)
  );
}

/**
 * Whether a request would sort, search or narrow by a withheld name. Such a
 * request is refused: the order of the rows, or which rows answer, would give
 * the name away. A search always looks in every name the List shows. A view
 * narrowed to the signed-in person tells them only what is theirs, so it is
 * not one.
 */
export function needsWithheldName(
  list: SurfaceList,
  state: DeclaredListState,
  viewId: string | null,
  withoutLabels: ReadonlySet<string>,
  sorted = true,
): boolean {
  // SMALL-GAPS-271: rows left out by a linked record's stage would tell it.
  if (
    viewLinks(
      list,
      list.views.find((candidate) => candidate.viewId === viewId),
    ).some(
      ({ queryId, fieldId }) =>
        withoutLabels.has(queryId) ||
        withoutLabels.has(linkedRead(queryId)) ||
        withoutLabels.has(linkedField(queryId, fieldId)),
    )
  )
    return true;
  const withheld = list.columns.filter((column) =>
    columnNameWithheld(column, withoutLabels),
  );
  if (withheld.length === 0) return false;
  const fields = new Set<string>(withheld.map((column) => column.field));
  const view = list.views.find((candidate) => candidate.viewId === viewId);
  return (
    state.search.trim() !== '' ||
    (sorted &&
      groupedSort(state).some((sort) =>
        withheld.some((column) => column.columnId === sort.columnId),
      )) ||
    (state.referenceScope !== undefined &&
      fields.has(state.referenceScope.relationId)) ||
    (state.treeScope?.relationId !== undefined &&
      fields.has(state.treeScope.relationId)) ||
    declaredViewFilters(list, state, view, true).some((filter) =>
      fields.has(filter.fieldId),
    )
  );
}

const DAY_MILLISECONDS = 86_400_000;

/**
 * `startOfTodayUtc`: midnight UTC of the request's day, the calendar every
 * List date is shown in. The release names only the symbol; the instant is
 * made here, at request time, and sent to the gateway as an argument.
 */
export function startOfTodayUtc(now: Date): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

/**
 * One part of a supply's free stock in the list argument's shape -- a figure
 * sum without an id of its own. Inferred, so it stays a plain JSON value.
 */
function supplySumArgument(
  entry: NonNullable<
    NonNullable<SurfaceList['progress']>['supply']
  >['free']['plus'][number],
) {
  return Object.freeze({
    ...(entry.related
      ? {
          related: Object.freeze({
            fieldId: entry.related.quantity,
            queryId: entry.related.query.targetId,
            relationId: entry.related.relation,
          }),
        }
      : {}),
    rows: Object.freeze({
      matchFieldId: entry.rows.match,
      queryId: entry.rows.query.targetId,
      ...(entry.rows.quantity ? { quantityFieldId: entry.rows.quantity } : {}),
    }),
    sum: entry.sum,
    ...(entry.within
      ? {
          within: Object.freeze({
            fieldId: entry.within.field,
            queryId: entry.within.query.targetId,
            ...('relation' in entry.within
              ? { relationId: entry.within.relation }
              : { referenceFieldId: entry.within.reference }),
            values: Object.freeze([...entry.within.values]),
          }),
        }
      : {}),
  });
}

/**
 * The supply argument a declared List sends with its progress (SUPPLY-
 * WARNINGS), with a view's `supply` as `keep`. Inferred rather than
 * annotated, so it stays a plain JSON argument value.
 */
function supplyArgument(
  supply: NonNullable<NonNullable<SurfaceList['progress']>['supply']>,
  keep: 'covered' | 'short' | undefined,
) {
  return Object.freeze({
    coverage: Object.freeze({
      queryId: supply.coverage.query.targetId,
      related: Object.freeze({
        fieldId: supply.coverage.related.quantity,
        queryId: supply.coverage.related.query.targetId,
        relationId: supply.coverage.related.relation,
      }),
      relationId: supply.coverage.relation,
    }),
    free: Object.freeze({
      minus: Object.freeze(supply.free.minus.map(supplySumArgument)),
      plus: Object.freeze(supply.free.plus.map(supplySumArgument)),
    }),
    itemFieldId: supply.item,
    ...(keep ? { keep } : {}),
    outputs: Object.freeze({ ...supply.outputs }),
    ...(supply.shortIn
      ? {
          shortIn: Object.freeze({
            fieldId: supply.shortIn.field,
            values: Object.freeze([...supply.shortIn.values]),
          }),
        }
      : {}),
  });
}

/**
 * The progress argument a declared List sends, with a view's `open` and its
 * supply's `keep` -- or without its supply when current policy withholds it.
 * Inferred rather than annotated, so it stays a plain JSON argument value.
 */
function progressArgument(
  list: SurfaceList,
  open: boolean,
  keep: 'covered' | 'short' | undefined,
  withoutSupply: boolean,
) {
  const progress = list.progress;
  if (!progress) return undefined;
  return Object.freeze({
    done: Object.freeze({
      fieldId: progress.done.quantity,
      queryId: progress.done.query.targetId,
      relationId: progress.done.relation,
    }),
    lines: Object.freeze({
      fieldId: progress.lines.quantity,
      queryId: progress.lines.query.targetId,
      relationId: progress.lines.relation,
    }),
    ...(progress.openIn
      ? {
          openIn: Object.freeze({
            fieldId: progress.openIn.field,
            values: Object.freeze([...progress.openIn.values]),
          }),
        }
      : {}),
    ...(open ? { openOnly: true as const } : {}),
    outputs: Object.freeze({ ...progress.outputs }),
    ...(progress.supply && !withoutSupply
      ? { supply: supplyArgument(progress.supply, keep) }
      : {}),
  });
}

/**
 * What a person reads for a band figure's value: the label the List declares
 * for it. `null` for anything that is not a band value of this List.
 */
export function figureBandLabel(
  list: SurfaceList,
  fieldId: string,
  value: RuntimeViewContract.ImmutableJsonValue,
): string | null {
  const band = list.figures?.bands?.find((entry) => entry.figureId === fieldId);
  if (!band || typeof value !== 'string') return null;
  return (
    [...band.cases, band.otherwise].find((entry) => entry.value === value)
      ?.label ?? null
  );
}

/**
 * The exact list-query arguments for one declared request. The cursor is
 * minted from the same fields the gateway digests, so a page number is an
 * offset the gateway itself would have issued, and a changed view, filter,
 * search or sort can never reuse another window's cursor.
 */
export function declaredListArguments(
  list: SurfaceList,
  state: DeclaredListState,
  options: ListArgumentOptions,
): RuntimeViewContract.ImmutableJsonValue {
  const viewId = options.viewId === undefined ? state.viewId : options.viewId;
  const view = viewOf(list, state, viewId);
  const fieldFilters = declaredViewFilters(list, state, view, true);
  const viewerFilters = declaredViewerFilters(view);
  const linkedFilters = declaredLinkedFilters(list, view);
  const withoutLabels = options.withoutLabels ?? NO_LABELS;
  if (
    needsWithheldName(
      list,
      state,
      viewId,
      withoutLabels,
      options.mode !== 'count',
    )
  )
    throw new Error('a list is never sorted or narrowed by a withheld name');
  const labelled = orderedColumns(list).filter(
    (column) => !columnNameWithheld(column, withoutLabels),
  );
  const referenceLabels = Object.freeze(
    labelled.flatMap((column) =>
      column.reference && !column.relation
        ? [
            Object.freeze({
              fieldId: column.reference.labelField.targetId,
              queryId: column.reference.query.targetId,
              referenceId: column.columnId,
              sourceFieldId: column.field,
            }),
          ]
        : [],
    ),
  );
  const relationLabels = labelled.flatMap((column) =>
    column.relation && column.reference
      ? [
          {
            fieldId: column.reference.labelField.targetId,
            queryId: column.reference.query.targetId,
            relationId: column.field,
          },
        ]
      : [],
  );
  const columns = new Map<string, DeclaredListColumn>(
    list.columns.map((column) => [column.columnId, column]),
  );
  // SMART-LIST-1: the figures this request shows or goes by, and no other: each
  // is worked out by its engine.
  const engine = list.source
    ? []
    : [
        ...new Set<string>([
          ...(options.mode === 'count'
            ? []
            : [
                ...orderedColumns(list, state.viewId).flatMap(
                  ({ figure, field }) => (figure ? [field] : []),
                ),
                ...state.sort.flatMap(({ columnId }) => {
                  const column = columns.get(columnId);
                  return column?.figure ? [column.field] : [];
                }),
                ...(options.mode === 'page' ? (view?.totals ?? []) : []),
              ]),
          ...comparedFigures(view?.conditions),
          ...(options.viewCounts ?? []).flatMap(({ conditions }) =>
            comparedFigures(conditions),
          ),
        ]),
      ];
  const sort = Object.freeze(
    options.mode === 'count'
      ? []
      : groupedSort(state).flatMap((entry) => {
          const column = columns.get(entry.columnId);
          return column
            ? [
                Object.freeze({
                  direction: entry.direction,
                  fieldId:
                    column.reference && !column.relation
                      ? column.columnId
                      : column.field,
                }),
              ]
            : [];
        }),
  );
  const pageSize =
    options.mode === 'count'
      ? 1
      : options.mode === 'export'
        ? (options.exportMaximumResultCount ?? list.pageSize)
        : list.pageSize;
  // Every request of the List carries its progress, so a count, a page and
  // an export read the same figures; a view's `open` and `before` narrow all
  // three in the statement, never over a fetched page.
  if (options.withoutProgress && view?.open)
    throw new Error('an open view is never read without its progress');
  if ((options.withoutProgress || options.withoutSupply) && view?.supply)
    throw new Error('a supply view is never read without its supply');
  const progress = options.withoutProgress
    ? undefined
    : progressArgument(
        list,
        view?.open === true,
        view?.supply,
        options.withoutSupply === true,
      );
  // Figures ride every request too: a count, a page and an export read the
  // same figures, and a view's band narrows all three in the statement.
  const figures = figuresArgument(list, view?.band);
  const beforeFilters = Object.freeze(
    view?.before
      ? [
          Object.freeze({
            before: startOfTodayUtc(options.now).toISOString(),
            fieldId: view.before.field,
          }),
        ]
      : [],
  );
  // The children the search also matches through, on every request, so a
  // count, a page and an export find the same rows (CATALOG-EXTRAS).
  const searchChildren = list.searchChildren
    ? Object.freeze(
        list.searchChildren.map((child) =>
          Object.freeze({
            fieldId: child.field,
            queryId: child.query.targetId,
            relationId: child.relation,
          }),
        ),
      )
    : undefined;
  const digestInput: SharedListQueryRequest = {
    cursor: null,
    effectivePageSize: pageSize,
    includeArchived: state.includeArchived,
    matchMode: 'substring',
    pageOffset: options.pageOffset ?? 0,
    parentScope: null,
    ...(state.referenceScope ? { referenceScope: state.referenceScope } : {}),
    ...(state.treeScope ? { treeScope: state.treeScope } : {}),
    ...(state.only?.length ? { recordIds: state.only } : {}),
    ...(fieldFilters.length > 0 ? { fieldFilters } : {}),
    ...(progress ? { progress } : {}),
    ...(figures ? { figures } : {}),
    ...(beforeFilters.length > 0 ? { beforeFilters } : {}),
    ...(viewerFilters.length > 0 ? { viewerFilters } : {}),
    ...(linkedFilters.length > 0 ? { linkedFilters } : {}),
    ...(view?.conditions ? { conditions: view.conditions } : {}),
    ...(list.source ? { source: list.source.sourceId } : {}),
    ...(list.source?.days ? { sourceDays: list.source.days } : {}),
    ...(engine.length ? { engine } : {}),
    relationLabels,
    ...(referenceLabels.length > 0 ? { referenceLabels } : {}),
    requestedPageSize: pageSize,
    schemaVersion: SHARED_LIST_QUERY_VERSION,
    search: state.search,
    ...(searchChildren ? { searchChildren } : {}),
    sort,
    truncatedByMaximum: false,
  };
  const offset = options.pageOffset ?? 0;
  return Object.freeze({
    includeArchived: state.includeArchived,
    list: Object.freeze({
      cursor:
        options.mode === 'page' && offset > 0
          ? encodeSharedListCursor(options.queryId, digestInput, offset)
          : null,
      ...(state.only?.length ? { recordIds: state.only } : {}),
      ...(fieldFilters.length > 0 ? { fieldFilters } : {}),
      ...(options.viewCounts ? { viewCounts: options.viewCounts } : {}),
      ...(options.sumField ? { sumField: options.sumField } : {}),
      ...(progress ? { progress } : {}),
      ...(figures ? { figures } : {}),
      ...(beforeFilters.length > 0 ? { beforeFilters } : {}),
      ...(viewerFilters.length > 0 ? { viewerFilters } : {}),
      ...(linkedFilters.length > 0 ? { linkedFilters } : {}),
      ...(view?.conditions ? { conditions: view.conditions } : {}),
      ...(list.source ? { source: list.source.sourceId } : {}),
      ...(list.source?.days ? { sourceDays: list.source.days } : {}),
      ...(engine.length ? { engine } : {}),
      // None is left where each totalled column is kept from this person.
      ...(view?.totals?.length && options.mode === 'page'
        ? { totals: view.totals }
        : {}),
      matchMode: 'substring',
      ...(options.mode === 'export' ? { outputMode: 'export' } : {}),
      pageSize,
      ...(state.referenceScope
        ? { referenceScope: { ...state.referenceScope } }
        : {}),
      ...(state.treeScope ? { treeScope: { ...state.treeScope } } : {}),
      ...(referenceLabels.length > 0 ? { referenceLabels } : {}),
      relationLabels,
      schemaVersion: SHARED_LIST_QUERY_VERSION,
      search: state.search,
      ...(searchChildren ? { searchChildren } : {}),
      sort,
    }),
    ...options.scopeArguments,
  });
}

/** Every value of a linked record the view goes by, with its list. */
export const viewLinks = (
  list: SurfaceList,
  view?: SurfaceList['views'][number],
): readonly Pick<
  SharedListLinkedFilter,
  'relationId' | 'queryId' | 'fieldId'
>[] => [
  ...declaredLinkedFilters(list, view),
  ...(view?.conditions ? linkedReadsOf(view.conditions) : []),
];

/** SMALL-GAPS-271: the view's conditions on the records its rows link to. */
export function declaredLinkedFilters(
  list: SurfaceList,
  view?: SurfaceList['views'][number],
): readonly SharedListLinkedFilter[] {
  return Object.freeze(
    (view?.linked ?? []).map((linked) => {
      const queryId = linkedListQueryId(list.columns, linked.relation);
      if (queryId === null)
        throw new Error('a view reads a link the List does not show');
      return Object.freeze({
        fieldId: linked.field,
        queryId,
        relationId: linked.relation,
        values: Object.freeze([...linked.values]),
        ...(linked.except ? { except: true as const } : {}),
      });
    }),
  );
}

/**
 * The view's filters the server binds to the viewer (X6 W5): the operand the
 * view declares, never a person. A caller that reads literal filters only
 * refuses such a view by name rather than listing everyone's rows under it.
 */
export function declaredViewerFilters(
  view?: SurfaceList['views'][number],
): readonly SharedListViewerFilter[] {
  return Object.freeze(
    (view?.filters ?? []).flatMap((filter) =>
      isViewerOperand(filter.value)
        ? [Object.freeze({ fieldId: filter.field, operand: filter.value })]
        : [],
    ),
  );
}

export function declaredViewFilters(
  list: SurfaceList,
  state: DeclaredListState,
  view?: SurfaceList['views'][number],
  viewerBound = false,
): SharedListViewCount['filters'] {
  if (!viewerBound && view && isViewerBoundView(view))
    throw new Error('Open this saved view on the List.');
  const pinned = new Set((view?.filters ?? []).map((filter) => filter.field));
  return Object.freeze([
    ...(view?.filters ?? []).flatMap((filter) =>
      isViewerOperand(filter.value)
        ? []
        : [Object.freeze({ fieldId: filter.field, value: filter.value })],
    ),
    ...orderedFilters(list).flatMap((filter) => {
      const value = state.filterValues[filter.filterId];
      return value === undefined || pinned.has(filter.field)
        ? []
        : [Object.freeze({ fieldId: filter.field, value })];
    }),
    ...(state.holds ?? []).flatMap(({ field, value }) =>
      pinned.has(field) ||
      list.filters.some(
        (filter) =>
          filter.field === field && filter.filterId in state.filterValues,
      )
        ? []
        : [Object.freeze({ fieldId: field, value })],
    ),
  ]);
}

/** Presents one stored value by its compiled field kind (enum label, date). */
export type FieldPresenter = (
  record: SemanticRecordDto,
  fieldId: string,
  value: RuntimeViewContract.ImmutableJsonValue,
) => string;

export { moneyText };

/** The display text of one declared cell, from server-projected values only. */
/** Whether a column shows what an engine declares, not a field of the record. */
const isEngineValue = (field: string) => /:(?:column|figure)\./u.test(field);

export function declaredCellText(
  column: DeclaredListColumn,
  record: SemanticRecordDto,
  present?: FieldPresenter,
  withoutLabels: ReadonlySet<string> = NO_LABELS,
): string | null {
  if (columnNameWithheld(column, withoutLabels)) return NAME_NOT_SHOWN;
  if (column.reference)
    return (
      record.relationLabels?.[column.relation ? column.field : column.columnId]
        ?.label ?? null
    );
  // RUNNING-CHARGE: the page's read put the charge's text beside the row.
  // TOTALS-SHOWN-1: likewise a total, read through the record's own get.
  if (column.total) {
    const display = record.displayValues?.[column.field];
    return typeof display === 'string' ? display : null;
  }
  // SMART-LIST-1: a value an engine gives, written by its declared kind.
  if (isEngineValue(column.field)) {
    const display = record.displayValues?.[column.field];
    return typeof display === 'string' ? display : null;
  }
  const value = record.values[column.field];
  if (value === null || value === undefined) return null;
  if (column.format === 'date' && typeof value === 'string') {
    const instant = Date.parse(value);
    if (Number.isFinite(instant))
      return new Intl.DateTimeFormat('en', {
        dateStyle: 'medium',
        timeZone: 'UTC',
      }).format(new Date(instant));
  }
  if (column.format === 'money' && typeof value === 'string')
    return moneyText(value);
  if (present) return present(record, column.field, value);
  const address = SavedAddressSchema.safeParse(value);
  if (address.success) return address.data.text;
  const display = record.displayValues?.[column.field];
  if (typeof display === 'string') return display;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/**
 * Whole days a row's date is late, for a column declaring `overdue`: `null`
 * unless the row meets every condition of the named view -- its exact filters,
 * something open when the view keeps only open rows, and the date before the
 * request's midnight UTC -- judged from the row's server-projected values and
 * the same anchor the view's own tab was counted with. A date on the UTC day
 * before today is one day late.
 */
export function overdueDays(
  list: SurfaceList,
  column: DeclaredListColumn,
  record: SemanticRecordDto,
  now: Date,
): number | null {
  const view = column.overdue
    ? list.views.find((candidate) => candidate.viewId === column.overdue?.view)
    : undefined;
  if (!view?.before) return null;
  if (
    !view.filters.every(
      (filter) => record.values[filter.field] === filter.value,
    )
  )
    return null;
  if (view.open && !somethingOpen(list, record)) return null;
  if (view.supply && !somethingSupplied(list, record, view.supply)) return null;
  const value = record.values[view.before.field];
  const instant = typeof value === 'string' ? Date.parse(value) : Number.NaN;
  const anchor = startOfTodayUtc(now).getTime();
  if (!Number.isFinite(instant) || instant >= anchor) return null;
  const day = startOfTodayUtc(new Date(instant)).getTime();
  return Math.round((anchor - day) / DAY_MILLISECONDS);
}

/**
 * Whether the row's server-projected progress leaves something open: an
 * unsigned exact decimal with a digit other than zero. A withheld or absent
 * figure is not open -- nothing unstated is guessed.
 */
function somethingOpen(list: SurfaceList, record: SemanticRecordDto): boolean {
  const open = list.progress
    ? record.values[list.progress.outputs.open]
    : undefined;
  return (
    typeof open === 'string' &&
    /^\d+(?:\.\d+)?$/u.test(open) &&
    /[1-9]/u.test(open)
  );
}

/**
 * Whether the row's server-projected supply leaves something covered, or
 * something short: an unsigned exact decimal with a digit other than zero. A
 * withheld or absent figure states neither -- nothing unstated is guessed.
 */
function somethingSupplied(
  list: SurfaceList,
  record: SemanticRecordDto,
  kind: 'covered' | 'short',
): boolean {
  const supply = list.progress?.supply;
  const value = supply ? record.values[supply.outputs[kind]] : undefined;
  return (
    typeof value === 'string' &&
    /^\d+(?:\.\d+)?$/u.test(value) &&
    /[1-9]/u.test(value)
  );
}

/**
 * The tone rule a List's declared supply implies (SUPPLY-WARNINGS): its Short
 * column is marked "!" -- blocked, named "Short of stock" -- on a row short of
 * something now, judged from the server-projected figure alone. It is derived
 * from the release's own declaration at render time, so the release bytes and
 * floor are unchanged, and it renders through the same tone path as every
 * declared rule (UI-CUSTOM-1).
 */
export function supplyTones(list: SurfaceList): EvaluableTone[] {
  const supply = list.progress?.supply;
  if (!supply) return [];
  const fieldId = supply.outputs.short;
  const v = 'v6' as const;
  const type = {
    kind: 'decimal' as const,
    precision: 38,
    scale: 18,
    currency: null,
    unit: null,
  };
  return [
    {
      ruleId: fieldId,
      target: { schemaVersion: v, kind: 'listCell', fieldId },
      when: {
        schemaVersion: v,
        kind: 'comparison',
        operator: 'greaterThan',
        left: { schemaVersion: v, kind: 'field', fieldId, select: 'value' },
        right: {
          schemaVersion: v,
          kind: 'literal',
          scalar: { ...type, value: '0' },
        },
      },
      tone: 'blocked',
      reason: 'Short of stock',
      operands: { [fieldId]: type },
      mark: { glyph: '!', attribute: 'data-short-mark' },
    },
  ];
}

/** A List's rules in precedence order: the release's own, then the company's. */
export function listTones(
  list: SurfaceList,
  presentation: CompiledPresentation | undefined,
): EvaluableTone[] {
  return [
    ...supplyTones(list),
    ...(presentation ? evaluableTones(presentation) : []),
  ];
}

/**
 * Whether a declared column shows what the row is short of and the row is
 * short (SUPPLY-WARNINGS), through the supply's derived tone rule.
 */
export function shortMarked(
  list: SurfaceList,
  column: DeclaredListColumn,
  record: SemanticRecordDto,
): boolean {
  return (
    presentRow(supplyTones(list), record.values).cells.get(column.field)
      ?.mark !== undefined
  );
}

/**
 * Whether a view can be read only with the List's progress: it keeps the
 * rows with something open -- or covered or short, which the progress's
 * supply judges -- which only the list statement can judge. Without the
 * progress such a view is refused; every other view still serves.
 */
export function viewNeedsProgress(
  list: SurfaceList,
  viewId: string | null,
): boolean {
  const view = list.views.find((candidate) => candidate.viewId === viewId);
  return view?.open === true || view?.supply !== undefined;
}

/**
 * Whether a view can be read only with the List's supply: it keeps the rows
 * with something covered or short. Without the supply such a view is
 * refused; every other view still serves (SUPPLY-WARNINGS).
 */
export function viewNeedsSupply(
  list: SurfaceList,
  viewId: string | null,
): boolean {
  return (
    list.views.find((candidate) => candidate.viewId === viewId)?.supply !==
    undefined
  );
}

/**
 * The progress query current policy withheld from a List whose progress is
 * supplementary (`whenDenied: 'omit'`), named by the gateway's refusal; `null`
 * for anything else -- the List's own query, a label, or a List whose progress
 * is its purpose, which keep refusing as they did.
 */
export function withheldProgressQuery(
  list: SurfaceList,
  error: unknown,
): string | null {
  const progress = list.progress;
  if (
    progress?.whenDenied !== 'omit' ||
    !(error instanceof SemanticQueryPolicyDeniedError)
  )
    return null;
  const summed: readonly string[] = [
    progress.lines.query.targetId,
    progress.done.query.targetId,
  ];
  return summed.includes(error.queryId) ? error.queryId : null;
}

/**
 * The supply query current policy withheld from a List whose supply is
 * supplementary (`whenDenied: 'omit'`, SUPPLY-WARNINGS), named by the
 * gateway's refusal; `null` for anything else -- the List's own query, its
 * progress, a label, or a supply that is the List's purpose.
 */
export function withheldSupplyQuery(
  list: SurfaceList,
  error: unknown,
): string | null {
  const supply = list.progress?.supply;
  if (
    supply?.whenDenied !== 'omit' ||
    !(error instanceof SemanticQueryPolicyDeniedError)
  )
    return null;
  const read: readonly string[] = [
    supply.coverage.query.targetId,
    supply.coverage.related.query.targetId,
    ...[...supply.free.plus, ...supply.free.minus].flatMap((sum) => [
      sum.rows.query.targetId,
      ...(sum.within ? [sum.within.query.targetId] : []),
      ...(sum.related ? [sum.related.query.targetId] : []),
    ]),
  ];
  return read.includes(error.queryId) ? error.queryId : null;
}

export type DeclaredListRowAction = SurfaceListRowAction;

export function orderedRowActions(
  list: SurfaceList,
): readonly DeclaredListRowAction[] {
  return [...(list.rowActions ?? [])].sort(
    (left, right) =>
      left.orderKey - right.orderKey ||
      left.actionId.localeCompare(right.actionId),
  );
}

/**
 * The row's action: the first declared (in order) whose condition holds --
 * its exact filters, for `open` something open, and for `supply` something
 * covered or short -- judged from the row's server-projected values, as an
 * overdue date is. With its progress or supply withheld a row states nothing
 * open, covered or short, so an action that needs it is not the row's.
 */
export function declaredRowAction(
  list: SurfaceList,
  record: SemanticRecordDto,
): DeclaredListRowAction | null {
  return (
    orderedRowActions(list).find(
      (action) =>
        (action.when?.filters ?? []).every(
          (filter) => record.values[filter.field] === filter.value,
        ) &&
        (!action.when?.open || somethingOpen(list, record)) &&
        (action.when?.supply === undefined ||
          somethingSupplied(list, record, action.when.supply)),
    ) ?? null
  );
}

// A leading = + - @ (or tab/CR) makes a spreadsheet evaluate the cell. The
// export is data, so such a cell is prefixed with an apostrophe.
const FORMULA = /^[=+\-@\t\r]/u;
/** A text a spreadsheet would take for a formula; a number is none. */
export const startsFormula = (text: string): boolean =>
  FORMULA.test(text) && !/^-?\d+(?:\.\d+)?$/u.test(text);
const plainCell = (text: string): string =>
  /[",\r\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
export function csvCell(value: string | null): string {
  const text = value ?? '';
  return plainCell(FORMULA.test(text) ? `'${text}` : text);
}

/**
 * LEDGER-FILE-1: rows of a file that is not a list. A figure stays a number,
 * a negative one too; any other text goes through `csvCell`, so it can never
 * start a formula.
 */
export const csvSheet = (rows: readonly (readonly string[])[]): string =>
  rows
    .map(
      (row) =>
        row
          .map((value) =>
            /^-?\d+(\.\d+)?$/u.test(value) ? value : csvCell(value),
          )
          .join(',') + '\r\n',
    )
    .join('');

/**
 * A list as a table: the heading, one row for each record and what is said
 * under them. The CSV and the Excel file are both written from this.
 */
export function declaredListTable(
  list: SurfaceList,
  records: readonly SemanticRecordDto[],
  presentLabel: FieldPresenter,
  viewId: string | null = null,
  addressIds: ReadonlySet<string> = new Set(),
  withoutLabels: ReadonlySet<string> = NO_LABELS,
  {
    onePage = NO_LABELS,
    partly = false,
    notAll = [],
    untold,
    reaches,
    workedOut,
  }: DeclaredListSaid = {},
  /** EXCEL-OUT-1: what a value is; without it every cell is words. */
  typed?: (
    column: DeclaredListColumn,
    record: SemanticRecordDto,
    text: string,
  ) => FileCell,
) {
  // BILL-CONTROL-1: a view that is a file says how it writes a day.
  const file = list.views.find((view) => view.viewId === viewId)?.file;
  // CODE-READ-1: said in the heading, as a withheld name is. Another program
  // knows no such column; the page says it beside the download.
  const said = workedOut && !file ? [workedOutWords(workedOut)] : [];
  // Another program reads a number and a day as they are; only a text that
  // begins like a formula keeps its quote, and the page names its row.
  const cell = (value: string | null) =>
    !file || value === null
      ? csvCell(value)
      : startsFormula(value)
        ? csvCell(value)
        : plainCell(fileDay(value, file.dates));
  const parts = [
    'text',
    'lines',
    'city',
    'region',
    'postalCode',
    'country',
  ] as const;
  const labels = [
    'Address',
    'Address lines',
    'City',
    'Region',
    'Postal code',
    'Country',
  ];
  // RUNNING-CHARGE: a charge is read for one page at most, never exported;
  // nor is a total (TOTALS-SHOWN-1).
  const all = orderedColumns(list, viewId).filter(
    (c) => !c.total && !(c.figure && onePage.has(c.field)),
  );
  const columns = all.filter((c) => !columnNameWithheld(c, withoutLabels));
  const hidden = all.filter((c) => columnNameWithheld(c, withoutLabels));
  // Every row keeps as many cells as the heading.
  const blanks = [...(hidden.length > 0 ? [''] : []), ...said.map(() => '')];
  const head = [
    ...columns.flatMap((c) =>
      addressIds.has(c.field)
        ? labels.map((l) => c.label + ' · ' + l)
        : [c.label],
    ),
    ...(hidden.length > 0
      ? [`${hidden.map((c) => c.label).join(', ')}: ${NAME_NOT_SHOWN}`]
      : []),
    ...said,
  ];
  const rows = records.map((record) => {
    const values = columns.flatMap(
      (c): { csv: string; cell: () => FileCell }[] => {
        if (!addressIds.has(c.field)) {
          const text = declaredCellText(
            { ...c, format: undefined },
            record,
            presentLabel,
          );
          return [
            {
              csv: cell(text),
              cell: () =>
                text === null ? null : (typed?.(c, record, text) ?? text),
            },
          ];
        }
        const address = SavedAddressSchema.safeParse(
          record.values[c.field],
        ).data;
        return parts.map((key) => {
          const part = address?.[key];
          const text = Array.isArray(part) ? part.join(' / ') : (part ?? null);
          return { csv: csvCell(text), cell: () => text };
        });
      },
    );
    return {
      csv: [...values.map((value) => value.csv), ...blanks],
      cells: () => [...values.map((value) => value.cell()), ...blanks],
    };
  });
  // SMART-LIST-1: a part is never written out as the whole.
  const notes = [
    ...(partly ? [`${NOT_ALL_SHOWN}.`] : []),
    ...notAll,
    ...(untold ? [untold] : []),
    ...(reaches ? [`${reachWords(reaches)}.`] : []),
  ];
  return { file, head, rows, notes };
}

export interface DeclaredListSaid {
  /** The figures that are worked out for the rows of one page only. */
  readonly onePage?: ReadonlySet<string>;
  /** Rows are left out that are not this person's to see. */
  readonly partly?: boolean;
  /** What else is missing, in the words of the page. */
  readonly notAll?: readonly string[];
  readonly untold?: string | undefined;
  /** Its rows go back only so far. */
  readonly reaches?: SharedListCoverage['reaches'] | undefined;
  /** CODE-READ-1: a company's program gave the rows. */
  readonly workedOut?: WorkedOutMark | undefined;
}

/**
 * The CSV keeps machine values -- ISO instants and exact decimal strings --
 * and presents only what a code would hide: labels and enumeration options.
 * A column whose names are withheld is left out, and the last heading says so.
 */
export function declaredListCsv(
  list: SurfaceList,
  records: readonly SemanticRecordDto[],
  presentLabel: FieldPresenter,
  viewId: string | null = null,
  addressIds: ReadonlySet<string> = new Set(),
  withoutLabels: ReadonlySet<string> = NO_LABELS,
  said: DeclaredListSaid = {},
): string {
  const { file, head, rows, notes } = declaredListTable(
    list,
    records,
    presentLabel,
    viewId,
    addressIds,
    withoutLabels,
    said,
  );
  const written = [
    head.map((label) => csvCell(label)).join(','),
    ...rows.map((row) => row.csv.join(',')),
    ...notes.map((note) => csvCell(note)),
  ];
  return `${file ? '' : '\uFEFF'}${written.join('\r\n')}\r\n`;
}

export function exportFileName(
  label: string,
  now: Date,
  kind: 'csv' | 'xlsx' = 'csv',
): string {
  const slug =
    label
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/gu, '-')
      .replaceAll(/^-|-$/gu, '') || 'list';
  return `${slug}-${now.toISOString().slice(0, 10)}.${kind}`;
}
