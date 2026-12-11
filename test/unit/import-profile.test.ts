// AIM-1b: the AI-IMPORT code profiler (pure; no model, no database).
// Fixtures are local and small: packet/AIM-0 (the Harbour Supply corpus) had
// not been pushed when this packet was built. Each table below is shaped like
// the corresponding AI-IMPORT note section 12 file.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  parseAmount,
  parseStoredNumber,
  toDecimalString,
} from '../../packages/runtime/src/import-profile/exact-decimal.js';
import type {
  FileTable,
  FileTableCell,
} from '../../packages/runtime/src/import-profile/file-table.js';
import {
  ImportProfileLimitError,
  profileTables,
  type DataColumnProfile,
  type ImportProfile,
  type TableProfile,
} from '../../packages/runtime/src/import-profile/profile.js';

const options = { companyCurrency: 'CAD' };
const CANARY = 'canary-Pw-7f3a9c2e1b';

/** Text cells, as a CSV parser hands them over; null is an empty cell. */
function textTable(
  sheet: string,
  rows: readonly (readonly (string | null)[])[],
  headerRow: number | null = null,
): FileTable {
  return {
    sheet,
    headerRow,
    rows: rows.map((cells, index) => ({
      row: index + 1,
      cells: cells.map((text): FileTableCell =>
        text === null || text === ''
          ? { kind: 'empty' }
          : { kind: 'text', text },
      ),
    })),
  };
}

function one(table: FileTable, id = 't'): TableProfile {
  const profile = profileTables([{ id, table }], options);
  return profile.tables[0] as TableProfile;
}

function column(table: TableProfile, name: string): DataColumnProfile {
  const found = table.columns.find((entry) => entry.name === name);
  assert.ok(found, `column ${name}`);
  assert.equal(found.secret, false, `${name} is not secret`);
  return found as DataColumnProfile;
}

// Open Invoices, report layout: title rows, groups with subtotal rows, a grand
// total. Seven invoices; one for an unknown customer; one partly paid.
const openInvoices = textTable('Open Invoices', [
  ['Harbour Supply'],
  ['Open Invoices'],
  ['As of October 31, 2026'],
  [],
  [null, 'Date', 'Num', 'Customer', 'Amount', 'Open Balance'],
  ['C-001'],
  [null, '10/02/2026', '1001', 'C-001', '1,234.50', '1,234.50'],
  [null, '10/09/2026', '1002', 'C-001', '150.00', '120.00'],
  ['Total C-001', null, null, null, '1,384.50', '1,354.50'],
  ['C-002'],
  [null, '10/03/2026', '1003', 'C-002', '800.00', '800.00'],
  [null, '10/05/2026', '1004', 'C-002', '1,000.00', '1,000.00'],
  [null, '10/07/2026', '1005', 'C-002', '287.90', '287.90'],
  [null, '11/03/2026', '1007', 'C-002', '430.00', '430.00'],
  ['Total C-002', null, null, null, '2,517.90', '2,517.90'],
  ['C-099'],
  [null, '10/20/2026', '1006', 'C-099', '310.00', '310.00'],
  ['Total C-099', null, null, null, '310.00', '310.00'],
  [],
  ['TOTAL', null, null, null, '4,212.40', '4,182.40'],
]);

function customers(): FileTable {
  const rows: (string | null)[][] = [
    ['Code', 'Name', 'Email', 'Terms', 'Gate code', 'Portal password'],
  ];
  for (let index = 1; index <= 39; index += 1) {
    const code = `C-${String(index).padStart(3, '0')}`;
    rows.push([
      code,
      index === 12 ? 'Total Supplies Ltd' : `Customer ${index}`,
      `c${index}@example.test`,
      index % 2 === 0 ? 'Net 30' : 'Net 15',
      `G${index}`,
      index === 5 ? CANARY : `pw-${index}`,
    ]);
  }
  rows.push([
    'c-007',
    'Customer 7 (again)',
    'c7b@example.test',
    'Net 15',
    'G7',
    'x',
  ]);
  rows.push([null, 'No Code Ltd', 'nocode@example.test', 'Net 30', 'G0', 'y']);
  return textTable('customers.csv', rows);
}

