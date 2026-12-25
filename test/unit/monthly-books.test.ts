/**
 * BOOKS-MONTH-1: which months of a repeating journal stand ready, from what is
 * stored, without a database; and what a person reads and types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  dayInMonth,
  monthsOn,
  repeatMonths,
  type RepeatVersion,
} from '../../packages/canonical-model/src/monthly-books.js';
import {
  cashFlowTables,
  isDay,
  mixedWords,
  movedBy,
  repeatRefusal,
  setUpWords,
  sumWords,
  tickedBills,
  typedRepeat,
} from '../../apps/web/src/monthly-books.js';

const rent = (amount: string) => ({
  currency: 'CAD',
  memo: 'Rent',
  lines: [
    { account: '6000', side: 'D' as const, amount },
    { account: '1010', side: 'C' as const, amount },
  ],
});
const first: RepeatVersion = {
  version: 1,
  from: '2026-01-01',
  until: '2026-03-01',
  day: 1,
  journal: rent('2000'),
};
const at = (
  versions: readonly RepeatVersion[],
  today: string,
  made: Record<string, string> = {},
  closedThrough: string | null = null,
) => {
  const { months, next } = repeatMonths({
    versions,
    made,
    today,
    closedThrough,
  });
  return {
    months: months.map((m) => `${m.day} ${m.state} ${movedBy(m.journal)}`),
    next,
  };
};

test('rent of 2,000.00 from January to March stands ready on its day', () => {
  assert.deepEqual(at([first], '2025-12-31'), {
    months: [],
    next: '2026-01-01',
  });
  assert.deepEqual(at([first], '2026-01-01'), {
    months: ['2026-01-01 due CAD 2,000.00'],
    next: '2026-02-01',
  });
  assert.deepEqual(at([first], '2026-07-01', { '2026-01-01': 'a' }), {
    months: [
      '2026-01-01 made CAD 2,000.00',
      '2026-02-01 due CAD 2,000.00',
      '2026-03-01 due CAD 2,000.00',
    ],
    next: null,
  });
});

test('a change and a stop count from their month; a closed month is named', () => {
  const dearer: RepeatVersion = {
    ...first,
    version: 2,
    from: '2026-03-01',
    until: '2026-12-01',
    journal: rent('2100'),
  };
  assert.deepEqual(at([first, dearer], '2026-03-01', {}, '2026-02-28').months, [
    '2026-01-01 closed CAD 2,000.00',
    '2026-02-01 closed CAD 2,000.00',
    '2026-03-01 due CAD 2,100.00',
  ]);
  const stopped: RepeatVersion = {
    version: 3,
    from: '2026-04-01',
    until: null,
    day: 1,
    journal: null,
  };
  assert.deepEqual(at([first, dearer, stopped], '2026-12-01'), {
    months: [
      '2026-01-01 due CAD 2,000.00',
      '2026-02-01 due CAD 2,000.00',
      '2026-03-01 due CAD 2,100.00',
    ],
    next: null,
  });
  // Taken up again later: the months between stay out.
  const again = {
    ...dearer,
    version: 4,
    from: '2026-06-01',
    until: '2026-06-01',
  };
  assert.deepEqual(
    at([first, dearer, stopped, again], '2026-12-01').months.at(-1),
    '2026-06-01 due CAD 2,100.00',
  );
  assert.deepEqual(setUpWords([first, dearer, stopped]), [
    'From January 2026 to March 2026, on day 1 of each month: CAD 2,000.00.',
    'Changed from March 2026 to December 2026, on day 1 of each month: CAD 2,100.00.',
    'Stopped from April 2026 on.',
  ]);
});

test('the day of a month, over a leap year and the end of a year', () => {
  assert.equal(dayInMonth('2028-02-01', 31), '2028-02-29');
  assert.equal(dayInMonth('2027-02-01', 29), '2027-02-28');
  assert.equal(dayInMonth('2027-04-01', 30), '2027-04-30');
  assert.equal(monthsOn('2026-11-01', 3), '2027-02-01');
  assert.equal(monthsOn('2026-01-01', -1), '2025-12-01');
});

test('what a person types is refused in words before anything is kept', () => {
  const typed = {
    repeatFrom: '2026-01',
    repeatUntil: '2026-12',
    repeatDay: '1',
    repeatMemo: 'Rent',
    repeatAmount_0: '95.50',
    repeatAmount_1: '95.5',
  };
  const good = typedRepeat(typed, rent('2000'));
  assert.ok('journal' in good);
  assert.deepEqual(
    good.journal.lines.map((l) => l.amount),
    ['95.5', '95.5'],
  );
  for (const [change, why] of [
    [{ repeatAmount_1: '95.51' }, /CAD 95\.50 against CAD 95\.51/u],
    [{ repeatAmount_0: '0' }, /above 0/u],
    [{ repeatAmount_0: '1,000' }, /above 0/u],
    [{ repeatUntil: '2025-12' }, /before the first/u],
    [{ repeatUntil: '2036-01' }, /at most 120 months/u],
    [{ repeatDay: '32' }, /1 to 31/u],
    [{ repeatFrom: '2026-13' }, /first month/u],
  ] as const) {
    const bad = typedRepeat({ ...typed, ...change }, rent('2000'));
    assert.ok('problems' in bad, JSON.stringify(change));
    assert.match(bad.problems.join(' '), why);
  }
  assert.match(
    repeatRefusal(new Error('ledger.closedBooks: 2026-02-28'), '2026-02-01'),
    /^February 2026 is closed: the books are closed through 28 February 2026/u,
  );
});

test('the cash flow statement ties to the accounts, or says that it does not', () => {
  const flow = {
    kind: 'cashFlow' as const,
    from: '2026-02-01',
    through: '2026-02-28',
    booksStart: '2026-01-01',
    closedThrough: null,
    accounts: [
      {
        currency: 'CAD',
        minorUnit: 2,
        code: '1010',
        label: 'Bank',
        opening: '100000',
        debits: '30000',
        credits: '27500',
        closing: '102500',
      },
    ],
    kinds: [
      { currency: 'CAD', minorUnit: 2, kind: 'mixed', came: '0', went: '500' },
      {
        currency: 'CAD',
        minorUnit: 2,
        kind: 'account 1300 Deposits paid',
        came: '0',
        went: '2000',
      },
      {
        currency: 'CAD',
        minorUnit: 2,
        kind: 'suppliers',
        came: '0',
        went: '25000',
      },
      {
        currency: 'CAD',
        minorUnit: 2,
        kind: 'customers',
        came: '30000',
        went: '0',
      },
    ],
    mixed: [
      {
        entry: '7',
        day: '2026-02-03',
        currency: 'CAD',
        minorUnit: 2,
        amount: '-500',
      },
    ],
  };
  const [table] = cashFlowTables(flow);
  assert.deepEqual(
    table!.kinds.map((k) => k[0]),
    [
      'Customers and sales',
      'Suppliers',
      'Not sorted: one entry for several kinds',
      'Not sorted: 1300 Deposits paid',
      'Movement',
    ],
  );
  assert.deepEqual(table!.kinds.at(-1), [
    'Movement',
    '300.00',
    '275.00',
    '25.00',
  ]);
  assert.equal(table!.balanced, true);
  assert.deepEqual(mixedWords(flow), [
    'Journal entry 7 of 2026-02-03: CAD -5.00',
  ]);
  const [wrong] = cashFlowTables({
    ...flow,
    accounts: [{ ...flow.accounts[0]!, closing: '102499' }],
  });
  assert.equal(wrong!.balanced, false);
  assert.match(wrong!.check, /do not agree/u);
});

test('what a run pays is added up for each currency, and a form names whole bills', () => {
  assert.equal(
    sumWords([
      { currency: 'CAD', amount: '100.10' },
      { currency: 'USD', amount: '5' },
      { currency: 'CAD', amount: '0.2' },
    ]),
    'CAD 100.30 and USD 5.00',
  );
  const id = '71000000-0000-4000-8000-000000000001';
  assert.deepEqual(
    tickedBills({
      [`bill_${id}`]: '2',
      [`bill_${id}x`]: '2',
      bill_other: '1',
      [`bill_${id.replace('1', '2')}`]: '0',
    }),
    [{ billId: id, revision: 2 }],
  );
  assert.equal(isDay('2026-02-29'), false);
  assert.equal(isDay('2028-02-29'), true);
});
