import assert from 'node:assert/strict';
import test from 'node:test';

import { recordWriterRequestKey } from '../../packages/postgres-provider/src/record-writer-transaction.js';

test('a row request key is stable in its revision, mode and step', () => {
  const job = 'abcdef00-0000-4000-8000-000000000001';
  const key = recordWriterRequestKey('commit', job, 1, 2, 3);
  assert.match(
    key,
    /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  assert.equal(
    recordWriterRequestKey('commit', job.toUpperCase(), 1, 2, 3),
    key,
  );
  const alternatives = [
    recordWriterRequestKey('rehearsal', job, 1, 2, 3),
    recordWriterRequestKey('commit', job.replace(/1$/, '2'), 1, 2, 3),
    recordWriterRequestKey('commit', job, 2, 2, 3),
    recordWriterRequestKey('commit', job, 1, 3, 3),
    recordWriterRequestKey('commit', job, 1, 2, 4),
  ];
  assert.equal(new Set([key, ...alternatives]).size, 6);
  for (const invalid of [NaN, Infinity, 0, -1, 0.5]) {
    assert.throws(
      () => recordWriterRequestKey('commit', job, 1, invalid, 3),
      RangeError,
    );
  }
});
