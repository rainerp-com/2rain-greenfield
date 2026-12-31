/**
 * FIRST-GUESS-1: the exam on the first day, without a program: what is handed
 * over, what is asked and how the right answers are counted. It reaches no
 * database, so a unit test holds it.
 */
import {
  balances,
  isMoney,
  isPaper,
  legsOf,
  papersOpen,
  said,
  together,
  type Books,
  type Event,
  type Month,
} from './month.js';

/** The books as an old program hands them over on the last day. */
export function handedOver(books: Books): Books {
  const open = papersOpen(books, books.events);
  const owed = new Set(
    [...open].flatMap(([key, { open: left }]) => (left ? [key] : [])),
  );
  const papers = books.events.flatMap((event): Event[] => {
    const { mistake: _planted, ...kept } = event;
    void _planted;
    if (isPaper(event)) return owed.has(event.key) ? [kept as Event] : [];
    // Part of an open paper may have been paid.
    if (!isMoney(event)) return [];
    const on = Object.fromEntries(
      Object.entries(event.on).filter(([key]) => owed.has(key)),
    );
    return Object.keys(on).length ? [{ ...kept, on } as Event] : [];
  });
  const rest = together([
    balances(books, books.events),
    ...papers.map((event) =>
      Object.fromEntries(
        Object.entries(legsOf(books, event)).map(([code, net]) => [code, -net]),
      ),
    ),
  ]);
  return {
    ...books,
    events: [
      {
        do: 'journal',
        date: books.closedThrough,
        memo: 'Balances of the old program',
        lines: Object.entries(rest).map(
          ([code, net]) =>
            [code, net > 0 ? 'D' : 'C', said(Math.abs(net))] as const,
        ),
      },
      ...papers,
    ],
  };
}

/** What only the five months could answer is not asked. */
const ONLY_FROM_BEFORE = [
  'bill-that-never-came',
  'planted-mistake-1',
  'planted-mistake-2',
];
export const firstMonth = (month: Month): Month => ({
  ...month,
  items: month.items.filter(
    ({ trap }) => !trap || !ONLY_FROM_BEFORE.includes(trap),
  ),
  questions: [],
  leftOut: ONLY_FROM_BEFORE,
});

/** By what is spoken about: the one account it goes to beside the bank or the
 * card, or the one its paper is booked on. What has several is not here. */
export function rightAccounts(
  books: Books,
  month: Month,
): ReadonlyMap<string, string> {
  const right = new Map<string, string>();
  const only = (about: string, codes: readonly string[]) => {
    const all = [...new Set(codes)];
    if (all.length === 1) right.set(about, all[0]!);
  };
  for (const { about, events = [], after = [] } of month.items) {
    const all = [...events, ...after];
    for (const name of about) {
      const [kind, id] = name.split(' ');
      if (kind === 'line') {
        const own = month.bank.lines.some((line) => line.id === id)
          ? month.bank.account
          : month.card.account;
        only(
          name,
          Object.keys(
            together(all.map((event) => legsOf(books, event))),
          ).filter((code) => code !== own),
        );
      } else if (kind === 'paper')
        only(
          name,
          all.flatMap((event) =>
            event.do === 'bill'
              ? event.lines.map(({ account }) => account)
              : [],
          ),
        );
    }
  }
  return right;
}

export interface Proposal {
  readonly about: string;
  /** Null: the program proposed nothing. */
  readonly account: string | null;
  readonly why: string | null;
}
export interface Share {
  /** Things with one right account, asked about or not. */
  readonly of: number;
  readonly askedAbout: number;
  readonly proposed: number;
  readonly right: number;
  /** Of what was proposed. */
  readonly rightPercent: number;
  readonly wrong: readonly {
    readonly about: string;
    readonly is: string;
    readonly right: string;
  }[];
}
/** The aim of the owner's plan. */
export const AIM_PERCENT = 80;
export function shareOf(
  books: Books,
  month: Month,
  proposals: readonly Proposal[],
): Share {
  const right = rightAccounts(books, month);
  // The first answer counts; a second one would be a second try.
  const first = new Map<string, Proposal>();
  for (const one of proposals)
    if (right.has(one.about) && !first.has(one.about))
      first.set(one.about, one);
  const made = [...first.values()].filter(({ account }) => account !== null);
  const wrong = made.filter(
    ({ about, account }) => right.get(about) !== account,
  );
  const good = made.length - wrong.length;
  return {
    of: right.size,
    askedAbout: first.size,
    proposed: made.length,
    right: good,
    rightPercent: made.length
      ? Math.floor((good / made.length) * 1000) / 10
      : 0,
    wrong: wrong.map(({ about, account }) => ({
      about,
      is: account!,
      right: right.get(about)!,
    })),
  };
}
export const shareInWords = (share: Share): string =>
  [
    '## What the program proposed without a history',
    `${String(share.right)} of ${String(share.proposed)} proposals were right (${String(share.rightPercent)} %; ${String(AIM_PERCENT)} % is the aim). Asked about ${String(share.askedAbout)} of ${String(share.of)} things that have one right account; for ${String(share.askedAbout - share.proposed)} nothing was proposed.`,
    ...share.wrong.map(
      ({ about, is, right }) => `- ${about}: ${is}, right is ${right}`,
    ),
    '',
  ].join('\n');
