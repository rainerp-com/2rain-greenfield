/**
 * TIME-CLOCK slice 1: the page half of time entries on a record.
 *
 * Sentences live here, not in message-catalog.ts: ADR-0048 forbids
 * interpolated catalog sentences (BOOKING-SLOT-UI-1 decision). Every
 * sentence names the person the server resolved. Slice-1 sentences never
 * promise a correction by a lead (corrections are slice 2; A5).
 */

import {
  wallTime,
  type CorrectedEntryView,
  type TimeClockOpenEntryView,
  type TimeEntryRowView,
  hours,
} from '../../../packages/runtime/src/time-words.js';
export {
  duration,
  entityWords,
  hours,
  timeClockSentence,
  wallDay,
  wallTime,
  type TimeClockOpenEntryView,
  type TimeClockSentenceContext,
  type TimeEntryRowView,
} from '../../../packages/runtime/src/time-words.js';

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
      /** TIME-RULES-1: only the break ends; the clock runs on. */
      readonly breakOnly?: boolean;
    },
  ): Promise<{ readonly refused: string } | { readonly entryId: string }>;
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
