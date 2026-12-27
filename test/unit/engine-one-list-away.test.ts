/**
 * BATCH-283 point 54: what holds for every engine source is asked of every one.
 * `one-list-away.ts` reads each source and figure a design uses without one
 * list, each in turn, on PostgreSQL; a new engine has to be in one of those
 * designs, or this fails.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { engineProviderKeys } from '../../packages/canonical-model/src/index.js';

test('every engine that lets others list something is read without one list, each in turn', () => {
  const asked = globSync('test/postgres/*.test.ts')
    .map((path) => readFileSync(path, 'utf8'))
    .filter((text) => text.includes('oneListAway({'))
    .flatMap((text) => [
      ...text.matchAll(/'(northstar\.\w+):(?:source|figure)\./gu),
    ])
    .map(([, provider]) => provider!);
  assert.deepEqual(
    engineProviderKeys().filter((key) => !asked.includes(key)),
    [],
    'an engine whose sources or figures no test reads without one list: make a list of it in a PostgreSQL test and call oneListAway',
  );
});
