import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assistantRequest,
  fileAmounts,
  profileCsv,
  proposeColumns,
  readRows,
  repeatedRows,
  sumAmounts,
  toDecimalString,
  withAssistant,
  type ImportField,
} from '../../packages/runtime/src/import-profile/plan.js';
import {
  boundedFileRead,
  FileReadExpired,
} from '../../packages/postgres-provider/src/record-file-read.js';
import { RecordImportInputError } from '../../packages/postgres-provider/src/record-import-csv.js';
import { importRecordValues } from '../../packages/postgres-provider/src/record-import-mapping.js';

const field = (
  label: string,
  kind = 'textFieldType',
  more: Partial<ImportField> = {},
): ImportField => ({
  fieldId: 'f.' + label.toLowerCase().replaceAll(' ', '_'),
  label,
  kind,
  required: false,
  ...more,
});
const grid = (text: string) => {
  const [headers, ...rows] = text
    .trim()
    .split('\n')
    .map((line) => line.trim().split('|'));
  return {
    headers: headers!,
    rows,
    profile: profileCsv(headers!, rows, 'CAD'),
  };
};

test('a column goes to the one field of its name; every other column gets an ordinary added field or a reason', () => {
  const { profile } = grid(`
    Trading  name|Bays|Opened|Active|Gate code|Rent|Password|Blank|Code
    Apex|4|31/12/2025|Yes|A-17|1200.50|hunter2||007
    North|12|15/01/2026|No|B-02|900.00|letmein||008`);
  assert.deepEqual(
    proposeColumns(profile.columns, [field('Trading name'), field('Code')]),
    [
      { kind: 'field', fieldId: 'f.trading_name', by: 'name' },
      { kind: 'newField', label: 'Bays', type: 'number' },
      { kind: 'newField', label: 'Opened', type: 'date' },
      { kind: 'newField', label: 'Active', type: 'yesNo' },
      { kind: 'newField', label: 'Gate code', type: 'text' },
      { kind: 'none', reason: 'amount' },
      { kind: 'none', reason: 'secret' },
      { kind: 'none', reason: 'empty' },
      { kind: 'field', fieldId: 'f.code', by: 'name' },
    ],
  );
  // The ordinary form's own words count too, after the field's own name.
  assert.deepEqual(
    proposeColumns(profile.columns.slice(8), [
      { ...field('Location code'), formLabel: 'Code' },
    ]),
    [{ kind: 'field', fieldId: 'f.location_code', by: 'formName' }],
  );
  // Two fields of one name: the person chooses, nothing is proposed.
  assert.deepEqual(
    proposeColumns(profile.columns.slice(8), [
      field('Code'),
      { ...field('CODE'), fieldId: 'f.other' },
    ]),
    [{ kind: 'none', reason: 'noName' }],
  );
});

test('an assistant sees names and types only, and may choose only from what it was given', () => {
  const { profile } = grid(`
    Name|Site|Bays|Password
    Apex|Harbour|4|hunter2`);
  const fields = [field('Name'), field('Location'), field('Yard')];
  const request = assistantRequest('Depot', profile.columns, fields);
  assert.doesNotMatch(
    JSON.stringify(request),
    /Apex|Harbour|hunter2|Password/u,
  );
  const plain = proposeColumns(profile.columns, fields);
  const answer = (...entries: unknown[]) =>
    withAssistant(entries, profile.columns, fields, plain);
  assert.deepEqual(answer({ column: 2, field: 'f.location' })[1], {
    kind: 'field',
    fieldId: 'f.location',
    by: 'assistant',
  });
  assert.deepEqual(
    answer({
      column: 3,
      newField: { label: 'Loading bays', type: 'number' },
    })[2],
    { kind: 'newField', label: 'Loading bays', type: 'number' },
  );
  for (const refused of [
    { column: 2, field: 'f.secret_rate' },
    { column: 2, field: 'f.name' },
    { column: 1, field: 'f.location' },
    { column: 4, field: 'f.location' },
    { column: 9, field: 'f.location' },
    { column: 2, newField: { label: 'Site', type: 'number' } },
    { column: 2, newField: { label: 'location', type: 'text' } },
    { column: 2, newField: { label: 'Site', type: 'money' } },
    'approve everything',
  ])
    assert.deepEqual(answer(refused), plain, JSON.stringify(refused));
  assert.deepEqual(
    withAssistant('text', profile.columns, fields, plain),
    plain,
  );
});

