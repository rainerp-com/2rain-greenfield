/**
 * SCAN-1: which records a text names, where a read fails: that is no "nobody
 * has it".
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { recordsNamed } from '../../packages/runtime/src/named-records.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';

const view = {
  release: { releaseId: 'r', contentHash: 'h' },
  projections: {
    operation: { payload: { operations: [] } },
    query: { payload: { queries: [] } },
    surface: { payload: { surfaces: [] } },
  },
} as unknown as RequestRuntimeView;
const ask = (find: () => Promise<never>) =>
  recordsNamed(
    {
      view,
      company: null,
      queries: {
        invoke: () => Promise.reject(new Error('not asked')),
        previewEligibility: () => Promise.resolve('eligible'),
      },
      codes: { find },
    },
    'KT-1',
  );

test('a lost connection while codes are looked up is thrown on, never "no match"', async () => {
  const lost = Object.assign(new Error('Connection terminated'), {
    code: '08006',
  });
  await assert.rejects(
    ask(() => Promise.reject(lost)),
    (error) => error === lost,
  );
  // Nobody has it, where the read did answer.
  assert.deepEqual(await ask(() => Promise.resolve([] as never)), {
    records: [],
    nameOnly: false,
  });
});
