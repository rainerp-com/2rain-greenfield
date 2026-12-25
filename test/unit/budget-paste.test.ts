/** BUDGET-CHARTS-1: what is read from cells copied out of a spreadsheet. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  budgetedAlready,
  monthOf,
  pastedRowId,
  readBudgetPaste,
  readBudgetPasteAsk,
} from '../../apps/web/src/budget-paste.js';

const BUDGET = { currencyCode: 'CAD', scale: 2, accountLength: 240 };
const read = (
  lines: readonly (readonly string[])[],
  style: 'dot' | 'comma' | null = null,
) =>
  readBudgetPaste(lines.map((l) => l.join('\t')).join('\r\n'), BUDGET, style);
const short = (p: ReturnType<typeof read>) =>
  p.rows.map((r) => [r.account, r.month, r.amount].join(' '));

test('one row for each account and month, with or without a heading', () => {
  const rows = [
    ['4000', '2027-04', '12,000.00'],
    ['0600', 'April 2027', '800'],
  ];
  for (const lines of [[['Account', 'Month', 'Amount'], ...rows], rows]) {
    const p = read(lines);
    assert.deepEqual(p.problems, []);
    assert.deepEqual(short(p), ['4000 2027-04 12000', '0600 2027-04 800']);
  }
});

test('one column for each month; other columns, totals and empty cells are left out and said', () => {
  const p = read([
    ['Account', 'Name', '2027-04', 'May 2027', 'Total'],
    ['4000', 'Income', '12,000.00', '13,500.50', '25,500.50'],
    ['6000', 'Costs', '-', '800', '800'],
    ['Total', '', '12,000.00', '14,300.50', ''],
  ]);
  assert.deepEqual(p.problems, []);
  assert.deepEqual(short(p), [
    '4000 2027-04 12000',
    '4000 2027-05 13500.5',
    '6000 2027-05 800',
  ]);
  assert.match(p.notes.join(), /“Name”, “Total”/u);
  assert.match(p.notes.join(), /line 4/u);
});

test('a number that can be read two ways is asked about, never guessed', () => {
  const asked = read([['4000', '2027-04', '1,200']]);
  assert.equal(asked.askStyle, true);
  assert.deepEqual(asked.rows, []);
  assert.deepEqual(short(read([['4000', '2027-04', '1,200']], 'dot')), [
    '4000 2027-04 1200',
  ]);
  assert.deepEqual(short(read([['4000', '2027-04', '1,200']], 'comma')), [
    '4000 2027-04 1.2',
  ]);
  // Another amount beside it proves how the numbers are written.
  assert.deepEqual(
    short(
      read([
        ['4000', '2027-04', '1.200'],
        ['6000', '2027-04', '80,50'],
      ]),
    ),
    ['4000 2027-04 1200', '6000 2027-04 80.5'],
  );
});

test('a month that can be read two ways is refused with its way out', () => {
  assert.deepEqual(monthOf('2027-4'), { month: '2027-04' });
  assert.deepEqual(monthOf('04/2027'), { month: '2027-04' });
  assert.deepEqual(monthOf('2027-04-30'), { month: '2027-04' });
  assert.deepEqual(monthOf('Sept 2027'), { month: '2027-09' });
  assert.equal(monthOf('2027-13'), null);
  assert.equal(monthOf('2027-02-31'), null);
  for (const [cell, way] of [
    ['Jan-27', /2027-01/u],
    ['03/04/2027', /day or month first/u],
  ] as const) {
    const p = read([['4000', cell, '10.00']]);
    assert.deepEqual(p.rows, []);
    assert.match(p.problems.join(), way);
  }
  assert.match(
    read([
      ['Account', 'Jan-27', 'Feb-27'],
      ['4000', '1.00', '2.00'],
    ]).problems.join(),
    /Heading: “Jan-27” can be read two ways/u,
  );
});

test('nothing is rounded, converted or added twice', () => {
  const p = read([
    ['4000', '2027-04', '10.005'],
    ['4100', '2027-04', 'USD 10.00'],
    ['4200', '2027-04', '10.00'],
    ['4200', 'April 2027', '10.00'],
    ['', '2027-04', '10.00'],
    ['4300', '2027-04', 'ten'],
  ]);
  assert.deepEqual(short(p), ['4200 2027-04 10']);
  for (const words of [
    /Line 1: .*Nothing is rounded/u,
    /Line 2: .*Nothing is converted/u,
    /Line 4: .*in line 3/u,
    /Line 5: the account code is empty/u,
    /Line 6: “ten” is not read as an amount/u,
  ])
    assert.match(p.problems.join('\n'), words);
});

test('a budget that is stored already is named; the same press is not', () => {
  const { rows } = read([['4000', '2027-04', '10.00']]);
  const stored = (recordId: string) => [
    { recordId, account: '4000', day: '2027-04-17', amount: '800' },
  ];
  const other = budgetedAlready(rows, stored('x'), 'key');
  assert.match(other.problems.join(), /already \(800\)/u);
  const own = budgetedAlready(
    rows,
    stored(pastedRowId('key', rows[0]!)),
    'key',
  );
  assert.deepEqual([own.problems.length, own.done.size], [0, 1]);
  assert.notEqual(pastedRowId('key', rows[0]!), pastedRowId('else', rows[0]!));
});

test('too much, nothing, and text without columns say so', () => {
  assert.match(
    readBudgetPaste('x'.repeat(20_001), BUDGET, null).problems.join(),
    /more than one page/u,
  );
  assert.match(readBudgetPaste(' \n', BUDGET, null).problems.join(), /Paste/u);
  assert.match(
    readBudgetPaste('4000 2027-04 10', BUDGET, null).problems.join(),
    /No columns/u,
  );
  assert.match(
    read(
      Array.from({ length: 301 }, (_, i) => [String(i), '2027-04', '1.00']),
    ).problems.join(),
    /at most 300/u,
  );
  const url = (query: string) => new URL('http://x/?' + query);
  const id = '00000000-0000-4000-8000-000000000001';
  assert.deepEqual(readBudgetPasteAsk(url(`budgetRows=paste&company=${id}`)), {
    company: id,
  });
  assert.equal(readBudgetPasteAsk(url('budgetRows=paste&company=1')), null);
});
