// EXCEL-IN-1: a file as rows, each cell as its field reads it; what a column
// leaves open is asked once.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  onceOf,
  openedFile,
  openFileRows,
  plannedFile,
  planFileRows,
  type PlanRequest,
} from '../../packages/postgres-provider/src/file-rows.js';
import type { ImportField } from '../../packages/runtime/src/import-profile/plan.js';
import type { KeptRow } from '../../packages/runtime/src/import-profile/sheet-table.js';
import { workbook, type Cell, type Sheet } from '../helpers/workbook.js';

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
const MONEY = [null, null, null, 'CAD', null, null];

async function planned(
  sheets: readonly Sheet[] | string,
  more: Partial<PlanRequest> & { sheetAt?: number; headerRow?: number } = {},
) {
  const { sheetAt, headerRow, ...rest } = more;
  const file = await openedFile(
    typeof sheets === 'string' ? Buffer.from(sheets) : workbook(sheets),
    typeof sheets === 'string' ? 'csv' : 'xlsx',
  );
  const sheet = file.sheets[sheetAt ?? 0]!;
  return plannedFile(
    {
      fields: FIELDS,
      choices: FIELDS.map(({ fieldId }) => fieldId),
      currencies: MONEY,
      ...rest,
      sheet: {
        ...sheet,
        headerRow: headerRow ?? sheet.headerRow,
        sheets: file.sheets.length,
      },
    },
    file.rows.filter((row) => row.sheet === sheet.sheet),
  );
}
const one = (rows: Cell[][]): Sheet[] => [{ name: 'Pumps', rows }];
const cells = ({ records }: Awaited<ReturnType<typeof planned>>) =>
  records.filter(({ why }) => !why).map(({ rows }) => rows[0]!.cells);

test('each cell is read as what its field is, and never by how it looks', async () => {
  const plan = await planned(
    one([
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
    ]),
  );
  assert.deepEqual(cells(plan), [
    ['00123', 'Blue kettle', '2026-03-01', '1234.567', '7', 'true'],
    ['A-2', 'Red kettle', '', '20', '', 'false'],
  ]);
  // The rows as the spreadsheet counts them.
  assert.deepEqual(
    plan.records.map(({ rows }) => rows[0]!.row),
    [3, 5],
  );
  assert.deepEqual(plan.head.notes, [
    'Row 2 names the columns. 1 row above it was not read.',
    '2 cells are worked out by a formula. The value that the file holds was read; nothing was worked out anew.',
  ]);
});

