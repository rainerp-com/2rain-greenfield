import { AsyncLocalStorage } from 'node:async_hooks';
const active = new AsyncLocalStorage();
export const runNumbering = (ask, run) => active.run(ask, run);
export function activeNumbering(entityId, recordId) {
    const ask = active.getStore();
    return ask?.entityId === entityId &&
        ask.recordId.toLowerCase() === recordId.toLowerCase()
        ? ask
        : undefined;
}
