/**
 * PAUSE-RENT-1: the pages' part of time that is not charged while a booked
 * record is out: it did not work, or its charge was stopped before the return.
 * Here are the values its Tasks read, what a person reads before the yes, and
 * what the record says afterwards. The booking engine decides again at the
 * yes; every sentence names the facts the engine holds, by the engine's own
 * clock, never what was typed.
 */
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import type { BookingPauses } from '../../../packages/canonical-model/src/booking-binding-schema.js';
import {
  notChargedWords,
  stopsOf,
  timeLength,
  toldOnce,
  type NotCharged,
} from '../../../packages/customization/src/pause-words.js';
import { PauseReason } from '../../../packages/canonical-model/src/service-evidence.js';
import { zoned } from '../../../packages/runtime/src/refusal-sentences.js';

type Action = SurfaceComposition['actions'][number];
type Time = BookingPauses['times'][number];
type Pauses = BookingPauses | undefined;

/** Until when it did not work: beside BOOKING-TIMES-1's stated time. */
export const UNTIL_AT = 'bookingUntil';
export const UNTIL_OFFSET = 'bookingUntilOffset';
/** The answer an exchange asks for while the one that leaves is down. */
export const END_PAUSE = 'bookingEndPause';
export const END_PAUSE_CHOICES = [
  ['yes', 'The other one works: charge the time from the exchange on'],
  ['no', 'It does not work yet: go on without charging'],
] as const;

const isStop = (time: Time) => time.reason === 'operatorRequested';
const isCollected = (time: Time) => time.reason === 'collected';
const downs = (of: Pauses) =>
  of?.times.filter((time) => !isStop(time) && !isCollected(time)) ?? [];
const engineNow = (of: BookingPauses) => Date.parse(of.now);
/** Marked as down, and not as working again. */
export const openPause = (of: Pauses): Time | undefined =>
  downs(of).find((time) => time.end === null);
/** The stop that stands now, or is planned. */
const openStop = (of: Pauses) =>
  of?.times.find((time) => isStop(time) && time.end === null);
const begun = (of: BookingPauses, time: Time) =>
  Date.parse(time.start) <= engineNow(of);
/**
 * RENT-STOPS-1: the stop and the collection that stand, also once it is back: a
 * stop after which the charge went on again ended before the return.
 */
export function momentsOf(of: Pauses): {
  readonly stop: Time | undefined;
  readonly collected: Time | undefined;
  /** The one that came last in the order: what is taken back first. */
  readonly last: Time | undefined;
} {
  const stands = (is: (time: Time) => boolean) =>
    of?.times.findLast(
      (time) =>
        is(time) &&
        (time.end === null ||
          (of.back !== undefined && time.end === of.back)),
    );
  const [stop, collected] = [stands(isStop), stands(isCollected)];
  return { stop, collected, last: collected ?? stop };
}

