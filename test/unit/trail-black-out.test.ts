/**
 * BOOKS-PROOF-1: what the list of changes blacks out is not kept in the open by
 * the proof of the assistant. No design may hold such a field yet
 * (MODULE_CLASSIFICATION_UNSUPPORTED), so it is asked here alone.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { blackedOut } from '../../packages/operations-agent/src/trail-black-out.js';

test('a blacked out value is left out of a proof, wherever it stands', () => {
  const catalog = {
    reversibility: new Map([
      [
        'a:operation.kettle_update',
        {
          fields: [
            { fieldId: 'a:field.recipe', because: ['oldValueRedacted'] },
            { fieldId: 'a:field.name', because: [] },
          ],
        },
      ],
    ]),
  } as never;
  assert.deepEqual(
    blackedOut(
      {
        records: [{ values: { 'a:field.name': 'K', 'a:field.recipe': 'tin' } }],
        before: { 'a:field.recipe': 'copper' },
      },
      catalog,
    ),
    {
      records: [
        { values: { 'a:field.name': 'K', 'a:field.recipe': 'Not kept' } },
      ],
      before: { 'a:field.recipe': 'Not kept' },
    },
  );
  const plain = { 'a:field.recipe': 'tin' };
  assert.equal(blackedOut(plain, { reversibility: new Map() }), plain);
});
