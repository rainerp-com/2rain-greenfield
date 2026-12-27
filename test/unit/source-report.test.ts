/**
 * BOOKS-REPORT-1, without a database: a report over rows any engine lists.
 * The figures are worked out by hand; two trades, one block.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SourceReportChoicesSchema,
  sourceReportProblem,
  type EngineSource,
  type SourceReportChoices,
} from '../../packages/canonical-model/src/source-report.js';
import {
  comparedPeriod,
  exactOf,
  exactText,
  readSourceReport,
  type SourceReading,
  type SourceReportPart,
  type SourceRow,
} from '../../packages/canonical-model/src/source-report-read.js';

const account = [
  { columnId: 'account', label: 'Account', kind: 'text' },
  { columnId: 'kind', label: 'Kind of account', kind: 'text' },
  { columnId: 'currency', label: 'Currency', kind: 'text' },
  { columnId: 'net', label: 'Net', kind: 'amount', per: 'currency' },
] as const;
const books: EngineSource = {
  sourceId: 'invented.books:source.lines',
  label: 'Posted lines',
  row: 'one line of a posted entry',
  columns: [
    ...account,
    { columnId: 'day', label: 'Day', kind: 'day' },
    { columnId: 'entry', label: 'Entry', kind: 'text' },
    {
      columnId: 'back',
      label: 'Takes back',
      kind: 'choice',
      options: [{ id: 'yes', label: 'Yes' }],
    },
  ],
  dayColumnId: 'day',
  bundleColumnId: 'entry',
  takenBackColumnId: 'back',
  stoodAt: 'invented.books:source.balances',
};
const balances: EngineSource = {
  sourceId: 'invented.books:source.balances',
  label: 'Balances',
  row: 'one account',
  columns: account,
};
const shelf: EngineSource = {
  sourceId: 'invented.shelf:source.lots',
  label: 'Stock there now',
  row: 'one lot in one place',
  columns: [
    { columnId: 'item', label: 'Item', kind: 'text' },
    { columnId: 'place', label: 'Place', kind: 'text' },
    { columnId: 'lot', label: 'Lot', kind: 'text' },
    { columnId: 'until', label: 'Last good day', kind: 'day' },
    { columnId: 'unit', label: 'Unit', kind: 'text' },
    { columnId: 'currency', label: 'Currency', kind: 'text' },
    { columnId: 'free', label: 'There', kind: 'quantity', per: 'unit' },
    { columnId: 'value', label: 'Value', kind: 'amount', per: 'currency' },
  ],
};
const sources = [books, balances, shelf];

/** A posted entry: account, kind, amount; debit is above zero. */
const entry = (
  number: string,
  day: string,
  lines: readonly (readonly [string, string, string])[],
  more: SourceRow = {},
): SourceRow[] =>
  lines.map(([code, kind, net]) => ({
    entry: number,
    day,
    account: code,
    kind,
    net,
    currency: 'CAD',
    back: null,
    ...more,
  }));
const level = (code: string, kind: string, net: string, currency = 'CAD') => ({
  account: code,
  kind,
  net,
  currency,
});

const cash: SourceReportChoices = SourceReportChoicesSchema.parse({
  sourceId: books.sourceId,
  keep: [{ kind: 'oneOf', columnId: 'kind', values: ['cash'] }],
  rows: {
    kind: 'lines',
    against: true,
    lines: [
      {
        kind: 'sorted',
        lineId: 'customers',
        label: 'Customers',
        when: [{ kind: 'oneOf', columnId: 'kind', values: ['receivable'] }],
      },
      {
        kind: 'sorted',
        lineId: 'suppliers',
        label: 'Suppliers',
        when: [{ kind: 'oneOf', columnId: 'kind', values: ['payable'] }],
      },
      {
        kind: 'sorted',
        lineId: 'costs',
        label: 'Costs',
        when: [
          { kind: 'oneOf', columnId: 'kind', values: ['expense', 'fees'] },
        ],
      },
      {
        kind: 'sorted',
        lineId: 'loans',
        label: 'Loans',
        when: [{ kind: 'oneOf', columnId: 'kind', values: ['loan'] }],
      },
      {
        kind: 'sum',
        lineId: 'work',
        label: 'From work',
        of: ['customers', 'suppliers', 'costs'],
      },
    ],
    rest: 'Not sorted',
    restBy: 'account',
    onlyFilled: false,
  },
  figures: [
    { columnId: 'net', label: 'In', show: 'in' },
    { columnId: 'net', label: 'Out', show: 'out' },
    { columnId: 'net', label: 'Together', show: 'net' },
  ],
  balance: {
    opening: 'At the start',
    movement: 'Movement',
    closing: 'At the end',
    by: ['account'],
  },
  csv: true,
});

