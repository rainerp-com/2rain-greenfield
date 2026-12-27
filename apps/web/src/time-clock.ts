/**
 * TIME-CLOCK slice 1: the page half of time entries on a record.
 *
 * Sentences live here, not in message-catalog.ts: ADR-0048 forbids
 * interpolated catalog sentences (BOOKING-SLOT-UI-1 decision). Every
 * sentence names the person the server resolved. Slice-1 sentences never
 * promise a correction by a lead (corrections are slice 2; A5).
 */

import type { CorrectedEntryView } from './time-correction.js';

export interface TimeClockOpenEntryView {
  readonly entryId: string;
  readonly revision: number;
  readonly entityId: string;
  readonly recordId: string;
  readonly blockId: string;
  /** CLOCK-FIX-1: the clock of the person's whole day, not of a job. */
  readonly day?: boolean;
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

/** LABOUR-COST-2: one pay-rate line, as the server sends it to a holder. */
export interface PayRateRowView {
  readonly lineId: string;
  readonly workerRecordId: string;
  readonly personName: string | null;
  readonly effectiveFrom: string;
  readonly rate: string;
  readonly currency: string;
  readonly addedBy: string;
  readonly state: 'inForce' | 'later' | 'earlier' | 'corrected';
}

/** The runtime's own-clock service as the page uses it (structural). */
export interface TimeClockPageGateway {
  myOpenEntries(view: never): Promise<TimeClockMineView>;
  /** The viewer's own latest entries, each as its record's Time list shows it. */
  myTime?(view: never): Promise<MyTimeView>;
  /** The record's pay rates; null when the viewer may not read them. */
  payRates?(
    view: never,
    input: { readonly entityId: string; readonly recordId: string },
  ): Promise<readonly PayRateRowView[] | null>;
  /** CLOCK-FIX-1: what was put right on one record; null when not to be seen. */
  corrections?(
    view: never,
    input: {
      readonly entityId: string;
      readonly recordId: string;
      readonly companyId: string | null;
    },
  ): Promise<{
    readonly zone: string | null;
    readonly corrected: readonly CorrectedEntryView[];
  } | null>;
  ownClockOut(
    view: never,
    input: {
      readonly entryId: string;
      readonly entryRevision: number;
      /** CLOCKS-1: the clock on a job ends with the day. */
      readonly jobToo?: boolean;
    },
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
  readonly revision?: number;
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
}

/** One row of My time: an entry of the viewer's own, and its record. */
export interface MyTimeRowView extends TimeEntryRowView {
  readonly entityId: string;
  readonly recordId: string;
  readonly companyId: string | null;
  readonly title: string | null;
}

export interface MyTimeView {
  readonly rows: readonly MyTimeRowView[];
  /** On an archived record the viewer could otherwise read. */
  readonly archived: number;
  readonly hidden: number;
  readonly more: boolean;
  /** CLOCK-FIX-1: the person's days, newest first; absent without any. */
  readonly days?: readonly MyDayView[];
}

/** One day of a person: its clock, and how much of it was on jobs. */
export interface MyDayView extends MyTimeRowView {
  /** Up to now while the day still runs. */
  readonly daySeconds: number;
  /** Null: not worked out, because not every entry of it is known here. */
  readonly jobSeconds: number | null;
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

/** CLOCK-FIX-1: why Clock in is not offered on this record now. */
export function clockStageSentence(words: {
  readonly typeLabel: string;
  /** The record whose line this is, when its stage decides; else null. */
  readonly recordLabel: string | null;
  readonly stage: string;
  readonly allowed: readonly string[];
}): string {
  const { typeLabel, recordLabel, stage, allowed } = words;
  const names =
    allowed.length > 1
      ? `${allowed.slice(0, -1).join(', ')} or ${allowed.at(-1)!}`
      : allowed[0]!;
  return `${recordLabel === null ? `This ${typeLabel}` : `The ${recordLabel} of this ${typeLabel}`} is ${stage}. People can clock in only while it is ${names}. Clocking out is always possible.`;
}

/** OPENED-FILLS-1: the clock of a record asks which open work it is for. */
export const clockWorkAsk = (typeLabel: string, workLabel: string): string =>
  `Time on this ${typeLabel} goes on its ${workLabel} while one is open. Which one do you work on? Open it to clock in there:`;

/** LOOSE-ENDS-271: why no clock starts where the work is over, and the way on. */
export function clockOverSentence(words: {
  readonly typeLabel: string;
  /** The record whose line this is, when its stage decides; else null. */
  readonly recordLabel: string | null;
  readonly stage: string;
  /** An action leads on from this stage: the record can be taken back. */
  readonly leadsOn: boolean;
}): string {
  const { typeLabel, recordLabel, stage, leadsOn } = words;
  const over = recordLabel ?? typeLabel;
  return `${recordLabel === null ? `This ${typeLabel}` : `The ${recordLabel} of this ${typeLabel}`} is ${stage}: the work on it is over, so no clock can start here. ${
    leadsOn
      ? `Take the ${over} back to a stage where work goes on first`
      : `No action leads on from ${stage}, so make a new ${over} for more work`
  }. Clocking out is always possible.`;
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
