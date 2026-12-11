/**
 * AIM-0: deterministic byte writers for the AI-import corpus (tests only).
 *
 * These produce the CSV, XLSX and PDF fixture files from the row data in the
 * business modules, byte-for-byte the same on every run (fixed zip timestamps,
 * no PDF creation date), so the corpus test can prove the committed files are
 * exactly what the data says. They are not an import parser and nothing in the
 * product imports them: reading files stays FILL's one parser module.
 */
import { crc32 } from 'node:zlib';

// ---------------------------------------------------------------- CSV

export interface CsvSpec {
  readonly format: 'csv';
  readonly bom?: boolean;
  readonly eol?: '\r\n' | '\n';
  readonly delimiter?: ',' | ';';
  /** A final line break after the last record (most exporters write one). */
  readonly trailingEol?: boolean;
  /** Physical records, the header included. */
  readonly rows: readonly (readonly string[])[];
}

export function writeCsv(spec: CsvSpec): Buffer {
  const eol = spec.eol ?? '\n';
  const delimiter = spec.delimiter ?? ',';
  const quote = (cell: string) =>
    cell.includes(delimiter) ||
    cell.includes('"') ||
    cell.includes('\n') ||
    cell.includes('\r')
      ? '"' + cell.replaceAll('"', '""') + '"'
      : cell;
  const body =
    spec.rows.map((row) => row.map(quote).join(delimiter)).join(eol) +
    (spec.trailingEol === false ? '' : eol);
  const bytes = Buffer.from(body, 'utf8');
  return spec.bom
    ? Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes])
    : bytes;
}

// ---------------------------------------------------------------- XLSX

/** A cell. Numbers are decimal text so no value ever passes through a float. */
export type XlsxCell =
  | null
  | string
  | { readonly n: string; readonly fmt?: 'money' | 'int' | 'date' }
  | { readonly f: string; readonly v: string; readonly fmt?: 'money' };

export interface XlsxSheet {
  readonly name: string;
  readonly rows: readonly (readonly XlsxCell[])[];
}

export interface XlsxSpec {
  readonly format: 'xlsx';
  readonly sheets: readonly XlsxSheet[];
}

const STYLE_INDEX = { money: 1, date: 2, int: 3 } as const;

function columnName(index: number): string {
  let name = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26))
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

const xmlEscape = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

