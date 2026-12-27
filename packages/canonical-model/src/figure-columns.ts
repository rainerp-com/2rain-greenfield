/**
 * SMART-LIST-1: figures of the catalogue in a List of records: a column like any
 * other, that can be sorted by, compared and added up when it is known for every
 * record. The List names no engine; the figure's declaration says all of it.
 */
import { conditionReads, type BoundCondition } from './condition.js';
import type {
  EngineCatalogue,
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

/** Whether it can be compared, sorted by and added up. */
export const figureAdds = ({
  known,
  value,
}: Pick<EngineFigureDeclaration, 'known' | 'value'>): boolean =>
  known === 'every' && ['money', 'quantity', 'count'].includes(value.kind);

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

/** What of a List's figures cannot stand, or null. One that has gone leaves its
 * column and what goes by it idle, as a source does (`sourceListProblem`). */
export function figureColumnProblem(
  list: SurfaceList,
  entityId: string,
  { figures }: Pick<EngineCatalogue, 'figures'>,
  ofOneCompany: boolean,
): { readonly subject: string; readonly rule: string } | null {
  for (const id of figuresInList(list)) {
    const figure = figures.get(id);
    if (!figure) continue;
    if (figure.ofTypeId !== entityId)
      return {
        subject: id,
        rule: `“${figure.label}” is a figure of another record type.`,
      };
    if (!ofOneCompany)
      return {
        subject: id,
        rule: `“${figure.label}” is worked out in one company, and these records are not kept for each company.`,
      };
  }
  for (const column of list.columns) {
    if (!column.figure) continue;
    const figure = figures.get(column.field);
    if (figure?.limits.page !== undefined && list.pageSize > figure.limits.page)
      return {
        subject: column.columnId,
        rule: `A list with “${figure.label}” shows at most ${String(figure.limits.page)} rows a page.`,
      };
    if (
      figure &&
      (column.role !== 'value' ||
        column.relation ||
        column.reference ||
        column.overdue ||
        column.total ||
        column.statusRoles ||
        (column.sortable && figure.known !== 'every') ||
        column.format !== sourceColumnFormat(figureAsColumn(figure)))
    )
      return {
        subject: column.columnId,
        rule: 'A figure is shown as its engine declares it.',
      };
  }
  for (const view of list.views)
    for (const id of view.totals ?? []) {
      const figure = figures.get(id);
      if (figure && !figureAdds(figure))
        return {
          subject: view.viewId,
          rule: `“${figure.label}” cannot be added up.`,
        };
    }
  return null;
}
