import { canonicalize } from '@north-star/canonical-model';
const id = (partition, keys) => canonicalize([partition, keys]);
/** Lays a complete pivot out by grid row. Every figure is the reader's own
 * for its grouping set; nothing here adds cells together (amendment 4). */
export function pivotLayout(snapshot, pivot, columnLabel, label) {
    const at = new Map(snapshot.groups.map((r) => [id(r.partition, r.keys), r]));
    const subCells = new Map(pivot.subtotalCells.map((r) => [id(r.partition, r.keys), r]));
    const columnTotals = new Map(pivot.columnTotals.map((r) => [id(r.partition, r.keys), r]));
    const across = (source, partition, keys) => pivot.byColumn
        ? pivot.columnKeys.map((c) => {
            const cell = source.get(id(partition, [...keys, c]));
            if (!cell)
                throw new Error('Incomplete report pivot');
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
        columnTotals: snapshot.totals.map((t) => across(columnTotals, t.partition, [])),
        subtotals: pivot.subtotals.map((s) => ({
            keys: s.keys,
            ...(s.keyLabels && { keyLabels: s.keyLabels }),
            partition: s.partition,
            columns: across(subCells, s.partition, s.keys),
            cells: s.cells,
        })),
        columnLabel: pivot.byColumn ? columnLabel : null,
    };
}
/** The slice of a layout for the grid rows [start, start + count): a page
 * never splits a grid row, and carries the subtotal of each first group it
 * shows. */
export function pivotPageSlice(layout, start, count) {
    const rows = layout.grid.slice(start, start + count);
    const firsts = new Set(rows.map((r) => id(r.partition, r.keys.slice(0, 1))));
    return {
        columnLabel: layout.columnLabel,
        columns: layout.columns,
        rows: layout.rows.slice(start, start + count),
        columnTotals: layout.columnTotals,
        subtotals: layout.subtotals.filter((s) => firsts.has(id(s.partition, s.keys))),
    };
}
