// AIM-1b: the AI-IMPORT code profiler (pure; no model, no database).
// Small local tables state each rule; the AIM-0 corpus (merged from
// packet/AIM-0) is profiled at the end and scored against its gold answers.
// Tests named "finding N" are the AIM-1b review's cases (reviews/AIM-1b-review.md).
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
  isSecretShapedName,
  profileTables,
  type DataColumnProfile,
  type ImportProfile,
  type TableProfile,
} from '../../packages/runtime/src/import-profile/profile.js';

import { BUSINESSES } from '../fixtures/ai-import/build.js';
import { corpusTables } from '../fixtures/ai-import/file-tables.js';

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

function one(
  table: FileTable,
  id = 't',
  companyCurrency = 'CAD',
): TableProfile {
  const profile = profileTables([{ id, table }], { companyCurrency });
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
  assert.equal(column(invoices, 'Open Balance').money?.role, 'open');
  assert.equal(column(invoices, 'Amount').money?.role, 'gross');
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
  // Even when its balance happens to be the sum above, a full row with text
  // beyond its name stays data; the coincidence is flagged, not acted on.
  const sums = one(
    textTable('names.csv', [
      ['Name', 'City', 'Balance'],
      ['Harbour Rope', 'Halifax', '10.00'],
      ['Bay Chandlery', 'Dartmouth', '20.00'],
      ['Total Supplies Ltd', 'Halifax', '30.00'],
    ]),
  );
  assert.deepEqual(sums.dataRows, [2, 3, 4], 'claim 2: full named row is data');
  assert.ok(sums.flags.includes('possibleTotalRow'));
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
      ['B', token.replace('Q7', 'Z9'), null],
      ['C', 'plain', null],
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
  assert.ok(
    profile.candidateKeys.every((key) => !key.columns.includes(1)),
    'claim 6: a secret column is never a key',
  );
  const related = profileTables(
    [
      {
        id: 'notes',
        table: textTable('n.csv', [
          ['Ref', 'Notes'],
          ['A', token],
          ['B', token.replace('Q7', 'Z9')],
        ]),
      },
      {
        id: 'keys',
        table: textTable('k.csv', [
          ['Code', 'Owner'],
          [token, 'x'],
          [token.replace('Q7', 'Z9'), 'y'],
        ]),
      },
    ],
    options,
  );
  assert.deepEqual(
    related.relations,
    [],
    'claim 6: a secret column has no relation',
  );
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
      ['B', '4000 0566 5566 5556'],
      ['C', 'x'],
    ]),
  );
  assert.equal(pan.columns[1]?.secret, true);
});

