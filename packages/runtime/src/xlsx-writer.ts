// RB-2a: the one XLSX writer in the repository (REPORT-BUILDER design read,
// amendment 3; orchestrator ruling 2026-12-11: report export and imports reuse
// it). Pure: rows in, bytes out. No dependency, no clock, no randomness, so the
// same rows give the same bytes.
//
// Values are never JavaScript numbers. A number, an amount or a date arrives as
// a decimal or ISO string (anything else is refused at run time, not only in
// the types) and is written as the cell's text in the file; it is
// written as a numeric cell only when that decimal string survives the trip
// through an IEEE double exactly (15 significant digits or fewer, below 1e15),
// otherwise as text with the exact digits (amendment 2). Text is always an
// inline string, never a formula; text that a spreadsheet would read as a
// formula (leading = + - @, tab or carriage return) also carries the
// quote-prefix style, so editing the cell keeps it text. Every limit Excel
// enforces is refused here first, by name, before any byte is produced.
import { type ZipEntry, writeStoredZipEntries } from './stored-zip-core.js';

export type XlsxCell =
  | null
  | { readonly kind: 'text'; readonly text: string }
  | {
      readonly kind: 'number';
      readonly value: string;
      readonly scale?: number;
      /** Said beside the figure by its format; the cell stays a number. */
      readonly unit?: string;
    }
  | {
      readonly kind: 'money';
      readonly amount: string;
      readonly currency: string;
      readonly scale: number;
    }
  | { readonly kind: 'date'; readonly date: string }
  /** A day and a time of day as a clock shows them, `YYYY-MM-DDTHH:MM:SS`. */
  | { readonly kind: 'datetime'; readonly local: string }
  | { readonly kind: 'boolean'; readonly value: boolean };

export interface XlsxSheet {
  readonly name: string;
  readonly rows: readonly (readonly XlsxCell[])[];
  /** Column widths in characters, from column A. */
  readonly widths?: readonly number[];
}

export interface XlsxOptions {
  /** Byte budget for the whole file; the report budget is 2 MiB (ADR-0089). */
  readonly maxBytes?: number;
}

export type XlsxLimit =
  | 'sheet-count'
  | 'sheet-name'
  | 'sheet-name-duplicate'
  | 'row-count'
  | 'column-count'
  | 'text-length'
  | 'byte-size'
  | 'number-value'
  | 'number-scale'
  | 'money-currency'
  | 'date-value'
  | 'cell-kind';

/** A refusal names the limit it enforces and says it in words. */
export class XlsxRefusal extends Error {
  constructor(
    readonly limit: XlsxLimit,
    message: string,
  ) {
    super(message);
    this.name = 'XlsxRefusal';
  }
}

export const XLSX_LIMITS = Object.freeze({
  sheets: 32,
  sheetNameLength: 31,
  rows: 1_048_576,
  columns: 16_384,
  textLength: 32_767,
  maxScale: 10,
  defaultMaxBytes: 2 * 1024 * 1024,
});

/** The XLSX parts this writer makes; the receipt bundle's rule is separate. */
export const XLSX_ENTRY_NAME =
  /^(?:\[Content_Types\]\.xml|_rels\/\.rels|xl\/workbook\.xml|xl\/_rels\/workbook\.xml\.rels|xl\/styles\.xml|xl\/worksheets\/sheet(?:[1-9]|[12][0-9]|3[0-2])\.xml)$/u;

const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PKG_REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const FORMULA_LEAD = /^[=+\-@\t\r]/u;
// What would end or bend the quoted part of a number format.
const UNIT_UNSAFE = /["\\\p{Cc}\p{Cs}\ufffe\uffff]/gu;
const SHEET_NAME_FORBIDDEN = /[\\/?*[\]:]/u;
const DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/u;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;
const CURRENCY = /^[A-Z]{3}$/u;
const MAX_SIGNIFICANT = 15;
const MAX_INTEGER_DIGITS = 15;
const DAY_MS = 86_400_000;
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
const FIRST_SERIAL_DATE = Date.UTC(1900, 2, 1); // Excel's 1900 leap bug ends here

// Fixed cell styles; number and money formats are appended in first-use order.
const STYLE_QUOTED = 1;
const STYLE_DATE = 2;
const STYLE_DATETIME = 3;
const FIXED_STYLES = 4;
const LOCAL_TIME = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d):([0-5]\d)$/u;

