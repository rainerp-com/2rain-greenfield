/**
 * BUDGET-CHARTS-1: the figures and words of a budget beside the income
 * statement, without a database.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { BoundCompanyBudget } from '../../packages/canonical-model/src/company-budget.js';
import { readsWholeBudget } from '../../packages/runtime/src/company-budget-rows.js';
import {
  budgetOfPeriod,
  compareBudget,
  differenceWords,
  incompleteWords,
  minorOf,
  wholeMonths,
  type BudgetAccount,
} from '../../packages/postgres-provider/src/ledger-budget.js';
import {
  statementTables,
  type StatementPage,
} from '../../packages/postgres-provider/src/ledger-statement-read.js';

const BUDGET = { label: 'Budget row', currencyCode: 'CAD' };
const row = (account: string, day: string, amount: string) => ({
  account,
  day,
  amount,
});
/** The kind in the chart, from the first digit of these invented codes. */
const kindOf = (code: string) =>
  'northstar.ledger:role.' +
  ({ 1: 'cash', 4: 'revenue', 5: 'cost_of_sales' }[code[0]!] ?? 'expense');
const account = (
  code: string,
  kind: 'income' | 'expense' | 'asset',
): [string, BudgetAccount] => [
  code,
  {
    code,
    label: `Name ${code}`,
    class: kind,
    group: kindOf(code),
    minor_unit: 2,
  },
];
const posted = (
  code: string,
  kind: 'income' | 'expense',
  current: string,
  currency = 'CAD',
): StatementPage['rows'][number] => ({
  currency_code: currency,
  minor_unit: 2,
  class: kind,
  group: kindOf(code),
  account_id: '00000000-0000-4000-8000-000000000001',
  code,
  label: `Name ${code}`,
  current,
  prior: '0',
});
function page(rows: StatementPage['rows']): StatementPage {
  const zero: [string, string] = ['0', '0'];
  const sum = (currency: string, kind: string) =>
    rows
      .filter((r) => r.currency_code === currency && r.class === kind)
      .reduce((n, r) => n + BigInt(r.current), 0n);
  return {
    kind: 'statement',
    meta: {
      company: '00000000-0000-4000-8000-000000000002',
      statement: 'income',
      from: '2027-04-01',
      through: '2027-04-30',
      priorFrom: '2027-03-02',
      priorThrough: '2027-03-31',
      booksStart: '2027-01-01',
      closedThrough: null,
      zone: 'UTC',
      boundary: '00:00',
      record: null,
      recordLabel: null,
      readInstant: '2027-05-01T00:00:00Z',
    },
    rows,
    totals: [...new Set(rows.map((r) => r.currency_code))].map((currency) => {
      const [income, expense] = [
        sum(currency, 'income'),
        sum(currency, 'expense'),
      ];
      return {
        currency_code: currency,
        minor_unit: 2,
        income: [String(income), '0'],
        expense: [String(expense), '0'],
        net: [String(income - expense), '0'],
        assets: zero,
        claims: zero,
        difference: zero,
      };
    }),
  };
}
function laid(
  rows: StatementPage['rows'],
  budget: Parameters<typeof budgetOfPeriod>[1],
  accounts: [string, BudgetAccount][] = [],
  months = ['2027-04'],
) {
  const planned = budgetOfPeriod(BUDGET, budget, months, 2);
  assert.ok(planned && 'byCode' in planned, JSON.stringify(planned));
  const statement = page(rows);
  const beside = compareBudget(
    BUDGET,
    statement,
    planned.byCode,
    new Map(accounts),
    2,
    months.length,
  );
  assert.ok(!('notShown' in beside), JSON.stringify(beside));
  return statementTables(statement, undefined, beside);
}
const cells = (t: ReturnType<typeof laid>, at: number) =>
  t.tables[at]!.rows.map((r) => r.cells);

test('income below its budget reads minus, a cost above its budget reads over', () => {
  const t = laid(
    [posted('4000', 'income', '1000000'), posted('6000', 'expense', '90000')],
    [row('4000', '2027-04-01', '12000'), row('6000', '2027-04-30', '800')],
  );
  assert.deepEqual(t.tables[0]!.columns.slice(4), [
    '2027-04-01 to 2027-04-30',
    'Budget',
    'Difference',
    '2027-03-02 to 2027-03-31',
    'Change',
  ]);
  assert.deepEqual(
    cells(t, 0).map((r) => r.slice(4, 7)),
    [
      ['10000.00', '12000.00', '-2000.00, less income than budgeted'],
      ['900.00', '800.00', '100.00 over budget'],
    ],
  );
  assert.deepEqual(
    cells(t, 1).map((r) => r.slice(1, 5)),
    [
      ['Income', '10000.00', '12000.00', '-2000.00, less income than budgeted'],
      ['Operating expenses', '900.00', '800.00', '100.00 over budget'],
      ['Result', '9100.00', '11200.00', '-2100.00, worse than budgeted'],
    ],
  );
});

