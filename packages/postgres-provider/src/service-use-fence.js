/** Whose use is another one now; a fence that cannot tell throws any error. */
export class StaleUseError extends Error {
    recordIds;
    constructor(message, recordIds) {
        super(message);
        this.recordIds = recordIds;
    }
}
const fences = new Map();
export function registerServiceUseFence(binding, fence) {
    const prior = fences.get(binding);
    if (prior && prior !== fence)
        throw new Error(`Service-use binding ${binding} has two fences`);
    fences.set(binding, fence);
}
/** The fence for a read-model binding, or undefined when no provider
 * registered one (the consumer refuses). */
export function serviceUseFence(binding) {
    return fences.get(binding);
}
const sameThings = new Map();
export function registerServiceUseSameThings(binding, same) {
    const prior = sameThings.get(binding);
    if (prior && prior !== same)
        throw new Error(`Service-use binding ${binding} has two answers`);
    sameThings.set(binding, same);
}
/** The provider's answer, or undefined when none registered one: then a
 * consumer cannot tell, and says so by taking it for another thing. */
export const serviceUseSameThings = (binding) => sameThings.get(binding);
/**
 * SEVERAL-UNITS-1: the fences of several lines as each provider wants them: all
 * its owners in ONE call, because it locks them in an order of its own. Taken
 * line by line, two writers that share two of them could each hold one and wait
 * for the other. Providers in the order of their names, but for the last ones,
 * whose lock is always the last one taken; `null` when one owner was read at
 * two cursors: then one of them has moved.
 */
export function useFencesTogether(uses, last = []) {
    const byBinding = new Map();
    for (const { binding, queryId, entityId, recordId, cursor } of uses) {
        const owners = byBinding.get(binding) ?? new Map();
        byBinding.set(binding, owners);
        const key = JSON.stringify([entityId, recordId]);
        const known = owners.get(key);
        if (known && known.cursor !== cursor)
            return null;
        owners.set(key, { queryId, entityId, recordId, cursor });
    }
    const place = (binding) => (last.includes(binding) ? 1 : 0);
    return [...byBinding]
        .sort(([a], [b]) => place(a) - place(b) || (a < b ? -1 : 1))
        .map(([binding, owners]) => [
        binding,
        [...owners.values()].sort((a, b) => a.recordId < b.recordId ? -1 : 1),
    ]);
}
