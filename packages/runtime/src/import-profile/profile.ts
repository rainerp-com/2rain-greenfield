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
  ISO_4217_CODES,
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
  /** EXCEL-IN-1: rows one table may have, where a caller takes more than 500. */
  readonly rows?: number;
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
    /** null: the column holds more than one currency and the total row names none. */
    readonly agrees: boolean | null;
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
  | 'totalMismatch'
  /** A filled currency cell that is not an ISO code: kept out of every total. */
  | 'currencyUnreadable'
  /** The cell's own currency and the currency column disagree: kept out of every total. */
  | 'currencyConflict'
  /** A data row that looks like a total (label, or every number is a sum of the rows above). */
  | 'possibleTotalRow';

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
  | { readonly stable: false; readonly reason: 'noSourceKey' }
  /** The best key has blanks or duplicates, or no column names itself a key. */
  | {
      readonly stable: false;
      readonly reason: 'keyNotUnique' | 'keyNotNamed';
      readonly key: readonly number[];
    };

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
  | 'headerUncertain'
  | 'duplicateHeader'
  | 'noStableRowIdentity'
  | 'ownTotalDisagrees'
  | 'mixedCurrencyTotal'
  | 'possibleTotalRow'
  | 'currencyDefaulted'
  | 'secretShapedValues'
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
  constructor(
    readonly code: 'aiImport.tooManyRows' | 'aiImport.tooManyColumns',
    message: string,
  ) {
    super(message);
  }
}

// --- vocabulary (data, not first-party names; amendment 1) ------------------

// Total, Totals, Subtotal, Sub-total, Sub total, Grand Total, Sum (finding 1).
const TOTAL_LABEL =
  /^(?:grand\s*)?(?:sub[\s-]*)?totals?\b|\b(?:sub[\s-]*)?totals?$|^sum\b/iu;
// Money roles (finding 4): a strong word decides; a bare Amount/Total decides
// gross only beside an open column, a bare Balance open only beside a gross
// column; any qualifying word makes the role unknown. Never guessed.
const OPEN_WORDS =
  /\b(?:open|due|outstanding|remaining|residual|unpaid|owing)\b/iu;
const BARE_OPEN_WORDS = /\bbalance\b/iu;
const GROSS_WORDS = /\b(?:gross|original)\b|\binvoice\s+amount\b/iu;
const BARE_GROSS_WORDS = /\b(?:amount|total|subtotal)\b/iu;
const ROLE_QUALIFIERS =
  /\b(?:paid|tax|taxes|discount|credit|debit|net|fee|fees|qty|quantity|hours|hrs|rate|deposit|limit)\b/iu;
const MONEY_WORDS =
  /\b(?:amount|price|cost|total|subtotal|balance|due|open|gross|net|paid|value|debit|credit|tax|fee|charge)\b/iu;
// Quantity words beat money words for typing (Total Qty is not money).
const QUANTITY_WORDS =
  /\b(?:qty|quantity|count|counted|on\s*hand|hours|hrs|units|pcs)\b/iu;
const KEY_WORDS =
  /\b(?:id|code|key|sku|no|num|number|ref|reference|acct|account|unit|invoice|contract|order|line)\b|#/iu;
export const isTotalLabel = (text: string) => TOTAL_LABEL.test(text.trim());
const CURRENCY_HEADER = /^(?:currency|ccy|cur|currency\s+code)$/iu;
// INTEGRATIONS note I3 (substring match), plus lockbox/passcode: one
// secret-shape classifier; INT-3 adopts or replaces it (finding 5). The
// unambiguous stems match anywhere in the folded name (Passwords,
// USERPASSWORD, accesstoken, "API Keys"); the short ones only as a whole
// name token, plural allowed, so Business, Discard and Since never match.
const SECRET_STEMS = [
  'token',
  'secret',
  'password',
  'passwd',
  'passcode',
  'apikey',
  'authorization',
  'signature',
  'iban',
  'creditcard',
  'cardnumber',
  'cardno',
  'lockbox',
  'driverlicen',
  'driverslicen',
];
// `dl` is a driver's licence number (AIM-0 gold: rental-repair "DL #").
const SECRET_TOKENS = new Set([
  'sin',
  'ssn',
  'card',
  'pin',
  'cvv',
  'cvc',
  'dl',
]);

