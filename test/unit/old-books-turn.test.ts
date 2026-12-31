/**
 * BOOKS-IN-1: how a list of old books becomes months. No database is asked: the
 * figures are worked out here by hand, from three accounts of an invented shop.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import { turnedMonths } from '../../packages/postgres-provider/src/old-books-step.js';
import type { MovingIn } from '../../packages/postgres-provider/src/opening-balances-step.js';
import type { StepList } from '../../packages/postgres-provider/src/step-engines.js';

type Row = readonly [account: string, amount: number];
const list = (
  way: 'stood' | 'moved',
  months: readonly (readonly [month: string, rows: readonly Row[]])[],
): StepList => ({
  way,
  records: months.map(([month, rows]) => ({
    day: `${month}-01`,
    currency: 'CAD',
    good: true,
    lines: rows.map(([of, amount]) => ({
      of,
      side: amount < 0 ? (1 as const) : (0 as const),
      amount: Math.abs(amount).toFixed(2),
    })),
  })),
});
/** The books start on 1 May; the year on 1 January. */
const now = (
  stood: readonly Row[],
  months: MovingIn['months'] = [],
): MovingIn => ({
  booksStart: '2026-05-01',
  yearFrom: '2026-01-01',
  day: '2026-04-30',
  closedThrough: null,
  over: true,
  open: true,
  stockChosen: false,
  standing: [{ currency: 'CAD', entryNumber: 4 }],
  left: [],
  months,
  accounts: [],
  stood: stood.map(([code, amount]) => ({ code, amount: String(amount) })),
});
const END: readonly Row[] = [
  ['1000', 4600.5],
  ['4000', -900.5],
  ['3000', -3700],
];
const turn = (of: StepList, held = END) =>
  turnedMonths(
    of,
    of.records.map((_, at) => at),
    'CAD',
    now(held),
  );
/** The mark of where all accounts stand, by hand. */
const mark = (...rows: readonly string[]) =>
  createHash('sha256').update(rows.join('\n')).digest('hex');
const why = (of: ReturnType<typeof turn>, at: number) => {
  const found = of.records.find((one) => one.at === at)!;
  return 'why' in found ? found.why : 'it came in';
};
const amounts = (of: ReturnType<typeof turn>) =>
  of.records.map((one) =>
    'why' in one
      ? one.why
      : [
          one.day,
          ...one.lines.map(
            ({ from, side, amount }) =>
              `${from.join('/')} ${side ? '-' : ''}${amount}`,
          ),
        ],
  );

const STOOD = list('stood', [
  [
    '2026-01',
    [
      ['1000', 4000],
      ['3000', -3700],
      ['4000', -300],
    ],
  ],
  [
    '2026-02',
    [
      ['1000', 4100.5],
      ['3000', -3700],
      ['4000', -400.5],
    ],
  ],
  // The deposit came and went: its account is not in the next month.
  [
    '2026-03',
    [
      ['1000', 4600.5],
      ['2100', -500],
      ['3000', -3700],
      ['4000', -400.5],
    ],
  ],
  [
    '2026-04',
    [
      ['1000', 4600.5],
      ['3000', -3700],
      ['4000', -900.5],
    ],
  ],
]);

test('where accounts stood: each month is what moved since the one before', () => {
  const turned = turn(STOOD);
  assert.deepEqual(amounts(turned), [
    ['2026-01-31', '0/0 4000', '0/1 -3700', '0/2 -300'],
    ['2026-02-28', '1/0 100.5', '1/2 -100.5'],
    ['2026-03-31', '2/0 500', '2/1 -500'],
  ]);
  const [, , march] = turned.records;
  assert.ok(march && 'told' in march);
  assert.equal(
    march.told.stood,
    mark('1000 4600.5', '2100 -500', '3000 -3700', '4000 -400.5'),
  );
  assert.match(
    turned.says.join(' '),
    /April 2026 is not booked\. On 30 April 2026 it says the same of all 3 accounts/u,
  );
});

test('what moved: the balances before go into the first month', () => {
  const turned = turn(
    list('moved', [
      [
        '2025-12',
        [
          ['1000', 3700],
          ['3000', -3700],
        ],
      ],
      [
        '2026-01',
        [
          ['1000', 300],
          ['4000', -300],
        ],
      ],
      [
        '2026-02',
        [
          ['1000', 100.5],
          ['4000', -100.5],
        ],
      ],
      [
        '2026-03',
        [
          ['1000', 500],
          ['2100', -500],
        ],
      ],
      [
        '2026-04',
        [
          ['2100', 500],
          ['4000', -500],
        ],
      ],
    ]),
  );
  assert.deepEqual(amounts(turned), [
    ['2026-01-31', '1/0 4000', '0/1 -3700', '1/1 -300'],
    ['2026-02-28', '2/0 100.5', '2/1 -100.5'],
    ['2026-03-31', '3/0 500', '3/1 -500'],
  ]);
  // The same books, so every month ends with the same mark.
  assert.deepEqual(
    turned.records.map((one) => 'told' in one && one.told.stood),
    turn(STOOD).records.map((one) => 'told' in one && one.told.stood),
  );
  assert.match(
    turned.says[0]!,
    /December 2025 are where each account stood before/u,
  );
});

