/**
 * BOOKS-MONTH-1: which months of a repeating journal stand ready, from what is
 * stored, without a database; and what a person reads and types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  REPEAT_STATES,
  REPEATS,
} from '../../packages/canonical-model/src/repeat-months-source.js';
import { repeatRows } from '../../packages/postgres-provider/src/repeat-months-read.js';
import {
  dayInMonth,
  monthsOn,
  repeatMonths,
  undoneMonths,
  type RepeatedJournal,
  type RepeatVersion,
} from '../../packages/canonical-model/src/monthly-books.js';
import {
  byRunWords,
  cashFlowTables,
  dueMonths,
  isDay,
  lastMonthOf,
  mixedWords,
  movedBy,
  payDateProblem,
  repeatPreparedWords,
  repeatRefusal,
  repeatRunWords,
  repeatsAlready,
  runRefusal,
  setUpWords,
  sumWords,
  tickedBills,
  typedRepeat,
  undoneWords,
} from '../../apps/web/src/monthly-books.js';
import type {
  RepeatingJournal,
  RepeatingJournals,
} from '../../packages/postgres-provider/src/repeating-journals.js';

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
  booksStart: string | null = '2020-01-01',
) => {
  const { months, next } = repeatMonths({
    versions,
    made,
    today,
    closedThrough,
    booksStart,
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
  assert.deepEqual(
    setUpWords([first, dearer, stopped]),
    [
      'From January 2026 to February 2026, on day 1 of each month: CAD 2,000.00.',
      'Changed from March 2026 to March 2026, on day 1 of each month: CAD 2,100.00.',
      'Stopped from April 2026 on.',
    ],
    'the page claims months that a later version took',
  );
  assert.deepEqual(setUpWords([first, dearer, stopped, again]).slice(2), [
    'Stopped from April 2026 to May 2026.',
    'Changed from June 2026 to June 2026, on day 1 of each month: CAD 2,100.00.',
  ]);
});

const year: RepeatVersion = {
  ...first,
  from: '2027-01-01',
  until: '2027-12-01',
};
const april: RepeatVersion = {
  ...year,
  version: 3,
  from: '2027-04-01',
  journal: rent('2100'),
};

test('a change of April does not undo a stop of June in silence', () => {
  const stop: RepeatVersion = {
    version: 2,
    from: '2027-06-01',
    until: null,
    day: 1,
    journal: null,
  };
  // The form opens with the month before the stop: nothing is undone then.
  assert.equal(lastMonthOf([year, stop], '2027-04-01'), '2027-05');
  assert.equal(lastMonthOf([year, stop], '2027-06-01'), '');
  const short = { ...april, until: '2027-05-01' };
  assert.deepEqual(undoneMonths([year, stop], short, 1), []);
  // The stop still stands after it, and is still asked about.
  assert.deepEqual(
    setUpWords([year, stop, short]),
    [
      'From January 2027 to March 2027, on day 1 of each month: CAD 2,000.00.',
      'Changed from April 2027 to May 2027, on day 1 of each month: CAD 2,100.00.',
      'Stopped from June 2027 on.',
    ],
    'the page claims months that a later version took',
  );
  assert.equal(
    undoneMonths([year, stop, short], { ...april, version: 4 }, 3).length,
    7,
  );
  // With December typed, seven months of 2,100.00 come back: 14,700.00.
  const undone = undoneMonths([year, stop], april, 1);
  assert.equal(undone.length, 7);
  const words = undoneWords([year, stop], april, 1);
  assert.deepEqual(words.slice(0, 2), [
    'It is stopped from June 2027 on. This change starts it again.',
    'June 2027: stopped as it is set up, CAD 2,100.00 on 1 June 2027 with this change.',
  ]);
  assert.equal(words.length, 8);
  // After that yes the page says what stands, and no stop that is gone.
  const versions = [year, stop, april];
  assert.deepEqual(
    setUpWords(versions),
    [
      'From January 2027 to March 2027, on day 1 of each month: CAD 2,000.00.',
      'Changed from April 2027 to December 2027, on day 1 of each month: CAD 2,100.00.',
    ],
    'the page claims months that a later version took',
  );
  assert.equal(at(versions, '2027-12-31').months.length, 12);
});

test('a change of April does not lower an increase agreed from September in silence', () => {
  const agreed: RepeatVersion = {
    ...year,
    version: 2,
    from: '2027-09-01',
    journal: rent('2200'),
  };
  assert.equal(lastMonthOf([year, agreed], '2027-04-01'), '2027-12');
  const words = undoneWords([year, agreed], april, 1);
  assert.equal(words.length, 4);
  assert.equal(
    words[0],
    'September 2027: CAD 2,200.00 on 1 September 2027 as it is set up, CAD 2,100.00 on 1 September 2027 with this change.',
  );
  // Ended in August, the later months would be lost: that is said too.
  assert.equal(
    undoneWords([year, agreed], { ...april, until: '2027-08-01' }, 1).at(-1),
    'December 2027: CAD 2,200.00 on 1 December 2027 as it is set up, nothing with this change.',
  );
  assert.deepEqual(
    setUpWords([year, agreed, april]),
    [
      'From January 2027 to March 2027, on day 1 of each month: CAD 2,000.00.',
      'Changed from April 2027 to December 2027, on day 1 of each month: CAD 2,100.00.',
    ],
    'the page claims months that a later version took',
  );
  // The same words in another order of their keys change nothing.
  const { currency, memo, lines } = agreed.journal!;
  assert.deepEqual(
    undoneMonths(
      [year, agreed],
      {
        ...agreed,
        version: 3,
        from: '2027-08-01',
        journal: {
          lines: lines.map(({ account, side, amount }) => ({
            amount,
            side,
            account,
          })),
          memo,
          currency,
        },
      },
      1,
    ),
    [],
  );
});

test('only the day is moved from September on: the increase agreed for September is not lost in silence', () => {
  const agreed: RepeatVersion = {
    ...year,
    version: 2,
    from: '2027-09-01',
    journal: rent('2200'),
  };
  // The form of April shows 2,000.00, the figures of the first version.
  const moved = { ...april, day: 5, journal: rent('2000') };
  for (const [from, months] of [
    ['2027-09-01', 4],
    ['2027-10-01', 3],
  ] as const) {
    const words = undoneWords([year, agreed], { ...moved, from }, 1);
    assert.equal(
      words.length,
      months,
      'an agreed increase was lost without a word',
    );
    assert.equal(
      words.at(-1),
      'December 2027: CAD 2,200.00 on 1 December 2027 as it is set up, CAD 2,000.00 on 5 December 2027 with this change.',
    );
  }
  // A change of the very figures the form showed asks nothing more.
  assert.deepEqual(
    undoneWords([year], { ...moved, version: 2, from: '2027-09-01' }, 1),
    [],
  );
  // A form that does not say what it showed asks about every month it changes.
  assert.equal(
    undoneWords([year], { ...moved, version: 2, from: '2027-09-01' }, 0).length,
    4,
  );
});

test('JOURNAL-READY-1: what waits is named with its reason, and a tick says who gave it', () => {
  const all = (
    journal: RepeatedJournal,
    inactive: readonly string[] = [],
    more: Partial<RepeatingJournal> = {},
  ): RepeatingJournals => {
    const read = {
      today: first.from,
      closedThrough: null,
      booksStart: '2020-01-01',
    };
    const versions = [{ ...first, journal }];
    return {
      ...read,
      total: 1,
      run: { runs: [], left: [] },
      repeats: [
        {
          repeatId: 'r',
          source: 'j',
          removed: [],
          versions,
          byRun: null,
          prepared: {},
          ...repeatMonths({ ...read, versions, made: {}, inactive }),
          ...more,
        },
      ],
    };
  };
  /** The months that are not simply ready, as the list says them. */
  const waitingWords = (now: RepeatingJournals) =>
    repeatRows(now, 'x').flatMap(({ values }) =>
      values[REPEATS.state] === REPEAT_STATES.waits
        ? [
            `${values[REPEATS.name]!}: ${values[REPEATS.month]!} waits. ${values[REPEATS.note]!}`,
          ]
        : [],
    );
  assert.deepEqual(waitingWords(all(rent('2000'))), []);
  const stuck = all(rent('2000'), ['6000']);
  assert.equal(dueMonths(stuck).length, 0, 'it stands ready all the same');
  assert.match(
    waitingWords(stuck)[0]!,
    /^Rent: January 2026 waits\. There is no active account 6000/u,
  );
  const [debit, credit] = rent('2000').lines;
  assert.match(
    waitingWords(
      all({
        ...rent('2000'),
        lines: [{ ...debit!, amount: '2000.01' }, credit!],
      }),
    )[0]!,
    /are not the same/u,
  );
  const on = all(rent('2000'), [], {
    byRun: {
      state: 'on',
      by: 'Tom Example',
      since: '2026-01-05',
      from: '2026-01-01',
    },
    prepared: { d: { by: null } },
  });
  assert.match(
    byRunWords(on.repeats[0]!)!,
    /from January 2026 on\. .* Set up by Tom Example on 5 January 2026/u,
  );
  assert.match(repeatRunWords(on)[0]!, /No owner has given the daily run/u);
  assert.match(
    repeatPreparedWords(on, 'd')!,
    /^Prepared by the daily run\. Set up by somebody/u,
  );
  assert.equal(repeatPreparedWords(on, 'other'), null);
  assert.deepEqual(repeatRunWords(all(rent('2000'))), []);
});

