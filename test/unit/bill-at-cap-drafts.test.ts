/**
 * BILL-AT-CAP-1, review round 2, pure: random hires billed draft by draft,
 * corrected while the first bill is a draft, charged until their agreed end or
 * not, and standing still for months. A file of its own: it takes most of a
 * minute.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomDrafts } from '../helpers/bill-at-cap-coverage.js';

test('every press of a random hire: no error, nothing above what is owed, nothing ended left waiting, too much always said', (t) => {
  const result = randomDrafts(2026, 1000, 45_000);
  t.diagnostic(JSON.stringify(result));
  assert.ok(result.hires >= 150, 'too few hires to say anything');
  for (const many of [
    result.draftsCorrected,
    result.untilAgreedEnd,
    result.over,
  ])
    assert.ok(many > 40, JSON.stringify(result));
  assert.ok(result.longStill > 5, JSON.stringify(result));
});
