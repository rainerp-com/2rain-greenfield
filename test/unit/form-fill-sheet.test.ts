// FILL-FROM-FILE-2: CSV and XLSX are read by code into tables and their cells are
// copied exactly. Every file here is built at test time (test/helpers/xlsx-fixture.ts).
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DEMO_DOCUMENT_SCANNER,
  validateDocumentContent,
} from '../../packages/postgres-provider/src/document-content.js';
import {
  fileIntake,
  readSpreadsheet,
} from '../../packages/postgres-provider/src/file-intake.js';
import {
  admitProposal,
  admitReply,
  fileReadParts,
  fillOutputSchema,
  fillSystemPrompt,
  FileReadRefusal,
  spreadsheetTexts,
  type FileReadInput,
  type FillField,
} from '../../packages/runtime/src/file-read.js';
import {
  columnName,
  detectSpreadsheet,
  FILE_TABLE_LIMITS,
  FileTableRefusal,
  readFileTables,
  type FileTableCell,
  type FileTables,
} from '../../packages/runtime/src/file-table.mjs';
import { sheetData, xlsx, zip } from '../helpers/xlsx-fixture.js';

const MiB = 1024 * 1024;

/** The refusal code and sentence of a parse that must be refused. */
function refusal(run: () => unknown): { code: string; message: string } {
  try {
    run();
  } catch (error) {
    if (error instanceof FileTableRefusal)
      return { code: error.code, message: error.message };
    throw error;
  }
  return { code: 'accepted', message: 'the file was read' };
}

const csv = (text: string | Buffer) =>
  readFileTables(Buffer.isBuffer(text) ? text : Buffer.from(text), 'csv');
const book = (...args: Parameters<typeof xlsx>) =>
  readFileTables(xlsx(...args), 'xlsx');
const cell = (
  tables: FileTables,
  sheet: number,
  ref: string,
): FileTableCell => {
  const [, letters, row] = /^([A-Z]+)(\d+)$/u.exec(ref)!;
  let column = 0;
  for (const c of letters!) column = column * 26 + c.charCodeAt(0) - 64;
  const table = tables.tables.find((t) => t.sheetIndex === sheet)!;
  return (
    table.rows.find((r) => r.row === Number(row))?.cells[column - 1] ?? {
      kind: 'empty',
    }
  );
};
const num = (ref: string, stored: string, style = '') =>
  `<c r="${ref}"${style}><v>${stored}</v></c>`;
const str = (ref: string, text: string) =>
  `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`;
const oneSheet = (rows: Parameters<typeof sheetData>[0], extra = '') =>
  [{ name: 'Order', xml: sheetData(rows) + extra }] as const;

// --------------------------------------------------------------------------
// CSV
// --------------------------------------------------------------------------

test('a CSV is read by code: separator, quotes, BOM, header row and exact numbers', () => {
  const tables = csv(
    '﻿Item;Qty;Price;Code;Due\n"Bolt; M6";4;12.50;007;2026-12-01\nNut;10;-0.5;008;2026-02-30\n',
  );
  const [table] = tables.tables;
  assert.equal(table!.headerRow, 1);
  assert.deepEqual(cell(tables, 1, 'A2'), { kind: 'text', text: 'Bolt; M6' });
  assert.deepEqual(cell(tables, 1, 'C2'), { kind: 'number', text: '12.50' });
  assert.deepEqual(cell(tables, 1, 'C3'), { kind: 'number', text: '-0.5' });
  // A leading zero is an identifier, kept as text.
  assert.deepEqual(cell(tables, 1, 'D2'), { kind: 'text', text: '007' });
  assert.deepEqual(cell(tables, 1, 'E2'), { kind: 'date', iso: '2026-12-01' });
  // Not a calendar date: text.
  assert.equal(cell(tables, 1, 'E3').kind, 'text');
  const tabbed = csv('a\tb\n1\t2\n');
  assert.deepEqual(cell(tabbed, 1, 'B2'), { kind: 'number', text: '2' });
});

test('a CSV column written 1.234,56 throughout is read as numbers; a mixed column stays text', () => {
  const tables = csv('Name;Amount;Mixed\nA;1.234,56;1,5\nB;7,25;2.5\nC;12;3\n');
  assert.deepEqual(cell(tables, 1, 'B2'), { kind: 'number', text: '1234.56' });
  assert.deepEqual(cell(tables, 1, 'B3'), { kind: 'number', text: '7.25' });
  assert.deepEqual(cell(tables, 1, 'B4'), { kind: 'number', text: '12' });
  assert.deepEqual(
    cell(tables, 1, 'C2'),
    { kind: 'text', text: '1,5' },
    'a column mixing 1,5 and 2.5 was read as numbers',
  );
});

