import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CONTROL_SENTINEL } from './subject.mjs';

// CONTROLS-TRIM-1. The entry declares only the first test. The others notice the
// same mutation with their own bodies, one of them nested, which is more
// protection and not a defect of the entry.
test('the declared victim', () => {
  assert.equal(CONTROL_SENTINEL, 'pristine', 'DECLARED_VICTIM_TOKEN');
});

test('another test that also notices', () => {
  assert.equal(CONTROL_SENTINEL, 'pristine', 'ALSO_TOKEN');
});

test('a parent nobody declared', async (t) => {
  await t.test('its child also notices', () => {
    assert.equal(CONTROL_SENTINEL, 'pristine', 'ALSO_NESTED_TOKEN');
  });
});
