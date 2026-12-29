// EXCEL-IN-1: the cells of a file as the headings and rows every import reads.
// Pure. The file was parsed by the readers that are there; here each cell is
// written in the one way the field of its column is read. What a whole column
// leaves open (a percentage in a number field, "1,234" or "03/04/2026" written
// as text) is asked once, for the column. What a cell alone cannot give (an
// error, a formula without a value, merged cells) is named by row and column.
import type { FileTableCell } from '../file-table.mjs';
import { parseAmount, toDecimalString } from './exact-decimal.js';
import { currenciesNamed, NUMERIC_KINDS, type ImportField } from './plan.js';
import { isoDateOf } from './profile.js';
import { givenBackCell } from '../report-csv-cell.js';

/** The column of a file of rows that were given back: why each was not saved. */
export const REASON_COLUMN = 'Why it was not saved';

/** A cell as a job keeps it: words, or what a spreadsheet says of one. */
export type KeptCell =
  | string
  | {
      readonly n: string;
      readonly percent?: true;
      readonly format?: string;
      readonly digits?: number;
    }
  | { readonly day: string }
  | { readonly yes: boolean }
  | { readonly bad: 'formula' | 'merged' | 'error'; readonly text?: string };
export interface KeptRow {
  /** As the spreadsheet counts it. */
  readonly row: number;
  readonly cells: readonly KeptCell[];
  /** The places of cells whose value a formula worked out. */
  readonly formulas?: readonly number[];
}
/** One sheet; a CSV is one without a name. */
export interface KeptSheet {
  readonly sheet: number;
  readonly name: string;
  /** The row that most likely names the columns. */
  readonly headerRow: number;
  readonly rows: number;
  readonly hiddenRows: number;
  readonly hiddenColumns: readonly string[];
}

/** What the person said of a column that can be read two ways. */
export interface ColumnReads {
  /** 5 % is 5, or 0.05. */
  readonly percent?: 'whole' | 'fraction';
  readonly numbers?: 'dot' | 'comma';
  readonly dates?: 'dayFirst' | 'monthFirst';
}
/** One question for a whole column, with an example of the file and what each
 * answer makes of it. */
export interface ColumnAsk {
  readonly column: number;
  readonly about: keyof ColumnReads;
  readonly example: string;
  readonly row: number;
  readonly answers: readonly {
    readonly value: string;
    readonly becomes: string;
  }[];
}
export interface CellProblem {
  /** The place of the row in `rows`, from 0. */
  readonly at: number;
  readonly column: number;
  readonly reason: string;
}

export const keptCell = (cell: FileTableCell): KeptCell => {
  switch (cell.kind) {
    case 'text':
      return cell.text;
    case 'number': {
      const { text, percent, format, digits } = cell;
      return {
        n: text,
        ...(percent && { percent }),
        ...(format && { format }),
        ...(digits && { digits }),
      };
    }
    case 'date':
      return { day: cell.iso };
    case 'boolean':
      return { yes: cell.value };
    case 'empty':
      return cell.note === undefined
        ? ''
        : {
            bad: cell.note === 'formulaWithoutValue' ? 'formula' : cell.note,
            ...(cell.text && { text: cell.text }),
          };
  }
};
const filled = (cell: KeptCell | undefined): boolean =>
  cell !== undefined &&
  (typeof cell === 'string' ? cell.trim() !== '' : !('bad' in cell));
export const isBlank = (cells: readonly KeptCell[]): boolean =>
  !cells.some(
    (cell) => filled(cell) || (typeof cell !== 'string' && 'bad' in cell),
  );

/** The row that most likely names the columns: the first of words alone that
 * fills most of the table's width. Only proposed; the page says which. */
export function namesIn(rows: readonly KeptRow[]): number {
  const some = rows.slice(0, 200);
  const counts = some.map(({ cells }) => cells.filter(filled).length);
  const width = counts.reduce((most, one) => Math.max(most, one), 0);
  const found = some.find(
    ({ cells }, at) =>
      counts[at]! * 5 >= width * 3 &&
      cells.every((cell) => typeof cell === 'string'),
  );
  return found?.row ?? some[counts.findIndex((n) => n > 0)]?.row ?? 1;
}

const letters = (index: number): string =>
  (index >= 26 ? letters(Math.floor(index / 26) - 1) : '') +
  String.fromCharCode(65 + (index % 26));
