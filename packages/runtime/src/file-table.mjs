// FILL-FROM-FILE-2: the one spreadsheet parser of the file-reading core.
//
// CSV and XLSX bytes become `FileTable`s -- one per visible sheet: the sheet,
// its header row and its typed cells -- by code, never by a model. A second
// parser is refused by test/architecture/file-read-core.test.ts.
//
// Plain JavaScript on purpose: it runs inside the no-network `prlimit` worker
// (packages/postgres-provider/src/document-sheet-worker.mjs), which starts a
// bare `node` with no TypeScript loader. Its types are file-table.d.mts.
//
// Safety, by construction:
// - nothing is evaluated: a formula cell is its CACHED value or empty, a macro
//   workbook is refused, no external link, embedded object or script is read;
// - every limit is checked before the work it bounds (file size first, the ZIP
//   directory before any part is unpacked, each part inflated with a hard
//   output cap) and refused BY NAME with one sentence;
// - XML with a document type declaration or an unknown entity is refused, so
//   no entity expansion and no external fetch can happen;
// - a CSV must be UTF-8; any other encoding is detected and refused by name.
import { Buffer } from 'node:buffer';
import { TextDecoder } from 'node:util';
import { crc32, inflateRawSync } from 'node:zlib';
import { numberReadings, numberStyle } from './file-words.mjs';

/** What one spreadsheet may hold. A caller may pass other limits. */
export const FILE_TABLE_LIMITS = Object.freeze({
  fileBytes: 2 * 1024 * 1024,
  sheets: 5,
  rows: 500,
  columns: 64,
  unpackedBytes: 50 * 1024 * 1024,
  zipEntries: 1000,
  cellCharacters: 32_767,
});

export const CSV_CONTENT_TYPE = 'text/csv';
export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** A refusal with a stable code and the one sentence the person reads. */
export class FileTableRefusal extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'FileTableRefusal';
    this.code = code;
  }
}

const refuse = (code, message) => {
  throw new FileTableRefusal(code, message);
};

const damaged = (what) =>
  refuse(
    'damaged',
    `This spreadsheet could not be read: ${what}. Save it again as .xlsx or CSV, then try again.`,
  );

const CSV_TYPES = new Set([
  'text/csv',
  'application/csv',
  'text/comma-separated-values',
  'text/x-csv',
  'text/tab-separated-values',
]);

/**
 * Which spreadsheet format these bytes are, or null when they are not one
 * (the caller then checks PDF, JPEG and PNG). A ZIP or an OLE container is
 * always treated as a workbook attempt, so a macro or legacy file is refused
 * by name instead of "unknown type". Text counts as CSV only when the person's
 * browser or the file name says CSV: other text files are not read (S5b).
 */
export function detectSpreadsheet(bytes, declaredType, fileName) {
  if (bytes.length >= 4 && bytes.readUInt32LE(0) === 0x04034b50) return 'xlsx';
  if (
    bytes.length >= 8 &&
    bytes.readUInt32BE(0) === 0xd0cf11e0 &&
    bytes.readUInt32BE(4) === 0xa1b11ae1
  )
    return 'ole';
  const name = String(fileName ?? '').toLowerCase();
  const declared = String(declaredType ?? '')
    .toLowerCase()
    .split(';')[0]
    .trim();
  if (
    CSV_TYPES.has(declared) ||
    /\.(?:csv|tsv)$/u.test(name) ||
    (declared === 'application/vnd.ms-excel' && !/\.xls$/u.test(name))
  )
    return 'csv';
  return null;
}

/**
 * What an Office package holds, told from the names of its parts, which stand
 * in the clear in the directory at its end. Says nothing about its safety.
 */
export function packageKind(bytes) {
  const end = bytes.subarray(Math.max(0, bytes.length - 4 * 1024 * 1024));
  if (end.includes('word/document')) return 'word';
  return end.includes('xl/workbook') ? 'excel' : null;
}

/**
 * Parses a spreadsheet into its tables. `format` is detectSpreadsheet's
 * answer. Throws FileTableRefusal for every refused file.
 */
export function readFileTables(bytes, format, limits = FILE_TABLE_LIMITS) {
  const buffer = Buffer.isBuffer(bytes)
    ? bytes
    : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  checkFileSize(buffer.length, limits);
  if (format === 'ole') return refuseOle(buffer);
  if (format === 'csv') return readCsv(buffer, limits);
  if (format === 'xlsx') return readXlsx(buffer, limits);
  return damaged('it is not a CSV or Excel file');
}

/** The first limit: refused by name before anything is parsed. */
export function checkFileSize(length, limits = FILE_TABLE_LIMITS) {
  if (length === 0) refuse('empty', 'This spreadsheet is empty.');
  if (length > limits.fileBytes)
    refuse(
      'fileTooLarge',
      `This spreadsheet is larger than ${megabytes(limits.fileBytes)}, the most a form can be filled from.`,
    );
}

const megabytes = (n) =>
  `${String(Math.round((n / 1024 / 1024) * 10) / 10)} MB`;

// ---------------------------------------------------------------------------
// Columns, numbers, dates
// ---------------------------------------------------------------------------

