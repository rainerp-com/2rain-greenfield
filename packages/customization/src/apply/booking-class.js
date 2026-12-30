import { applyBookingClass } from '../booking-class.js';
import { refusal } from './shared.js';
export function declareBookingClass(authored, patch, previous, identityOnly) {
    const problem = applyBookingClass(authored, patch, previous, identityOnly);
    return problem ? refusal('CUSTOMIZE_BOOKING_CLASS_CONFLICT', problem) : null;
}