test('a CSV that is not UTF-8 is refused, naming a legacy encoding', () => {
  const latin = Buffer.from([
    0x4e, 0x61, 0x6d, 0x65, 0x0a, 0x43, 0x61, 0x66, 0xe9, 0x0a,
  ]);
  const answer = refusal(() => csv(latin));
  assert.equal(answer.code, 'encoding', 'a Windows-1252 CSV was read');
  assert.match(answer.message, /Windows-1252/u);
});

test('a UTF-16 CSV is refused by name', () => {
  const answer = refusal(() =>
    csv(
      Buffer.concat([
        Buffer.from([0xff, 0xfe]),
        Buffer.from('a,b\n1,2\n', 'utf16le'),
      ]),
    ),
  );
  assert.equal(answer.code, 'encoding', 'a UTF-16 CSV was read');
  assert.match(answer.message, /UTF-16/u);
  const bare = refusal(() => csv(Buffer.from('a,b\n1,2\n', 'utf16le')));
  assert.match(bare.message, /UTF-16 without a byte order mark/u);
  assert.match(
    refusal(() => csv(Buffer.from([0xff, 0xfe, 0, 0, 0x61, 0, 0, 0]))).message,
    /UTF-32/u,
  );
  assert.match(
    refusal(() => csv(Buffer.from([0x61, 0, 0x62, 0x63, 0, 0, 0x7f, 0x01])))
      .message,
    /unknown encoding/u,
  );
});

test('a CSV with an unclosed quote is refused by name', () => {
  assert.equal(refusal(() => csv('a,"b\n1,2\n')).code, 'damaged');
});

// --------------------------------------------------------------------------
// Limits, each refused by name
// --------------------------------------------------------------------------

test('a spreadsheet over 2 MB is refused by name', () => {
  const answer = refusal(() => csv(Buffer.alloc(2 * MiB + 1, 0x61)));
  assert.equal(answer.code, 'fileTooLarge', 'a file over 2 MB was read');
  assert.match(answer.message, /larger than 2 MB/u);
  assert.equal(refusal(() => csv(Buffer.alloc(0))).code, 'empty');
});

test('a sheet with a value beyond row 500 is refused by name', () => {
  const answer = refusal(() =>
    book({ sheets: oneSheet([{ r: 501, cells: [num('A501', '1')] }]) }),
  );
  assert.equal(answer.code, 'tooManyRows', 'a value in row 501 was read');
  assert.match(answer.message, /more than 500 rows \(a value in row 501\)/u);
  assert.equal(
    refusal(() => csv('x\n'.repeat(501))).code,
    'tooManyRows',
    'a 501-row CSV was read',
  );
  // Formatting far down, with no value, is not a row of data.
  const styled = book({
    sheets: oneSheet([
      { r: 1, cells: [num('A1', '1')] },
      { r: 9000, cells: ['<c r="A9000" s="0"/>'] },
    ]),
  });
  assert.equal(styled.tables[0]!.rows.length, 1);
});

test('a sheet with a value beyond column 64 is refused by name', () => {
  const answer = refusal(() =>
    book({ sheets: oneSheet([{ r: 1, cells: [num('BM1', '1')] }]) }),
  );
  assert.equal(answer.code, 'tooManyColumns', 'a value in column 65 was read');
  assert.match(
    answer.message,
    /more than 64 columns \(a value in column BM\)/u,
  );
  assert.equal(
    refusal(() => csv(`${'x,'.repeat(64)}x\n`)).code,
    'tooManyColumns',
    'a 65-column CSV was read',
  );
});

test('a workbook with more than 5 sheets is refused by name', () => {
  const sheets = Array.from({ length: 6 }, (_, i) => ({
    name: `S${String(i + 1)}`,
    xml: sheetData([]),
  }));
  const answer = refusal(() => book({ sheets }));
  assert.equal(answer.code, 'tooManySheets', 'a 6-sheet workbook was read');
  assert.match(answer.message, /has 6 sheets/u);
});

test('a workbook that unpacks to more than 50 MB is refused before anything is unpacked', () => {
  const answer = refusal(() =>
    book({
      sheets: oneSheet([{ r: 1, cells: [num('A1', '1')] }]),
      // A part nobody reads, declared at 60 MB: the directory alone refuses it.
      extra: [
        {
          name: 'xl/media/image1.png',
          data: 'x',
          stored: true,
          declaredSize: 60 * MiB,
        },
      ],
    }),
  );
  assert.equal(
    answer.code,
    'unpackedTooLarge',
    'a workbook declaring 60 MB of parts was read',
  );
  assert.match(answer.message, /more than 50 MB/u);
});