/** Every row as its name and its figures, one period. */
const said = (part: SourceReportPart | undefined, at = 0) =>
  Object.fromEntries(
    (part?.rows ?? []).map((row) => [
      row.keys.map((key) => key ?? '-').join(' · '),
      row.cells[at]!.map((cell) => cell.amounts.map((a) => a.value).join('+')),
    ]),
  );
const read = (
  choices: SourceReportChoices,
  source: EngineSource,
  readings: readonly SourceReading[],
  today = '2027-01-31',
) => {
  assert.equal(sourceReportProblem(choices, sources), null);
  return readSourceReport({ choices, source, readings, today });
};

const month: SourceRow[] = [
  ...entry('11', '2027-01-04', [
    ['1000', 'cash', '300.00'],
    ['1100', 'receivable', '-300.00'],
  ]),
  ...entry('12', '2027-01-08', [
    ['2000', 'payable', '175.00'],
    ['1000', 'cash', '-175.00'],
  ]),
  ...entry('13', '2027-01-10', [
    ['6000', 'expense', '100.00'],
    ['1000', 'cash', '-100.00'],
  ]),
  // Between two of its own accounts.
  ...entry('14', '2027-01-12', [
    ['1010', 'cash', '400.00'],
    ['1000', 'cash', '-400.00'],
  ]),
  // No money in it at all.
  ...entry('15', '2027-01-13', [
    ['1100', 'receivable', '900.00'],
    ['4000', 'revenue', '-900.00'],
  ]),
];

void test('money of a month: 1,000.00, 25.00 of movement, 1,025.00', () => {
  const [part, ...others] = read(cash, books, [
    {
      rows: month,
      opening: [
        level('1000', 'cash', '1000.00'),
        level('1100', 'receivable', '50.00'),
      ],
      closing: [
        level('1000', 'cash', '625.00'),
        level('1010', 'cash', '400.00'),
        level('1100', 'receivable', '650.00'),
      ],
    },
  ]);
  assert.equal(others.length, 0);
  assert.equal(part!.per, 'CAD');
  assert.deepEqual(said(part), {
    Customers: ['300.00', '0.00', '300.00'],
    Suppliers: ['0.00', '175.00', '-175.00'],
    Costs: ['0.00', '100.00', '-100.00'],
    Loans: ['0.00', '0.00', '0.00'],
    'From work': ['300.00', '275.00', '25.00'],
    '-': ['300.00', '275.00', '25.00'],
  });
  assert.deepEqual(part!.balances, [
    [
      {
        keys: ['1000'],
        opening: '1000.00',
        movement: '-375.00',
        closing: '625.00',
      },
      {
        keys: ['1010'],
        opening: '0.00',
        movement: '400.00',
        closing: '400.00',
      },
      {
        keys: null,
        opening: '1000.00',
        movement: '25.00',
        closing: '1025.00',
        ties: true,
      },
    ],
  ]);
});

void test('rent of 100.00 paid with 80.00 and a loan of 20.00 is not sorted, by its number', () => {
  const [part] = read(cash, books, [
    {
      rows: entry('16', '2027-01-20', [
        ['6000', 'expense', '100.00'],
        ['1000', 'cash', '-80.00'],
        ['2500', 'loan', '-20.00'],
      ]),
      opening: [level('1000', 'cash', '100.00')],
      closing: [level('1000', 'cash', '20.00')],
    },
  ]);
  const rest = part!.rows.find((row) => row.kind === 'rest')!;
  assert.deepEqual(rest.keys, ['Not sorted']);
  assert.deepEqual(said(part)['Not sorted'], ['0.00', '80.00', '-80.00']);
  assert.deepEqual(rest.bundles, [
    { all: 1, listed: [{ number: '16', day: '2027-01-20', value: '-80.00' }] },
  ]);
  assert.deepEqual(said(part).Costs, ['0.00', '0.00', '0.00']);
  assert.equal(part!.balances![0]!.at(-1)!.ties, true);
});

void test('one payment for two things has the amount of each, and one kind on both sides is that kind', () => {
  const [part] = read(cash, books, [
    {
      rows: [
        ...entry('1', '2027-01-02', [
          ['2000', 'payable', '60.00'],
          ['6000', 'expense', '40.00'],
          ['1000', 'cash', '-100.00'],
        ]),
        // 100.00 of costs, 3.00 of it given back in the same entry.
        ...entry('2', '2027-01-03', [
          ['6000', 'expense', '100.00'],
          ['6010', 'fees', '-3.00'],
          ['1000', 'cash', '-97.00'],
        ]),
      ],
      opening: [],
      closing: [level('1000', 'cash', '-197.00')],
    },
  ]);
  assert.deepEqual(said(part).Suppliers, ['0.00', '60.00', '-60.00']);
  assert.deepEqual(said(part).Costs, ['0.00', '137.00', '-137.00']);
  assert.equal(
    part!.rows.some((row) => row.kind === 'rest'),
    false,
  );
});

