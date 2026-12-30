/**
 * OUTSIDE-1, the public site (docs/design-notes/OUTSIDE-1-SITE.md, section 5):
 * how often one address may ask, and how many questions the database gets at
 * once from everybody. It is counted here, before the database is asked.
 *
 * What it knows of a visitor is a count beside their address, in the memory of
 * this process, and how long the database worked for it: gone with the minute it
 * is for, never in a log or a table.
 */
export const SITE_LIMITS = Object.freeze({
  /** `address`, `network`: in a minute. `open`: of one address at the same time,
   * waiting or being answered, so that nobody fills the queue for all. `atOnce`
   * and `waiting`: of everybody. `guest`: of one guest, whom the database knows;
   * they are not counted by the address, but all guests of one address may ask
   * no more than `guests` together. What is asked of a basket counts for the
   * guest and for the address. */
  page: {
    guest: 60,
    guests: 600,
    address: 120,
    network: 600,
    open: 10,
    atOnce: 4,
    waiting: 50,
  },
  picture: {
    guest: 300,
    guests: 3_000,
    address: 600,
    network: 3_000,
    open: 30,
    atOnce: 2,
    waiting: 50,
  },
  basket: {
    guest: 30,
    address: 120,
    network: 600,
    open: 10,
    atOnce: 2,
    waiting: 50,
  },
  /** New guests in an hour, and of the whole site in a day. Once half of the day
   * is used up, an address and a network have a tenth of their own number, so
   * that a few cannot use up what is left for all. */
  begun: { address: 20, network: 60, hourMs: 3_600_000, day: 2_000 },
  /** The time of the database for everybody together: so much for a rush, and
   * in one that lasts so much of every second comes back. While it is used up
   * there is one question of each kind at a time, so that staff keep the
   * machine. */
  rushMs: 3_000,
  lasting: 0.5,
  minuteMs: 60_000,
  /** Longer than one page may take of the database (ANSWER_MS of
   * site-http.ts), so that whoever is next in turn gets a place. */
  waitMs: 3_000,
  /** So many addresses are counted; what comes after them in the same minute is
   * held by `atOnce` alone, so that no flood fills the memory. */
  counted: 50_000,
});
export type SiteAsked = 'page' | 'picture' | 'basket';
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
  /** A place for one question, given back by what it answers; null: too many.
   * `guest`: only of a key that the database knows, else whoever makes up keys
   * would be somebody new each time. */
  enter(
    asked: SiteAsked,
    address: string,
    guest?: string | null,
  ): Promise<(() => void) | null>;
  /** One guest more of this address, or null: too many. What it answers takes
   * that back, where none was made. */
  begin(address: string): (() => void) | null;
}
/** One question that runs or waits. For whose address and network its time is
 * counted: the network of an IPv4 address is the address itself. */
interface Question {
  readonly own: string;
  readonly network: string;
  /** Whose it is among those of one address: the guest, or the address. */
  readonly guest: string;
  /** Whether it got a place. */
  readonly answer: (came: boolean) => void;
}

