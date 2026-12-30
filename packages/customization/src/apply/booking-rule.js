import { applyBookingRule } from '../booking-rules.js';
import { refusal } from './shared.js';
export function declareBookingRule(authored, patch, previous, identityOnly) {
    const problem = applyBookingRule(authored, patch, previous, identityOnly);
    return problem ? refusal('CUSTOMIZE_BOOKING_RULE_CONFLICT', problem) : null;
}
