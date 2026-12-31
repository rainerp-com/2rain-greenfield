/**
 * CALENDAR-SET-1: a moment is of the day that the calendar of THAT moment says,
 * as stock and the books have it (migration 0073). Where a business had one time
 * zone and one start of its day ever since, a statement stays as it is written;
 * where it was changed, the zone and the hour are chosen by the moment.
 */
import type { PoolClient } from 'pg';

import type { ReportHorizon } from '../../runtime/src/declared-report.js';
import { asRuntime } from './record-holds.js';

export interface DaySpan {
  readonly zone: string;
  /** The hour the day begins, as PostgreSQL writes a time. */
  readonly boundary: string;
  /** It holds before this moment, and up to the day before this one; null: it
   * is the last one. */
  readonly until: string | null;
  readonly untilDay: string | null;
  /** It holds now. */
  readonly now: boolean;
}
/** The calendars a company had, has and will have, the oldest first; none where
 * there was only ever one. */
export type DaySpans = readonly DaySpan[] | null;

/** The horizon of a report, with the calendars there were where there was more
 * than one. What a report keeps is the horizon alone. */
export type HorizonRead = ReportHorizon & { readonly spans?: DaySpans };
export const horizonKept = ({
  readInstant,
  businessDate,
  zone,
  boundary,
}: HorizonRead): ReportHorizon => ({
  readInstant,
  businessDate,
  zone,
  boundary,
});

export const daySpans = async (
  client: PoolClient,
  company: string,
): Promise<DaySpans> =>
  (
    await asRuntime(client, () =>
      client.query<{ spans: DaySpans }>(
        'SELECT platform.business_calendar_spans($1::uuid) AS spans',
        [company],
      ),
    )
  ).rows[0]!.spans;

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;
const chosen = (
  spans: DaySpans,
  before: (span: DaySpan) => string,
  key: 'zone' | 'boundary',
  now: string,
) => {
  if (!spans) return now;
  const said = (span: DaySpan) => (span.now ? now : literal(span[key]));
  return `(CASE ${spans
    .slice(0, -1)
    .map((span) => `WHEN ${before(span)} THEN ${said(span)}`)
    .join(' ')} ELSE ${said(spans.at(-1)!)} END)`;
};

/** The zone and the start of the day for a moment. `zone` and `boundary` are the
 * SQL of what holds now, as text. */
export const calendarOfMoment = (
  moment: string,
  spans: DaySpans | undefined,
  zone: string,
  boundary: string,
) => {
  const before = ({ until }: DaySpan) =>
    `(${moment}) < ${literal(until!)}::timestamptz`;
  return {
    zone: chosen(spans ?? null, before, 'zone', zone),
    boundary: chosen(spans ?? null, before, 'boundary', boundary),
  };
};
/** The same choice for one moment that the program itself makes a day of. */
export const calendarAt = <C extends Pick<DaySpan, 'zone' | 'boundary'>>(
  moment: Date,
  spans: DaySpans | undefined,
  now: C,
): Pick<DaySpan, 'zone' | 'boundary'> =>
  spans?.find(
    ({ until }) => until === null || moment.getTime() < Date.parse(until),
  ) ?? now;
/** The same for a day, to find the moment it begins. */
export const calendarOfDay = (
  day: string,
  spans: DaySpans | undefined,
  zone: string,
  boundary: string,
) => {
  const before = ({ untilDay }: DaySpan) =>
    `(${day}) < ${literal(untilDay!)}::date`;
  return {
    zone: chosen(spans ?? null, before, 'zone', zone),
    boundary: chosen(spans ?? null, before, 'boundary', boundary),
  };
};