test('a part that unpacks beyond its declared size is never unpacked', () => {
  const bomb = xlsx({ sheets: oneSheet([{ r: 1, cells: [num('A1', '1')] }]) });
  // Re-declare the sheet part as 10 bytes: inflating stops at 10 bytes.
  const lying = zip([
    { name: '[Content_Types].xml', data: '<Types/>' },
    {
      name: 'xl/workbook.xml',
      data: `<workbook><sheets><sheet name="A" r:id="r1"/></sheets></workbook>`,
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      data: '<Relationships><Relationship Id="r1" Type="x/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      data: `<worksheet>${' '.repeat(100_000)}</worksheet>`,
      declaredSize: 10,
    },
  ]);
  assert.ok(bomb.length > 0);
  assert.match(
    refusal(() => readFileTables(lying, 'xlsx')).code,
    /^(?:unpackedTooLarge|damaged)$/u,
  );
});

test('a workbook with more than 1000 parts is refused by name', () => {
  const parts = Array.from({ length: 1001 }, (_, i) => ({
    name: `p/${String(i)}.xml`,
    data: '',
    stored: true,
  }));
  const answer = refusal(() => readFileTables(zip(parts), 'xlsx'));
  assert.equal(answer.code, 'tooManyParts', 'a 1001-part workbook was read');
  assert.match(answer.message, /more than 1000 parts/u);
});

// --------------------------------------------------------------------------
// Nothing in a file runs
// --------------------------------------------------------------------------

test('a workbook carrying a macro project is refused by name', () => {
  const answer = refusal(() =>
    book({
      sheets: oneSheet([{ r: 1, cells: [num('A1', '1')] }]),
      extra: [{ name: 'xl/vbaProject.bin', data: Buffer.from([1, 2, 3]) }],
    }),
  );
  assert.equal(
    answer.code,
    'macros',
    'a workbook with a macro project was read',
  );
  assert.match(answer.message, /contains macros/u);
});

test('a macro-enabled workbook type is refused by name', () => {
  const answer = refusal(() =>
    book({
      sheets: oneSheet([{ r: 1, cells: [num('A1', '1')] }]),
      workbookType: 'application/vnd.ms-excel.sheet.macroEnabled.main+xml',
    }),
  );
  assert.equal(answer.code, 'macros', 'a macro-enabled workbook was read');
});

test('a formula cell is its cached value, never computed', () => {
  const tables = book({
    sheets: oneSheet([
      {
        r: 1,
        cells: [
          num('A1', '2'),
          // A stale cache: the cell says 1 even though A1*2 is 4.
          '<c r="B1"><f>A1*2</f><v>1</v></c>',
          '<c r="C1" t="str"><f>CONCAT("a","b")</f><v>ab</v></c>',
        ],
      },
    ]),
  });
  assert.deepEqual(
    cell(tables, 1, 'B1'),
    { kind: 'number', text: '1' },
    'a formula cell was not its cached value',
  );
  assert.deepEqual(cell(tables, 1, 'C1'), { kind: 'text', text: 'ab' });
});

test('a formula with no cached value is empty and says so', () => {
  const tables = book({
    sheets: oneSheet([
      { r: 1, cells: [num('A1', '2'), '<c r="B1"><f>A1*2</f></c>'] },
    ]),
  });
  assert.deepEqual(
    cell(tables, 1, 'B1'),
    { kind: 'empty', note: 'formulaWithoutValue' },
    'a formula without a cached value was not marked',
  );
});

test('XML with a document type declaration is refused, so no entity expands', () => {
  const answer = refusal(() =>
    book({
      sheets: [
        {
          name: 'Order',
          xml: `<!DOCTYPE x [<!ELEMENT x ANY>]>${sheetData([{ r: 1, cells: [num('A1', '1')] }])}`,
        },
      ],
    }),
  );
  assert.equal(
    answer.code,
    'unsafeXml',
    'a document type declaration was read',
  );
});

test('an entity the XML standard does not define is refused, never expanded', () => {
  const answer = refusal(() =>
    book({ sheets: oneSheet([{ r: 1, cells: [str('A1', '&secret;')] }]) }),
  );
  assert.equal(answer.code, 'unsafeXml', 'an undefined entity was read');
  const kept = book({
    sheets: oneSheet([{ r: 1, cells: [str('A1', 'A &amp; B &#65;&#x42;')] }]),
  });
  assert.deepEqual(cell(kept, 1, 'A1'), { kind: 'text', text: 'A & B AB' });
});

