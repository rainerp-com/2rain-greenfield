/**
 * CLOCK-FIX-1: the page on which a person named for it corrects or removes one
 * time entry: what is recorded, what it becomes, and what follows, before the
 * yes. Pure words and HTML; `time_apply` decides under its locks.
 */
import {
  duration,
  wallDay,
  wallTime,
  type TimeEntryRowView,
} from './time-clock.js';

const h = (value: unknown) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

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

const span = (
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

const CAUSES = {
  clockIn: 'Clocked in',
  clockOut: 'Clocked out',
  correct: 'Corrected',
  add: 'Added',
  void: 'Removed',
} as const;

/** What was put right on a record: every version stays readable. */
export function renderCorrections(
  corrected: readonly CorrectedEntryView[],
): string {
  if (!corrected.length) return '';
  const rows = corrected
    .flatMap((entry) =>
      entry.revisions.map((one, index) => {
        const what =
          one.cause === 'void'
            ? 'Removed; it counts nowhere any more'
            : span(one.startedAt, one.endedAt, one.zone, one.seconds);
        return `<tr data-time-version="${h(entry.entryId)}:${String(one.revision)}"><td>${index ? '' : h(entry.personName)}</td><td>${h(CAUSES[one.cause])}</td><td>${h(what)}</td><td>${h(one.by)}</td><td>${h(`${wallDay(one.at, one.zone)} ${wallTime(one.at, one.zone)}`)}</td><td>${h(one.reason ?? '')}</td></tr>`;
      }),
    )
    .join('');
  return `<details data-time-corrections><summary>${corrected.length === 1 ? '1 entry was corrected, added or removed' : `${String(corrected.length)} entries were corrected, added or removed`}</summary><table><thead><tr><th scope="col">Who</th><th scope="col">What happened</th><th scope="col">Time</th><th scope="col">By</th><th scope="col">When</th><th scope="col">Reason</th></tr></thead><tbody>${rows}</tbody></table></details>`;
}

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
  /** The time is billed only once it is approved. */
  readonly approved: boolean;
  /** It is a person's whole day, no hours of a job. */
  readonly day: boolean;
}

/** What follows from putting time right, said before the yes. */
export const correctionNotes = (
  about: CorrectedRecordWords,
  act: 'correct' | 'remove' | 'add',
): readonly string[] => [
  ...(about.stage === null
    ? []
    : [`This ${about.typeLabel} is ${about.stage} now.`]),
  ...(about.day
    ? [
        `The day changes at once, also in My time.${act === 'add' ? '' : ' The entry as it was stays readable.'}`,
      ]
    : [
        `The hours and the labour cost of this ${about.typeLabel} change at once.${act === 'add' ? '' : ' The entry as it was stays readable.'}`,
        act === 'add'
          ? 'An issued invoice does not change: the added time goes on the next bill.'
          : 'A draft invoice that billed this time cannot be issued until its billing button is pressed again. An issued invoice does not change: more time goes on the next bill, and less can be credited.',
        ...(about.approved && act !== 'remove'
          ? [
              `${act === 'add' ? 'Added' : 'Corrected'} time is billed only once it is approved again.`,
            ]
          : []),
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
  const was = span(row.startedAt, row.endedAt, row.zone, row.seconds);
  // The same minute keeps the recorded second, as the writer keeps it.
  const at = (typed: string, recorded: string | null) =>
    recorded && wallMinute(recorded, row.zone) === typed
      ? recorded
      : instantOf(typed, row.zone)!.toISOString();
  let now = 'Removed: it counts nowhere any more';
  if (form.act === 'correct') {
    const from = at(form.startedAt, row.startedAt);
    const to = at(form.endedAt, row.endedAt);
    now = span(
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

const hidden = (values: Readonly<Record<string, string>>) =>
  Object.entries(values)
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${h(name)}" value="${h(value)}">`,
    )
    .join('');

export function renderCorrectionForm(
  action: string,
  back: string,
  row: TimeEntryRowView,
  form: TimeCorrectionForm | null,
  problem: string | null,
): string {
  const typed = form ?? {
    act: 'correct',
    startedAt: wallMinute(row.startedAt, row.zone),
    endedAt: row.endedAt ? wallMinute(row.endedAt, row.zone) : '',
    reason: '',
  };
  const open = row.state === 'open';
  return `<section class="panel" data-correct-time><p>${h(row.personName)}: ${h(span(row.startedAt, row.endedAt, row.zone, row.seconds))}</p>${problem ? `<div role="alert"><p>${h(problem)}</p></div>` : ''}<form method="post" action="${h(action)}">${hidden({ stage: 'review', revision: String(row.revision) })}<label class="field">From<input type="datetime-local" step="60" name="startedAt" value="${h(typed.startedAt)}"></label><label class="field">To<input type="datetime-local" step="60" name="endedAt" value="${h(typed.endedAt)}"></label>${row.zone ? `<small class="form-hint">Times are in ${h(row.zone)}, the business calendar.</small>` : ''}<label class="field">Reason<input name="reason" maxlength="200" value="${h(typed.reason)}" required></label><button name="act" value="correct">Review correction</button>${open ? '' : ' <button class="secondary-action" name="act" value="remove">Review removal</button>'} <a href="${h(back)}">Leave it as it is</a></form></section>`;
}

export function renderCorrectionReview(
  action: string,
  row: TimeEntryRowView,
  form: TimeCorrectionForm,
  about: Parameters<typeof correctionWords>[2],
  key: string,
): string {
  const { rows, notes } = correctionWords(row, form, about);
  const values = { ...form, revision: String(row.revision) };
  return `<section class="panel" data-correct-time-review><dl>${rows.map(([name, value]) => `<dt>${h(name)}</dt><dd>${h(value)}</dd>`).join('')}</dl>${notes.map((note) => `<p>${h(note)}</p>`).join('')}<form method="post" action="${h(action)}">${hidden({ ...values, stage: 'confirm', key })}<button>${form.act === 'remove' ? 'Remove this time' : 'Correct this time'}</button></form><form method="post" action="${h(action)}">${hidden({ ...values, stage: 'edit' })}<button class="secondary-action">Edit</button></form></section>`;
}
