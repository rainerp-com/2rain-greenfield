/** SAY-ENTRY-1: what the host reads in the words of a person, by itself. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  accountRefused,
  amountsSaid,
  dayWithWeekday,
  mayMean,
  ownChoices,
  saysDay,
  sidesRefused,
  totalOf,
  withNotes,
} from '../../packages/operations-agent/src/said-entry.js';

const one = (recordId: string, ...tells: string[]) => ({
  recordId,
  says: recordId,
  tells,
});
const all = [
  one('a', '=14', 'entry 14', '350', '350.00', 'Rent for the shop'),
  one('b', '=15', 'entry 15', '1,350.00', '1350', 'Transfer from savings'),
  one('c', '=16', 'entry 16', '350', '350.00', 'Fuel'),
];
const means = (text: string) =>
  mayMean(text, all).map(({ recordId }) => recordId);

test('only a number, an amount or a whole memo says which record is meant', () => {
  assert.deepEqual(means('Take back the one from Tuesday'), ['a', 'b', 'c']);
  // One word of a memo is not the memo.
  assert.deepEqual(means('Take back the rent from Tuesday'), ['a', 'b', 'c']);
  assert.deepEqual(means('the transfer from savings'), ['b']);
  assert.deepEqual(means('the one of 350.00'), ['a', 'c']);
  assert.deepEqual(means('the fuel of 350'), ['c']);
  assert.deepEqual(means('1,350.00 please'), ['b']);
  assert.deepEqual(means('entry 16'), ['c']);
  assert.deepEqual(means('16'), ['c']);
  assert.deepEqual(means('from the 16th'), ['a', 'b', 'c']);
  // A number that is part of a day is no amount: it asks, and never pushes to
  // the one whose amount the day happens to be.
  for (const day of ['16 November', 'Nov 16', '16/11', 'the 16', '2026-11-16'])
    assert.deepEqual(means(`the one from ${day}`), ['a', 'b', 'c'], day);
  assert.deepEqual(means('the one of 350 from 16 November'), ['a', 'c']);
  // What contradicts itself decides nothing.
  assert.deepEqual(means('the fuel of 1,350.00'), ['a', 'b', 'c']);
  assert.equal(mayMean('anything', [all[0]!]).length, 1);
});

test('an account that is not there names the nearest', () => {
  const accounts = [
    { code: '6010', label: 'Shop rent' },
    { code: '6020', label: 'Office rent' },
    { code: '1010', label: 'Bank' },
  ].map((one) => ({ ...one, accountId: one.code }));
  assert.equal(accountRefused('6010', accounts), null);
  assert.match(
    accountRefused('6011', accounts)!,
    /Nearest are "6010 Shop rent"/u,
  );
  assert.match(accountRefused('rent', accounts)!, /"6010.*"6020/u);
  assert.match(accountRefused('zzzzzzzz', accounts)!, /to add it/u);
});

const paper = {
  header: 'slip',
  relation: 'of',
  currency: 'unit',
  date: 'on',
  account: 'where',
  side: 'way',
  amount: 'sum',
  number: undefined,
  debit: 'in',
  credit: 'out',
};
test('the sides of a paper that a plan makes, by its binding alone', () => {
  const head = { step: 1, entity: 'slip', values: { unit: 'CAD' } };
  const line = (step: number, way: string, sum: string, up = 1) => ({
    step,
    entity: 'row',
    values: { way, sum },
    relations: { of: { fromStep: up } },
  });
  const said = (...lines: ReturnType<typeof line>[]) =>
    sidesRefused([head, ...lines], [paper]);
  assert.equal(said(line(2, 'in', '10.0'), line(3, 'out', '10')), null);
  assert.equal(said(line(2, 'in', '10')), null, 'still being written');
  assert.match(
    said(line(2, 'in', '10'), line(3, 'out', '9.99'))!,
    /CAD 10\.00 against CAD 9\.99, a difference of 0\.01/u,
  );
  assert.match(
    said(line(2, 'in', '10.005'), line(3, 'out', '10.005'))!,
    /more decimals than CAD/u,
  );
});

test('what the assistant came to by itself is told from what was said', () => {
  assert.deepEqual(
    [...amountsSaid('850.00, 1,250.50 and 18 000 on the 3rd')],
    ['850', '1250.5', '18000', '3'],
  );
  assert.equal(dayWithWeekday('2026-11-24'), 'Tuesday, 2026-11-24');
  const line = (step: number, where: string, way: string, sum: string) => ({
    step,
    entity: 'row',
    values: { where, way, sum },
    relations: { of: { fromStep: 1 } },
  });
  const own = (
    words: string,
    lines: ReturnType<typeof line>[],
    more: Partial<Parameters<typeof ownChoices>[2]> = {},
  ) =>
    Object.fromEntries(
      ownChoices(
        [{ step: 1, entity: 'slip', values: { unit: 'CAD' } }, ...lines],
        [paper],
        {
          words,
          values: new Set(),
          divided: new Map(),
          accounts: [
            { code: '1', label: 'Shop' },
            { code: '2', label: 'Office' },
            { code: '9', label: 'Bank' },
          ],
          ...more,
        },
      ),
    );
  const split = [
    line(2, '1', 'in', '500'),
    line(3, '2', 'in', '350'),
    line(4, '9', 'out', '850.0'),
  ];
  const words = 'Rent 850.00 from the bank, shop and office';
  // A split made by hand is marked, line by line; the whole was said.
  assert.deepEqual(own(words, split), {
    2: { amount: true },
    3: { amount: true },
  });
  // Written as a group of amounts nothing was divided: they are its own still.
  const divided = (
    whole: string,
    parts: readonly string[],
    more: { shares?: string[]; stated?: true },
  ) => ({
    divided: new Map(
      parts.map(
        (amount, at) =>
          [at + 2, { amount, whole, count: parts.length, ...more }] as const,
      ),
    ),
  });
  assert.deepEqual(
    own(
      words,
      split,
      divided('850.00', ['500.00', '350.00'], { stated: true }),
    ),
    { 2: { amount: true }, 3: { amount: true } },
  );
  // By shares the program worked them out; that nobody said them is marked.
  const shared = [
    line(2, '1', 'in', '510'),
    line(3, '2', 'in', '340'),
    line(4, '9', 'out', '850'),
  ];
  const sixty = divided('850.00', ['510.00', '340.00'], {
    shares: ['60', '40'],
  });
  const chosen = { 2: { shares: true }, 3: { shares: true } };
  assert.deepEqual(own(words, shared, sixty), chosen);
  assert.deepEqual(own(`${words}, 60 % and 40 %`, shared, sixty), {});
  // What is left of the whole is said with the others.
  assert.deepEqual(own(`${words}, 60 % and the rest`, shared, sixty), {});
  const halves = [
    line(2, '1', 'in', '425'),
    line(3, '2', 'in', '425'),
    line(4, '9', 'out', '850'),
  ];
  const equal = divided('850.00', ['425.00', '425.00'], { shares: [] });
  assert.deepEqual(own(words, halves, equal), chosen);
  for (const said of ['half each', 'evenly', '50/50'])
    assert.deepEqual(own(`${words}, ${said}`, halves, equal), {}, said);
  assert.deepEqual(own(`${words}, in thirds`, halves, equal), chosen);
  // A whole that nobody said: every line is marked, the other side as well.
  const made = [
    line(2, '1', 'in', '540'),
    line(3, '2', 'in', '360'),
    line(4, '9', 'out', '900'),
  ];
  const nine = divided('900.00', ['540.00', '360.00'], {
    shares: ['60', '40'],
  });
  const said = 'Rent from the bank, 60 % shop, 40 % office';
  assert.deepEqual(own(said, made, nine), {
    2: { whole: true },
    3: { whole: true },
    4: { amount: true },
  });
  // Over how many months: said as a number, in years, or from one to another.
  const months = (count: number, words: string) =>
    own(`${words}, 850, shop and bank`, [line(2, '1', 'in', '70')], {
      divided: new Map([
        [2, { amount: '70', whole: '850', count, months: true as const }],
      ]),
    });
  for (const [count, words] of [
    [12, 'over 12 months'],
    [12, 'over twelve months'],
    [12, 'over the year'],
    [24, 'over two years'],
    [24, 'over 2 years'],
    [6, 'over half a year'],
    [3, 'for the quarter'],
    [12, 'from April to March'],
    [6, 'April until Sept.'],
  ] as const)
    assert.deepEqual(months(count, words), {}, words);
  for (const [count, words] of [
    [12, 'spread it'],
    [10, 'over the year'],
    [5, 'from April to March'],
    [12, 'over 2 years'],
  ] as const)
    assert.deepEqual(months(count, words), { 2: { months: true } }, words);
  // From a record it is somebody's.
  assert.deepEqual(own(said, made, { ...nine, values: new Set(['900']) }), {});
  // What somebody else wrote on the paper is not marked.
  assert.deepEqual(
    own(words, split, { theirs: new Set(['2 sum', '3 sum']) }),
    {},
  );
  assert.deepEqual(own(`${words}: 500 and 350`, split), {});
  // The one amount left is what makes the sides equal.
  assert.deepEqual(own(`${words}, 500 for the shop`, split), {});
  // From a record of the plan.
  assert.deepEqual(
    own(words, split, { values: new Set(['500.00', '350']) }),
    {},
  );
  // An account that nobody named.
  assert.deepEqual(own('850, 500 and 350 for the shop', split), {
    3: { account: true },
    4: { account: true },
  });
  assert.deepEqual(own('850, 500, 350: 1, 2 and 9', split), {});
});

test('a day in words, as people write it', () => {
  const day = '2026-11-10';
  for (const text of [
    'from 2026-11-10',
    'the one from Tuesday',
    '10 November',
    'the 10th of November 2026',
    'Nov. 10',
    'November 10, 2026',
    '10/11',
    'from the 10th',
    'on the 10',
  ])
    assert.ok(saysDay(text, day, undefined), text);
  for (const text of [
    '2026-11-11',
    'from Monday',
    '10 October',
    '10 November 2025',
    'the one of 10',
    '110 November',
    'today',
  ])
    assert.ok(!saysDay(text, day, '2026-11-12'), text);
  assert.ok(saysDay('from today', day, day));
  assert.ok(saysDay("yesterday's", day, '2026-11-11'));
});

test('amounts together, and a note beside each line or in a sentence', () => {
  assert.equal(totalOf(['10000.10', '8000']), '18000.1');
  assert.equal(totalOf(['1', null]), null);
  const lines = [
    { name: '6010 35.00', note: 'Its own' },
    { name: '1010 35.00', note: '' },
  ];
  const rows = [['6010'], ['1010']];
  assert.deepEqual(withNotes(['Account'], rows, lines), {
    columns: ['Account', 'Note'],
    rows: [
      ['6010', 'Its own'],
      ['1010', ''],
    ],
    says: null,
  });
  // The ledger shows other rows than the paper has lines: said all the same.
  assert.deepEqual(withNotes(['Account'], [['all']], lines), {
    columns: ['Account'],
    rows: [['all']],
    says: 'Of its lines: 6010 35.00: Its own',
  });
});
