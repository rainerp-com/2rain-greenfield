// EXCEL-OUT-1: the one place a download becomes an Excel file. Whoever writes a
// CSV gives its rows here as cells that say what each value is; the CSV is
// their text, and the Excel file keeps their kind. This file knows no list, no
// report and no record type.
import { writeXlsx, type XlsxCell } from './xlsx-writer.js';

export const EXCEL_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** One cell of a file. A bare string is words, or a code that only looks like
 * a number: it stays text in Excel. */
export type FileCell = string | XlsxCell;

const DECIMAL = /^-?\d+(?:\.\d+)?$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const CURRENCY = /^[A-Z]{3}$/u;
const MOST_DECIMALS = 10;

const decimals = (value: string) =>
  value.length -
  (value.indexOf('.') < 0 ? value.length : value.indexOf('.') + 1);

/** A figure with the decimals it was stored with; anything else stays words. */
export function figureCell(
  value: string | null,
  currency?: string | null,
): XlsxCell {
  if (value === null || value === '') return null;
  if (!DECIMAL.test(value)) return { kind: 'text', text: value };
  const scale = decimals(value);
  // More decimals than a format can say, such as an average: the figure alone.
  if (scale > MOST_DECIMALS) return { kind: 'number', value };
  return currency && CURRENCY.test(currency)
    ? { kind: 'money', amount: value, currency, scale }
    : { kind: 'number', value, scale };
}

/** A calendar day; anything else stays words. */
export function dayCell(value: string | null): XlsxCell {
  if (value === null || value === '') return null;
  const at = new Date(`${value}T00:00:00Z`);
  return DAY.test(value) &&
    Number.isFinite(at.getTime()) &&
    at.toISOString().startsWith(value)
    ? { kind: 'date', date: value }
    : { kind: 'text', text: value };
}

/** A stored moment as the clock of a zone shows it; UTC without a zone. */
export function momentCell(value: string, zone: string | null): XlsxCell {
  const at = new Date(value);
  if (!Number.isFinite(at.getTime())) return { kind: 'text', text: value };
  const part = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
      timeZone: zone ?? 'UTC',
    })
      .formatToParts(at)
      .map(({ type, value: text }) => [type, text]),
  );
  return {
    kind: 'datetime',
    local: `${part.year}-${part.month}-${part.day}T${part.hour}:${part.minute}:${part.second}`,
  };
}

/** The same cell as plain words, as a CSV carries it. */
export function fileText(cell: FileCell): string {
  if (cell === null || typeof cell === 'string') return cell ?? '';
  switch (cell.kind) {
    case 'text':
      return cell.text;
    case 'number':
      return cell.value;
    case 'money':
      return cell.amount;
    case 'date':
      return cell.date;
    case 'datetime':
      return cell.local;
    case 'boolean':
      return cell.value ? 'Yes' : 'No';
  }
}

/** What Excel holds in one cell; a longer text says that it was cut. */
export const EXCEL_TEXT_LIMIT = 32_767;
const CUT = ' … (cut: one Excel cell holds 32,767 characters; the CSV has all)';

const typed = (cell: FileCell): XlsxCell => {
  const one: XlsxCell =
    typeof cell === 'string'
      ? cell === ''
        ? null
        : { kind: 'text', text: cell }
      : cell;
  return one?.kind === 'text' && one.text.length > EXCEL_TEXT_LIMIT
    ? {
        kind: 'text',
        text: one.text.slice(0, EXCEL_TEXT_LIMIT - CUT.length) + CUT,
      }
    : one;
};

/** Wide enough that no date shows as ####, and no wider than a screen. */
const widths = (rows: readonly (readonly XlsxCell[])[]): number[] => {
  const found: number[] = [];
  for (const row of rows)
    row.forEach((cell, at) => {
      const length =
        cell?.kind === 'datetime' ? 19 : Math.min(58, fileText(cell).length);
      found[at] = Math.max(found[at] ?? 10, length + 2);
    });
  return Array.from(found, (width) => width ?? 12);
};

const sheetName = (title: string): string =>
  title
    .replaceAll(/[\\/?*[\]:\p{Cc}]/gu, ' ')
    .slice(0, 31)
    .replaceAll(/^['\s]+|['\s]+$/gu, '')
    .replace(/^(history|about)$/iu, '$1 list') || 'Data';

export interface ExcelFile {
  /** What it is: names the first sheet and heads the second. */
  readonly title: string;
  /** The table, row by row. */
  readonly rows: readonly (readonly FileCell[])[];
  /** The day, the company, the filter: one row each, on the second sheet. */
  readonly about: readonly (readonly FileCell[])[];
}

/** Whoever calls has bounded the rows already, as for its CSV. */
const MOST_BYTES = 256 * 1024 * 1024;

export function excelFile({ title, rows, about }: ExcelFile): Buffer {
  const table = rows.map((row) => row.map(typed));
  const said = [[title], ...about].map((row) => row.map(typed));
  return writeXlsx(
    [
      { name: sheetName(title), rows: table, widths: widths(table) },
      { name: 'About', rows: said, widths: widths(said) },
    ],
    { maxBytes: MOST_BYTES },
  );
}
