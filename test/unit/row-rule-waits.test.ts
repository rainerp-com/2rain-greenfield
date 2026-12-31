/** BANK-RULES-1: the week and the month a rule counts in. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { periodOf } from '../../packages/postgres-provider/src/row-rule-waits.js';

test('a month is whole, a week begins on Monday, also over the end of a year', () => {
  assert.deepEqual(periodOf('2028-02-07', 'month'), {
    from: '2028-02-01',
    to: '2028-02-29',
  });
  assert.deepEqual(periodOf('2026-12-31', 'month'), {
    from: '2026-12-01',
    to: '2026-12-31',
  });
  for (const day of ['2026-12-28', '2026-12-31', '2027-01-03'])
    assert.deepEqual(periodOf(day, 'week'), {
      from: '2026-12-28',
      to: '2027-01-03',
    });
});