test('what a cell cannot give is named by its row and column, and its row stays out', async () => {
  const good: Cell[] = ['A', 'Kettle', null, { n: '1' }, { n: '1' }, null];
  let next = 0;
  const at = (column: number, cell: Cell) =>
    good.map((own, i) =>
      i === column ? cell : i === 0 ? `A-${String(next++)}` : own,
    );
  const plan = await planned(
    one([
      HEAD,
      good,
      at(3, { f: 'A1*2' }),
      at(3, { e: '#N/A' }),
      at(3, { n: '12', format: '"USD" 0.00' }),
      at(2, { n: '46082' }),
      at(2, { n: '46082.5', format: 'dd/mm/yyyy hh:mm' }),
      at(4, { n: '46082', format: 'dd/mm/yyyy' }),
      at(5, 'perhaps'),
      at(3, 'n/a'),
    ]),
  );
  assert.deepEqual(plan.head.asks, []);
  assert.equal(cells(plan).length, 1);
  const said = new Map(
    plan.records.flatMap(({ rows, why }) => (why ? [[rows[0]!.row, why]] : [])),
  );
  assert.equal(said.size, 8);
  for (const [row, words] of [
    [3, /^Price: It is a formula, and the file holds no value/u],
    [4, /^Price: The spreadsheet shows an error here \(#N\/A\)/u],
    [5, /^Price: The file says USD here, and you said .* CAD/u],
    [6, /^Bought: 46082 is a number, not a date/u],
    [7, /^Bought: It holds a time of day too \(2026-03-01 12:00:00\)/u],
    [8, /^Count: It is a date \(2026-03-01\), not a number/u],
    [9, /^Sold: "perhaps" is not Yes or No/u],
    [10, /^Price: "n\/a" is not a number/u],
  ] as const)
    assert.match(said.get(row)!, words);
  const merged = await planned([
    {
      name: 'Pumps',
      rows: [HEAD, ['A', 'Kettle'], ['B', null]],
      merges: ['B2:B3'],
    },
  ]);
  assert.match(merged.records[1]!.why!, /^Name: It is part of merged cells/u);
});

test('a percentage, and text that reads two ways, are one question for the column', async () => {
  const rows: Cell[][] = [
    HEAD,
    ['A', 'Pot', '03/04/2026', '1,234', { n: '0.05', format: '0%' }, null],
    ['B', 'Pan', '05/04/2026', '2,500', { n: '0.12', format: '0%' }, null],
  ];
  const asked = await planned(one(rows));
  assert.deepEqual(asked.records, []);
  assert.deepEqual(
    asked.head.asks.map(({ about, example, row, answers }) => [
      about,
      example,
      row,
      answers.map(({ becomes }) => becomes),
    ]),
    [
      ['dates', '03/04/2026', 2, ['2026-04-03', '2026-03-04']],
      ['numbers', '1,234', 2, ['1234', '1.234']],
      ['percent', '5%', 2, ['5', '0.05']],
    ],
  );
  const reads = (own: object[]) => [
    null,
    null,
    own[0]!,
    own[1]!,
    own[2]!,
    null,
  ];
  assert.deepEqual(
    cells(
      await planned(one(rows), {
        reads: reads([
          { dates: 'dayFirst' },
          { numbers: 'dot' },
          { percent: 'whole' },
        ]),
      }),
    ).map((row) => row.slice(2, 5)),
    [
      ['2026-04-03', '1234', '5'],
      ['2026-04-05', '2500', '12'],
    ],
  );
  assert.deepEqual(
    cells(
      await planned(one(rows), {
        reads: reads([
          { dates: 'monthFirst' },
          { numbers: 'comma' },
          { percent: 'fraction' },
        ]),
      }),
    )[0]!.slice(2, 5),
    ['2026-03-04', '1.234', '0.05'],
  );
  // One cell that only one way can read answers for its column.
  const sure = await planned(
    'Code,Name,Bought,Price,Count,Sold\nA,Pot,03/04/2026,"1.234",,\nB,Pan,25/04/2026,"1.234,50",,\n',
  );
  assert.deepEqual(sure.head.asks, []);
  assert.deepEqual(
    cells(sure).map((row) => row.slice(2, 4)),
    [
      ['2026-04-03', '1234'],
      ['2026-04-25', '1234.50'],
    ],
  );
});

test('the person chooses the sheet and the row of names; what is wrong with either is said', async () => {
  const sheets: Sheet[] = [
    { name: 'Notes', rows: [['Read me']] },
    { name: 'Pumps', rows: [['Our pumps', 'May'], ['Name'], ['Kettle']] },
  ];
  const own = (more: object) =>
    planned(sheets, {
      sheetAt: 1,
      choices: ['name'],
      currencies: [null],
      ...more,
    });
  assert.deepEqual(cells(await own({ headerRow: 2 })), [['Kettle']]);
  assert.match(
    (await own({ headerRow: 2 })).head.notes[0]!,
    /“Pumps”, one of 2/u,
  );
  await assert.rejects(own({ headerRow: 9 }), /names no column/u);
  await assert.rejects(own({ headerRow: 3 }), /there is no row/u);
  for (const [head, words] of [
    [['Name', null, 'Code'], /Column B has values and no name in row 1/u],
    [['Name', 'Code', 'Name'], /Columns A and C are both called “Name”/u],
  ] as const)
    await assert.rejects(
      planned(one([[...head], ['a', 'b', 'c']]), { headerRow: 1 }),
      words,
    );
});

test('rows of one key are one record; one wrong row, or two different heads, leave it out whole', async () => {
  const fields = [
    field('number', 'textFieldType', { required: true }),
    field('customer', 'link', { linkTo: 'party' }),
    field('part', 'textFieldType'),
    field('pieces', 'integerFieldType'),
  ];
  const { records } = await planned(
    'Number,Customer,Part,Pieces\nK1,Harbour,Bolt,2\nK2,Yard,Nut,1\nK1,,Nut,3\nK3,Yard,Bolt,x\nK3,Yard,Nut,1\nK4,Yard,Nut,1\nK4,Harbour,Nut,1\n',
    {
      fields,
      choices: fields.map(({ fieldId }) => fieldId),
      currencies: [null, null, null, null],
      keyed: [{ column: 'number', as: 'text' }],
      lineFields: ['part', 'pieces'],
      unique: [{ fieldId: 'number', folded: true }],
      joined: { all: 'one' },
    },
  );
  assert.deepEqual(
    records.map(({ rows, why }) => [rows.map(({ row }) => row), why]),
    [
      [[2, 4], undefined],
      [[3], undefined],
      [[5, 6], 'Row 5, Pieces: "x" is not a number.'],
      [
        [7, 8],
        'Row 8, Customer: Rows 7 and 8 belong to one record and say two different things.',
      ],
    ],
  );
});

test('a record whose rows stand apart, or are there twice, waits for the person’s word', async () => {
  const fields = [
    field('number', 'textFieldType', { required: true }),
    field('part', 'textFieldType'),
    field('pieces', 'integerFieldType'),
  ];
  const read = (
    rows: readonly string[],
    joined?: PlanRequest['joined'],
    totals: readonly string[] = [],
  ) =>
    planned(`Number,Part,Pieces\n${rows.join('\n')}\n`, {
      fields,
      choices: fields.map(({ fieldId }) => fieldId),
      currencies: [null, null, null],
      keyed: [{ column: 'number', as: 'text' }],
      lineFields: ['part', 'pieces'],
      totals,
      ...(joined && { joined }),
    });
  const kept = ({ records }: Awaited<ReturnType<typeof planned>>) =>
    records.map(({ rows, why }) => [
      rows.map(({ row }) => row),
      why === undefined,
    ]);
  // Two lists under each other: K1 whole twice, K2 apart, K3 with two equal lines.
  const file = [
    'K1,Bolt,2',
    'K1,Nut,3',
    'K2,Bolt,1',
    'K3,Pin,5',
    'K3,Pin,5',
    'K4,Cap,1',
    'K4,Rod,1',
    'K1,Bolt,2',
    'K1,Nut,3',
    'K2,Nut,1',
  ];
  const open = await read(file);
  const { of: asked, ...found } = open.head.apart;
  assert.deepEqual(found, {
    count: 3,
    some: [
      { row: 2, rows: [2, 3, 9, 10], name: 'K1', same: true },
      { row: 4, rows: [4, 11], name: 'K2', same: false },
      { row: 5, rows: [5, 6], name: 'K3', same: true },
    ],
  });
  // Known by its records: the same question for the same ones, another for others.
  assert.equal((await read(file, { all: 'one' })).head.apart.of, asked);
  assert.notEqual((await read(file.slice(0, 8))).head.apart.of, asked);
  assert.deepEqual(open.head.notes, []);
  // Nobody said a word: only what cannot be doubted comes in.
  assert.deepEqual(kept(open), [
    [[2, 3, 9, 10], false],
    [[4, 11], false],
    [[5, 6], false],
    [[7, 8], true],
  ]);
  assert.match(
    open.records[0]!.why!,
    /^Rows 2, 3, 9, 10 have the same Number/u,
  );
  assert.match(open.records[1]!.why!, /do not stand together/u);
  assert.deepEqual(kept(await read(file, { all: 'one' })), [
    [[2, 3, 9, 10], true],
    [[4, 11], true],
    [[5, 6], true],
    [[7, 8], true],
  ]);
  const once = await read(file, { all: 'twice', rows: { 5: 'one' } }, [
    'pieces',
  ]);
  assert.deepEqual(kept(once), [
    [[2, 3], true],
    // Nothing of it is there twice, so it was not written twice.
    [[4, 11], false],
    [[5, 6], true],
    [[7, 8], true],
  ]);
  assert.deepEqual(once.head.notes, ['Rows 5 and 6 count as one record.']);
  assert.deepEqual(
    (await read(file, { all: 'one' })).head.notes,
    [
      'Rows 2, 3, 9 and 10 count as one record. Rows 4 and 11 count as one record. Rows 5 and 6 count as one record.',
    ],
    'nobody is told which rows were joined',
  );
  assert.deepEqual(once.head.leftOut, [
    { row: 9, kind: 'the same as row 2' },
    { row: 10, kind: 'the same as row 3' },
  ]);
  assert.equal(once.head.sums.pieces!.sum, '19');
  assert.deepEqual(
    kept(await read(file, { all: 'one', rows: { 2: 'out' } }))[0],
    [[2, 3, 9, 10], false],
  );
  // A list twice over keeps the two equal lines that it has itself.
  for (const [rows, left] of [
    ['A B B A B B', [0, 1, 2]],
    ['A A A', [0]],
    ['A B B', [0, 1]],
    ['A B C A B', [0, 1, 2]],
    ['A B B B B A', [0, 1, 2]],
    ['A B', [0, 1]],
  ] as const)
    assert.deepEqual(onceOf(rows.split(' ')), left, rows);
});

test('two rows of one key, and one value that must differ, are named over the whole file', async () => {
  const text =
    'Code,Name,Bought,Price,Count,Sold\n' +
    Array.from({ length: 900 }, (_, i) => `C-${String(i)},Pot,,,,`).join('\n') +
    '\nC-3,Pan,,,,\n';
  const unique = await planned(text, {
    unique: [{ fieldId: 'code', folded: true }],
  });
  assert.match(unique.records.at(-1)!.why!, /^Code: Row 5 has “C-3” too/u);
  const keyed = await planned(text, {
    keyed: [{ column: 'code', as: 'text' }],
  });
  assert.match(keyed.records.at(-1)!.why!, /The same Code as row 5/u);
});

test('the worker hands on every row of a large file, and says a refusal', async () => {
  const bytes = workbook(
    one([
      HEAD,
      ...Array.from({ length: 1300 }, (_, i): Cell[] => [
        `C-${String(i)}`,
        'Pot',
        null,
        { n: String(i) },
      ]),
    ]),
  );
  const kept: KeptRow[] = [];
  let sheet: Parameters<typeof planFileRows>[0]['sheet'] | undefined;
  await openFileRows(
    bytes,
    'xlsx',
    (opened) => {
      sheet = { ...opened.sheets[0]!, sheets: 1 };
      return Promise.resolve();
    },
    (rows) => {
      kept.push(...rows);
      return Promise.resolve();
    },
  );
  assert.equal(kept.length, 1301);
  let from = 0;
  let count = 0;
  let records = 0;
  await planFileRows(
    {
      sheet: sheet!,
      fields: FIELDS,
      choices: FIELDS.map(({ fieldId }) => fieldId),
      currencies: MONEY,
    },
    () => Promise.resolve(kept.slice(from, (from += 700))),
    (head) => {
      count = head.count;
      return Promise.resolve();
    },
    (some) => {
      records += some.length;
      return Promise.resolve();
    },
  );
  assert.deepEqual([count, records], [1300, 1300]);
  await assert.rejects(
    openFileRows(
      Buffer.from('not a workbook'),
      'xlsx',
      () => Promise.resolve(),
      () => Promise.resolve(),
    ),
    /./u,
  );
});

test('one name on several rows with two sides: one takes from the other', async () => {
  const fields = [
    field('account', 'textFieldType', { required: true }),
    field('side', 'enumFieldType', {
      required: true,
      options: [
        { optionId: 'x', label: 'In' },
        { optionId: 'y', label: 'Out' },
      ],
    } as Partial<ImportField>),
    field('amount', 'decimalFieldType', { currency: 'CAD', required: true }),
  ];
  const notes = async (rows: Cell[][]) =>
    (
      await planned(one([['Account', 'In', 'Out'], ...rows]), {
        fields,
        choices: ['account', 'amount@0', 'amount@1'],
        currencies: [null, 'CAD', 'CAD'],
        sides: { amount: 'amount', side: 'side' },
        keyed: [{ column: 'currency', as: 'text' }],
        lineFields: ['account', 'side', 'amount'],
        once: 'account',
        joined: { all: 'one' },
      } as Partial<PlanRequest>)
    ).head.notes.join(' ');
  const said = 'account A stands on rows 2 and 3: each is a line of its own';
  assert.equal(
    await notes([
      ['A', '500.00', ''],
      ['A', '', '200.00'],
    ]),
    `${said}, together 300.00 in.`,
  );
  assert.equal(
    await notes([
      ['A', '100.00', ''],
      ['A', '', '350.50'],
    ]),
    `${said}, together 250.50 out.`,
  );
  assert.equal(
    await notes([
      ['A', '', '100.00'],
      ['A', '', '50.00'],
    ]),
    `${said}, together 150.00 out.`,
  );
  assert.equal(
    await notes([
      ['A', '70.00', ''],
      ['A', '', '70.00'],
    ]),
    `${said}, together 0.00.`,
  );
});
