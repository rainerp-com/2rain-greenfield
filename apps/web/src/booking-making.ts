/**
 * PICK-1: what a page asks of a booking whose role answers a part of it by itself
 * (`canonical-model/booking-making.ts`): the boxes there are, what goes to the
 * engine in place of what nobody is asked, and how the review tells it.
 *
 * What goes along is the choice and never an hour worked out here: it begins
 * “now” and lasts “three days”, and the engine says when that is, in the very
 * moment it books. What this page shows of it is an estimate, and says so.
 */
import {
  lengthWords,
  makingBoxes,
} from '../../../packages/canonical-model/src/booking-making.js';
import {
  BookingMadeInterval,
  type BookingMakes,
} from '../../../packages/canonical-model/src/booking-binding-schema.js';
import {
  resolveTypedEntry,
  zoneOffsetSeconds,
} from '../../../packages/canonical-model/src/date-time-field.js';

import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import {
  firstStepBooking,
  holdInputs,
  resolveInterval,
  type IntervalEntry,
  type IntervalOutcome,
} from './booking-task.js';

/** An interval as it goes to the engine where not both hours are typed. */
export type MadeInterval = BookingMadeInterval;
export function madeInterval(value: string): MadeInterval | null {
  try {
    return BookingMadeInterval.parse(JSON.parse(value));
  } catch {
    return null;
  }
}

/** What a Hold of this page does not ask, or null: it asks all of it. */
export interface Making {
  readonly makes: BookingMakes;
  readonly intervalInputId: string;
  readonly quantityInputId?: string;
  readonly start: boolean;
  readonly end: boolean;
  readonly quantity: boolean;
}
export function makingOf(
  view: RequestRuntimeView,
  action: SurfaceComposition['actions'][number],
): Making | null {
  const booking = firstStepBooking(view, action) as
    { readonly makes?: BookingMakes; readonly kind?: string } | undefined;
  const inputs = booking?.makes && holdInputs(view, action);
  return inputs
    ? {
        makes: booking.makes!,
        intervalInputId: inputs.intervalInputId,
        ...(inputs.quantityInputId && {
          quantityInputId: inputs.quantityInputId,
        }),
        ...makingBoxes(booking),
      }
    : null;
}
/** The inputs that have no box here, each with what goes along instead. */
export function notAsked(making: Making | null): ReadonlyMap<string, string> {
  const filled = new Map<string, string>();
  if (!making) return filled;
  if (!making.start && !making.end)
    filled.set(
      making.intervalInputId,
      JSON.stringify({ kind: 'now', length: making.makes.length }),
    );
  if (making.quantityInputId && !making.quantity)
    filled.set(making.quantityInputId, '1');
  return filled;
}

const PARTS = ['start', 'end'] as const;
/** The hours of a Hold as they were typed, with what the role fills in. */
export function resolveMade(
  entry: IntervalEntry,
  zone: string | null,
  making: Making | null,
): IntervalOutcome {
  if (!making || (making.start && making.end))
    return resolveInterval(entry, zone);
  const part = PARTS.find((one) => making[one])!;
  const outcome = resolveInterval(entry, zone, part);
  if (outcome.kind !== 'value') return outcome;
  const typed = JSON.parse(outcome.value) as Record<string, unknown>;
  return {
    kind: 'value',
    value: JSON.stringify({
      ...typed,
      kind: making.start ? 'time' : 'now',
      ...(!making.end && { length: making.makes.length }),
    }),
  };
}

const civilOf = (at: number, zone: string) =>
  new Date(at + zoneOffsetSeconds(zone, at) * 1000).toISOString().slice(0, 16);
/** About when it is, were it booked at `now`; null where that cannot be told. */
export function madePeriod(
  made: MadeInterval,
  zone: string | null,
  now: number,
): { readonly start: string; readonly end: string } | null {
  if (!zone) return null;
  const at = (civil: string, offset?: number) => {
    const read = resolveTypedEntry(civil, zone, offset);
    return read.status === 'resolved' ? Date.parse(read.instant) : null;
  };
  const start =
    made.start === undefined ? now : at(made.start, made.startOffsetSeconds);
  if (start === null) return null;
  const { length } = made;
  const end = !length
    ? at(made.end!, made.endOffsetSeconds)
    : length.unit === 'hours'
      ? start + length.count * 3_600_000
      : (at(
          new Date(
            Date.parse(`${civilOf(start, zone)}Z`) + length.count * 86_400_000,
          )
            .toISOString()
            .slice(0, 16),
        ) ?? start + length.count * 86_400_000);
  return end === null
    ? null
    : {
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
      };
}

/** How the review tells it: “from when you confirm, for 3 hours”. */
export function madeWords(
  made: MadeInterval,
  zone: string | null,
  now: number,
): string {
  const words = (civil: string) => civil.replace('T', ' ');
  const about = made.length && madePeriod(made, zone, now);
  return (
    [
      made.start === undefined
        ? 'From the moment you confirm'
        : `From ${words(made.start)}`,
      made.length
        ? `for ${lengthWords(made.length)}${about ? `, until ${made.start === undefined ? 'about ' : ''}${words(civilOf(Date.parse(about.end), zone!))}` : ''}`
        : `until ${words(made.end!)}`,
    ].join(made.length ? ', ' : ' ') + (zone ? ` (${zone})` : '')
  );
}
/** What stands on the form in place of a box that is not there. */
export function makingHint({ makes, start, end, quantity }: Making): string {
  const hours =
    start && end
      ? ''
      : !start && !end
        ? `It begins right away and lasts ${lengthWords(makes.length!)}.`
        : start
          ? `It lasts ${lengthWords(makes.length!)}.`
          : 'It begins right away.';
  return [hours, makes.amount && !quantity ? 'It is always one.' : '']
    .filter(Boolean)
    .join(' ');
}
