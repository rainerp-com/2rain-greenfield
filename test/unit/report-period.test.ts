import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bookYearStart,
  dayRefusal,
  isReportDay,
} from '../../packages/runtime/src/report-period.js';

void test('a book year begins in the company’s own month', () => {
  for (const [day, month, from] of [
    ['2026-12-31', 1, '2026-01-01'],
    ['2027-01-01', 1, '2027-01-01'],
    ['2026-12-31', 7, '2026-07-01'],
    ['2026-06-30', 7, '2025-07-01'],
    ['2026-07-01', 7, '2026-07-01'],
    ['2028-02-29', 12, '2027-12-01'],
    ['0001-02-01', 7, '0001-01-01'],
  ] as const)
    assert.equal(bookYearStart(day, month), from, `${day} ${String(month)}`);
});

void test('only a day of the calendar is one', () => {
  assert.ok(isReportDay('2028-02-29'));
  for (const no of ['2026-02-29', '2026-13-01', '31-12-2026', '', '2026-1-1'])
    assert.ok(!isReportDay(no), no);
  assert.equal(dayRefusal(''), null);
  assert.equal(dayRefusal('2026-12-31'), null);
  assert.match(dayRefusal('2026-02-30')!, /Give a day that exists/u);
});
