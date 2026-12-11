/**
 * SCHED-2a (design read amendments 13, 22, 23): one schedule pass is bounded by
 * count and monotonic time, a failing scope or handler never stops the rest, the
 * effect key never depends on the attempt, and booking-due work still runs beside
 * a slow or failing schedule pass.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { workflowSchedulerConfig } from '../../packages/postgres-provider/src/workflow-worker.js';
import { superviseWorkerPolls } from '../../packages/postgres-provider/src/worker-scheduler.js';
import {
  runSchedulePass,
  scheduledWorkBanner,
  scheduleIdempotencyKey,
  scheduleRecurrenceFrom,
  SCHEDULES_NOT_RUNNING,
  type ClaimedOccurrence,
  type ScheduleKindHandler,
  type ScheduleWorkPort,
} from '../../packages/runtime/src/schedule-work.js';
import { dailyAtRecurrence } from '../helpers/schedule-test-kind.js';

const scope = { tenantId: 't', environmentId: 'e' };
const recurrence = scheduleRecurrenceFrom(
  dailyAtRecurrence,
  (date) => date.getTime(),
  (instant) => new Date(instant),
);

function occurrence(n: number, kind = 'test.record'): ClaimedOccurrence {
  return {
    scope,
    companyId: 'c',
    scheduleId: 's' + n,
    kind,
    revision: 1,
    recurrence: {},
    payload: {},
    occurrenceKey: '2027-01-01',
    dueAt: new Date('2027-01-01T13:00:00Z'),
    leaseToken: 'token' + n,
    attempts: 1,
    advance: false,
  };
}

/** A port whose every claim returns one fresh occurrence, forever. */
function endlessPort(scopes = [scope]) {
  let n = 0;
  const finished: ClaimedOccurrence[] = [];
  const port: ScheduleWorkPort = {
    scopes: async () => scopes,
    claim: async (s) => {
      if (s.tenantId === 'broken') throw new Error('claim failed');
      return [{ ...occurrence((n += 1)), scope: s }];
    },
    finish: async (o) => {
      finished.push(o);
      return true;
    },
  };
  return { port, finished };
}

const kind = (
  run: ScheduleKindHandler['run'] = async () => ({
    state: 'done',
    outcome: {},
  }),
): ScheduleKindHandler => ({ id: 'test.record', run });

test('a pass stops at its occurrence count', async () => {
  const { port, finished } = endlessPort();
  const report = await runSchedulePass(port, {
    kinds: [kind()],
    recurrence,
    maxOccurrencesPerPass: 7,
  });
  assert.deepEqual(report, { claimed: 7, finished: 7, stoppedBy: 'count' });
  assert.equal(finished.length, 7);
  const capped = await runSchedulePass(endlessPort().port, {
    kinds: [kind()],
    recurrence,
    maxOccurrencesPerPass: 1_000,
  });
  assert.equal(capped.claimed, 100, 'the per-pass bound is at most 100');
});

test('a pass stops at its time budget, on the monotonic clock', async () => {
  let now = 0;
  const slow = kind(async () => {
    now += 400;
    return { state: 'done', outcome: {} };
  });
  const report = await runSchedulePass(endlessPort().port, {
    kinds: [slow],
    recurrence,
    monotonic: () => now,
    passBudgetMs: 1_000,
  });
  assert.deepEqual(report, { claimed: 3, finished: 3, stoppedBy: 'time' });
});

test('a failing scope or handler does not stop the others; the pass reports it', async () => {
  const { port, finished } = endlessPort([
    { tenantId: 'broken', environmentId: 'e' },
    scope,
  ]);
  let calls = 0;
  const flaky = kind(async () => {
    calls += 1;
    if (calls === 1) throw new Error('handler crashed');
    return { state: 'done', outcome: {} };
  });
  await assert.rejects(
    runSchedulePass(port, {
      kinds: [flaky],
      recurrence,
      maxOccurrencesPerPass: 3,
    }),
    (error: AggregateError) => {
      assert.deepEqual(
        error.errors.map((e: Error) => e.message),
        ['claim failed', 'handler crashed'],
      );
      return true;
    },
  );
  assert.equal(finished.length, 2, 'the crashed occurrence stays claimed');
});

