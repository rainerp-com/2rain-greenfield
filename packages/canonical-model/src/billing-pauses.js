import { billingEvidenceQuery } from './billing.js';
const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const target = (value) => String(value?.targetId ?? value ?? '');
/** Whether a role of this record type records pauses. */
export function recordsPauses(source, ownerEntity, 
/** `stops`: whatever ends the charge before the return. */
records) {
    return rows(source, 'operations').some((op) => op.lifecycle !== 'retired' &&
        (records === 'stops'
            ? ['chargeStops', 'moments']
            : ['pauses', 'chargeStops', 'moments']).includes(String(op.booking?.records)) &&
        op.booking.ownerEntity === ownerEntity);
}
/** The price rules bound to a record type that charge time. */
const timeRules = (source, ownerEntity) => rows(source, 'billingPlans').flatMap((row) => {
    const plan = row;
    const { bindings } = plan;
    if (!bindings)
        return [];
    const evidence = rows(source, 'queries').find((q) => q.queryId === bindings.evidenceQueryId);
    const time = plan.components.filter((c) => c.kind === 'time');
    return target(evidence?.sourceEntity) === ownerEntity && time.length
        ? [
            {
                id: plan.id,
                source: bindings.arrearsSource,
                time,
                // RHYTHM-CUSTOMER-1: somebody may ask to be billed ahead.
                ahead: bindings.rhythm?.customer.aheadFieldId !== undefined,
            },
        ]
        : [];
});
/** The bound price rules of a record type that charge time without reading
 * the use, by ID. */
export const pausesUnseenBy = (source, ownerEntity) => timeRules(source, ownerEntity)
    .filter((rule) => !billingEvidenceQuery(rule.source) ||
    rule.ahead ||
    rule.time.some((c) => c.timing?.when === 'advance'))
    .map(({ id }) => id);
/** Those that charge time after the return, to the agreed end or for a minimum
 * term. A stop before the return would leave out the days until the return and
 * charge the days after it: neither what the rule says nor what the stop says. */
export const stopsUndoneBy = (source, ownerEntity) => timeRules(source, ownerEntity)
    .filter((rule) => {
    const early = billingEvidenceQuery(rule.source)?.earlyReturn;
    return early?.bill === 'agreedEnd' || early?.minimumTerm !== undefined;
})
    .map(({ id }) => id);
