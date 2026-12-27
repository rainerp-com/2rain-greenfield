import type {
  PartCell,
  RecordPartAnswer,
} from '../../../../packages/canonical-model/src/record-parts.js';

/** RECORD-PARTS-1: how an engine writes its answer in rows. */
type Cells = readonly (PartCell | string | null | undefined)[];
type Columns = RecordPartAnswer['columns'];

/** One row, its cells in the order of the columns; an absent cell is null. */
export const row = (
  columns: Columns,
  rowId: string,
  cells: Cells,
  say?: readonly string[],
): RecordPartAnswer['rows'][number] => ({
  rowId,
  cells: Object.fromEntries(
    columns.flatMap(({ columnId }, at) => {
      const cell = cells[at];
      return cell === null || cell === undefined
        ? []
        : [[columnId, typeof cell === 'string' ? { text: cell } : cell]];
    }),
  ),
  ...(say?.length && { say }),
});
export const named = (
  columns: readonly { columnId: string; label: string }[],
) => columns.map(({ columnId, label }) => ({ columnId, label }));

/** An answer that says only that this person is not told, or that nobody
 * could read it now; never that there is nothing. */
export const notTold = (
  source: string,
  state: NonNullable<RecordPartAnswer['state']>,
): RecordPartAnswer => ({ source, state, columns: [], rows: [], say: [] });
/** One of several reads of an engine: that it failed is told for it alone. */
export const toldOr = (
  source: string,
  read: () => Promise<RecordPartAnswer | null>,
): Promise<RecordPartAnswer | null> =>
  read().catch(() => notTold(source, 'unread'));
