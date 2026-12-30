export const MODULE_WRITE_INVARIANT_REFUSAL_CODE = 'MODULE_OPERATION_PRECONDITION_REFUSED';
export function validatedWriteInvariantProviders(providers) {
    const seen = new Set();
    for (const provider of providers) {
        if (typeof provider.providerId !== 'string' ||
            provider.providerId.trim() === '' ||
            typeof provider.bind !== 'function')
            throw new TypeError('module write invariant provider is invalid');
        if (seen.has(provider.providerId))
            throw new TypeError(`module write invariant provider is duplicated: ${provider.providerId}`);
        seen.add(provider.providerId);
    }
    return Object.freeze([...providers]);
}
/** Every provider's invariants for one storage target, grouped by entity. */
export function bindWriteInvariants(providers, storage) {
    const byEntity = new Map();
    for (const provider of providers) {
        for (const invariant of provider.bind(storage)) {
            const nonEmpty = (value) => typeof value === 'string' && value.trim() !== '';
            if (!nonEmpty(invariant.entityId) ||
                !nonEmpty(invariant.stateFieldId) ||
                !nonEmpty(invariant.guardedStateId) ||
                !nonEmpty(invariant.appliesToRecordsWithFieldId) ||
                invariant.frozenFields.length === 0 ||
                invariant.frozenFields.some((frozen) => !nonEmpty(frozen.fieldId) || !nonEmpty(frozen.refusal)))
                throw new TypeError(`module write invariant is invalid: ${provider.providerId}`);
            const list = byEntity.get(invariant.entityId) ?? [];
            list.push(Object.freeze({ ...invariant }));
            byEntity.set(invariant.entityId, list);
        }
    }
    return new Map([...byEntity].map(([entityId, list]) => [entityId, Object.freeze(list)]));
}
/**
 * The refusal an ordinary update earns, or null. `prior` is the stored image
 * and `patch` the caller's change; neither is trusted for the guard beyond
 * what the stored state says.
 */
export function stateWriteInvariantRefusal(invariants, prior, patch) {
    for (const invariant of invariants) {
        if (!Object.hasOwn(prior, invariant.appliesToRecordsWithFieldId) ||
            prior[invariant.stateFieldId] !== invariant.guardedStateId)
            continue;
        for (const { fieldId, refusal } of invariant.frozenFields) {
            if (Object.hasOwn(patch, fieldId) && patch[fieldId] !== prior[fieldId])
                return refusal;
        }
    }
    return null;
}
/** Every provider's history-dependent invariants for one target, by entity. */
export function bindHistoryWriteInvariants(providers, storage) {
    const byEntity = new Map();
    for (const provider of providers) {
        for (const invariant of provider.bindHistory?.(storage) ?? []) {
            if (typeof invariant.entityId !== 'string' ||
                invariant.entityId.trim() === '' ||
                typeof invariant.fieldId !== 'string' ||
                invariant.fieldId.trim() === '' ||
                typeof invariant.check !== 'function')
                throw new TypeError(`module write invariant is invalid: ${provider.providerId}`);
            const list = byEntity.get(invariant.entityId) ?? [];
            list.push(Object.freeze({ ...invariant }));
            byEntity.set(invariant.entityId, list);
        }
    }
    return new Map([...byEntity].map(([entityId, list]) => [entityId, Object.freeze(list)]));
}
/**
 * The refusal a create (`prior` null) or an update earns from the
 * history-dependent invariants whose field it sets or changes, or null.
 */
export async function historyWriteInvariantRefusal(invariants, client, recordId, prior, patch) {
    for (const invariant of invariants) {
        if (!Object.hasOwn(patch, invariant.fieldId))
            continue;
        const meaning = invariant.meaning ?? ((value) => value);
        if (prior !== null &&
            meaning(patch[invariant.fieldId]) === meaning(prior[invariant.fieldId]))
            continue;
        const refusal = await invariant.check(client, {
            recordId,
            prior,
            value: patch[invariant.fieldId],
        });
        if (refusal !== null)
            return refusal;
    }
    return null;
}
