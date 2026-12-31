/** RECORD-TREE-4: the stays that the changes of a link tell of. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  newestStayFirst,
  staysOf,
} from '../../packages/canonical-model/src/record-tree-stays.js';
import { stepIsOf } from '../../packages/postgres-provider/src/record-tree-stays-read.js';

const step = (at: string, from: string | null, to: string | null) => ({
  at,
  from,
  to,
});

test('a stay runs from the change that began it to the one that ended it', () => {
  assert.deepEqual(
    staysOf(
      [step('1', null, 'A'), step('2', 'A', 'B'), step('3', 'B', 'A')],
      'A',
    ),
    [
      { place: 'A', from: '1', until: '2' },
      { place: 'B', from: '2', until: '3' },
      { place: 'A', from: '3', until: 'now' },
    ],
  );
  assert.deepEqual(
    staysOf([step('1', null, 'A'), step('2', 'A', null)], null),
    [{ place: 'A', from: '1', until: '2' }],
  );
  assert.deepEqual(staysOf([], null), []);
});

test('what no document tells is not known, and never guessed', () => {
  // There before the first document; there without any; moved between two; and
  // moved after the last.
  assert.deepEqual(staysOf([step('5', 'A', 'B')], 'B'), [
    { place: 'A', from: null, until: '5' },
    { place: 'B', from: '5', until: 'now' },
  ]);
  assert.deepEqual(staysOf([], 'A'), [
    { place: 'A', from: null, until: 'now' },
  ]);
  assert.deepEqual(
    staysOf([step('1', null, 'A'), step('4', 'C', null)], null),
    [
      { place: 'A', from: '1', until: null },
      { place: 'C', from: null, until: '4' },
    ],
  );
  assert.deepEqual(staysOf([step('1', null, 'A')], 'B'), [
    { place: 'A', from: '1', until: null },
    { place: 'B', from: null, until: 'now' },
  ]);
});

test('a change that names the same place again ends no stay', () => {
  assert.deepEqual(staysOf([step('1', null, 'A'), step('2', 'A', 'A')], 'A'), [
    { place: 'A', from: '1', until: 'now' },
  ]);
});

test('what is there now stands first, then what left last', () => {
  const all = [
    { place: 'A', from: '1', until: '2' },
    { place: 'B', from: '2', until: null },
    { place: 'C', from: null, until: '7' },
    { place: 'D', from: null, until: 'now' },
    { place: 'E', from: '8', until: 'now' },
  ] as const;
  assert.deepEqual(
    [...all].sort(newestStayFirst).map(({ place }) => place),
    ['E', 'D', 'C', 'B', 'A'],
  );
});

test('a change counts for the company of its record alone', () => {
  const type = { entityId: 'thing' };
  const change = (company: string | null) => ({
    recordType: 'thing',
    recordId: 'r',
    company,
  });
  const one = { type, recordId: 'r', company: 'mine', twice: true };
  assert.equal(stepIsOf(change('mine'), one), true);
  assert.equal(stepIsOf(change('theirs'), one), false);
  assert.equal(stepIsOf(change(null), one), false);
  assert.equal(stepIsOf(change(null), { ...one, twice: false }), true);
  assert.equal(stepIsOf(change('theirs'), { ...one, company: null }), true);
});
