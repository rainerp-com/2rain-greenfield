/**
 * SCHED-2a test-only scheduler parts (design read amendment 25: no real kind runs
 * before SCHED-3a). `dailyAtRecurrence` has SCHED-1's §2.1 `calendarRecurrence`
 * signature for a daily rule `{ at: 'HH:MM', start: 'YYYY-MM-DD' }`, resolving
 * the wall time with the one DST rule (`localWallInstant`); SCHED-1's function
 * replaces it at registration. `testRecordKind` writes one effect row per
 * (schedule, occurrence, step) key and can crash once after its effect.
 */
import type pg from 'pg';

import { localWallInstant } from '../../packages/canonical-model/src/workflow-schedule.js';
import type {
  CalendarRecurrenceSignature,
  ScheduleCalendarVersion,
  ScheduleKindHandler,
} from '../../packages/runtime/src/schedule-work.js';

const DAY_MS = 86_400_000;
const keyOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (key: string) => Date.parse(key + 'T00:00:00Z');

export const dailyAtRecurrence: CalendarRecurrenceSignature<number> = (
  rule,
  calendar,
  after,
  through,
  limit,
) => {
  const r = rule as { at?: unknown; start?: unknown } | null;
  if (
    !r ||
    typeof r.at !== 'string' ||
    !/^\d\d:\d\d$/u.test(r.at) ||
    typeof r.start !== 'string' ||
    !/^\d{4}-\d\d-\d\d$/u.test(r.start)
  )
    return { refused: 'recurrence.invalid' };
  if (calendar.length === 0) return { refused: 'calendar.undeclared' };
  // As SCHED-1's CalendarVersion: an ISO instant or null, never a Date.
  if (
    calendar.some(
      (v) =>
        v.effectiveFrom !== null &&
        (typeof v.effectiveFrom !== 'string' ||
          !Number.isFinite(Date.parse(v.effectiveFrom))),
    )
  )
    return { refused: 'calendar.undeclared' };
  const [hours, minutes] = r.at.split(':').map(Number) as [number, number];
  const versionAt = (localMs: number): ScheduleCalendarVersion =>
    calendar
      .filter(
        (v) =>
          (v.effectiveFrom === null
            ? -Infinity
            : Date.parse(v.effectiveFrom)) <= localMs,
      )
      .at(-1) ?? calendar[0]!;
  let day = Math.max(
    after === null ? dayMs(r.start) : dayMs(after) + DAY_MS,
    dayMs(r.start),
  );
  const occurrences: { key: string; dueAt: number; calendarVersion: number }[] =
    [];
  for (;;) {
    const localMs = day + (hours * 60 + minutes) * 60_000;
    const version = versionAt(localMs);
    const dueAt = localWallInstant(localMs, version.timeZone);
    if (dueAt > through || occurrences.length === limit)
      return { occurrences, next: { key: keyOf(day), dueAt } };
    occurrences.push({
      key: keyOf(day),
      dueAt,
      calendarVersion: version.version,
    });
    day += DAY_MS;
  }
};

export const TEST_RECORD_KIND = 'test.record';

/** The effect table the test kind writes; the key is its only uniqueness. */
export async function installTestEffects(admin: pg.Pool) {
  await admin.query(`CREATE TABLE IF NOT EXISTS public.schedule_test_effects (
    effect_key text PRIMARY KEY, schedule_id uuid NOT NULL, occurrence_key date NOT NULL,
    attempt integer NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp())`);
}

export function testRecordKind(
  admin: pg.Pool,
  crashAfterEffect: Set<string> = new Set(),
): ScheduleKindHandler {
  return {
    id: TEST_RECORD_KIND,
    async run(occurrence, context) {
      const inserted = await admin.query(
        `INSERT INTO public.schedule_test_effects (effect_key, schedule_id, occurrence_key, attempt)
         VALUES ($1, $2, $3::date, $4) ON CONFLICT (effect_key) DO NOTHING`,
        [
          context.idempotencyKey('create'),
          occurrence.scheduleId,
          occurrence.occurrenceKey,
          occurrence.attempts,
        ],
      );
      const marker = occurrence.scheduleId + '@' + occurrence.occurrenceKey;
      if (crashAfterEffect.delete(marker))
        throw new Error('test kind crashed after its effect');
      return {
        state: 'done',
        outcome: { created: inserted.rowCount ?? 0 },
      };
    },
  };
}
