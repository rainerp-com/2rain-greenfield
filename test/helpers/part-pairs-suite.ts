/** PAIRS-1: one share of the ratchet, as a test file runs it. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { pairSays, RATCHET, setSays, share } from './part-pairs-sets.js';

export function pairsStillWork(file: number) {
  for (const [index, ids] of share(RATCHET.sets, file).entries())
    test(`share ${String(file)}, design ${String(index + 1)}: ${String(ids.length)} parts work together`, () => {
      assert.equal(setSays(ids), null);
    });
  for (const [first, second] of share(RATCHET.alone, file))
    test(`${first}, then ${second}: they work`, () => {
      assert.equal(pairSays(first, second), null);
    });
}
