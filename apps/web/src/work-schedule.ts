/**
 * SHIFTS slice 1: the page half of work schedules.
 *
 * Sentences live here, not in message-catalog.ts: ADR-0048 forbids
 * interpolated catalog sentences. The shift text is the writer's already
 * formatted columns (`ScheduleShiftRow.text` is in the worker's calendar
 * zone); the page has no clock and no time-zone rules. Every string is
 * escaped by the renderer.
 */
import type {
  ScheduleChangeRow,
  ScheduleReadRow,
  ScheduleReadView,
  ScheduleShiftRow,
} from '../../../packages/canonical-model/src/work-schedule.js';

export const SHIFTS_HEADING = 'Shifts';
export const MY_SHIFTS_QUERY = 'myShifts';

const escape = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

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
  context: { readonly name?: string | null } = {},
): string {
  const who = context.name ?? 'This person';
  switch (code) {
    case 'schedule.overlapsExisting':
      return `${who} already has a schedule in that period. End it first or start this one after it.`;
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
      return `${who} has no schedule on that day.`;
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

function scheduleLine(row: ScheduleReadRow): string {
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
function changeLine(row: ScheduleChangeRow): string {
  const hours = row.start && row.end ? ` ${row.start}–${row.end}` : '';
  return `${row.civilDate} · ${KIND_WORDS[row.kind]}${hours} · ${row.reason}`;
}
function shiftLine(row: ScheduleShiftRow): string {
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

function shiftsBody(view: ScheduleReadView): string {
  const schedules = view.schedules.length
    ? `<ul class="shifts-schedules">${view.schedules.map((s) => `<li>${escape(scheduleLine(s))}</li>`).join('')}</ul>`
    : '<p>No schedule yet.</p>';
  const coming = view.shifts.length
    ? `<h3>Next two weeks</h3><ul class="shifts-days">${view.shifts.map((s) => `<li>${escape(shiftLine(s))}</li>`).join('')}</ul>`
    : '<p>No shifts in the next two weeks.</p>';
  const changes = view.changes.length
    ? `<h3>Shift changes</h3><ul class="shifts-changes">${view.changes.map((c) => `<li>${escape(changeLine(c))}</li>`).join('')}</ul>`
    : '';
  return schedules + coming + changes;
}

/** The record page's Shifts list, rendered from the read's figure. */
export function renderShifts(section: ShiftsSectionView): string {
  const label = escape(section.label);
  if (section.shifts === null)
    return `<section class="panel shifts" data-shifts><h2>${label}</h2><p>The shifts could not be read. Try again.</p></section>`;
  return `<section class="panel shifts" data-shifts><h2>${label}</h2>${shiftsBody(section.shifts)}</section>`;
}

interface MyShiftsRead {
  readonly linked: boolean;
  readonly people: readonly (ScheduleReadView & { sectionLabel?: string })[];
}

/** My shifts: the signed-in person's own coming shifts. */
export function renderMyShifts(read: MyShiftsRead | null): string {
  const heading = '<h1>My shifts</h1>';
  if (read === null)
    return `<section class="panel my-shifts" data-my-shifts>${heading}<p>Your shifts could not be read. Try again.</p></section>`;
  if (!read.linked)
    return `<section class="panel my-shifts" data-my-shifts>${heading}<p>Your sign-in is not linked to a worker, so no shifts are shown. Ask an owner to link it on the Staff page.</p></section>`;
  if (!read.people.length)
    return `<section class="panel my-shifts" data-my-shifts>${heading}<p>No schedule names you yet.</p></section>`;
  return `<section class="panel my-shifts" data-my-shifts>${heading}${read.people.map((p) => shiftsBody(p)).join('')}</section>`;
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

/**
 * My shifts in the page shell: a "My shifts" link in the top bar when the
 * release declares shifts, and on `?myShifts=1` the person's own shifts at
 * the top of the page. One read, only on that page.
 */
export async function withMyShifts<
  Page extends { readonly html: string; readonly statusCode: number },
>(
  page: Page,
  url: URL,
  gateway: MyShiftsPageGateway,
  run: (
    read: (view: {
      readonly projections: {
        readonly operation: { readonly payload: unknown };
      };
    }) => Promise<string>,
  ) => Promise<string>,
): Promise<Page> {
  const marker = '<header class="topbar" data-time-clock>';
  const at = page.html.indexOf(marker);
  const end = at < 0 ? -1 : page.html.indexOf('</header>', at);
  if (page.statusCode !== 200 || end < 0) return page;
  const wanted = url.searchParams.get(MY_SHIFTS_QUERY) === '1';
  let link = '';
  let panel = '';
  try {
    const out = await run(async (view) => {
      if (!declaresSchedules(view.projections.operation.payload)) return '';
      const linkHtml = `<a class="my-shifts-link" href="/?${MY_SHIFTS_QUERY}=1">My shifts</a>`;
      if (!wanted) return linkHtml;
      let read: MyShiftsRead | null = null;
      try {
        read = (await gateway.myShifts(view as never)) as MyShiftsRead;
      } catch {
        read = null;
      }
      return linkHtml + '\u0000' + renderMyShifts(read);
    });
    const parts = out.split('\u0000');
    link = parts[0] ?? '';
    panel = parts[1] ?? '';
  } catch {
    return page;
  }
  if (!link) return page;
  let html = page.html.slice(0, end) + link + page.html.slice(end);
  if (panel) {
    const main = html.indexOf('<main id="surface-content" tabindex="-1">');
    if (main >= 0) {
      const open = main + '<main id="surface-content" tabindex="-1">'.length;
      html = html.slice(0, open) + panel + html.slice(open);
    }
  }
  return { ...page, html };
}
