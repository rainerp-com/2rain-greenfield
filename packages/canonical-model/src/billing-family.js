import { billingEvidenceQuery } from './billing.js';
import { documentGenerationsOf } from './document-generation.js';
import { isScopedExactGet, parentRelationOf, resolveEngineRoleSource, } from './engine-role-source.js';
export const billedWithin = (plan) => plan.bindings?.drafts?.within;
/** The record type a bound plan bills. */
export const billedEntityOf = (def, plan) => def.queries.find((q) => q.queryId === plan.bindings?.evidenceQueryId)
    ?.sourceEntity.targetId;
/** The record type whose Generate drafts a plan: the billed one, or the one
 * its lines belong to. */
export function chargedOn(def, plan) {
    const within = billedWithin(plan);
    return within
        ? def.relations.find((r) => r.relationId === within.relationId)
            ?.targetEntity.targetId
        : billedEntityOf(def, plan);
}
/** The line types whose charges are drafted with their record. */
export const billedLineTypes = (def) => new Set((def.billingPlans ?? []).flatMap((plan) => billedWithin(plan) ? (billedEntityOf(def, plan) ?? []) : []));
/** The field that holds the stage of a record type with a lifecycle. */
export function stageFieldOf(machine) {
    const [space, local] = machine.machineId.split(':');
    return (machine.stateField?.fieldId ??
        `${String(space)}:derived_state_field.${String(local)}`);
}
/** Whether what a plan says of its line holds: the link, the customer and the
 * currency of the record, the stages of the line. */
export function withinResolves(def, plan) {
    const within = billedWithin(plan);
    if (!within)
        return true;
    const line = billedEntityOf(def, plan);
    const record = chargedOn(def, plan);
    const interval = plan.bindings?.agreedInterval;
    if (!line || !record || !interval)
        return false;
    const parent = parentRelationOf(def, line, record);
    const ofRecord = (id) => resolveEngineRoleSource(def, line, id)?.parentRelation?.relationId ===
        within.relationId;
    if (parent?.relationId !== within.relationId ||
        !ofRecord(interval.customerFieldId) ||
        !ofRecord(interval.currencyFieldId))
        return false;
    if (!within.stages)
        return true;
    const machine = def.stateMachines.find((m) => m.entity.targetId === line && m.lifecycle === 'active');
    const known = new Set(machine?.states.map((s) => s.stateId));
    return (machine !== undefined &&
        stageFieldOf(machine) === within.stages.fieldId &&
        within.stages.states.every((state) => known.has(state)));
}
/** Whether a Generate reads back what it bills: the quote of a plan it drafts,
 * or, for the lines of a record, that record itself. */
export function generateReadsBack(def, plan, queryId) {
    if (plan.bindings?.quoteQueryId === queryId)
        return !billedWithin(plan);
    const record = billedWithin(plan) && chargedOn(def, plan);
    return (record !== undefined &&
        isScopedExactGet(def.queries.find((q) => q.queryId === queryId), record));
}
/** What is charged for as long as it lasts: time, a meter, a repeated fee. */
const chargesTime = (plan) => plan.components.some((c) => c.kind === 'time' ||
    c.kind === 'meter' ||
    (c.kind === 'fixed' && c.occurrence.kind === 'recurring'));
/** Only the time a booked thing was really out: it cannot be out twice. */
const onlyWhileOut = (plan) => {
    const source = plan.bindings?.arrearsSource;
    return (billingEvidenceQuery(source) !== undefined &&
        source?.kind === 'evidenceQuery' &&
        (source.earlyReturn?.bill ?? 'actualEnd') === 'actualEnd' &&
        source.earlyReturn?.minimumTerm === undefined &&
        source.earlyHandOver !== 'agreedStart');
};
/**
 * The same thing billed twice, once by a price rule of a line and once another
 * way: null, or the sentence that says which two. Asked of the whole design, so
 * the answer is the same whichever of the two is added last.
 */
export function chargedTwiceProblem(source) {
    if (source.languageVersion !== 'v6')
        return null;
    const def = source;
    const plans = def.billingPlans ?? [];
    const label = (entityId) => String(def.entities.find((e) => e.entityId === entityId)?.label ?? entityId);
    for (const plan of plans) {
        const within = billedWithin(plan);
        if (!within || !chargesTime(plan))
            continue;
        const line = billedEntityOf(def, plan);
        const record = chargedOn(def, plan);
        const already = `${label(line)} on ${label(record)} are billed by price rule “${plan.id}” already`;
        for (const { label: button, sourceEntityId, target, } of documentGenerationsOf(def)) {
            if (target.kind === 'collect' &&
                target.sources.some((s) => s.entityId === record || s.entityId === line))
                return `${already}, and “${button}” puts an amount of the same record onto an invoice; bill it one way.`;
            if (target.kind !== 'bill')
                continue;
            if (target.lines.kind !== 'time' &&
                target.lines.relationId === within.relationId)
                return `${already}, and “${button}” bills the same lines; bill them one way.`;
            if (target.lines.kind === 'time' &&
                (sourceEntityId === record || sourceEntityId === line) &&
                booksAPerson(def, plan))
                return `${already}: each books a person, and “${button}” bills the hours people clock there, so the same hours would be billed twice; bill them one way.`;
        }
        for (const other of plans)
            if (other !== plan &&
                other.bindings &&
                !billedWithin(other) &&
                billedEntityOf(def, other) === record &&
                chargesTime(other) &&
                !(onlyWhileOut(plan) && onlyWhileOut(other)))
                return `${already}, and price rule “${other.id}” bills the time of the ${label(record)} itself, so the same days could be billed twice. Bill both from the hand-over to the return, or bill one of them.`;
    }
    return null;
}
/** Whether what a plan's booking hands over is a person: the type sign-ins are
 * linked to, whose clocked time a button bills. */
function booksAPerson(def, plan) {
    const slot = billingEvidenceQuery(plan.bindings?.arrearsSource)?.subjectId;
    return (slot !== undefined &&
        def.operations.some((op) => 'booking' in op &&
            op.booking?.slotId === slot &&
            def.entities.some((e) => e.entityId === op.booking.resourceEntity &&
                'accountLinkTarget' in e &&
                e.accountLinkTarget)));
}