test('an old .xls file is refused by name', () => {
  const ole = Buffer.concat([
    Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
    Buffer.alloc(504),
  ]);
  assert.equal(
    detectSpreadsheet(ole, 'application/vnd.ms-excel', 'a.xls'),
    'ole',
    'an .xls file was not refused by name',
  );
  const answer = refusal(() => readFileTables(ole, 'ole'));
  assert.equal(
    answer.code,
    'legacyExcel',
    'an .xls file was not refused by name',
  );
  assert.match(answer.message, /Excel 97-2003/u);
  const encrypted = Buffer.concat([
    ole,
    Buffer.from('EncryptionInfo', 'utf16le'),
  ]);
  assert.equal(
    refusal(() => readFileTables(encrypted, 'ole')).code,
    'encrypted',
  );
});

test('an encrypted ZIP part is refused by name', () => {
  const answer = refusal(() =>
    readFileTables(
      zip([{ name: '[Content_Types].xml', data: '<Types/>', encrypted: true }]),
      'xlsx',
    ),
  );
  assert.equal(answer.code, 'encrypted', 'an encrypted ZIP part was read');
});

// --------------------------------------------------------------------------
// Exactness: the stored value, never the display text
// --------------------------------------------------------------------------

test('a number is the stored double in shortest round-trip form, never the display text', () => {
  const tables = book({
    numFmts: [{ id: 164, code: '0.00' }],
    cellXfs: [0, 164],
    sheets: oneSheet([
      {
        r: 1,
        cells: [
          num('A1', '12.345', ' s="1"'),
          num('B1', '0.30000000000000004'),
          num('C1', '1.0000000000000001E-2'),
          num('D1', '-0'),
          num('E1', '123456789012'),
        ],
      },
    ]),
  });
  assert.deepEqual(cell(tables, 1, 'A1'), { kind: 'number', text: '12.345' });
  assert.deepEqual(cell(tables, 1, 'B1'), {
    kind: 'number',
    text: '0.30000000000000004',
  });
  assert.deepEqual(cell(tables, 1, 'C1'), { kind: 'number', text: '0.01' });
  assert.deepEqual(cell(tables, 1, 'D1'), { kind: 'number', text: '0' });
  assert.deepEqual(cell(tables, 1, 'E1'), {
    kind: 'number',
    text: '123456789012',
  });
});

test('a number is never written in exponent form', () => {
  const tables = book({
    sheets: oneSheet([
      {
        r: 1,
        cells: [num('A1', '1.5E-7'), num('B1', '1E+21'), num('C1', '-2.5e-9')],
      },
    ]),
  });
  assert.deepEqual(
    [cell(tables, 1, 'A1'), cell(tables, 1, 'B1'), cell(tables, 1, 'C1')],
    [
      { kind: 'number', text: '0.00000015' },
      { kind: 'number', text: '1000000000000000000000' },
      { kind: 'number', text: '-0.0000000025' },
    ],
    'a number was written in exponent form',
  );
});

test('a percent cell is the stored fraction', () => {
  const tables = book({
    cellXfs: [0, 9],
    sheets: oneSheet([{ r: 1, cells: [num('A1', '0.15', ' s="1"')] }]),
  });
  assert.deepEqual(cell(tables, 1, 'A1'), {
    kind: 'number',
    text: '0.15',
    percent: true,
  });
});

test('a 1900-system date serial is an ISO date, around the 1900-02-29 that never was', () => {
  const tables = book({
    numFmts: [{ id: 165, code: 'dd/mm/yyyy;@' }],
    cellXfs: [0, 14, 165, 22],
    sheets: oneSheet([
      {
        r: 1,
        cells: [
          num('A1', '45657', ' s="1"'),
          num('B1', '59', ' s="2"'),
          num('C1', '61', ' s="1"'),
          num('D1', '60', ' s="1"'),
          num('E1', '45657.5', ' s="3"'),
        ],
      },
    ]),
  });
  assert.deepEqual(
    [cell(tables, 1, 'A1'), cell(tables, 1, 'B1'), cell(tables, 1, 'C1')],
    [
      { kind: 'date', iso: '2024-12-31' },
      { kind: 'date', iso: '1900-02-28' },
      { kind: 'date', iso: '1900-03-01' },
    ],
    'a 1900-system serial became the wrong date',
  );
  // Day 60 is 1900-02-29, which does not exist: the serial stays a number.
  assert.deepEqual(cell(tables, 1, 'D1'), { kind: 'number', text: '60' });
  assert.deepEqual(cell(tables, 1, 'E1'), {
    kind: 'date',
    iso: '2024-12-31T12:00:00',
  });
});

test('a 1904-system workbook dates its serials from 1904-01-01', () => {
  const tables = book({
    date1904: true,
    cellXfs: [0, 14],
    sheets: oneSheet([{ r: 1, cells: [num('A1', '44195', ' s="1"')] }]),
  });
  assert.deepEqual(
    cell(tables, 1, 'A1'),
    { kind: 'date', iso: '2024-12-31' },
    'a 1904-system serial was dated from 1900',
  );
});

