import { AsyncLocalStorage } from 'node:async_hooks';

/** Carry the ingress monotonic budget across authentication, policy and provider transactions. */
export const requestDeadline = new AsyncLocalStorage<() => number>();

/**
 * FIND-AND-NOTICE-1: `work`, or null when it takes longer than this. Every
 * statement it starts ends with the time too, so nothing goes on for nobody.
 */
export async function withinTime<T>(
  milliseconds: number,
  work: (remaining: () => number) => Promise<T>,
  now: () => number = () => performance.now(),
): Promise<T | null> {
  const outer = requestDeadline.getStore();
  const end = now() + milliseconds;
  const remaining = () =>
    Math.max(1, Math.floor(Math.min(end - now(), outer?.() ?? Infinity)));
  let timer: NodeJS.Timeout | undefined;
  const over = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, remaining(), null);
  });
  return Promise.race([
    requestDeadline.run(remaining, () => work(remaining)),
    over,
  ]).finally(() => clearTimeout(timer));
}