test('keys, blank keys and folded duplicates (C-007 / c-007)', () => {
  const profile = one(customers());
  assert.deepEqual(profile.rowIdentity, {
    stable: false,
    reason: 'keyNotUnique',
    key: [0],
  });
  assert.ok(profile.flags.includes('noStableRowIdentity'));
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

// --- AIM-1b review findings (fix round) --------------------------------------

const rowKinds = (profile: TableProfile) =>
  profile.excludedRows.map(({ row, kind }) => `${row}:${kind}`);
const badRowList = (profile: TableProfile) =>
  profile.badRows.map(({ row, reason }) => `${row}:${reason}`);
const sums = (entry: DataColumnProfile) =>
  (entry.money?.totals ?? []).map(({ currency, sum }) => `${currency} ${sum}`);

test('finding 1a: a "Totals" row is not data and the sum is not doubled', () => {
  const profile = one(
    textTable('totals.csv', [
      ['Num', 'Customer', 'Amount'],
      ['1', 'C-001', '10.00'],
      ['2', 'C-002', '20.00'],
      ['Totals', null, '30.00'],
    ]),
  );
  assert.deepEqual(profile.dataRows, [2, 3], 'F1a: Totals row is data');
  assert.deepEqual(sums(column(profile, 'Amount')), ['CAD 30.00']);
  assert.equal(profile.hasOwnTotalRow, true);
});

test('finding 1b: a total row that carries a currency or text cell is still a total', () => {
  const profile = one(
    textTable('totals-ccy.csv', [
      ['Num', 'Customer', 'Amount', 'Currency', 'Memo'],
      ['1', 'C-001', '10.00', 'CAD', 'first'],
      ['2', 'C-002', '20.00', 'CAD', 'second'],
      ['Total', null, '30.00', 'CAD', 'all invoices'],
    ]),
  );
  assert.deepEqual(profile.dataRows, [2, 3], 'F1b: total with text is data');
  assert.deepEqual(sums(column(profile, 'Amount')), ['CAD 30.00']);
  assert.deepEqual(column(profile, 'Amount').money?.ownTotal, {
    row: 4,
    value: '30.00',
    agrees: true,
  });
});

test('finding 1c: Subtotal, Sub-total and Grand Total rows are not data', () => {
  const profile = one(
    textTable('sub.csv', [
      ['Item', 'Amount'],
      ['A', '10'],
      ['B', '20'],
      ['Subtotal', '30'],
      ['C', '5'],
      ['Sub-total', '5'],
      ['Grand Total', '35'],
    ]),
  );
  assert.deepEqual(
    rowKinds(profile),
    ['4:subtotal', '6:subtotal', '7:grandTotal'],
    'F1c: subtotal labels',
  );
  assert.deepEqual(profile.dataRows, [2, 3, 5]);
});

test('finding 1d: a total row the label rule misses is flagged, never silent', () => {
  const profile = one(
    textTable('nolabel.csv', [
      ['Num', 'Customer', 'Amount'],
      ['1', 'C-001', '10.00'],
      ['2', 'C-002', '20.00'],
      [null, null, '30.00'],
    ]),
  );
  assert.deepEqual(
    badRowList(profile).filter((row) => row.endsWith('possibleTotalRow')),
    ['4:possibleTotalRow'],
    'F1d: unlabelled total is silent',
  );
  assert.ok(profile.flags.includes('possibleTotalRow'));
});

test('finding 2: only ISO 4217 codes mark a currency; INV1001 is a key, 5 PCS is not money', () => {
  assert.equal(
    parseAmount('INV1001', 'dot'),
    null,
    'F2: INV1001 read as money',
  );
  assert.equal(parseAmount('5 PCS', 'dot'), null);
  assert.equal(parseAmount('JOB 1001', 'dot'), null);
  assert.equal(parseAmount('USD 5.00', 'dot')?.currency, 'USD');
  assert.equal(parseAmount('5.00 EUR', 'dot')?.currency, 'EUR');
  const invoices = one(
    textTable('inv.csv', [
      ['Invoice', 'Customer', 'Amount'],
      ['INV1001', 'C-001', '10.00'],
      ['INV1002', 'C-002', '20.00'],
      ['INV1003', 'C-003', '5.00'],
    ]),
  );
  assert.equal(column(invoices, 'Invoice').type, 'text', 'F2: INV is money');
  assert.deepEqual(invoices.rowIdentity, { stable: true, key: [0] });
  const stock = one(
    textTable('pcs.csv', [
      ['SKU', 'On hand'],
      ['A-1', '5 PCS'],
      ['A-2', '12 PCS'],
    ]),
  );
  assert.notEqual(column(stock, 'On hand').type, 'money');
});

test('finding 3: an unreadable currency cell keeps its row out of every total', () => {
  const profile = one(
    textTable('ccy.csv', [
      ['Ref', 'Amount', 'Currency'],
      ['A', '10.00', 'US'],
      ['B', '20.00', 'US Dollar'],
      ['C', '5.00', 'CAD'],
      ['D', 'USD 7.00', 'CAD'],
    ]),
  );
  assert.deepEqual(
    sums(column(profile, 'Amount')),
    ['CAD 5.00'],
    'F3: unreadable currency relabelled',
  );
  assert.deepEqual(badRowList(profile), [
    '2:currencyUnreadable',
    '3:currencyUnreadable',
    '5:currencyConflict',
  ]);
  const blank = one(
    textTable('ccy-blank.csv', [
      ['Ref', 'Amount', 'Currency'],
      ['A', '10.00', null],
      ['B', '20.00', 'USD'],
    ]),
  );
  assert.deepEqual(sums(column(blank, 'Amount')), ['CAD 10.00', 'USD 20.00']);
  assert.ok(blank.flags.includes('currencyDefaulted'));
});

test('finding 4: gross or open is never guessed from a qualified or bare name', () => {
  const roles = (header: string[], row: string[]) => {
    const profile = one(textTable('roles.csv', [header, row, row]));
    return Object.fromEntries(
      profile.columns.flatMap((entry) =>
        entry.secret ? [] : [[entry.name, entry.money?.role ?? entry.type]],
      ),
    );
  };
  assert.deepEqual(
    roles(
      [
        'Ref',
        'Amount',
        'Amount Paid',
        'Tax Amount',
        'Discount Amount',
        'Open Balance',
      ],
      ['A', '10.00', '1.00', '1.00', '1.00', '9.00'],
    ),
    {
      Ref: 'choiceLike',
      Amount: 'gross',
      'Amount Paid': 'unknown',
      'Tax Amount': 'unknown',
      'Discount Amount': 'unknown',
      'Open Balance': 'open',
    },
    'F4: qualified name read as gross',
  );
  assert.deepEqual(
    roles(
      ['Customer', 'Current', '1 - 30', '31 - 60', 'Total'],
      ['C-001', '10.00', '5.00', '0.00', '15.00'],
    ).Total,
    'unknown',
    'F4: bare Total read as gross',
  );
  assert.equal(
    roles(
      ['Date', 'Description', 'Debit', 'Credit', 'Balance'],
      ['2026-10-01', 'Deposit', '0.00', '100.00', '100.00'],
    ).Balance,
    'unknown',
  );
  const qty = roles(['Item', 'Total Qty'], ['A', '7']);
  assert.equal(qty['Total Qty'], 'integer', 'F4: quantity read as money');
});

test('finding 5: secret names match I3 by substring; short words only as whole tokens', () => {
  const flagged = [
    'Passwords',
    'loginpassword',
    'USERPASSWORD',
    'Password2',
    'creditcard',
    'CARDNUMBER',
    'accesstoken',
    'authtoken',
    'Tokens',
    'Secrets',
    'API Keys',
    'Card on file',
    'PIN',
    'SIN',
    'Lockbox',
  ];
  const clean = ['Business', 'Discard', 'Since', 'Pinned', 'Name', 'Gate code'];
  assert.deepEqual(
    flagged.filter((name) => !isSecretShapedName(name)),
    [],
    'F5: secret name missed',
  );
  assert.deepEqual(
    clean.filter((name) => isSecretShapedName(name)),
    [],
  );
  const profile = one(
    textTable('pw.csv', [
      ['Code', 'Passwords'],
      ['C-1', CANARY],
      ['C-2', 'letmein'],
    ]),
  );
  assert.deepEqual(profile.columns[1], {
    index: 1,
    name: 'Passwords',
    secret: true,
  });
  assert.equal(JSON.stringify(profile).includes(CANARY), false);
});

const HEADERLESS_TOKEN = ['Q7rT2mX9', 'pL4vB8nK', 'c3Hd6Wz1'].join('');
const headerless = () =>
  textTable('headerless.csv', [
    ['C-001', 'hunter-pw', HEADERLESS_TOKEN],
    ['C-002', 'letmein', HEADERLESS_TOKEN.replace('Q7', 'Zz')],
    ['C-003', 'opensesame', HEADERLESS_TOKEN.replace('Q7', 'Yy')],
  ]);

test('finding 6a: a credential-shaped header cell is never published as a column name', () => {
  const profile = one(headerless());
  assert.equal(
    JSON.stringify(profile).includes(HEADERLESS_TOKEN),
    false,
    'F6a: token published as a name',
  );
  assert.deepEqual(profile.columns[2], {
    index: 2,
    name: 'Column 3',
    secret: true,
  });
});

test('finding 6b: a data row taken as the header is flagged headerUncertain', () => {
  const profile = one(headerless());
  assert.ok(
    profile.flags.includes('headerUncertain'),
    'F6b: data row taken as header silently',
  );
  const clean = one(
    textTable('ok.csv', [
      ['Code', 'Name'],
      ['C-001', 'A'],
      ['C-002', 'B'],
    ]),
  );
  assert.equal(clean.flags.includes('headerUncertain'), false);
});

test('finding 7: an item named "Total ..." whose numbers are not a sum stays data, marked', () => {
  const end = one(
    textTable('items.csv', [
      ['Item', 'Qty', 'Price'],
      ['Hinge', '4', '2.50'],
      ['Bracket', '1', '3.00'],
      ['Total Station', '2', '4500.00'],
    ]),
  );
  assert.deepEqual(end.dataRows, [2, 3, 4], 'F7: Total Station dropped');
  assert.equal(end.hasOwnTotalRow, false);
  assert.equal(end.flags.includes('ownTotalDisagrees'), false);
  assert.deepEqual(sums(column(end, 'Price')), ['CAD 4505.50']);
  assert.deepEqual(badRowList(end), ['4:possibleTotalRow']);
  const middle = one(
    textTable('items.csv', [
      ['Item', 'Qty', 'Price'],
      ['Hinge', '4', '2.50'],
      ['Total Station', '2', '4500.00'],
      ['Bracket', '1', '3.00'],
    ]),
  );
  assert.deepEqual(middle.dataRows, [2, 3, 4]);
});

test('finding 8a: barcodes and UUIDs are not secrets', () => {
  // Valid EAN-13 check digits that also pass Luhn: the worst case for a
  // card-number test that accepted 13 digits.
  const ean = [
    '4006381333924',
    '4006381334013',
    '4006381334112',
    '4006381334211',
  ];
  const barcodes = one(
    textTable('ean.csv', [
      ['Item', 'Barcode'],
      ...ean.map((code, index) => [`I${index}`, code]),
    ]),
  );
  assert.equal(barcodes.columns[1]?.secret, false, 'F8a: EAN-13 is secret');
  const uuids = one(
    textTable('uuid.csv', [
      ['Id', 'Name'],
      ['3f2504e0-4f89-11d3-9a0c-0305e82c3301', 'A'],
      ['7c9e6679-7425-40de-944b-e07fc1f90ae7', 'B'],
    ]),
  );
  assert.equal(uuids.columns[0]?.secret, false, 'F8a: UUID is secret');
  assert.deepEqual(uuids.rowIdentity, { stable: true, key: [0] });
});

test('finding 8b: one credential-shaped value does not decide a column, and is never published', () => {
  const token = ['Q7rT2mX9', 'pL4vB8nK', 'c3Hd6Wz1'].join('');
  const profile = one(
    textTable('one.csv', [
      ['Code', 'Notes'],
      ['C-001', 'call before noon'],
      ['C-002', token],
      ['C-003', 'gate on the left'],
    ]),
  );
  assert.equal(profile.columns[1]?.secret, false, 'F8b: one value decided');
  assert.ok(profile.flags.includes('secretShapedValues'));
  assert.equal(
    JSON.stringify(profile).includes(token),
    false,
    'F8b: credential value published',
  );
});

test('finding 9: an own total is compared per currency, never across currencies', () => {
  const profile = one(
    textTable('mixed.csv', [
      ['Ref', 'Amount'],
      ['A', 'USD 10.00'],
      ['B', '20.00'],
      ['Total', '30.00'],
    ]),
  );
  assert.deepEqual(
    column(profile, 'Amount').money?.ownTotal,
    { row: 4, value: '30.00', agrees: null },
    'F9: currencies added together',
  );
  assert.ok(profile.flags.includes('mixedCurrencyTotal'));
  assert.equal(profile.flags.includes('ownTotalDisagrees'), false);
  const named = one(
    textTable('mixed.csv', [
      ['Ref', 'Amount'],
      ['A', 'USD 10.00'],
      ['B', '20.00'],
      ['Total', 'CAD 20.00'],
    ]),
  );
  assert.equal(column(named, 'Amount').money?.ownTotal?.agrees, true);
});

test('finding 10: a stored number with an exponent beyond double range is not a number', () => {
  assert.equal(parseStoredNumber('1e3000000'), null, 'F10: huge exponent read');
  assert.equal(parseStoredNumber('1e-3000000'), null);
  assert.equal(parseStoredNumber('1e401'), null);
  assert.equal(
    toDecimalString(parseStoredNumber('1e3') ?? { units: 0n, scale: 0 }),
    '1000',
  );
});

test('finding 11: more than 64 columns is refused with its own code', () => {
  const wide = Array.from({ length: 65 }, (_, index) => `C${index}`);
  assert.throws(
    () => one(textTable('wide.csv', [wide, wide])),
    (error: unknown) =>
      error instanceof ImportProfileLimitError &&
      error.code === 'aiImport.tooManyColumns',
    'F11: column limit code',
  );
  const edge = Array.from({ length: 64 }, (_, index) => `C${index}`);
  assert.equal(one(textTable('edge.csv', [edge, edge])).columns.length, 64);
});

test('finding 13: a unique free-text column is a candidate, not a stable row identity', () => {
  const profile = one(
    textTable('desc.csv', [
      ['Description', 'Qty'],
      ['Box of screws', '4'],
      ['Hinge', '2'],
      ['Bracket', '1'],
    ]),
  );
  assert.deepEqual(
    profile.rowIdentity,
    { stable: false, reason: 'keyNotNamed', key: [0] },
    'F13: free text taken as identity',
  );
  assert.ok(profile.flags.includes('noStableRowIdentity'));
});

test('finding 14: a one-cell data row is not a group header unless it heads a group', () => {
  const profile = one(
    textTable('groups.csv', [
      ['Num', 'Customer', 'Amount'],
      ['1', 'C-001', '10.00'],
      ['2', null, null],
      ['Total C', null, '10.00'],
      ['3', 'C-002', '5.00'],
      ['Total D', null, '5.00'],
    ]),
  );
  assert.deepEqual(
    profile.dataRows,
    [2, 3, 5],
    'F14: one-cell data row dropped',
  );
  const invoices = one(openInvoices);
  assert.deepEqual(
    rowKinds(invoices).filter((row) => row.endsWith('groupHeader')),
    ['6:groupHeader', '10:groupHeader', '16:groupHeader'],
  );
});

test('finding 15: a title row of two text cells is not the header of a wider table', () => {
  const profile = one(
    textTable('title.csv', [
      ['Harbour Supply', 'Printed 2026'],
      [],
      ['Num', 'Customer', 'Amount'],
      ['1', 'C-001', '10.00'],
      ['2', 'C-002', '20.00'],
    ]),
  );
  assert.equal(profile.headerRow, 3, 'F15: title row taken as header');
  assert.deepEqual(
    profile.columns.map((entry) => entry.name),
    ['Num', 'Customer', 'Amount'],
  );
  assert.ok(profile.flags.includes('headerUncertain'));
});

// --- the AIM-0 corpus (merged from packet/AIM-0) --------------------------------

const CORPUS_CURRENCY: Readonly<Record<string, string>> = Object.fromEntries(
  BUSINESSES.map((source) => [source.gold.business, source.gold.currency]),
);
const CANARIES = BUSINESSES.flatMap((source) => source.gold.canaries);

function profileCorpus() {
  return corpusTables().map((entry) => ({
    ...entry,
    profile: one(
      entry.table,
      entry.gold.id,
      CORPUS_CURRENCY[entry.business] ?? 'CAD',
    ),
  }));
}

test('the AIM-0 corpus: the profiler never silently contradicts the gold answers', (t) => {
  const corpus = profileCorpus();
  assert.ok(corpus.length >= 25, `corpus tables: ${corpus.length}`);
  const wrong: string[] = [];
  let typed = 0;
  let typedRight = 0;
  for (const { business, gold, profile } of corpus) {
    const at = `${business}/${gold.id}`;
    const json = JSON.stringify(profile);
    for (const canary of CANARIES) {
      if (json.includes(canary))
        wrong.push(`${at}: canary ${canary} published`);
    }
    const byName = (header: string) =>
      profile.columns.find(
        (entry) =>
          entry.name === header ||
          (header === '' && entry.name === `Column ${entry.index + 1}`),
      );
    if (
      profile.headerRow !== gold.headerRow &&
      !profile.flags.includes('headerUncertain') &&
      !profile.flags.includes('noHeader')
    ) {
      wrong.push(`${at}: header ${profile.headerRow} unflagged`);
    }
    if (profile.rowIdentity.stable) {
      const key = profile.rowIdentity.key.map(
        (index) => profile.columns[index]?.name,
      );
      // A stable key is strict in this file and lies inside the source key
      // (stock-yard-cases: SKU alone is unique in three rows; gold SKU+Location).
      if (!gold.stableRowIdentity) wrong.push(`${at}: identity guessed`);
      else if (key.some((name) => !(gold.sourceKey ?? []).includes(name ?? '')))
        wrong.push(`${at}: key ${key.join('+')} is not the source key`);
    } else if (!profile.flags.includes('noStableRowIdentity')) {
      wrong.push(`${at}: unstable identity unflagged`);
    }
    const reasons = new Map(
      gold.nonImportRows.map(({ row, reason }) => [row, reason]),
    );
    for (const { row, kind } of profile.excludedRows) {
      if (gold.headerRow !== null && row < gold.headerRow) continue;
      if (kind !== 'blank' && reasons.get(row) !== kind)
        wrong.push(`${at}: row ${row} excluded as ${kind}`);
    }
    const flaggedRows = new Set(profile.badRows.map(({ row }) => row));
    for (const { row, reason } of gold.nonImportRows) {
      if (reason !== 'subtotal' && reason !== 'grandTotal') continue;
      if (!profile.dataRows.includes(row) || flaggedRows.has(row)) continue;
      wrong.push(`${at}: ${reason} row ${row} is silent data`);
    }
    for (const columnGold of gold.columns) {
      const entry = byName(columnGold.header);
      if (entry === undefined) continue;
      if (columnGold.secret === true && !entry.secret)
        wrong.push(`${at}: ${columnGold.header} not secret`);
      if (entry.secret) continue;
      typed += 1;
      if (entry.type === columnGold.type) typedRight += 1;
      const role = entry.money?.role;
      const kind = columnGold.money?.kind;
      if (role !== undefined && role !== 'unknown' && role !== kind)
        wrong.push(`${at}: ${columnGold.header} called ${role}, gold ${kind}`);
    }
    for (const total of gold.totals) {
      const entry = byName(total.column);
      if (entry === undefined || entry.secret || entry.money === null) continue;
      if (total.quantityColumn === undefined) {
        const sum = entry.money.totals.find(
          ({ currency }) => currency === total.currency,
        )?.sum;
        if (sum !== undefined && Number(sum) !== Number(total.sumOfRows))
          wrong.push(
            `${at}: ${total.column} sums ${sum}, gold ${total.sumOfRows}`,
          );
      }
      if (total.fileTotal === null) continue;
      const own = entry.money.ownTotal;
      const agrees = Number(total.fileTotal) === Number(total.sumOfRows);
      if (own === null)
        wrong.push(`${at}: own total of ${total.column} missed`);
      else if (own.agrees !== agrees)
        wrong.push(`${at}: own total of ${total.column} agrees=${own.agrees}`);
    }
  }
  t.diagnostic(
    `corpus: ${corpus.length} tables; column types ${typedRight}/${typed} as gold`,
  );
  assert.deepEqual(wrong, [], 'corpus: silent contradiction of the gold');
});
