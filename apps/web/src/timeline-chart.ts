/**
 * SCREENS-UPGRADE-1: how a timeline is drawn, and how a bar's dates change.
 *
 * Every position is a percentage in SVG, so the drawing needs no script and no
 * inline style. A drag only opens the record's own Edit form with the dates
 * filled in; the person saves there, under the rights and rules of that form.
 */
import type {
  SurfaceTimeline,
  TimelineSource,
} from '@north-star/canonical-model';
import { CivilCalendar } from '../../../packages/canonical-model/src/civil-calendar.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { TimelinePage } from '../../../packages/runtime/src/timeline-read.js';
import { escapeHtml as h } from './html.js';

export type IntervalSource = Extract<
  TimelineSource,
  { kind: 'relatedInterval' }
>;
type IntervalEntry = Extract<
  TimelinePage['rows'][number]['entries'][number],
  { kind: 'interval' }
>;
const DAY = 86_400_000;
const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/u;
const utc = (date: string) => Date.parse(date + 'T00:00:00Z');
const civil = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayText = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  weekday: 'short',
});
/** `Mon, Nov 4` for a stored date; the text itself when it is not one. */
export const dayWords = (date: string) =>
  CIVIL_DATE.test(date) && !Number.isNaN(utc(date))
    ? dayText.format(utc(date))
    : date;
const percent = (value: number) => String(Math.round(value * 1000) / 1000);

export interface TimelineScale {
  readonly days: readonly string[];
  /** Percent of the window, held inside it. */
  readonly at: (instant: number) => number;
  readonly boundary: (date: string) => number;
  readonly start: number;
  readonly end: number;
}
export function timelineScale(page: TimelinePage): TimelineScale {
  const start = Date.parse(page.start),
    end = Date.parse(page.end);
  const calendar = new CivilCalendar(page.zone);
  const offset = Date.parse('1970-01-01T' + page.boundary + 'Z');
  const days: string[] = [];
  for (let at = utc(page.date); at < utc(page.nextDate); at += DAY)
    days.push(civil(at));
  return {
    days,
    start,
    end,
    boundary: (date) => calendar.resolveBoundary(utc(date) + offset),
    at: (instant) =>
      Math.max(0, Math.min(100, (100 * (instant - start)) / (end - start))),
  };
}

/** Day lines, shaded weekends and the time now, behind one row. */
export function timelineGrid(scale: TimelineScale, now: number): string {
  const marks = scale.days.map((date, index) => {
    const from = scale.at(scale.boundary(date));
    const next = scale.days[index + 1];
    const to = next ? scale.at(scale.boundary(next)) : 100;
    const weekend = [0, 6].includes(new Date(utc(date)).getUTCDay());
    return (
      (weekend && scale.days.length > 1
        ? `<rect class="gantt-weekend" x="${percent(from)}%" width="${percent(to - from)}%" height="100%"/>`
        : '') +
      (index
        ? `<line x1="${percent(from)}%" x2="${percent(from)}%" y1="0" y2="100%"/>`
        : '')
    );
  });
  const today =
    now > scale.start && now < scale.end
      ? `<line class="gantt-now" x1="${percent(scale.at(now))}%" x2="${percent(scale.at(now))}%" y1="0" y2="100%"/>`
      : '';
  return `<svg class="gantt-grid" aria-hidden="true" width="100%" height="100%">${marks.join('')}${today}</svg>`;
}

