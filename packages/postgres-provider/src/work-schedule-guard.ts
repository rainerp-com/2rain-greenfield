/**
 * SHIFTS ruling 6b on the worker record's own write: one schedule per PERSON
 * holds on every path, not only at Set. The record write refuses, inside its
 * transaction, a restore (and any write naming the Person link) that would
 * leave the person with two overlapping schedules. The decision is in SQL
 * (`north_star_internal.require_schedule_person_free`), under the record row
 * lock and the person lock Set takes, so a Set on another record of the person
 * and this write serialize.
 */
import type { PoolClient } from 'pg';

export const WORK_SCHEDULE_PERSON_HAS_SCHEDULE =
  'WORK_SCHEDULE_PERSON_HAS_SCHEDULE';

interface PersonSchedule {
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
 * schedules over the same dates. `relations` are the relations the write names.
 */
export async function requireSchedulePersonFree(
  client: PoolClient,
  releaseId: string,
  entityId: string,
  recordId: string,
  relations: Readonly<Record<string, string>>,
  refuse: (code: string, message: string) => Error,
): Promise<void> {
  const found = await client.query<{ found: PersonSchedule | null }>(
    'SELECT north_star_internal.require_schedule_person_free($1,$2,$3,$4::jsonb) AS found',
    [releaseId, entityId, recordId, JSON.stringify(relations)],
  );
  const detail = found.rows[0]?.found;
  if (detail)
    throw refuse(
      WORK_SCHEDULE_PERSON_HAS_SCHEDULE,
      personScheduleSentence(detail),
    );
}