export function siteGate(
  limits: Limits = SITE_LIMITS,
  /** Never the time of day, which can jump. */
  now: () => number = () => performance.now(),
): SiteGate {
  /** Of an address or a network in this minute: how often it asked, and how
   * long the database worked for it. */
  const counts = new Map<string, { asked: number; ms: number }>();
  const open = new Map<string, number>();
  const hall = () => ({
    running: new Set<Question>(),
    queue: [] as Question[],
  });
  const halls = { page: hall(), picture: hall(), basket: hall() };
  /** Of an address or a network in this hour, and of all in this day. */
  const begun = new Map<string, number>();
  let today = 0;
  /** Whether a day runs: it begins with its first guest and ends once. */
  let dayRuns = false;
  let left = limits.rushMs;
  let seen = now();
  /** How many of a kind may run now. Each that runs uses the time up, and what
   * lasts of it comes back. Asked before each change of what runs. */
  const roomFor = (asked: SiteAsked): number => {
    const at = now();
    const running = Object.values(halls).reduce(
      (sum, one) => sum + one.running.size,
      0,
    );
    left += (at - seen) * (limits.lasting - running);
    left = Math.min(limits.rushMs, Math.max(0, left));
    seen = at;
    return left > 0 ? limits[asked].atOnce : 1;
  };
  const count = (key: string, asked: number, ms: number): void => {
    // The minute begins with the first question, and all of it is forgotten
    // with its end, also when nobody asks any more.
    if (counts.size === 0)
      setTimeout(() => counts.clear(), limits.minuteMs).unref();
    const one = counts.get(key);
    if (one) {
      one.asked += asked;
      one.ms += ms;
    } else if (counts.size < limits.counted) counts.set(key, { asked, ms });
  };
  /** Whether it is one of those that may still ask in this minute. */
  const counted = (all: readonly (readonly [string, number])[]): boolean => {
    if (all.some(([key, most]) => (counts.get(key)?.asked ?? 0) >= most))
      return false;
    for (const [key] of all) count(key, 1, 0);
    return true;
  };
  /** Who waits, in the order in which they get a place: an address that has
   * another question running or waiting before this one comes after all that
   * have none; then whose network, and whose address, the database worked for
   * least in this minute; and then who came first. So nobody who asks all they
   * may keeps the others from their page. Guests of one address stand in turn
   * among themselves alone, by the same: whoever makes many of them gets no more
   * turns than one. */
  const inTurn = (asked: SiteAsked): Question[] => {
    const { running, queue } = halls[asked];
    const met = new Set(
      [...running].flatMap(({ own, guest }) => [own, `${own} ${guest}`]),
    );
    return queue
      .map((question, came) => {
        const mine = `${question.own} ${question.guest}`;
        const [others, others2] = [question.own, mine].map((key) =>
          Number(met.has(key)),
        ) as [number, number];
        met.add(question.own).add(mine);
        const [network, own, guest] = [
          question.network,
          question.own,
          question.guest,
        ].map((key) => counts.get(key)?.ms ?? 0) as [number, number, number];
        return { question, by: [others, network, own, others2, guest, came] };
      })
      .sort((a, b) => {
        const at = a.by.findIndex((one, n) => one !== b.by[n]);
        return a.by[at]! - b.by[at]!;
      })
      .map(({ question }) => question);
  };
  /** Who leaves a queue that is full: of the network, and in it of the address,
   * that has the most waiting there, the last in turn. */
  const tooManyOf = (asked: SiteAsked): Question => {
    let among = inTurn(asked);
    for (const by of ['network', 'own'] as const) {
      const waiting = Map.groupBy(among, (question) => question[by]);
      const most = Math.max(...[...waiting.values()].map((all) => all.length));
      among = among.filter(
        (question) => waiting.get(question[by])!.length === most,
      );
    }
    return among.at(-1)!;
  };
  const outOfQueue = (asked: SiteAsked, question: Question): void => {
    const { queue } = halls[asked];
    queue.splice(queue.indexOf(question), 1);
  };
  /** Gives the free places away, as many as there is room for. */
  const fill = (asked: SiteAsked, room: number): void => {
    const { running, queue } = halls[asked];
    while (running.size < room && queue.length) {
      const next = inTurn(asked)[0]!;
      outOfQueue(asked, next);
      running.add(next);
      next.answer(true);
    }
  };

  return {
    enter: async (asked, address, known = null) => {
      const most = limits[asked];
      const sources = sourcesOf(address);
      const own = `${asked} ${sources.own}`;
      const network = sources.network ? `${asked} ${sources.network}` : own;
      const guest = known === null ? own : `${asked} guest ${known}`;
      const held = open.get(own) ?? 0;
      if (
        held >= most.open ||
        !counted([
          ...(guest === own ? [] : [[guest, most.guest] as const]),
          guest !== own && 'guests' in most
            ? [`${own} guests`, most.guests]
            : [own, most.address],
          ...(network === own ? [] : [[network, most.network] as const]),
        ])
      )
        return null;
      open.set(own, held + 1);
      const leave = () => {
        const others = open.get(own)! - 1;
        if (others) open.set(own, others);
        else open.delete(own);
      };
      const { running, queue } = halls[asked];
      let question!: Question;
      let late: NodeJS.Timeout | undefined;
      const came = new Promise<boolean>((resolve) => {
        question = { own, network, guest, answer: resolve };
      });
      queue.push(question);
      fill(asked, roomFor(asked));
      if (queue.length > most.waiting) {
        const last = tooManyOf(asked);
        outOfQueue(asked, last);
        last.answer(false);
      }
      if (queue.includes(question))
        late = setTimeout(() => {
          if (!queue.includes(question)) return;
          outOfQueue(asked, question);
          question.answer(false);
        }, limits.waitMs);
      const placed = await came;
      clearTimeout(late);
      if (!placed) {
        leave();
        return null;
      }
      const from = now();
      return () => {
        leave();
        const room = roomFor(asked);
        running.delete(question);
        for (const key of new Set([own, network, guest]))
          count(key, 0, now() - from);
        fill(asked, room);
      };
    },
    begin: (address) => {
      const { hourMs, day, ...most } = limits.begun;
      const { own, network } = sourcesOf(address);
      const share = today * 2 >= day ? 0.1 : 1;
      const all = [
        [own, most.address * share] as const,
        ...(network ? [[network, most.network * share] as const] : []),
      ];
      if (
        today >= day ||
        all.some(([key, number]) => (begun.get(key) ?? 0) >= number)
      )
        return null;
      if (begun.size === 0) setTimeout(() => begun.clear(), hourMs).unref();
      if (!dayRuns) {
        dayRuns = true;
        setTimeout(() => {
          today = 0;
          dayRuns = false;
        }, 24 * hourMs).unref();
      }
      const add = (by: number) => {
        today = Math.max(0, today + by);
        for (const [key] of all)
          begun.set(key, Math.max(0, (begun.get(key) ?? 0) + by));
      };
      add(1);
      return () => add(-1);
    },
  };
}