export function writeXlsx(
  sheets: readonly XlsxSheet[],
  options: XlsxOptions = {},
): Buffer {
  const maxBytes = options.maxBytes ?? XLSX_LIMITS.defaultMaxBytes;
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0)
    throw new XlsxRefusal(
      'byte-size',
      `The byte budget must be a positive whole number of bytes; got ${String(maxBytes)}.`,
    );
  if (sheets.length < 1 || sheets.length > XLSX_LIMITS.sheets)
    throw new XlsxRefusal(
      'sheet-count',
      `A workbook has between 1 and ${XLSX_LIMITS.sheets} sheets; this one has ${sheets.length}.`,
    );
  const seen = new Set<string>();
  for (const sheet of sheets) {
    checkSheetName(sheet.name);
    const folded = sheet.name.toLowerCase();
    if (seen.has(folded))
      throw new XlsxRefusal(
        'sheet-name-duplicate',
        `Two sheets are named "${sheet.name}"; sheet names must differ (ignoring case).`,
      );
    seen.add(folded);
  }

  const styles = new StyleTable();
  const budget = new ByteBudget(maxBytes);
  const sheetParts = sheets.map((sheet, index) => {
    const xml = sheetXml(sheet, styles, budget);
    return { name: `xl/worksheets/sheet${index + 1}.xml`, xml };
  });
  const entries: ZipEntry[] = [
    part('[Content_Types].xml', contentTypes(sheets.length)),
    part('_rels/.rels', rootRels()),
    part('xl/workbook.xml', workbookXml(sheets)),
    part('xl/_rels/workbook.xml.rels', workbookRels(sheets.length)),
    part('xl/styles.xml', styles.xml()),
    ...sheetParts.map((p) => part(p.name, p.xml)),
  ];
  const bytes = writeStoredZipEntries(entries, XLSX_ENTRY_NAME);
  if (bytes.length > maxBytes) throw tooLarge(maxBytes);
  return bytes;
}

/**
 * The exact numeric text for a cell, or null when an IEEE double cannot carry
 * the decimal exactly (amendment 2). The text written is the input's digits,
 * normalized; it is never produced by formatting a float.
 */
export function exactNumericText(value: string): string | null {
  const match = DECIMAL.exec(value);
  if (!match) return null;
  const [, sign, wholeRaw, fractionRaw = ''] = match;
  const whole = wholeRaw!.replace(/^0+(?=\d)/u, '');
  const fraction = fractionRaw.replace(/0+$/u, '');
  if (whole.length > MAX_INTEGER_DIGITS) return null;
  const significant = `${whole}${fraction}`.replace(/^0+/u, '');
  if (significant.length > MAX_SIGNIFICANT) return null;
  if (significant.length === 0) return '0';
  return `${sign}${whole}${fraction ? `.${fraction}` : ''}`;
}

/** Days since 1899-12-30 for a valid ISO date on or after 1900-03-01. */
export function excelDateSerial(date: string): number | null {
  const at = isoDateMs(date);
  if (at === null || at < FIRST_SERIAL_DATE) return null;
  return (at - EXCEL_EPOCH) / DAY_MS;
}

function checkSheetName(name: string): void {
  const bad = (why: string) =>
    new XlsxRefusal('sheet-name', `Sheet name "${name}" ${why}.`);
  if (name.length < 1 || name.length > XLSX_LIMITS.sheetNameLength)
    throw bad(`must be 1 to ${XLSX_LIMITS.sheetNameLength} characters`);
  if (
    SHEET_NAME_FORBIDDEN.test(name) ||
    [...name].some((ch) => ch < ' ' || unsafeInXml(ch))
  )
    throw bad('may not contain \\ / ? * [ ] : or control characters');
  if (name.startsWith("'") || name.endsWith("'"))
    throw bad('may not begin or end with an apostrophe');
  if (name.toLowerCase() === 'history') throw bad('is reserved by Excel');
}

