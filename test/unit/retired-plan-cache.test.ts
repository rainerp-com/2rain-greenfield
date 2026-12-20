// STORAGE-RETIRE-2 (review F4): the retired-plan cache evicts the least
// recently used entry, never more than its bound after a check, and never
// while one check walks the plans (so more plans than the bound do not turn
// every lookup into a miss).
import assert from 'node:assert/strict';
import test from 'node:test';

import { RetiredPlanCache } from '../../packages/postgres-provider/src/module-storage-materializer.js';

test('the retired-plan cache evicts the least recently used entry, down to its bound', () => {
  const cache = new RetiredPlanCache<string>(2);
  cache.set('a', 'A');
  cache.set('b', 'B');
  assert.equal(cache.get('a'), 'A'); // a is now the most recent
  cache.set('c', 'C');
  assert.equal(cache.size, 3, 'an entry was evicted in the middle of a check');
  cache.trim();
  assert.equal(cache.size, 2);
  assert.equal(
    cache.get('b'),
    undefined,
    'the least recently used entry was kept',
  );
  assert.equal(cache.get('a'), 'A', 'a recently used entry was evicted');
  assert.equal(cache.get('c'), 'C');
});

test('walking more plans than the bound in one order misses only the excess', () => {
  const cache = new RetiredPlanCache<number>(4);
  const plans = [0, 1, 2, 3, 4, 5].map(String);
  const walk = () => {
    let misses = 0;
    for (const plan of plans) {
      if (cache.get(plan) === undefined) {
        misses += 1;
        cache.set(plan, Number(plan));
      }
    }
    cache.trim();
    return misses;
  };
  assert.equal(walk(), 6);
  for (let check = 0; check < 3; check += 1)
    assert.ok(walk() <= 2, 'a walk past the bound missed on every lookup');
  assert.equal(cache.size, 4);
});