test('a merged cell keeps the top-left value; the others are empty and say so', () => {
  const tables = book({
    sheets: oneSheet(
      [
        { r: 1, cells: [str('A1', 'Supplier'), str('B1', 'stale')] },
        { r: 2, cells: [str('A2', 'Acme'), num('B2', '5')] },
      ],
      '<mergeCells><mergeCell ref="A1:B1"/></mergeCells>',
    ),
  });
  assert.deepEqual(cell(tables, 1, 'A1'), { kind: 'text', text: 'Supplier' });
  assert.deepEqual(
    cell(tables, 1, 'B1'),
    { kind: 'empty', note: 'merged' },
    'a merged cell other than the top-left kept a value',
  );
});

test('a hidden sheet is skipped and listed as skipped', () => {
  const tables = book({
    sheets: [
      { name: 'Order', xml: sheetData([{ r: 1, cells: [num('A1', '1')] }]) },
      {
        name: 'Internal',
        state: 'hidden',
        xml: sheetData([{ r: 1, cells: [num('A1', '9')] }]),
      },
    ],
  });
  assert.deepEqual(
    tables.tables.map((t) => t.sheet),
    ['Order'],
    'a hidden sheet was read',
  );
  assert.deepEqual(tables.skippedSheets, [
    { sheet: 'Internal', sheetIndex: 2, reason: 'hidden' },
  ]);
});

test('a hidden row is skipped and listed as skipped', () => {
  const tables = book({
    sheets: oneSheet([
      { r: 1, cells: [num('A1', '1')] },
      { r: 2, hidden: true, cells: [num('A2', '2')] },
    ]),
  });
  const table = tables.tables[0]!;
  assert.deepEqual(
    table.rows.map((r) => r.row),
    [1],
    'a hidden row was read',
  );
  assert.deepEqual(table.skippedRows, [2]);
});

test('a hidden column is skipped and listed as skipped', () => {
  const tables = book({
    sheets: oneSheet([
      { r: 1, cells: [num('A1', '1'), num('B1', '2'), num('C1', '3')] },
    ]).map((s) => ({
      ...s,
      xml: `<cols><col min="2" max="2" hidden="1"/></cols>${s.xml}`,
    })),
  });
  assert.deepEqual(
    cell(tables, 1, 'B1'),
    { kind: 'empty' },
    'a hidden column was read',
  );
  assert.deepEqual(cell(tables, 1, 'C1'), { kind: 'number', text: '3' });
  assert.deepEqual(tables.tables[0]!.skippedColumns, ['B']);
});

test('cell kinds: shared text, inline text, booleans, errors and a header row', () => {
  const tables = book({
    strings: ['PO number', 'Paid'],
    sheets: oneSheet([
      {
        r: 1,
        cells: ['<c r="A1" t="s"><v>0</v></c>', '<c r="B1" t="s"><v>1</v></c>'],
      },
      {
        r: 2,
        cells: [
          str('A2', 'PO-1001'),
          '<c r="B2" t="b"><v>1</v></c>',
          '<c r="C2" t="e"><v>#DIV/0!</v></c>',
        ],
      },
    ]),
  });
  assert.equal(tables.tables[0]!.headerRow, 1);
  assert.deepEqual(cell(tables, 1, 'A1'), { kind: 'text', text: 'PO number' });
  assert.deepEqual(cell(tables, 1, 'B2'), { kind: 'boolean', value: true });
  assert.deepEqual(cell(tables, 1, 'C2'), {
    kind: 'empty',
    note: 'error',
    text: '#DIV/0!',
  });
  assert.equal(columnName(64), 'BL');
  assert.equal(FILE_TABLE_LIMITS.rows, 500);
});

// --------------------------------------------------------------------------
// The worker, the read path and the attach path
// --------------------------------------------------------------------------

test('the worker reads a workbook into the same tables, and passes a refusal through by name', async () => {
  const bytes = xlsx({
    strings: ['Qty'],
    sheets: oneSheet([
      { r: 1, cells: ['<c r="A1" t="s"><v>0</v></c>'] },
      { r: 2, cells: [num('A2', '4')] },
    ]),
  });
  assert.deepEqual(
    await readSpreadsheet(bytes, 'xlsx'),
    readFileTables(bytes, 'xlsx'),
  );
  await assert.rejects(
    readSpreadsheet(
      xlsx({ sheets: oneSheet([{ r: 600, cells: [num('A600', '1')] }]) }),
      'xlsx',
    ),
    (error: unknown) =>
      error instanceof FileReadRefusal &&
      /more than 500 rows/u.test(error.message),
  );
});