test('every direction has its own words, and none says over for income', () => {
  assert.equal(
    differenceWords('income', '1300', '1200', 2),
    '1.00, more income than budgeted',
  );
  assert.equal(
    differenceWords('expense', '700', '800', 2),
    '1.00 under budget',
  );
  assert.equal(
    differenceWords('net', '100', '50', 2),
    '0.50, better than budgeted',
  );
  for (const kind of ['income', 'expense', 'net'] as const)
    assert.equal(differenceWords(kind, '5', '5', 2), '0.00, as budgeted');
});

test('an account with a budget and nothing posted has its row, in its place', () => {
  const t = laid(
    [posted('4000', 'income', '1000'), posted('6000', 'expense', '500')],
    [
      row('4000', '2027-04-01', '10'),
      row('4100', '2027-04-01', '25.5'),
      row('6000', '2027-04-01', '5'),
    ],
    [account('4100', 'income')],
  );
  assert.deepEqual(
    cells(t, 0).map((r) => [r[2], ...r.slice(4, 7)]),
    [
      ['4000', '10.00', '10.00', '0.00, as budgeted'],
      ['4100', '0.00', '25.50', '-25.50, less income than budgeted'],
      ['6000', '5.00', '5.00', '0.00, as budgeted'],
    ],
  );
  assert.equal(cells(t, 1)[0]![3], '35.50');
});

test('a period with a budget and nothing posted at all still has its result', () => {
  const t = laid(
    [],
    [row('6000', '2027-04-01', '800')],
    [account('6000', 'expense')],
  );
  assert.deepEqual(
    cells(t, 1).map((r) => r.slice(1, 5)),
    [
      ['Income', '0.00', 'No budget', ''],
      ['Operating expenses', '0.00', '800.00', '800.00 under budget'],
      ['Result', '0.00', 'No budget', ''],
    ],
  );
});

test('what has no budget and what names no account is said, and never added', () => {
  const t = laid(
    [posted('4000', 'income', '1000'), posted('6000', 'expense', '500')],
    [
      row('4000', '2027-04-01', '10'),
      row('9999', '2027-04-01', '77'),
      row('1000', '2027-04-01', '3'),
    ],
    [account('1000', 'asset')],
  );
  assert.deepEqual(cells(t, 0)[1]!.slice(4, 7), ['5.00', 'No budget', '']);
  assert.equal(cells(t, 1)[0]![3], '10.00');
  assert.deepEqual(cells(t, 1)[1]!.slice(3, 5), ['No budget', '']);
  assert.ok(
    t.notes.some((n) => n.includes('1000 (3.00); 9999 (77.00)')),
    t.notes.join(' | '),
  );
});

test('a budget for some of the months says which are missing and compares nothing', () => {
  const months = [1, 2, 3, 4, 5, 6].map((m) => `2027-0${String(m)}`);
  const t = laid(
    [posted('4000', 'income', '900000'), posted('6000', 'expense', '600000')],
    [
      ...months.map((m) => row('4000', `${m}-01`, '1500')),
      ...months.slice(0, 3).map((m) => row('6000', `${m}-01`, '1000')),
    ],
    [],
    months,
  );
  assert.deepEqual(
    cells(t, 0)[1]!.slice(4, 7),
    [
      '6000.00',
      '3000.00 for 3 of 6 months',
      'Not compared: no budget for 2027-04; 2027-05; 2027-06',
    ],
    'three months without a budget read as over budget',
  );
  assert.ok(
    t.notes.some((n) => n.includes('Enter 0 for the months')),
    'the way out is not said',
  );
  const result = cells(t, 1).map((r) => r.slice(3, 5));
  assert.deepEqual(result[0], ['9000.00', '0.00, as budgeted']);
  for (const at of [1, 2]) assert.match(result[at]![1]!, /^Not compared/u);
});

test('no budget is never a budget of 0.00, and a sum says what has none', () => {
  const onlyCosts = laid(
    [
      posted('4000', 'income', '5000000'),
      posted('6000', 'expense', '320000'),
      posted('6100', 'expense', '10000'),
    ],
    [row('6000', '2027-04-01', '3000')],
  );
  assert.deepEqual(
    cells(onlyCosts, 1).map((r) => r.slice(1, 5)),
    [
      ['Income', '50000.00', 'No budget', ''],
      [
        'Operating expenses',
        '3300.00',
        '3000.00',
        '300.00 over budget; 100.00 without a budget (6100)',
      ],
      ['Result', '46700.00', 'No budget', ''],
    ],
    'income nobody budgeted was compared',
  );
  const planned = budgetOfPeriod(
    BUDGET,
    [row('9999', '2027-04-01', '77')],
    ['2027-04'],
    2,
  );
  assert.ok(planned && 'byCode' in planned);
  const unknown = compareBudget(
    BUDGET,
    page([]),
    planned.byCode,
    new Map(),
    2,
    1,
  );
  assert.ok('notShown' in unknown);
  assert.match(unknown.notShown, /9999 \(77\.00\)/u);
});

