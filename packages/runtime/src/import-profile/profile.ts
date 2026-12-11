// AIM-1b: the code profiler of AI-IMPORT (docs/design-notes/AI-IMPORT.md
// section 3, "Code profile, per table"; design read amendments 1, 6, 7, 8).
//
// A pure function: parsed tables in, a JSON-ready description out. No model
// call, no database, no clock, no randomness; the same input gives the same
// output byte for byte. It reads only the FileTable shape named in
// ./file-table.ts.
//
// What it promises, each held by a test in test/unit/import-profile.test.ts:
// - amounts are exact decimals (bigint digits and a scale), never Number;
// - report title rows, group headers, subtotal and grand-total rows are told
//   apart from data by a "Total" label AND an arithmetic check, never one alone;
// - every money column says gross, open or unknown, and whether the file's own
//   total row exists and agrees with the rows;
// - a date that could be day-first or month-first is reported ambiguous, never
//   guessed;
// - a table with no source key is flagged as having no stable row identity;
// - a secret-shaped column keeps only its index and name: no samples, no
//   counts, no totals, no relation, no key.

import { CURRENCY_MINOR_UNITS_V0 } from '../../../canonical-model/src/constants.js';
import {
  add,
  equal,
  normalize,
  parseAmount,
  parseStoredNumber,
  toDecimalString,
  toMinorUnits,
  ZERO,
  type ExactDecimal,
  type NumberStyle,
} from './exact-decimal.js';
import {
  cellText,
  FILE_TABLE_LIMITS,
  type FileTable,
  type FileTableCell,
} from './file-table.js';

export interface ProfileOptions {
  /** The company's currency, used when neither the cell nor a currency column says. */
  readonly companyCurrency: string;
  /** Minor-unit exponents; defaults to the canonical CURRENCY_MINOR_UNITS_V0. */
  readonly currencyExponents?: Readonly<Record<string, number>>;
}

export interface ProfileInput {
  /** The caller's stable id for the table (file digest + sheet in AIM-1a). */
  readonly id: string;
  readonly table: FileTable;
}

export type ColumnType =
  | 'empty'
  | 'text'
  | 'choiceLike'
  | 'integer'
  | 'decimal'
  | 'money'
  | 'date'
  | 'boolean';

export type DateOrder = 'iso' | 'dayFirst' | 'monthFirst' | 'ambiguous';
export type MoneyRole = 'gross' | 'open' | 'unknown';

export interface MoneyTotal {
  readonly currency: string;
  /** Exact decimal sum of the data rows. */
  readonly sum: string;
  /** The sum in the currency's minor units; null when a value has more decimals or the currency is unknown. */
  readonly minorUnits: string | null;
  readonly rows: number;
}

export interface MoneyColumn {
  readonly role: MoneyRole;
  readonly totals: readonly MoneyTotal[];
  /** The file's own grand-total row for this column, if the file has one. */
  readonly ownTotal: {
    readonly row: number;
    readonly value: string;
    readonly agrees: boolean;
  } | null;
}

export interface SecretColumnProfile {
  readonly index: number;
  readonly name: string;
  readonly secret: true;
}

export interface DataColumnProfile {
  readonly index: number;
  readonly name: string;
  readonly secret: false;
  readonly type: ColumnType;
  readonly filled: number;
  readonly distinct: number;
  readonly maxLength: number;
  readonly samples: readonly string[];
  readonly leadingZeroes: boolean;
  readonly numberStyle: NumberStyle | 'ambiguous' | null;
  readonly scale: number | null;
  readonly dateOrder: DateOrder | null;
  readonly money: MoneyColumn | null;
}

export type ColumnProfile = SecretColumnProfile | DataColumnProfile;

export type ExcludedRowKind =
  | 'title'
  | 'blank'
  | 'groupHeader'
  | 'subtotal'
  | 'grandTotal'
  | 'totalMismatch';

export type BadRowReason =
  | 'wrongColumnCount'
  | 'typeMiss'
  | 'negativeQuantity'
  | 'amountScale'
  | 'blankKey'
  | 'totalMismatch';

