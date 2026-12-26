import assert from 'node:assert/strict';
import test from 'node:test';

import { billLineWords } from '../../packages/postgres-provider/src/open-item-capability-executor.js';

// ASSET-LINES-1: the review of a bill says which of its lines a machine is.
test('a journal line is named by the bill line it stands for', () => {
  const lines = [
    { record_id: 'b', number: '1', name: 'Loader, yellow' },
    { record_id: 'a', number: '2', name: null },
  ];
  assert.equal(billLineWords(lines, 'b'), 'Line 1: Loader, yellow');
  assert.equal(billLineWords(lines, 'a'), 'Line 2');
  // Without a number of its own: the place it stands in.
  assert.equal(
    billLineWords([{ record_id: 'c', number: null, name: null }], 'c'),
    'Line 1',
  );
  for (const other of [null, 'tax-a'])
    assert.equal(billLineWords(lines, other), null);
});