function sheetXml(
  sheet: XlsxSheet,
  styles: StyleTable,
  budget: ByteBudget,
): string {
  if (sheet.rows.length > XLSX_LIMITS.rows)
    throw new XlsxRefusal(
      'row-count',
      `Sheet "${sheet.name}" has ${sheet.rows.length} rows; a sheet holds at most ${XLSX_LIMITS.rows}.`,
    );
  const cols = (sheet.widths ?? [])
    .map(
      (width, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${Math.round(width)}" customWidth="1"/>`,
    )
    .join('');
  const head = `${XML_HEAD}<worksheet xmlns="${MAIN}">${cols && `<cols>${cols}</cols>`}<sheetData>`;
  const tail = '</sheetData></worksheet>';
  budget.add(head.length + tail.length);
  const rows: string[] = [];
  sheet.rows.forEach((cells, r) => {
    if (cells.length > XLSX_LIMITS.columns)
      throw new XlsxRefusal(
        'column-count',
        `Row ${r + 1} of sheet "${sheet.name}" has ${cells.length} cells; a sheet holds at most ${XLSX_LIMITS.columns} columns.`,
      );
    const out: string[] = [];
    cells.forEach((cell, c) => {
      if (cell === null) return;
      if (typeof cell !== 'object')
        throw new XlsxRefusal(
          'cell-kind',
          `Cell ${columnName(c)}${r + 1} of sheet "${sheet.name}" is not a cell (null or an object with a kind).`,
        );
      out.push(cellXml(`${columnName(c)}${r + 1}`, cell, styles, sheet.name));
    });
    if (out.length === 0) return;
    const row = `<row r="${r + 1}">${out.join('')}</row>`;
    budget.add(Buffer.byteLength(row, 'utf8'));
    rows.push(row);
  });
  return `${head}${rows.join('')}${tail}`;
}

function cellXml(
  ref: string,
  cell: Exclude<XlsxCell, null>,
  styles: StyleTable,
  sheetName: string,
): string {
  const wrong = (what: string) =>
    new XlsxRefusal(
      'cell-kind',
      `Cell ${ref} of sheet "${sheetName}": ${what}.`,
    );
  switch (cell.kind) {
    case 'text':
      if (typeof cell.text !== 'string') throw wrong('text is not a string');
      return textCell(ref, cell.text, sheetName);
    case 'boolean':
      if (typeof cell.value !== 'boolean')
        throw wrong('a boolean cell holds true or false');
      return `<c r="${ref}" t="b"><v>${cell.value ? 1 : 0}</v></c>`;
    case 'date': {
      if (typeof cell.date !== 'string' || isoDateMs(cell.date) === null)
        throw new XlsxRefusal(
          'date-value',
          `Cell ${ref} of sheet "${sheetName}": "${cell.date}" is not a date (YYYY-MM-DD).`,
        );
      const serial = excelDateSerial(cell.date);
      // Before 1900-03-01 Excel has no true date; keep the ISO text.
      if (serial === null) return textCell(ref, cell.date, sheetName);
      return `<c r="${ref}" s="${STYLE_DATE}"><v>${serial}</v></c>`;
    }
    case 'datetime': {
      const match =
        typeof cell.local === 'string' ? LOCAL_TIME.exec(cell.local) : null;
      if (!match || isoDateMs(match[1]!) === null)
        throw new XlsxRefusal(
          'date-value',
          `Cell ${ref} of sheet "${sheetName}": "${cell.local}" is not a day and a time.`,
        );
      const serial = excelDateSerial(match[1]!);
      if (serial === null) return textCell(ref, cell.local, sheetName);
      const seconds =
        Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4]);
      return `<c r="${ref}" s="${STYLE_DATETIME}"><v>${serial + seconds / 86_400}</v></c>`;
    }
    case 'number': {
      checkDecimal(ref, sheetName, cell.value, cell.scale);
      const unit = (cell.unit ?? '').replaceAll(UNIT_UNSAFE, '').slice(0, 40);
      const style =
        cell.scale === undefined ? 0 : styles.number(cell.scale, unit || null);
      return numericCell(ref, cell.value, style, sheetName);
    }
    case 'money': {
      if (typeof cell.currency !== 'string' || !CURRENCY.test(cell.currency))
        throw new XlsxRefusal(
          'money-currency',
          `Cell ${ref} of sheet "${sheetName}": "${cell.currency}" is not a three-letter currency code.`,
        );
      checkDecimal(ref, sheetName, cell.amount, cell.scale);
      return numericCell(
        ref,
        cell.amount,
        styles.number(cell.scale, cell.currency),
        sheetName,
      );
    }
    default:
      throw wrong(
        `kind ${JSON.stringify((cell as { kind?: unknown }).kind)} is not text, number, money, date, datetime or boolean`,
      );
  }
}

