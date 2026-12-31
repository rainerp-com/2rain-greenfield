import { fileText, type FileCell } from './excel-file.js';

/** Words that a spreadsheet would run instead of showing them. */
const runs = (value: string) =>
  /^[=+@-]/u.test(value.trimStart()) ||
  (value.length > 0 && value.charCodeAt(0) < 32);
/** One cell of a report's file; words that a spreadsheet would run are quoted. */
export function csvCell(value: string, numeric = false) {
  const text = !numeric && runs(value) ? "'" + value : value;
  return '"' + text.replaceAll('"', '""') + '"';
}

/** EXCEL-OUT-1: a report's rows as its file; a figure is never quoted. */
export const csvOfCells = (rows: readonly (readonly FileCell[])[]): string =>
  rows
    .map((row) =>
      row
        .map((cell) =>
          csvCell(
            fileText(cell),
            typeof cell === 'object' &&
              (cell?.kind === 'number' || cell?.kind === 'money'),
          ),
        )
        .join(','),
    )
    .join('\r\n') + '\r\n';

// EXCEL-IN-1: the rows a file gives back are read again by the same page, so
// what is quoted here has to come back as it was. A plain number runs nothing,
// also a negative one, and stays a number. Words that begin with an apostrophe
// before such a sign get one more, so that taking one off is always right.
const NUMBER = /^-\d[\d.,]*(?:E[+-]?\d+)?%?$/iu;
const quotedAgain = (cell: string) => {
  const inner = cell.replace(/^'+/u, '');
  return runs(inner) && !NUMBER.test(inner);
};
/** One line of the rows that are given back to be corrected. */
export const givenBackLine = (cells: readonly string[]): string =>
  cells
    .map((cell) => csvCell(quotedAgain(cell) ? "'" + cell : cell, true))
    .join(',');
/** A cell of such a file, as it was before. */
export const givenBackCell = (cell: string): string =>
  cell.startsWith("'") && quotedAgain(cell) ? cell.slice(1) : cell;
