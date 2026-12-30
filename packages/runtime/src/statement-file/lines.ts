/**
 * BANK-LINES-1: the lines of a statement, however its file writes them. Pure:
 * the cells were read by the one reader of files. A day, an amount or a sign that
 * can be read two ways is asked, never guessed, and a row that is no line refuses
 * the file by its row. Amounts are exact: whole minor units, plus for money in.
 */
import {
  equal,
  normalize,
  parseAmount,
  parseStoredNumber,
  toMinorUnits,
  type ExactDecimal,
  type NumberStyle,
} from '../import-profile/exact-decimal.js';
import { columnName } from '@north-star/runtime/file-table';
import type { KeptCell, KeptRow } from '../import-profile/sheet-table.js';
import { isCalendarDate } from '../file-quote.js';

export const STATEMENT_LIMITS = Object.freeze({
  lines: 20_000,
  words: 500,
  number: 200,
  /** Nobody writes a day longer; past this a cell is none, unread. */
  day: 40,
  fileBytes: 4 * 1024 * 1024,
});

export interface StatementLine {
  /** The row of the file, or the place in a list that has none. */
  readonly row: number;
  readonly day: string;
  /** Signed whole minor units as text: plus is money in. */
  readonly amount: string;
  readonly words: string;
  /** The number the bank gives this line, and nobody else's. */
  readonly number: string | null;
}
export interface StatementBalance {
  readonly amount: string;
  readonly day: string;
  /** It is that of the end of the listed days, not of a later one: what
   * happened between the two would stand in no list. */
  readonly ends: boolean;
}
export interface StatementFile {
  readonly lines: readonly StatementLine[];
  /** Rows of nothing: they change no balance and are told, not kept. */
  readonly empty: readonly number[];
  readonly currency: string | null;
  readonly closing: StatementBalance | null;
}

export class StatementFileError extends Error {
  override readonly name = 'StatementFileError';
  constructor(
    message: string,
    readonly row: number | null = null,
  ) {
    super(message);
  }
}
export const refuseStatement = (message: string, row?: number): never => {
  throw new StatementFileError(message, row ?? null);
};

/** How a file writes a day where it is no ISO day. */
export const DAY_STYLES = {
  yearFirst: '2026-03-04 is 4 March',
  dayFirst: '03/04/2026 is 3 April',
  monthFirst: '03/04/2026 is 4 March',
} as const;
export type DayStyle = keyof typeof DAY_STYLES;

/** What a person says once of the files of an account; columns by their name. */
export interface StatementLayout {
  readonly day: string;
  readonly days: DayStyle;
  /** Up to two columns, put together. */
  readonly words: readonly string[];
  /** One column with a sign, or one for money out and one for money in. */
  readonly amount?: string;
  readonly out?: string;
  readonly in?: string;
  /** In the one column money out stands without a sign (a card's purchases). */
  readonly plainIsOut?: true;
  readonly number?: string;
  readonly numbers: NumberStyle;
}
export type LayoutQuestion = 'columns' | 'days' | 'numbers';

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const FULL =
  /^(?:january|february|march|april|may|june|july|august|september|october|november|december|sept|[a-z]{3})$/u;
const named = (word: string) =>
  FULL.test(word) ? MONTHS.indexOf(word.slice(0, 3)) + 1 : 0;
const iso = (year: string, month: number, day: number) => {
  const text = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isCalendarDate(text) ? text : null;
};

/** A day in the style that was said; null for anything else. A month in words
 * and a year in front leave nothing open, so they are read in every style. */
export function statementDay(text: string, style: DayStyle): string | null {
  const written = text.trim();
  if (written.length > STATEMENT_LIMITS.day) return null;
  const value = written.replace(/[T ]\d{1,2}:\d{2}(?::\d{2})?.*$/u, '');
  const year = /^(\d{4})([-/.]?)(\d{2})\2(\d{2})$/u.exec(value);
  if (year) return iso(year[1]!, Number(year[3]), Number(year[4]));
  const lower = value.toLowerCase().replaceAll(/[,.]/gu, ' ');
  const words =
    /^(\d{1,2})[ -]+([a-z]+)[ -]+(\d{4})$/u.exec(lower) ??
    /^([a-z]+)[ -]+(\d{1,2})[ -]+(\d{4})$/u.exec(lower);
  if (words) {
    const [first, second] = [words[1]!, words[2]!];
    const month = named(/^\d/u.test(first) ? second : first);
    return month
      ? iso(words[3]!, month, Number(/^\d/u.test(first) ? first : second))
      : null;
  }
  const slash = /^(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})$/u.exec(value);
  if (!slash || style === 'yearFirst') return null;
  const [a, b] = [Number(slash[1]), Number(slash[3])];
  const full = slash[4]!.length === 2 ? `20${slash[4]!}` : slash[4]!;
  return style === 'dayFirst' ? iso(full, b, a) : iso(full, a, b);
}

