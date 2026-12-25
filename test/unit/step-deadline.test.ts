/**
 * FIRST-PAGE-1: the day a stage must be done by, by hand on December 2026
 * (the 7th is a Monday).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  daysBetween,
  lateParts,
  stepDueDay,
  type LateRow,
} from '../../packages/canonical-model/src/step-deadline.js';
import { createStepLateGateway } from '../../packages/postgres-provider/src/step-late-read.js';
import {
  TRADES,
  byPromise,
  pageManifest,
  roundsInTwo,
  roundsOut,
} from '../helpers/first-page-fixture.js';

const working = (count: number, weekdays = [1, 2, 3, 4, 5]) => ({
  kind: 'workingDays' as const,
  count,
  weekdays,
});

test('two working days: a weekend and closed days are passed over', () => {
  const due = (began: string, ...closed: [string, string | null][]) =>
    stepDueDay(
      began,
      working(2),
      closed.map(([from, to]) => ({ from, to })),
    );
  assert.equal(due('2026-12-07'), '2026-12-09');
  assert.equal(due('2026-12-07', ['2026-12-08', null]), '2026-12-10');
  assert.equal(due('2026-12-10'), '2026-12-14');
  assert.equal(due('2026-12-05'), '2026-12-08');
  // Closed Thursday 24 to Friday 1 January, typed the wrong way round too.
  assert.equal(due('2026-12-23', ['2026-12-24', '2027-01-01']), '2027-01-05');
  assert.equal(due('2026-12-23', ['2027-01-01', '2026-12-24']), '2027-01-05');
  // The day it began itself being closed moves nothing.
  assert.equal(due('2026-12-07', ['2026-12-07', null]), '2026-12-09');
});

test('a working Saturday, a month end and a leap day', () => {
  assert.equal(
    stepDueDay('2026-12-10', working(2, [1, 2, 3, 4, 5, 6]), []),
    '2026-12-12',
  );
  assert.equal(stepDueDay('2028-02-28', working(1), []), '2028-02-29');
  assert.equal(
    stepDueDay('2026-12-31', { kind: 'days', count: 1 }, []),
    '2027-01-01',
  );
  assert.equal(
    stepDueDay('2026-12-12', { kind: 'days', count: 0 }, []),
    '2026-12-12',
  );
  // Before 1970 the weekday is right too: 5 January 1970 was a Monday.
  assert.equal(stepDueDay('1969-12-26', working(1), []), '1969-12-29');
});

test('always closed: no day is invented', () => {
  assert.equal(
    stepDueDay('2026-12-07', working(1), [
      { from: '2026-12-01', to: '2046-12-01' },
    ]),
    null,
  );
});

test('late, today and not known stand apart, the oldest first', () => {
  const row = (
    title: string,
    dueOn: string | null,
    today: string,
  ): LateRow => ({
    entityId: 'e',
    entityLabel: 'E',
    recordId: title,
    title,
    stage: 'Open',
    dueOn,
    daysLate: dueOn === null ? null : daysBetween(dueOn, today),
    began: null,
    gap: dueOn === null ? 'noDate' : null,
  });
  const today = '2026-12-10';
  const parts = lateParts([
    row('Wednesday', '2026-12-09', today),
    row('Thursday', '2026-12-10', today),
    row('Friday', '2026-12-11', today),
    row('November', '2026-11-30', today),
    row('Nothing typed', null, today),
  ]);
  assert.deepEqual(
    parts.late.map((one) => [one.title, one.daysLate]),
    [
      ['November', 10],
      ['Wednesday', 1],
    ],
  );
  assert.deepEqual(
    parts.dueToday.map((one) => one.title),
    ['Thursday'],
  );
  assert.deepEqual(
    parts.unknown.map((one) => one.title),
    ['Nothing typed'],
  );
});

test('five seconds hold for the questions about rights too, and each list is asked once', async () => {
  const { payload } = pageManifest(
    ...TRADES,
    byPromise,
    roundsInTwo,
    roundsOut,
  );
  const read = async (takes: number) => {
    let clock = 0;
    const asked: string[] = [];
    const answer = await createStepLateGateway({
      now: () => clock,
      pool: {} as never,
      policy: async () => ({}) as never,
      storage: async () => null,
      queryGateway: {
        previewEligibility: async (_view: unknown, queryId: string) => {
          clock += takes;
          asked.push(queryId);
          return 'ineligible';
        },
      } as never,
    }).read({ projections: { surface: { payload } } } as never, {
      company: '74000000-0000-4000-8000-000000000001',
    });
    return { kind: answer.kind, asked };
  };
  // Three stages of two types, and nobody may open either list.
  const quick = await read(0);
  assert.equal(quick.kind, 'unavailable');
  assert.equal(quick.asked.length, 2);
  assert.equal(new Set(quick.asked).size, 2);
  const slow = await read(6_000);
  assert.equal(slow.kind, 'narrow', 'the clock is not looked at');
  assert.equal(slow.asked.length, 1);
});
