/**
 * PAUSE-RENT-1: the pages' part of time in which the booked one did not work:
 * the values its Tasks read, what a person reads before the yes, and what the
 * record says afterwards. The booking engine decides again at the yes; every
 * sentence names the facts the engine holds, never what was typed.
 */
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import type { BookingPauses } from '../../../packages/canonical-model/src/booking-binding-schema.js';
import {
  notChargedWords,
  timeLength,
} from '../../../packages/customization/src/pause-words.js';
import { PauseReason } from '../../../packages/canonical-model/src/service-evidence.js';
import { zoned } from '../../../packages/runtime/src/refusal-sentences.js';

type Action = SurfaceComposition['actions'][number];
type Time = BookingPauses['times'][number];

/** Until when it did not work: beside BOOKING-TIMES-1's stated time. */
export const UNTIL_AT = 'bookingUntil';
export const UNTIL_OFFSET = 'bookingUntilOffset';

export const openPause = (of: BookingPauses | undefined): Time | undefined =>
  of?.times.find((time) => time.end === null);
/** The entry that started last: the one the undo takes off. */
const lastPause = (of: BookingPauses | undefined) => of?.times.at(-1);

/** A pause value of a Task: null where there is nothing of the kind. */
export function pauseValue(
  of: BookingPauses | undefined,
  field:
    | 'pauseState'
    | 'pausedBookingId'
    | 'pausedRevision'
    | 'lastPauseId'
    | 'lastPauseRevision',
): string | number | null {
  switch (field) {
    case 'pauseState':
      return !of
        ? null
        : openPause(of)
          ? 'open'
          : of.state === 'returned'
            ? 'returned'
            : 'none';
    case 'pausedBookingId':
      return of?.bookingId ?? null;
    case 'pausedRevision':
      return of?.revision ?? null;
    case 'lastPauseId':
      return lastPause(of)?.id ?? null;
    case 'lastPauseRevision':
      return lastPause(of)?.revision ?? null;
  }
}

const place = (zone: string | null) => zone ?? 'UTC';
const reasonOf = (time: Time) =>
  PauseReason.catch('serviceInterrupted').parse(time.reason);
/** "2 days not charged: unit down (…)." for one record, in order. */
export function pauseNotice(
  of: BookingPauses,
  zone: string | null,
  now: number,
): string | null {
  const told = of.times.map((time) => ({
    spans: [
      [
        Date.parse(time.start),
        time.end === null
          ? Math.max(now, Date.parse(time.start))
          : Date.parse(time.end),
      ] as const,
    ],
    open: time.end === null,
    reason: reasonOf(time),
  }));
  if (!told.length) return null;
  return `${notChargedWords(told, place(zone))}${openPause(of) ? ' It goes on until “works again” is recorded, or until the return.' : ''}`;
}

/** Whether the entry of a pause fits what is recorded, before the engine is
 * asked: the sentence, and which of the two times it is about. */
export function pauseProblem(
  of: BookingPauses | undefined,
  from: string | null,
  until: string | null,
  zone: string | null,
  now: number,
): { readonly at: 'from' | 'until'; readonly sentence: string } | null {
  if (!of) return null;
  if (of.state === 'returned' && (!from || !until))
    return {
      at: from ? 'until' : 'from',
      sentence:
        'It came back already, so enter from when until when it did not work.',
    };
  const start = from ? Date.parse(from) : now;
  const end = until ? Date.parse(until) : Infinity;
  if (end <= start)
    return {
      at: 'until',
      sentence: from
        ? 'It has to work again after it stopped.'
        : 'Enter also since when it did not work.',
    };
  const met = of.times.find(
    (time) =>
      Date.parse(time.start) < end &&
      start < (time.end === null ? Infinity : Date.parse(time.end)),
  );
  return met
    ? {
        at: 'from',
        sentence: `It is marked as down already ${met.end === null ? `since ${zoned(met.start, zone)}` : `from ${zoned(met.start, zone)} to ${zoned(met.end, zone)}`}. Enter only the time that is missing, or take that entry off first.`,
      }
    : null;
}

/** What the person confirms, in words: the length and what it does. */
export function pauseReviewLines(
  operation: string | undefined,
  records: unknown,
  of: BookingPauses | undefined,
  stated: { readonly from: string | null; readonly until: string | null },
  zone: string | null,
  now: number,
): readonly string[] {
  if (!of) return [];
  const length = (from: number, to: number) =>
    timeLength([[from, to]], place(zone));
  const billed =
    'An invoice that is issued already does not change; the next one is smaller, or a credit is owed.';
  if (operation === 'pause') {
    const start = stated.from ? Date.parse(stated.from) : now;
    return [
      stated.until
        ? `${length(start, Date.parse(stated.until))} not charged: unit down.`
        : 'It is not charged from then on, until “works again” is recorded or it comes back.',
      billed,
    ];
  }
  if (operation === 'resume') {
    const open = openPause(of);
    return open
      ? [
          `Down since ${zoned(open.start, zone)}: ${length(
            Date.parse(open.start),
            stated.from ? Date.parse(stated.from) : now,
          )} not charged. Time from then on is charged.`,
        ]
      : [];
  }
  if (operation === 'correctActuals' && records === 'pauses') {
    const last = lastPause(of);
    return last
      ? [
          `Taken off: ${last.end === null ? `down since ${zoned(last.start, zone)}` : `down from ${zoned(last.start, zone)} to ${zoned(last.end, zone)}`}. That time is charged like any other.`,
          'An invoice that is issued already does not change; the next one is larger by it.',
        ]
      : [];
  }
  return [];
}

/** The answer an exchange asks for while the one that leaves is down. */
export const END_PAUSE = 'bookingEndPause';
export const END_PAUSE_CHOICES = [
  ['yes', 'The other one works: charge the time from the exchange on'],
  ['no', 'It does not work yet: go on without charging'],
] as const;

/** What an exchange or a return does to down time, before the yes. */
export function pauseMoveLines(
  operation: 'swap' | 'return',
  of: BookingPauses | undefined,
  at: string | null,
  endPause: boolean,
  zone: string | null,
  now: number,
): readonly string[] {
  const open = openPause(of);
  if (operation === 'swap')
    return open
      ? [
          `Marked as down since ${zoned(open.start, zone)}. ${
            endPause
              ? 'That ends with the exchange: time is charged from then on.'
              : 'It stays so: time is not charged until “works again” is recorded or the return.'
          }`,
        ]
      : [];
  if (!of?.times.length) return [];
  const back = at ? Date.parse(at) : now;
  const told = of.times.map((time) => ({
    spans: [
      [
        Date.parse(time.start),
        Math.max(
          Date.parse(time.start),
          time.end === null ? back : Date.parse(time.end),
        ),
      ] as const,
    ],
    open: false,
    reason: reasonOf(time),
  }));
  return [
    `${notChargedWords(told, place(zone))}${open ? ' It was never marked as working again; this return ends it. If it worked sooner, record “works again” first.' : ''}`,
  ];
}

/** Whether a Task records when something did not work, by its first step. */
export const isPauseTask = (action: Action): boolean =>
  action.steps[0]?.bindings.some(
    (b) => b.value.source === 'booking' && b.value.field === 'pausedBookingId',
  ) ?? false;
