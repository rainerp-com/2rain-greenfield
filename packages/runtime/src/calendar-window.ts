import type { CalendarSource } from '@north-star/canonical-model';
import { CivilCalendar } from '../../canonical-model/src/civil-calendar.js';
import type { SemanticRecordDto } from './semantic-query-gateway.js';

const dayMs = 86400000;
export type CalendarPeriod =
  'day' | 'week' | 'month' | 'unscheduled' | 'diagnostics';
export const civilDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export function calendarWindow(
  period: CalendarPeriod,
  requested: string | undefined,
  zone: string,
  boundary: string,
  now: number,
) {
  const axis = new CivilCalendar(zone);
  const offset = Date.parse('1970-01-01T' + boundary + 'Z');
  const dayAt = (instant: number) => {
    const wall = Math.floor(axis.wallAt(instant) / dayMs) * dayMs;
    return civilDay(
      instant < axis.resolveBoundary(wall + offset) ? wall - dayMs : wall,
    );
  };
  const today = dayAt(now);
  const date = requested ?? today;
  const wall = Date.parse(date + 'T00:00:00Z');
  if (
    !/^\d{4}-\d\d-\d\d$/u.test(date) ||
    !Number.isFinite(wall) ||
    civilDay(wall) !== date ||
    !Number.isFinite(offset)
  )
    throw new Error('Choose a valid calendar date.');
  const monday = (ms: number) =>
    ms - ((new Date(ms).getUTCDay() + 6) % 7) * dayMs;
  const first = new Date(wall);
  first.setUTCDate(1);
  const month = (n: number) => {
    const d = new Date(first);
    d.setUTCMonth(d.getUTCMonth() + n);
    return d.valueOf();
  };
  const start =
    period === 'month'
      ? monday(month(0))
      : period === 'week'
        ? monday(wall)
        : wall;
  const end =
    period === 'month'
      ? monday(month(1) - dayMs) + 7 * dayMs
      : start + (period === 'week' ? 7 : 1) * dayMs;
  const dates = Array.from({ length: (end - start) / dayMs }, (_, i) =>
    civilDay(start + i * dayMs),
  );
  const boundaryAt = (ms: number) => axis.resolveBoundary(ms + offset);
  return {
    date,
    today,
    dates,
    zone,
    boundary,
    start: civilDay(start),
    end: civilDay(end),
    startInstant: boundaryAt(start),
    endInstant: boundaryAt(end),
    previous: civilDay(period === 'month' ? month(-1) : start - (end - start)),
    next: civilDay(period === 'month' ? month(1) : end),
    dayAt,
  };
}
type Window = ReturnType<typeof calendarWindow>;
const valueAt = (record: SemanticRecordDto, id: string) => {
  const v = record.values[id];
  return typeof v === 'string'
    ? v
    : v &&
        typeof v === 'object' &&
        'instant' in v &&
        typeof v.instant === 'string'
      ? v.instant
      : null;
};
export function calendarRecordDates(
  record: SemanticRecordDto,
  s: CalendarSource,
) {
  const from = s.kind === 'pair' ? s.start : s;
  const start = valueAt(record, from.fieldId);
  const end = s.kind === 'pair' ? valueAt(record, s.end.fieldId) : null;
  const allDay = from.granularity === 'date';
  const instant = (value: string) =>
    Date.parse(allDay ? value + 'T00:00:00Z' : value);
  const a = start === null ? NaN : instant(start);
  const b =
    end === null
      ? NaN
      : instant(end) +
        (s.kind === 'pair' && s.endConvention === 'inclusiveCivil' ? dayMs : 0);
  const missing = record.values[from.fieldId] == null;
  const invalid =
    !missing &&
    (!Number.isFinite(a) ||
      (s.kind === 'pair' && (!Number.isFinite(b) || b <= a)));

  return { allDay, start, end, a, b, missing, invalid };
}
export function calendarEntry(
  record: SemanticRecordDto,
  s: CalendarSource,
  w: Window,
) {
  const { allDay, start, end, a, b, missing, invalid } = calendarRecordDates(
    record,
    s,
  );
  const low = allDay ? Date.parse(w.start + 'T00:00:00Z') : w.startInstant;
  const high = allDay ? Date.parse(w.end + 'T00:00:00Z') : w.endInstant;
  const selected =
    !missing &&
    !invalid &&
    a < high &&
    (s.kind === 'pair' ? b > low : a >= low);
  const effective = selected ? Math.max(a, low) : 0;
  return {
    record,
    allDay,
    start,
    end,
    missing,
    invalid,
    selected,
    effective,
    day: selected ? (allDay ? civilDay(effective) : w.dayAt(effective)) : '',
    lastDay: selected
      ? s.kind === 'pair'
        ? allDay
          ? civilDay(b - 1)
          : w.dayAt(b - 1)
        : allDay
          ? civilDay(a)
          : w.dayAt(a)
      : '',
    before: selected && a < low,
    after: selected && b > high,
  };
}
export interface CalendarCoverage {
  revisionId: string;
  date: string;
  dates: string[];
  today: string;
  previous: string;
  next: string;
  zone: string;
  boundary: string;
  readInstant: string;
  nextPage: string | null;
  incompleteFrom: string | null;
  /** Present after a verified cursor. Undated selections have no day boundary. */
  continuation: { throughDay: string | null } | null;
  partial: boolean;
  restart: boolean;
}