/** 1 -> A, 28 -> AB. */
export function columnName(index) {
  let name = '';
  for (let n = index; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

function columnIndex(letters) {
  let n = 0;
  for (const c of letters) n = n * 26 + (c.charCodeAt(0) - 64);
  return n;
}

const CELL_REF = /^\$?([A-Z]{1,3})\$?([1-9]\d{0,6})$/u;

/**
 * A double in its shortest round-trip decimal form, never in exponent
 * notation and never re-rounded: the digits JavaScript prints for the stored
 * IEEE value (which are the shortest that read back to the same double).
 */
export function plainDecimal(value) {
  if (!Number.isFinite(value)) return null;
  if (Object.is(value, -0) || value === 0) return '0';
  const text = String(value);
  const match = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/u.exec(text);
  if (!match) return text;
  const [, sign, lead, rest = '', exp] = match;
  const digits = lead + rest;
  const point = 1 + Number(exp);
  if (point <= 0) return `${sign}0.${'0'.repeat(-point)}${digits}`;
  if (point >= digits.length)
    return `${sign}${digits}${'0'.repeat(point - digits.length)}`;
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

const DAY_MS = 86_400_000;
const EPOCH_1900 = Date.UTC(1899, 11, 30);
const EPOCH_1904 = Date.UTC(1904, 0, 1);

/**
 * A workbook date serial as an ISO date (or date and time) under the
 * workbook's own epoch, or null when it is not a calendar date: the 1900
 * system counts the non-existent 1900-02-29 as day 60.
 */
export function serialToIso(serial, date1904) {
  if (!Number.isFinite(serial) || serial < 1 || serial >= 2_958_466)
    return null;
  let days = Math.floor(serial);
  let seconds = Math.round((serial - days) * 86_400);
  if (seconds === 86_400) {
    days += 1;
    seconds = 0;
  }
  let ms;
  if (date1904) ms = EPOCH_1904 + days * DAY_MS;
  else if (days === 60) return null;
  else ms = EPOCH_1900 + (days < 60 ? days + 1 : days) * DAY_MS;
  const iso = new Date(ms + seconds * 1000).toISOString();
  return seconds === 0 ? iso.slice(0, 10) : iso.slice(0, 19);
}

// ---------------------------------------------------------------------------
// The table every format ends in
// ---------------------------------------------------------------------------

/**
 * Builds one FileTable from a sparse grid (row -> column -> cell) of the
 * visible rows and columns. The header row is the first row that has values
 * and only text values, when a later row has values.
 */
function buildTable(sheet, index, grid, hiddenRows, hiddenColumns) {
  let columnCount = 0;
  const rowNumbers = [...grid.keys()].sort((a, b) => a - b);
  for (const row of rowNumbers)
    for (const column of grid.get(row).keys())
      if (
        !hiddenColumns.has(column) &&
        (grid.get(row).get(column).kind !== 'empty' ||
          grid.get(row).get(column).note)
      )
        columnCount = Math.max(columnCount, column);
  const rows = [];
  for (const row of rowNumbers) {
    if (hiddenRows.has(row)) continue;
    const cells = grid.get(row);
    let any = false;
    const out = [];
    for (let column = 1; column <= columnCount; column += 1) {
      const cell = hiddenColumns.has(column) ? undefined : cells.get(column);
      if (cell && cell.kind !== 'empty') any = true;
      out.push(cell ?? EMPTY);
    }
    if (any || [...cells.values()].some((c) => c.note))
      rows.push({ row, cells: out });
  }
  let headerRow = null;
  const valued = rows.filter((r) => r.cells.some((c) => c.kind !== 'empty'));
  if (
    valued.length > 1 &&
    valued[0].cells.every((c) => c.kind === 'empty' || c.kind === 'text')
  )
    headerRow = valued[0].row;
  return {
    sheet,
    sheetIndex: index,
    headerRow,
    columnCount,
    rows,
    skippedRows: [...hiddenRows]
      .filter((row) => grid.has(row))
      .sort((a, b) => a - b),
    skippedColumns: [...hiddenColumns]
      .filter((column) => rowNumbers.some((r) => grid.get(r).has(column)))
      .sort((a, b) => a - b)
      .map(columnName),
  };
}

const EMPTY = Object.freeze({ kind: 'empty' });

/** Excel's own limit for one cell; a longer one is refused, never cut. */
function checkCell(sheet, row, column, value, limits) {
  const text = value.text ?? '';
  if (text.length > limits.cellCharacters)
    refuse(
      'cellTooLong',
      `Sheet "${sheet}" has a cell longer than ${String(limits.cellCharacters)} characters (${columnName(column)}${String(row)}); it cannot be read.`,
    );
}

function checkExtent(sheet, row, column, limits) {
  if (row > limits.rows)
    refuse(
      'tooManyRows',
      `Sheet "${sheet}" has more than ${String(limits.rows)} rows (a value in row ${String(row)}); at most ${String(limits.rows)} rows can be read.`,
    );
  if (column > limits.columns)
    refuse(
      'tooManyColumns',
      `Sheet "${sheet}" has more than ${String(limits.columns)} columns (a value in column ${columnName(column)}); at most ${String(limits.columns)} columns can be read.`,
    );
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

function csvText(buffer) {
  const b = buffer;
  if (
    (b[0] === 0xff && b[1] === 0xfe && b[2] === 0 && b[3] === 0) ||
    (b[0] === 0 && b[1] === 0 && b[2] === 0xfe && b[3] === 0xff)
  )
    return refuseEncoding('UTF-32');
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff))
    return refuseEncoding('UTF-16');
  const start = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0;
  const body = b.subarray(start);
  const zeros = body.indexOf(0);
  if (zeros >= 0) {
    let even = 0;
    let odd = 0;
    for (let i = 0; i < Math.min(body.length, 4096); i += 1)
      if (body[i] === 0) {
        if (i % 2 === 0) even += 1;
        else odd += 1;
      }
    return refuseEncoding(
      even + odd >= 4 && (even === 0 || odd === 0)
        ? 'UTF-16 without a byte order mark'
        : 'an unknown encoding (it holds binary bytes)',
    );
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      body,
    );
  } catch {
    return refuseEncoding(
      'a legacy single-byte encoding such as Windows-1252 or Latin-1',
    );
  }
}

function refuseEncoding(name) {
  return refuse(
    'encoding',
    `This CSV file is in ${name}, which cannot be read. Save it as "CSV UTF-8", then try again.`,
  );
}

/** The separator: the one of `,` `;` tab that splits the first lines alike. */
function sniffSeparator(text) {
  const lines = [];
  let quoted = false;
  let line = '';
  for (let i = 0; i < text.length && lines.length < 20; i += 1) {
    const c = text[i];
    if (c === '"') quoted = !quoted;
    if (!quoted && (c === '\n' || c === '\r')) {
      if (line.trim()) lines.push(line);
      line = '';
    } else if (!quoted && c !== '"') line += c;
  }
  if (line.trim() && lines.length < 20) lines.push(line);
  let best = ',';
  let bestScore = -1;
  for (const separator of [',', ';', '\t']) {
    const counts = lines.map((l) => l.split(separator).length - 1);
    if (!counts.some((n) => n > 0)) continue;
    const tally = new Map();
    for (const n of counts) if (n > 0) tally.set(n, (tally.get(n) ?? 0) + 1);
    const score = Math.max(...tally.values());
    if (score > bestScore) {
      best = separator;
      bestScore = score;
    }
  }
  return best;
}

function readCsv(buffer, limits) {
  const text = csvText(buffer);
  const separator = sniffSeparator(text);
  const sheet = 'Sheet1';
  const raw = new Map();
  let row = 1;
  let column = 1;
  let field = '';
  let quoted = false;
  let wasQuoted = false;
  const put = () => {
    if (field !== '' || wasQuoted) {
      checkExtent(sheet, row, column, limits);
      checkCell(sheet, row, column, { text: field }, limits);
      let cells = raw.get(row);
      if (!cells) raw.set(row, (cells = new Map()));
      cells.set(column, field);
    }
    field = '';
    wasQuoted = false;
  };
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === '') {
      quoted = true;
      wasQuoted = true;
    } else if (c === separator) {
      put();
      column += 1;
    } else if (c === '\n' || c === '\r') {
      put();
      if (c === '\r' && text[i + 1] === '\n') i += 1;
      row += 1;
      column = 1;
    } else field += c;
  }
  if (quoted) damaged('a quoted value is never closed');
  put();
  // Typing, column by column: '.' decimals, unless a whole column is
  // consistently written 1.234,56 (then that column's numbers are converted).
  // `numberStyle` alone says what a column proves: a currency, a sign or a
  // unit beside a number does not hide its comma ("3,50 €").
  const european = new Set();
  const ambiguous = new Set();
  const columns = new Map();
  for (const cells of raw.values())
    for (const [c, value] of cells) {
      const list = columns.get(c) ?? [];
      list.push(value.trim());
      columns.set(c, list);
    }
  // A dot is a decimal point only where nothing in the file speaks against it:
  // beside a decimal comma anywhere, or in a file that is not separated by
  // commas (as such files are) unless its own column proves it, "1.200" may be
  // twelve hundred.
  const styles = new Map();
  let commas = false;
  for (const [c, values] of columns) {
    styles.set(c, numberStyle(values));
    commas ||= values.some((v) => numberStyle([v]) === 'comma');
  }
  const dotted = new Set();
  for (const [c, values] of columns) {
    const numeric = values.filter((v) => /^[-+]?[\d.,]*\d[\d.,]*$/u.test(v));
    // "1,200" alone may be twelve hundred or one point two: only a value that
    // can be read one way proves the column. Without such proof, and in every
    // comma-separated file, the values stay text.
    if (
      separator !== ',' &&
      styles.get(c) === 'comma' &&
      numeric.every((v) => EURO.test(v))
    )
      european.add(c);
    else if (separator !== ',' && numeric.some((v) => v.includes(',')))
      ambiguous.add(c);
    if (commas || (separator !== ',' && styles.get(c) !== 'dot')) dotted.add(c);
  }
  const grid = new Map();
  for (const [r, cells] of raw) {
    const out = new Map();
    for (const [c, value] of cells)
      out.set(
        c,
        csvCell(
          value,
          european.has(c),
          ambiguous.has(c) || (dotted.has(c) && readsTwoWays(value)),
        ),
      );
    grid.set(r, out);
  }
  return {
    format: 'csv',
    contentType: CSV_CONTENT_TYPE,
    tables: [buildTable(sheet, 1, grid, new Set(), new Set())],
    skippedSheets: [],
  };
}

