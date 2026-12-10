/**
 * SHIFTS slice 1: the page half of work schedules.
 *
 * Sentences live here, not in message-catalog.ts: ADR-0048 forbids
 * interpolated catalog sentences. The shift text is the writer's already
 * formatted columns (`ScheduleShiftRow.text` is in the worker's calendar
 * zone); the page has no clock and no time-zone rules. The markup is
 * SurfaceRuntime's (surface-composition.ts), which escapes every string.
 */
import type {
  ScheduleChangeRow,
  ScheduleReadRow,
  ScheduleReadView,
  ScheduleShiftRow,
} from '../../../packages/canonical-model/src/work-schedule.js';

export const SHIFTS_HEADING = 'Shifts';
export const MY_SHIFTS_QUERY = 'myShifts';

/** The signed-in person's own shifts, read on the server. */
export interface MyShiftsPageGateway {
  myShifts(view: never): Promise<unknown>;
}

export interface ShiftsSectionView {
  readonly label: string;
  /** Null: the read failed. */
  readonly shifts: ScheduleReadView | null;
}

/**
 * One plain sentence per refusal code (SHIFTS §10). Each names the worker
 * when it can; a refusal that meets another company's schedule never names
 * its pattern (A10). Unknown codes say what to do.
 */
export function scheduleSentence(
  code: string,
  context: {
    readonly name?: string | null;
    /** The other worker record of the same person, when the viewer can read it. */
    readonly other?: string | null;
  } = {},
): string {
  const who = context.name ?? 'This person';
  switch (code) {
    case 'schedule.overlapsExisting':
      return `${who} already has a schedule in that period. End it first (one that has not started is withdrawn), or start this one after it.`;
    case 'schedule.personHasSchedule':
      return context.other
        ? `${who} already has a schedule in that period as ${context.other}. One person has one schedule: end that one first.`
        : `${who} already has a schedule in that period on another record. One person has one schedule: end that one first.`;
    case 'schedule.patternRetired':
      return 'That pattern is no longer offered. Choose another pattern.';
    case 'schedule.cycleStartInvalid':
      return 'A weekly pattern starts on a Monday.';
    case 'schedule.dateRequired':
      return 'Enter a date, written 2027-01-04.';
    case 'schedule.dateInvalid':
      return 'That is not a date. Write it as 2027-01-04.';
    case 'schedule.timeInvalid':
      return 'That is not a time. Write it as 06:00.';
    case 'schedule.timesRequired':
      return 'An extra shift or changed hours needs a start and an end time.';
    case 'schedule.offHasNoTimes':
      return 'A day off has no times. Leave start and end empty.';
    case 'schedule.breakInvalid':
      return 'The unpaid break is whole minutes, shorter than the shift, at most 120.';
    case 'schedule.reasonRequired':
      return 'Say why, in a few words.';
    case 'schedule.noSchedule':
      return `${who} has no schedule on that day or after it that has not started.`;
    case 'schedule.alreadyEnded':
      return 'That schedule already ends on or before that day.';
    case 'schedule.noChangeThatDay':
      return 'There is no shift change on that day.';
    case 'schedule.calendarMissing':
      return 'This company has no business calendar. An owner sets one in Settings before shifts can be planned.';
    case 'schedule.recordArchived':
      return `${who} is archived. The shifts can be read, not changed.`;
    case 'schedule.humanOnly':
      return 'Only a person can plan shifts.';
    case 'schedule.notPermitted':
      return 'You cannot plan shifts for this person.';
    case 'schedule.inputRefused':
    case 'schedule.requestKeyConflict':
    case 'schedule.staleRelease':
    case 'schedule.stalePolicy':
      return 'This page is out of date. Reload it and try again.';
    default:
      return 'The shifts could not be saved. Try again.';
  }
}

/** Codes that return the person to "1 · Enter details" with the inputs kept. */
export const SCHEDULE_ENTRY_STEP_REFUSALS: ReadonlySet<string> = new Set([
  'schedule.overlapsExisting',
  'schedule.personHasSchedule',
  'schedule.patternRetired',
  'schedule.cycleStartInvalid',
  'schedule.dateRequired',
  'schedule.dateInvalid',
  'schedule.timeInvalid',
  'schedule.timesRequired',
  'schedule.offHasNoTimes',
  'schedule.breakInvalid',
  'schedule.reasonRequired',
  'schedule.noSchedule',
  'schedule.alreadyEnded',
  'schedule.noChangeThatDay',
]);

/** The other worker record a person-overlap refusal met (from the writer), else null. */
export function scheduleOtherRecord(error: unknown): {
  readonly entityId: string;
  readonly recordId: string;
  readonly companyId: string | null;
} | null {
  for (let e: unknown = error, depth = 0; e && depth < 4; depth++) {
    const other = (e as { scheduleOther?: unknown }).scheduleOther;
    if (
      typeof other === 'object' &&
      other !== null &&
      typeof (other as { entityId?: unknown }).entityId === 'string' &&
      typeof (other as { recordId?: unknown }).recordId === 'string'
    )
      return other as never;
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

/** The code of a schedule refusal in an error chain, else null. */
export function scheduleCode(error: unknown): string | null {
  for (let e: unknown = error, depth = 0; e && depth < 4; depth++) {
    const message = (e as { message?: unknown }).message;
    if (typeof message === 'string' && /^schedule\.[A-Za-z]+$/u.test(message))
      return message;
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

const KIND_WORDS: Record<ScheduleChangeRow['kind'], string> = {
  extra: 'Extra shift',
  off: 'Day off',
  replace: 'Changed hours',
};

export function scheduleLine(row: ScheduleReadRow): string {
  if (row.state === 'withdrawn')
    return `${row.patternLabel} from ${row.effectiveFrom}, withdrawn before it started`;
  const until = row.effectiveTo
    ? ` until ${dayBefore(row.effectiveTo)}`
    : ', no end date';
  return `${row.patternLabel} from ${row.effectiveFrom}${until}`;
}
/** The last day of an exclusive end date. */
export function dayBefore(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
export function changeLine(row: ScheduleChangeRow): string {
  const hours = row.start && row.end ? ` ${row.start}–${row.end}` : '';
  return `${row.civilDate} · ${KIND_WORDS[row.kind]}${hours} · ${row.reason}`;
}
export function shiftLine(row: ScheduleShiftRow): string {
  const marks = [
    row.label,
    row.source === 'extra'
      ? 'extra'
      : row.source === 'replace'
        ? 'changed'
        : null,
    row.unpaidBreakMinutes
      ? `${String(row.unpaidBreakMinutes)} min unpaid`
      : null,
  ].filter((part): part is string => !!part);
  return `${row.text}${marks.length ? ` · ${marks.join(' · ')}` : ''}`;
}

const declared = new WeakMap<object, boolean>();
/** Whether a pinned operation catalog declares a schedule block (cached per payload). */
export function declaresSchedules(payload: unknown): boolean {
  if (typeof payload !== 'object' || payload === null) return false;
  const known = declared.get(payload);
  if (known !== undefined) return known;
  const operations = (payload as { operations?: unknown }).operations;
  const found =
    Array.isArray(operations) &&
    operations.some(
      (op) =>
        typeof op === 'object' &&
        op !== null &&
        Object.hasOwn(op, 'workSchedule') &&
        (op as { lifecycle?: unknown }).lifecycle !== 'retired',
    );
  declared.set(payload, found);
  return found;
}

/** What My shifts reads: the person's link, and one view per record naming them. */
export interface MyShiftsRead {
  readonly linked: boolean;
  readonly people: readonly (ScheduleReadView & { sectionLabel?: string })[];
}