function numericCell(
  ref: string,
  value: string,
  style: number,
  sheetName: string,
): string {
  const exact = exactNumericText(value);
  if (exact === null) return textCell(ref, value, sheetName);
  return `<c r="${ref}"${style ? ` s="${style}"` : ''}><v>${exact}</v></c>`;
}

function textCell(ref: string, text: string, sheetName: string): string {
  if (text.length > XLSX_LIMITS.textLength)
    throw new XlsxRefusal(
      'text-length',
      `Cell ${ref} of sheet "${sheetName}" has ${text.length} characters; a cell holds at most ${XLSX_LIMITS.textLength}.`,
    );
  const quoted = FORMULA_LEAD.test(text);
  return `<c r="${ref}"${quoted ? ` s="${STYLE_QUOTED}"` : ''} t="inlineStr"><is><t xml:space="preserve">${escapeText(text)}</t></is></c>`;
}

function checkDecimal(
  ref: string,
  sheetName: string,
  value: string,
  scale: number | undefined,
): void {
  // A JS number (or anything else) is refused, never coerced: the decimal
  // string is the value (claim 2 holds at run time, not only in the types).
  if (typeof value !== 'string')
    throw new XlsxRefusal(
      'number-value',
      `Cell ${ref} of sheet "${sheetName}": the value is a ${typeof value}, not a decimal string.`,
    );
  const match = DECIMAL.exec(value);
  if (!match)
    throw new XlsxRefusal(
      'number-value',
      `Cell ${ref} of sheet "${sheetName}": "${value}" is not a decimal number.`,
    );
  if (scale === undefined) return;
  if (!Number.isInteger(scale) || scale < 0 || scale > XLSX_LIMITS.maxScale)
    throw new XlsxRefusal(
      'number-scale',
      `Cell ${ref} of sheet "${sheetName}": scale ${scale} is not a whole number from 0 to ${XLSX_LIMITS.maxScale}.`,
    );
  const decimals = (match[3] ?? '').replace(/0+$/u, '').length;
  if (decimals > scale)
    throw new XlsxRefusal(
      'number-scale',
      `Cell ${ref} of sheet "${sheetName}": "${value}" has more than ${scale} decimals.`,
    );
}

class StyleTable {
  readonly #formats: { code: string; key: string }[] = [];

  number(scale: number, currency: string | null): number {
    const key = `${scale}:${currency ?? ''}`;
    let index = this.#formats.findIndex((f) => f.key === key);
    if (index < 0) {
      const digits = scale > 0 ? `.${'0'.repeat(scale)}` : '';
      const code = `#,##0${digits}${currency ? ` "${currency}"` : ''}`;
      index = this.#formats.push({ code, key }) - 1;
    }
    return FIXED_STYLES + index;
  }

  xml(): string {
    const formats = [
      'yyyy-mm-dd',
      'yyyy-mm-dd hh:mm:ss',
      ...this.#formats.map((f) => f.code),
    ].map(
      (code, i) =>
        `<numFmt numFmtId="${164 + i}" formatCode="${escapeAttr(code)}"/>`,
    );
    const xf = (numFmtId: number, extra = '') =>
      `<xf numFmtId="${numFmtId}" fontId="0" fillId="0" borderId="0" xfId="0"${extra}/>`;
    const cellXfs = [
      xf(0),
      xf(0, ' quotePrefix="1"'),
      xf(164, ' applyNumberFormat="1"'),
      xf(165, ' applyNumberFormat="1"'),
      ...this.#formats.map((_, i) => xf(166 + i, ' applyNumberFormat="1"')),
    ];
    return (
      `${XML_HEAD}<styleSheet xmlns="${MAIN}">` +
      `<numFmts count="${formats.length}">${formats.join('')}</numFmts>` +
      '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${cellXfs.length}">${cellXfs.join('')}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>'
    );
  }
}