/** "1.200": 1.2 under one style, twelve hundred under the other. */
function readsTwoWays(value) {
  const read = numberReadings(value);
  return (
    read !== null &&
    read.dot !== null &&
    read.comma !== null &&
    Number(read.dot) !== Number(read.comma)
  );
}

const EURO = /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/u;
const PLAIN = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u;

function csvCell(value, european, ambiguous) {
  const v = value.trim();
  if (v === '') return value === '' ? EMPTY : { kind: 'text', text: value };
  if (european && EURO.test(v)) {
    const text = v.replaceAll('.', '').replace(',', '.');
    if (PLAIN.test(text) || /^-?0\.\d+$/u.test(text))
      return text === v
        ? { kind: 'number', text }
        : { kind: 'number', text, written: v };
  }
  // Exactly as written: "12.50" stays "12.50". A leading zero ("007") is an
  // identifier, kept as text.
  if (!european && !ambiguous && PLAIN.test(v))
    return { kind: 'number', text: v };
  if (/^\d{4}-\d{2}-\d{2}$/u.test(v) && isCalendarDate(v))
    return { kind: 'date', iso: v };
  return { kind: 'text', text: value };
}

function isCalendarDate(iso) {
  const date = new Date(`${iso}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === iso
  );
}

// ---------------------------------------------------------------------------
// XML: a small pull parser with no DTD, no external entity and no expansion
// ---------------------------------------------------------------------------

const ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decodeEntities(text) {
  if (!text.includes('&')) return text;
  return text.replace(/&([^;&\s]{1,10});?/gu, (whole, name) => {
    if (!whole.endsWith(';')) unsafeXml('a broken character reference');
    if (name[0] === '#') {
      const code =
        name[1] === 'x' || name[1] === 'X'
          ? Number.parseInt(name.slice(2), 16)
          : Number.parseInt(name.slice(1), 10);
      if (
        !Number.isInteger(code) ||
        code < 1 ||
        code > 0x10ffff ||
        (code >= 0xd800 && code <= 0xdfff)
      )
        unsafeXml('a broken character reference');
      return String.fromCodePoint(code);
    }
    const known = ENTITIES[name];
    if (known === undefined)
      unsafeXml(`an entity "&${name};" that is never expanded`);
    return known;
  });
}

function unsafeXml(what) {
  refuse(
    'unsafeXml',
    `This workbook contains ${what}, which is never read. Save it again as .xlsx, then try again.`,
  );
}

const localName = (name) => {
  const colon = name.indexOf(':');
  return colon < 0 ? name : name.slice(colon + 1);
};

/**
 * Calls `onOpen(name, attrs, selfClosing, raw)`, `onClose(name)` and
 * `onText(text)` for one XML part. Names come without their prefix; `raw` has
 * the tag and each attribute as written, for who must tell two apart.
 */
export function walkXml(xml, onOpen, onClose, onText) {
  let i = 0;
  const n = xml.length;
  while (i < n) {
    const lt = xml.indexOf('<', i);
    if (lt < 0) {
      if (onText) onText(decodeEntities(xml.slice(i)));
      break;
    }
    if (lt > i && onText) onText(decodeEntities(xml.slice(i, lt)));
    if (xml.startsWith('<?', lt)) {
      const end = xml.indexOf('?>', lt);
      if (end < 0) damaged('a broken XML declaration');
      const decl = xml.slice(lt, end);
      const encoding = /encoding\s*=\s*["']([^"']+)["']/iu.exec(decl)?.[1];
      if (encoding && !/^utf-?8$/iu.test(encoding))
        refuse(
          'encoding',
          `This workbook stores its text in ${encoding}, which cannot be read. Save it again as .xlsx, then try again.`,
        );
      i = end + 2;
    } else if (xml.startsWith('<!--', lt)) {
      const end = xml.indexOf('-->', lt);
      if (end < 0) damaged('a broken XML comment');
      i = end + 3;
    } else if (xml.startsWith('<![CDATA[', lt)) {
      const end = xml.indexOf(']]>', lt);
      if (end < 0) damaged('a broken XML section');
      if (onText) onText(xml.slice(lt + 9, end));
      i = end + 3;
    } else if (xml[lt + 1] === '!') {
      // <!DOCTYPE, <!ENTITY and every other declaration: no DTD is read, so
      // no entity can expand and nothing outside the file is fetched.
      unsafeXml('a document type declaration');
    } else if (xml[lt + 1] === '/') {
      const end = xml.indexOf('>', lt);
      if (end < 0) damaged('a broken XML tag');
      onClose(localName(xml.slice(lt + 2, end).trim()));
      i = end + 1;
    } else {
      const end = tagEnd(xml, lt);
      const selfClosing = xml[end - 1] === '/';
      const body = xml.slice(lt + 1, selfClosing ? end - 1 : end);
      const space = body.search(/\s/u);
      const tag = space < 0 ? body : body.slice(0, space);
      const name = localName(tag);
      const attrs = {};
      const written = [];
      if (space >= 0) {
        const pattern = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;
        const rest = body.slice(space);
        let m;
        while ((m = pattern.exec(rest)) !== null) {
          const value = decodeEntities(m[2] ?? m[3] ?? '');
          written.push([m[1], value]);
          // A name for a namespace is no attribute: xmlns:Type is not Type.
          if (!m[1].startsWith('xmlns:')) attrs[localName(m[1])] = value;
        }
      }
      onOpen(name, attrs, selfClosing, { tag, attributes: written });
      if (selfClosing) onClose(name);
      i = end + 1;
    }
  }
}

function tagEnd(xml, start) {
  let quote = '';
  for (let i = start + 1; i < xml.length; i += 1) {
    const c = xml[i];
    if (quote) {
      if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '>') return i;
  }
  return damaged('a broken XML tag');
}

// ---------------------------------------------------------------------------
// ZIP: the central directory is read and checked before anything is unpacked
// ---------------------------------------------------------------------------

export function zipDirectory(buffer, limits) {
  let eocd = -1;
  for (
    let i = buffer.length - 22;
    i >= Math.max(0, buffer.length - 65_557);
    i -= 1
  )
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) damaged('it is not a complete ZIP package');
  const total = buffer.readUInt16LE(eocd + 10);
  const size = buffer.readUInt32LE(eocd + 12);
  const offset = buffer.readUInt32LE(eocd + 16);
  if (total === 0xffff || size === 0xffffffff || offset === 0xffffffff)
    damaged('it uses ZIP64');
  if (total > limits.zipEntries) tooManyParts(limits);
  if (offset + size > eocd) damaged('its ZIP directory is out of bounds');
  const entries = new Map();
  let unpacked = 0;
  let at = offset;
  for (let k = 0; k < total; k += 1) {
    if (at + 46 > eocd || buffer.readUInt32LE(at) !== 0x02014b50)
      damaged('its ZIP directory is broken');
    const flags = buffer.readUInt16LE(at + 8);
    const method = buffer.readUInt16LE(at + 10);
    const crc = buffer.readUInt32LE(at + 16);
    const compressed = buffer.readUInt32LE(at + 20);
    const uncompressed = buffer.readUInt32LE(at + 24);
    const nameLength = buffer.readUInt16LE(at + 28);
    const extraLength = buffer.readUInt16LE(at + 30);
    const commentLength = buffer.readUInt16LE(at + 32);
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + extraLength + commentLength;
    if (flags & 1)
      refuse(
        'encrypted',
        'This workbook is password-protected. Remove the password, then try again.',
      );
    if (
      compressed === 0xffffffff ||
      uncompressed === 0xffffffff ||
      local === 0xffffffff
    )
      damaged('it uses ZIP64');
    if (method !== 0 && method !== 8)
      damaged(`it uses ZIP compression method ${String(method)}`);
    unpacked += uncompressed;
    if (unpacked > limits.unpackedBytes) tooLargeUnpacked(limits);
    if (
      limits.ratio &&
      uncompressed > 1024 * 1024 &&
      uncompressed > compressed * limits.ratio
    )
      tooLargeUnpacked(limits);
    if (entries.has(name)) damaged('it holds the same part twice');
    entries.set(name, { name, method, crc, compressed, uncompressed, local });
  }
  return { buffer, entries, limits, unpacked: 0 };
}

function tooManyParts(limits) {
  refuse(
    'tooManyParts',
    `This workbook has more than ${String(limits.zipEntries)} parts; it cannot be read.`,
  );
}

function tooLargeUnpacked(limits) {
  refuse(
    'unpackedTooLarge',
    `This workbook unpacks to more than ${megabytes(limits.unpackedBytes)}; it cannot be read.`,
  );
}

/** One part's bytes, inflated with a hard cap at its declared size. */
export function zipBytes(zip, name) {
  const entry = zip.entries.get(name);
  if (!entry) return null;
  const { buffer } = zip;
  const at = entry.local;
  if (at + 30 > buffer.length || buffer.readUInt32LE(at) !== 0x04034b50)
    damaged('a ZIP part is broken');
  const start =
    at + 30 + buffer.readUInt16LE(at + 26) + buffer.readUInt16LE(at + 28);
  if (start + entry.compressed > buffer.length)
    damaged('a ZIP part is cut off');
  const data = buffer.subarray(start, start + entry.compressed);
  zip.unpacked += entry.uncompressed;
  if (zip.unpacked > zip.limits.unpackedBytes) tooLargeUnpacked(zip.limits);
  let out;
  if (entry.method === 0) out = data;
  else if (entry.uncompressed === 0) out = Buffer.alloc(0);
  else
    try {
      out = inflateRawSync(data, { maxOutputLength: entry.uncompressed });
    } catch (error) {
      if (
        error instanceof RangeError ||
        /larger|maxOutputLength|ERR_BUFFER_TOO_LARGE/u.test(
          String(error?.code ?? error?.message),
        )
      )
        tooLargeUnpacked(zip.limits);
      damaged('a ZIP part does not unpack');
    }
  if (out.length !== entry.uncompressed || crc32(out) !== entry.crc)
    damaged('a ZIP part fails its checksum');
  return out;
}

/** One part's text, unpacked as zipBytes does. */
export function zipText(zip, name) {
  const out = zipBytes(zip, name);
  if (out === null) return null;
  if (out[0] === 0xff && out[1] === 0xfe)
    refuse(
      'encoding',
      'This workbook stores its text in UTF-16, which cannot be read. Save it again as .xlsx, then try again.',
    );
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(out);
  } catch {
    return refuse(
      'encoding',
      'This workbook stores text that is not UTF-8, which cannot be read. Save it again as .xlsx, then try again.',
    );
  }
}

// ---------------------------------------------------------------------------
// XLSX
// ---------------------------------------------------------------------------

function refuseOle(buffer) {
  const marker = Buffer.from('EncryptionInfo', 'utf16le');
  if (buffer.includes(marker))
    refuse(
      'encrypted',
      'This workbook is password-protected. Remove the password, then try again.',
    );
  return refuse(
    'legacyExcel',
    'This is an old Excel 97-2003 file (.xls). Save it as .xlsx or CSV, then try again.',
  );
}

function refuseMacros() {
  refuse(
    'macros',
    'This workbook contains macros. Save it as an Excel workbook without macros (.xlsx), then try again.',
  );
}

const REL_OFFICE = /\/officeDocument$/u;

export function relationships(zip, part) {
  const slash = part.lastIndexOf('/');
  const relsName = `${part.slice(0, slash + 1)}_rels/${part.slice(slash + 1)}.rels`;
  const xml = zipText(zip, relsName);
  const out = new Map();
  if (xml === null) return out;
  walkXml(
    xml,
    (name, attrs) => {
      if (
        name === 'Relationship' &&
        attrs.Id &&
        attrs.Target &&
        attrs.TargetMode !== 'External'
      )
        out.set(attrs.Id, {
          type: attrs.Type ?? '',
          target: resolvePart(part, attrs.Target),
        });
    },
    () => undefined,
  );
  return out;
}

function resolvePart(from, target) {
  if (target.startsWith('/')) return target.slice(1);
  const parts = from.split('/').slice(0, -1);
  for (const piece of target.split('/')) {
    if (piece === '..') parts.pop();
    else if (piece !== '.' && piece !== '') parts.push(piece);
  }
  return parts.join('/');
}

function readXlsx(buffer, limits) {
  const zip = zipDirectory(buffer, limits);
  for (const name of zip.entries.keys())
    if (
      /(?:^|\/)vbaProject\.bin$/iu.test(name) ||
      (/\.bin$/iu.test(name) && /^xl\/(?:workbook|macrosheets)/iu.test(name))
    )
      refuseMacros();
  const types = zipText(zip, '[Content_Types].xml');
  if (types === null) damaged('it is not an Excel workbook');
  if (
    /macroEnabled|vbaProject|ms-excel\.sheet\.binary|ms-excel\.macrosheet|ms-excel\.intlmacrosheet/iu.test(
      types,
    )
  )
    refuseMacros();
  const root = relationships(zip, '');
  const office = [...root.values()].find((r) => REL_OFFICE.test(r.type));
  const workbookPart = office?.target ?? 'xl/workbook.xml';
  const workbook = zipText(zip, workbookPart);
  if (workbook === null) damaged('it is not an Excel workbook');
  const sheets = [];
  let date1904 = false;
  walkXml(
    workbook,
    (name, attrs) => {
      if (name === 'workbookPr')
        date1904 = attrs.date1904 === '1' || attrs.date1904 === 'true';
      if (name === 'sheet') sheets.push(attrs);
    },
    () => undefined,
  );
  if (sheets.length > limits.sheets)
    refuse(
      'tooManySheets',
      `This workbook has ${String(sheets.length)} sheets; a form can be filled from a workbook with at most ${String(limits.sheets)}.`,
    );
  if (sheets.some((attrs) => (attrs.name ?? '').length > 31))
    damaged('a sheet name is longer than Excel allows');
  const rels = relationships(zip, workbookPart);
  const strings = sharedStrings(zip, rels);
  const styles = cellStyles(zip, rels);
  const tables = [];
  const skippedSheets = [];
  sheets.forEach((attrs, i) => {
    const name = attrs.name ?? `Sheet${String(i + 1)}`;
    const rel = rels.get(attrs.id ?? '');
    if (attrs.state === 'hidden' || attrs.state === 'veryHidden') {
      skippedSheets.push({ sheet: name, sheetIndex: i + 1, reason: 'hidden' });
      return;
    }
    if (!rel || !/\/worksheet$/u.test(rel.type)) {
      skippedSheets.push({
        sheet: name,
        sheetIndex: i + 1,
        reason: 'notCells',
      });
      return;
    }
    const xml = zipText(zip, rel.target);
    if (xml === null) damaged(`sheet "${name}" is missing`);
    tables.push(readSheet(xml, name, i + 1, strings, styles, date1904, limits));
  });
  return {
    format: 'xlsx',
    contentType: XLSX_CONTENT_TYPE,
    tables,
    skippedSheets,
  };
}

function sharedStrings(zip, rels) {
  const rel = [...rels.values()].find((r) => /\/sharedStrings$/u.test(r.type));
  const xml = zipText(zip, rel?.target ?? 'xl/sharedStrings.xml');
  const out = [];
  if (xml === null) return out;
  let inItem = false;
  let inText = 0;
  let inPhonetic = 0;
  let text = '';
  walkXml(
    xml,
    (name) => {
      if (name === 'si') {
        inItem = true;
        text = '';
      } else if (name === 'rPh') inPhonetic += 1;
      else if (name === 't' && inItem && inPhonetic === 0) inText += 1;
    },
    (name) => {
      if (name === 'si') {
        out.push(text);
        inItem = false;
      } else if (name === 'rPh') inPhonetic -= 1;
      else if (name === 't' && inText > 0) inText -= 1;
    },
    (t) => {
      if (inText > 0) text += t;
    },
  );
  return out;
}

// Built-in number formats that show a date or a time (ECMA-376 18.8.30 and the
// East Asian locale ids Excel maps to dates).
const BUILTIN_DATES = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36,
  45, 46, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58,
]);
const BUILTIN_PERCENTS = new Set([9, 10]);

/** Built-in formats that draw the reader's own currency sign (ECMA-376 18.8.30). */
const BUILTIN_CURRENCIES = new Set([5, 6, 7, 8, 42, 44]);

/** Per cell style index: its kind ('date', 'percent' or null) and its words. */
function cellStyles(zip, rels) {
  const rel = [...rels.values()].find((r) => /\/styles$/u.test(r.type));
  const xml = zipText(zip, rel?.target ?? 'xl/styles.xml');
  const out = [];
  if (xml === null) return out;
  const custom = new Map();
  let inCellXfs = false;
  walkXml(
    xml,
    (name, attrs) => {
      if (name === 'numFmt')
        custom.set(Number(attrs.numFmtId), attrs.formatCode ?? '');
      else if (name === 'cellXfs') inCellXfs = true;
      else if (name === 'xf' && inCellXfs) {
        const id = Number(attrs.numFmtId ?? 0);
        const code = custom.get(id);
        out.push({
          kind: formatKind(id, code),
          words: formatWords(id, code),
          // A format of zeros alone draws a number as a code: "00123".
          digits: /^0{2,30}$/u.test(code ?? '') ? code.length : 0,
        });
      }
    },
    (name) => {
      if (name === 'cellXfs') inCellXfs = false;
    },
  );
  return out;
}

function formatKind(id, code) {
  if (code === undefined) {
    if (BUILTIN_DATES.has(id)) return 'date';
    if (BUILTIN_PERCENTS.has(id)) return 'percent';
    return null;
  }
  const bare = code
    .split(';')[0]
    .replace(/"[^"]*"/gu, '')
    .replace(/\\./gu, '')
    .replace(/_./gu, '')
    .replace(/\*./gu, '')
    .replace(/\[[^\]]*\]/gu, '');
  if (/%/u.test(bare)) return 'percent';
  if (/general/iu.test(bare)) return null;
  if (/[dmyhs]/iu.test(bare.replace(/E[+-]/gu, ''))) return 'date';
  return null;
}

/**
 * What a number format writes beside the digits, in words: a currency sign or
 * code, a unit, and "in thousands" for a format that hides three digits. The
 * stored number carries none of it, so a reader must be told.
 */
function formatWords(id, code) {
  if (code === undefined) return BUILTIN_CURRENCIES.has(id) ? '$' : '';
  const words = [];
  const bare = code
    .slice(0, 255)
    // [$USD-409] draws "USD"; [Red], [>100] and [h] draw nothing.
    .replace(/\[(\$?)([^\]]*)\]/gu, (_, money, inside) => {
      if (money) words.push(inside.replace(/-[0-9A-F]+$/iu, ''));
      return '';
    })
    .replace(/"([^"]*)"/gu, (_, text) => {
      words.push(text);
      return '';
    })
    .replace(/[_*]./gu, '')
    .replace(/(?:\\.)+/gu, (text) => {
      words.push(text.replaceAll('\\', ''));
      return '';
    });
  words.push(...(bare.match(/\p{Sc}/gu) ?? []));
  const hidden = /[0#?](,+)(?![0#?,])/u.exec(bare)?.[1].length ?? 0;
  if (hidden > 0) words.push(hidden === 1 ? 'in thousands' : 'in millions');
  return [...new Set(words.map((word) => word.trim()))]
    .filter((word) => /[\p{L}\p{Sc}\d]/u.test(word))
    .join(' ');
}

function readSheet(xml, sheet, index, strings, styles, date1904, limits) {
  const grid = new Map();
  const hiddenRows = new Set();
  const hiddenColumns = new Set();
  const merges = [];
  // EXCEL-IN-1: whose kept value was read.
  const formulas = [];
  let row = 0;
  let column = 0;
  let cell = null;
  let inValue = false;
  let inInline = 0;
  let inInlineText = false;
  let inPhonetic = 0;
  const finish = () => {
    if (!cell) return;
    const value = cellValue(cell, strings, styles, date1904);
    if (cell.formula && value.kind !== 'empty')
      formulas.push([cell.row, cell.column]);
    if (value.kind !== 'empty' || value.note) {
      checkExtent(sheet, cell.row, cell.column, limits);
      checkCell(sheet, cell.row, cell.column, value, limits);
      let cells = grid.get(cell.row);
      if (!cells) grid.set(cell.row, (cells = new Map()));
      if (cells.has(cell.column))
        damaged(`sheet "${sheet}" has the same cell twice`);
      cells.set(cell.column, value);
    }
    cell = null;
  };
  walkXml(
    xml,
    (name, attrs) => {
      if (name === 'row') {
        row = attrs.r ? Number(attrs.r) : row + 1;
        if (!Number.isInteger(row) || row < 1)
          damaged(`sheet "${sheet}" has a broken row number`);
        column = 0;
        if (attrs.hidden === '1' || attrs.hidden === 'true')
          hiddenRows.add(row);
      } else if (name === 'col') {
        if (attrs.hidden === '1' || attrs.hidden === 'true') {
          const min = Math.max(1, Math.trunc(Number(attrs.min)) || 1);
          const max = Math.min(Number(attrs.max), limits.columns + 1);
          for (let c = min; c <= max; c += 1) hiddenColumns.add(c);
        }
      } else if (name === 'c') {
        let r = row;
        let c = column + 1;
        if (attrs.r) {
          const m = CELL_REF.exec(attrs.r);
          if (!m) damaged(`sheet "${sheet}" has a broken cell reference`);
          c = columnIndex(m[1]);
          r = Number(m[2]);
        }
        if ((r !== row && row !== 0) || r < 1)
          damaged(`sheet "${sheet}" has a cell outside its row`);
        column = c;
        cell = {
          row: r,
          column: c,
          type: attrs.t ?? 'n',
          style: attrs.s === undefined ? 0 : Number(attrs.s),
          formula: false,
          value: null,
          inline: null,
        };
      } else if (name === 'f' && cell) cell.formula = true;
      else if (name === 'v' && cell) {
        inValue = true;
        cell.value = '';
      } else if (name === 'is' && cell) {
        inInline += 1;
        cell.inline = '';
      } else if (name === 'rPh') inPhonetic += 1;
      else if (name === 't' && inInline > 0 && inPhonetic === 0)
        inInlineText = true;
      else if (name === 'mergeCell' && attrs.ref) merges.push(attrs.ref);
    },
    (name) => {
      if (name === 'c') finish();
      else if (name === 'v') inValue = false;
      else if (name === 'is') inInline -= 1;
      else if (name === 'rPh') inPhonetic -= 1;
      else if (name === 't') inInlineText = false;
    },
    (text) => {
      if (inValue && cell) cell.value += text;
      else if (inInlineText && cell) cell.inline += text;
    },
  );
  // Merged cells: the top-left keeps its value, the others are empty and say so.
  const lastRow = Math.max(0, ...grid.keys());
  let marks = 0;
  for (const ref of merges) {
    const [a, b = a] = ref.split(':');
    const from = CELL_REF.exec(a ?? '');
    const to = CELL_REF.exec(b ?? '');
    if (!from || !to) continue;
    const r1 = Number(from[2]);
    const r2 = Math.min(Number(to[2]), lastRow);
    const c1 = columnIndex(from[1]);
    const c2 = Math.min(columnIndex(to[1]), limits.columns);
    for (let r = r1; r <= r2; r += 1)
      for (let c = c1; c <= c2; c += 1) {
        if (r === r1 && c === c1) continue;
        if ((marks += 1) > limits.rows * limits.columns * 2)
          damaged(`sheet "${sheet}" has too many merged cells`);
        let cells = grid.get(r);
        if (!cells) grid.set(r, (cells = new Map()));
        cells.set(c, MERGED);
      }
  }
  const table = buildTable(sheet, index, grid, hiddenRows, hiddenColumns);
  const seen = formulas.filter(
    ([r, c]) => !hiddenRows.has(r) && !hiddenColumns.has(c),
  );
  return seen.length ? { ...table, formulas: seen } : table;
}

const MERGED = Object.freeze({ kind: 'empty', note: 'merged' });
const NO_CACHED_VALUE = Object.freeze({
  kind: 'empty',
  note: 'formulaWithoutValue',
});

/** A cell's typed value. A formula is its cached value; nothing is evaluated. */
function cellValue(cell, strings, styles, date1904) {
  const { type, value } = cell;
  if (type === 'inlineStr')
    return cell.inline ? { kind: 'text', text: cell.inline } : EMPTY;
  if (value === null || value === '')
    return cell.formula ? NO_CACHED_VALUE : EMPTY;
  switch (type) {
    case 's': {
      const text = strings[Number(value)];
      if (text === undefined) damaged('a cell names a missing text');
      return text === '' ? EMPTY : { kind: 'text', text };
    }
    case 'str':
      return { kind: 'text', text: value };
    case 'b':
      return { kind: 'boolean', value: value === '1' || value === 'true' };
    case 'e':
      return { kind: 'empty', note: 'error', text: value };
    case 'd': {
      const iso = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}:\d{2}))?/u.exec(value);
      if (!iso) return { kind: 'text', text: value };
      return {
        kind: 'date',
        iso: iso[2] && iso[2] !== '00:00:00' ? `${iso[1]}T${iso[2]}` : iso[1],
      };
    }
    default: {
      if (!/^\s*[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?\s*$/u.test(value))
        return { kind: 'text', text: value };
      const number = Number(value);
      const text = plainDecimal(number);
      if (text === null) return { kind: 'text', text: value };
      const style = styles[cell.style] ?? null;
      if (style?.kind === 'date') {
        const iso = serialToIso(number, date1904);
        if (iso !== null) return { kind: 'date', iso };
      }
      return {
        kind: 'number',
        text,
        ...(style?.kind === 'percent' && { percent: true }),
        ...(style?.words && { format: style.words }),
        ...(style?.digits && { digits: style.digits }),
      };
    }
  }
}
