/** One row of a pasted list of days, by its place in it. */
export interface LotDayRow {
  readonly row: number;
  readonly item: string;
  readonly lot: string;
  readonly expires: string;
}
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const realDay = (value: string) =>
  DAY.test(value) &&
  Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

/** Most rows of one paste. */
const MAXIMUM_PASTED = 500;
/**
 * LOT-EXPIRY-1: rows "item, lot, day" from a spreadsheet, between tabs, or
 * else semicolons, or else commas. Nothing is guessed: a heading, a missing
 * cell or a day written another way is named by its row.
 */
export function readLotDays(
  text: string,
): { readonly rows: readonly LotDayRow[] } | { readonly problem: string } {
  const lines = text
    .split(/\r\n|\r|\n/u)
    .map((line, index) => ({ line, row: index + 1 }))
    .filter(({ line }) => line.trim());
  if (!lines.length)
    return { problem: 'Paste at least one row. Nothing was changed.' };
  if (lines.length > MAXIMUM_PASTED)
    return {
      problem: `Paste at most ${String(MAXIMUM_PASTED)} rows at a time. Nothing was changed.`,
    };
  const rows: LotDayRow[] = [];
  for (const { line, row } of lines) {
    const between = ['\t', ';', ','].find((mark) => line.includes(mark));
    const cells = between
      ? line.split(between).map((cell) => cell.trim())
      : [line.trim()];
    const [item, lot, expires] = cells;
    if (cells.length !== 3 || !item || !lot || !expires)
      return {
        problem: `Row ${String(row)} is not three cells: item, lot, day. Nothing was changed.`,
      };
    if (!realDay(expires))
      return {
        problem: `Row ${String(row)}: “${expires}” is not a day such as 2027-01-31. Leave out a heading. Nothing was changed.`,
      };
    rows.push({ row, item, lot, expires });
  }
  return { rows };
}
