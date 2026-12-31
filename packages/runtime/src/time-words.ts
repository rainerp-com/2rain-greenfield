/**
 * The words and times of clocked time (TIME-CLOCK, CLOCK-FIX-1), for the pages
 * and for the engine that puts time right (BUTTON-ACTS-1): one text for both.
 *
 * Sentences live here, not in message-catalog.ts: ADR-0048 forbids
 * interpolated catalog sentences (BOOKING-SLOT-UI-1 decision). Every sentence
 * names the person the server resolved.
 */
import { compiledStateField } from '../../canonical-model/src/cancel-effects.js';
import {
  breakSecondsOf,
  clockAsksOf,
  type ClockBreakRule,
  LATE_ASK,
  OVER_ASK,
} from '../../canonical-model/src/clock-asks.js';
import { approvableAgain } from '../../canonical-model/src/clock-stages.js';
import { dayStartOf } from '../../canonical-model/src/clock-starts.js';
import { endedAs } from '../../canonical-model/src/record-fact.js';
import { TIME_ENTRIES_READ_BINDING } from '../../canonical-model/src/time-clock.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import { parsePinnedOperationCatalog } from './semantic-operation-gateway.js';
import type { SemanticRecordDto } from './semantic-query-gateway.js';

export interface TimeClockOpenEntryView {
  readonly entryId: string;
  readonly revision: number;
  readonly entityId: string;
  readonly recordId: string;
  readonly blockId: string;
  /** CLOCK-FIX-1: the clock of the person's whole day, not of a job. */
  readonly day?: boolean;
  readonly startedAt: string;
  /** TIME-RULES-1: what is still to be filled in on it, by what was asked. */
  readonly owed?: readonly string[];
  readonly companyId?: string | null;
  /** TIME-RULES-1: since when this person is on a break. */
  readonly onBreakSince?: string;
  readonly zone: string | null;
  readonly stale: boolean;
  readonly title: string | null;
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
  readonly revision?: number;
  readonly principalId?: string;
  readonly state: 'open' | 'closed';
  readonly personName: string;
  readonly workDay: string;
  readonly zone: string | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly seconds: number | null;
  /** What the person typed at clock out (plain text); null when nothing. */
  readonly note: string | null;
  readonly marks: readonly string[];
  /** TIME-RULES-1: how much of it was a break; not in `seconds`. */
  readonly breakSeconds?: number;
  readonly breaks?: readonly { readonly from: number; readonly to?: number }[];
  readonly onBreakSince?: string;
  /** The break rule it was first ended under; a correction goes by it. */
  readonly breakRule?: ClockBreakRule;
  /** Somebody who may correct time counted its break again. */
  readonly breakBack?: boolean;
  /** What was answered, and what is still to be filled in, by what was asked. */
  readonly said?: Readonly<Record<string, string>>;
  readonly owed?: readonly string[];
  readonly approved?: { readonly by: string; readonly at: string };
}

/** What a page says of time reads only the operations of its release. */
export const designOf = (view: RequestRuntimeView) => ({
  operations: parsePinnedOperationCatalog(view.projections.operation.payload),
});
const askOf = (design: unknown, entityId: string, about: string) =>
  clockAsksOf(design, entityId)?.atEnd?.find((one) => one.fieldId === about);
/** What was asked, in the company's words. */
export function askedWords(
  design: unknown,
  entityId: string,
  about: string,
): string {
  const asks = clockAsksOf(design, entityId);
  return about === LATE_ASK
    ? (asks?.late?.words ?? 'Started later')
    : about === OVER_ASK
      ? (asks?.over?.words ?? 'More hours than planned')
      : (askOf(design, entityId, about)?.label ??
        entityWords(about.replace(':field.', ':entity.')));
}
/** An answer as a person reads it. */
export const answerWords = (
  design: unknown,
  entityId: string,
  about: string,
  value: string,
): string =>
  askOf(design, entityId, about)?.options?.find(({ id }) => id === value)
    ?.label ?? value;