test('months before the books start are named, and never stand before a later one', () => {
  const early = { ...year, from: '2025-01-01', until: '2027-12-01' };
  const read = {
    versions: [early],
    made: {},
    today: '2027-06-15',
    closedThrough: null,
    booksStart: '2027-06-01',
  };
  const { months, next } = repeatMonths(read);
  assert.equal(months.filter((m) => m.state === 'before').length, 29);
  assert.deepEqual(
    months.filter((m) => m.state === 'due').map((m) => m.month),
    ['2027-06-01'],
  );
  const repeat = {
    repeatId: 'r',
    source: 'j',
    removed: [],
    versions: [early],
    months,
    next,
    byRun: null,
    prepared: {},
  };
  const all = {
    ...read,
    total: 1,
    repeats: [repeat],
    run: { runs: [], left: [] },
  };
  const early29 = repeatRows(all, 'x').filter(
    ({ values }) => values[REPEATS.state] === REPEAT_STATES.before,
  );
  assert.deepEqual(
    [early29.length, early29[0]!.values, early29.at(-1)!.values].map((one) =>
      typeof one === 'number'
        ? one
        : [one[REPEATS.name], one[REPEATS.month], one[REPEATS.note]],
    ),
    [
      29,
      ...['January 2025', 'May 2027'].map((month) => [
        'Rent',
        month,
        'The books start on 1 June 2027, so no journal is made.',
      ]),
    ],
  );
  // The journal it came from repeats already; the form's own set-up does not count.
  assert.equal(repeatsAlready(all, 'j').length, 1);
  assert.equal(repeatsAlready(all, 'j', 'r').length, 0);
  assert.equal(repeatsAlready(all, 'other').length, 0);
  // Later than ten years after the first month, a change still counts.
  const later = {
    ...early,
    version: 2,
    from: '2035-01-01',
    until: '2036-01-01',
  };
  assert.equal(
    at([{ ...early, until: '2034-12-01' }, later], '2036-02-01').months.at(-1),
    '2036-01-01 due CAD 2,000.00',
  );
});

