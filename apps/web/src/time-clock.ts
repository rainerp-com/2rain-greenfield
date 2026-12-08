/**
 * TIME-CLOCK slice 1: the page half of time entries on a record.
 *
 * Sentences live here, not in message-catalog.ts: ADR-0048 forbids
 * interpolated catalog sentences (BOOKING-SLOT-UI-1 decision). Every
 * sentence names the person the server resolved. Slice-1 sentences never
 * promise a correction by a lead (corrections are slice 2; A5).
 */
import { escapeHtml } from './html.js';

export interface TimeClockOpenEntryView {
  readonly entryId: string;
  readonly revision: number;
  readonly entityId: string;
  readonly recordId: string;
  readonly blockId: string;
  readonly startedAt: string;
  readonly zone: string | null;
  readonly stale: boolean;
  readonly title: string | null;
}

export interface TimeClockMineView {
  readonly name: string | null;
  readonly flagOpenAfterHours: number | null;
  readonly entries: readonly TimeClockOpenEntryView[];
}

/** The runtime's own-clock service as the page uses it (structural). */
export interface TimeClockPageGateway {
  myOpenEntries(view: never): Promise<TimeClockMineView>;
  ownClockOut(
    view: never,
    input: { readonly entryId: string; readonly entryRevision: number },
  ): Promise<{ readonly refused: string } | { readonly entryId: string }>;
}

/** "Repair order" from `ns:entity.custom_repair_order` (Customize-built types). */
export function entityWords(entityId: string): string {
  const local = (entityId.split(':entity.')[1] ?? entityId).replace(
    /^custom_/u,
    '',
  );
  const words = local.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export interface TimeEntryRowView {
  readonly entryId: string;
  readonly state: 'open' | 'closed';
  readonly personName: string;
  readonly workDay: string;
  readonly zone: string | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly seconds: number | null;
  readonly marks: readonly string[];
}

/** "08:02" in the zone that dated the entry (UTC when none is known). */
export function wallTime(instant: string, zone: string | null): string {
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: zone ?? 'UTC',
  }).format(new Date(instant));
}

/** The calendar day of an instant in a zone, as YYYY-MM-DD. */
function wallDay(instant: string, zone: string | null): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: zone ?? 'UTC',
  }).format(new Date(instant));
}

/** Hours from whole seconds, rounded once to two decimals ("3.97 h"). */
export function hours(seconds: number): string {
  // Integer arithmetic on hundredths, half to even, so 0.125 h never drifts.
  const scaled = seconds * 100;
  const whole = Math.floor(scaled / 3600);
  const rest = scaled - whole * 3600;
  const rounded =
    rest * 2 > 3600 || (rest * 2 === 3600 && whole % 2 === 1)
      ? whole + 1
      : whole;
  return `${String(Math.floor(rounded / 100))}.${String(rounded % 100).padStart(2, '0')} h`;
}