/** The rows of one sheet, as the one reader of files kept them. */
export type StatementRows = readonly Pick<KeptRow, 'row' | 'cells'>[];
const textOf = (cell: KeptCell | undefined): string => {
  if (cell === undefined) return '';
  if (typeof cell === 'string') return cell.trim();
  if ('n' in cell) return cell.n;
  if ('day' in cell) return cell.day;
  return 'yes' in cell ? (cell.yes ? 'true' : 'false') : '';
};
/** One space between words, and no more of them than a line keeps. */
export const statementWords = (text: string, most: number) =>
  [...text.trim().replaceAll(/\s+/gu, ' ')].slice(0, most).join('').trim();

interface Column {
  readonly name: string;
  readonly at: number;
}
const isSomeDay = (text: string) =>
  (Object.keys(DAY_STYLES) as DayStyle[]).some(
    (style) => statementDay(text, style) !== null,
  );
/** The row that names the columns: the first that fills most of the width, if it
 * is words alone. A row with a day in it is a line already, also where all of it
 * is text, so a file without a heading loses none. */
function headingOf(rows: StatementRows): number | null {
  const filled = rows.map(({ cells }) => cells.filter(textOf).length);
  const width = filled.reduce((most, one) => Math.max(most, one), 0);
  const first = rows[filled.findIndex((one) => one * 5 >= width * 3)];
  return first &&
    first.cells.every((cell) => typeof cell === 'string') &&
    !first.cells.some((cell) => isSomeDay(textOf(cell)))
    ? first.row
    : null;
}
/** The columns by the names of the heading; by their letter where the file has
 * no heading, and where two have one name. */
export function statementColumns(rows: StatementRows): readonly Column[] {
  const row = headingOf(rows);
  const heading = rows.find((one) => one.row === row);
  const width = rows.reduce(
    (most, { cells }) => Math.max(most, cells.length),
    0,
  );
  const names = Array.from({ length: width }, (_, at) =>
    textOf(heading?.cells[at]).replaceAll(/\s+/gu, ' ').slice(0, 100),
  );
  return names.map((name, at) => ({
    at,
    name:
      name && names.indexOf(name) === names.lastIndexOf(name)
        ? name
        : `Column ${columnName(at + 1)}${name ? ` (${name})` : ''}`,
  }));
}
const linesIn = (rows: StatementRows): StatementRows => {
  const heading = headingOf(rows);
  return rows.filter(
    ({ row, cells }) =>
      (heading === null || row > heading) &&
      cells.some(
        (cell) => textOf(cell) || (typeof cell !== 'string' && 'bad' in cell),
      ),
  );
};
const readAmount = (
  cell: KeptCell | undefined,
  numbers: NumberStyle,
): ExactDecimal | null =>
  typeof cell === 'object' && 'n' in cell
    ? parseStoredNumber(cell.n)
    : (parseAmount(textOf(cell), numbers)?.value ?? null);

/** What the files of this shape most likely mean, and what they leave open. A
 * proposal: the person reads it before a line comes in. */
