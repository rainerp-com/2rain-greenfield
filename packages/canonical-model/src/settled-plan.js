const settled = new WeakMap();
function freezeAll(value) {
    if (typeof value !== 'object' || value === null)
        return;
    Object.freeze(value);
    Object.values(value).forEach(freezeAll);
}
/** From now on this plan never changes, so what comes of it may be kept. */
export function settledPlan(plan) {
    if (!settled.has(plan)) {
        freezeAll(plan);
        settled.set(plan, {});
    }
    return plan;
}
/** What is kept of a settled plan; nothing of one that may still change. */
export const workedOutOf = (plan) => typeof plan === 'object' && plan !== null ? settled.get(plan) : undefined;