test('a workbook that takes the worker too long is refused, not waited for', async () => {
  // About 48 MB of empty cells: inside the unpack limit, beyond the worker's
  // 4 s of CPU and 5 s of clock.
  const rows = '<row><c s="0"/><c s="0"/><c s="0"/><c s="0"/></row>'.repeat(
    (48 * MiB) / 52,
  );
  const started = performance.now();
  await assert.rejects(
    readSpreadsheet(
      xlsx({ sheets: [{ name: 'E', xml: `<sheetData>${rows}</sheetData>` }] }),
      'xlsx',
    ),
    (error: unknown) =>
      error instanceof FileReadRefusal && /took too long/u.test(error.message),
  );
  assert.ok(performance.now() - started < 8_000);
});

test('a file to read may be a CSV or XLSX; a file to attach may not', async () => {
  const sheet = xlsx({ sheets: oneSheet([{ r: 1, cells: [num('A1', '1')] }]) });
  const intake = fileIntake(DEMO_DOCUMENT_SCANNER);
  const validateReadContent = (
    bytes: Buffer,
    declaredType: string,
    fileName: string,
  ) => intake({ bytes, declaredType, fileName }, AbortSignal.timeout(10_000));
  const text = Buffer.from('a,b\n1,2\n');
  assert.equal(
    (await validateReadContent(sheet, 'application/octet-stream', 'po.xlsx'))
      .contentType,
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  );
  const read = await validateReadContent(
    text,
    'application/vnd.ms-excel',
    'po.csv',
  );
  assert.equal(read.contentType, 'text/csv');
  assert.equal(read.tables?.tables[0]?.rows.length, 2);
  // Plain text that does not say CSV is not read.
  await assert.rejects(
    validateReadContent(text, 'text/plain', 'notes.txt'),
    /CSV or Excel/u,
  );
  await assert.rejects(
    validateDocumentContent(text, 'text/csv'),
    /PDF, JPEG or PNG/u,
  );
  await assert.rejects(
    validateDocumentContent(
      sheet,
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ),
    /PDF, JPEG or PNG/u,
  );
});

// --------------------------------------------------------------------------
// The fill: the model names a cell, the server copies it (C7)
// --------------------------------------------------------------------------

const field = (over: Partial<FillField>): FillField => ({
  fieldId: 'northstar.app:field.vendor_payment_amount',
  label: 'Amount',
  help: null,
  kind: 'moneyFieldType',
  maximumLength: null,
  precision: 18,
  scale: 2,
  options: [],
  allowedTexts: null,
  ...over,
});
const FIELDS: readonly FillField[] = [
  field({}),
  field({
    fieldId: 'northstar.app:field.vendor_payment_reference',
    label: 'Reference',
    kind: 'textFieldType',
    maximumLength: 80,
    precision: null,
    scale: null,
  }),
  field({
    fieldId: 'northstar.app:field.vendor_payment_date',
    label: 'Date',
    kind: 'dateFieldType',
    precision: null,
    scale: null,
  }),
];
const SHEET_FILE: FileReadInput = (() => {
  const bytes = xlsx({
    strings: ['Reference', 'Amount', 'Date'],
    cellXfs: [0, 14],
    sheets: [
      {
        name: 'Payments',
        xml:
          '<cols><col min="4" max="4" hidden="1"/></cols>' +
          sheetData([
            {
              r: 1,
              cells: [
                '<c r="A1" t="s"><v>0</v></c>',
                '<c r="B1" t="s"><v>1</v></c>',
                '<c r="C1" t="s"><v>2</v></c>',
              ],
            },
            {
              r: 2,
              cells: [
                str('A2', 'PAY-7'),
                num('B2', '1234.5'),
                num('C2', '45657', ' s="1"'),
                num('D2', '99'),
              ],
            },
            { r: 3, cells: [str('A3', 'PAY-8'), num('B3', '12.345')] },
            { r: 4, hidden: true, cells: [num('B4', '77')] },
          ]),
      },
    ],
  });
  return {
    contentType:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    fileName: 'payments.xlsx',
    pages: 0,
    bytes,
    tables: readFileTables(bytes, 'xlsx'),
  };
})();
const admitSheet = (o: Record<string, unknown>) =>
  admitProposal(FIELDS, [SHEET_FILE], {
    value: '',
    snippet: '',
    confidence: 'sure',
    file: 1,
    page: 0,
    cell: '',
    ...o,
  });