export function proposeLayout(table: StatementRows): {
  readonly layout: Partial<StatementLayout>;
  readonly open: readonly LayoutQuestion[];
} {
  const rows = linesIn(table);
  // Before every cell is tried in every way there is.
  if (rows.length > STATEMENT_LIMITS.lines) tooMany();
  const columns = statementColumns(table);
  const cellsOf = ({ at }: Column) =>
    rows.flatMap(({ cells }) => (textOf(cells[at]) ? [cells[at]!] : []));
  const styles = (Object.keys(DAY_STYLES) as DayStyle[]).map((style) => ({
    style,
    fits: (column: Column) => {
      const cells = cellsOf(column);
      return (
        cells.length > 0 &&
        cells.every((cell) => statementDay(textOf(cell), style) !== null)
      );
    },
  }));
  const isDay = (column: Column) => styles.some(({ fits }) => fits(column));
  const isMoney = (column: Column) => {
    const cells = cellsOf(column);
    return (
      !isDay(column) &&
      (['dot', 'comma'] as const).some(
        (numbers) =>
          cells.length > 0 &&
          cells.every((cell) => readAmount(cell, numbers) !== null),
      )
    );
  };
  const find = (of: readonly Column[], words: RegExp) =>
    of.find(({ name }) => words.test(name));
  const days = columns.filter(isDay);
  const money = columns.filter(isMoney);
  const rest = columns.filter(
    (one) => !days.includes(one) && cellsOf(one).length > 0,
  );
  const day =
    find(days, /post|book|value/iu) ?? find(days, /date|day/iu) ?? days[0];
  const amount = find(money, /^amount|betrag|montant|^value$/iu);
  const out = find(money, /withdraw|debit|paid out|money out|charge/iu);
  const into = find(money, /deposit|credit|paid in|money in|payment/iu);
  const words = find(
    rest.filter((one) => !money.includes(one)),
    /descr|payee|memo|detail|narrative|name|text/iu,
  );
  const fitting = day ? styles.filter(({ fits }) => fits(day)) : [];
  // The same in every style that fits: nothing is left to ask.
  const same =
    day &&
    fitting.length > 0 &&
    cellsOf(day).every(
      (cell) =>
        new Set(fitting.map(({ style }) => statementDay(textOf(cell), style)))
          .size === 1,
    );
  const sums = amount ? [amount] : out && into ? [out, into] : [];
  const readings = (['dot', 'comma'] as const).filter((numbers) =>
    sums.every((one) =>
      cellsOf(one).every((cell) => readAmount(cell, numbers) !== null),
    ),
  );
  const alike =
    readings.length === 2 &&
    sums.every((one) =>
      cellsOf(one).every((cell) => {
        const [a, b] = readings.map((numbers) =>
          normalize(readAmount(cell, numbers)!),
        );
        return a!.units === b!.units && a!.scale === b!.scale;
      }),
    );
  const numbers =
    readings.length === 1 || alike ? (readings[0] ?? 'dot') : undefined;
  const style = fitting.length === 1 || same ? fitting[0]?.style : undefined;
  return {
    layout: {
      ...(day && { day: day.name }),
      ...(style && { days: style }),
      ...(words && { words: [words.name] }),
      ...(amount
        ? { amount: amount.name }
        : out && into && { out: out.name, in: into.name }),
      ...(numbers && { numbers }),
    },
    open: [
      ...(day && words && sums.length ? [] : (['columns'] as const)),
      ...(day && !style ? (['days'] as const) : []),
      ...(sums.length && !numbers ? (['numbers'] as const) : []),
    ],
  };
}

/** Whether what was said of an account still names the columns of this file. */
export const layoutFits = (layout: StatementLayout, table: StatementRows) => {
  const names = new Set(statementColumns(table).map(({ name }) => name));
  return [
    layout.day,
    layout.amount,
    layout.out,
    layout.in,
    layout.number,
    ...layout.words,
  ].every((name) => name === undefined || names.has(name));
};

