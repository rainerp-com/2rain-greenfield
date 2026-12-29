// EXCEL-IN-1: a sheet of a workbook as rows, each cell as its field reads it.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readRecordFile } from '../../packages/postgres-provider/src/record-file-read.js';
import { readFileTables } from '../../packages/runtime/src/file-table.mjs';
import type { ImportField } from '../../packages/runtime/src/import-profile/plan.js';
import {
  SheetRefusal,
  sheetRows,
} from '../../packages/runtime/src/import-profile/sheet-table.js';
import { workbook, type Cell } from '../helpers/workbook.js';

const field = (
  fieldId: string,
  kind: string,
  more: Partial<ImportField> = {},
): ImportField => ({
  fieldId,
  label: fieldId,
  kind,
  required: false,
  ...more,
});
const FIELDS = [
  field('code', 'textFieldType'),
  field('name', 'textFieldType', { required: true }),
  field('bought', 'dateFieldType'),
  field('price', 'moneyFieldType', { currency: 'CAD' }),
  field('count', 'integerFieldType'),
  field('sold', 'booleanFieldType'),
];
const HEAD: Cell[] = ['Code', 'Name', 'Bought', 'Price', 'Count', 'Sold'];
const tablesOf = (sheets: Parameters<typeof workbook>[0]) =>
  readFileTables(workbook(sheets), 'xlsx');
async function read(
  rows: Cell[][],
  more: { sheet?: number; headerRow?: number } = {},
) {
  const bytes = workbook([{ name: 'Pumps', rows }]);
  const answer = await readRecordFile({
    bytes,
    workbook: { tables: readFileTables(bytes, 'xlsx'), ...more },
    limits: { records: 100 },
    fields: FIELDS,
    choices: FIELDS.map(({ fieldId }) => fieldId),
    currencies: [null, null, null, 'CAD', null, null],
  });
  assert.ok('read' in answer, JSON.stringify(answer));
  return answer.read;
}

test('each cell is read as what its field is, and never by how it looks', async () => {
  const { plan, notes, origins } = await read([
    ['Pumps of the yard'],
    HEAD,
    [
      { n: '123', format: '00000' },
      'Blue kettle',
      { n: '46082', format: 'dd/mm/yyyy' },
      { n: '1234.567', format: '0.00' },
      { n: '7' },
      { b: true },
    ],
    [],
    [
      'A-2',
      { f: '"x"', v: 'Red kettle', text: true },
      null,
      { f: '10*2', v: '20', format: '"CAD" 0.00' },
      null,
      { b: false },
    ],
  ]);
  assert.deepEqual(
    plan!.read.rows.map(({ cells }) => cells),
    [
      ['00123', 'Blue kettle', '2026-03-01', '1234.567', '7', 'true'],
      ['A-2', 'Red kettle', '', '20', '', 'false'],
    ],
  );
  assert.deepEqual(plan!.read.refused, []);
  assert.equal(plan!.asksStyle, false);
  // The rows as the spreadsheet counts them.
  assert.deepEqual(
    origins!.map(({ row }) => row),
    [3, 5],
  );
  assert.deepEqual(notes, [
    'Row 2 names the columns. 1 row above it was not read.',
    '2 cells are worked out by a formula. The value that the file holds was read; nothing was worked out anew.',
  ]);
});

test('what cannot be read is named by its row and column, and its row stays out', async () => {
  const good: Cell[] = ['A', 'Kettle', null, { n: '1' }, { n: '1' }, null];
  const at = (column: number, cell: Cell) =>
    good.map((one, i) => (i === column ? cell : one));
  const { plan } = await read([
    HEAD,
    good,
    at(3, { f: 'A1*2' }),
    at(3, { e: '#N/A' }),
    at(3, { n: '0.15', format: '0%' }),
    at(3, '1,234'),
    at(3, '1.234'),
    at(3, { n: '12', format: '"USD" 0.00' }),
    at(2, { n: '46082' }),
    at(2, { n: '46082.5', format: 'dd/mm/yyyy hh:mm' }),
    at(4, { n: '46082', format: 'dd/mm/yyyy' }),
    at(5, 'perhaps'),
    at(3, 'n/a'),
  ]);
  assert.deepEqual(
    plan!.read.rows.map(({ row }) => row),
    [2],
  );
  const said = new Map(
    plan!.read.refused.map(({ row, header, reason }) => [
      row,
      `${header!}: ${reason}`,
    ]),
  );
  assert.equal(said.size, 11);
  for (const [row, words] of [
    [3, /^Price: It is a formula, and the file holds no value/u],
    [4, /^Price: The spreadsheet shows an error here \(#N\/A\)/u],
    [5, /^Price: It is a percentage \(15%\)/u],
    [6, /^Price: "1,234" stands there as text, and can be read two ways/u],
    [7, /^Price: "1\.234" stands there as text/u],
    [8, /^Price: The file says USD here, and you said .* CAD/u],
    [9, /^Bought: 46082 is a number, not a date/u],
    [10, /^Bought: It holds a time of day too \(2026-03-01 12:00:00\)/u],
    [11, /^Count: It is a date \(2026-03-01\), not a number/u],
    [12, /^Sold: "perhaps" is not Yes or No/u],
    [13, /^Price: "n\/a" is not a number/u],
  ] as const)
    assert.match(said.get(row)!, words);
});

test('merged cells: only the first of them has a value, the others are named', async () => {
  const bytes = workbook([
    {
      name: 'Pumps',
      rows: [HEAD, ['A', 'Kettle'], ['B', null]],
      merges: ['B2:B3'],
    },
  ]);
  const answer = await readRecordFile({
    bytes,
    workbook: { tables: readFileTables(bytes, 'xlsx') },
    limits: { records: 100 },
    fields: FIELDS,
    choices: FIELDS.map(({ fieldId }) => fieldId),
  });
  assert.ok('read' in answer);
  assert.deepEqual(
    answer.read.plan!.read.refused.map(({ row, header }) => [row, header]),
    [[3, 'Name']],
  );
});

test('the person chooses the sheet and the row of names; the rest is said', () => {
  const tables = tablesOf([
    { name: 'Notes', rows: [['Read me']] },
    { name: 'Pumps', rows: [['Our pumps', 'May'], ['Name'], ['Kettle']] },
    { name: 'Old', rows: [['Name'], ['Pot']] },
  ]);
  const first = sheetRows(tables, {});
  assert.deepEqual([first.chosen.sheet, first.chosen.headerRow], [2, 1]);
  const own = sheetRows(tables, { sheet: 2, headerRow: 2 });
  assert.deepEqual([own.headers, own.rows], [['Name'], [['Kettle']]]);
  assert.match(own.notes[0]!, /sheet “Pumps”, one of 3/u);
  assert.deepEqual(sheetRows(tables, { sheet: 3 }).rows, [['Pot']]);
  for (const [choice, words] of [
    [{ sheet: 2, headerRow: 9 }, /names no column/u],
    [{ sheet: 2, headerRow: 3 }, /there is no row/u],
  ] as const)
    assert.throws(
      () => sheetRows(tables, choice),
      (error) => error instanceof SheetRefusal && words.test(error.message),
    );
});

test('a column without a name and two of one name are refused by their letters', () => {
  for (const [head, words] of [
    [['Name', null, 'Code'], /Column B has values and no name in row 1/u],
    [['Name', 'Code', 'Name'], /Columns A and C are both called “Name”/u],
  ] as const)
    assert.throws(
      () =>
        sheetRows(
          tablesOf([{ name: 'S', rows: [[...head], ['a', 'b', 'c']] }]),
          { headerRow: 1 },
        ),
      words,
    );
});
