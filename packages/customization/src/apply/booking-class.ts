import { applyBookingClass } from '../booking-class.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

export function declareBookingClass(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareBookingClass' }>,
  previous: readonly SingleCustomizationPatch[],
  identityOnly: boolean,
): Outcome | null {
  const problem = applyBookingClass(authored, patch, previous, identityOnly);
  return problem ? refusal('CUSTOMIZE_BOOKING_CLASS_CONFLICT', problem) : null;
}