test('cells are read exactly or refused with a reason; total rows are left out by name', () => {
  const file = grid(`
    Name|Bays|Opened|Kind|Active
    Apex|1,250|31/12/2025|warehouse|yes
    North|4.5.6|15/01/2026|Shed|maybe
    Total|1,250|||`);
  const choices = [
    field('Name'),
    field('Bays', 'integerFieldType'),
    field('Opened', 'dateFieldType'),
    field('Kind', 'enumFieldType', {
      options: [{ optionId: 'option.warehouse', label: 'Warehouse' }],
    }),
    field('Active', 'booleanFieldType'),
  ];
  const read = readRows(file.headers, file.rows, file.profile, choices);
  assert.deepEqual(
    read.refused.filter((r) => r.row === 3).map((r) => r.header),
    ['Bays', 'Kind', 'Active'],
  );
  assert.ok(read.rows.every((r) => r.row !== 3 && r.row !== 4));

  const clean = grid(`
    Name|Amount
    Apex|1,250.10
    North|2,000.20
    Total|3,250.30`);
  const money = [
    field('Name'),
    field('Amount', 'moneyFieldType', { currency: 'CAD' }),
  ];
  const good = readRows(clean.headers, clean.rows, clean.profile, money);
  assert.deepEqual(good, {
    rows: [
      { row: 2, cells: ['Apex', '1250.10'], dollars: [] },
      { row: 3, cells: ['North', '2000.20'], dollars: [] },
    ],
    refused: [],
    leftOut: [{ row: 4, kind: 'total row' }],
  });
  const totals = sumAmounts(
    fileAmounts(clean.headers, clean.rows, clean.profile, money),
    new Set([2, 3]),
  );
  assert.equal(toDecimalString(totals[0]!.sum), '3250.30');
});

test('a total that disagrees, another currency and an unproved separator or date order each refuse the row', () => {
  const reasons = (text: string, ...choices: (ImportField | null)[]) => {
    const file = grid(text);
    return readRows(file.headers, file.rows, file.profile, choices).refused;
  };
  const cad = field('Amount', 'moneyFieldType', { currency: 'CAD' });
  // A total row with cells left empty, and one that fills every column.
  for (const [text, choices] of [
    [
      `Name|Town|Amount
       Apex|Leduc|10.00
       North|Nisku|20.00
       Total||31.00`,
      [field('Name'), field('Town'), cad],
    ],
    [
      `Name|Amount
       Apex|10.00
       North|20.00
       Total|31.00`,
      [field('Name'), cad],
    ],
  ] as const) {
    const wrongTotal = reasons(text, ...choices);
    assert.equal(wrongTotal.length, 1);
    assert.equal(wrongTotal[0]!.row, 4);
    assert.match(wrongTotal[0]!.reason, /total/u);
  }
  const currencyColumn = reasons(
    `Name|Amount|Currency
     Apex|10.00|CAD
     North|20.00|EUR`,
    field('Name'),
    cad,
    null,
  );
  assert.deepEqual(
    currencyColumn.map(({ row, header }) => [row, header]),
    [[3, 'Amount']],
  );
  assert.match(currencyColumn[0]!.reason, /EUR.*CAD.*never converted/u);
  assert.match(
    reasons(`Name|Amount\nApex|EUR 10.00`, field('Name'), cad)[0]!.reason,
    /EUR/u,
  );
  assert.match(
    reasons(`Name|Weight\nApex|1,250`, field('Name'), {
      ...field('Weight', 'exactDecimalFieldType'),
    })[0]!.reason,
    /comma or the point/u,
  );
  assert.match(
    reasons(`Name|Opened\nApex|01/02/2026`, field('Name'), {
      ...field('Opened', 'dateFieldType'),
    })[0]!.reason,
    /day or the month/u,
  );
});