test('an unknown kind fails its occurrence visibly', async () => {
  const { port, finished } = endlessPort();
  const outcomes: unknown[] = [];
  const recording: ScheduleWorkPort = {
    ...port,
    finish: async (o, outcome) => {
      outcomes.push(outcome);
      return port.finish(o, outcome);
    },
  };
  await runSchedulePass(recording, {
    kinds: [],
    recurrence,
    maxOccurrencesPerPass: 1,
  });
  assert.deepEqual(outcomes, [
    { state: 'failed', outcome: { reason: 'kind.unknown' } },
  ]);
  assert.equal(finished.length, 1);
});

test('the effect key is the same on every attempt and lease (C2)', () => {
  const first = occurrence(1);
  const again = { ...first, leaseToken: 'other', attempts: 3 };
  assert.equal(
    scheduleIdempotencyKey(first, 'create'),
    scheduleIdempotencyKey(again, 'create'),
  );
  assert.notEqual(
    scheduleIdempotencyKey(first, 'create'),
    scheduleIdempotencyKey({ ...first, occurrenceKey: '2027-01-02' }, 'create'),
  );
});

test('booking-due work still runs when the schedule pass is slow or throws (amendment 22)', async () => {
  let bookingPolls = 0,
    failures = 0,
    schedulePolls = 0;
  let now = 0;
  const schedules = {
    async poll() {
      schedulePolls += 1;
      if (schedulePolls % 2 === 0) throw new Error('schedule pass failed');
      // Slow: every handler takes longer than the whole budget; the pass
      // still ends after one occurrence.
      const report = await runSchedulePass(endlessPort().port, {
        kinds: [
          kind(async () => {
            now += 10_000;
            return { state: 'done', outcome: {} };
          }),
        ],
        recurrence,
        monotonic: () => now,
        passBudgetMs: 5_000,
      });
      assert.equal(report.claimed, 1);
    },
  };
  const booking = {
    async poll() {
      bookingPolls += 1;
    },
  };
  const stop = superviseWorkerPolls(
    [schedules, booking],
    () => {
      failures += 1;
    },
    1,
  );
  while (bookingPolls < 4)
    await new Promise((resolve) => setTimeout(resolve, 5));
  await stop();
  assert.ok(schedulePolls >= 4);
  assert.ok(failures >= 2, 'the failing schedule pass was reported');
});

test('with scheduled work off, or not registered, the banner shows (amendment 23)', () => {
  assert.equal(workflowSchedulerConfig({}), undefined);
  assert.equal(
    workflowSchedulerConfig({ NORTH_STAR_WORKFLOW_SCHEDULER: 'off' }),
    undefined,
  );
  assert.equal(
    scheduledWorkBanner({ schedulerOn: false, scheduleWorkRegistered: true }),
    SCHEDULES_NOT_RUNNING,
  );
  assert.equal(
    scheduledWorkBanner({ schedulerOn: true, scheduleWorkRegistered: false }),
    SCHEDULES_NOT_RUNNING,
  );
  assert.equal(
    scheduledWorkBanner({ schedulerOn: true, scheduleWorkRegistered: true }),
    null,
  );
});

test('the recurrence adapter pages past a truncated answer to the first occurrence after the instant', () => {
  const calendar = [
    {
      calendarId: 'c',
      version: 1,
      effectiveFrom: null,
      timeZone: 'America/Toronto',
      businessDayBoundary: '00:00',
      weekStart: 1,
    },
  ];
  // Start more than 400 days back: the first page truncates.
  assert.deepEqual(
    recurrence(
      { at: '08:00', start: '2025-01-01' },
      calendar,
      null,
      new Date('2027-03-14T12:00:00Z'),
    ),
    { key: '2027-03-15', dueAt: new Date('2027-03-15T12:00:00Z') },
  );
  assert.deepEqual(recurrence({ at: 'soon' }, calendar, null, new Date()), {
    refused: 'recurrence.invalid',
  });
  assert.deepEqual(
    recurrence({ at: '08:00', start: '2027-01-01' }, [], null, new Date()),
    { refused: 'calendar.undeclared' },
  );
});