/** A pause value of a Task: null where there is nothing of the kind. */
export function pauseValue(
  of: Pauses,
  field:
    | 'pauseState'
    | 'pausedBookingId'
    | 'pausedRevision'
    | 'lastPauseId'
    | 'lastPauseRevision'
    | 'stopState'
    | 'collectedState'
    | 'stopId'
    | 'stopRevision'
    | 'collectedId'
    | 'collectedRevision'
    | 'momentId'
    | 'momentRevision'
    | 'stopEntry'
    | 'collectedEntry',
): string | number | null {
  // The entry that started last: the one the undo takes off.
  const last = downs(of).at(-1);
  switch (field) {
    case 'pauseState':
      return !of
        ? null
        : openPause(of)
          ? 'open'
          : of.state === 'returned'
            ? 'returned'
            : 'none';
    case 'stopState': {
      const stop = openStop(of);
      return !of
        ? null
        : of.state === 'returned'
          ? 'returned'
          : !stop
            ? 'none'
            : begun(of, stop)
              ? 'stopped'
              : 'planned';
    }
    case 'collectedState':
      return !of
        ? null
        : of.state === 'returned'
          ? 'returned'
          : momentsOf(of).collected
            ? 'collected'
            : 'out';
    case 'stopId':
      return momentsOf(of).stop?.id ?? null;
    case 'stopRevision':
      return momentsOf(of).stop?.revision ?? null;
    case 'collectedId':
      return momentsOf(of).collected?.id ?? null;
    case 'collectedRevision':
      return momentsOf(of).collected?.revision ?? null;
    case 'momentId':
      return momentsOf(of).last?.id ?? null;
    case 'stopEntry':
    case 'collectedEntry': {
      const { stop, collected } = momentsOf(of);
      return (field === 'stopEntry' ? stop : collected)
        ? 'stands'
        : of?.back !== undefined
          ? 'missing'
          : null;
    }
    case 'momentRevision':
      return momentsOf(of).last?.revision ?? null;
    case 'pausedBookingId':
      return of?.bookingId ?? null;
    case 'pausedRevision':
      return of?.revision ?? null;
    case 'lastPauseId':
      return last?.id ?? null;
    case 'lastPauseRevision':
      return last?.revision ?? null;
  }
}

const place = (zone: string | null) => zone ?? 'UTC';
/** The times as the invoice tells them, those that go on ending at `now`; a
 * stop that has not begun is no time yet. */
function told(of: BookingPauses, now: number, ends = false) {
  const facts = of.times.map((time): NotCharged => ({
    start: time.start,
    end: time.end,
    reason: PauseReason.catch('serviceInterrupted').parse(time.reason),
  }));
  const stops = stopsOf(facts);
  return facts.flatMap((fact) => {
    const start = Date.parse(fact.start);
    const end = fact.end === null ? now : Date.parse(fact.end);
    const spans =
      start < end ? toldOnce(fact, [[start, end] as const], stops) : [];
    return spans.length
      ? [{ spans, open: !ends && fact.end === null, reason: fact.reason! }]
      : [];
  });
}

/** "2 days not charged: unit down (…)." for one record, in order. */
export function pauseNotice(
  of: BookingPauses,
  zone: string | null,
): string | null {
  const [open, stop] = [openPause(of), openStop(of)];
  const { collected } = momentsOf(of);
  const out = of.state === 'inUse';
  return (
    [
      notChargedWords(told(of, engineNow(of)), place(zone)),
      open && !(stop && begun(of, stop))
        ? `It is marked as down since ${zoned(open.start, zone)}, until “works again” is recorded or it is back.`
        : '',
      stop && out
        ? begun(of, stop)
          ? `The charge stopped on ${zoned(stop.start, zone)}; it is not back yet.`
          : `The charge stops on ${zoned(stop.start, zone)}, as planned.`
        : '',
      collected && out
        ? `It was collected on ${zoned(collected.start, zone)} and is on its way back.`
        : '',
    ]
      .filter(Boolean)
      .join(' ') || null
  );
}

export interface StatedTimes {
  readonly from: string | null;
  readonly until: string | null;
}
type Operation = 'pause' | 'resume' | 'stop' | 'goOn' | 'collected';

/** Whether an entry fits what is recorded, before the engine is asked: the
 * sentence, and which of the two times it is about. */