function sheetXml(sheet: XlsxSheet): string {
  const rows = sheet.rows
    .map((row, r) => {
      const cells = row
        .map((cell, c) => {
          if (cell === null) return '';
          const ref = columnName(c) + String(r + 1);
          if (typeof cell === 'string')
            return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(cell)}</t></is></c>`;
          const style = cell.fmt ? ` s="${STYLE_INDEX[cell.fmt]}"` : '';
          if ('f' in cell)
            return `<c r="${ref}"${style}><f>${xmlEscape(cell.f)}</f><v>${cell.v}</v></c>`;
          return `<c r="${ref}"${style}><v>${cell.n}</v></c>`;
        })
        .join('');
      return `<row r="${r + 1}">${cells}</row>`;
    })
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${rows}</sheetData></worksheet>`
  );
}

const STYLES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
  '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
  '</styleSheet>';

export function writeXlsx(spec: XlsxSpec): Buffer {
  const n = spec.sheets.length;
  const sheetIds = spec.sheets.map((_, i) => i + 1);
  const entries: [string, string][] = [
    [
      '[Content_Types].xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheetIds
          .map(
            (i) =>
              `<Override PartName="/xl/worksheets/sheet${i}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join('') +
        '</Types>',
    ],
    [
      '_rels/.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    ],
    [
      'xl/workbook.xml',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets>' +
        spec.sheets
          .map(
            (sheet, i) =>
              `<sheet name="${xmlEscape(sheet.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
          )
          .join('') +
        '</sheets></workbook>',
    ],
    [
      'xl/_rels/workbook.xml.rels',
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheetIds
          .map(
            (i) =>
              `<Relationship Id="rId${i}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i}.xml"/>`,
          )
          .join('') +
        `<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        '</Relationships>',
    ],
    ['xl/styles.xml', STYLES],
    ...spec.sheets.map((sheet, i): [string, string] => [
      `xl/worksheets/sheet${i + 1}.xml`,
      sheetXml(sheet),
    ]),
  ];
  return storedZip(entries.map(([name, text]) => [name, Buffer.from(text)]));
}

/** A zip with stored (uncompressed) entries and a fixed timestamp. */
export function storedZip(entries: readonly [string, Buffer][]): Buffer {
  const dosTime = 0; // 00:00:00
  const dosDate = ((2026 - 1980) << 9) | (11 << 5) | 28; // 2026-11-28
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, data);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const centralBytes = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralBytes, end]);
}

// ---------------------------------------------------------------- PDF

/** One page: optional heading lines, then a table drawn as text at fixed
 * column x-positions (what a report writer or a scanner's OCR layer emits). */
export interface PdfPage {
  readonly heading?: readonly string[];
  readonly columns?: readonly number[];
  readonly rows?: readonly (readonly string[])[];
  readonly paragraphs?: readonly string[];
  readonly footer?: string;
}

export interface PdfSpec {
  readonly format: 'pdf';
  readonly pages: readonly PdfPage[];
}

const pdfText = (text: string) => {
  if (!/^[\x20-\x7e]*$/u.test(text))
    throw new Error('PDF fixture text must be printable ASCII: ' + text);
  return (
    '(' +
    text
      .replaceAll('\\', '\\\\')
      .replaceAll('(', '\\(')
      .replaceAll(')', '\\)') +
    ')'
  );
};

function pageContent(page: PdfPage): string {
  const out: string[] = [];
  let y = 800;
  const line = (x: number, size: number, text: string) =>
    out.push(`BT /F1 ${size} Tf ${x} ${y} Td ${pdfText(text)} Tj ET`);
  for (const [i, heading] of (page.heading ?? []).entries()) {
    line(50, i === 0 ? 14 : 10, heading);
    y -= i === 0 ? 22 : 16;
  }
  for (const paragraph of page.paragraphs ?? []) {
    line(50, 10, paragraph);
    y -= 16;
  }
  if (page.rows) {
    y -= 6;
    const xs = page.columns ?? [];
    for (const [r, row] of page.rows.entries()) {
      for (const [c, cell] of row.entries())
        if (cell !== '') line(xs[c] ?? 50 + c * 90, 9, cell);
      if (r === 0) out.push(`50 ${y - 4} m 545 ${y - 4} l S`);
      y -= 14;
    }
  }
  if (page.footer) {
    y = 40;
    line(50, 8, page.footer);
  }
  return out.join('\n') + '\n';
}

export function writePdf(spec: PdfSpec): Buffer {
  const objects: string[] = [];
  const pageCount = spec.pages.length;
  // 1 catalog, 2 pages, 3 font, then per page: page object, content stream.
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  const kids = spec.pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ');
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>`);
  objects.push(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  );
  for (const [i, page] of spec.pages.entries()) {
    const content = pageContent(page);
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
    );
    objects.push(
      `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`,
    );
  }
  // The second header line marks the file binary, as real PDF writers do.
  const parts = [
    Buffer.from('%PDF-1.4\n'),
    Buffer.from([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]),
  ];
  let body = '';
  let offset = parts.reduce((sum, part) => sum + part.length, 0);
  const offsets: number[] = [];
  for (const [i, object] of objects.entries()) {
    offsets.push(offset);
    const text = `${i + 1} 0 obj\n${object}\nendobj\n`;
    body += text;
    offset += Buffer.byteLength(text);
  }
  const xref =
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`;
  return Buffer.concat([...parts, Buffer.from(body + xref)]);
}

export type FileSpec = CsvSpec | XlsxSpec | PdfSpec;

export function writeFixture(spec: FileSpec): Buffer {
  if (spec.format === 'csv') return writeCsv(spec);
  if (spec.format === 'xlsx') return writeXlsx(spec);
  return writePdf(spec);
}