/** Every line of a table, in the order of the file; or no line at all. */
export function statementOfTable(
  table: StatementRows,
  layout: StatementLayout,
  places: number,
): StatementFile {
  const columns = statementColumns(table);
  const at = (name: string) =>
    columns.find((one) => one.name === name)?.at ??
    refuseStatement(`This file has no column “${name}”.`);
  const { amount: one, out, in: into } = layout;
  if ((one === undefined) === (out === undefined && into === undefined))
    refuseStatement(
      'Choose one column for the amount, or one for money out and one for money in.',
    );
  if (one === undefined && (out === undefined || into === undefined))
    refuseStatement('Choose both columns: money out and money in.');
  if (!layout.words.length || layout.words.length > 2)
    refuseStatement('Choose one or two columns for the words of a line.');
  const day = at(layout.day);
  const words = layout.words.map(at);
  const number = layout.number === undefined ? null : at(layout.number);
  const rows = linesIn(table);
  if (rows.length > STATEMENT_LIMITS.lines) tooMany();
  const empty: number[] = [];
  const lines: StatementLine[] = [];
  const money = (
    cells: readonly KeptCell[],
    place: number,
    row: number,
  ): bigint | null => {
    const cell = cells[place];
    const text = textOf(cell);
    if (!text) {
      if (typeof cell === 'object' && 'bad' in cell)
        refuseStatement(
          `Row ${String(row)}: the amount is a formula or an error without a value.`,
          row,
        );
      return null;
    }
    const value = readAmount(cell, layout.numbers);
    if (!value)
      return refuseStatement(
        `Row ${String(row)}: “${text.slice(0, 60)}” is no amount.`,
        row,
      );
    return (
      toMinorUnits(value, places) ??
      refuseStatement(
        `Row ${String(row)}: “${text.slice(0, 60)}” has more than ${String(places)} decimals.`,
        row,
      )
    );
  };
  for (const { row, cells } of rows) {
    const written = textOf(cells[day]);
    const on = statementDay(written, layout.days);
    if (on === null)
      return refuseStatement(
        written
          ? `Row ${String(row)}: “${written.slice(0, 60)}” is no day as ${DAY_STYLES[layout.days]}.`
          : `Row ${String(row)} has no day. If it is no line of the statement, take it out of the file.`,
        row,
      );
    let units: bigint | null;
    if (one !== undefined) {
      units = money(cells, at(one), row);
      if (units === null)
        return refuseStatement(`Row ${String(row)} has no amount.`, row);
      if (layout.plainIsOut) units = -units;
    } else {
      const [a, b] = [
        money(cells, at(out!), row),
        money(cells, at(into!), row),
      ];
      // A minus in a column that has its side already can mean two things.
      if ((a ?? 0n) < 0n || (b ?? 0n) < 0n)
        refuseStatement(
          `Row ${String(row)}: a minus stands in a column of money out or in. Which way it went cannot be told.`,
          row,
        );
      if (a && b)
        refuseStatement(
          `Row ${String(row)} has both money out and money in.`,
          row,
        );
      if (a === null && b === null)
        return refuseStatement(`Row ${String(row)} has no amount.`, row);
      units = a ? -a : (b ?? 0n);
    }
    if (units === 0n) {
      empty.push(row);
      continue;
    }
    lines.push({
      row,
      day: on,
      amount: units.toString(),
      words: statementWords(
        words.map((place) => textOf(cells[place])).join(' '),
        STATEMENT_LIMITS.words,
      ),
      number:
        number === null
          ? null
          : statementWords(textOf(cells[number]), STATEMENT_LIMITS.number) ||
            null,
    });
  }
  return { lines: ownNumbers(lines), empty, currency: null, closing: null };
}

export const tooMany = () =>
  refuseStatement(
    `A statement has at most ${STATEMENT_LIMITS.lines.toLocaleString('en-US')} lines here. Bring this file in in two parts.`,
  );
/** A number that stands twice in one file is the number of no line. */
export function ownNumbers(
  lines: readonly StatementLine[],
): readonly StatementLine[] {
  const times = new Map<string, number>();
  for (const { number } of lines)
    if (number) times.set(number, (times.get(number) ?? 0) + 1);
  return lines.map((line) =>
    line.number && times.get(line.number)! > 1
      ? { ...line, number: null }
      : line,
  );
}
/** An amount outside a column whose style was said (by a tag of a file, from a
 * paper, or typed), in minor units; null where it is none. `twoWays` where one
 * separator stands before three digits: 1,200 is a thousand and more, or 1.20.
 * Thousands never begin with a nothing, and a currency of three decimals writes
 * them after a point, so these two are clear. */
export function plainMinor(
  text: string,
  places: number,
): bigint | null | 'twoWays' {
  const [dot, comma] = [parseAmount(text, 'dot'), parseAmount(text, 'comma')];
  const read = text.includes(',') && !text.includes('.') ? comma : dot;
  if (!read) return null;
  if (dot && comma && !equal(dot.value, comma.value)) {
    const thousands = read === dot ? comma : dot;
    if (!thousands.leadingZero && !(places === 3 && read === dot))
      return 'twoWays';
  }
  return toMinorUnits(read.value, places);
}
