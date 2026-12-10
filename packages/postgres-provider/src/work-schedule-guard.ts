/**
 * SHIFTS ruling 6b on the worker record's own write: one schedule per PERSON
 * holds on every path, not only at Set. The record write refuses, inside its
 * transaction, a restore (and any write naming the Person link) that would
 * leave the person with two overlapping schedules, and a create or write on a
 * record id stored in another company (schedules are keyed by record id, so
 * the two rows could not be told apart). The decision is in SQL
 * (`north_star_internal.require_schedule_person_free`), under the record row
 * lock and the person lock Set takes, so a Set on another record of the person
 * and this write serialize.
 */
import type { PoolClient } from 'pg';

export const WORK_SCHEDULE_PERSON_HAS_SCHEDULE =
  'WORK_SCHEDULE_PERSON_HAS_SCHEDULE';
export const WORK_SCHEDULE_RECORD_ID_SHARED = 'WORK_SCHEDULE_RECORD_ID_SHARED';

/** The plain sentence for a worker record id already used in another company. */
export const RECORD_ID_SHARED_SENTENCE =
  'This worker record number is already used in another company. Worker records with shifts need their own number: create it again without one.';

interface PersonSchedule {
  readonly refused?: string;
  readonly personName: string | null;
  readonly overlapFrom: string;
  readonly overlapTo: string | null;
}

const lastDay = (exclusiveEnd: string): string => {
  const day = new Date(`${exclusiveEnd}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
};

/** The plain sentence: the person and the dates the schedules overlap on. */
export function personScheduleSentence(found: PersonSchedule): string {
  const who = found.personName?.trim() || 'This person';
  const dates =
    found.overlapTo === null
      ? `from ${found.overlapFrom} onward`
      : `from ${found.overlapFrom} to ${lastDay(found.overlapTo)}`;
  return `${who} already has a schedule on another worker record ${dates}. One person has one schedule: end that one first.`;
}

/**
 * Refuses (with `refuse`'s error) when the write would give the person two
 * schedules over the same dates, or when the record id is (or, for a create,
 * would be) stored in more than one company. `relations` are the relations the
 * write names.
 */
export async function requireSchedulePersonFree(
  client: PoolClient,
  releaseId: string,
  entityId: string,
  recordId: string,
  relations: Readonly<Record<string, string>>,
  creating: boolean,
  refuse: (code: string, message: string) => Error,
): Promise<void> {
  const found = await client.query<{ found: PersonSchedule | null }>(
    'SELECT north_star_internal.require_schedule_person_free($1,$2,$3,$4::jsonb,$5) AS found',
    [releaseId, entityId, recordId, JSON.stringify(relations), creating],
  );
  const detail = found.rows[0]?.found;
  if (detail?.refused === 'schedule.recordIdShared')
    throw refuse(WORK_SCHEDULE_RECORD_ID_SHARED, RECORD_ID_SHARED_SENTENCE);
  if (detail)
    throw refuse(
      WORK_SCHEDULE_PERSON_HAS_SCHEDULE,
      personScheduleSentence(detail),
    );
}
