// STORAGE-ON-1: what STAFF_ERP_DRAFTING means when it is unset, and that a
// misspelled value stops the process instead of being read as one of them.
import assert from 'node:assert/strict';
import test from 'node:test';

import { staffDraftingSetting } from '../../apps/api/src/staff-drafting.js';

test('unset, the ERP sends every change for review; no-storage and off hold back; anything else is refused', () => {
  assert.equal(staffDraftingSetting(undefined), 'on');
  for (const value of ['on', 'no-storage', 'off'] as const)
    assert.equal(staffDraftingSetting(value), value);
  for (const value of ['', 'ON', 'nostorage', 'true'])
    assert.throws(() => staffDraftingSetting(value));
});
