/** SAY-ENTRY-1: what the host reads in the words of a person, by itself. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  accountRefused,
  amountsSaid,
  dayWithWeekday,
  mayMean,
  ownChoices,
  sidesRefused,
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
  // The same from a division is not, nor when the person said it.
  assert.deepEqual(
    own(words, split, {
      divided: new Map([
        [2, '500.00'],
        [3, '350.00'],
      ]),
    }),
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
