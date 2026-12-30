/** SAY-ENTRY-1: what the host reads in the words of a person, by itself. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  accountRefused,
  mayMean,
  sidesRefused,
} from '../../packages/operations-agent/src/said-entry.js';

const one = (recordId: string, ...tells: string[]) => ({
  recordId,
  says: recordId,
  tells,
});
const all = [
  one('a', '=14', 'entry 14', '350', '350.00', 'Rent', 'for', 'shop'),
  one('b', '=15', 'entry 15', '1,350.00', '1350', 'Rent', 'the', 'office'),
  one('c', '=16', 'entry 16', '350', '350.00', 'Fuel'),
];
const means = (text: string) =>
  mayMean(text, all).map(({ recordId }) => recordId);

test('which record the words mean', () => {
  assert.deepEqual(means('Take back the one from Tuesday'), ['a', 'b', 'c']);
  assert.deepEqual(means('Take back the rent from Tuesday'), ['a', 'b']);
  assert.deepEqual(means('the RENT of the shop'), ['a']);
  assert.deepEqual(means('the one of 350.00'), ['a', 'c']);
  assert.deepEqual(means('1,350.00 please'), ['b']);
  assert.deepEqual(means('entry 16'), ['c']);
  assert.deepEqual(means('16'), ['c']);
  // A day is no number of an entry, and part of a word is no word.
  assert.deepEqual(means('from the 16th'), ['a', 'b', 'c']);
  assert.deepEqual(means('the workshop'), ['a', 'b', 'c']);
  // What contradicts itself decides nothing.
  assert.deepEqual(means('the fuel for the office'), ['a', 'b', 'c']);
  assert.equal(mayMean('anything', [all[0]!]).length, 1);
});

test('an account that is not there names the nearest', () => {
  const accounts = [
    { code: '6010', label: 'Shop rent' },
    { code: '6020', label: 'Office rent' },
    { code: '1010', label: 'Bank' },
  ];
  assert.equal(accountRefused('6010', accounts), null);
  assert.match(
    accountRefused('6011', accounts)!,
    /Nearest are "6010 Shop rent"/u,
  );
  assert.match(accountRefused('rent', accounts)!, /"6010.*"6020/u);
  assert.match(accountRefused('zzzzzzzz', accounts)!, /to add it/u);
});

test('the sides of a paper that a plan makes, by its binding alone', () => {
  const paper = {
    header: 'slip',
    relation: 'of',
    currency: 'unit',
    account: 'where',
    side: 'way',
    amount: 'sum',
    number: undefined,
    debit: 'in',
    credit: 'out',
  };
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
