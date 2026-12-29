/**
 * BUTTON-ACTS-2 with SMALL-CURES-1: the lines a fill will add read as the pages
 * write them, whatever type of record they are of.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { designWords } from '../../packages/postgres-provider/src/design-words.js';

test('a value reads as on every page: an amount with its cents, a quantity without empty decimals, a choice by its name', () => {
  const field = (name: string, more: object) => ({
    fieldId: `made.up:field.${name}`,
    ...more,
  });
  const view = {
    projections: {
      surface: {
        payload: {
          surfaces: [
            { label: 'Kettles' },
            {
              label: 'Kettle lines',
              fields: [
                field('price', { logical: { logicalType: 'money' } }),
                field('count', { logical: { logicalType: 'quantity' } }),
                field('glaze', {
                  options: [{ optionId: 'made.up:option.blue', label: 'Blue' }],
                }),
                field('words', {}),
              ],
            },
          ],
        },
      },
      query: { payload: { queries: [] } },
    },
  };
  const { value } = designWords(view as never, 'made.up:entity.kettle');
  const said = (name: string, stored: unknown) =>
    value(`made.up:field.${name}`, stored);
  assert.equal(said('price', '1042.5000'), '1,042.50');
  assert.equal(said('count', '3.500000'), '3.5');
  assert.equal(said('count', '40.000'), '40');
  assert.equal(said('glaze', 'made.up:option.blue'), 'Blue');
  assert.equal(said('words', '7.000'), '7.000');
  assert.equal(said('words', null), '');
  assert.equal(said('words', false), 'No');
  assert.equal(said('not_there', 'as it is'), 'as it is');
});