export interface BadRow {
  readonly row: number;
  readonly reason: BadRowReason;
  readonly column: number | null;
}

export interface CandidateKey {
  readonly columns: readonly number[];
  /** No blank and no duplicate after case and space folding. */
  readonly strict: boolean;
  readonly blanks: number;
  readonly duplicateRows: number;
}

export type RowIdentity =
  | { readonly stable: true; readonly key: readonly number[] }
  | { readonly stable: false; readonly reason: 'noSourceKey' };

export interface DuplicateGroups {
  readonly exactRows: readonly (readonly number[])[];
  readonly sameKey: readonly {
    readonly value: string;
    readonly rows: readonly number[];
  }[];
  readonly sameKeyFolded: readonly {
    readonly values: readonly string[];
    readonly rows: readonly number[];
  }[];
}

export type TableFlag =
  | 'noHeader'
  | 'duplicateHeader'
  | 'noStableRowIdentity'
  | 'ownTotalDisagrees'
  | 'numberStyleAmbiguous'
  | 'dateOrderAmbiguous';

export interface TableProfile {
  readonly id: string;
  readonly sheet: string;
  readonly headerRow: number | null;
  readonly columns: readonly ColumnProfile[];
  readonly dataRows: readonly number[];
  readonly excludedRows: readonly {
    readonly row: number;
    readonly kind: ExcludedRowKind;
  }[];
  readonly badRows: readonly BadRow[];
  readonly candidateKeys: readonly CandidateKey[];
  readonly rowIdentity: RowIdentity;
  readonly duplicates: DuplicateGroups;
  readonly hasOwnTotalRow: boolean;
  readonly flags: readonly TableFlag[];
}

export interface CandidateRelation {
  readonly from: { readonly table: string; readonly column: number };
  readonly to: { readonly table: string; readonly column: number };
  readonly distinct: number;
  readonly contained: number;
  /** Source values with no match in the key column (first 20, first-seen order). */
  readonly misses: readonly string[];
}

export interface ImportProfile {
  readonly tables: readonly TableProfile[];
  readonly relations: readonly CandidateRelation[];
}

export class ImportProfileLimitError extends Error {
  readonly code = 'aiImport.tooManyRows' as const;
}

// --- vocabulary (data, not first-party names; amendment 1) ------------------

const TOTAL_LABEL = /^(?:grand\s+)?total\b|\btotal$/iu;
const OPEN_WORDS =
  /\b(?:open|balance|due|outstanding|remaining|residual|unpaid|owing)\b/iu;
const GROSS_WORDS = /\b(?:amount|gross|original|total|subtotal)\b/iu;
const MONEY_WORDS =
  /\b(?:amount|price|cost|total|subtotal|balance|due|open|gross|net|paid|value|debit|credit|tax|fee|charge)\b/iu;
const QUANTITY_WORDS = /\b(?:qty|quantity|count|counted|on\s*hand)\b/iu;
const KEY_WORDS = /\b(?:id|code|key|sku|no|num|number|ref|reference)\b|#/iu;
const CURRENCY_HEADER = /^(?:currency|ccy|cur|currency\s+code)$/iu;
// INTEGRATIONS note I3: one secret-shape classifier. Matched on whole name
// tokens so "Business" never reads as "sin"; INT-3 adopts or replaces it.
const SECRET_TOKENS = new Set([
  'token',
  'secret',
  'password',
  'passwd',
  'apikey',
  'authorization',
  'signature',
  'card',
  'iban',
  'ssn',
  'sin',
]);

const MAX_SAMPLES = 3;
const MAX_SAMPLE_LENGTH = 64;
const MAX_CHOICES = 20;
const MAX_MISSES_LISTED = 20;

// --- small helpers -----------------------------------------------------------

