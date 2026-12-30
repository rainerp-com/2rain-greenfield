import { copyEngineButtons } from './engine-buttons.js';
import { applyBookableResource, applyBookingSlot, applyBookingSlotTasks, bookingSlotMessage, } from '../booking-slot.js';
import { refusal } from './shared.js';
export function declareBookableResource(authored, patch, previous, identityOnly) {
    const problem = applyBookableResource(authored, patch, previous, identityOnly);
    return problem
        ? refusal('CUSTOMIZE_BOOKABLE_RESOURCE_CONFLICT', bookingSlotMessage(problem))
        : null;
}
export function declareBookingSlot(authored, patch, previous) {
    const problem = applyBookingSlot(authored, patch, previous);
    return problem
        ? refusal('CUSTOMIZE_BOOKING_SLOT_CONFLICT', bookingSlotMessage(problem))
        : null;
}
export function addBookingSlotTasks(authored, patch, previous) {
    const problem = applyBookingSlotTasks(authored, patch, previous);
    if (problem)
        return refusal('CUSTOMIZE_BOOKING_SLOT_CONFLICT', bookingSlotMessage(problem));
    copyEngineButtons(authored, patch.buttons);
    return null;
}