/** A sign stands before the figure, a unit behind it. */
const withFormat = (format: string, text: string) =>
  /^(?:\p{Sc}|[A-Z]{3}$|[A-Z]{1,3}\$)/u.test(format)
    ? `${format} ${text}`
    : `${text} ${format}`;
/** A fraction as a percentage, or back, digit by digit. */
function shifted(text: string, places: 2 | -2): string {
  const [, sign = '', whole = '0', part = ''] =
    /^(-?)(\d+)(?:\.(\d+))?$/u.exec(text) ?? [];
  const front = places > 0 ? whole : whole.padStart(3, '0');
  const all = front + part.padEnd(2, '0');
  const at = front.length + places;
  const left = all.slice(0, at).replace(/^0+(?=\d)/u, '');
  const right = all.slice(at).replace(/0+$/u, '');
  return `${sign}${left}${right && `.${right}`}`;
}

/** The words of a cell: what a text field takes, and what is shown back. */
export function cellWords(cell: KeptCell | undefined): string {
  if (cell === undefined) return '';
  if (typeof cell === 'string') return cell;
  if ('day' in cell) return cell.day;
  if ('yes' in cell) return cell.yes ? 'Yes' : 'No';
  if ('bad' in cell) return cell.text ?? '';
  if (cell.percent) return `${shifted(cell.n, 2)}%`;
  const [, sign, whole, rest] = /^(-?)(\d+)(.*)$/u.exec(cell.n) ?? [];
  const shown =
    cell.digits && whole
      ? `${sign!}${whole.padStart(cell.digits, '0')}${rest!}`
      : cell.n;
  return cell.format ? withFormat(cell.format, shown) : shown;
}

const PERCENT = /^\s*[-+]?\d[\d.,\s]*%\s*$/u;
/** Text that is a number in both ways of writing, and not the same one. */
function twoNumbers(text: string) {
  const [dot, comma] = [parseAmount(text, 'dot'), parseAmount(text, 'comma')];
  const plain = (one: typeof dot) => one && toDecimalString(one.value);
  return { dot: plain(dot), comma: plain(comma) };
}
const twoDates = (text: string) => ({
  dayFirst: isoDateOf(text.trim(), 'dayFirst'),
  monthFirst: isoDateOf(text.trim(), 'monthFirst'),
});
/** What the texts of a column prove of the way they are written; a cell that
 * only one way can read proves that way. `example`: one that both can. */
function proven<A extends string, B extends string>(
  texts: readonly { readonly text: string; readonly row: number }[],
  ways: readonly [A, B],
  read: (text: string) => Readonly<Record<A | B, string | null>>,
) {
  let example: { text: string; row: number } | null = null;
  const sure = new Set<A | B>();
  for (const one of texts) {
    const both = read(one.text);
    const [a, b] = [both[ways[0]], both[ways[1]]];
    if (a !== null && b === null) sure.add(ways[0]);
    else if (b !== null && a === null) sure.add(ways[1]);
    else if (a !== b) example ??= one;
  }
  return { way: sure.size === 1 ? [...sure][0]! : null, example };
}

const REASONS = {
  formula:
    'It is a formula, and the file holds no value for it. Open the file in your spreadsheet, save it, and bring it again.',
  merged:
    'It is part of merged cells, and only the first of them holds a value. Unmerge them and write the value in each row.',
} as const;

