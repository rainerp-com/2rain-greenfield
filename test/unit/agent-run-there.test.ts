import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SomebodyThere,
  THERE_MILLISECONDS,
} from '../../packages/operations-agent/src/run-there.js';

test('somebody is in a chat for a minute after their page asked for it', () => {
  let now = 5;
  const there = new SomebodyThere(() => now);
  assert.equal(there.in('a'), false);
  there.asked('a');
  now += THERE_MILLISECONDS;
  assert.equal(there.in('a'), true);
  assert.equal(there.in('b'), false);
  there.asked('b');
  now += 1;
  assert.equal(there.in('a'), false);
  assert.equal(there.in('b'), true);
  there.asked('a');
  assert.equal(there.in('a'), true);
});
