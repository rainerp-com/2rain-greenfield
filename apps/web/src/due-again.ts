import {
  toTell,
  type DueAnswer,
  type DueGap,
  type DueRequest,
  type DueRow,
  type DueStatus,
} from '../../../packages/canonical-model/src/due-again.js';

/**
 * SERVICE-DUE-1: what is due again: the page's address and every word it and
 * a record's own Due part say. The markup is in the component registry.
 */
export const DUE_PARAMETER = 'due';

export interface DuePageGateway {
  read(view: never, request: DueRequest): Promise<DueAnswer>;
}
export type DueList = Extract<DueAnswer, { kind: 'due' }>;

export const DUE_SHOWS = {
  now: {
    label: 'Overdue, due soon or not known',
    statuses: ['overdue', 'soon', 'unknown'],
  },
  overdue: { label: 'Overdue', statuses: ['overdue'] },
  soon: { label: 'Due soon', statuses: ['soon'] },
  all: {
    label: 'Everything',
    statuses: ['overdue', 'soon', 'unknown', 'later'],
  },
} as const satisfies Record<
  string,
  { readonly label: string; readonly statuses: readonly DueStatus[] }
>;
export type DueShow = keyof typeof DUE_SHOWS;

export interface DueAsk {
  readonly company: string | null;
  /** One record type; every type when absent. */
  readonly type: string | null;
  readonly show: DueShow;
}

/** The page's own address; each value may be given once. */
export function readDueAsk(url: URL): DueAsk | null {
  if (
    [DUE_PARAMETER, 'company', 'show', 'type'].some(
      (name) => url.searchParams.getAll(name).length > 1,
    )
  )
    return null;
  const show = url.searchParams.get('show')?.trim() || 'now';
  if (!Object.hasOwn(DUE_SHOWS, show)) return null;
  return {
    company: url.searchParams.get('company')?.trim() || null,
    type: url.searchParams.get('type')?.trim() || null,
    show: show as DueShow,
  };
}

export function dueHref(ask: Partial<DueAsk>): string {
  const query = new URLSearchParams({ [DUE_PARAMETER]: '' });
  if (ask.company) query.set('company', ask.company);
  if (ask.type) query.set('type', ask.type);
  if (ask.show && ask.show !== 'now') query.set('show', ask.show);
  return '/?' + query.toString();
}

export const DUE_REFUSALS: Record<Exclude<DueAnswer['kind'], 'due'>, string> = {
  undeclared:
    'Nothing is due again yet. In Customize, choose Due again on a record type.',
  unavailable:
    'This page is not available to you for this company. It needs your access to every list it is worked out from: what is due, the records that do it, and the readings.',
  narrow:
    'Working this out took too long, so nothing is shown. Open one record to see what is due on it.',
  failed:
    'What is due could not be worked out just now. Try again; if it keeps happening, ask for help.',
};

/** Where to look: a finished record, or the field on the record itself. */
const higher = (row: DueRow): string => {
  const {
    title = null,
    field = null,
    value = null,
    day = null,
  } = row.gapAt ?? {};
  const figure =
    value === null
      ? ''
      : ` (${[value, day === null ? null : `on ${day}`].filter(Boolean).join(' ')})`;
  return title === null
    ? `“${field ?? 'The reading'}” of this record${figure} is higher than a later reading, so the use since then is not known. Correct it there.`
    : `The reading of “${title}”${figure}, the last one that was finished, is higher than a later reading, so the use since then is not known. Correct it there.`;
};
/** A first figure that is itself a drop, and how to tell the reading it is. */
const startLower = (row: DueRow): string => {
  const { field, value, day, after, tell } = row.gapAt ?? {};
  const way =
    tell && day && value ? toTell(tell, day, value) : 'correct it there';
  return `“${field ?? 'The first figure'}” of this record (${value ?? ''} on ${on(row)}) is lower than the reading before it, of ${after ?? 'an earlier day'}, so the use since then is not known. ${way.charAt(0).toUpperCase()}${way.slice(1)}${tell ? ', or correct the wrong figure' : ''}.`;
};
const on = (row: DueRow) => row.gapAt?.day ?? 'that day';

