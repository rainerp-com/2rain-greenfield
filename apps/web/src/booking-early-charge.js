import { billingEvidenceQuery, BillingPlansSchema, } from '../../../packages/canonical-model/src/billing.js';
import { resolveTypedEntry } from '../../../packages/canonical-model/src/date-time-field.js';
import { earlyHoursWords } from '../../../packages/customization/src/early-start-words.js';
import { actionBookingSlot, firstStepBooking, intervalValue, } from './booking-task.js';
/** A stored date-time as an instant in ms, or null. */
const momentOf = (value) => {
    const text = value && typeof value === 'object' && !Array.isArray(value)
        ? value.instant
        : value;
    const at = typeof text === 'string' ? Date.parse(text) : NaN;
    return Number.isNaN(at) ? null : at;
};
/**
 * EARLY-OUT-1: what the record's own price rules do with time before its
 * agreed start, for hours that begin at `start`; null when they do not begin
 * early, or no rule made the choice. It names times and never an amount, so
 * everybody who may book reads it.
 */
export function earlyHoursCharged(view, values, slotId, start) {
    const { billingPlans } = view.projections.surface.payload;
    if (!billingPlans)
        return null;
    const said = BillingPlansSchema.parse(billingPlans).flatMap(({ id, bindings }) => {
        const source = billingEvidenceQuery(bindings?.arrearsSource);
        const agreed = bindings?.agreedInterval;
        if (!agreed || !source?.earlyHandOver || source.subjectId !== slotId)
            return [];
        const from = momentOf(values[agreed.startFieldId]);
        return from !== null && start < from
            ? [
                {
                    id,
                    words: earlyHoursWords(source.earlyHandOver, { out: start, agreed: from }, agreed.zone),
                },
            ]
            : [];
    });
    if (new Set(said.map(({ words }) => words)).size > 1)
        return said
            .map(({ id, words }) => `Price rule “${id}”: ${words}`)
            .join(' ');
    return said[0]?.words ?? null;
}
/**
 * What a person reads before the yes at Hold, Change hours and Hand over. The
 * hours are the typed ones, or for a hand-over the time stated, else now.
 */
export function earlyHoursNotice(view, action, values, task) {
    const slot = actionBookingSlot(action);
    const operation = firstStepBooking(view, action)?.operation;
    if (!slot)
        return null;
    let start = null;
    if (operation === 'start')
        start = task.statedAt === null ? task.now : Date.parse(task.statedAt);
    else if (operation === 'hold' || operation === 'changeInterval') {
        const typed = action.inputs.find((input) => input.type === 'interval');
        const hours = typed && intervalValue(task.inputs[typed.inputId] ?? '');
        const read = hours && task.zone
            ? resolveTypedEntry(hours.start, task.zone, hours.startOffsetSeconds)
            : null;
        if (read?.status === 'resolved')
            start = Date.parse(read.instant);
    }
    return start === null ? null : earlyHoursCharged(view, values, slot, start);
}
