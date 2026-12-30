import { fileText, type FileCell } from './excel-file.js';

/** One cell of a report's file; words that a spreadsheet would run are quoted. */
export function csvCell(value: string, numeric = false) {
  const text =
    !numeric &&
    (/^[=+@-]/u.test(value.trimStart()) ||
      (value.length > 0 && value.charCodeAt(0) < 32))
      ? "'" + value
      : value;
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