/** One column, every cell in the one way its field is read. */
function columnFor(
  column: number,
  cells: readonly (KeptCell | undefined)[],
  rowOf: (at: number) => number,
  field: Pick<ImportField, 'kind' | 'month'>,
  said: ColumnReads,
  problem: (at: number, reason: string) => void,
): { readonly values: string[]; readonly asks: ColumnAsk[] } {
  const asks: ColumnAsk[] = [];
  const numeric = NUMERIC_KINDS.has(field.kind);
  const dated = field.kind === 'dateFieldType' && !field.month;
  const texts = cells.flatMap((cell, at) =>
    typeof cell === 'string' && cell.trim() && !PERCENT.test(cell)
      ? [{ text: cell, row: rowOf(at) }]
      : [],
  );
  const ask = (
    about: ColumnAsk['about'],
    { text, row }: { text: string; row: number },
    answers: ColumnAsk['answers'],
  ) => asks.push({ column, about, example: text.slice(0, 40), row, answers });
  const numbers = numeric
    ? proven(texts, ['dot', 'comma'], twoNumbers)
    : { way: null, example: null };
  const style = said.numbers ?? numbers.way;
  if (numeric && !style && numbers.example) {
    const { dot, comma } = twoNumbers(numbers.example.text);
    ask('numbers', numbers.example, [
      { value: 'dot', becomes: dot! },
      { value: 'comma', becomes: comma! },
    ]);
  }
  const dates = dated
    ? proven(texts, ['dayFirst', 'monthFirst'], twoDates)
    : { way: null, example: null };
  const order = said.dates ?? dates.way;
  if (dated && !order && dates.example) {
    const { dayFirst, monthFirst } = twoDates(dates.example.text);
    ask('dates', dates.example, [
      { value: 'dayFirst', becomes: dayFirst! },
      { value: 'monthFirst', becomes: monthFirst! },
    ]);
  }
  const values = cells.map((cell, at): string => {
    if (cell === undefined || cell === '') return '';
    const no = (reason: string) => {
      problem(at, reason);
      return '';
    };
    if (typeof cell !== 'string' && 'bad' in cell)
      return no(
        cell.bad === 'error'
          ? `The spreadsheet shows an error here (${cell.text ?? 'unknown'}).`
          : REASONS[cell.bad],
      );
    if (numeric) {
      const fraction =
        typeof cell === 'string'
          ? PERCENT.test(cell)
            ? twoNumbers(cell.replace('%', ''))[style ?? 'dot']
            : null
          : 'n' in cell && cell.percent
            ? shifted(cell.n, 2)
            : null;
      if (fraction !== null) {
        const part = shifted(fraction, -2);
        if (!said.percent && !asks.some(({ about }) => about === 'percent'))
          ask('percent', { text: cellWords(cell), row: rowOf(at) }, [
            { value: 'whole', becomes: fraction },
            { value: 'fraction', becomes: part },
          ]);
        return said.percent === 'fraction' ? part : fraction;
      }
      if (typeof cell === 'string') {
        const read = parseAmount(cell, style ?? 'dot');
        if (!read) return cell;
        // What it says of the currency goes along, to be compared.
        const named = [...currenciesNamed(cell)];
        const sign = named.length ? named : cell.includes('$') ? ['$'] : [];
        return [...sign, toDecimalString(read.value)].join(' ');
      }
      if ('n' in cell)
        return cell.format ? withFormat(cell.format, cell.n) : cell.n;
      return no(
        'day' in cell
          ? `It is a date (${cell.day}), not a number.`
          : 'It is yes or no, not a number.',
      );
    }
    if (dated) {
      if (typeof cell === 'string')
        return isoDateOf(cell.trim(), order ?? 'dayFirst') ?? cell;
      if ('day' in cell)
        return cell.day.includes('T')
          ? no(
              `It holds a time of day too (${cell.day.replace('T', ' ')}), and this field keeps a day. Write the day alone.`,
            )
          : cell.day;
      return no(
        'n' in cell
          ? `${cell.n} is a number, not a date. Give the cell a date format in your spreadsheet.`
          : 'It is yes or no, not a date.',
      );
    }
    return cellWords(cell);
  });
  return { values, asks };
}

/** The sheet cannot be read as rows under names; the person chooses again. */
export class SheetRefusal extends Error {}

export interface SheetRows {
  readonly headers: string[];
  /** Each row as it stands in the file, in words. */
  readonly words: string[][];
  /** Each row as its fields read it; as `words` where a column goes nowhere. */
  readonly rows: string[][];
  /** The row of the spreadsheet each one stood in. */
  readonly places: number[];
  readonly problems: CellProblem[];
  readonly asks: ColumnAsk[];
  readonly notes: string[];
}

/** The rows that a page gave back to be corrected, saved as a workbook since:
 * without its own column, and each cell as it was before it was quoted. */
function asGiven(
  kept: readonly KeptRow[],
  headerRow: number,
): readonly KeptRow[] {
  const heading = kept.find(({ row }) => row === headerRow)?.cells ?? [];
  const at = heading.indexOf(REASON_COLUMN);
  return at < 0 || heading.filter(filled).length < 2
    ? kept
    : kept.map((row) => ({
        ...row,
        cells: row.cells.map((cell, i) =>
          i === at ? '' : typeof cell === 'string' ? givenBackCell(cell) : cell,
        ),
      }));
}

