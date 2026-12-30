const rows = (source, key) => {
    const value = source?.[key];
    return Array.isArray(value) ? value : [];
};
const targetOf = (value) => value?.targetId;
const labelOf = (source, key, id, value) => String(rows(source, key).find((row) => row[id] === value)?.label ?? value);
/** For the approver: the type's older lines become billable too. */
export function olderRecordsBillingSentence(definition, entityId, button, taken = false) {
    return `Lines on records of “${labelOf(definition, 'entities', 'entityId', entityId)}” that exist already can be billed with this too, ${taken ? 'for what confirmed slips took' : 'at their full amount'}. The system does not know what was billed another way before: check an older record before pressing “${button}”.`;
}
/**
 * What a bill button without a state of its own does not wait for, and what
 * else set up on this type may charge for the same work.
 */
export function billingCautions(definition, entityId) {
    const entity = (id) => labelOf(definition, 'entities', 'entityId', id);
    const type = entity(entityId);
    const moves = rows(definition, 'stateMachines')
        .filter((m) => targetOf(m.entity) === entityId)
        .flatMap((m) => rows(m, 'transitions'));
    const queries = new Set(rows(definition, 'queries')
        .filter((q) => targetOf(q.sourceEntity) === entityId)
        .map((q) => q.queryId));
    return [
        ...moves
            .filter((move) => move.approval)
            .map((move) => `“${String(move.label)}” on ${type} needs an approval. The approval does not hold back billing: lines can be billed before it is given.`),
        ...rows(definition, 'postingRules')
            .filter((rule) => rule.sourceTypeId === entityId && !rule.retired)
            .map((rule) => {
            const step = moves.find((m) => m.transitionId === rule.postStepId);
            return `${type} already posts to the books by its own rule at “${String(step?.label ?? rule.postStepId)}”. Check that this rule and the invoice do not record the same revenue twice.`;
        }),
        ...rows(definition, 'billingPlans')
            .filter((plan) => queries.has(plan.bindings?.evidenceQueryId))
            .map((plan) => `Rate plan “${String(plan.id)}” already bills ${type}. Check that it and the invoice do not charge for the same work.`),
        ...rows(definition, 'documentGenerations').flatMap((button) => {
            const target = button.target;
            return target.kind === 'create' && button.sourceEntityId === entityId
                ? [
                    `“${String(button.label)}” makes “${entity(target.entityId)}” records from ${type}. If those are billed too, the same work is billed twice.`,
                ]
                : [];
        }),
    ];
}
/**
 * STOCK-BOOKS-CARRY-2: an enabled stock action stays enabled when a design
 * goes live, unless the design changes how that action works. Recording the
 * cost of taken stock on the record does change the take, and with it the put
 * back; no other box here does. The approver reads the same from
 * `stockActionStopSentences`. Said only when a costed take exists.
 */
export function stockAccountsCaution(definition) {
    return rows(definition, 'operations').some((operation) => operation.lifecycle !== 'retired' &&
        operation.documentPosting?.costing ===
            'movingAverage')
        ? 'With stock accounting on, the take of these lines and its put back are refused after this goes live until the owner confirms the stock accounts again for each of them (Companies, Set up stock accounting).'
        : undefined;
}
/** RETURN-PART-2: letting part of a slip come back changes the put back only. */
export const PUT_BACK_ACCOUNTS_CAUTION = 'With stock accounting on, putting these lines back is refused after this goes live until the owner confirms the stock accounts again for it (Companies, Set up stock accounting).';
