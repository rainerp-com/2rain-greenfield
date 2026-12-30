/**
 * OUTSIDE-1, the public site (docs/design-notes/OUTSIDE-1-SITE.md, section 5):
 * how often one address may ask, and how many questions the database gets at
 * once from everybody. It is counted here, before the database is asked.
 *
 * What it knows of a visitor is a count beside their address, in the memory of
 * this process: gone with the minute it is for, never in a log or a table.
 */
export const SITE_LIMITS = Object.freeze({
  /** `address`, `network`: in a minute. `open`: of one address at the same time,
   * waiting or being answered, so that nobody fills the queue for all. `atOnce`
   * and `waiting`: of everybody. */
  page: { address: 120, network: 600, open: 10, atOnce: 4, waiting: 50 },
  picture: { address: 600, network: 3_000, open: 30, atOnce: 2, waiting: 50 },
  minuteMs: 60_000,
  waitMs: 1_000,
  /** So many addresses are counted; what comes after them in the same minute is
   * held by `atOnce` alone, so that no flood fills the memory. */
  counted: 50_000,
});
export type SiteAsked = 'page' | 'picture';
type Numbers<T> = {
  readonly [K in keyof T]: T[K] extends number ? number : Numbers<T[K]>;
};
type Limits = Numbers<typeof SITE_LIMITS>;

/** Whom an address is counted as: an IPv6 network of 64 bits is one, for a
 * house has a whole one; and beside it the network of 48 bits it stands in. */
export function sourcesOf(address: string): {
  readonly own: string;
  readonly network: string | null;
} {
  if (!address.includes(':')) return { own: address, network: null };
  const [head = '', tail] = address
    .split('::')
    .map((part) => part.split(':').filter(Boolean));
  const groups = [
    ...head,
    ...Array.from(
      { length: tail ? 8 - head.length - tail.length : 0 },
      () => '0',
    ),
    ...(tail ?? []),
  ];
  return {
    own: `${groups.slice(0, 4).join(':')}/64`,
    network: `${groups.slice(0, 3).join(':')}/48`,
  };
}

export interface SiteGate {
  /** A place for one question, given back by what it answers; null: too many. */
  enter(asked: SiteAsked, address: string): Promise<(() => void) | null>;
}

export function siteGate(limits: Limits = SITE_LIMITS): SiteGate {
  const counts = new Map<string, number>();
  const open = new Map<string, number>();
  const halls = {
    page: { running: 0, queue: [] as (() => void)[] },
    picture: { running: 0, queue: [] as (() => void)[] },
  };
  /** Whether it is one of those that may still ask in this minute. */
  const counted = (all: readonly (readonly [string, number])[]): boolean => {
    if (all.some(([key, most]) => (counts.get(key) ?? 0) >= most)) return false;
    // The minute begins with the first question, and all of it is forgotten
    // with its end, also when nobody asks any more.
    if (counts.size === 0)
      setTimeout(() => counts.clear(), limits.minuteMs).unref();
    for (const [key] of all)
      if (counts.has(key) || counts.size < limits.counted)
        counts.set(key, (counts.get(key) ?? 0) + 1);
    return true;
  };

  return {
    enter: async (asked, address) => {
      const most = limits[asked];
      const { own, network } = sourcesOf(address);
      const key = `${asked} ${own}`;
      const now = open.get(key) ?? 0;
      if (
        now >= most.open ||
        !counted([
          [key, most.address],
          ...(network ? [[`${asked} ${network}`, most.network] as const] : []),
        ])
      )
        return null;
      open.set(key, now + 1);
      const leave = () => {
        const left = open.get(key)! - 1;
        if (left) open.set(key, left);
        else open.delete(key);
      };
      const hall = halls[asked];
      if (hall.running >= most.atOnce) {
        const come =
          hall.queue.length < most.waiting &&
          (await new Promise<boolean>((resolve) => {
            const next = () => {
              clearTimeout(late);
              resolve(true);
            };
            const late = setTimeout(() => {
              hall.queue.splice(hall.queue.indexOf(next), 1);
              resolve(false);
            }, limits.waitMs);
            hall.queue.push(next);
          }));
        if (!come) {
          leave();
          return null;
        }
      } else hall.running += 1;
      return () => {
        leave();
        // Whoever waited longest takes the place over.
        const next = hall.queue.shift();
        if (next) next();
        else hall.running -= 1;
      };
    },
  };
}
