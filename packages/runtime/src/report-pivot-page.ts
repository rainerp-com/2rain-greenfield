import type {
  CurrencyPartition,
  GroupKey,
  GroupedCell,
  GroupedRow,
  ReportPivot,
} from '@north-star/canonical-model';
import { canonicalize } from '@north-star/canonical-model';

/** One line of a pivot: its cells per column (aligned with `columns`) and
 * its own total across the columns, read for its own grouping set. */
export interface PivotPageLine {
  readonly keys: readonly GroupKey[];
  readonly keyLabels?: readonly (string | null)[];
  readonly partition: CurrencyPartition;
  readonly columns: readonly (readonly GroupedCell[])[];
  readonly cells: readonly GroupedCell[];
}
/** RB-1: the grid of a v4 page. `rows` and `columnTotals` align with the
 * page's `groups` (its grid rows, each carrying its row total) and `totals`;
 * `subtotals` are the first-dimension subtotals of the groups on the page. */
export interface ReportPivotPage {
  readonly columnLabel: string | null;
  readonly columns: readonly { key: GroupKey; label: string }[];
  readonly rows: readonly (readonly (readonly GroupedCell[])[])[];
  readonly columnTotals: readonly (readonly (readonly GroupedCell[])[])[];
  readonly subtotals: readonly PivotPageLine[];
}

const id = (partition: CurrencyPartition, keys: readonly GroupKey[]) =>
  canonicalize([partition, keys]);

/** Lays a complete pivot out by grid row. Every figure is the reader's own
 * for its grouping set; nothing here adds cells together (amendment 4). */
export function pivotLayout(
  snapshot: { groups: readonly GroupedRow[]; totals: readonly GroupedRow[] },
  pivot: ReportPivot,
  columnLabel: string | null,
  label: (key: GroupKey) => string,
) {
  const at = new Map(snapshot.groups.map((r) => [id(r.partition, r.keys), r]));
  const subCells = new Map(
    pivot.subtotalCells.map((r) => [id(r.partition, r.keys), r]),
  );
  const columnTotals = new Map(
    pivot.columnTotals.map((r) => [id(r.partition, r.keys), r]),
  );
  const across = (
    source: Map<string, GroupedRow>,
    partition: CurrencyPartition,
    keys: readonly GroupKey[],
  ) =>
    pivot.byColumn
      ? pivot.columnKeys.map((c) => {
          const cell = source.get(id(partition, [...keys, c]));
          if (!cell) throw new Error('Incomplete report pivot');
          return cell.cells;
        })
      : [];
  const grid = pivot.byColumn ? pivot.rowTotals : snapshot.groups;
  return {
    grid,
    columns: pivot.byColumn
      ? pivot.columnKeys.map((key) => ({ key, label: label(key) }))
      : [],
    rows: grid.map((r) => across(at, r.partition, r.keys)),
    columnTotals: snapshot.totals.map((t) =>
      across(columnTotals, t.partition, []),
    ),
    subtotals: pivot.subtotals.map((s): PivotPageLine => ({
      keys: s.keys,
      ...(s.keyLabels && { keyLabels: s.keyLabels }),
      partition: s.partition,
      columns: across(subCells, s.partition, s.keys),
      cells: s.cells,
    })),
    columnLabel: pivot.byColumn ? columnLabel : null,
  };
}
export type PivotLayout = ReturnType<typeof pivotLayout>;

/** The slice of a layout for the grid rows [start, start + count): a page
 * never splits a grid row, and carries the subtotal of each first group it
 * shows. */
export function pivotPageSlice(
  layout: PivotLayout,
  start: number,
  count: number,
): ReportPivotPage {
  const rows = layout.grid.slice(start, start + count);
  const firsts = new Set(rows.map((r) => id(r.partition, r.keys.slice(0, 1))));
  return {
    columnLabel: layout.columnLabel,
    columns: layout.columns,
    rows: layout.rows.slice(start, start + count),
    columnTotals: layout.columnTotals,
    subtotals: layout.subtotals.filter((s) =>
      firsts.has(id(s.partition, s.keys)),
    ),
  };
}