const GAPS: Record<DueGap, string | ((row: DueRow) => string)> = {
  neverDone: 'No day it was last done, so it cannot be said when it is due.',
  noInterval: 'No interval is filled in, so it cannot be said when it is due.',
  noReading: 'No reading yet, so the use is not known.',
  noReadingWhenDone:
    'No reading from when it was last done, so the use since then is not known.',
  readingHigher: higher,
  newMeterHigher: (row) =>
    `The first reading of the new meter on ${on(row)} is higher than a later one of that meter, so the use is not known. Correct it there.`,
  newMeterThatDay: (row) =>
    `The meter was changed on ${on(row)}, the day it was last done, so it cannot be told which meter that reading is from. Give one of them another day.`,
  lowerUnexplained: (row) =>
    `${row.gapAt?.title == null ? `A reading of ${on(row)}` : `The reading of “${row.gapAt.title}” on ${on(row)}`} is lower than the one before it and does not say why, so the use since it was last done is not known. Say there ${row.gapAt?.newMeter ? 'that the meter is new, or ' : ''}why it is lower, or correct the wrong reading.`,
  startLower,
  startToCome: (row) =>
    `“${row.gapAt?.field ?? 'The day it was last done'}” of this record is ${on(row)}, which is still to come, so it cannot be said when it is due. Correct it there.`,
  doubtfulDay: (row) =>
    `The readings of ${on(row)} cannot be put in order, so the use is not known. Give one of them another day.`,
};

export const DUE_STATUS: Record<DueStatus, string> = {
  overdue: 'Overdue',
  soon: 'Due soon',
  later: 'Not due yet',
  unknown: 'Not known',
};

const days = (n: number) => `${String(n)} ${n === 1 ? 'day' : 'days'}`;

const gapWords = (row: DueRow): readonly string[] => {
  if (!row.gap) return [];
  const words = GAPS[row.gap];
  return [typeof words === 'string' ? words : words(row)];
};

/** One row in words; a part that cannot be told is said, never left out. */
export function dueWords(row: DueRow): {
  readonly status: string;
  readonly next: string;
  readonly last: string;
  readonly notes: readonly string[];
} {
  const next: string[] = [];
  if (row.dueOn !== null)
    next.push(
      row.daysLeft === null
        ? row.dueOn
        : row.daysLeft < 0
          ? `${row.dueOn}, ${days(-row.daysLeft)} ago`
          : row.daysLeft === 0
            ? `${row.dueOn}, today`
            : `${row.dueOn}, in ${days(row.daysLeft)}`,
    );
  const { use } = row;
  if (use?.dueAt != null && use.left !== null) {
    const over = use.left.startsWith('-');
    next.push(
      `at ${use.dueAt} ${use.meter}, ${over ? `${use.left.slice(1)} over` : /^0(?:\.0+)?$/u.test(use.left) ? 'reached' : `${use.left} left`}`,
    );
  }
  return {
    status: DUE_STATUS[row.status],
    next: next.join(' or '),
    last: row.lastDay ?? '',
    notes: [
      ...gapWords(row),
      ...(row.newMeterTwice
        ? [
            `A new meter is said on ${row.newMeterTwice.first} and again on ${row.newMeterTwice.again}. If the meter was changed only once, take the mark off the later one.`,
          ]
        : []),
      ...row.badIntervals.map(
        ({ field, value }) =>
          `“${field}” is ${value}: nothing can be due again after that, so that part is not known. Correct it on the record.`,
      ),
      ...(row.notCounted
        ? [
            `“${row.notCounted.title || 'One'}” is finished but not counted: ${row.notCounted.day === null ? 'it has no day' : `its day, ${row.notCounted.day}, is in the future`}.${row.notCounted.more > 0 ? ` ${String(row.notCounted.more)} more are not counted either.` : ''} Correct the day there.`,
          ]
        : []),
      ...(use && use.reading !== null && use.readingDay !== null
        ? [
            `${use.meter}: ${use.reading} on ${use.readingDay}${use.used === null ? '' : `, ${use.used} since it was last done`}.`,
          ]
        : []),
    ],
  };
}

/** The company's day a booking ends on; an end at midnight is the day before. */
export function bookingEndDay(end: string, zone: string | null): string | null {
  const instant = Date.parse(end);
  if (Number.isNaN(instant) || !zone) return null;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(instant - 1));
}
