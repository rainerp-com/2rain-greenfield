import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assistantRequest,
  fileTotals,
  profileCsv,
  proposeColumns,
  readRows,
  toDecimalString,
  withAssistant,
  type ImportField,
} from '../../packages/runtime/src/import-profile/plan.js';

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
      { kind: 'field', fieldId: 'f.trading_name' },
      { kind: 'newField', label: 'Bays', type: 'number' },
      { kind: 'newField', label: 'Opened', type: 'date' },
      { kind: 'newField', label: 'Active', type: 'yesNo' },
      { kind: 'newField', label: 'Gate code', type: 'text' },
      { kind: 'none', reason: 'amount' },
      { kind: 'none', reason: 'secret' },
      { kind: 'none', reason: 'empty' },
      { kind: 'field', fieldId: 'f.code' },
    ],
  );
  // The ordinary form's own words count too, after the field's own name.
  assert.deepEqual(
    proposeColumns(profile.columns.slice(8), [
      { ...field('Location code'), formLabel: 'Code' },
    ]),
    [{ kind: 'field', fieldId: 'f.location_code' }],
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
      { row: 2, cells: ['Apex', '1250.10'] },
      { row: 3, cells: ['North', '2000.20'] },
    ],
    refused: [],
    leftOut: [{ row: 4, kind: 'total row' }],
  });
  const totals = fileTotals(
    clean.headers,
    clean.rows,
    clean.profile,
    money,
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