export function pauseProblem(
  operation: Operation,
  of: Pauses,
  { from, until }: StatedTimes,
  zone: string | null,
): { readonly at: 'from' | 'until'; readonly sentence: string } | null {
  if (!of || operation === 'resume') return null;
  const start = from ? Date.parse(from) : engineNow(of);
  const stop = openStop(of);
  if (operation === 'goOn')
    return stop && begun(of, stop) && start < Date.parse(stop.start)
      ? {
          at: 'from',
          sentence: `The charge stopped on ${zoned(stop.start, zone)}, so it cannot start again before that.`,
        }
      : null;
  const { collected } = momentsOf(of);
  if (operation === 'stop')
    return collected && start > Date.parse(collected.start)
      ? {
          at: 'from',
          sentence: `It was collected on ${zoned(collected.start, zone)}, so the charge cannot stop after that. The order is out, stopped, collected, back.`,
        }
      : null;
  if (operation === 'collected')
    return stop && begun(of, stop) && start < Date.parse(stop.start)
      ? {
          at: 'from',
          sentence: `The charge stopped on ${zoned(stop.start, zone)}, so it cannot have been collected before that. The order is out, stopped, collected, back.`,
        }
      : null;
  if (of.state === 'returned' && (!from || !until))
    return {
      at: from ? 'until' : 'from',
      sentence:
        'It came back already, so enter from when until when it did not work.',
    };
  const end = until ? Date.parse(until) : Infinity;
  if (end <= start)
    return {
      at: 'until',
      sentence: from
        ? 'It has to work again after it stopped.'
        : 'Enter also since when it did not work.',
    };
  const met = downs(of).find(
    (time) =>
      Date.parse(time.start) < end &&
      start < (time.end === null ? Infinity : Date.parse(time.end)),
  );
  if (met)
    return {
      at: 'from',
      sentence: `It is marked as down already ${met.end === null ? `since ${zoned(met.start, zone)}` : `from ${zoned(met.start, zone)} to ${zoned(met.end, zone)}`}. Enter only the time that is missing, or take that entry off first.`,
    };
  return stop && Date.parse(stop.start) <= start
    ? {
        at: 'from',
        sentence: `The charge stopped on ${zoned(stop.start, zone)}, so this time is not charged already.`,
      }
    : null;
}

/** Down time that is later than the time stated for a return, in words; the
 * engine refuses such a return and cannot say why (BATCH-266). */
export function returnProblem(
  of: Pauses,
  back: string | null,
  zone: string | null,
): string | null {
  if (!back) return null;
  const at = Date.parse(back);
  const { collected } = momentsOf(of);
  if (collected && Date.parse(collected.start) > at)
    return `It was collected on ${zoned(collected.start, zone)}, so it cannot have come back before that. Correct the collection first, or enter a later time.`;
  const later = downs(of).find((time) =>
    time.end === null ? Date.parse(time.start) > at : Date.parse(time.end) > at,
  );
  return later
    ? `It is recorded as down ${later.end === null ? `since ${zoned(later.start, zone)}` : `from ${zoned(later.start, zone)} to ${zoned(later.end, zone)}`}, so it cannot have come back before that. Correct the down time first, or enter a later time.`
    : null;
}

const BILLED =
  'An invoice that is issued already does not change; the next one is smaller, or a credit is owed.';
