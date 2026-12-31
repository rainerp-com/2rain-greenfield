import assert from 'node:assert/strict';
import test from 'node:test';
import {
  currenciesNamed,
  fileAmounts,
  profileCsv,
  proposeColumns,
  readRows,
  repeatedRows,
  sumAmounts,
  toDecimalString,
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
  const good = readRows(clean.headers, clean.rows, clean.profile, money, [
    null,
    'CAD',
  ]);
  assert.deepEqual(good, {
    rows: [
      { row: 2, cells: ['Apex', '1250.10'] },
      { row: 3, cells: ['North', '2000.20'] },
    ],
    refused: [],
    stops: [],
    leftOut: [{ row: 4, kind: 'total row' }],
  });
  const totals = sumAmounts(
    fileAmounts(clean.headers, clean.rows, clean.profile, money, [null, 'CAD']),
    new Set([2, 3]),
  );
  assert.equal(toDecimalString(totals[0]!.sum), '3250.30');
});

const cad = field('Amount', 'moneyFieldType', { currency: 'CAD' });
/** The person said CAD for every column of amounts, unless told otherwise. */
const said = (
  text: string,
  choices: (ImportField | null)[],
  currency: string | null = 'CAD',
) => {
  const file = grid(text);
  return readRows(
    file.headers,
    file.rows,
    file.profile,
    choices,
    choices.map((one) => (one?.currency === undefined ? null : currency)),
  );
};

test('a total that disagrees stops the file; an unproved separator or date order refuses the row', () => {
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
    const wrong = said(text, [...choices]);
    assert.equal(wrong.stops.length, 1, JSON.stringify(wrong));
    assert.match(
      wrong.stops[0]!,
      /Row 4 is (?:a total that does not equal|called a total and is not the sum)/u,
    );
  }
  assert.match(
    said(`Name|Weight\nApex|1,250`, [
      field('Name'),
      field('Weight', 'exactDecimalFieldType'),
    ]).refused[0]!.reason,
    /comma or the point/u,
  );
  assert.match(
    said(`Name|Opened\nApex|01/02/2026`, [
      field('Name'),
      field('Opened', 'dateFieldType'),
    ]).refused[0]!.reason,
    /day or the month/u,
  );
});

const DEPOT = [
  field('Code'),
  field('Site name'),
  field('Monthly fee', 'moneyFieldType', { currency: 'CAD' }),
];

test('nobody guesses a currency: unsaid, or another than the field has, nothing of the file is offered', () => {
  const file = `Code|Site name|Monthly fee\nD-1|A|100.00`;
  assert.match(said(file, DEPOT, null).stops[0]!, /Say in which currency/u);
  assert.match(
    said(file, DEPOT, 'USD').stops[0]!,
    /are in USD, and Monthly fee is in CAD.*never converted/u,
  );
  assert.deepEqual(said(file, DEPOT).stops, []);
  assert.deepEqual(said(file, DEPOT).refused, []);
});

test('one reader names the currencies of a text, whatever its case and separators', () => {
  for (const [text, ...codes] of [
    ['Monthly fee (USD)', 'USD'],
    ['monthly_fee_usd', 'USD'],
    ['Fee (usd)', 'USD'],
    ['USD FEE', 'USD'],
    ['FEE (USD) PER MONTH', 'USD'],
    ['Fee (US$)', 'USD'],
    ['fee-c$', 'CAD'],
    ['Total USD', 'USD'],
    ['€ 5', 'EUR'],
    ['Fee $'],
    ['Monthly fee'],
    ['Euromast'],
  ] as const)
    assert.deepEqual([...currenciesNamed(text)], codes, text);
});

