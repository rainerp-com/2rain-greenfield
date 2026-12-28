/** SCAN-1: which box of a line says how many, and one more of it. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  lineCountField,
  oneMore,
} from '../../packages/canonical-model/src/line-count.js';

const box = (fieldId: string, number = true, priced = false) => ({
  fieldId,
  number,
  priced,
});

test('the box is what an act of the design says, else the only number, else nobody knows', () => {
  assert.equal(lineCountField([], [box('note', false), box('many')]), 'many');
  assert.equal(lineCountField([], [box('note', false)]), null);
  // Two numbers and nothing that tells them apart: no guess, never a price.
  assert.equal(lineCountField([], [box('many'), box('price')]), null);
  const posts = (quantity: string, lifecycle = 'active') => ({
    lifecycle,
    documentPosting: { roles: { quantity, item: 'item' } },
  });
  const holds = { lineStock: { host: { quantity: 'many' } } };
  const two = [box('price'), box('many')];
  assert.equal(lineCountField([posts('many')], two), 'many');
  assert.equal(lineCountField([holds], two), 'many');
  assert.equal(lineCountField([posts('many', 'retired')], two), null);
  assert.equal(lineCountField([posts('elsewhere')], two), null);
  assert.equal(
    lineCountField([], [box('many', true, true), box('price')]),
    'many',
  );
  // Two acts that count another box each.
  assert.equal(lineCountField([posts('price'), holds], two), null);
});

test('one more keeps the number exact, and counts on nothing that is none', () => {
  for (const [was, is] of [
    ['', '1'],
    [null, '1'],
    [undefined, '1'],
    ['1', '2'],
    [9, '10'],
    ['2.50', '3.50'],
    ['99999999999999999999', '100000000000000000000'],
    ['-1', null],
    ['1e3', null],
    ['many', null],
    [{ value: 3 }, null],
  ] as const)
    assert.equal(oneMore(was), is, String(was));
});
