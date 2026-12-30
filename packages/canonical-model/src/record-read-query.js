const targetOf = (reference) => reference?.targetId;
/** The query that reads one record of the type, or undefined: none does. */
export function recordReadQuery(design, entityId) {
    const named = new Set();
    for (const operation of (design.operations ?? []))
        if (operation.lifecycle !== 'retired' &&
            operation.effect?.kind === 'createRecordEffect' &&
            targetOf(operation.effect.entity) === entityId)
            named.add(operation.readBackQueryId ?? targetOf(operation.readBack));
    const plain = (design.queries ?? []).filter((candidate) => {
        const query = candidate;
        return (query.queryType === 'get' &&
            query.lifecycle !== 'retired' &&
            !query.readModel &&
            (query.sourceEntityId ?? targetOf(query.sourceEntity)) === entityId &&
            (named.size === 0 || named.has(query.queryId)));
    });
    return named.size <= 1 && plain.length === 1 ? plain[0] : undefined;
}