test('a payment day after today is refused in words', () => {
  assert.equal(payDateProblem('2027-04-10', '2027-04-10'), null);
  assert.match(payDateProblem('', '2027-04-10')!, /Give the payment date/u);
  assert.match(
    payDateProblem('2027-04-11', '2027-04-10')!,
    /the payment date is after today/u,
  );
  assert.match(
    runRefusal(new Error('openItemPost.forwardDate')),
    /the payment date is after today/u,
  );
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
  const account = new Error('ledger.repeatAccount: 6000');
  assert.match(repeatRefusal(account), /Correct the account on the journal/u);
  assert.match(
    repeatRefusal(account, undefined, true),
    /stop this one, and set up a new one/u,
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
    mixedTotal: 1,
  };
  const [table] = cashFlowTables(flow);
  assert.deepEqual(
    table!.kinds.map((k) => k[0]),
    [
      'Customers and sales',
      'Suppliers and costs owed',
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
  assert.match(
    mixedWords({ ...flow, mixedTotal: 60 }).at(-1)!,
    /the first 1 of 60: 59 more are counted above and not listed/u,
  );
  assert.match(
    mixedWords({ ...flow, mixedTotal: 2 }).at(-1)!,
    /1 more is counted above/u,
  );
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

test('a list of the months: what each one is, why, and what it moves', () => {
  const read = {
    today: '2027-06-15',
    closedThrough: '2027-04-30',
    booksStart: '2027-03-01',
  };
  const versions = [{ ...year, from: '2027-02-01', until: '2027-12-01' }];
  const made = { '2027-05-01': 'd1', '2027-04-01': 'd2' };
  const rows = repeatRows(
    {
      ...read,
      total: 1,
      run: { runs: [], left: [] },
      repeats: [
        {
          repeatId: 'r',
          source: 'j',
          removed: ['d2'],
          versions,
          byRun: null,
          prepared: { d1: { by: null } },
          ...repeatMonths({ ...read, versions, made }),
        },
      ],
    },
    'acme.app:entity.draft',
  ).map(({ values }) => values);
  assert.deepEqual(
    rows.map((one) => [
      one[REPEATS.month],
      one[REPEATS.state]!.split('_')[1],
      one[REPEATS.draft],
      one[REPEATS.byRun],
    ]),
    [
      ['February 2027', 'before', null, 'false'],
      ['March 2027', 'closed', null, 'false'],
      ['April 2027', 'removed', 'acme.app:entity.draft d2', 'false'],
      ['May 2027', 'made', 'acme.app:entity.draft d1', 'true'],
      ['June 2027', 'ready', null, 'false'],
    ],
  );
  assert.match(
    rows[1]![REPEATS.note]!,
    /^The books are closed through 30 April 2027, .* if the books are reopened\.$/u,
  );
});