class ByteBudget {
  #used = 0;
  constructor(readonly max: number) {}
  add(bytes: number): void {
    this.#used += bytes;
    if (this.#used > this.max) throw tooLarge(this.max);
  }
}

function tooLarge(maxBytes: number): XlsxRefusal {
  return new XlsxRefusal(
    'byte-size',
    `The workbook would be larger than ${maxBytes} bytes; narrow the filter.`,
  );
}

function contentTypes(sheetCount: number): string {
  const sheets = Array.from(
    { length: sheetCount },
    (_, i) =>
      `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${CT}.worksheet+xml"/>`,
  ).join('');
  return (
    `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    `<Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/>` +
    `<Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/>` +
    `${sheets}</Types>`
  );
}

function rootRels(): string {
  return (
    `${XML_HEAD}<Relationships xmlns="${PKG_REL}">` +
    `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/>` +
    '</Relationships>'
  );
}

function workbookXml(sheets: readonly XlsxSheet[]): string {
  const list = sheets
    .map(
      (s, i) =>
        `<sheet name="${escapeAttr(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
    )
    .join('');
  return `${XML_HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${list}</sheets></workbook>`;
}

function workbookRels(sheetCount: number): string {
  const sheets = Array.from(
    { length: sheetCount },
    (_, i) =>
      `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
  ).join('');
  return (
    `${XML_HEAD}<Relationships xmlns="${PKG_REL}">${sheets}` +
    `<Relationship Id="rId${sheetCount + 1}" Type="${REL}/styles" Target="styles.xml"/>` +
    '</Relationships>'
  );
}

function part(name: string, xml: string): ZipEntry {
  return { name, data: Buffer.from(xml, 'utf8') };
}

function columnName(index: number): string {
  let n = index + 1;
  let name = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

function isoDateMs(date: string): number | null {
  const match = ISO_DATE.exec(date);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  // Date.UTC maps years 0-99 to 1900-1999; setUTCFullYear does not.
  const back = new Date(0);
  back.setUTCFullYear(y, m - 1, d);
  const at = back.getTime();
  if (
    y < 1 ||
    back.getUTCFullYear() !== y ||
    back.getUTCMonth() !== m - 1 ||
    back.getUTCDate() !== d
  )
    return null;
  return at;
}

// SpreadsheetML text: XML-escape, and write characters XML cannot carry (and
// carriage returns, which XML parsers fold) as Excel's _xHHHH_ escape. One
// pass: every underscore followed by xHHHH (any case, closing underscore or
// not) is written _x005F_, so no _xHHHH_ is consumed from the text, and none
// is created by an escape written next to it (a control character's escape
// supplies the closing underscore of "_x0041" + CR otherwise).
function escapeText(text: string): string {
  return text.replace(
    /(_(?=x[0-9A-Fa-f]{4}))|[&<>]|[^]/gu,
    (ch, lead: string | undefined) => {
      if (lead) return '_x005F_';
      if (ch === '&' || ch === '<' || ch === '>') return XML_ENTITY[ch]!;
      return unsafeInXml(ch)
        ? `_x${ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}_`
        : ch;
    },
  );
}

// A character XML 1.0 cannot carry, or a carriage return (XML folds it). The
// u flag iterates code points, so a surrogate here is a lone one.
function unsafeInXml(ch: string): boolean {
  const code = ch.codePointAt(0)!;
  return (
    (code < 0x20 && code !== 0x09 && code !== 0x0a) ||
    code === 0xfffe ||
    code === 0xffff ||
    (code >= 0xd800 && code <= 0xdfff)
  );
}

function escapeAttr(text: string): string {
  return text.replace(/[&<>"']/gu, (ch) => XML_ENTITY[ch]!);
}

const XML_ENTITY: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};
