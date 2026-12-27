/**
 * SMART-LIST-1: a List whose rows an engine gives. It is the ordinary List with
 * another place its rows come from: the same columns, saved views, conditions,
 * order, tab counts and pages, made and changed by the same blocks. Only what
 * a row IS differs, and that is read from the source's declaration alone.
 */
import { conditionReads } from './condition.js';
import {
  engineColumnValues,
  hasCondition,
  listConditionProblem,
  listConditionValues,
} from './list-conditions.js';
import type {
  EngineCatalogue,
  EngineColumnDeclaration,
  ProvidedSource,
} from './engine-sources.js';
import type { SurfaceList } from './schemas.js';

/** An older reader would list the records of the query under this name. */
export const SOURCE_LIST_SURFACE_READER = 264;
/** The columns a new list shows at first; the others can be put on it. */
export const SOURCE_LIST_COLUMNS = 16;

type Row = Readonly<Record<string, unknown>>;
const isRow = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether any List of these surfaces shows a figure of the catalogue. */
export const surfacesShowFigures = (surfaces: readonly unknown[]): boolean =>
  surfaces.some(
    (surface) =>
      isRow(surface) &&
      isRow(surface.list) &&
      Array.isArray(surface.list.columns) &&
      surface.list.columns.some(
        (column) => isRow(column) && column.figure === true,
      ),
  );

/** Whether a List's rows are those of an engine's source. */
export const hasSource = (
  list: unknown,
): list is { readonly source: { readonly sourceId: string } } =>
  isRow(list) && isRow(list.source);
export const surfacesListSources = (surfaces: readonly unknown[]): boolean =>
  surfaces.some((surface) => isRow(surface) && hasSource(surface.list));

/** Whether a column can be compared, sorted and added up, or only shown. */
export const knownForAll = (column: EngineColumnDeclaration): boolean =>
  column.known !== 'shown' &&
  column.value.kind !== 'record' &&
  column.value.kind !== 'page';

/** How a value of a source is drawn, by its declared kind alone. */
export const sourceColumnFormat = ({
  value,
}: EngineColumnDeclaration): 'date' | 'money' | undefined =>
  value.kind === 'date' || value.kind === 'instant'
    ? 'date'
    : value.kind === 'money'
      ? 'money'
      : undefined;

/** The column a list is known by: what its record is called, else its first
 * text. */
export function sourceTitleColumn(source: ProvidedSource): string | undefined {
  const record = source.columns.find(
    ({ columnId }) => columnId === source.standsFor?.columnId,
  );
  const title =
    record?.value.kind === 'record' ? record.value.title?.columnId : undefined;
  return (
    title ?? source.columns.find(({ value }) => value.kind === 'text')?.columnId
  );
}

/** What the conditions of a List can go by: the columns of its source, or the
 * values of its records. */
export const conditionValuesOf = (
  model: Parameters<typeof listConditionValues>[0],
  entityId: string,
  list: Pick<SurfaceList, 'columns' | 'source'>,
  catalogue: EngineCatalogue,
  any?: Parameters<typeof listConditionValues>[4],
): ReturnType<typeof listConditionValues> =>
  list.source
    ? engineColumnValues(
        (catalogue.sources.get(list.source.sourceId)?.columns ?? []).filter(
          knownForAll,
        ),
      )
    : listConditionValues(model, entityId, list.columns, catalogue, any);

/** A column of a source as a List declares it. */
export const sourceListColumn = (
  source: ProvidedSource,
  column: EngineColumnDeclaration,
  index: number,
): SurfaceList['columns'][number] => {
  const format = sourceColumnFormat(column);
  return {
    columnId: column.columnId,
    field: column.columnId,
    label: column.label,
    orderKey: (index + 1) * 10,
    role: column.columnId === sourceTitleColumn(source) ? 'title' : 'value',
    priority: index,
    sortable: knownForAll(column),
    ...(format && { format }),
  } as SurfaceList['columns'][number];
};

/** The columns a list over a source offers. A column of records that is named
 * by a text is the link that text carries, so it is not one more. */
export const offeredSourceColumns = (
  source: ProvidedSource,
): readonly EngineColumnDeclaration[] =>
  source.columns.filter(
    ({ value }) => !(value.kind === 'record' && value.title),
  );

/** What a page says of a list whose source has gone. */
export const SOURCE_GONE =
  'Nothing gives the rows of this list any more. Take the list off in Customize, or put back the part of the design that gives them.';

/** What of a List cannot stand over this source, or null. */
export function sourceListProblem(
  list: SurfaceList,
  catalogue: EngineCatalogue,
  at: { readonly rowLabel: string },
): { readonly subject: string; readonly rule: string } | null {
  const source = catalogue.sources.get(String(list.source?.sourceId));
  // An engine whose source has gone leaves its own lists idle, and so does a
  // column that has gone with what goes by it: the page says so (`SOURCE_GONE`).
  // Every other list of the design stands as before.
  if (!source) return null;
  const declared = new Map(
    source.columns.map((column) => [column.columnId, column]),
  );
  const shown = new Map(
    list.columns.map((column) => [column.columnId, column]),
  );
  for (const column of list.columns) {
    const of = declared.get(column.field);
    if (!of) continue;
    if (
      column.relation ||
      column.reference ||
      column.total ||
      column.overdue ||
      (column.sortable && !knownForAll(of)) ||
      column.format !== sourceColumnFormat(of)
    )
      return {
        subject: column.columnId,
        rule: 'A column of a source is shown as its engine declares it.',
      };
  }
  if (list.columns.filter(({ role }) => role === 'title').length !== 1)
    return {
      subject: list.columns[0]!.columnId,
      rule: 'A list has one column that names its rows.',
    };
  if (
    list.filters.length ||
    list.progress ||
    list.figures ||
    list.rowActions ||
    list.ordersInto ||
    list.madePlan ||
    list.searchChildren
  )
    return {
      subject: source.sourceId,
      rule: 'A list over a source has none of the parts that read the records of a query.',
    };
  const sorts = (
    sort: SurfaceList['defaultSort'],
    columns: ReadonlySet<string>,
  ) =>
    sort.every(
      ({ columnId }) =>
        columns.has(columnId) && shown.get(columnId)?.sortable === true,
    );
  if (!sorts(list.defaultSort, new Set(shown.keys())))
    return {
      subject: source.sourceId,
      rule: 'Sort by a column of the list that can be sorted.',
    };
  const values = engineColumnValues(source.columns.filter(knownForAll));
  for (const view of list.views) {
    if (
      view.filters.length ||
      view.linked ||
      view.open ||
      view.before ||
      view.band ||
      view.supply
    )
      return {
        subject: view.viewId,
        rule: 'A view of such a list goes by a condition.',
      };
    if (
      view.layout &&
      (view.layout.columns.some((columnId) => !shown.has(columnId)) ||
        !sorts(view.layout.sort, new Set(view.layout.columns)))
    )
      return {
        subject: view.viewId,
        rule: 'A view shows columns of its list, and sorts by one of them.',
      };
    if (
      hasCondition(view) &&
      conditionReads(view.conditions!.where).every(
        (operand) => operand.kind !== 'engine' || declared.has(operand.valueId),
      )
    ) {
      const problem = listConditionProblem(values, view.conditions!, {
        rowLabel: at.rowLabel,
        ofCompany: true,
      });
      if (problem !== null) return { subject: view.viewId, rule: problem };
    }
  }
  return null;
}
