/**
 * RENT-STOPS-1: what a person reads before the stop of a charge or a collection
 * is put right or taken back: which moment becomes which, what order it breaks,
 * and what of the bill changes. Every amount is the billing engine's own; the
 * booking engine decides again, under its locks, when it is confirmed.
 */
import type {
  DatesPrice,
  DatesPriceRequest,
} from '../../../packages/canonical-model/src/billing-running-charge.js';
import type { BookingPauses } from '../../../packages/canonical-model/src/booking-binding-schema.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/schemas.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  correctionPriceWords,
  type CorrectionReview,
} from './booking-correction-review.js';
import { momentsOf } from './booking-pauses.js';
import {
  firstStepBooking,
  momentCorrectionOf,
  zoned,
  type LiveBookings,
} from './booking-task.js';

type Action = SurfaceComposition['actions'][number];

/** The moment the form opens with: what is recorded now. */
export function recordedMoment(
  action: Action,
  booking: ReturnType<typeof firstStepBooking>,
  bookings: LiveBookings | undefined,
): { readonly at: string; readonly offset: string } | null {
  const what = momentCorrectionOf(action, booking);
  if (!what || bookings?.status !== 'ready') return null;
  const { stop, collected } = momentsOf(bookings.pauses?.get(what.slotId));
  const now = what.of === 'stop' ? stop : what.of === 'collected' && collected;
  return {
    at: now ? zoned(now.start, bookings.zone).replace(' ', 'T') : '',
    offset: '',
  };
}

const NAMES = { stop: 'The charge stopped', collected: 'It was collected' };

export async function momentReview(
  view: RequestRuntimeView,
  action: Action,
  bookings: LiveBookings | undefined,
  record: SemanticRecordDto,
  scope: string | null,
  statedAt: string | null,
  forDates: ((request: DatesPriceRequest) => Promise<DatesPrice>) | undefined,
): Promise<CorrectionReview | { readonly refusal: string } | null> {
  const what = momentCorrectionOf(action, firstStepBooking(view, action));
  if (!what) return null;
  const refusal = (sentence: string) => ({
    refusal: `${sentence} Nothing was changed.`,
  });
  const of: BookingPauses | undefined =
    bookings?.status === 'ready'
      ? bookings.pauses?.get(what.slotId)
      : undefined;
  const { stop, collected, last } = momentsOf(of);
  const which =
    what.of === 'moment' ? last : what.of === 'stop' ? stop : collected;
  if (!of || !which || bookings?.status !== 'ready' || !scope)
    return refusal(
      'What was recorded of this booking cannot be read here now. Open the record again.',
    );
  const at = (instant: string) => zoned(instant, bookings.zone);
  const name = which === stop ? 'stop' : 'collected';
  if (what.inputId && !statedAt) return null;
  if (statedAt) {
    // A page shows minutes; the seconds of a press are not a correction.
    if (at(statedAt) === at(which.start))
      return refusal(
        `${at(which.start)} is what is recorded already. Enter when it really was.`,
      );
    const order = momentOrder(name, of, statedAt, at);
    if (order) return refusal(order);
  }
  // A stop planned for later that was taken off counts again where it now lies
  // before the end, as the booking engine puts it back: never beside another
  // stop that stands.
  const before = [
    name === 'collected' ? statedAt : collected?.start,
    of.back,
  ].flatMap((end) => (end ? [Date.parse(end)] : []));
  const again =
    of.off &&
    (name === 'collected' ? !stop : !statedAt) &&
    before.every((end) => Date.parse(of.off!) < end)
      ? of.off
      : null;
  const lines = [
    statedAt
      ? `${NAMES[name]} on ${at(statedAt)}, not on ${at(which.start)}.`
      : name === 'stop'
        ? `The stop of the charge on ${at(which.start)} is taken back. ${again ? '' : of.state === 'returned' ? 'Time is charged until it came back.' : 'Time is charged on, until it is collected or back.'}`.trimEnd()
        : `The collection on ${at(which.start)} is taken back. ${again ? '' : stop ? `The charge still stopped on ${at(stop.start)}.` : of.state === 'returned' ? 'Time is charged until it came back.' : 'It is with the one who has it, and time is charged on.'}`.trimEnd(),
    ...(again
      ? [
          `The charge was to stop on ${at(again)}, and that stop was taken off. It counts again: no time is charged from then on.`,
        ]
      : []),
  ];
  const live = bookings.slots.get(what.slotId);
  const agreed =
    live?.agreed ??
    bookings.recorded?.find((r) => r.slotId === what.slotId)?.agreed;
  if (forDates && agreed) {
    const iso = (instant: string) => new Date(instant).toISOString();
    const booked = { start: iso(agreed.start), end: iso(agreed.end) };
    lines.push(
      ...correctionPriceWords(
        await forDates({
          entityId: record.entityId,
          recordId: record.recordId,
          company: scope,
          slotId: what.slotId,
          billed: true,
          bookingId: of.bookingId,
          dates: [
            { record: {}, booked },
            {
              record: {},
              booked,
              moment: {
                id: which.id,
                start: statedAt && iso(statedAt),
                ...(again && { stop: iso(again) }),
              },
            },
          ],
        }),
        of.state === 'returned' ? null : at(agreed.end),
      ),
    );
  }
  return { lines, arguments: {} };
}

/** Out, stopped, collected, back: what this moment would stand before or
 * after, in words; null when it fits. */
export function momentOrder(
  name: 'stop' | 'collected',
  of: BookingPauses,
  statedAt: string,
  at: (instant: string) => string,
): string | null {
  const { stop, collected } = momentsOf(of);
  const now = Date.parse(statedAt);
  if (name === 'stop' && collected && now > Date.parse(collected.start))
    return `It was collected on ${at(collected.start)}, so the charge cannot have stopped after that. The order is out, stopped, collected, back.`;
  if (
    name === 'collected' &&
    stop &&
    Date.parse(stop.start) <= Date.parse(of.now) &&
    now < Date.parse(stop.start)
  )
    return `The charge stopped on ${at(stop.start)}, so it cannot have been collected before that. The order is out, stopped, collected, back.`;
  return null;
}