/** What the person confirms, in words: the length and what it does. */
export function pauseReviewLines(
  operation: Operation | 'undo',
  of: Pauses,
  stated: StatedTimes,
  zone: string | null,
): readonly string[] {
  if (!of) return [];
  const now = engineNow(of);
  const start = stated.from ? Date.parse(stated.from) : now;
  const length = (from: number, to: number) =>
    timeLength([[from, to]], place(zone));
  const [open, stop, last] = [openPause(of), openStop(of), downs(of).at(-1)];
  switch (operation) {
    case 'pause':
      return [
        stated.until
          ? `${length(start, Date.parse(stated.until))} not charged: unit down.`
          : 'It is not charged from then on, until “works again” is recorded or it comes back.',
        BILLED,
      ];
    case 'resume':
      return open
        ? [
            `Down since ${zoned(open.start, zone)}: ${length(Date.parse(open.start), start)} not charged. Time from then on is charged.`,
          ]
        : [];
    case 'undo':
      return last
        ? [
            `Taken off: ${last.end === null ? `down since ${zoned(last.start, zone)}` : `down from ${zoned(last.start, zone)} to ${zoned(last.end, zone)}`}. That time is charged like any other.`,
            'An invoice that is issued already does not change; the next one is larger by it.',
          ]
        : [];
    case 'stop':
      return [
        ...(stop
          ? [
              `This takes the place of the stop planned for ${zoned(stop.start, zone)}.`,
            ]
          : []),
        'Nothing is charged from then on. It stays out, and nobody else can have it, until its return is recorded.',
        ...(open && start <= now
          ? [
              `It is marked as down since ${zoned(open.start, zone)}: that ends here.`,
            ]
          : []),
        ...(start < now ? [BILLED] : []),
      ];
    case 'collected':
      return [
        `It is on its way back. ${stop && begun(of, stop) ? `Nothing is charged since the charge stopped on ${zoned(stop.start, zone)}.` : 'Nothing is charged from then on.'} It stays out, and nobody else can have it, until its return is recorded.`,
        ...(stop && Date.parse(stop.start) > start
          ? [
              `The stop planned for ${zoned(stop.start, zone)} is taken off: it is collected before that.`,
            ]
          : []),
        ...(open
          ? [
              `It is marked as down since ${zoned(open.start, zone)}: that ends here.`,
            ]
          : []),
        ...(start < now && !(stop && begun(of, stop)) ? [BILLED] : []),
      ];
    case 'goOn':
      return !stop
        ? []
        : begun(of, stop)
          ? [
              `The charge stopped on ${zoned(stop.start, zone)}: ${length(Date.parse(stop.start), start)} not charged. Time from then on is charged.`,
            ]
          : [
              // Confirmed after that moment, it has begun and only ends there.
              `The stop planned for ${zoned(stop.start, zone)} is taken back: the charge goes on. If this is confirmed later than that, the time from then until the confirmation is not charged.`,
            ];
  }
}

/** What an exchange or a return does to such time, before the yes. */
export function pauseMoveLines(
  operation: 'swap' | 'return',
  of: Pauses,
  at: string | null,
  endPause: boolean,
  zone: string | null,
): readonly string[] {
  if (!of) return [];
  const [open, stop] = [openPause(of), openStop(of)];
  if (operation === 'swap')
    return [
      ...(open
        ? [
            `Marked as down since ${zoned(open.start, zone)}. ${
              endPause
                ? 'That ends with the exchange: time is charged from then on.'
                : 'It stays so: time is not charged until “works again” is recorded or the return.'
            }`,
          ]
        : []),
      ...(stop
        ? [
            `The charge ${begun(of, stop) ? 'stopped' : 'stops'} on ${zoned(stop.start, zone)}. The exchange does not change that.`,
          ]
        : []),
    ];
  const back = at ? Date.parse(at) : engineNow(of);
  const spans = told(of, back, true);
  return [
    ...(spans.length
      ? [
          `${notChargedWords(spans, place(zone))}${open && !(stop && begun(of, stop)) ? ' It was never marked as working again; this return ends it. If it worked sooner, record “works again” first.' : ''}`,
        ]
      : []),
    ...(stop && Date.parse(stop.start) > back
      ? [
          `The stop planned for ${zoned(stop.start, zone)} is taken off: it is back before that.`,
        ]
      : []),
  ];
}

/** What a Task about such time does, by the operation of its first step. */
export function pauseTaskOf(
  action: Action,
  booking:
    { readonly operation?: string; readonly records?: string } | undefined,
): Operation | 'undo' | null {
  if (
    !action.steps[0]?.bindings.some(
      (b) =>
        b.value.source === 'booking' && b.value.field === 'pausedBookingId',
    )
  )
    return null;
  const stop = booking?.records === 'chargeStops';
  if (booking?.records === 'moments')
    return booking.operation === 'pause' ? 'collected' : null;
  switch (booking?.operation) {
    case 'pause':
      return stop ? 'stop' : 'pause';
    case 'resume':
      return stop ? 'goOn' : 'resume';
    case 'correctActuals':
      return 'undo';
    default:
      return null;
  }
}
