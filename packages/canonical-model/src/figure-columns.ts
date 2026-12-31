/**
 * SMART-LIST-1: figures of the catalogue in a List of records: a column like any
 * other, that can be sorted by, compared and added up when it is known for every
 * record. The List names no engine; the figure's declaration says all of it.
 */
import { conditionReads, type BoundCondition } from './condition.js';
import type {
  EngineColumnDeclaration,
  EngineFigureDeclaration,
} from './engine-sources.js';
import type { SurfaceList } from './schemas.js';
import { sourceColumnFormat } from './source-list.js';

type Column = SurfaceList['columns'][number];

/** A figure as the one column it is: its value, beside what goes with it. */
export const figureAsColumn = ({
  figureId,
  label,
  value,
  known,
}: Pick<
  EngineFigureDeclaration,
  'figureId' | 'label' | 'value' | 'known'
>): EngineColumnDeclaration => ({
  columnId: figureId,
  label,
  value,
  empty: true,
  ...(known === 'shown' && { known }),
});

/** Whether it can be added up over records. */
export const figureAdds = ({
  known,
  value,
  overlaps,
}: Pick<EngineFigureDeclaration, 'known' | 'value' | 'overlaps'>): boolean =>
  known === 'every' &&
  !overlaps &&
  ['money', 'quantity', 'count'].includes(value.kind);

/** The column a List declares for a figure. */
export function figureColumn(
  figure: EngineFigureDeclaration,
  index: number,
): Column {
  const format = sourceColumnFormat(figureAsColumn(figure));
  return {
    columnId: figure.figureId,
    field: figure.figureId,
    figure: true,
    label: figure.label,
    orderKey: (index + 1) * 10,
    role: 'value',
    priority: index,
    sortable: figure.known === 'every',
    ...(format && { format }),
  } as Column;
}

/** The figures a view compares, by themselves and not what goes with them. */
export const comparedFigures = (
  conditions: BoundCondition | undefined,
): readonly string[] =>
  conditions
    ? conditionReads(conditions.where).flatMap((operand) =>
        operand.kind === 'engine' ? [operand.valueId] : [],
      )
    : [];

/** Every figure a List shows or goes by; none of one over a source. */
export const figuresInList = (
  list: Pick<SurfaceList, 'columns' | 'views' | 'source'>,
): ReadonlySet<string> =>
  new Set(
    list.source
      ? []
      : [
          ...list.columns.flatMap(({ figure, field }) =>
            figure ? [field] : [],
          ),
          ...list.views.flatMap((view) => [
            ...comparedFigures(view.conditions),
            ...(view.totals ?? []),
          ]),
        ],
  );

/** What of a List's figures is not well formed, or null. The stored shape alone
 * is asked, as of a list over a source (`sourceListProblem`). */
export function figureColumnProblem(
  list: SurfaceList,
  ofOneCompany: boolean,
): { readonly subject: string; readonly rule: string } | null {
  const [first] = figuresInList(list);
  if (first !== undefined && !ofOneCompany)
    return {
      subject: first,
      rule: 'A figure is worked out in one company, and these records are not kept for each company.',
    };
  for (const column of list.columns)
    if (
      column.figure &&
      (column.role !== 'value' ||
        column.relation ||
        column.reference ||
        column.overdue ||
        column.total ||
        column.statusRoles ||
        column.charge ||
        column.columnId !== column.field ||
        (column.format !== undefined &&
          !['date', 'money'].includes(column.format)))
    )
      return {
        subject: column.columnId,
        rule: 'A figure is shown as its engine declares it.',
      };
  for (const view of list.views)
    if (
      view.totals?.some(
        (id) =>
          !view.layout?.columns.includes(id) ||
          !list.columns.some(({ field, figure }) => figure && field === id),
      )
    )
      return {
        subject: view.viewId,
        rule: 'A view adds up figures that it shows.',
      };
  return null;
}