void test('what fits no line stands under its own name and is never left out', () => {
  const [part] = read(cash, books, [
    {
      rows: entry('3', '2027-01-05', [
        ['1300', 'inventory', '58.80'],
        ['1000', 'cash', '-58.80'],
      ]),
      opening: [level('1000', 'cash', '58.80')],
      closing: [level('1000', 'cash', '0.00')],
    },
  ]);
  const own = part!.rows.find((row) => row.kind === 'own')!;
  assert.deepEqual(own.keys, ['1300']);
  assert.deepEqual(said(part)['1300'], ['0.00', '58.80', '-58.80']);
  assert.deepEqual(said(part)['-'], ['0.00', '58.80', '-58.80']);
});

void test('a payment taken back is taken off where it stood', () => {
  const paid: [string, string, string][] = [
    ['2000', 'payable', '175.00'],
    ['1000', 'cash', '-175.00'],
  ];
  const [part] = read(cash, books, [
    {
      rows: [
        ...entry('1', '2027-01-02', paid),
        ...entry(
          '2',
          '2027-01-09',
          paid.map(([a, k, n]) => [
            a,
            k,
            n.startsWith('-') ? n.slice(1) : `-${n}`,
          ]),
          { back: 'yes' },
        ),
      ],
      opening: [level('1000', 'cash', '500.00')],
      closing: [level('1000', 'cash', '500.00')],
    },
  ]);
  assert.deepEqual(said(part).Suppliers, ['0.00', '0.00', '0.00']);
});

void test('an end that was read and does not follow from the movement does not tie', () => {
  const [part] = read(cash, books, [
    {
      rows: month,
      opening: [level('1000', 'cash', '1000.00')],
      closing: [level('1000', 'cash', '1024.99')],
    },
  ]);
  const whole = part!.balances![0]!.at(-1)!;
  assert.deepEqual(
    [whole.movement, whole.closing, whole.ties],
    ['25.00', '1024.99', false],
  );
});

void test('two currencies are two statements, never one sum', () => {
  const parts = read(cash, books, [
    {
      rows: [
        ...month,
        ...entry(
          '17',
          '2027-01-15',
          [
            ['1020', 'cash', '70.00'],
            ['1100', 'receivable', '-70.00'],
          ],
          { currency: 'USD' },
        ),
      ],
      opening: [level('1000', 'cash', '1000.00')],
      closing: [
        level('1000', 'cash', '1025.00'),
        level('1020', 'cash', '70.00', 'USD'),
      ],
    },
  ]);
  assert.deepEqual(
    parts.map((one) => one.per),
    ['CAD', 'USD'],
  );
  assert.deepEqual(said(parts[1]).Customers, ['70.00', '0.00', '70.00']);
  assert.equal(
    parts.every((one) => one.balances![0]!.at(-1)!.ties),
    true,
  );
});

void test('two periods stand side by side, each with its own start and end', () => {
  const [part] = read({ ...cash, compare: 'before' }, books, [
    {
      rows: month,
      opening: [level('1000', 'cash', '1000.00')],
      closing: [level('1000', 'cash', '1025.00')],
    },
    {
      rows: entry('5', '2026-12-05', [
        ['1000', 'cash', '1000.00'],
        ['1100', 'receivable', '-1000.00'],
      ]),
      opening: [],
      closing: [level('1000', 'cash', '1000.00')],
    },
  ]);
  assert.equal(said(part, 0).Customers![2], '300.00');
  assert.equal(said(part, 1).Customers![2], '1000.00');
  assert.deepEqual(
    part!.balances!.map((all) => all.at(-1)!.closing),
    ['1025.00', '1000.00'],
  );
});