test('amounts are exact decimals: 90071992547409.93 CAD is 9007199254740993 minor units', () => {
  const profile = one(
    textTable('big.csv', [
      ['Ref', 'Amount'],
      ['A', '90071992547409.93'],
      ['B', '1,234.50'],
    ]),
  );
  const amount = column(profile, 'Amount');
  assert.equal(amount.type, 'money');
  assert.deepEqual(amount.money?.totals, [
    {
      currency: 'CAD',
      sum: '90071992548644.43',
      minorUnits: '9007199254864443',
      rows: 2,
    },
  ]);
  const big = parseAmount('90071992547409.93', 'dot');
  assert.equal(big?.value.units, 9007199254740993n);
  assert.equal(parseAmount('1,234.50', 'dot')?.value.units, 123450n);
});

test('report title rows, group headers, subtotal and grand-total rows are not data', () => {
  const profile = one(openInvoices, 'invoices');
  assert.equal(profile.headerRow, 5);
  assert.deepEqual(profile.dataRows, [7, 8, 11, 12, 13, 14, 17]);
  assert.deepEqual(
    profile.excludedRows.map(({ row, kind }) => `${row}:${kind}`),
    [
      '1:title',
      '2:title',
      '3:title',
      '4:blank',
      '6:groupHeader',
      '9:subtotal',
      '10:groupHeader',
      '15:subtotal',
      '16:groupHeader',
      '18:subtotal',
      '19:blank',
      '20:grandTotal',
    ],
  );
  const open = column(profile, 'Open Balance');
  assert.deepEqual(open.money?.totals, [
    { currency: 'CAD', sum: '4182.40', minorUnits: '418240', rows: 7 },
  ]);
  assert.deepEqual(open.money?.ownTotal, {
    row: 20,
    value: '4182.40',
    agrees: true,
  });
  assert.equal(profile.hasOwnTotalRow, true);
});

test('each money column says gross, open or unknown', () => {
  const invoices = one(openInvoices);
  assert.equal(column(invoices, 'Amount').money?.role, 'gross');
  assert.equal(column(invoices, 'Open Balance').money?.role, 'open');
  const other = one(
    textTable('ar.csv', [
      ['Invoice', 'Invoice Amount', 'Amount Due', 'Paid'],
      ['1', '100.00', '40.00', '60.00'],
      ['2', '50.00', '50.00', '0.00'],
    ]),
  );
  assert.equal(column(other, 'Invoice Amount').money?.role, 'gross');
  assert.equal(column(other, 'Amount Due').money?.role, 'open');
  assert.equal(column(other, 'Paid').money?.role, 'unknown');
});

test('a file total that disagrees with its rows is flagged and is not data', () => {
  const profile = one(
    textTable('short.csv', [
      ['Num', 'Customer', 'Amount'],
      ['1', 'C-001', '10.00'],
      ['2', 'C-002', '20.00'],
      ['Total', null, '31.00'],
    ]),
  );
  assert.deepEqual(profile.dataRows, [2, 3]);
  assert.deepEqual(column(profile, 'Amount').money?.ownTotal, {
    row: 4,
    value: '31.00',
    agrees: false,
  });
  assert.ok(profile.flags.includes('ownTotalDisagrees'));
});

test('a "Total ..." name on a full data row stays data', () => {
  const profile = one(
    textTable('names.csv', [
      ['Name', 'City', 'Balance'],
      ['Total Supplies Ltd', 'Halifax', '10.00'],
      ['Harbour Rope', 'Halifax', '5.00'],
    ]),
  );
  assert.deepEqual(profile.dataRows, [2, 3]);
  assert.equal(profile.hasOwnTotalRow, false);
  assert.equal(one(customers()).dataRows.length, 41);
});

test('a date that could be day-first or month-first is ambiguous, never guessed', () => {
  const dates = (values: string[]) =>
    column(
      one(
        textTable('d.csv', [
          ['Ref', 'Date'],
          ...values.map((v, i) => [`R${i}`, v]),
        ]),
      ),
      'Date',
    ).dateOrder;
  assert.equal(dates(['03/04/2026', '11/03/2026']), 'ambiguous');
  assert.equal(dates(['13/04/2026', '03/04/2026']), 'dayFirst');
  assert.equal(dates(['04/13/2026', '03/04/2026']), 'monthFirst');
  assert.equal(dates(['2026-10-31', '2026-11-01']), 'iso');
  const invoices = one(openInvoices);
  assert.equal(column(invoices, 'Date').dateOrder, 'monthFirst');
  assert.ok(
    one(
      textTable('d.csv', [
        ['Ref', 'Date'],
        ['A', '03/04/2026'],
      ]),
    ).flags.includes('dateOrderAmbiguous'),
  );
});

