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
  /** The time of the database for everybody together: so much for a rush, and
   * in one that lasts so much of every second comes back. While it is used up
   * there is one question of each kind at a time, so that staff keep the
   * machine. */
  rushMs: 3_000,
  lasting: 0.5,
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

export function siteGate(
  limits: Limits = SITE_LIMITS,
  /** Never the time of day, which can jump. */
  now: () => number = () => performance.now(),
): SiteGate {
  const counts = new Map<string, number>();
  const open = new Map<string, number>();
  const halls = {
    page: { running: 0, queue: [] as (() => void)[] },
    picture: { running: 0, queue: [] as (() => void)[] },
  };
  let left = limits.rushMs;
  let seen = now();
  /** How many of a kind may run now. Each that runs uses the time up, and what
   * lasts of it comes back. Asked before each change of what runs. */
  const roomFor = (asked: SiteAsked): number => {
    const at = now();
    const running = halls.page.running + halls.picture.running;
    left += (at - seen) * (limits.lasting - running);
    left = Math.min(limits.rushMs, Math.max(0, left));
    seen = at;
    return left > 0 ? limits[asked].atOnce : 1;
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
      const held = open.get(key) ?? 0;
      if (
        held >= most.open ||
        !counted([
          [key, most.address],
          ...(network ? [[`${asked} ${network}`, most.network] as const] : []),
        ])
      )
        return null;
      open.set(key, held + 1);
      const leave = () => {
        const others = open.get(key)! - 1;
        if (others) open.set(key, others);
        else open.delete(key);
      };
      const hall = halls[asked];
      if (hall.running >= roomFor(asked)) {
        const come =
          hall.queue.length < most.waiting &&
          (await new Promise<boolean>((resolve) => {
            const next = () => {
              clearTimeout(late);
              hall.running += 1;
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
        const room = roomFor(asked);
        hall.running -= 1;
        // Whoever waited longest comes next, as many as there is room for.
        while (hall.running < room && hall.queue.length) hall.queue.shift()!();
      };
    },
  };
}
