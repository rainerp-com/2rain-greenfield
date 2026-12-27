/**
 * CLOCK-FIX-1: the page on which a person named for it corrects or removes one
 * time entry: what is recorded, what it becomes, and what follows, before the
 * yes. Pure words; `surface-composition.ts` renders them, and `time_apply`
 * decides under its locks.
 */
import {
  duration,
  wallDay,
  wallTime,
  type TimeEntryRowView,
} from './time-clock.js';

/** One entry that was put right, every version of it, oldest first. */
export interface CorrectedEntryView {
  readonly entryId: string;
  readonly removed: boolean;
  readonly personName: string;
  readonly revisions: readonly {
    readonly revision: number;
    readonly cause: 'clockIn' | 'clockOut' | 'correct' | 'add' | 'void';
    readonly startedAt: string;
    readonly endedAt: string | null;
    readonly seconds: number | null;
    readonly reason: string | null;
    readonly by: string;
    readonly at: string;
    readonly zone: string | null;
  }[];
}

/** "2026-12-24T08:02" of an instant in a zone, as a form field takes it. */
export const wallMinute = (instant: string, zone: string | null): string =>
  `${wallDay(instant, zone)}T${wallTime(instant, zone)}`;

/** The instant of a wall-clock minute in a zone; null when there is none. */
export function instantOf(typed: string, zone: string | null): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/u.test(typed)) return null;
  const wall = typed.slice(0, 16);
  const asked = Date.parse(`${wall}:00Z`);
  if (Number.isNaN(asked)) return null;
  let at = asked;
  for (let tries = 0; tries < 2; tries += 1)
    at +=
      asked - Date.parse(`${wallMinute(new Date(at).toISOString(), zone)}:00Z`);
  const found = new Date(at);
  return wallMinute(found.toISOString(), zone) === wall ? found : null;
}

export const timeSpanWords = (
  from: string,
  to: string | null,
  zone: string | null,
  seconds: number | null,
) =>
  `${wallDay(from, zone)} ${wallTime(from, zone)} to ${
    to === null
      ? 'still running'
      : `${wallDay(to, zone) === wallDay(from, zone) ? '' : `${wallDay(to, zone)} `}${wallTime(to, zone)}`
  }${seconds === null ? '' : ` (${duration(seconds)})`}`;

/** What happened to an entry, per version of it. */
export const TIME_VERSION_WORDS = {
  clockIn: 'Clocked in',
  clockOut: 'Clocked out',
  correct: 'Corrected',
  add: 'Added',
  void: 'Removed',
} as const;

export interface TimeCorrectionForm {
  readonly act: 'correct' | 'remove';
  readonly startedAt: string;
  readonly endedAt: string;
  readonly reason: string;
}

/** What a person typed, or the words that say what is wrong with it. */
export function readTimeCorrection(
  row: TimeEntryRowView,
  submission: Readonly<Record<string, string>>,
): { readonly form: TimeCorrectionForm; readonly problem: string | null } {
  const act = submission.act === 'remove' ? 'remove' : 'correct';
  const form = {
    act,
    startedAt: (submission.startedAt ?? '').slice(0, 16),
    endedAt: (submission.endedAt ?? '').slice(0, 16),
    reason: (submission.reason ?? '').trim(),
  } as const;
  const from = instantOf(form.startedAt, row.zone);
  const to = instantOf(form.endedAt, row.zone);
  const problem =
    act === 'correct' && (!from || !to)
      ? 'Fill in a From and a To that exist on that day.'
      : act === 'correct' && to! <= from!
        ? 'To has to be later than From.'
        : act === 'remove' && row.state === 'open'
          ? 'This clock is still running. Correct its times first, or let its person clock out.'
          : !form.reason
            ? 'Say why, in a few words.'
            : form.reason.length > 200
              ? 'Keep the reason within 200 characters.'
              : null;
  return { form, problem };
}

/** The record whose time is put right, as the person reads it. */
export interface CorrectedRecordWords {
  readonly typeLabel: string;
  /** The stage the record is in now, when it has one. */
  readonly stage: string | null;
  /** The time is billed only once it is approved: whether that can still
   * happen, or nobody can approve the record again; null: no approval. */
  readonly approval: 'again' | 'never' | null;
  /** It is a person's whole day, no hours of a job. */
  readonly day: boolean;
  /** CLOCKS-1: the day starts with the first clock on a job. */
  readonly withDay?: boolean;
}

/** What follows from putting time right, said before the yes. */
export const correctionNotes = (
  about: CorrectedRecordWords,
  act: 'correct' | 'remove' | 'add',
): readonly string[] => [
  ...(about.withDay && !about.day && act !== 'remove'
    ? [
        'It has to lie inside the day of that person. Where both clocks began or ended together, the day moves with it.',
      ]
    : []),
  ...(about.stage === null
    ? []
    : [`This ${about.typeLabel} is ${about.stage} now.`]),
  ...(about.day
    ? [
        `The day changes at once, also in My time.${act === 'add' ? '' : ' The entry as it was stays readable.'}`,
      ]
    : [
        `The hours and the labour cost of this ${about.typeLabel} change at once.${act === 'add' ? '' : ' The entry as it was stays readable.'}`,
        ...(about.approval === 'never' && act !== 'remove'
          ? [
              `This ${about.typeLabel} cannot be approved again, so no button bills the ${act === 'add' ? 'added' : 'corrected'} time, and nothing will remind you of it.`,
              act === 'add'
                ? 'Bill it by hand: type an invoice for its customer.'
                : 'Settle it by hand. Bill what an issued invoice does not hold yet: type an invoice for the customer. Credit what an issued invoice holds too much. A draft invoice that billed this time cannot be issued any more: bill all of it by hand.',
            ]
          : [
              act === 'add'
                ? 'An issued invoice does not change: the added time goes on the next bill.'
                : 'A draft invoice that billed this time cannot be issued until its billing button is pressed again. An issued invoice does not change: more time goes on the next bill, and less can be credited.',
              ...(about.approval === 'again' && act !== 'remove'
                ? [
                    `${act === 'add' ? 'Added' : 'Corrected'} time is billed only once it is approved again.`,
                  ]
                : []),
            ]),
      ]),
];

/** What the person reads before the yes. */
export function correctionWords(
  row: TimeEntryRowView,
  form: TimeCorrectionForm,
  about: CorrectedRecordWords,
): {
  readonly rows: readonly (readonly [string, string])[];
  readonly notes: readonly string[];
} {
  const was = timeSpanWords(row.startedAt, row.endedAt, row.zone, row.seconds);
  // The same minute keeps the recorded second, as the writer keeps it.
  const at = (typed: string, recorded: string | null) =>
    recorded && wallMinute(recorded, row.zone) === typed
      ? recorded
      : instantOf(typed, row.zone)!.toISOString();
  let now = 'Removed: it counts nowhere any more';
  if (form.act === 'correct') {
    const from = at(form.startedAt, row.startedAt);
    const to = at(form.endedAt, row.endedAt);
    now = timeSpanWords(
      from,
      to,
      row.zone,
      Math.round((Date.parse(to) - Date.parse(from)) / 1000),
    );
  }
  return {
    rows: [
      ['Who', row.personName],
      ['Recorded', was],
      ['Becomes', now],
      ['Reason', form.reason],
    ],
    notes: correctionNotes(about, form.act),
  };
}