/** The days above the rows; one or two days show hours instead. */
export function timelineAxis(
  scale: TimelineScale,
  zone: string,
  now: number,
): string {
  const text = (x: number, y: number, words: string, cls = '') =>
    `<text${cls ? ` class="${cls}"` : ''} x="${percent(x)}%" y="${String(y)}">${h(words)}</text>`;
  const month = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'UTC',
    month: 'short',
    year: 'numeric',
  });
  const weekday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'UTC',
    weekday: scale.days.length > 14 ? 'narrow' : 'short',
  });
  const hour = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const marks: string[] = [];
  if (scale.days.length <= 2) {
    const step = scale.days.length === 1 ? 3 : 6;
    for (let at = scale.start; at < scale.end; at += step * 3_600_000)
      marks.push(text(scale.at(at), 32, hour.format(at), 'gantt-hour'));
    for (const date of scale.days)
      marks.push(
        text(scale.at(scale.boundary(date)), 13, dayWords(date), 'gantt-month'),
      );
  } else
    scale.days.forEach((date, index) => {
      const from = scale.at(scale.boundary(date));
      const next = scale.days[index + 1];
      const middle = (from + (next ? scale.at(scale.boundary(next)) : 100)) / 2;
      // A month named one day before the next would print over it.
      const crowded =
        index === 0 && scale.days.slice(1, 4).some((d) => d.endsWith('-01'));
      if ((index === 0 && !crowded) || (index > 0 && date.endsWith('-01')))
        marks.push(text(from, 12, month.format(utc(date)), 'gantt-month'));
      const today =
        now >= scale.boundary(date) &&
        (next ? now < scale.boundary(next) : now < scale.end);
      const cls = today ? 'gantt-day gantt-today' : 'gantt-day';
      marks.push(text(middle, 26, weekday.format(utc(date)), cls));
      marks.push(text(middle, 40, String(Number(date.slice(8))), cls));
    });
  return `<div class="timeline-axis"><span></span><svg aria-hidden="true" width="100%" height="44">${marks.join('')}</svg></div>`;
}

export interface TimelineBar {
  readonly entry: IntervalEntry;
  readonly label: string;
  readonly from: number;
  readonly to: number;
}
/** A bar's start and end, a civil finish counted to the end of its day. */
export function barSpan(
  scale: TimelineScale,
  source: IntervalSource,
  entry: IntervalEntry,
): { from: number; to: number } {
  if (!entry.allDay)
    return { from: Date.parse(entry.start), to: Date.parse(entry.end) };
  const last =
    source.interval.endConvention === 'inclusiveCivil'
      ? civil(utc(entry.end) + DAY)
      : entry.end;
  return { from: scale.boundary(entry.start), to: scale.boundary(last) };
}
/** 0 to 100, or null where nothing was entered. */
export function percentDone(
  source: IntervalSource,
  facts: Readonly<Record<string, string | null>>,
): number | null {
  const value = source.progress ? facts[source.progress.fieldId] : null;
  const read = value ? Number(value) : NaN;
  return Number.isFinite(read) ? Math.max(0, Math.min(100, read)) : null;
}
/**
 * What is wrong with a bar, in words: it starts before the work it waits for
 * is finished, or it shares its row's time with another.
 */
export function barWarnings(
  source: IntervalSource,
  bar: TimelineBar,
  row: readonly TimelineBar[],
): string[] {
  const words: string[] = [];
  const { after } = bar.entry;
  if (after && after !== 'hidden' && !after.archived && after.end) {
    const early =
      bar.entry.allDay && source.interval.endConvention === 'inclusiveCivil'
        ? bar.entry.start <= after.end
        : bar.entry.allDay
          ? bar.entry.start < after.end
          : Date.parse(bar.entry.start) < Date.parse(after.end);
    if (early) words.push(`Starts before ${after.label} finishes`);
  }
  if (source.overlap) {
    const others = row.filter(
      (o) => o !== bar && o.from < bar.to && bar.from < o.to,
    );
    if (others.length)
      words.push(
        `Overlaps ${others
          .slice(0, 2)
          .map((o) => o.label)
          .join(
            ' and ',
          )}${others.length > 2 ? ` and ${String(others.length - 2)} more` : ''}`,
      );
  }
  return words;
}

/** The bar itself: its name inside where it fits, else beside it. */
export function drawBar(
  scale: TimelineScale,
  bar: TimelineBar,
  done: number | null,
  warned: boolean,
  movable: boolean,
): string {
  const left = scale.at(bar.from);
  const width = Math.max(0.4, scale.at(bar.to) - left);
  const words = bar.label + (done === null ? '' : ` · ${percent(done)} %`);
  const inside = width >= Math.min(60, words.length * 0.9 + 2);
  const tone = warned ? 'late' : done === 100 ? 'done' : 'plan';
  const beside = inside
    ? ''
    : left + width < 70
      ? `<text class="gantt-beside" x="${percent(left + width)}%" dx="16" y="18">${h(words)}</text>`
      : `<text class="gantt-beside" x="${percent(left)}%" dx="-16" y="18" text-anchor="end">${h(words)}</text>`;
  return (
    `<svg class="gantt-track" aria-hidden="true" width="100%" height="28">` +
    `<svg class="gantt-bar" data-tone="${tone}" x="${percent(left)}%" y="1" width="${percent(width)}%" height="26">` +
    `<rect class="gantt-fill" width="100%" height="100%" rx="5"/>` +
    (done
      ? `<rect class="gantt-done" width="${percent(done)}%" height="100%" rx="5"/>`
      : '') +
    (inside ? `<text x="10" y="17">${h(words)}</text>` : '') +
    (movable
      ? `<rect class="gantt-edge" data-edge="start" width="8" height="100%"/><rect class="gantt-edge gantt-edge-end" data-edge="end" x="100%" width="8" height="100%"/>`
      : '') +
    `</svg>${beside}</svg>`
  );
}