export function fold(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

function nameTokens(name: string): string[] {
  const tokens = name
    .replace(/([a-z])([A-Z])/gu, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/u)
    .filter((token) => token !== '');
  const joined: string[] = [...tokens];
  for (let index = 0; index + 1 < tokens.length; index += 1) {
    joined.push(`${tokens[index]}${tokens[index + 1]}`);
  }
  return joined;
}

export function isSecretShapedName(name: string): boolean {
  return nameTokens(name).some((token) => SECRET_TOKENS.has(token));
}

function luhn(digits: string): boolean {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits.charAt(digits.length - 1 - index));
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

export function isSecretShapedValue(value: string): boolean {
  const text = value.trim();
  if (
    /^[A-Za-z0-9+/=_-]{24,}$/u.test(text) &&
    /[0-9]/u.test(text) &&
    /[A-Za-z]/u.test(text)
  ) {
    return true;
  }
  if (/^[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}$/u.test(text)) {
    return true;
  }
  if (/^[\d -]+$/u.test(text)) {
    const digits = text.replace(/[ -]/gu, '');
    if (digits.length >= 13 && digits.length <= 19 && luhn(digits)) return true;
  }
  return false;
}

interface DateParts {
  readonly first: number;
  readonly second: number;
  readonly year: number;
}

const SLASH_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/u;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;

function validDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= (lengths[month - 1] ?? 0);
}

function slashDate(text: string): DateParts | null {
  const match = SLASH_DATE.exec(text);
  if (match === null) return null;
  return {
    first: Number(match[1]),
    second: Number(match[2]),
    year: Number(match[3]),
  };
}

function isIsoDate(text: string): boolean {
  const match = ISO_DATE.exec(text);
  return (
    match !== null &&
    validDate(Number(match[1]), Number(match[2]), Number(match[3]))
  );
}

/**
 * Day-first or month-first only when the values themselves prove it; when
 * both readings are valid for every value the order is ambiguous (never guessed).
 */
export function dateOrderOf(parts: readonly DateParts[]): DateOrder {
  if (parts.length === 0) return 'iso';
  const dayFirst = parts.every((p) => validDate(p.year, p.second, p.first));
  const monthFirst = parts.every((p) => validDate(p.year, p.first, p.second));
  if (dayFirst && !monthFirst) return 'dayFirst';
  if (monthFirst && !dayFirst) return 'monthFirst';
  return 'ambiguous';
}

function numberStyleOf(texts: readonly string[]): NumberStyle | 'ambiguous' {
  let dot = 0;
  let comma = 0;
  let differ = 0;
  for (const text of texts) {
    const byDot = parseAmount(text, 'dot');
    const byComma = parseAmount(text, 'comma');
    if (byDot !== null) dot += 1;
    if (byComma !== null) comma += 1;
    if (
      byDot !== null &&
      byComma !== null &&
      !equal(normalize(byDot.value), normalize(byComma.value))
    ) {
      differ += 1;
    }
  }
  if (differ > 0 && dot === comma) return 'ambiguous';
  return comma > dot ? 'comma' : 'dot';
}

function readNumber(
  cell: FileTableCell | undefined,
  text: string,
  style: NumberStyle,
): ExactDecimal | null {
  if (cell?.kind === 'number') return parseStoredNumber(text);
  return parseAmount(text, style)?.value ?? null;
}

/** At most one in twenty non-empty values may miss a column's type. */
function mostlyFits(fits: number, total: number): boolean {
  return fits > 0 && (total - fits) * 20 <= total;
}

function groupBy<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group === undefined) groups.set(key, [item]);
    else group.push(item);
  }
  return groups;
}

// --- one table -----------------------------------------------------------------

interface Line {
  readonly row: number;
  readonly cells: readonly FileTableCell[];
  readonly texts: readonly string[];
}

interface Analysis {
  readonly profile: TableProfile;
  /** For relations: per non-secret column, folded value -> first original value. */
  readonly values: ReadonlyMap<number, ReadonlyMap<string, string>>;
}

function nonEmptyCount(line: Line): number {
  return line.texts.filter((text) => text !== '').length;
}

function isHeaderShaped(line: Line): boolean {
  const filled = line.texts.filter((text) => text !== '');
  return (
    filled.length >= 2 &&
    line.cells.every(
      (cell, index) =>
        cell.kind === 'empty' ||
        (cell.kind === 'text' &&
          parseAmount(line.texts[index] ?? '', 'dot') === null &&
          slashDate(line.texts[index] ?? '') === null &&
          !isIsoDate(line.texts[index] ?? '')),
    )
  );
}

