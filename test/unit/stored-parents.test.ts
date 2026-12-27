/**
 * WRITTEN-AT-APPLY-1: old words of ours never stop a platform upgrade. Where
 * the old design made with today's code no longer fits a later change, that
 * change is given the design it was drafted on, and only that one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  replayOnStoredParents,
  type ReplayOrigin,
} from '../../packages/customization/src/index.js';

const origins: ReplayOrigin[] = ['first', 'second', 'third'].map((patchId) => ({
  patchId,
  differentBase: true,
}));
const stoppedAt = (patchIndex: number) => ({
  status: 'rejected',
  replayDiagnostics: {
    findings: [
      {
        code: 'CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE' as const,
        subject: 'declareLineStock',
        expected: null,
        observed: null,
        patchIndex,
      },
    ],
    blocked: [],
  },
});

test('a change that needs our older words is given the design it was drafted on', async () => {
  const asked: (readonly boolean[])[] = [];
  const result = await replayOnStoredParents(
    origins,
    async (given) => {
      asked.push(given.map(({ parent }) => parent !== undefined));
      const missing = given.findIndex(
        ({ parent }, index) => index > 0 && !parent,
      );
      return missing < 0 ? { status: 'compiled' } : stoppedAt(missing);
    },
    async (index) => ({ draftedOn: index }),
  );
  assert.deepEqual(result, { status: 'compiled' });
  assert.deepEqual(asked, [
    [false, false, false],
    [false, true, false],
    [false, true, true],
  ]);
  assert.equal(origins[1]!.parent, undefined, 'the caller’s list was changed');
});

test('one that does not fit the design it was drafted on either is reported, once', async () => {
  let times = 0;
  const result = await replayOnStoredParents(
    origins,
    async () => {
      times += 1;
      return stoppedAt(2);
    },
    async () => ({}),
  );
  assert.deepEqual(result, stoppedAt(2));
  assert.equal(times, 2);
});
