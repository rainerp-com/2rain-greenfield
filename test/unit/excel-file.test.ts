import assert from 'node:assert/strict';
import test from 'node:test';

import { csvSheet } from '../../apps/web/src/list-declaration.js';
import {
  taxReportRows,
  type TaxReport,
} from '../../apps/web/src/tax-report.js';
import {
  dayCell,
  excelFile,
  figureCell,
  fileText,
  momentCell,
  type FileCell,
} from '../../packages/runtime/src/excel-file.js';
import {
  readFileTables,
  type FileTableCell,
} from '../../packages/runtime/src/file-table.mjs';
import { csvOfCells } from '../../packages/runtime/src/report-csv-cell.js';

// EXCEL-OUT-1: every Excel file is read back with the repository's own reader.
const read = (bytes: Buffer): FileTableCell[][] =>
  readFileTables(bytes, 'xlsx', {
    fileBytes: 64 * 1024 * 1024,
    sheets: 5,
    rows: 20_000,
    columns: 64,
    unpackedBytes: 256 * 1024 * 1024,
    zipEntries: 1000,
    cellCharacters: 32_767,
  }).tables[0]!.rows.map((row) => [...row.cells]);
const written = (rows: FileCell[][]) =>
  read(excelFile({ title: 'Kennel dogs', rows, about: [] }));

test('money keeps its amount and its currency, a figure its decimals, a code its zeros', () => {
  const [row] = written([
    [
      figureCell('1250.50', 'CAD'),
      figureCell('-0.05', 'USD'),
      figureCell('31.250'),
      figureCell('7'),
      '0007',
      figureCell('12345678901234567.89', 'CAD'),
    ],
  ]);
  const number = (cell: FileTableCell) =>
    cell.kind === 'number' ? [cell.text, cell.format ?? ''] : [cell.kind, ''];
  assert.deepEqual(
    number(row![0]!),
    ['1250.5', 'CAD'],
    'money lost its currency',
  );
  assert.deepEqual(number(row![1]!), ['-0.05', 'USD']);
  assert.equal(number(row![2]!)[0], '31.25');
  assert.equal(number(row![3]!)[0], '7');
  assert.deepEqual(row![4], { kind: 'text', text: '0007' });
  // More digits than a spreadsheet's number holds: every digit, as text.
  assert.deepEqual(row![5], { kind: 'text', text: '12345678901234567.89' });
});

test('a day is a date, a moment is the clock of its zone, and a text never a formula', () => {
  const [row] = written([
    [
      dayCell('2026-03-09'),
      momentCell('2026-03-09T23:30:00Z', 'Europe/Stockholm'),
      momentCell('2026-07-01T10:00:05Z', null),
      '=1+1',
      '+46 700',
      '-x',
      '@a',
      dayCell('not a day'),
    ],
  ]);
  assert.deepEqual(row![0], { kind: 'date', iso: '2026-03-09' });
  assert.deepEqual(row![1], { kind: 'date', iso: '2026-03-10T00:30:00' });
  assert.deepEqual(row![2], { kind: 'date', iso: '2026-07-01T10:00:05' });
  for (const [at, text] of ['=1+1', '+46 700', '-x', '@a'].entries())
    assert.deepEqual(row![3 + at], { kind: 'text', text });
  assert.deepEqual(row![7], { kind: 'text', text: 'not a day' });
});

test('the CSV of the same cells keeps a figure bare and a text quoted against formulas', () => {
  const rows: FileCell[][] = [
    ['=x', figureCell('-5.00', 'CAD'), dayCell('2026-03-09'), '0007', null],
  ];
  assert.equal(csvOfCells(rows), `"'=x","-5.00","2026-03-09","0007",""\r\n`);
  assert.equal(
    csvSheet(rows.map((row) => row.map(fileText))),
    `'=x,-5.00,2026-03-09,0007,\r\n`,
  );
});

test('a text too long for one cell says that it was cut', () => {
  const [row] = written([['a'.repeat(40_000)]]);
  const cell = row![0]!;
  assert.ok(cell.kind === 'text' && cell.text.length === 32_767);
  assert.match(cell.text, /cut: one Excel cell holds 32,767 characters/u);
});

test('the tax report as Excel: amounts are money in their currency, the account code stays text', () => {
  const report: TaxReport = {
    kind: 'report',
    meta: {
      company: 'c',
      from: '2026-01-01',
      through: '2026-03-31',
      opened: false,
      booksStart: '2020-01-01',
      closedThrough: null,
      zone: 'UTC',
      boundary: '00:00:00',
      readInstant: '2026-04-01T00:00:00Z',
    },
    currencies: { CAD: 2 },
    sales: [],
    taxes: [],
    accounts: [
      {
        currency: 'CAD',
        account: 'a',
        code: '2100',
        label: 'tax payable',
        collects: true,
        bills: '-10.00',
        hand: '0.00',
        opening: '0.00',
        movement: '-10.00',
        difference: '0.00',
      },
    ],
    earlyCount: 0,
    early: [],
    brokenCount: 0,
    broken: [],
    ties: true,
    behind: null,
    unposted: { counts: [], rows: [] },
  };
  const rows = written(taxReportRows(report, 'Harbour', () => 'Invoice', null));
  const account = rows.find(
    (row) => row[2]?.kind === 'text' && row[2].text === 'tax payable',
  )!;
  assert.deepEqual(account[1], { kind: 'text', text: '2100' });
  assert.equal(account[3]?.kind === 'number' && account[3].text, '-10');
  assert.equal(
    account[3]?.kind === 'number' && account[3].format,
    'CAD',
    'tax money lost its currency',
  );
  assert.deepEqual(
    rows.find((row) => row[0]?.kind === 'text' && row[0].text === 'From')![1],
    { kind: 'date', iso: '2026-01-01' },
  );
});