function findHeader(lines: readonly Line[], declared: number | null): number {
  if (declared !== null) {
    const index = lines.findIndex((line) => line.row === declared);
    if (index < 0)
      throw new RangeError(`header row ${declared} is not in the table`);
    return index;
  }
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as Line;
    const followed = lines
      .slice(index + 1)
      .some((next) => nonEmptyCount(next) > 0);
    if (isHeaderShaped(line) && followed) return index;
  }
  return lines.findIndex((line) => nonEmptyCount(line) > 0);
}

function analyseTable(input: ProfileInput, options: ProfileOptions): Analysis {
  const { table } = input;
  if (table.rows.length > FILE_TABLE_LIMITS.rows) {
    throw new ImportProfileLimitError(
      `${table.sheet}: more than ${FILE_TABLE_LIMITS.rows} rows`,
    );
  }
  if (table.rows.some((row) => row.cells.length > FILE_TABLE_LIMITS.columns)) {
    throw new ImportProfileLimitError(
      `${table.sheet}: more than ${FILE_TABLE_LIMITS.columns} columns`,
    );
  }
  const lines: Line[] = table.rows.map((row) => ({
    row: row.row,
    cells: row.cells,
    texts: row.cells.map(cellText),
  }));
  const flags = new Set<TableFlag>();
  const excluded: { row: number; kind: ExcludedRowKind }[] = [];
  const badRows: BadRow[] = [];

  const headerIndex = findHeader(lines, table.headerRow);
  const header = headerIndex >= 0 ? (lines[headerIndex] as Line) : null;
  if (header === null) flags.add('noHeader');
  for (const line of lines.slice(0, Math.max(headerIndex, 0))) {
    excluded.push({
      row: line.row,
      kind: nonEmptyCount(line) === 0 ? 'blank' : 'title',
    });
  }
  const headerTexts = header?.texts ?? [];
  let width = 0;
  headerTexts.forEach((text, index) => {
    if (text !== '') width = index + 1;
  });
  const names = Array.from(
    { length: width },
    (_, index) => headerTexts[index] || `Column ${index + 1}`,
  );
  if (new Set(names.map(fold)).size !== names.length) {
    flags.add('duplicateHeader');
  }

  const candidates: Line[] = [];
  for (const line of header === null ? [] : lines.slice(headerIndex + 1)) {
    if (nonEmptyCount(line) === 0)
      excluded.push({ row: line.row, kind: 'blank' });
    else candidates.push(line);
  }

  // Preliminary number reading per column, to recognise total rows.
  const styles = names.map((_, column) =>
    numberStyleOf(
      candidates
        .filter((line) => line.cells[column]?.kind === 'text')
        .map((line) => line.texts[column] ?? '')
        .filter((text) => text !== ''),
    ),
  );
  const numberAt = (line: Line, column: number): ExactDecimal | null => {
    const style = styles[column];
    if (style === undefined || style === 'ambiguous') return null;
    return readNumber(line.cells[column], line.texts[column] ?? '', style);
  };

  // Total rows: a "Total" label as the first filled cell, every other filled
  // cell a number, and the numbers equal a sum of the rows above.
  const labelIndex = (line: Line) =>
    line.texts.findIndex((text) => text !== '');
  const totalShaped = candidates.map((line) => {
    const label = labelIndex(line);
    if (!TOTAL_LABEL.test(line.texts[label] ?? '')) return false;
    const others = line.texts
      .map((text, column) => ({ text, column }))
      .filter(({ text, column }) => text !== '' && column !== label);
    return (
      others.length > 0 &&
      others.every(({ column }) => numberAt(line, column) !== null)
    );
  });
  const kinds: ('data' | ExcludedRowKind)[] = candidates.map(() => 'data');
  const totalAgrees = new Map<number, boolean>();
  let segment: Line[] = [];
  const above: Line[] = [];
  candidates.forEach((line, index) => {
    if (!totalShaped[index]) {
      segment.push(line);
      above.push(line);
      return;
    }
    const columns = line.texts
      .map((text, column) => ({ text, column }))
      .filter(({ text, column }) => text !== '' && column !== labelIndex(line))
      .map(({ column }) => column);
    const sumOf = (rows: readonly Line[], column: number) =>
      rows.reduce((sum, row) => add(sum, numberAt(row, column) ?? ZERO), ZERO);
    const agreesWith = (rows: readonly Line[]) =>
      rows.length > 0 &&
      columns.every((column) =>
        equal(numberAt(line, column) ?? ZERO, sumOf(rows, column)),
      );
    const dataFollows = candidates
      .slice(index + 1)
      .some((_, offset) => !totalShaped[index + 1 + offset]);
    if (agreesWith(above) && !dataFollows) {
      kinds[index] = 'grandTotal';
      totalAgrees.set(index, true);
    } else if (agreesWith(segment)) {
      kinds[index] = 'subtotal';
    } else if (!dataFollows && !totalShaped.slice(index + 1).includes(true)) {
      kinds[index] = 'grandTotal';
      totalAgrees.set(index, false);
    } else {
      kinds[index] = 'totalMismatch';
      badRows.push({ row: line.row, reason: 'totalMismatch', column: null });
    }
    segment = [];
  });
  // Only the last agreeing grand total is the file's own; an earlier one that
  // also summed everything above it was a single group's subtotal.
  const grandIndexes = kinds.flatMap((kind, index) =>
    kind === 'grandTotal' ? [index] : [],
  );
  for (const index of grandIndexes.slice(0, -1)) kinds[index] = 'subtotal';
  const grandIndex = grandIndexes.at(-1);
  if (kinds.includes('subtotal')) {
    candidates.forEach((line, index) => {
      if (kinds[index] === 'data' && nonEmptyCount(line) === 1) {
        kinds[index] = 'groupHeader';
      }
    });
  }
  const data: Line[] = [];
  candidates.forEach((line, index) => {
    const kind = kinds[index] ?? 'data';
    if (kind === 'data') data.push(line);
    else excluded.push({ row: line.row, kind });
  });
  excluded.sort((left, right) => left.row - right.row);
  const grandLine =
    grandIndex === undefined ? undefined : candidates[grandIndex];
  if (grandIndex !== undefined && totalAgrees.get(grandIndex) === false) {
    flags.add('ownTotalDisagrees');
  }

  for (const line of data) {
    if (line.texts.slice(width).some((text) => text !== '')) {
      badRows.push({ row: line.row, reason: 'wrongColumnCount', column: null });
    }
  }

  // Columns.
  const currencyColumn = names.findIndex((name) => CURRENCY_HEADER.test(name));
  const exponents = options.currencyExponents ?? CURRENCY_MINOR_UNITS_V0;
  const values = new Map<number, Map<string, string>>();
  const columns: ColumnProfile[] = names.map((name, column) => {
    const filled = data.filter((line) => (line.texts[column] ?? '') !== '');
    const texts = filled.map((line) => line.texts[column] ?? '');
    if (
      isSecretShapedName(name) ||
      texts.some((text) => isSecretShapedValue(text))
    ) {
      return { index: column, name, secret: true };
    }
    const distinctValues = new Map<string, string>();
    for (const text of texts) {
      if (!distinctValues.has(fold(text))) distinctValues.set(fold(text), text);
    }
    values.set(column, distinctValues);
    const exactDistinct = [...new Set(texts)];
    const base = {
      index: column,
      name,
      secret: false as const,
      filled: filled.length,
      distinct: exactDistinct.length,
      maxLength: texts.reduce(
        (max, text) => Math.max(max, [...text].length),
        0,
      ),
      samples: exactDistinct
        .slice(0, MAX_SAMPLES)
        .map((text) => [...text].slice(0, MAX_SAMPLE_LENGTH).join('')),
    };
    const plain = {
      leadingZeroes: false,
      numberStyle: null,
      scale: null,
      dateOrder: null,
      money: null,
    };
    const misses = (fits: (line: Line) => boolean) => {
      for (const line of filled) {
        if (!fits(line)) {
          badRows.push({ row: line.row, reason: 'typeMiss', column });
        }
      }
    };
    if (filled.length === 0) return { ...base, ...plain, type: 'empty' };

    const isBoolean = (line: Line) =>
      line.cells[column]?.kind === 'boolean' ||
      /^(?:true|false|yes|no)$/iu.test(line.texts[column] ?? '');
    if (mostlyFits(filled.filter(isBoolean).length, filled.length)) {
      misses(isBoolean);
      return { ...base, ...plain, type: 'boolean' };
    }

    const isDate = (line: Line) => {
      const text = line.texts[column] ?? '';
      if (line.cells[column]?.kind === 'date' || isIsoDate(text)) return true;
      const parts = slashDate(text);
      return (
        parts !== null &&
        (validDate(parts.year, parts.first, parts.second) ||
          validDate(parts.year, parts.second, parts.first))
      );
    };
    if (mostlyFits(filled.filter(isDate).length, filled.length)) {
      misses(isDate);
      const parts = filled
        .filter((line) => line.cells[column]?.kind !== 'date')
        .map((line) => slashDate(line.texts[column] ?? ''))
        .filter((part): part is DateParts => part !== null);
      const dateOrder = dateOrderOf(parts);
      if (dateOrder === 'ambiguous') flags.add('dateOrderAmbiguous');
      return { ...base, ...plain, type: 'date', dateOrder };
    }

    const style = styles[column] ?? 'dot';
    if (style === 'ambiguous') {
      flags.add('numberStyleAmbiguous');
      return { ...base, ...plain, type: 'text', numberStyle: 'ambiguous' };
    }
    const amounts = filled.map((line) => {
      const cell = line.cells[column];
      const text = line.texts[column] ?? '';
      if (cell?.kind === 'number') {
        const value = parseStoredNumber(text);
        return value === null
          ? null
          : { value, currency: null, marked: false, leadingZero: false };
      }
      return parseAmount(text, style);
    });
    const fits = amounts.filter((amount) => amount !== null).length;
    if (mostlyFits(fits, filled.length)) {
      const read = amounts.flatMap((amount, index) =>
        amount === null ? [] : [{ amount, line: filled[index] as Line }],
      );
      if (read.some(({ amount }) => amount.leadingZero)) {
        return {
          ...base,
          ...plain,
          type: 'text',
          leadingZeroes: true,
        };
      }
      misses((line) => amounts[filled.indexOf(line)] !== null);
      const scale = read.reduce(
        (max, { amount }) => Math.max(max, amount.value.scale),
        0,
      );
      if (QUANTITY_WORDS.test(name)) {
        for (const { amount, line } of read) {
          if (amount.value.units < 0n) {
            badRows.push({ row: line.row, reason: 'negativeQuantity', column });
          }
        }
      }
      const isMoney =
        MONEY_WORDS.test(name) || read.some(({ amount }) => amount.marked);
      if (!isMoney) {
        return {
          ...base,
          ...plain,
          type: scale === 0 ? 'integer' : 'decimal',
          numberStyle: style,
          scale,
        };
      }
      const byCurrency = groupBy(read, ({ amount, line }) => {
        const fromColumn =
          currencyColumn >= 0 ? (line.texts[currencyColumn] ?? '') : '';
        return (
          amount.currency ??
          (/^[A-Za-z]{3}$/u.test(fromColumn)
            ? fromColumn.toUpperCase()
            : null) ??
          options.companyCurrency
        );
      });
      const totals: MoneyTotal[] = [...byCurrency.entries()]
        .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        .map(([currency, entries]) => {
          const exponent = Object.hasOwn(exponents, currency)
            ? (exponents as Record<string, number>)[currency]
            : undefined;
          let fitsScale = exponent !== undefined;
          for (const { amount, line } of entries) {
            if (
              exponent !== undefined &&
              toMinorUnits(amount.value, exponent) === null
            ) {
              fitsScale = false;
              badRows.push({ row: line.row, reason: 'amountScale', column });
            }
          }
          const sum = entries.reduce(
            (total, { amount }) => add(total, amount.value),
            ZERO,
          );
          const minor =
            fitsScale && exponent !== undefined
              ? toMinorUnits(sum, exponent)
              : null;
          return {
            currency,
            sum: toDecimalString(sum),
            minorUnits: minor === null ? null : minor.toString(),
            rows: entries.length,
          };
        });
      const role: MoneyRole = OPEN_WORDS.test(name)
        ? 'open'
        : GROSS_WORDS.test(name)
          ? 'gross'
          : 'unknown';
      let ownTotal: MoneyColumn['ownTotal'] = null;
      const ownValue =
        grandLine === undefined ? null : numberAt(grandLine, column);
      if (grandLine !== undefined && ownValue !== null) {
        const rowsSum = read.reduce(
          (total, { amount }) => add(total, amount.value),
          ZERO,
        );
        ownTotal = {
          row: grandLine.row,
          value: toDecimalString(ownValue),
          agrees: equal(ownValue, rowsSum),
        };
      }
      return {
        ...base,
        ...plain,
        type: 'money',
        numberStyle: style,
        scale,
        money: { role, totals, ownTotal },
      };
    }

    const type: ColumnType =
      exactDistinct.length <= MAX_CHOICES &&
      exactDistinct.length < filled.length
        ? 'choiceLike'
        : 'text';
    return { ...base, ...plain, type };
  });

  // Keys: single columns, then pairs when no single column is a key.
  // An integer column is a key only when its name says so: a unique count or
  // price in a short file is a coincidence, not an identity.
  const keyEligible = (types: readonly ColumnType[]) =>
    columns.filter(
      (column): column is DataColumnProfile =>
        !column.secret &&
        column.filled >= 2 &&
        types.includes(column.type) &&
        (column.type !== 'integer' || KEY_WORDS.test(column.name)),
    );
  const keyOf = (line: Line, keyColumns: readonly number[]) =>
    keyColumns.map((column) => fold(line.texts[column] ?? '')).join('\u0000');
  const measure = (keyColumns: readonly number[]): CandidateKey => {
    const blanks = data.filter((line) =>
      keyColumns.some((column) => (line.texts[column] ?? '') === ''),
    );
    const present = data.filter((line) => !blanks.includes(line));
    let duplicateRows = 0;
    for (const group of groupBy(present, (line) =>
      keyOf(line, keyColumns),
    ).values()) {
      duplicateRows += group.length - 1;
    }
    return {
      columns: keyColumns,
      strict: blanks.length === 0 && duplicateRows === 0,
      blanks: blanks.length,
      duplicateRows,
    };
  };
  const singles = keyEligible(['text', 'integer'])
    .map((column) => ({ column, key: measure([column.index]) }))
    .filter(
      ({ key }) =>
        key.strict ||
        ((key.blanks + key.duplicateRows) * 20 <= data.length &&
          data.length - key.blanks - key.duplicateRows >= 2),
    )
    .sort(
      (left, right) =>
        Number(KEY_WORDS.test(right.column.name)) -
          Number(KEY_WORDS.test(left.column.name)) ||
        left.column.index - right.column.index,
    )
    .map(({ key }) => key);
  const candidateKeys: CandidateKey[] = [...singles];
  if (candidateKeys.length === 0 && data.length >= 2) {
    const pairable = keyEligible(['text', 'integer', 'choiceLike']);
    for (let left = 0; left < pairable.length; left += 1) {
      for (let right = left + 1; right < pairable.length; right += 1) {
        const key = measure([
          (pairable[left] as DataColumnProfile).index,
          (pairable[right] as DataColumnProfile).index,
        ]);
        if (key.strict) candidateKeys.push(key);
      }
    }
  }
  const primary = candidateKeys[0];
  const rowIdentity: RowIdentity =
    primary === undefined
      ? { stable: false, reason: 'noSourceKey' }
      : { stable: true, key: primary.columns };
  if (!rowIdentity.stable) flags.add('noStableRowIdentity');
  if (primary !== undefined) {
    for (const line of data) {
      if (primary.columns.some((column) => (line.texts[column] ?? '') === '')) {
        badRows.push({ row: line.row, reason: 'blankKey', column: null });
      }
    }
  }

  // Duplicates.
  const exactRows = [
    ...groupBy(data, (line) =>
      JSON.stringify(line.texts.slice(0, Math.max(width, line.texts.length))),
    ).values(),
  ]
    .filter((group) => group.length > 1)
    .map((group) => group.map((line) => line.row));
  const sameKey: { value: string; rows: number[] }[] = [];
  const sameKeyFolded: { values: string[]; rows: number[] }[] = [];
  if (primary?.columns.length === 1) {
    const column = primary.columns[0] as number;
    const keyed = data.filter((line) => (line.texts[column] ?? '') !== '');
    for (const [value, group] of groupBy(
      keyed,
      (line) => line.texts[column] ?? '',
    )) {
      if (group.length > 1)
        sameKey.push({ value, rows: group.map((l) => l.row) });
    }
    for (const group of groupBy(keyed, (line) =>
      fold(line.texts[column] ?? ''),
    ).values()) {
      const spellings = [
        ...new Set(group.map((line) => line.texts[column] ?? '')),
      ];
      if (spellings.length > 1) {
        sameKeyFolded.push({
          values: spellings,
          rows: group.map((l) => l.row),
        });
      }
    }
  }

  badRows.sort(
    (left, right) =>
      left.row - right.row ||
      (left.column ?? -1) - (right.column ?? -1) ||
      (left.reason < right.reason ? -1 : left.reason > right.reason ? 1 : 0),
  );
  const flagOrder: readonly TableFlag[] = [
    'noHeader',
    'duplicateHeader',
    'noStableRowIdentity',
    'ownTotalDisagrees',
    'numberStyleAmbiguous',
    'dateOrderAmbiguous',
  ];
  return {
    profile: {
      id: input.id,
      sheet: table.sheet,
      headerRow: header?.row ?? null,
      columns,
      dataRows: data.map((line) => line.row),
      excludedRows: excluded,
      badRows,
      candidateKeys,
      rowIdentity,
      duplicates: { exactRows, sameKey, sameKeyFolded },
      hasOwnTotalRow: grandLine !== undefined,
      flags: flagOrder.filter((flag) => flags.has(flag)),
    },
    values,
  };
}