/** The kind of a question asked at the end, and its choices. */
export const askKind = (design: unknown, entityId: string, about: string) => {
  const ask = askOf(design, entityId, about);
  return { kind: ask?.kind ?? ('text' as const), options: ask?.options ?? [] };
};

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
export function wallDay(instant: string, zone: string | null): string {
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
  /** CLOCK-FIX-1: why no clock starts here, when the page can say it. */
  readonly stageStop?: string | null;
  /** LABOUR-COST-2: the refused operation is Add a pay rate. */
  readonly payRate?: boolean;
  /** TIME-RULES-1: what is asked before this clock ends, in its words. */
  readonly asked?: readonly string[];
  /** Who approved the hours, and when. */
  readonly approved?:
    | {
        readonly by: string;
        readonly at: string;
        readonly zone?: string | null;
      }
    | undefined;
  /** COST-RATE-1: the rate that is there and would be equally close. */
  readonly tied?:
    | {
        readonly from: string;
        readonly words: string;
        /** Whether a rate of this type can say more than either of the two. */
        readonly closer: boolean;
      }
    | undefined;
  /** TIME-RULES-1: whose approved hours of which days are in the way. */
  readonly inWay?:
    | { readonly name: string; readonly from: string; readonly to: string }
    | undefined;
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
      if (other?.day)
        return `The day of ${name} runs since ${wallTime(other.startedAt, other.zone)}, on ${where}. End it there first.`;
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
    // CLOCK-FIX-1: recorded time put right.
    case 'worker.notLinkedAt':
      return 'That person had no sign-in linked to them at that time, so no time can be added for then. The link is made on the Staff page.';
    case 'timeClock.reasonRequired':
      return 'Say why, in at most 200 characters.';
    case 'timeClock.statedTimeInvalid':
      return 'Fill in a day and a time that exist, From and To.';
    case 'timeClock.statedTimeTwice':
      return 'That hour comes twice that night, because the clocks change. Choose a time before or after it.';
    case 'timeClock.statedTimeBackwards':
      return 'To has to be later than From.';
    case 'timeClock.statedTimeAhead':
      return 'That time is still to come. Only time that has passed can be recorded.';
    case 'timeClock.overlapsOtherEntry':
      return 'That would overlap other time of the same person, clocked here or on another record. Look at their time of that day first.';
    case 'timeClock.booksClosed':
      return 'The books of that month are closed, so its time and its cost stay as they are. A clock still running there is stopped by its own person.';
    case 'timeClock.nothingChanged':
      return 'Nothing would change: the entry has these times already.';
    case 'timeClock.entryRemoved':
      return 'That entry was removed already.';
    case 'timeClock.stillRunning':
      return 'That clock is still running. Correct its times, or let its person clock out.';
    case 'timeClock.stageNotAllowed':
      return (
        context.stageStop ??
        `People cannot clock in on this ${type} at the stage it is in now.`
      );
    case 'timeClock.workOpen':
      return (
        context.stageStop ??
        `Work that belongs to this ${type} is still open, and time goes on that. Clock in on the one you work on. If this page names none, you may not see them: ask whoever manages roles.`
      );
    case 'timeClock.recordOver':
      return (
        context.stageStop ??
        `The work on this ${type} is over, so no clock can start on it. Clocking out is always possible.`
      );
    // CLOCKS-1: the day beside the clock on a job.
    case 'timeClock.jobRunning':
      return `${name} still ${context.name ? 'has' : 'have'} a clock running on a job, so the day was not ended. Clock out there first, or press End the day at the top of the page: it asks, and ends both with your yes.`;
    case 'timeClock.dayLeftOpen':
      return `The day of ${name} still runs from before, longer than this business allows. Forgotten? End it at the top of the page first, then clock in. Somebody who may correct time puts its end right.`;
    case 'timeClock.dayStarted':
      return `The day of ${name} was started already. Reload the page.`;
    case 'timeClock.workUnnamed':
      return 'Say in a few words what you do, then clock in.';
    case 'timeClock.outsideDay':
      return 'That time lies outside the day of that person. Correct their day first, then this entry.';
    case 'timeClock.dayNotYours':
      return 'The day of that person begins or ends with this entry, so it would move too, and you may not correct days. Ask somebody who may correct both.';
    case 'timeClock.dayHasJobs':
      return 'That person has time on a job that would then lie outside the day. Correct that entry first.';
    // TIME-RULES-1: what the company asks of clocked time.
    case 'timeClock.toFillIn':
      return `The clock of ${name} runs on. Before it ends, fill in${context.asked?.length ? `: ${context.asked.join(', ')}` : ' what this record asks'}.`;
    case 'timeClock.photoMissing':
      return `The clock of ${name} runs on. Before it ends, add a picture to this record${context.asked?.length ? ` under ${context.asked.join(' and ')}` : ''}.`;
    case 'timeClock.jobToFillIn':
      return `${name} still ${context.name ? 'has' : 'have'} a clock running on a job that asks something before it ends. Clock out on that job first; both clocks run on.`;
    case 'timeClock.onBreak':
      return `${name} ${context.name ? 'is' : 'are'} on a break already.`;
    case 'timeClock.notOnBreak':
      return `${name} ${context.name ? 'is' : 'are'} on no break.`;
    case 'timeClock.noBreaks':
      return `People do not start a break themselves on this ${type}.`;
    case 'timeClock.noBreakTaken':
      return 'No break is taken off this time.';
    case 'timeClock.nothingToFillIn':
      return 'Nothing is to be filled in here any more.';
    case 'timeClock.fillEmpty':
      return 'Nothing was filled in. Answer one of the questions; a picture has to stand on the record first.';
    case 'timeClock.hoursApproved':
      return context.approved
        ? `${context.approved.by} approved the hours of that period on ${wallDay(context.approved.at, context.approved.zone ?? null)} at ${wallTime(context.approved.at, context.approved.zone ?? null)}, so no hour in it is added, changed or removed. Whoever may correct time can take the approval back, with a reason.`
        : 'The hours of that period are approved, so no hour in it is added, changed or removed. Whoever may correct time can take the approval back, with a reason.';
    case 'timeClock.alreadyApproved':
      return context.inWay
        ? `The hours of ${context.inWay.name} from ${context.inWay.from} to ${context.inWay.to} are approved already. Take that approval back first.`
        : 'Hours of one of these people are approved for some of these days already. Take that approval back first.';
    case 'timeClock.notYourHours':
      return 'You see only your own records here, so you do not approve hours of others.';
    case 'timeClock.approvalGone':
      return 'That approval was taken back already.';
    case 'timeClock.clockRuns':
      return 'One of these people still has a clock of this period running. It has to end first.';
    case 'timeClock.periodRuns':
      return 'That period is not over yet. Hours are approved once it is.';
    case 'timeClock.hoursChanged':
      return 'The hours changed since you looked. Read them again; nothing was approved.';
    case 'timeClock.noApproval':
      return `Hours on this ${type} are not approved for a period. Choose that in Customize first.`;
    case 'timeClock.humanOnly':
      return context.payRate
        ? 'Only a person can add a pay rate.'
        : 'Only a person can clock in or out.';
    // LABOUR-COST-2: the accepted form, never the typed value.
    case 'timeClock.rateDateRefused':
      return 'The pay rate was not added: the from date must be a real date written YYYY-MM-DD, for example 2031-05-01.';
    case 'timeClock.rateAmountRefused':
      return 'The pay rate was not added: the rate per hour must be a plain number with up to 4 decimals and no currency sign or comma, for example 42.50.';
    case 'timeClock.rateCurrencyUnknown':
      return 'The pay rate was not added: the currency is not one this system keeps books in. Use its three capital letters, for example CAD.';
    case 'timeClock.ratePersonUnknown':
      return 'The pay rate was not added: that person is no longer there. Choose the person again.';
    case 'timeClock.rateAboutUnknown':
      return 'The pay rate was not added: something it is for is no longer there, is not offered here, or is not written as its field takes it (a number like 2.5, a day like 2031-05-01). Open this again and choose or type it anew.';
    case 'timeClock.rateAboutUnread':
      return 'The pay rate was not added: it would be for something of a linked record, and you may not read records of that kind. Ask somebody who may.';
    case 'timeClock.rateTied':
      return `The pay rate was not added: ${context.tied ? `it would be as close as the rate from ${context.tied.from} for ${context.tied.words}` : 'it would be as close as another rate that is there'}. An hour that is both would have two rates. ${context.tied?.closer === false ? 'No rate can name both here: say in Customize, under Pay rates, what else a rate may name, or name another thing.' : 'First add a rate that names both, from the same day or before: it counts for such an hour, and then this one can be added.'} A rate that is there cannot be taken off; a closer one takes its place.`;
    case 'timeClock.rateRefused':
      return 'The pay rate was not added. Fill in the person, from date, rate per hour and currency, then try again.';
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
      return context.payRate
        ? 'The pay rate was not added. Try again.'
        : 'Time could not be recorded. Try again.';
  }
}

