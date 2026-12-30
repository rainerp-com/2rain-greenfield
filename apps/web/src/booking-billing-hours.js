import { BillingPlansSchema } from '../../../packages/canonical-model/src/billing.js';
import { zoned } from '../../../packages/runtime/src/refusal-sentences.js';
import { wayToEdit } from '../../../packages/runtime/src/way-to-edit.js';
/** A stored date-time as an instant in ms, or null. */
const momentOf = (value) => {
    const text = value && typeof value === 'object' && !Array.isArray(value)
        ? value.instant
        : value;
    const at = typeof text === 'string' ? Date.parse(text) : NaN;
    return Number.isNaN(at) ? null : at;
};
/** Whether the record type has a signature the customer gives. */
function hasSignature(view, entityId) {
    const fields = view.projections.documents?.payload?.fields;
    return !!fields?.some((field) => field.type === 'signature' &&
        field.lifecycle !== 'retired' &&
        field.entityId === entityId);
}
/**
 * BOOKED-STAGES-1: what a person reads BEFORE Hold, Change hours or Hand over when
 * the hours would fall outside what the record's own dates let it bill, and
 * the record cannot be edited in its stage. Billing refuses use before the
 * record starts, and, where an early return is billed to the agreed end, a
 * booking that ends at another time than the record. It only warns: the hours
 * are recorded as they are. Null when nothing is lost by going on.
 */
export function hoursNotBillable(view, record, slotId, hours, 
/** Nothing is held yet, so the record can still be taken back first. */
free = false) {
    const { billingPlans } = view.projections.surface.payload;
    if (!billingPlans)
        return null;
    const plans = BillingPlansSchema.parse(billingPlans).flatMap(({ bindings }) => {
        const source = bindings?.arrearsSource;
        const agreed = bindings?.agreedInterval;
        return agreed &&
            source?.kind === 'evidenceQuery' &&
            source.subjectId === slotId &&
            Object.hasOwn(record.values, agreed.startFieldId)
            ? [
                {
                    agreed,
                    // EARLY-OUT-1: a rule that says what an early hand-over charges
                    // from bills it; `earlyChargeNotice` says from when.
                    refusesEarly: source.earlyHandOver === undefined,
                    toAgreedEnd: source.earlyReturn?.bill === 'agreedEnd',
                },
            ]
            : [];
    });
    const early = plans.find(({ agreed, refusesEarly }) => {
        const start = momentOf(record.values[agreed.startFieldId]);
        return refusesEarly && start !== null && hours.start < start;
    });
    const other = plans.find(({ agreed, toAgreedEnd }) => {
        const end = momentOf(record.values[agreed.endFieldId]);
        return (toAgreedEnd && end !== null && hours.end !== null && hours.end !== end);
    });
    const found = early ?? other;
    if (!found)
        return null;
    const way = wayToEdit(view, record.entityId, record.values);
    if (way === null)
        return null;
    const said = zoned(new Date(momentOf(record.values[early ? found.agreed.startFieldId : found.agreed.endFieldId])).toISOString(), found.agreed.zone);
    const signed = hasSignature(view, record.entityId);
    const what = signed ? 'contract' : 'record';
    return (`The ${what} ${early ? 'starts' : 'ends'} at ${said}. ` +
        `${early ? 'These hours' : 'If it comes back before the later of the two ends, these hours'} can be billed only after the ${what} is changed${signed ? ' and signed again' : ''}` +
        (way.length
            ? `: press ${way.map((name) => `“${name}”`).join(' or ')} ${free ? 'now, or later once it is back' : 'once it is back'}.`
            : ', and no action makes that possible in its present stage.'));
}