test('a keyless table has no stable row identity, re-sorted or not', () => {
  const rows = [
    ['Box of screws', '4'],
    ['Box of screws', '4'],
    ['Hinge', '2'],
  ];
  for (const order of [rows, [...rows].reverse()]) {
    const profile = one(
      textTable('count.csv', [['Description', 'Qty'], ...order]),
    );
    assert.deepEqual(profile.rowIdentity, {
      stable: false,
      reason: 'noSourceKey',
    });
    assert.ok(profile.flags.includes('noStableRowIdentity'));
    assert.deepEqual(profile.duplicates.exactRows.length, 1);
  }
});

test('a keyed table keeps its identity under re-sorting; pairs form a key when no column does', () => {
  const stock = [
    ['00123', 'Main', '5', '2.50'],
    ['00123', 'Yard', '3', '2.50'],
    ['00456', 'Main', '-1', '7.00'],
    ['00789', 'Yard', '4', '1.25'],
  ];
  const header = ['SKU', 'Location', 'Qty', 'Unit cost'];
  const forward = one(textTable('stock.csv', [header, ...stock]));
  const backward = one(
    textTable('stock.csv', [header, ...[...stock].reverse()]),
  );
  assert.deepEqual(forward.rowIdentity, { stable: true, key: [0, 1] });
  assert.deepEqual(backward.rowIdentity, forward.rowIdentity);
  const sku = column(forward, 'SKU');
  assert.equal(sku.type, 'text');
  assert.equal(sku.leadingZeroes, true);
  assert.equal(column(forward, 'Location').type, 'choiceLike');
  assert.deepEqual(
    forward.badRows.filter((bad) => bad.reason === 'negativeQuantity'),
    [{ row: 4, reason: 'negativeQuantity', column: 2 }],
  );
});

test('a secret-shaped column keeps only its index and name', () => {
  const profile = one(customers(), 'customers');
  const password = profile.columns.find(
    (entry) => entry.name === 'Portal password',
  );
  assert.deepEqual(password, {
    index: 5,
    name: 'Portal password',
    secret: true,
  });
  assert.equal(JSON.stringify(profile).includes(CANARY), false);
  assert.equal(JSON.stringify(profile).includes('pw-1'), false);
});

test('a column whose values look like credentials is secret whatever its name', () => {
  const token = ['Q7rT2mX9', 'pL4vB8nK', 'c3Hd6Wz1'].join('');
  const profile = one(
    textTable('keys.csv', [
      ['Name', 'Notes', 'Card'],
      ['A', token, null],
      ['B', 'plain', null],
    ]),
  );
  assert.deepEqual(profile.columns[1], {
    index: 1,
    name: 'Notes',
    secret: true,
  });
  assert.deepEqual(profile.columns[2], {
    index: 2,
    name: 'Card',
    secret: true,
  });
  assert.equal(JSON.stringify(profile).includes(token), false);
  const business = one(
    textTable('b.csv', [
      ['Business', 'Since'],
      ['A', '2001'],
      ['B', '2002'],
    ]),
  );
  assert.equal(business.columns[0]?.secret, false);
  const pan = one(
    textTable('p.csv', [
      ['Ref', 'Memo'],
      ['A', '4242 4242 4242 4242'],
      ['B', 'x'],
    ]),
  );
  assert.equal(pan.columns[1]?.secret, true);
});

test('keys, blank keys and folded duplicates (C-007 / c-007)', () => {
  const profile = one(customers());
  assert.deepEqual(profile.rowIdentity, { stable: true, key: [0] });
  assert.deepEqual(profile.candidateKeys[0], {
    columns: [0],
    strict: false,
    blanks: 1,
    duplicateRows: 1,
  });
  assert.deepEqual(profile.duplicates.sameKeyFolded, [
    { values: ['C-007', 'c-007'], rows: [8, 41] },
  ]);
  assert.deepEqual(profile.duplicates.sameKey, []);
  assert.deepEqual(
    profile.badRows.filter((bad) => bad.reason === 'blankKey'),
    [{ row: 42, reason: 'blankKey', column: null }],
  );
  assert.equal(column(profile, 'Terms').type, 'choiceLike');
  assert.deepEqual(column(profile, 'Terms').samples, ['Net 15', 'Net 30']);
});

