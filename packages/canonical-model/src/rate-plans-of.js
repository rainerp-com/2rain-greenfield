/** LOST-UNIT-1B: of each bound rate plan: what drafts its charges, of which
 * record type, onto which type of invoice. */
export function ratePlansOf(revision) {
    const source = revision;
    return (source?.billingPlans ?? []).flatMap(({ bindings }) => {
        const query = source?.queries?.find(({ queryId }) => queryId === bindings?.evidenceQueryId);
        const { generateOperationId, documentEntityId, within } = bindings?.drafts ?? {};
        const billedEntityId = within
            ? source?.relations?.find(({ relationId }) => relationId === within.relationId)?.targetEntity.targetId
            : (query?.sourceEntity?.targetId ?? query?.sourceEntityId);
        return generateOperationId && documentEntityId && billedEntityId
            ? [{ generateOperationId, billedEntityId, documentEntityId }]
            : [];
    });
}
/** Every press whose drafts are prepared, once. */
export function preparedPresses(def) {
    // As `preparedGenerates` of `billing.ts` says it: one rule that says so is
    // enough, because one press drafts them all.
    const plans = def
        ?.billingPlans;
    const prepared = new Set((Array.isArray(plans) ? plans : []).flatMap(({ bindings }) => bindings?.drafts?.prepared === undefined
        ? []
        : [bindings.drafts.generateOperationId]));
    const found = new Map();
    for (const one of prepared.size ? ratePlansOf(def) : [])
        if (prepared.has(one.generateOperationId) &&
            !found.has(one.generateOperationId))
            found.set(one.generateOperationId, one);
    return [...found.values()];
}
