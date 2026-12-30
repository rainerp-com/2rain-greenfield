import { applyTimeClockRules, applyTimeEntries, timeClockMessage, } from '../time-clock.js';
import { refusal } from './shared.js';
/** TIME-CLOCK slice 1: the block on a record type (§5.1). */
export function addTimeEntries(authored, patch, previous) {
    const problem = applyTimeEntries(authored, patch, previous);
    return problem
        ? refusal('CUSTOMIZE_TIME_CLOCK_INVALID', timeClockMessage(problem.cause, problem.words))
        : null;
}
/** TIME-CLOCK slice 1: the business's tenant-wide rules (§5.2). */
export function setTimeClockRules(authored, patch, previous) {
    const problem = applyTimeClockRules(authored, patch, previous);
    return problem
        ? refusal('CUSTOMIZE_TIME_CLOCK_INVALID', timeClockMessage(problem.cause, problem.words))
        : null;
}
