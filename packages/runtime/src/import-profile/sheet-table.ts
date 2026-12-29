// EXCEL-IN-1: one sheet of a workbook as the headings and rows every import
// reads. Pure: the workbook was parsed by the one reader (`file-table.mjs`).
// A cell is written in the one way the column of the record reads it; what
// cannot be read that way is named by row and column, and never guessed.
import type { FileTable, FileTableCell, FileTables } from '../file-table.mjs';
import { NUMERIC_KINDS, type ImportField } from './plan.js';

export interface SheetChoice {
  /** The place of the sheet in the workbook, from 1. */
  readonly sheet?: number;
  /** The row that names the columns, as the spreadsheet counts it. */
  readonly headerRow?: number;
}
/** What the page shows of a workbook, for the person to choose from. */
export interface SheetsRead extends Required<SheetChoice> {
  readonly sheets: readonly { readonly sheet: number; readonly name: string }[];
}
export interface CellProblem {
  /** The place of the row in `rows`, from 0. */
  readonly at: number;
  readonly column: number;
  readonly reason: string;
}
export interface SheetRows {
  readonly chosen: SheetsRead;
  readonly headers: string[];
  readonly rows: string[][];
  /** The row of the spreadsheet each one stood in. */
  readonly origins: { readonly row: number; readonly heading: string }[];
  readonly notes: string[];
  readonly problems: CellProblem[];
  /** The columns in which a number is a number: a point before the decimals. */
  readonly pointColumns: ReadonlySet<number>;
}
/** The sheet cannot be read as rows under names; the person chooses again. */
export class SheetRefusal extends Error {
  constructor(
    message: string,
    readonly chosen: SheetsRead | null,
  ) {
    super(message);
  }
}

const filled = (cell: FileTableCell | undefined) =>
  cell !== undefined && cell.kind !== 'empty';
const letters = (index: number): string =>
  (index >= 26 ? letters(Math.floor(index / 26) - 1) : '') +
  String.fromCharCode(65 + (index % 26));

/** The row that most likely names the columns: the first of words alone that
 * fills most of the table's width. Only proposed; the person sees which. */
function namesIn({ rows, headerRow }: FileTable): number {
  const counts = rows.map(({ cells }) => cells.filter(filled).length);
  const width = counts.reduce((most, one) => Math.max(most, one), 0);
  const found = rows.find(
    ({ cells }, at) =>
      counts[at]! * 5 >= width * 3 &&
      cells.every((cell) => cell.kind === 'empty' || cell.kind === 'text'),
  );
  return (
    found?.row ?? headerRow ?? rows[counts.findIndex((n) => n > 0)]?.row ?? 1
  );
}
const chosenOf = (tables: FileTables, choice: SheetChoice) => {
  const sheets = tables.tables.map(({ sheetIndex, sheet }) => ({
    sheet: sheetIndex,
    name: sheet,
  }));
  const table =
    choice.sheet === undefined
      ? (tables.tables.find(({ rows }) => rows.length > 1) ?? tables.tables[0])
      : tables.tables.find(({ sheetIndex }) => sheetIndex === choice.sheet);
  if (!table)
    throw new SheetRefusal(
      'This workbook has no sheet that can be read. A hidden sheet is not read: show it in your spreadsheet first.',
      null,
    );
  return {
    table,
    chosen: {
      sheets,
      sheet: table.sheetIndex,
      headerRow: choice.headerRow ?? namesIn(table),
    },
  };
};

/** The words of a cell where the record keeps words, or where nobody has said
 * yet where the column goes. */
function wordsOf(cell: FileTableCell): string {
  switch (cell.kind) {
    case 'empty':
      return '';
    case 'text':
      return cell.text;
    case 'boolean':
      return cell.value ? 'Yes' : 'No';
    case 'date':
      return cell.iso;
    case 'number': {
      const { text, digits, format, percent } = cell;
      if (percent) return percentWords(text);
      const [, sign, whole, rest] = /^(-?)(\d+)(.*)$/u.exec(text) ?? [];
      const shown =
        digits && whole ? `${sign!}${whole.padStart(digits, '0')}${rest!}` : text;
      return format ? withFormat(format, shown) : shown;
    }
  }
}
/** A sign stands before the figure, a unit behind it. */
const withFormat = (format: string, text: string) =>
  /^(?:\p{Sc}|[A-Z]{3}$|[A-Z]{1,3}\$)/u.test(format)
    ? `${format} ${text}`
    : `${text} ${format}`;
/** The fraction that is kept, two places on, digit by digit. */
function percentWords(text: string): string {
  const [, sign = '', whole = '0', part = ''] =
    /^(-?)(\d+)(?:\.(\d+))?$/u.exec(text) ?? [];
  const all = whole + part.padEnd(2, '0');
  const at = whole.length + 2;
  const front = all.slice(0, at).replace(/^0+(?=\d)/u, '');
  const back = all.slice(at).replace(/0+$/u, '');
  return `${sign}${front}${back && `.${back}`}%`;
}

const NO_VALUE =
  'It is a formula, and the file holds no value for it. Open the file in your spreadsheet, save it, and bring it again.';