export function sheetRows(
  sheet: Pick<
    KeptSheet,
    'name' | 'headerRow' | 'hiddenRows' | 'hiddenColumns'
  > & { readonly sheets: number },
  kept: readonly KeptRow[],
  /** By column, once the person chose: where it goes. */
  fields?: readonly (Pick<ImportField, 'kind' | 'month'> | null)[],
  reads: readonly (ColumnReads | null)[] = [],
): SheetRows {
  const { headerRow } = sheet;
  const where = sheet.name ? ` of “${sheet.name}”` : '';
  const all = asGiven(kept, headerRow);
  const heading = all.find(({ row }) => row === headerRow);
  if (!heading?.cells.some(filled))
    throw new SheetRefusal(
      `Row ${String(headerRow)}${where} names no column. Choose the row that does.`,
    );
  const below = all.filter(
    ({ row, cells }) => row > headerRow && !isBlank(cells),
  );
  if (!below.length)
    throw new SheetRefusal(
      `Under row ${String(headerRow)}${where} there is no row. Choose another sheet, or the row that names the columns.`,
    );
  // A column nobody named and nobody filled is none.
  const width = below.reduce(
    (most, { cells }) => Math.max(most, cells.length),
    heading.cells.length,
  );
  const places = Array.from({ length: width }, (_, at) => at).filter(
    (at) =>
      filled(heading.cells[at]) || below.some(({ cells }) => filled(cells[at])),
  );
  const seen = new Map<string, number>();
  const headers = places.map((at) => {
    const name = cellWords(heading.cells[at]).replace(/\s+/gu, ' ').trim();
    if (!name)
      throw new SheetRefusal(
        `Column ${letters(at)} has values and no name in row ${String(headerRow)}. Name it, or choose the row that names the columns.`,
      );
    const other = seen.get(name);
    if (other !== undefined)
      throw new SheetRefusal(
        `Columns ${letters(other)} and ${letters(at)} are both called “${name}”. Give one of them another name.`,
      );
    seen.set(name, at);
    return name;
  });
  const words = below.map(({ cells }) =>
    places.map((place) => cellWords(cells[place])),
  );
  const problems: CellProblem[] = [];
  const asks: ColumnAsk[] = [];
  const rows = words.map((cells) => [...cells]);
  for (const [column, place] of places.entries()) {
    const field = fields?.[column];
    if (!field) continue;
    const read = columnFor(
      column,
      below.map(({ cells }) => cells[place]),
      (at) => below[at]!.row,
      field,
      reads[column] ?? {},
      (at, reason) => problems.push({ at, column, reason }),
    );
    asks.push(...read.asks);
    for (const [at, value] of read.values.entries()) rows[at]![column] = value;
  }
  const formulas = below.reduce(
    (sum, one) => sum + (one.formulas?.length ?? 0),
    0,
  );
  const above = all.filter(
    ({ row, cells }) => row < headerRow && !isBlank(cells),
  ).length;
  const count = (n: number, one: string, many: string) =>
    `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
  return {
    headers,
    words,
    rows,
    places: below.map(({ row }) => row),
    problems,
    asks,
    notes: [
      ...(sheet.sheets > 1
        ? [
            `Read from the sheet “${sheet.name}”, one of ${String(sheet.sheets)}.`,
          ]
        : []),
      ...(headerRow > 1
        ? [
            `Row ${String(headerRow)} names the columns.${above ? ` ${count(above, 'row above it was', 'rows above it were')} not read.` : ''}`,
          ]
        : []),
      ...(formulas
        ? [
            `${count(formulas, 'cell is', 'cells are')} worked out by a formula. The value that the file holds was read; nothing was worked out anew.`,
          ]
        : []),
      ...(sheet.hiddenRows
        ? [
            `${count(sheet.hiddenRows, 'hidden row was', 'hidden rows were')} not read.`,
          ]
        : []),
      ...(sheet.hiddenColumns.length
        ? [`Hidden columns were not read: ${sheet.hiddenColumns.join(', ')}.`]
        : []),
    ],
  };
}