const MAX_SAMPLES = 3;
const MAX_SAMPLE_LENGTH = 64;
const MAX_CHOICES = 20;
const MAX_MISSES_LISTED = 20;

// --- small helpers -----------------------------------------------------------

export function fold(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

export function isSecretShapedName(name: string): boolean {
  const lower = name.normalize('NFKC').toLowerCase();
  const squashed = lower.replace(/[^a-z0-9]+/gu, '');
  if (SECRET_STEMS.some((stem) => squashed.includes(stem))) return true;
  return name
    .normalize('NFKC')
    .replace(/([a-z])([A-Z])/gu, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/u)
    .some(
      (token) =>
        SECRET_TOKENS.has(token) ||
        (token.endsWith('s') && SECRET_TOKENS.has(token.slice(0, -1))),
    );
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

/** A value as the profile may publish it: a credential-shaped one never is. */
const SECRET_PLACEHOLDER = '(secret-shaped value)';
function published(value: string): string {
  return isSecretShapedValue(value) ? SECRET_PLACEHOLDER : value;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export function isSecretShapedValue(value: string): boolean {
  const text = value.trim();
  // A canonical UUID is a record id, not a credential (finding 8).
  if (UUID.test(text)) return false;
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
    // A card number: 15-19 digits, a card-network first digit, Luhn. An
    // EAN-13 barcode is 13 digits and never matches (finding 8).
    if (
      digits.length >= 15 &&
      digits.length <= 19 &&
      /^[2-6]/u.test(digits) &&
      luhn(digits)
    ) {
      return true;
    }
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
 * AI-IMPORT-S1: one cell as an ISO date in its column's proved order; null when
 * it is no date, or the order was never proved (never guessed).
 */
export function isoDateOf(
  text: string,
  order: DateOrder | null,
): string | null {
  if (isIsoDate(text)) return text;
  const parts = slashDate(text);
  if (!parts || (order !== 'dayFirst' && order !== 'monthFirst')) return null;
  const [day, month] =
    order === 'dayFirst'
      ? [parts.first, parts.second]
      : [parts.second, parts.first];
  return validDate(parts.year, month, day)
    ? `${parts.year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    : null;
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

type ParsedAmountLike = { readonly currency: string | null };

/**
 * Gross or open from the column name, never guessed (finding 4). A qualifier
 * (paid, tax, discount, credit, debit, net, fee, quantity, hours, rate...)
 * makes it unknown. A strong open word (open, due, outstanding...) or gross
 * word (gross, original, invoice amount) decides. A bare Amount/Total is gross
 * only beside an open money column; a bare Balance is open only beside a
 * gross money column (a bank statement's running Balance is unknown).
 */
function moneyRoles(
  money: readonly { readonly index: number; readonly name: string }[],
): Map<number, MoneyRole> {
  const strong = new Map<number, MoneyRole | 'bareGross' | 'bareOpen'>();
  for (const { index, name } of money) {
    if (ROLE_QUALIFIERS.test(name)) strong.set(index, 'unknown');
    else if (OPEN_WORDS.test(name)) strong.set(index, 'open');
    else if (GROSS_WORDS.test(name)) strong.set(index, 'gross');
    else if (BARE_OPEN_WORDS.test(name)) strong.set(index, 'bareOpen');
    else if (BARE_GROSS_WORDS.test(name)) strong.set(index, 'bareGross');
    else strong.set(index, 'unknown');
  }
  const has = (self: number, ...kinds: string[]) =>
    [...strong.entries()].some(
      ([index, kind]) => index !== self && kinds.includes(kind),
    );
  const roles = new Map<number, MoneyRole>();
  for (const [index, kind] of strong) {
    if (kind === 'bareGross')
      roles.set(index, has(index, 'open', 'bareOpen') ? 'gross' : 'unknown');
    else if (kind === 'bareOpen')
      roles.set(index, has(index, 'gross', 'bareGross') ? 'open' : 'unknown');
    else roles.set(index, kind);
  }
  return roles;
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

function widthOf(line: Line): number {
  let width = 0;
  line.texts.forEach((text, index) => {
    if (text !== '') width = index + 1;
  });
  return width;
}

/** Letters to `a`, digit runs to `9`: C-001 and C-002 share a shape, Code does not. */
function shapeOf(text: string): string {
  return text.replace(/\p{L}+/gu, 'a').replace(/\d+/gu, '9');
}

/**
 * True when a detected header row looks like the rows under it: a cell with a
 * digit whose shape is the shape of most of its column below (C-001 over
 * C-002), or a cell shaped like a credential (finding 6).
 */
function headerLooksLikeData(header: Line, below: readonly Line[]): boolean {
  const rows = below.filter((line) => nonEmptyCount(line) > 0).slice(0, 10);
  return header.texts.some((text, column) => {
    if (text === '') return false;
    if (isSecretShapedValue(text)) return true;
    if (!/\d/u.test(text)) return false;
    const shape = shapeOf(text);
    const same = rows.filter(
      (line) => shapeOf(line.texts[column] ?? '') === shape,
    ).length;
    return rows.length > 0 && same * 2 >= rows.length;
  });
}

/** The most common value; a tie goes to the larger. */
function modeOf(values: readonly number[]): number {
  const counts = new Map<number, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  let best = 0;
  let bestCount = 0;
  for (const [value, count] of counts) {
    if (count > bestCount || (count === bestCount && value > best)) {
      best = value;
      bestCount = count;
    }
  }
  return best;
}

interface HeaderChoice {
  readonly index: number;
  readonly uncertain: boolean;
}

/**
 * The header is a header-shaped row (two or more text cells, none a number or
 * a date) whose width matches the rows that follow; a title row of two text
 * cells above a wider table is not it (finding 15). When two rows qualify, or
 * none does and the first filled row is taken, or the row taken looks like
 * data, the choice is flagged `headerUncertain`, never silently made.
 */
function findHeader(
  lines: readonly Line[],
  declared: number | null,
): HeaderChoice {
  if (declared !== null) {
    const index = lines.findIndex((line) => line.row === declared);
    if (index < 0)
      throw new RangeError(`header row ${declared} is not in the table`);
    return { index, uncertain: false };
  }
  let skipped = false;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as Line;
    if (!isHeaderShaped(line)) continue;
    const following = lines
      .slice(index + 1)
      .filter((next) => nonEmptyCount(next) > 0)
      .slice(0, 10)
      .map(widthOf);
    if (following.length === 0) break;
    if (widthOf(line) >= modeOf(following)) {
      return {
        index,
        uncertain: skipped || headerLooksLikeData(line, lines.slice(index + 1)),
      };
    }
    skipped = true;
  }
  const shaped = lines.findIndex(isHeaderShaped);
  if (shaped >= 0) {
    // Header-only, or no header-shaped row is as wide as the data below it.
    return { index: shaped, uncertain: skipped };
  }
  const index = lines.findIndex((line) => nonEmptyCount(line) > 0);
  return { index, uncertain: index >= 0 };
}

function analyseTable(input: ProfileInput, options: ProfileOptions): Analysis {
  const { table } = input;
  const most = options.rows ?? FILE_TABLE_LIMITS.rows;
  if (table.rows.length > most) {
    throw new ImportProfileLimitError(
      'aiImport.tooManyRows',
      `${table.sheet}: more than ${most} rows`,
    );
  }
  if (table.rows.some((row) => row.cells.length > FILE_TABLE_LIMITS.columns)) {
    throw new ImportProfileLimitError(
      'aiImport.tooManyColumns',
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

  const headerChoice = findHeader(lines, table.headerRow);
  const headerIndex = headerChoice.index;
  const header = headerIndex >= 0 ? (lines[headerIndex] as Line) : null;
  if (header === null) flags.add('noHeader');
  else if (headerChoice.uncertain) flags.add('headerUncertain');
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
  // A header cell shaped like a credential is never published as a name.
  const names = Array.from({ length: width }, (_, index) => {
    const text = headerTexts[index] ?? '';
    return text === '' || isSecretShapedValue(text)
      ? `Column ${index + 1}`
      : text;
  });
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

  // Total rows (findings 1, 7, 14). A row is total-shaped when its first
  // filled cell carries a total label (Total, Totals, Subtotal, Sub-total,
  // Grand Total, Sum) and another filled cell is a number. It is excluded only
  // when the label AND the arithmetic agree. A "full" row — one that fills
  // every column most rows fill — is a data row unless its numbers are exactly
  // the sum above; if its numbers disagree it stays data with a
  // `possibleTotalRow` mark (Total Station, 2, 4500.00). A row with text beyond
  // its label and currency is never excluded when full (Total Supplies Ltd).
  const labelIndex = (line: Line) =>
    line.texts.findIndex((text) => text !== '');
  const labelled = candidates.map((line) =>
    TOTAL_LABEL.test(line.texts[labelIndex(line)] ?? ''),
  );
  const unlabelled = candidates.filter((_, index) => !labelled[index]);
  const required = names.flatMap((_, column) =>
    unlabelled.filter((line) => (line.texts[column] ?? '') !== '').length * 2 >
    unlabelled.length
      ? [column]
      : [],
  );
  const isFull = (line: Line) =>
    required.length > 0 &&
    required.every((column) => (line.texts[column] ?? '') !== '');
  const currencyColumnIndex = names.findIndex((name) =>
    CURRENCY_HEADER.test(name),
  );
  const numberColumnsOf = (line: Line) =>
    line.texts.flatMap((text, column) =>
      text !== '' &&
      column !== labelIndex(line) &&
      column !== currencyColumnIndex &&
      numberAt(line, column) !== null
        ? [column]
        : [],
    );
  const onlyNumbers = (line: Line) =>
    line.texts.every(
      (text, column) =>
        text === '' ||
        column === labelIndex(line) ||
        column === currencyColumnIndex ||
        numberAt(line, column) !== null,
    );
  const totalShaped = candidates.map(
    (line, index) =>
      (labelled[index] ?? false) &&
      numberColumnsOf(line).length > 0 &&
      (!isFull(line) || onlyNumbers(line)),
  );
  // The currency a cell names itself, or its row's currency-column code.
  const namedCurrency = (line: Line, column: number): string | null => {
    const style = styles[column];
    const own =
      line.cells[column]?.kind === 'text' &&
      style !== undefined &&
      style !== 'ambiguous'
        ? (parseAmount(line.texts[column] ?? '', style)?.currency ?? null)
        : null;
    const written = (line.texts[currencyColumnIndex] ?? '').toUpperCase();
    return own ?? (ISO_4217_CODES.has(written) ? written : null);
  };
  // A total that names its currency (Total, CAD 20.00) is a sum of that
  // currency's rows only; an unnamed one is compared with every row.
  const sumOf = (
    rows: readonly Line[],
    column: number,
    currency: string | null,
  ) =>
    rows.reduce(
      (sum, row) =>
        currency !== null &&
        (namedCurrency(row, column) ?? options.companyCurrency) !== currency
          ? sum
          : add(sum, numberAt(row, column) ?? ZERO),
      ZERO,
    );
  const isSumOf = (line: Line, rows: readonly Line[]) => {
    const columns = numberColumnsOf(line);
    return (
      rows.length > 0 &&
      columns.length > 0 &&
      columns.every((column) =>
        equal(
          numberAt(line, column) ?? ZERO,
          sumOf(rows, column, namedCurrency(line, column)),
        ),
      )
    );
  };
  const kinds: ('data' | ExcludedRowKind)[] = candidates.map(() => 'data');
  const totalAgrees = new Map<number, boolean>();
  const marked = new Set<number>();
  let segment: Line[] = [];
  const above: Line[] = [];
  candidates.forEach((line, index) => {
    const keepAsData = () => {
      segment.push(line);
      above.push(line);
    };
    if (!totalShaped[index]) {
      keepAsData();
      return;
    }
    const dataFollows = candidates
      .slice(index + 1)
      .some((_, offset) => !totalShaped[index + 1 + offset]);
    if (isSumOf(line, above) && !dataFollows) {
      kinds[index] = 'grandTotal';
      totalAgrees.set(index, true);
    } else if (isSumOf(line, segment)) {
      kinds[index] = 'subtotal';
    } else if (isFull(line)) {
      // A full row whose numbers are not a sum: a real item named "Total ...".
      marked.add(index);
      keepAsData();
      return;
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
  // Group headers (finding 14): a row with one filled cell, in the column the
  // subtotal labels sit in, where that column is otherwise empty or a later
  // subtotal names the group ("C-001" ... "Total C-001"). Anything else with
  // one filled cell stays data and is checked like data.
  const subtotalLabels = candidates.flatMap((line, index) =>
    kinds[index] === 'subtotal'
      ? [
          {
            column: labelIndex(line),
            text: fold(line.texts[labelIndex(line)] ?? ''),
          },
        ]
      : [],
  );
  const labelColumns = new Set(subtotalLabels.map(({ column }) => column));
  const mostlyEmpty = (column: number) =>
    candidates.filter(
      (line, index) =>
        kinds[index] === 'data' &&
        nonEmptyCount(line) > 1 &&
        (line.texts[column] ?? '') !== '',
    ).length === 0;
  candidates.forEach((line, index) => {
    if (kinds[index] !== 'data' || nonEmptyCount(line) !== 1) return;
    const column = labelIndex(line);
    if (!labelColumns.has(column)) return;
    const text = fold(line.texts[column] ?? '');
    const named = subtotalLabels.some(
      (label) =>
        label.column === column &&
        label.text !== text &&
        label.text.endsWith(` ${text}`),
    );
    if (named || mostlyEmpty(column)) kinds[index] = 'groupHeader';
  });
  const data: Line[] = [];
  candidates.forEach((line, index) => {
    const kind = kinds[index] ?? 'data';
    if (kind === 'data') data.push(line);
    else excluded.push({ row: line.row, kind });
  });
  excluded.sort((left, right) => left.row - right.row);
  const grandLine =
    grandIndex === undefined ? undefined : candidates[grandIndex];
  const grandDisagrees =
    grandIndex !== undefined && totalAgrees.get(grandIndex) === false;

  // A total the label rule missed is never silent: a data row whose every
  // number is the sum of the two or more data rows above it (or of its
  // group) is marked `possibleTotalRow` and flagged, and stays data.
  {
    // Running per-column sums, so a 500-row table stays linear.
    const sums = () => names.map(() => ZERO);
    let run = { rows: 0, sums: sums() };
    const before = { rows: 0, sums: sums() };
    const allNumberColumns = (line: Line) =>
      line.texts.flatMap((text, column) =>
        text !== '' &&
        column !== currencyColumnIndex &&
        numberAt(line, column) !== null
          ? [column]
          : [],
      );
    const matches = (
      line: Line,
      totals: { rows: number; sums: ExactDecimal[] },
    ) => {
      const columns = allNumberColumns(line);
      return (
        totals.rows >= 2 &&
        columns.length > 0 &&
        columns.every((column) =>
          equal(numberAt(line, column) ?? ZERO, totals.sums[column] ?? ZERO),
        )
      );
    };
    const addTo = (
      line: Line,
      totals: { rows: number; sums: ExactDecimal[] },
    ) => {
      totals.rows += 1;
      totals.sums = totals.sums.map((sum, column) =>
        add(sum, numberAt(line, column) ?? ZERO),
      );
    };
    candidates.forEach((line, index) => {
      if (kinds[index] !== 'data') {
        if (kinds[index] === 'subtotal' || kinds[index] === 'totalMismatch')
          run = { rows: 0, sums: sums() };
        return;
      }
      const nonZero = allNumberColumns(line).some(
        (column) => (numberAt(line, column)?.units ?? 0n) !== 0n,
      );
      if (
        marked.has(index) ||
        (nonZero && (matches(line, before) || matches(line, run)))
      ) {
        badRows.push({
          row: line.row,
          reason: 'possibleTotalRow',
          column: null,
        });
        flags.add('possibleTotalRow');
      }
      addTo(line, run);
      addTo(line, before);
    });
  }

  for (const line of data) {
    if (line.texts.slice(width).some((text) => text !== '')) {
      badRows.push({ row: line.row, reason: 'wrongColumnCount', column: null });
    }
  }

  // Columns.
  const currencyColumn = currencyColumnIndex;
  const exponents = options.currencyExponents ?? CURRENCY_MINOR_UNITS_V0;
  const values = new Map<number, Map<string, string>>();
  const rawColumns: ColumnProfile[] = names.map((name, column) => {
    const filled = data.filter((line) => (line.texts[column] ?? '') !== '');
    const texts = filled.map((line) => line.texts[column] ?? '');
    // Secret (finding 8): the name, or most of the values. One credential-
    // shaped value alone never decides a column: the column keeps its type,
    // key and relations, the value is never published, and the table is
    // flagged `secretShapedValues` for a person to look at.
    const secretValues = texts.filter((text) => isSecretShapedValue(text));
    if (isSecretShapedName(name) || secretValues.length * 2 > texts.length) {
      return { index: column, name, secret: true };
    }
    if (secretValues.length > 0) flags.add('secretShapedValues');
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
        .filter((text) => !isSecretShapedValue(text))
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
        read.some(({ amount }) => amount.marked) ||
        (MONEY_WORDS.test(name) && !QUANTITY_WORDS.test(name));
      if (!isMoney) {
        return {
          ...base,
          ...plain,
          type: scale === 0 ? 'integer' : 'decimal',
          numberStyle: style,
          scale,
        };
      }
      // Currency (finding 3): the cell's own code or symbol, else the
      // currency column's ISO code, else — only when the cell is empty or
      // there is no currency column — the company's currency. A filled
      // currency cell that is not an ISO code, or one that contradicts the
      // amount's own code, keeps the row out of every total (a bad row).
      const currencyOf = (amount: ParsedAmountLike, line: Line) => {
        if (currencyColumn < 0)
          return amount.currency ?? options.companyCurrency;
        const written = (line.texts[currencyColumn] ?? '').toUpperCase();
        if (written === '') {
          if (amount.currency === null) flags.add('currencyDefaulted');
          return amount.currency ?? options.companyCurrency;
        }
        if (!ISO_4217_CODES.has(written)) {
          badRows.push({ row: line.row, reason: 'currencyUnreadable', column });
          return null;
        }
        if (amount.currency !== null && amount.currency !== written) {
          badRows.push({ row: line.row, reason: 'currencyConflict', column });
          return null;
        }
        return written;
      };
      const priced = read.flatMap((entry) => {
        const currency = currencyOf(entry.amount, entry.line);
        return currency === null ? [] : [{ ...entry, currency }];
      });
      const byCurrency = groupBy(priced, ({ currency }) => currency);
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
      // The file's own total (finding 9): compared per currency. With more
      // than one currency in the column and none named on the total row, the
      // comparison is not made (agrees null, `mixedCurrencyTotal`).
      let ownTotal: MoneyColumn['ownTotal'] = null;
      const ownValue =
        grandLine === undefined ? null : numberAt(grandLine, column);
      if (grandLine !== undefined && ownValue !== null) {
        const ownText = grandLine.texts[column] ?? '';
        const ownCode =
          (grandLine.cells[column]?.kind === 'text'
            ? parseAmount(ownText, style)?.currency
            : null) ??
          (currencyColumn >= 0 &&
          ISO_4217_CODES.has(
            (grandLine.texts[currencyColumn] ?? '').toUpperCase(),
          )
            ? (grandLine.texts[currencyColumn] ?? '').toUpperCase()
            : null);
        const sumIn = (currency: string) =>
          (byCurrency.get(currency) ?? []).reduce(
            (total, { amount }) => add(total, amount.value),
            ZERO,
          );
        let agrees: boolean | null;
        if (ownCode !== null) agrees = equal(ownValue, sumIn(ownCode));
        else if (byCurrency.size > 1) {
          agrees = null;
          flags.add('mixedCurrencyTotal');
        } else {
          const only = [...byCurrency.keys()][0];
          agrees = only !== undefined && equal(ownValue, sumIn(only));
        }
        ownTotal = {
          row: grandLine.row,
          value: toDecimalString(ownValue),
          agrees,
        };
      }
      const role: MoneyRole = 'unknown';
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

  const moneyColumns = rawColumns.filter(
    (entry): entry is DataColumnProfile =>
      !entry.secret && entry.money !== null,
  );
  const roles = moneyRoles(moneyColumns);
  const columns: ColumnProfile[] = rawColumns.map((entry) =>
    entry.secret || entry.money === null
      ? entry
      : {
          ...entry,
          money: { ...entry.money, role: roles.get(entry.index) ?? 'unknown' },
        },
  );
  const ownTotals = moneyColumns.flatMap((entry) =>
    entry.money?.ownTotal ? [entry.money.ownTotal] : [],
  );
  if (
    ownTotals.some((own) => own.agrees === false) ||
    (grandDisagrees && !ownTotals.some((own) => own.agrees === null))
  ) {
    flags.add('ownTotalDisagrees');
  }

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
        Number(right.key.strict) - Number(left.key.strict) ||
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
  // Row identity (finding 13): stable only for a strict key (no blank, no
  // duplicate after folding) with a column whose name says it is a key. A
  // unique free-text column (Description, Name) is listed as a candidate but
  // is not taken as the file's identity; neither is a key with blanks or
  // duplicates. Both are flagged, never silently trusted.
  const primary = candidateKeys[0];
  const named = (key: CandidateKey) =>
    key.columns.some((index) => KEY_WORDS.test(names[index] ?? ''));
  const rowIdentity: RowIdentity =
    primary === undefined
      ? { stable: false, reason: 'noSourceKey' }
      : !primary.strict
        ? { stable: false, reason: 'keyNotUnique', key: primary.columns }
        : !named(primary)
          ? { stable: false, reason: 'keyNotNamed', key: primary.columns }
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
        sameKey.push({
          value: published(value),
          rows: group.map((l) => l.row),
        });
    }
    for (const group of groupBy(keyed, (line) =>
      fold(line.texts[column] ?? ''),
    ).values()) {
      const spellings = [
        ...new Set(group.map((line) => line.texts[column] ?? '')),
      ];
      if (spellings.length > 1) {
        sameKeyFolded.push({
          values: spellings.map(published),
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
    'headerUncertain',
    'duplicateHeader',
    'noStableRowIdentity',
    'ownTotalDisagrees',
    'mixedCurrencyTotal',
    'possibleTotalRow',
    'currencyDefaulted',
    'secretShapedValues',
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
            .map(([, original]) => published(original));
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