/** "12 h 45 min" from whole seconds. */
export function duration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${String(h)} h ${String(m)} min` : `${String(m)} min`;
}

export interface TimeClockSentenceContext {
  /** The person the server resolved for this request. */
  readonly name: string | null;
  /** The record type's label, for "This Repair order …". */
  readonly typeLabel?: string;
  /** The viewer's open entry here, when the page knows it. */
  readonly here?: TimeClockOpenEntryView | null;
  /** The viewer's open entry elsewhere, when the page knows it. */
  readonly elsewhere?: TimeClockOpenEntryView | null;
  /** The elsewhere record's words when it cannot be read ("a Repair order"). */
  readonly elsewhereFallback?: string;
}

/** One plain sentence per refusal code; unknown codes say what to do. */
export function timeClockSentence(
  code: string,
  context: TimeClockSentenceContext,
): string {
  const name = context.name ?? 'You';
  const type = context.typeLabel ?? 'record';
  switch (code) {
    case 'worker.notLinked':
      return `${context.name ? `${context.name}'s` : 'Your'} sign-in is not linked to a worker. Ask an owner to link it on the Staff page.`;
    case 'timeClock.alreadyClockedIn': {
      const other = context.elsewhere;
      const where =
        other?.title ?? context.elsewhereFallback ?? 'another record';
      return other
        ? `${name} is clocked in to ${where} since ${wallTime(other.startedAt, other.zone)}. Clock out there first.`
        : `${name} is clocked in to ${where}. Clock out there first.`;
    }
    case 'timeClock.alreadyHere':
      return context.here
        ? `${name} is already clocked in here since ${wallTime(context.here.startedAt, context.here.zone)}.`
        : `${name} is already clocked in here.`;
    case 'timeClock.alreadyClockedOut':
      return `${name} already clocked out of this entry.`;
    case 'timeClock.entryChanged':
      return 'This entry was changed. Check it and try again.';
    case 'timeClock.notThisRecord':
      return 'That entry belongs to another record. Clock out there.';
    case 'timeClock.notYourEntry':
      return 'That entry is someone else’s. Only they can clock out of it.';
    case 'timeClock.recordArchived':
      return `This ${type} is archived. Time cannot be added.`;
    case 'timeClock.humanOnly':
      return 'Only a person can clock in or out.';
    case 'timeClock.rulesUndeclared':
      return 'Time rules are missing. Add them in Customize.';
    case 'timeClock.rulesUnsupported':
      return 'These time rules are not available yet.';
    case 'timeClock.calendarUndeclared':
      return 'This company has no business calendar. An owner sets one in Settings before time can be recorded.';
    case 'timeClock.inputRefused':
    case 'timeClock.requestKeyConflict':
    case 'timeClock.staleRelease':
    case 'timeClock.stalePolicy':
      return 'This page is out of date. Reload it and try again.';
    default:
      return 'Time could not be recorded. Try again.';
  }
}

/** The result sentence of a clock operation, from the writer's result. */
export function timeClockResultSentence(
  result: {
    readonly personName: string | null;
    readonly state: string;
    readonly startedAt: string;
    readonly endedAt: string | null;
    readonly seconds: number | null;
  },
  zone: string | null,
  recordTitle?: string | null,
): string {
  const who = result.personName ?? 'You';
  if (result.state === 'open')
    return `${who} clocked in at ${wallTime(result.startedAt, zone)}${recordTitle ? ` on ${recordTitle}` : ''}.`;
  return `${who} clocked out at ${wallTime(result.endedAt ?? result.startedAt, zone)} (${hours(result.seconds ?? 0)}).`;
}

/**
 * The app-shell indicator (§6.4): the viewer's own open clocks with a Clock
 * out button each. It never shows another person's entry; a record the
 * viewer can no longer read is named only by its type.
 */
export function renderTimeClockIndicator(
  mine: TimeClockMineView | null,
  typeLabel: (entityId: string) => string,
  now: Date,
): string {
  if (!mine || mine.entries.length === 0) return '';
  const rows = mine.entries
    .map((entry) => {
      const where = entry.title ?? `a ${typeLabel(entry.entityId)}`;
      const open = Math.max(
        0,
        Math.floor((now.getTime() - Date.parse(entry.startedAt)) / 1000),
      );
      const words = entry.stale
        ? `Clocked in for ${duration(open)}. Forgot to clock out?`
        : `Clocked in · ${where} · since ${wallTime(entry.startedAt, entry.zone)}`;
      return `<li data-time-clock-entry="${escapeHtml(entry.entryId)}"><span>${escapeHtml(words)}</span><form method="post" action="/?timeClock=clockOut"><input type="hidden" name="entryId" value="${escapeHtml(entry.entryId)}"><input type="hidden" name="entryRevision" value="${String(entry.revision)}"><button type="submit">Clock out</button></form></li>`;
    })
    .join('');
  const heading =
    mine.entries.length > 1
      ? `<p>Clocked in to ${String(mine.entries.length)} records</p>`
      : '';
  return `<section class="time-clock-indicator" data-time-clock-indicator role="status" aria-label="Your clock">${heading}<ul>${rows}</ul></section>`;
}

/** The record page's Time list (§6.3), rendered from the read's rows. */
export function renderTimeEntries(
  label: string,
  rows: readonly TimeEntryRowView[] | null,
): string {
  if (rows === null)
    return `<section class="panel time-entries" data-time-entries><h2>${escapeHtml(label)}</h2><p>Time could not be read. Try again.</p></section>`;
  const body = rows
    .map((row) => {
      const from = wallTime(row.startedAt, row.zone);
      const to = row.endedAt
        ? `${wallTime(row.endedAt, row.zone)}${wallDay(row.endedAt, row.zone) !== wallDay(row.startedAt, row.zone) ? ' +1 day' : ''}`
        : '';
      const status = row.state === 'open' ? `Open since ${from}` : 'Closed';
      return `<tr data-time-entry="${escapeHtml(row.entryId)}"><td>${escapeHtml(row.personName)}</td><td>${escapeHtml(row.workDay)}</td><td>${escapeHtml(from)}</td><td>${escapeHtml(to)}</td><td>${row.seconds === null ? '' : escapeHtml(hours(row.seconds))}</td><td>${escapeHtml(status)}</td><td>${escapeHtml(row.marks.join(' · '))}</td></tr>`;
    })
    .join('');
  return `<section class="panel time-entries" data-time-entries><h2>${escapeHtml(label)}</h2>${
    rows.length === 0
      ? '<p>No time recorded yet.</p>'
      : `<table><thead><tr><th scope="col">Who</th><th scope="col">Day</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Hours</th><th scope="col">Status</th><th scope="col">Marks</th></tr></thead><tbody>${body}</tbody></table>`
  }</section>`;
}