test('candidate relations across files list their misses', () => {
  const profile: ImportProfile = profileTables(
    [
      { id: 'customers', table: customers() },
      { id: 'invoices', table: openInvoices },
    ],
    options,
  );
  assert.deepEqual(profile.relations, [
    {
      from: { table: 'invoices', column: 3 },
      to: { table: 'customers', column: 0 },
      distinct: 3,
      contained: 2,
      misses: ['C-099'],
    },
  ]);
});

test('number styles: one style per column; a column readable both ways is text', () => {
  const comma = one(
    textTable('eu.csv', [
      ['Ref', 'Price'],
      ['A', '1.234,56'],
      ['B', '7,50'],
    ]),
  );
  assert.equal(column(comma, 'Price').numberStyle, 'comma');
  assert.equal(column(comma, 'Price').money?.totals[0]?.sum, '1242.06');
  const either = one(
    textTable('x.csv', [
      ['Ref', 'Weight'],
      ['A', '1,234'],
      ['B', '2,345'],
    ]),
  );
  assert.equal(column(either, 'Weight').type, 'text');
  assert.equal(column(either, 'Weight').numberStyle, 'ambiguous');
  assert.ok(either.flags.includes('numberStyleAmbiguous'));
});

test('workbook cells: stored numbers (exponent form), dates and booleans read exactly', () => {
  assert.equal(
    toDecimalString(parseStoredNumber('1e-7') ?? { units: 0n, scale: 0 }),
    '0.0000001',
  );
  assert.equal(
    toDecimalString(parseStoredNumber('1.5e3') ?? { units: 0n, scale: 0 }),
    '1500',
  );
  const table: FileTable = {
    sheet: 'Items',
    headerRow: 1,
    rows: [
      {
        row: 1,
        cells: ['SKU', 'Price', 'Since', 'Active'].map((text) => ({
          kind: 'text' as const,
          text,
        })),
      },
      {
        row: 3,
        cells: [
          { kind: 'text', text: 'A1' },
          { kind: 'number', text: '0.1' },
          { kind: 'date', iso: '2026-11-01' },
          { kind: 'boolean', value: true },
        ],
      },
      {
        row: 4,
        cells: [
          { kind: 'text', text: 'A2' },
          { kind: 'number', text: '0.2' },
          { kind: 'date', iso: '2026-11-02' },
          { kind: 'boolean', value: false },
        ],
      },
    ],
  };
  const profile = one(table);
  assert.deepEqual(column(profile, 'Price').money?.totals[0], {
    currency: 'CAD',
    sum: '0.3',
    minorUnits: '30',
    rows: 2,
  });
  assert.equal(column(profile, 'Since').type, 'date');
  assert.equal(column(profile, 'Since').dateOrder, 'iso');
  assert.equal(column(profile, 'Active').type, 'boolean');
  assert.deepEqual(profile.dataRows, [3, 4]);
});

test('bad rows: more decimals than the currency, extra cells; currencies are never converted', () => {
  const profile = one(
    textTable('m.csv', [
      ['Ref', 'Amount', 'Currency'],
      ['A', '12.345', 'CAD'],
      ['B', 'USD 5.00', null, 'extra'],
      ['C', '€3.00', null],
    ]),
  );
  const amount = column(profile, 'Amount');
  assert.deepEqual(amount.money?.totals, [
    { currency: 'CAD', sum: '12.345', minorUnits: null, rows: 1 },
    { currency: 'EUR', sum: '3.00', minorUnits: null, rows: 1 },
    { currency: 'USD', sum: '5.00', minorUnits: '500', rows: 1 },
  ]);
  assert.deepEqual(
    profile.badRows.map(({ row, reason }) => `${row}:${reason}`),
    ['2:amountScale', '3:wrongColumnCount'],
  );
});

test('the profile is deterministic and JSON-ready', () => {
  const inputs = [
    { id: 'customers', table: customers() },
    { id: 'invoices', table: openInvoices },
  ];
  const first = JSON.stringify(profileTables(inputs, options));
  const second = JSON.stringify(profileTables(inputs, options));
  assert.equal(first, second);
  assert.deepEqual(JSON.parse(first), profileTables(inputs, options));
});

test('the profiler stays inside the FileTable limits', () => {
  const rows = Array.from({ length: 501 }, (_, index) => [`R${index}`, '1']);
  assert.throws(
    () => one(textTable('big.csv', rows)),
    (error: unknown) =>
      error instanceof ImportProfileLimitError &&
      error.code === 'aiImport.tooManyRows',
  );
});