void test('the period beside another keeps whole months whole', () => {
  const at = (
    from: string,
    through: string,
    how: 'before' | 'yearBefore' = 'before',
  ) => {
    const other = comparedPeriod({ from, through }, how);
    return `${other.from} ${other.through}`;
  };
  assert.equal(at('2027-03-01', '2027-03-31'), '2027-02-01 2027-02-28');
  assert.equal(at('2027-01-01', '2027-03-31'), '2026-10-01 2026-12-31');
  assert.equal(at('2027-03-10', '2027-03-16'), '2027-03-03 2027-03-09');
  assert.equal(
    at('2028-02-01', '2028-02-29', 'yearBefore'),
    '2027-02-01 2027-02-28',
  );
  assert.equal(
    at('2027-02-01', '2027-02-28', 'yearBefore'),
    '2026-02-01 2026-02-28',
  );
  assert.equal(
    at('2028-02-01', '2028-02-15', 'yearBefore'),
    '2027-02-01 2027-02-15',
  );
  // February of a leap year, a year after an ordinary one: its last day too.
  assert.equal(
    at('2029-02-01', '2029-02-28', 'yearBefore'),
    '2028-02-01 2028-02-29',
  );
});

const lots = (days: number): SourceReportChoices =>
  SourceReportChoicesSchema.parse({
    sourceId: shelf.sourceId,
    keep: [{ kind: 'withinDays', columnId: 'until', days }],
    rows: {
      kind: 'by',
      columns: [
        { columnId: 'until' },
        { columnId: 'item' },
        { columnId: 'lot' },
      ],
    },
    figures: [
      { columnId: 'free', label: 'There', show: 'net' },
      { columnId: 'value', label: 'Value', show: 'net' },
    ],
    csv: true,
  });
const lot = (more: SourceRow): SourceRow => ({
  item: 'Sealant',
  place: 'North',
  lot: 'L-17',
  until: '2027-02-10',
  unit: 'EA',
  currency: 'CAD',
  free: '7',
  value: '34.30',
  ...more,
});

void test('a lot that ends in 10 days is on the list of 14 days and not on that of 7', () => {
  const rows = [lot({})];
  const names = (days: number) =>
    read(lots(days), shelf, [{ rows }])[0]!.rows.map((row) => row.keys);
  assert.deepEqual(names(14), [
    ['2027-02-10', 'Sealant', 'L-17'],
    [null, null, null],
  ]);
  assert.deepEqual(names(7), [[null, null, null]]);
});

void test('a list counts each unit apart, and says what nobody knows', () => {
  const [part] = read(lots(14), shelf, [
    {
      rows: [
        lot({}),
        lot({
          item: 'Oil',
          lot: 'L-2',
          unit: 'L',
          free: '2.5',
          value: null,
          currency: null,
        }),
        lot({ item: 'Tape', lot: 'L-3', until: '2027-01-30' }),
        lot({ item: 'Paint', lot: 'L-4', until: null }),
      ],
    },
  ]);
  assert.deepEqual(
    part!.rows.map((row) => row.keys[1]),
    ['Tape', 'Oil', 'Sealant', null],
  );
  assert.deepEqual(part!.rows.at(-1)!.cells[0], [
    {
      amounts: [
        { per: 'EA', value: '14' },
        { per: 'L', value: '2.5' },
      ],
      unknown: 0,
    },
    { amounts: [{ per: 'CAD', value: '68.60' }], unknown: 1 },
  ]);
  assert.deepEqual(part!.rows[1]!.cells[0]![1], { amounts: [], unknown: 1 });
});

void test('figures are exact: no rounding, and cents stay written', () => {
  assert.equal(exactText(exactOf('25.00')), '25.00');
  assert.equal(
    exactText(exactOf('-0.000000000000000001')),
    '-0.000000000000000001',
  );
  assert.equal(
    exactText(exactOf('99999999999999999999.99')),
    '99999999999999999999.99',
  );
  assert.throws(() => exactOf('1e3'));
  assert.throws(() => exactOf('1,000.00'));
});

void test('choices that do not hold together are refused in words', () => {
  const refused = (change: object, text: RegExp) =>
    assert.match(
      sourceReportProblem(
        SourceReportChoicesSchema.parse({ ...cash, ...change }),
        sources,
      ) ?? '',
      text,
    );
  refused({ sourceId: 'invented.books:source.gone' }, /not offered/u);
  refused({ keep: [] }, /Say first which rows count/u);
  refused(
    { keep: [{ kind: 'oneOf', columnId: 'net', values: ['1'] }] },
    /is a figure/u,
  );
  refused(
    { keep: [{ kind: 'filled', columnId: 'entry' }] },
    /is not known of where it stood/u,
  );
  refused(
    { keep: [{ kind: 'withinDays', columnId: 'kind', days: 7 }] },
    /is no day/u,
  );
  refused(
    {
      rows: {
        ...cash.rows,
        lines: [{ kind: 'sum', lineId: 'all', label: 'All', of: ['nothing'] }],
      },
    },
    /at least one line/u,
  );
  const now = { ...lots(7), compare: 'before' as const };
  assert.match(sourceReportProblem(now, sources) ?? '', /what is there now/u);
});