test('C7: a spreadsheet value is copied from the cell the model names, never from the model', () => {
  const outcome = admitSheet({ key: 'f1', value: '9999.99', cell: '1!B2' });
  assert.equal(outcome.kind, 'proposal');
  const proposal = outcome.kind === 'proposal' ? outcome.proposal : undefined;
  assert.equal(
    proposal?.value,
    '1234.5',
    'the model’s number was used instead of the cell’s',
  );
  assert.deepEqual(proposal?.source, {
    fileName: 'payments.xlsx',
    page: null,
    sheet: 'Payments',
    cell: 'B2',
  });
  assert.equal(proposal?.snippet, 'Payments!B2 (Amount): 1234.5');
  // Read by code: not marked "read by the AI".
  assert.equal(proposal?.check, undefined);
});

test('C7: without a cell the model’s spreadsheet value is dropped', () => {
  for (const reference of ['', 'B2', '2!B2', '1!B4', '1!D2', '1!Z99', 7])
    assert.equal(
      admitSheet({ key: 'f1', value: '1234.5', cell: reference }).kind,
      'dropped',
      `a value without a readable cell was proposed (${String(reference)})`,
    );
});

test('a cell with more decimals than the field takes is left empty and named, never rounded', () => {
  assert.deepEqual(
    admitSheet({ key: 'f1', cell: '1!B3' }),
    {
      kind: 'unsure',
      fieldId: FIELDS[0]!.fieldId,
      reason: 'moreDecimalsThanField',
    },
    'a value with more decimals than the field was filled',
  );
});

test('a percent cell says "Check this", and hidden cells are mentioned', () => {
  const bytes = xlsx({
    cellXfs: [0, 9],
    sheets: [
      {
        name: 'Terms',
        xml: sheetData([{ r: 1, cells: [num('A1', '0.15', ' s="1"')] }]),
      },
    ],
  });
  const read = (file: FileReadInput, cellRef: string) =>
    admitReply(
      [FIELDS[0]!],
      [file],
      JSON.stringify({
        fields: [
          { key: 'f1', value: '', confidence: 'sure', file: 1, cell: cellRef },
        ],
      }),
    );
  const percent = read(
    { ...SHEET_FILE, bytes, tables: readFileTables(bytes, 'xlsx') },
    '1!A1',
  );
  assert.equal(percent.fields[0]?.value, '0.15');
  assert.equal(percent.fields[0]?.check, 'percent');
  assert.deepEqual(percent.notices, []);
  assert.deepEqual(read(SHEET_FILE, '1!B2').notices, [
    'Hidden sheets, rows and columns were not read.',
  ]);
});

test('cells reach fields of their own kind only', () => {
  const take = (key: string, ref: string) => {
    const outcome = admitSheet({ key, cell: ref });
    return outcome.kind === 'proposal' ? outcome.proposal.value : null;
  };
  assert.equal(
    take('f2', '1!A2'),
    'PAY-7',
    'a cell did not reach a field of its kind',
  );
  assert.equal(take('f3', '1!C2'), '2024-12-31');
  assert.equal(take('f2', '1!B2'), '1234.5');
  assert.equal(take('f1', '1!A2'), null);
  assert.equal(take('f3', '1!B2'), null);
});

test('the model reads a spreadsheet as text with cell references, never as bytes', () => {
  const parts = fileReadParts([SHEET_FILE]);
  assert.deepEqual(
    parts.map((p) => p.kind),
    ['text', 'text'],
  );
  const text = parts[1]!.kind === 'text' ? parts[1]!.text : '';
  assert.match(text, /Sheet 1 "Payments" \(header row 1\)/u);
  assert.match(text, /Row 2: A2="PAY-7" \| B2=1234\.5 \| C2=2024-12-31/u);
  assert.doesNotMatch(text, /99|77/u, 'a hidden cell reached the model');
  const schema = fillOutputSchema(FIELDS, { cells: true });
  assert.ok(schema.properties.fields.items.required.includes('cell'));
  assert.ok(
    !fillOutputSchema(FIELDS).properties.fields.items.required.includes('cell'),
  );
  assert.match(fillSystemPrompt('Payment', FIELDS, { cells: true }), /1!B7/u);
});

test('the spreadsheet text one fill sends is capped, and the cut sheet is named', () => {
  const rows = Array.from({ length: 500 }, (_, i) => ({
    r: i + 1,
    cells: Array.from({ length: 64 }, (_, c) =>
      str(`${columnName(c + 1)}${String(i + 1)}`, 'word '.repeat(4)),
    ),
  }));
  const bytes = xlsx({ sheets: [{ name: 'Big', xml: sheetData(rows) }] });
  const file = { tables: readFileTables(bytes, 'xlsx') };
  const { texts, cut } = spreadsheetTexts([file]);
  assert.deepEqual(cut, ['Big']);
  assert.ok(texts.get(0)!.length <= 120_000);
});