test('rows that lack a part are counted, in the period or without a month', () => {
  const said = incompleteWords(
    BUDGET,
    ['2027-04-09', '2027-07-01', null],
    ['2027-04'],
  );
  assert.match(said!, /^2 rows of “Budget row” lack/u);
  assert.equal(incompleteWords(BUDGET, ['2027-07-01'], ['2027-04']), null);
});

test('another currency is never compared with the budget', () => {
  const t = laid(
    [
      posted('4000', 'income', '1000'),
      posted('4000', 'income', '99900', 'USD'),
    ],
    [row('4000', '2027-04-01', '10')],
  );
  assert.deepEqual(cells(t, 0)[1]!.slice(4, 7), ['999.00', 'No budget', '']);
  assert.deepEqual(
    cells(t, 1)
      .filter((r) => r[0] === 'USD')
      .map((r) => r[3]),
    ['No budget', 'No budget'],
  );
});

test('two rows for one account and month give no figure, but the reason', () => {
  const answer = budgetOfPeriod(
    BUDGET,
    [
      row('4000', '2027-04-01', '10'),
      row(' 4000', '2027-04-15', '10'),
      row('4000', '2027-05-01', '10'),
    ],
    ['2027-04'],
    2,
  );
  assert.ok(answer && 'notShown' in answer);
  assert.match(
    answer.notShown,
    /more than one row for account 4000, 2027-04\./u,
  );
});

test('months of the period only, each once, exact to the cent', () => {
  const rows = [
    row('6000', '2027-03-31', '5'),
    row('6000', '2027-04-01', '0.1'),
    row('6000', '2027-05-31', '0.2'),
    row('6000', '2027-06-01', '5'),
  ];
  const two = budgetOfPeriod(BUDGET, rows, ['2027-04', '2027-05'], 2);
  assert.ok(two && 'byCode' in two);
  assert.deepEqual([...two.byCode], [['6000', { amount: '30', missing: [] }]]);
  assert.equal(budgetOfPeriod(BUDGET, rows, ['2027-07'], 2), null);
  assert.equal(minorOf('0.125', 2), null);
  assert.equal(minorOf('-12.5', 2), '-1250');
  assert.equal(minorOf('12.500', 2), '1250');
});

test('a period is whole months or it is not', () => {
  assert.deepEqual(wholeMonths('2027-04-01', '2027-04-30'), ['2027-04']);
  assert.deepEqual(wholeMonths('2027-12-01', '2028-02-29'), [
    '2027-12',
    '2028-01',
    '2028-02',
  ]);
  for (const [from, through] of [
    ['2027-04-02', '2027-04-30'],
    ['2027-04-01', '2027-04-29'],
    ['2028-02-01', '2028-02-28'],
  ] as const)
    assert.equal(wholeMonths(from, through), null);
});

test('without a budget the statement has the columns it had', () => {
  const t = statementTables(page([posted('4000', 'income', '1000')]));
  assert.deepEqual(t.tables[0]!.columns.slice(4), [
    '2027-04-01 to 2027-04-30',
    '2027-03-02 to 2027-03-31',
    'Change',
  ]);
  assert.ok(!JSON.stringify(t).includes('udget'));
  assert.ok(!t.tables.some((one) => 'pairs' in one));
});

test('the budget is for who may read every row and all three fields', async () => {
  const bound = {
    listQueryId: 'list',
    accountFieldId: 'account',
    monthFieldId: 'month',
    amountFieldId: 'amount',
  } as BoundCompanyBudget;
  const whole = (
    may: { eligible?: boolean; own?: boolean; withheld?: string[] } = {},
  ) =>
    readsWholeBudget(
      {
        view: {} as never,
        gateway: {
          previewEligibility: () =>
            Promise.resolve(may.eligible === false ? 'ineligible' : 'eligible'),
          previewOwnRecordsOnly: () => Promise.resolve(may.own === true),
          previewWithheldFields: () =>
            Promise.resolve(new Set(may.withheld ?? ['note'])),
        } as never,
      },
      bound,
      'company',
    );
  assert.equal(await whole(), true);
  assert.equal(
    await whole({ eligible: false }),
    false,
    'the budget is shown without the right to read it',
  );
  assert.equal(
    await whole({ own: true }),
    false,
    'a part of the budget is shown as all of it',
  );
  for (const field of ['account', 'month', 'amount'])
    assert.equal(
      await whole({ withheld: [field] }),
      false,
      'a budget is shown whose field is hidden',
    );
});
