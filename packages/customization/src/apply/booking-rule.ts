import { applyBookingRule } from '../booking-rules.js';
import { type Json, type Outcome, refusal } from './shared.js';
import type { SingleCustomizationPatch } from '../patch.js';

export function declareBookingRule(
  authored: Json,
  patch: Parameters<typeof applyBookingRule>[1],
  previous: readonly SingleCustomizationPatch[],
  identityOnly: boolean,
): Outcome | null {
  const problem = applyBookingRule(authored, patch, previous, identityOnly);
  return problem ? refusal('CUSTOMIZE_BOOKING_RULE_CONFLICT', problem) : null;
}
