/**
 * INTERCO-REPORT-1: the sums of the engine that puts several companies
 * together. Every amount and name is invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  addTogether,
  type TogetherFacts,
} from '../../packages/postgres-provider/src/companies-together.js';

const id = (n: number) => `10000000-0000-4000-8000-00000000000${String(n)}`;
const [NORTH, SOUTH] = [id(1), id(2)];
type Rows = TogetherFacts['companies'][number]['income']['rows'];
const row = (
  account: number | null,
  kind: Rows[number]['class'],
  code: string,
  label: string,
  current: number,
  group = `kind.${kind}`,
): Rows[number] => ({
  currency_code: 'CAD',
  minor_unit: 2,
  class: kind,
  group: account === null ? null : group,
  account_id: account === null ? null : id(account),
  code,
  label,
  current: String(current),
  prior: '0',
});
const page = (
  company: string,
  statement: 'income' | 'balance',
  rows: Rows,
): TogetherFacts['companies'][number]['income'] => ({
  kind: 'statement',
  meta: {
    company,
    statement,
    from: '2026-01-01',
    through: '2026-01-31',
    priorFrom: null,
    priorThrough: '2025-12-31',
    booksStart: '2025-01-01',
    closedThrough: null,
    zone: 'UTC',
    boundary: '00:00:00',
    record: null,
    recordLabel: null,
    readInstant: '2026-02-01T00:00:00Z',
  },
  rows,
  totals: [],
});
const facts = (
  north: { income?: Rows; balance?: Rows },
  south: { income?: Rows; balance?: Rows },
  more: Partial<TogetherFacts> = {},
): TogetherFacts => ({
  kind: 'together',
  from: '2026-01-01',
  through: '2026-01-31',
  readInstant: '2026-02-01T00:00:00Z',
  companies: [[NORTH, north] as const, [SOUTH, south] as const].map(
    ([company, own]) => ({
      company,
      income: page(company, 'income', own.income ?? []),
      balance: page(company, 'balance', own.balance ?? []),
    }),
  ),
  pairs: [
    { company: NORTH, other: SOUTH, dueFrom: id(3), dueTo: id(4) },
    { company: SOUTH, other: NORTH, dueFrom: id(5), dueTo: id(6) },
  ],
  steps: [],
  ...more,
});
/** North says 500.00, South says 450.00. */
const apart = facts(
  {
    balance: [
      row(3, 'asset', '1910', 'Owed by South', 50000),
      row(null, 'equity', '', 'Earnings not yet closed', 50000),
    ],
  },
  {
    balance: [
      row(6, 'liability', '2510', 'Owed to North', 45000),
      row(null, 'equity', '', 'Earnings not yet closed', -45000),
    ],
  },
);
test('North says 500.00, South says 450.00: 50.00 does not match, with its direction', () => {
  const answer = addTogether(apart);
  assert.deepEqual(answer.owed, [
    {
      owed: NORTH,
      owing: SOUTH,
      saysOwed: '500.00',
      saysOwing: '450.00',
      difference: '50.00',
      signed: '50.00',
      accounts: [true, true],
    },
  ]);
  assert.deepEqual(
    [answer.balance.left, answer.balance.balanced],
    ['0.00', true],
  );
});

test('the same code with another name, or of another kind, is another line', () => {
  const lines = (label: string, group: string) =>
    addTogether(
      facts(
        { income: [row(7, 'income', '4000', 'Sales', 100, 'kind.revenue')] },
        { income: [row(8, 'income', '4000', label, 200, group)] },
      ),
    ).income.lines.map((line) => [line.only, line.together]);
  assert.deepEqual(lines('Sales', 'kind.revenue'), [[null, '3.00']]);
  assert.deepEqual(lines('Sales!', 'kind.revenue'), [
    [NORTH, '1.00'],
    [SOUTH, '2.00'],
  ]);
  assert.deepEqual(lines('Sales', 'kind.other_income'), [
    [NORTH, '1.00'],
    [SOUTH, '2.00'],
  ]);
});

test('a sum is exact beyond what a number of the program holds', () => {
  const big = '9007199254740993';
  const rows = (n: number): Rows => [
    { ...row(n, 'income', '4000', 'Sales', 0), current: big },
  ];
  assert.equal(
    addTogether(facts({ income: rows(7) }, { income: rows(8) })).income.income
      .together,
    '180143985094819.86',
  );
});

test('accounts one side has not set: said, and nothing is guessed', () => {
  const one = addTogether({ ...apart, pairs: apart.pairs.slice(0, 1) });
  assert.deepEqual(
    one.owed.map((row) => [row.saysOwed, row.saysOwing, row.accounts]),
    [['500.00', '0.00', [true, false]]],
  );
  const none = addTogether({ ...apart, pairs: [] });
  assert.deepEqual([none.owed, none.unset], [[], [[NORTH, SOUTH]]]);
  assert.equal(none.balance.assets.together, '500.00');
});

test('through when each company has closed its books comes with the figures', () => {
  const closed = structuredClone(apart);
  closed.companies[0]!.income.meta.closedThrough = '2025-12-31';
  assert.deepEqual(addTogether(closed).closedThrough, ['2025-12-31', null]);
});

test('what linked papers have open leaves receivable and payable, once and only where it is proved', () => {
  const [RECEIVABLE, PAYABLE] = ['receivable', 'payable'].map(
    (role) => `northstar.ledger:role.${role}`,
  ) as [string, string];
  const paper = (codes: readonly number[] = [8]) =>
    facts(
      {
        balance: [
          row(7, 'asset', '1100', 'Customers', 40000, RECEIVABLE),
          row(null, 'equity', '', 'Earnings not yet closed', 40000),
        ],
      },
      {
        balance: [
          ...codes.map((n) =>
            row(n, 'liability', `200${String(n)}`, 'Suppliers', 31400, PAYABLE),
          ),
          row(
            null,
            'equity',
            '',
            'Earnings not yet closed',
            -31400 * codes.length,
          ),
        ],
      },
    );
  const open = {
    currency: 'CAD',
    owedToSeller: '300.00',
    owedByBuyer: '314.0000',
    sellerBooks: '400.00',
    buyerBooks: '314.00',
  };
  const read = (
    more: Partial<typeof open> | null,
    codes?: readonly number[],
  ) => {
    const { balance, linked } = addTogether(paper(codes), [
      {
        seller: NORTH,
        buyer: SOUTH,
        rows: more && [{ ...open, ...more }],
      },
    ]);
    assert.ok(balance.balanced, 'an amount left one side only');
    const [one] = linked;
    return [
      balance.assets.together,
      one?.taken,
      one && 'why' in one ? one.why : null,
    ];
  };
  assert.deepEqual(
    read({}),
    ['100.00', '300.00', null],
    'an invoice and its bill stand twice',
  );
  assert.deepEqual(
    read(null),
    ['400.00', null, 'unread'],
    'papers that were not read were taken for nothing',
  );
  assert.deepEqual(read({ currency: 'USD' }), ['400.00', null, 'unread']);
  assert.deepEqual(read({ owedByBuyer: '0' }), ['400.00', '0.00', null]);
  assert.deepEqual(
    read({ buyerBooks: '313.00' }),
    ['400.00', null, 'books'],
    'an amount was taken out of books that do not hold the papers',
  );
  assert.deepEqual(read({ sellerBooks: null as never }), [
    '400.00',
    null,
    'books',
  ]);
  assert.deepEqual(read({ buyerBooks: '628.00' }, [8, 9]), [
    '400.00',
    null,
    'accounts',
  ]);
});