/**
 * Room as wide as the days before a bar, so its words start under it. It
 * gives way where the words would run past the end of the row.
 */
export const barIndent = (scale: TimelineScale, bar: TimelineBar): string =>
  `<svg aria-hidden="true" width="${percent(Math.max(0, scale.at(bar.from)))}%" height="1"></svg>`;

/** The query parameters a bar's new dates travel in to the Edit form. */
export const MOVE_TIMELINE = 'timeline';
const MOVE_EDGE = 'move',
  MOVE_DAYS = 'by',
  MOVE_FROM = 'shown';
export const moveParameters = (surfaceId: string, shown: string) =>
  '&' +
  new URLSearchParams({
    [MOVE_TIMELINE]: surfaceId,
    [MOVE_FROM]: shown,
  }).toString();

export interface ProposedDates {
  readonly values: Readonly<Record<string, string>>;
  readonly words: string;
  readonly timeline: string;
  readonly shown: string | null;
}
/**
 * What the Edit form opened from a bar starts with. The change is counted in
 * days from the dates the record has now, never from what the page showed, and
 * only the timeline's own two date fields can be filled this way.
 */
export function proposedDates(
  timeline: { surfaceId: string; calendarResourceRows?: SurfaceTimeline },
  record: SemanticRecordDto,
  params: URLSearchParams,
  labelOf: (fieldId: string) => string,
): ProposedDates | null {
  const body = timeline.calendarResourceRows?.body;
  const source = body?.sources[0];
  if (
    !body ||
    source?.kind !== 'relatedInterval' ||
    source.interval.start.granularity !== 'date' ||
    body.entityId !== record.entityId
  )
    return null;
  const shown = params.get(MOVE_FROM);
  const answer = (words: string, values: Record<string, string> = {}) => ({
    values,
    words,
    timeline: timeline.surfaceId,
    shown: shown && CIVIL_DATE.test(shown) ? shown : null,
  });
  const edge = params.get(MOVE_EDGE);
  const by = params.get(MOVE_DAYS) ?? '';
  if (!edge) return answer('Change the dates and save.');
  if (
    !['both', 'start', 'end'].includes(edge) ||
    !/^-?\d{1,3}$/u.test(by) ||
    Number(by) === 0
  )
    return null;
  const fields = {
    start: source.interval.start.fieldId,
    end: source.interval.end.fieldId,
  };
  const start = record.values[fields.start],
    end = record.values[fields.end];
  if (
    typeof start !== 'string' ||
    typeof end !== 'string' ||
    !CIVIL_DATE.test(start) ||
    !CIVIL_DATE.test(end)
  )
    return answer('The dates changed since. Enter them here.');
  const shift = (date: string) => civil(utc(date) + Number(by) * DAY);
  const next = {
    start: edge === 'end' ? start : shift(start),
    end: edge === 'start' ? end : shift(end),
  };
  if (
    source.interval.endConvention === 'inclusiveCivil'
      ? next.end < next.start
      : next.end <= next.start
  )
    return answer(
      'That would finish before it starts, so the dates are unchanged.',
    );
  const said = (['start', 'end'] as const)
    .filter((k) => next[k] !== { start, end }[k])
    .map(
      (k) =>
        `${labelOf(fields[k])} goes from ${dayWords({ start, end }[k])} to ${dayWords(next[k])}`,
    );
  return answer(said.join('; ') + '. Nothing is saved until you save.', {
    [fields.start]: next.start,
    [fields.end]: next.end,
  });
}