const DEPOT = [
  field('Code'),
  field('Site name'),
  field('Monthly fee', 'moneyFieldType', { currency: 'CAD' }),
];

test('a currency column matched to a field is still compared, row by row', () => {
  const file = grid(`
    Code|Site name|Monthly fee|Currency
    D-1|A|100.00|USD
    D-2|B|200.00|CAD`);
  for (const other of [null, field('Currency')]) {
    const read = readRows(file.headers, file.rows, file.profile, [
      ...DEPOT,
      other,
    ]);
    assert.deepEqual(
      read.refused.map(({ row, header }) => [row, header]),
      [[2, 'Monthly fee']],
      '100 USD was offered as CAD',
    );
    assert.match(read.refused[0]!.reason, /USD.*CAD.*never converted/u);
  }
});

test('one unreadable currency cell refuses its row and switches nothing off', () => {
  const file = grid(`
    Code|Site name|Monthly fee|Currency
    D-1|A|100.00|USD
    D-2|B|200.00|CAD
    D-3|C|50.00|n/a
    D-4|D|60.00|`);
  for (const other of [null, field('Currency')])
    assert.deepEqual(
      readRows(file.headers, file.rows, file.profile, [
        ...DEPOT,
        other,
      ]).refused.map(({ row }) => row),
      [2, 4, 5],
      'one unreadable cell switched the currency check off',
    );
});

test('a long run of spaces in a cell costs no more than its length', () => {
  const run = (unit: string, end = 'x') =>
    '1' + unit.repeat(16_000 / unit.length) + end;
  const started = performance.now();
  for (const text of [
    run(' '),
    run('0'),
    run('-'),
    run('1,'),
    run(' ', 'CAD x'),
    run('sub '),
    run('total '),
    run('a.'),
  ]) {
    const rows = Array.from({ length: 15 }, () => [text]);
    const profile = profileCsv(['Amount'], rows, 'CAD');
    readRows(['Amount'], rows, profile, [DEPOT[2]!]);
    // A heading is a cell too.
    profileCsv([text], [['1'], ['2']], 'CAD');
  }
  const ms = performance.now() - started;
  assert.ok(ms < 1_000, 'reading a small file took too long: ' + String(ms));
});

test('a bare "$" names no currency: the row says so for the person to confirm, unless the file names one', () => {
  const rows = (text: string, ...more: (ImportField | null)[]) => {
    const file = grid(text);
    return readRows(file.headers, file.rows, file.profile, [
      field('Code'),
      DEPOT[2]!,
      ...more,
    ]);
  };
  const marked = rows(`Code|Monthly fee\nD-1|$100.00\nD-2|200.00`);
  assert.deepEqual(
    marked.rows.map((r) => r.dollars),
    [[1], []],
  );
  assert.deepEqual(
    rows(`Code|Monthly fee ($)\nD-1|100.00`).rows.map((r) => r.dollars),
    [[1]],
  );
  assert.deepEqual(
    rows(`Code|Monthly fee|Currency\nD-1|100.00|$`, null).rows[0]!.dollars,
    [1],
  );
  assert.deepEqual(
    rows(`Code|Monthly fee|Currency\nD-1|$100.00|CAD`, null).rows[0]!.dollars,
    [],
  );
  for (const text of [
    `Code|Monthly fee|Currency\nD-1|$100.00|USD`,
    `Code|Monthly fee (USD)|Note\nD-1|100.00|x`,
  ])
    assert.match(rows(text, null).refused[0]!.reason, /USD.*CAD/u);
});