/** The cell for a field of this kind, or why it cannot be read as one. */
function cellFor(
  cell: FileTableCell | undefined,
  kind: string | undefined,
): string | { readonly reason: string } {
  if (!cell) return '';
  if (cell.kind === 'empty')
    switch (cell.note) {
      case 'formulaWithoutValue':
        return { reason: NO_VALUE };
      case 'error':
        return {
          reason: `The spreadsheet shows an error here (${cell.text ?? 'unknown'}).`,
        };
      case 'merged':
        return {
          reason:
            'It is part of merged cells, and only the first of them holds a value. Unmerge them and write the value in each row.',
        };
      default:
        return '';
    }
  if (kind !== undefined && NUMERIC_KINDS.has(kind))
    switch (cell.kind) {
      case 'number':
        return cell.percent
          ? {
              reason: `It is a percentage (${percentWords(cell.text)}). Write the number that this field should hold.`,
            }
          : cell.format
            ? withFormat(cell.format, cell.text)
            : cell.text;
      case 'text':
        // A point or a comma in words may mean the decimals or the thousands.
        return /\d,\d|\d\.\d{3}(?!\d)|\d\.\d+\.\d/u.test(cell.text)
          ? {
              reason: `"${cell.text.slice(0, 40)}" stands there as text, and can be read two ways. Make it a number in your spreadsheet.`,
            }
          : cell.text;
      case 'date':
        return { reason: `It is a date (${cell.iso}), not a number.` };
      case 'boolean':
        return { reason: 'It is yes or no, not a number.' };
    }
  if (kind === 'dateFieldType')
    switch (cell.kind) {
      case 'date':
        return cell.iso.includes('T')
          ? {
              reason: `It holds a time of day too (${cell.iso.replace('T', ' ')}), and this field keeps a day. Write the day alone.`,
            }
          : cell.iso;
      case 'number':
        return {
          reason: `${cell.text} is a number, not a date. Give the cell a date format in your spreadsheet.`,
        };
      default:
    }
  return wordsOf(cell);
}

const some = (count: number, one: string, many: string) =>
  `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;
const few = (all: readonly (string | number)[]) =>
  all.length > 12
    ? `${all.slice(0, 12).join(', ')} and ${String(all.length - 12)} more`
    : all.join(', ');

function notesOf(
  tables: FileTables,
  table: FileTable,
  headerRow: number,
): string[] {
  const formulas = (table.formulas ?? []).filter(
    ([row]) => row > headerRow,
  ).length;
  const above = table.rows.filter(({ row }) => row < headerRow).length;
  return [
    ...(tables.tables.length + tables.skippedSheets.length > 1
      ? [
          `Read from the sheet “${table.sheet}”, one of ${String(tables.tables.length + tables.skippedSheets.length)}.`,
        ]
      : []),
    ...(headerRow > 1
      ? [
          `Row ${String(headerRow)} names the columns.${above ? ` ${some(above, 'row above it was', 'rows above it were')} not read.` : ''}`,
        ]
      : []),
    ...(formulas
      ? [
          `${some(formulas, 'cell is', 'cells are')} worked out by a formula. The value that the file holds was read; nothing was worked out anew.`,
        ]
      : []),
    ...(table.skippedRows.length
      ? [`Hidden rows were not read: ${few(table.skippedRows)}.`]
      : []),
    ...(table.skippedColumns.length
      ? [`Hidden columns were not read: ${few(table.skippedColumns)}.`]
      : []),
  ];
}

export function sheetRows(
  tables: FileTables,
  choice: SheetChoice,
  /** By column, once the person chose: where it goes. */
  fields?: readonly (Pick<ImportField, 'kind'> | null)[],
): SheetRows {
  const { table, chosen } = chosenOf(tables, choice);
  const heading = table.rows.find(({ row }) => row === chosen.headerRow);
  if (!heading || !heading.cells.some(filled))
    throw new SheetRefusal(
      `Row ${String(chosen.headerRow)} of “${table.sheet}” names no column. Choose the row that does.`,
      chosen,
    );
  const below = table.rows.filter(
    ({ row, cells }) =>
      row > chosen.headerRow &&
      cells.some((cell) => cell.kind !== 'empty' || cell.note !== undefined),
  );
  if (!below.length)
    throw new SheetRefusal(
      `Under row ${String(chosen.headerRow)} of “${table.sheet}” there is no row. Choose another sheet, or the row that names the columns.`,
      chosen,
    );
  // A column nobody named and nobody filled is none.
  const places = heading.cells.flatMap((cell, at) =>
    filled(cell) || below.some(({ cells }) => filled(cells[at])) ? [at] : [],
  );
  const seen = new Map<string, number>();
  const headers = places.map((at) => {
    const name = wordsOf(heading.cells[at]!).replace(/\s+/gu, ' ').trim();
    if (!name)
      throw new SheetRefusal(
        `Column ${letters(at)} has values and no name in row ${String(chosen.headerRow)}. Name it, or choose the row that names the columns.`,
        chosen,
      );
    const other = seen.get(name);
    if (other !== undefined)
      throw new SheetRefusal(
        `Columns ${letters(other)} and ${letters(at)} are both called “${name}”. Give one of them another name.`,
        chosen,
      );
    seen.set(name, at);
    return name;
  });
  const problems: CellProblem[] = [];
  const rows = below.map(({ cells }, at) =>
    places.map((place, column) => {
      const cell = cells[place];
      const field = fields?.[column];
      const read = field === null ? '' : cellFor(cell, field?.kind);
      if (typeof read === 'string')
        // What is left out is shown back as it stands.
        return field === null && cell ? wordsOf(cell) : read;
      problems.push({ at, column, reason: read.reason });
      return cell ? wordsOf(cell) : '';
    }),
  );
  return {
    chosen,
    headers,
    rows,
    origins: below.map(({ row }) => ({ row, heading: '' })),
    notes: notesOf(tables, table, chosen.headerRow),
    problems,
    pointColumns: new Set(
      places.flatMap((place, column) =>
        below.some(({ cells }) => cells[place]?.kind === 'number')
          ? [column]
          : [],
      ),
    ),
  };
}