test('another currency anywhere in the file is refused: heading, cell, currency column, total', () => {
  // Headings, as most systems write them in an export.
  for (const heading of [
    'monthly_fee_usd',
    'Fee (usd)',
    'USD FEE',
    'Fee (US$)',
  ])
    assert.match(
      said(`Code|Site name|${heading}\nD-1|A|100.00`, DEPOT).stops[0] ?? '',
      /the heading names USD/u,
      heading,
    );
  // A total's label.
  assert.match(
    said(
      `Code|Site name|Monthly fee
       D-1|A|100.00
       D-2|B|200.00
       Total USD||300.00`,
      DEPOT,
    ).stops[0] ?? '',
    /a total in USD/u,
  );
  // A column that says it row by row, matched to a field or not.
  for (const [heading, us, ca] of [
    ['Currency', 'USD', 'CAD'],
    ['Devise', 'usd', 'cad'],
  ] as const)
    for (const other of [null, field('Devise')]) {
      const read = said(
        `Code|Site name|Monthly fee|${heading}
         D-1|A|100.00|${us}
         D-2|B|200.00|${ca}
         D-3|C|50.00|?
         D-4|D|60.00|`,
        [...DEPOT, other],
      );
      assert.deepEqual(
        read.refused.map(({ row, header }) => [row, header]),
        [
          [2, 'Monthly fee'],
          [4, 'Monthly fee'],
          [5, 'Monthly fee'],
        ],
        heading,
      );
      assert.match(read.refused[0]!.reason, /says USD.*in CAD/u);
      assert.deepEqual(
        read.rows.map(({ row }) => row),
        [3],
      );
    }
  // The amount itself.
  assert.match(
    said(`Code|Site name|Monthly fee\nD-1|A|EUR 10.00`, DEPOT).refused[0]!
      .reason,
    /says EUR/u,
  );
  // "$" names no country, and the person has said which it is.
  assert.deepEqual(
    said(`Code|Site name|Monthly fee ($)\nD-1|A|$10.00`, DEPOT).refused,
    [],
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

test('a record type that names its own currency needs the column that says it, and one currency for the file', () => {
  const fee = field('Fee', 'moneyFieldType', {
    currency: null,
    currencyFieldId: 'f.currency',
  });
  const text = `
    Code|Fee|Currency
    D-1|100.00|USD
    D-2|200.00|CAD`;
  const read = said(text, [field('Code'), fee, field('Currency')], 'USD');
  assert.deepEqual(read.stops, []);
  assert.deepEqual(
    read.rows.map(({ row }) => row),
    [2],
  );
  const file = grid(text);
  assert.deepEqual(
    sumAmounts(
      fileAmounts(
        file.headers,
        file.rows,
        file.profile,
        [field('Code'), fee, field('Currency')],
        [null, 'USD', null],
      ),
      new Set([2]),
    ).map((t) => [t.currency, toDecimalString(t.sum)]),
    [['USD', '100.00']],
  );
  for (const other of [null, field('Note')])
    assert.match(
      said(text, [field('Code'), fee, other], 'USD').stops[0]!,
      /names its own currency/u,
    );
});

test('a numbered column is not a total; words that look like a currency column are not one', () => {
  const read = (text: string, ...choices: (ImportField | null)[]) =>
    said(text, choices);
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
  assert.deepEqual(
    read(`Site name|Monthly fee\nTop|1.00\nAll|2.00`, DEPOT[1]!, DEPOT[2]!)
      .refused,
    [],
  );
  assert.deepEqual(
    read(`Monthly fee|Currency rate\n5.00|1.35`, DEPOT[2]!, null).refused,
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
    currencies: [null, 'CAD'],
  };
  const read = await boundedFileRead(request);
  assert.deepEqual(read.plan?.read.rows, [{ row: 2, cells: ['D-1', '5.00'] }]);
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

test('the reason column of a file given back is no column of the file', async () => {
  const read = await boundedFileRead({
    bytes: Buffer.from('Code,Why it was not saved\nD-1,"Code: x"\n'),
    limits: {},
    fields: DEPOT,
  });
  assert.deepEqual([read.headers, read.rows], [['Code'], [['D-1']]]);
});

test('EXCEL-IN-1: words come in unquoted, also when the reason column was deleted first', async () => {
  for (const [head, last] of [
    ['Code,Name', ''],
    ['Code,Name,Why it was not saved', ',"Code: x"'],
  ] as const) {
    const read = await boundedFileRead({
      bytes: Buffer.from(
        `${head}\n'+1 555 0101,'@home${last}\nO'Brien,''=A1${last}\n`,
      ),
      limits: {},
      fields: DEPOT,
    });
    assert.deepEqual(
      [read.headers, read.rows],
      [
        ['Code', 'Name'],
        [
          ['+1 555 0101', '@home'],
          ["O'Brien", "'=A1"],
        ],
      ],
    );
  }
});
