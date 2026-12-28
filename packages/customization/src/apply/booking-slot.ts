import { copyEngineButtons } from './engine-buttons.js';
import {
  applyBookableResource,
  applyBookingSlot,
  applyBookingSlotTasks,
  bookingSlotMessage,
} from '../booking-slot.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

export function declareBookableResource(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareBookableResource' }>,
  previous: readonly SingleCustomizationPatch[],
  identityOnly: boolean,
): Outcome | null {
  const problem = applyBookableResource(
    authored,
    patch,
    previous,
    identityOnly,
  );
  return problem
    ? refusal(
        'CUSTOMIZE_BOOKABLE_RESOURCE_CONFLICT',
        bookingSlotMessage(problem),
      )
    : null;
}

export function declareBookingSlot(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareBookingSlot' }>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const problem = applyBookingSlot(authored, patch, previous);
  return problem
    ? refusal('CUSTOMIZE_BOOKING_SLOT_CONFLICT', bookingSlotMessage(problem))
    : null;
}

export function addBookingSlotTasks(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addBookingSlotTasks' }>,
  previous: readonly SingleCustomizationPatch[],
): Outcome | null {
  const problem = applyBookingSlotTasks(authored, patch, previous);
  if (problem)
    return refusal(
      'CUSTOMIZE_BOOKING_SLOT_CONFLICT',
      bookingSlotMessage(problem),
    );
  copyEngineButtons(authored, patch.buttons);
  return null;
}