/** One entry that was put right, every version of it, oldest first. */
export interface CorrectedEntryView {
  readonly entryId: string;
  readonly removed: boolean;
  readonly personName: string;
  readonly revisions: readonly {
    readonly revision: number;
    readonly cause: keyof typeof TIME_VERSION_WORDS;
    readonly breakSeconds?: number;
    readonly breakBack?: boolean;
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
  breakStart: 'Break began',
  breakEnd: 'Break ended',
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
  /** TIME-RULES-1: the break rule of now, for a clock that still runs. A time
   * that has ended goes by the rule it was first ended under. */
  ruleNow: ClockBreakRule | null = null,
): {
  readonly was: string;
  readonly now: string;
  readonly notes: readonly string[];
} {
  const was = timeSpanWords(row.startedAt, row.endedAt, row.zone, row.seconds);
  // The same minute keeps the recorded second, as the writer keeps it.
  const at = (typed: string, recorded: string | null) =>
    recorded && wallMinute(recorded, row.zone) === typed
      ? recorded
      : instantOf(typed, row.zone)!.toISOString();
  let now = 'Removed: it counts nowhere any more';
  const lost: string[] = [];
  if (form.act === 'correct') {
    const from = at(form.startedAt, row.startedAt);
    const to = at(form.endedAt, row.endedAt);
    const [begins, ends] = [from, to].map((at) =>
      Math.round(Date.parse(at) / 1000),
    ) as [number, number];
    const seconds = ends - begins;
    const pressed = (row.breaks ?? []).map((one) => ({
      ...one,
      to: one.to ?? null,
    }));
    const off = row.breakBack
      ? 0
      : breakSecondsOf(
          row.state === 'open' ? ruleNow : row.breakRule,
          pressed,
          begins,
          ends,
        );
    // A break lies inside its time: what the new times leave out is gone.
    const pressedLeft = breakSecondsOf(null, pressed, begins, ends);
    const outside = pressed.reduce(
      (sum, one) => sum + Math.max(0, (one.to ?? ends) - one.from),
      -pressedLeft,
    );
    if (outside > 0 && !row.breakBack)
      lost.push(
        `The break this person took lies outside the new times, ${pressedLeft ? 'in part' : 'all of it'}: ${duration(outside)} of it is no longer taken off.${off ? '' : ' No break is left on this time.'}`,
      );
    now = timeSpanWords(from, to, row.zone, seconds - off);
    if (off) now += `, without a break of ${duration(off)}`;
  }
  return { was, now, notes: [...lost, ...correctionNotes(about, form.act)] };
}
/** CLOCK-FIX-1: the Correct time operation of a record type, or undefined. */
export const correctTimeOperation = (
  view: RequestRuntimeView,
  entityId: string,
) =>
  parsePinnedOperationCatalog(view.projections.operation.payload).find(
    (op) =>
      op.lifecycle === 'active' &&
      'timeClock' in op &&
      op.timeClock?.operation === 'correct' &&
      op.timeClock.entityId === entityId,
  );
/** CLOCK-FIX-1: the record whose time is put right, in words: its stage, that
 * it is over, and whether its time waits for an approval. */
export function correctedRecordWords(
  view: RequestRuntimeView,
  entityId: string,
  values: SemanticRecordDto['values'],
): CorrectedRecordWords {
  const payload = view.projections.operation.payload;
  const operation = correctTimeOperation(view, entityId);
  const field = compiledStateField(payload, entityId);
  const presented = (
    view.projections.surface.payload as {
      readonly surfaces?: readonly {
        readonly fields?: readonly {
          readonly fieldId: string;
          readonly kind: string;
          readonly options?: readonly {
            readonly optionId: string;
            readonly label: string;
          }[];
        }[];
      }[];
    }
  ).surfaces
    ?.flatMap((surface) => surface.fields ?? [])
    .findLast(({ fieldId }) => fieldId === field);
  const label =
    field && presented?.kind === 'enumFieldType'
      ? presented.options?.find((option) => option.optionId === values[field])
          ?.label
      : undefined;
  const ended = endedAs(parsePinnedOperationCatalog(payload), entityId, values);
  const { documentGenerations = [] } = view.projections.surface.payload as {
    readonly documentGenerations?: readonly {
      readonly sourceEntityId: string;
      readonly target: {
        readonly lines?: {
          readonly kind?: string;
          readonly approvedStateIds?: readonly string[];
        };
      };
    }[];
  };
  const stage = field && values[field];
  /** The stages at which each button that bills time counts it as approved. */
  const approvals = documentGenerations.flatMap(({ sourceEntityId, target }) =>
    sourceEntityId === entityId &&
    target.lines?.kind === 'time' &&
    target.lines.approvedStateIds?.length
      ? [target.lines.approvedStateIds]
      : [],
  );
  return {
    typeLabel: entityWords(entityId),
    stage: label
      ? `${label}${ended && ended !== label.toLowerCase() ? `, so it is ${ended}` : ''}`
      : null,
    day:
      operation !== undefined &&
      'timeClock' in operation &&
      operation.timeClock?.operation === 'correct' &&
      operation.timeClock.day === true,
    withDay:
      dayStartOf({
        operations: parsePinnedOperationCatalog(
          view.projections.operation.payload,
        ),
      }) !== undefined,
    approval: !approvals.length
      ? null
      : approvals.some((approved) =>
            approvableAgain(
              parsePinnedOperationCatalog(payload),
              entityId,
              typeof stage === 'string' ? stage : null,
              approved,
            ),
          )
        ? 'again'
        : 'never',
  };
}
/** The record type's Time list read, when its type declares a time block. */
export function timeEntriesQuery(view: RequestRuntimeView, entityId: string) {
  const queries = (
    view.projections.query.payload as {
      queries?: readonly {
        queryId: string;
        sourceEntityId: string;
        label?: string;
        lifecycle?: string;
        readModel?: { binding: string; resultFields: Record<string, string> };
        legalEntityScope?: {
          cardinality: string;
          operand: { parameterId: string };
        };
      }[];
    }
  ).queries;
  return queries?.find(
    (query) =>
      query.lifecycle !== 'retired' &&
      query.sourceEntityId === entityId &&
      query.readModel?.binding === TIME_ENTRIES_READ_BINDING,
  );
}