test('movements without what stood before are found at the end', () => {
  const turned = turn(
    list('moved', [
      [
        '2026-01',
        [
          ['1000', 300],
          ['4000', -300],
        ],
      ],
      [
        '2026-02',
        [
          ['1000', 100.5],
          ['4000', -100.5],
        ],
      ],
      [
        '2026-03',
        [
          ['1000', 500],
          ['2100', -500],
        ],
      ],
      [
        '2026-04',
        [
          ['2100', 500],
          ['4000', -500],
        ],
      ],
    ]),
  );
  assert.match(
    why(turned, 3),
    /1000 is 900\.50 CAD in the list and 4,600\.50 here/u,
  );
  assert.match(
    why(turned, 3),
    /3000 is 0\.00 CAD in the list and 3,700\.00 credit here/u,
  );
  assert.match(
    why(turned, 3),
    /The rows of January 2026 were read as where each account stood before/u,
  );
  assert.match(
    why(turned, 0),
    /Held back: another month of this list is wrong/u,
  );
});

test('the other reading of the same list is found too', () => {
  assert.match(
    why(turn({ ...STOOD, way: 'moved' }), 3),
    /1000 is 17,301\.50 CAD in the list and 4,600\.50 here/u,
  );
});

test('a gap, a month after the start, one of another year, one that is uneven', () => {
  const without = (month: number) =>
    turn({ ...STOOD, records: STOOD.records.filter((_, at) => at !== month) });
  assert.match(why(without(1), 1), /February 2026 is missing before it/u);
  assert.match(
    why(without(3), 0),
    /The list ends with March 2026\. It has to go through April 2026/u,
  );
  const more = (month: string, rows: readonly Row[]) =>
    turn({
      ...STOOD,
      records: [...STOOD.records, ...list('stood', [[month, rows]]).records],
    });
  const same: readonly Row[] = [
    ['1000', 1],
    ['3000', -1],
  ];
  assert.match(
    why(more('2026-05', same), 4),
    /May 2026 comes after that\. Leave it out/u,
  );
  assert.match(
    why(more('2025-12', same), 4),
    /that year begins on 1 January 2026/u,
  );
  assert.match(
    why(more('2026-04', [['1000', 1]]), 4),
    /Debit and credit of April 2026 are 1\.00 CAD apart/u,
  );
});

test('without the balances nothing is held against anything', () => {
  const none = turnedMonths(STOOD, [0, 1, 2, 3], 'CAD', {
    ...now(END),
    standing: [],
  });
  assert.match(
    why(none, 0),
    /balances of 30 April 2026 in CAD are not in yet\. Bring them in first/u,
  );
});

test('a month in which nothing moved makes no journal, and is said', () => {
  const turned = turn({
    ...STOOD,
    records: STOOD.records.map((one, at) =>
      at === 1 ? { ...STOOD.records[0]!, day: one.day } : one,
    ),
  });
  assert.equal(turned.records.length, 2);
  assert.match(turned.says.join(' '), /Nothing moved in February 2026/u);
});

const standing = (...months: readonly string[]): MovingIn['months'] =>
  months.map((month, at) => ({
    currency: 'CAD',
    month,
    entryNumber: 10 + at,
    recordId: `r${String(at)}`,
  }));
const under = (of: StepList, ...months: readonly string[]) =>
  turnedMonths(
    of,
    of.records.map((_, at) => at),
    'CAD',
    now(END, standing(...months)),
  );

test('a month that is new under later ones that stand: nothing is offered', () => {
  const turned = under(STOOD, '2026-02', '2026-03');
  for (const at of [0, 1, 2, 3])
    assert.equal(
      why(turned, at),
      'February 2026 and March 2026 are in already and were read without the months before. Take them back first, then bring the whole list.',
    );
  assert.match(
    why(under(STOOD, '2026-03'), 0),
    /^March 2026 is in already and was read without the months before\. Take it back first/u,
  );
  // Months after those that stand, and the same list again, are no such thing.
  assert.equal(why(under(STOOD, '2026-01'), 1), 'it came in');
  assert.equal(
    why(under(STOOD, '2026-01', '2026-02', '2026-03'), 0),
    'it came in',
  );
  // Of another currency, nothing stands on these.
  assert.equal(
    why(
      turnedMonths(STOOD, [0, 1, 2, 3], 'CAD', {
        ...now(END),
        months: standing('2026-03').map((one) => ({ ...one, currency: 'USD' })),
      }),
      0,
    ),
    'it came in',
  );
});

test('a list that begins in the middle of the year says what its first month holds', () => {
  const late = turn({ ...STOOD, records: STOOD.records.slice(1) });
  assert.match(
    late.says.join(' '),
    /The list begins with February 2026: all that stood at its end goes into that month, also what moved since 1 January 2026\. The months before it stay empty\./u,
  );
  assert.doesNotMatch(turn(STOOD).says.join(' '), /The list begins with/u);
});

test('each month goes along with the balances its list was held against', () => {
  for (const one of turn(STOOD).records)
    assert.equal(
      'told' in one && one.told.held,
      mark('1000 4600.5', '3000 -3700', '4000 -900.5'),
    );
});
