import { AsyncLocalStorage } from 'node:async_hooks';
/** Carry the ingress monotonic budget across authentication, policy and provider transactions. */
export const requestDeadline = new AsyncLocalStorage();
/**
 * FIND-AND-NOTICE-1: `work`, or null when it takes longer than this. Every
 * statement it starts ends with the time too, so nothing goes on for nobody.
 */
export async function withinTime(milliseconds, work, now = () => performance.now()) {
    const outer = requestDeadline.getStore();
    const end = now() + milliseconds;
    const remaining = () => Math.max(1, Math.floor(Math.min(end - now(), outer?.() ?? Infinity)));
    let timer;
    const over = new Promise((resolve) => {
        timer = setTimeout(resolve, remaining(), null);
    });
    return Promise.race([
        requestDeadline.run(remaining, () => work(remaining)),
        over,
    ]).finally(() => clearTimeout(timer));
}