test('sheet names count towards the cap, whatever a file calls them', () => {
  const tables = readFileTables(Buffer.from('a,b\n1,2\n'), 'csv');
  const file = {
    tables: {
      ...tables,
      tables: [{ ...tables.tables[0]!, sheet: 'n'.repeat(200_000) }],
      skippedSheets: [
        {
          sheet: 's'.repeat(200_000),
          sheetIndex: 2,
          reason: 'hidden' as const,
        },
      ],
    },
  };
  assert.ok(
    spreadsheetTexts([file]).texts.get(0)!.length <= 120_000,
    'a sheet name carried the text past its cap',
  );
  assert.equal(
    refusal(() =>
      book({ sheets: [{ name: 'n'.repeat(32), xml: sheetData([]) }] }),
    ).code,
    'damaged',
  );
});

test('a thousands separator is never read as a decimal point', () => {
  assert.deepEqual(
    cell(csv('Item,Qty\nBolt,"1,200"\n'), 1, 'B2'),
    { kind: 'text', text: '1,200' },
    'a quoted 1,200 was read as a number',
  );
  assert.deepEqual(
    cell(csv('Item;Qty\nBolt;1,200\n'), 1, 'B2'),
    { kind: 'text', text: '1,200' },
    'an ambiguous 1,200 was read as a number',
  );
  // "1.200" beside "1,200" proves nothing either: neither is a number.
  assert.deepEqual(cell(csv('Qty;x\n1,200;a\n1.200;b\n'), 1, 'A3'), {
    kind: 'text',
    text: '1.200',
  });
  assert.deepEqual(cell(csv('Qty;x\n1.200;a\n3,5;b\n'), 1, 'A2'), {
    kind: 'number',
    text: '1200',
  });
});

test('a dotted thousand is never read as a decimal where the file writes decimal commas', () => {
  const guess = 'an ambiguous 1.200 was read as 1.2';
  const text = { kind: 'text', text: '1.200' };
  assert.deepEqual(
    cell(csv('Artikel;Gewicht;Preis\nStahl;1.200;3,50\n'), 1, 'B2'),
    text,
    guess,
  );
  // The separator alone is reason enough, and so is a decimal comma elsewhere.
  assert.deepEqual(cell(csv('Item;Kg\nBolt;1.200\n'), 1, 'B2'), text, guess);
  assert.deepEqual(
    cell(csv('Item,Kg,Price\nBolt,1.200,"3,50"\n'), 1, 'B2'),
    text,
    guess,
  );
  assert.deepEqual(cell(csv('Item;Kg\nA;12.500\nB;800\n'), 1, 'B3'), {
    kind: 'number',
    text: '800',
  });
  // A column that proves its own decimal points is read by them.
  for (const proof of ['1.25', '0.500', '1234.500'])
    assert.deepEqual(
      cell(csv(`Item;Kg\nA;1.200\nB;${proof}\n`), 1, 'B2'),
      { kind: 'number', text: '1.200' },
      proof,
    );
  assert.deepEqual(cell(csv('Item,Kg\nBolt,1.200\n'), 1, 'B2'), {
    kind: 'number',
    text: '1.200',
  });
});

test('error cells and formulas without a value count towards the row and column limits', () => {
  const broken = (ref: string) => `<c r="${ref}" t="e"><v>#N/A</v></c>`;
  assert.equal(
    refusal(() =>
      book({ sheets: oneSheet([{ r: 501, cells: [broken('A501')] }]) }),
    ).code,
    'tooManyRows',
    'an error cell beyond the last row was read',
  );
  assert.equal(
    refusal(() =>
      book({
        sheets: oneSheet([{ r: 1, cells: ['<c r="BM1"><f>1+1</f></c>'] }]),
      }),
    ).code,
    'tooManyColumns',
  );
});

test('a cell longer than Excel allows, and one cell given twice, are refused', () => {
  assert.equal(
    refusal(() => csv(`a,b\n${'x'.repeat(32_768)},1\n`)).code,
    'cellTooLong',
  );
  assert.equal(
    refusal(() =>
      book({
        sheets: oneSheet([{ r: 1, cells: [num('A1', '5'), num('A1', '9')] }]),
      }),
    ).code,
    'damaged',
    'the second value of one cell was taken',
  );
});

test('a character reference to nothing is refused', () => {
  for (const reference of ['&#0;', '&#xD800;'])
    assert.equal(
      refusal(() =>
        book({ sheets: oneSheet([{ r: 1, cells: [str('A1', reference)] }]) }),
      ).code,
      'unsafeXml',
    );
});
