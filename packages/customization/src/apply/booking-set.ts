import { applyBookingSet, bookingSetMessage } from '../booking-set.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

/** X17-S4 slice 4b.1: a booking set (docs/design-notes/X17-S4.md §2). */
export function declareBookingSet(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareBookingSet' }>,
): Outcome | null {
  const problem = applyBookingSet(authored, patch);
  return problem
    ? refusal('CUSTOMIZE_BOOKING_SET_CONFLICT', bookingSetMessage(problem))
    : null;
}
