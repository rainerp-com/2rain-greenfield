/**
 * WRITTEN-AT-APPLY-1, test (b): a change gives the same design on the stored
 * release as on the whole chain made again. One worked case for every kind of
 * change, with the changes before it; `stored-start-chains.test.ts` has the
 * long chains. The cases are the upgrade tests', where a kind without one is
 * red, so a new kind is here by itself.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  changeKindBase,
  changeKindCases,
  type ReplayCase,
} from '../helpers/change-kind-cases.js';
import {
  assertSameBothWays,
  recordedChanges,
} from '../helpers/stored-start.js';

const kinds = Object.entries<ReplayCase>(changeKindCases);

test('every kind of change gives the same design from the stored release as from the replayed chain', () => {
  let steps = 0;
  for (const [kind, { source, prefix, change, noneOfItsOwn }] of kinds)
    // CHANGE-1: an ending alone is made of nothing in a replayed chain.
    steps += noneOfItsOwn
      ? 1
      : assertSameBothWays(
          kind,
          source ?? changeKindBase,
          recordedChanges([...(prefix ?? []), change]),
        );
  assert.ok(steps >= kinds.length);
});
