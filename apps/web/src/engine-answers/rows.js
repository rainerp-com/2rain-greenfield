import { currencyOf, } from '../../../../packages/canonical-model/src/engine-source-shape.js';
/** One row, its cells in the order of the columns; an absent cell is null. */
export const row = (columns, rowId, cells, say) => ({
    rowId,
    cells: Object.fromEntries(columns.flatMap(({ columnId }, at) => {
        const cell = cells[at];
        return cell === null || cell === undefined
            ? []
            : [[columnId, typeof cell === 'string' ? { text: cell } : cell]];
    })),
    ...(say?.length && { say }),
});
/** The columns as they are declared; an amount says where its currency is. */
export const named = (columns) => columns.map((column) => ({
    columnId: column.columnId,
    label: column.label,
    ...currencyOf(column),
}));
/** An answer that says only that this person is not told, or that nobody
 * could read it now; never that there is nothing. */
export const notTold = (source, state) => ({ source, state, columns: [], rows: [], say: [] });
/** A right is missing: said for each of these that somebody looks at. */
export const withheldOf = (sources, wants) => sources
    .filter((source) => wants(source))
    .map((source) => notTold(source, 'withheld'));
/** One of several reads of an engine: that it failed is told for it alone. */
export const toldOr = (source, read) => read().catch(() => notTold(source, 'unread'));