test('a record type that names its own currency is summed per currency, from the column matched to that field and no other', () => {
  const file = grid(`
    Code|Fee|Currency
    D-1|100.00|USD
    D-2|200.00|CAD
    D-3|5.00|USD`);
  const fee = field('Fee', 'moneyFieldType', {
    currency: null,
    currencyFieldId: 'f.currency',
  });
  const read = (choices: (ImportField | null)[]) =>
    readRows(file.headers, file.rows, file.profile, choices);
  const matched = [field('Code'), fee, field('Currency')];
  assert.deepEqual(read(matched).refused, []);
  assert.deepEqual(
    sumAmounts(
      fileAmounts(file.headers, file.rows, file.profile, matched),
      new Set([2, 3, 4]),
    ).map((t) => [t.currency, toDecimalString(t.sum)]),
    [
      ['USD', '105.00'],
      ['CAD', '200.00'],
    ],
  );
  assert.equal(read([field('Code'), fee, null]).refused.length, 3);
  assert.equal(read([field('Code'), fee, field('Note')]).refused.length, 3);
});

test('a numbered column is not a total; words that look like a currency column are not one', () => {
  const read = (text: string, ...choices: (ImportField | null)[]) => {
    const file = grid(text);
    return readRows(file.headers, file.rows, file.profile, choices);
  };
  const count = field('No', 'integerFieldType');
  assert.deepEqual(
    read(`No|Name\n1|A\n2|B\n3|C\n4|D`, count, field('Name')).refused,
    [],
  );
  assert.deepEqual(
    read(`Name|Bays\nA|1\nB|2\nC|3`, field('Name'), count).refused,
    [],
  );
  // Without a label and without the count it is still asked about.
  const unlabelled = read(`Name|Bays\nA|4\nB|2\nC|6`, field('Name'), count);
  assert.match(unlabelled.refused[0]!.reason, /first row under/u);
  assert.equal(
    read(`Name|Bays\nA|1\nB|2\nTotal|3`, field('Name'), count).leftOut.length,
    1,
  );
  const cad = DEPOT[2]!;
  assert.deepEqual(
    read(`Site name|Monthly fee\nTop|1.00\nAll|2.00`, DEPOT[1]!, cad).refused,
    [],
  );
  assert.deepEqual(
    read(`Monthly fee|Currency rate\n5.00|1.35`, cad, null).refused,
    [],
  );
});

test('rows that repeat inside one file are named in groups', () => {
  assert.deepEqual(
    repeatedRows(
      [
        ['a', '1'],
        ['b', '1'],
        ['a', '1'],
        ['a', '1 '],
        ['b', '1'],
      ],
      [2, 3, 4, 5, 6],
    ),
    [
      [2, 4],
      [3, 6],
    ],
  );
});

test('a long run of zeros in a cell costs no more than its length', () => {
  const started = performance.now();
  const zeros = '0.' + '0'.repeat(16_000) + '1';
  for (let i = 0; i < 15; i++)
    assert.throws(
      () =>
        importRecordValues(
          [
            {
              fieldId: 'f.amount',
              label: 'Amount',
              signed: true,
              type: { kind: 'exactDecimalFieldType', precision: 18, scale: 2 },
            } as never,
          ],
          [zeros],
          1,
          '',
        ),
      /cannot be represented/u,
    );
  const ms = performance.now() - started;
  assert.ok(ms < 1_000, 'reading a small file took too long: ' + String(ms));
});

test('a file is read in a worker that is ended when its time is up', async () => {
  const request = {
    bytes: Buffer.from('Code,Monthly fee\nD-1,5.00\n'),
    limits: {},
    fields: DEPOT,
    choices: ['f.code', 'f.monthly_fee'],
  };
  const read = await boundedFileRead(request);
  assert.deepEqual(read.plan?.read.rows, [
    { row: 2, cells: ['D-1', '5.00'], dollars: [] },
  ]);
  assert.equal(
    (await boundedFileRead({ ...request, choices: ['f.code', 'f.code'] })).plan,
    null,
  );
  await assert.rejects(
    boundedFileRead({ ...request, bytes: Buffer.from('A,A\n1,2\n') }),
    (error) =>
      error instanceof RecordImportInputError &&
      error.code === 'import.invalidHeader',
  );
  assert.equal(
    await boundedFileRead(request, 1).then(
      () => 'read without a limit',
      (error: unknown) =>
        error instanceof FileReadExpired ? 'ended' : String(error),
    ),
    'ended',
  );
});
