import assert from 'node:assert/strict';
import test from 'node:test';

test('SPEED-2 proof: a deliberately red architecture test', () => {
  assert.fail('deliberate red to prove CI fail-fast');
});