// --- many tables ---------------------------------------------------------------

/**
 * Profiles every table and lists candidate relations across them: a column
 * whose distinct values are (almost) all present in another table's
 * single-column candidate key. The misses are listed, never dropped.
 */
export function profileTables(
  inputs: readonly ProfileInput[],
  options: ProfileOptions,
): ImportProfile {
  const analyses = inputs.map((input) => analyseTable(input, options));
  const relations: CandidateRelation[] = [];
  for (const source of analyses) {
    for (const column of source.profile.columns) {
      if (
        column.secret ||
        !['text', 'integer', 'choiceLike'].includes(column.type)
      ) {
        continue;
      }
      const sourceValues = source.values.get(column.index);
      if (sourceValues === undefined) continue;
      for (const target of analyses) {
        if (target === source) continue;
        for (const key of target.profile.candidateKeys) {
          if (key.columns.length !== 1) continue;
          const keyColumn = key.columns[0] as number;
          const keyValues = target.values.get(keyColumn);
          if (keyValues === undefined) continue;
          const misses = [...sourceValues.entries()]
            .filter(([folded]) => !keyValues.has(folded))
            .map(([, original]) => original);
          const contained = sourceValues.size - misses.length;
          if (
            contained >= 2 &&
            (misses.length * 20 <= sourceValues.size || misses.length <= 1)
          ) {
            relations.push({
              from: { table: source.profile.id, column: column.index },
              to: { table: target.profile.id, column: keyColumn },
              distinct: sourceValues.size,
              contained,
              misses: misses.slice(0, MAX_MISSES_LISTED),
            });
          }
        }
      }
    }
  }
  return { tables: analyses.map((analysis) => analysis.profile), relations };
}
