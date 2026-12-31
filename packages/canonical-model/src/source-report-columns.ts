/**
 * BOOKS-REPORT-1: what a report over a source can use of it: which columns are
 * figures, by what a figure is counted, and that every source can be counted.
 */
import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
} from './engine-sources.js';

export const isFigureColumn = ({ value }: EngineColumnDeclaration): boolean =>
  value.kind === 'money' || value.kind === 'quantity' || value.kind === 'count';
/** The currency or unit of a figure: one word, or the column that says it. */
export const perOf = ({
  value,
}: EngineColumnDeclaration): string | { readonly columnId: string } | null =>
  value.kind === 'money'
    ? value.currency
    : value.kind === 'quantity' || value.kind === 'count'
      ? value.unit
      : null;
/** Every source can be counted: one for each of its rows. */
export const ROWS_COLUMN = 'northstar.report:column.rows';
const ROWS: EngineColumnDeclaration = {
  columnId: ROWS_COLUMN,
  label: 'How many',
  value: { kind: 'count', unit: '' },
  adds: true,
};
/** The columns a report can use: the source's own, and how many rows. */
export const reportColumns = (
  source: EngineSourceDeclaration,
): readonly EngineColumnDeclaration[] => [
  ...source.columns.filter(({ known }) => known !== 'shown'),
  ROWS,
];
