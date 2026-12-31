/**
 * ACCRUE-1: what is expected and not here, worked out from what came. No I/O, no
 * record type, party or account by name: a THING is whatever a rule keeps apart
 * (a party with an account and a currency, or a record type), and its papers are
 * what came of it. Amounts are whole minor units on the side a cost stands on.
 *
 * One principle: what is offered for a month-end is what is owed at its last
 * day, so everything expected up to then less what stands in the books by that
 * day. A month whose paper stays away is therefore a row again at every later
 * month-end, until the paper comes or a person says that it will not.
 */
import { dayInMonth, monthOf, monthsOn } from './monthly-books.js';

/** What a company counts as regular. */
export interface NoBillYetNumbers {
  /** How many months are looked at. */
  readonly months: number;
  /** In how many of them it came at least. */
  readonly least: number;
  /** After this many months in a row without it, no new one is expected. */
  readonly stopAfter: number;
  /** Nothing below this amount, in minor units. */
  readonly from: bigint;
}
export const NO_BILL_YET_START = {
  months: 6,
  least: 5,
  stopAfter: 2,
  from: 0n,
} as const satisfies NoBillYetNumbers;
export const MOST_MONTHS_LOOKED_AT = 24;

/** Why the numbers do not hold together, in words, or null. */
export function noBillYetNumbersProblem(one: NoBillYetNumbers): string | null {
  const whole = (value: number, most: number) =>
    Number.isSafeInteger(value) && value >= 1 && value <= most;
  if (!whole(one.months, MOST_MONTHS_LOOKED_AT))
    return `Look back over 1 to ${String(MOST_MONTHS_LOOKED_AT)} months.`;
  if (!whole(one.least, one.months))
    return 'It cannot have come in more months than are looked at, and it has to have come in one at least.';
  if (!whole(one.stopAfter, one.months))
    return 'It stops after 1 month in a row without it, up to as many as are looked at.';
  return one.from < 0n ? 'The smallest amount is 0.00 or more.' : null;
}

export interface CamePaper {
  readonly id: string;
  /** Its day in the books; of a draft, the day it would stand on. */
  readonly day: string;
  /** Null for a type without money. Below zero: a credit, which lowers its month
   * and is no paper that came. */
  readonly amount: bigint | null;
  /** False: it is here and stands in no books yet. */
  readonly posted: boolean;
  /** What it says itself of the time it is for. */
  readonly period?: { readonly from: string; readonly to: string };
  /** The month a person said it is for. */
  readonly said?: string;
  readonly stood?: Stood;
}
/** What of it was in the books after each day something was booked on it, the
 * oldest first; absent: all of it, from its day on. The ledger dates what takes
 * a paper back on the day of the press, so until then the paper stood. */
export type Stood = readonly {
  readonly day: string;
  readonly amount: bigint;
}[];
/** What stood at the end of a day; null: nothing was booked on it by then. */
const stoodAt = (stood: Stood, day: string): bigint | null =>
  stood.findLast((one) => one.day <= day)?.amount ?? null;
/** Whether it is in the books at the end of a day. */
export const standsAt = (
  one: {
    readonly day: string;
    readonly posted?: boolean;
    readonly stood?: Stood;
  },
  day: string,
): boolean =>
  one.posted !== false &&
  (one.stood ? (stoodAt(one.stood, day) ?? 0n) !== 0n : one.day <= day);
/** As the books say it at the end of a day: without what was taken back by then.
 * One that is dated later is there as long as it stands today. */
function asOf<T extends { readonly day: string; readonly stood?: Stood }>(
  all: readonly T[],
  day: string,
): readonly T[] {
  return all.flatMap((one) => {
    if (!one.stood) return [one];
    const amount =
      one.day <= day ? stoodAt(one.stood, day) : one.stood.at(-1)?.amount;
    return amount ? [{ ...one, amount }] : [];
  });
}
/** An entry this engine drafted for one month of the thing at one month-end. */
export interface NoBillYetTake {
  readonly month: string;
  readonly end: string;
  readonly draftId: string;
  readonly state: 'draft' | 'posted';
  /** What it posted, or what was drafted. */
  readonly amount: bigint;
  /** What it was drafted for, whatever a person made of it. */
  readonly drafted?: bigint;
  /** It is in another currency than what is owed today. */
  readonly otherCurrency?: true;
  /** The opposite entry of the same day, which leaves nothing of it standing. */
  readonly opposite?: { readonly draftId: string; readonly posted: boolean };
  /** The way back of its last day is in the books. */
  readonly turnedBack: boolean;
}
/** An entry written by hand on the account of the thing, of no known party. */
export interface HandEntry {
  readonly entry: string;
  readonly day: string;
  readonly amount: bigint;
  /** It may be turned back, and counts for no month-end after that. */
  readonly stood?: Stood;
}
/** The entries by hand a person said were it, by the month they said it of. */
export type SaidByHand = ReadonlyMap<string, ReadonlySet<string>>;

const days = (from: string, to: string) =>
  Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
export const endOfMonth = (month: string) => dayInMonth(month, 31);

/** The month a stated period belongs to: the one with most of its days, the
 * earlier one of two that have as many. */
export function monthOfPeriod(period: {
  readonly from: string;
  readonly to: string;
}): string {
  let best = monthOf(period.from);
  let most = 0;
  for (
    let month = monthOf(period.from);
    month <= monthOf(period.to);
    month = monthsOn(month, 1)
  ) {
    const from = period.from > month ? period.from : month;
    const to = period.to < endOfMonth(month) ? period.to : endOfMonth(month);
    const held = days(from, to);
    if (held > most) [best, most] = [month, held];
  }
  return best;
}

const came = (paper: CamePaper) => paper.amount === null || paper.amount > 0n;
const byDay = (a: CamePaper, b: CamePaper) =>
  a.day < b.day ? -1 : a.day > b.day ? 1 : a.id < b.id ? -1 : 1;

/**
 * Whose month a paper is, for "missing" and for the average alike: what a person
 * said; its stated period; the oldest month we drafted that has none yet; the
 * empty month before, where its own has more papers than usual; else its own.
 * A credit stands in its own month.
 */
export const monthsOfPapers = (
  papers: readonly CamePaper[],
  drafted: ReadonlySet<string>,
  /** Months that wait for no paper: a person said so. */
  settled: ReadonlySet<string> = new Set(),
): ReadonlyMap<string, string> => placedPapers(papers, drafted, settled).months;
function placedPapers(
  papers: readonly CamePaper[],
  drafted: ReadonlySet<string>,
  settled: ReadonlySet<string>,
): {
  readonly months: ReadonlyMap<string, string>;
  /** More came in these months than usual, and one of them was taken for an
   * earlier month: a guess, which a person may know better. */
  readonly guessed: ReadonlyMap<string, readonly CamePaper[]>;
} {
  const guessed = new Map<string, readonly CamePaper[]>();
  const found = new Map<string, string>();
  const filled = new Set<string>();
  const place = (paper: CamePaper, month: string) => {
    found.set(paper.id, month);
    if (came(paper)) filled.add(month);
  };
  const free: CamePaper[] = [];
  for (const paper of [...papers].sort(byDay))
    if (paper.said) place(paper, paper.said);
    else if (paper.period) place(paper, monthOfPeriod(paper.period));
    else if (came(paper)) free.push(paper);
    else place(paper, monthOf(paper.day));
  const own = new Map<string, CamePaper[]>();
  for (const paper of free) {
    const month = monthOf(paper.day);
    own.set(month, [...(own.get(month) ?? []), paper]);
  }
  // How many come in a month as a rule: the middle one of the months that have
  // any, and of two middle ones the smaller.
  const counts = [...own.values()]
    .map((all) => all.length)
    .sort((a, b) => a - b);
  const usual = counts[Math.floor((counts.length - 1) / 2)] ?? 1;
  const first = [...own.keys(), ...filled].sort()[0];
  for (const [month, all] of [...own].sort(([a], [b]) => (a < b ? -1 : 1))) {
    let left = all.length;
    for (const paper of all) {
      const open = (one: string) => !filled.has(one) && !settled.has(one);
      const waiting = [...drafted]
        .filter((one) => one < month && open(one))
        .sort()[0];
      const before = monthsOn(month, -1);
      place(
        paper,
        waiting ??
          (left > usual && first !== undefined && before > first && open(before)
            ? before
            : month),
      );
      left -= 1;
    }
    if (all.length > usual && all.some(({ id }) => found.get(id) !== month))
      guessed.set(month, all);
  }
  return { months: found, guessed };
}

/** What came in the months before one, and what it comes to on average. */
export interface NoBillYetWhy {
  /** The months it came in, each with its papers; the oldest first. */
  readonly came: readonly {
    readonly month: string;
    readonly paperIds: readonly string[];
    readonly amount: bigint | null;
  }[];
  readonly looked: number;
  readonly average: bigint | null;
  readonly lowest: bigint | null;
  readonly highest: bigint | null;
}
/** Half up, for amounts that are never below zero in a month that came; the
 * other way round for one that is. */
const divided = (sum: bigint, by: bigint) =>
  sum >= 0n ? (2n * sum + by) / (2n * by) : -((-2n * sum + by) / (2n * by));

function whyOf(
  month: string,
  numbers: NoBillYetNumbers,
  byMonth: ReadonlyMap<string, readonly CamePaper[]>,
): { readonly why: NoBillYetWhy; readonly regular: boolean } {
  const found: NoBillYetWhy['came'][number][] = [];
  let missed = 0;
  for (let back = numbers.months; back >= 1; back -= 1) {
    const one = monthsOn(month, -back);
    // A draft has come, but no figure rests on it.
    const all = byMonth.get(one) ?? [];
    if (!all.some(came)) {
      missed += 1;
      continue;
    }
    missed = 0;
    const booked = all.filter(({ posted }) => posted);
    const money = booked.some(({ amount }) => amount !== null);
    found.push({
      month: one,
      paperIds: all.map(({ id }) => id),
      amount: money
        ? booked.reduce((sum, { amount }) => sum + (amount ?? 0n), 0n)
        : null,
    });
  }
  const amounts = found.flatMap(({ amount }) =>
    amount === null ? [] : [amount],
  );
  const sorted = [...amounts].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return {
    regular: found.length >= numbers.least && missed < numbers.stopAfter,
    why: {
      came: found,
      looked: numbers.months,
      average: amounts.length
        ? divided(
            amounts.reduce((sum, one) => sum + one, 0n),
            BigInt(amounts.length),
          )
        : null,
      lowest: sorted[0] ?? null,
      highest: sorted.at(-1) ?? null,
    },
  };
}

/** Numbered in the order a list shows them. */
export type NoBillYetState =
  /** Nothing is here and nothing is drafted: it can be drafted. */
  | 'missing'
  /** Both the paper and our entry are in this month. */
  | 'both'
  /** An entry by hand may be it: a person looks first. */
  | 'look'
  /** Posted, and something else may be the same: a person is asked. */
  | 'asks'
  /** The paper is here and in no books yet. */
  | 'here'
  /** Its usual day has passed and the month has not ended. */
  | 'soon'
  /** Drafted, not posted; `overtaken`: what it was drafted for has come. */
  | 'drafted'
  | 'overtaken'
  /** Posted; it turns back the day after, or waits to be turned back. */
  | 'stands'
  /** A person said that it is not expected, or which entry by hand was it. */
  | 'dismissed'
  /** More came than usual, and which month each is for was guessed. */
  | 'came';

export interface NoBillYetRow {
  /** The month it is for, and the month-end it is owed at. */
  readonly month: string;
  readonly end: string;
  readonly state: NoBillYetState;
  /** What a draft comes to, or what was drafted or posted. */
  readonly amount: bigint | null;
  readonly why: NoBillYetWhy;
  readonly take?: NoBillYetTake;
  /** The paper that has come: in time (`both`, `here`, `overtaken`), or dated
   * later than this month-end, which changes nothing here. */
  readonly paper?: CamePaper;
  readonly hand?: readonly HandEntry[];
  /** All that is owed at this month-end, beside what was drafted for it; null:
   * nobody can work it out. */
  readonly owed?: bigint | null;
  /** Drafted, and a person has said since that it does not come. */
  readonly unwanted?: true;
  /** `dismissed` by nobody: what surely is the same left nothing of it. */
  readonly takenOff?: true;
  /** `came`: the papers, each with the month it was taken for. */
  readonly placed?: readonly {
    readonly paper: CamePaper;
    readonly month: string;
  }[];
}

export interface OpenMonths {
  readonly today: string;
  readonly closedThrough: string | null;
  readonly booksStart: string | null;
}
export interface NoBillYetAsk extends OpenMonths {
  readonly numbers: NoBillYetNumbers;
  readonly papers: readonly CamePaper[];
  /** The newest take of each month and month-end whose draft is not archived. */
  readonly takes?: readonly NoBillYetTake[];
  /** Months a person said nothing comes for. */
  readonly dismissed?: ReadonlySet<string>;
  readonly said?: SaidByHand;
  /** From this month on nothing is expected: "for good". */
  readonly never?: string;
  readonly hand?: readonly HandEntry[];
}

export function noBillYetRows(ask: NoBillYetAsk): readonly NoBillYetRow[] {
  const { numbers, today, papers } = ask;
  const takes = ask.takes ?? [];
  const dismissed = ask.dismissed ?? new Set<string>();
  const said: SaidByHand = ask.said ?? new Map();
  const taken = takes
    .filter(({ opposite }) => !opposite?.posted)
    .map(({ month }) => month);
  /** Whose month each paper is, as the books stood at the end of a day. */
  const at = (lastDay: string) => {
    const byHand = [...said].map(([month, entries]) => ({
      month,
      entries: (ask.hand ?? []).filter(({ entry }) => entries.has(entry)),
    }));
    const settled = byHand.filter(({ entries }) =>
      entries.some((one) => standsAt(one, lastDay)),
    );
    // Written by hand and turned back since: it is owed again, as what we
    // drafted is.
    const again = byHand
      .filter(
        (one) =>
          !settled.includes(one) && !one.entries.some((e) => e.day > lastDay),
      )
      .map(({ month }) => month);
    const here = asOf(papers, lastDay);
    const { months, guessed } = placedPapers(
      here,
      new Set([...taken, ...again]),
      new Set([...dismissed, ...settled.map(({ month }) => month)]),
    );
    const byMonth = new Map<string, CamePaper[]>();
    for (const paper of [...here].sort(byDay)) {
      const month = months.get(paper.id)!;
      const all = byMonth.get(month);
      if (all) all.push(paper);
      else byMonth.set(month, [paper]);
    }
    return { months, guessed, byMonth, again: new Set(again) };
  };
  // Where nothing was ever taken back it is the same at every month-end.
  const moves = said.size > 0 || papers.some(({ stood }) => stood);
  const always = moves ? null : at(today);
  const now = monthOf(today);
  const begin = firstOpenMonth(ask);
  const rows: NoBillYetRow[] = [];
  // Owed at every month-end that is still open, and in the month that runs.
  for (let end = begin; end <= now; end = monthsOn(end, 1)) {
    const lastDay = endOfMonth(end);
    const ended = lastDay < today;
    const { months, guessed, byMonth, again } = always ?? at(lastDay);
    const own = new Set([...takes.map(({ month }) => month), ...again]);
    for (let back = numbers.months; back >= 0; back -= 1)
      own.add(monthsOn(end, -back));
    for (const month of [...own].sort()) {
      if (month > end) continue;
      const { why, regular } = whyOf(month, numbers, byMonth);
      const mine = takes.filter(
        (one) => one.month === month && one.end === end,
      );
      const carried =
        again.has(month) ||
        takes.some((one) => one.month === month && one.end < end);
      const never = ask.never !== undefined && month >= ask.never;
      const row = (
        state: NoBillYetState,
        more: Partial<NoBillYetRow> = {},
      ): void => {
        rows.push({ month, end, state, amount: why.average, why, ...more });
      };
      const all = (byMonth.get(month) ?? []).filter(came);
      const inTime = all.filter(({ day }) => day <= lastDay);
      const booked = inTime.find(({ posted }) => posted);
      const later = all.find(({ day }) => day > lastDay);
      const unwanted = dismissed.has(month) || never;
      const live = mine.filter(({ opposite }) => !opposite?.posted);
      for (const take of live) {
        // One that is here as a draft would stand in this month as well.
        const paper = booked ?? inTime[0] ?? later;
        row(
          take.state === 'draft'
            ? inTime[0] || unwanted
              ? 'overtaken'
              : 'drafted'
            : booked
              ? 'both'
              : 'stands',
          {
            amount: take.amount,
            take,
            ...(paper && { paper }),
            ...(unwanted && { unwanted }),
          },
        );
      }
      if (live.length) continue;
      if (booked) {
        const unsure = month === end && guessed.get(month);
        if (unsure)
          row('came', {
            amount: all.some(({ amount }) => amount !== null)
              ? all.reduce((sum, { amount }) => sum + (amount ?? 0n), 0n)
              : null,
            placed: unsure.map((paper) => ({
              paper,
              month: months.get(paper.id)!,
            })),
          });
        continue;
      }
      // Before the first paper there was nothing to miss; what was drafted once
      // stays owed until its paper comes or a person says otherwise.
      if (!carried && !mine.length && !regular) continue;
      if (unwanted) {
        if (ended) row('dismissed');
        continue;
      }
      if (why.average !== null && why.average < numbers.from && !carried)
        continue;
      if (!ended) {
        // Of the month that runs only its own paper is waited for.
        if (month === end && !inTime[0] && usualDayPassed(why, papers, today))
          row('soon');
        continue;
      }
      if (inTime[0]) {
        row('here', { paper: inTime[0] });
        continue;
      }
      const was = standingWas(ask.hand, said.get(month), lastDay);
      if (was) {
        row('dismissed', { hand: [was] });
        continue;
      }
      const hand = mayBe(ask.hand, month, lastDay, said);
      if (hand.length) row('look', { hand, ...(later && { paper: later }) });
      else row('missing', later && { paper: later });
    }
  }
  return rows;
}
/** The entry a person said was it, while it is in the books. */
const standingWas = (
  hand: readonly HandEntry[] | undefined,
  entries: ReadonlySet<string> | undefined,
  lastDay: string,
) => hand?.find((one) => entries?.has(one.entry) && standsAt(one, lastDay));
/** Entries by hand since a month that stand at a day and may be it. */
export const mayBe = <T extends HandEntry>(
  hand: readonly T[] | undefined,
  since: string,
  lastDay: string,
  said: SaidByHand,
) => {
  const known = new Set([...said.values()].flatMap((all) => [...all]));
  return asOf(hand ?? [], lastDay).filter(
    ({ entry, day, amount }) =>
      amount > 0n && day >= since && day <= lastDay && !known.has(entry),
  );
};
/** The first month whose books are open, as far back as anything is looked at. */
export function firstOpenMonth({
  today,
  closedThrough,
  booksStart,
}: OpenMonths) {
  return [
    monthsOn(monthOf(today), -MOST_MONTHS_LOOKED_AT),
    ...(closedThrough === null ? [] : [monthOf(dayAfter(closedThrough))]),
    ...(booksStart === null ? [] : [monthOf(booksStart)]),
  ]
    .sort()
    .at(-1)!;
}
const dayAfter = (day: string) =>
  new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10);

/** The latest day of a month it came on, of the months that were looked at. */
function usualDayPassed(
  why: NoBillYetWhy,
  papers: readonly CamePaper[],
  today: string,
): boolean {
  const ids = new Set(why.came.flatMap(({ paperIds }) => paperIds));
  const latest = papers
    .filter(({ id }) => ids.has(id))
    .map(({ day }) => day.slice(8))
    .sort()
    .at(-1);
  return latest !== undefined && today.slice(8) > latest;
}

// ---- What the company did, and what a paper says of its period --------------

/** What is owed for one thing at the last day of a month, by what stands in the
 * books by then. */
export interface OwedThing extends OpenMonths {
  readonly from: bigint;
  /** The month it is owed for, at a month-end; null: not at that one. */
  readonly monthAt: (end: string) => string | null;
  /** Null: something was billed, and nobody can work out how much is left. */
  readonly owedAt: (lastDay: string) => bigint | null;
  /** Where something that stood there is the same, or may be: what would be owed
   * without it. Null: there is nothing of the kind. */
  readonly without?: (lastDay: string) => bigint | null;
  /** Its papers, for what a row says of one. */
  readonly papers: readonly CamePaper[];
  /** By their month-end: an entry that stands keeps its row, whatever became of
   * what it was made for. */
  readonly takes: readonly NoBillYetTake[];
  /** Whether a person said that nothing comes, at a month-end. */
  readonly dismissed: (end: string) => boolean;
  /** Entries by hand that may be it, or were said to be, at a month-end. */
  readonly hand?: (end: string) => readonly HandEntry[];
  /** Since which month an entry by hand may be it, at a month-end. */
  readonly handSince?: (end: string) => string;
  /** The entries a person said were it, of a month. */
  readonly said?: (month: string) => ReadonlySet<string> | undefined;
}
const NO_MONTHS: NoBillYetWhy = {
  came: [],
  looked: 0,
  average: null,
  lowest: null,
  highest: null,
};
/** The same principle for a thing whose amount is known and not guessed. */
export function owedRows(ask: OwedThing): readonly NoBillYetRow[] {
  const rows: NoBillYetRow[] = [];
  let told = false;
  for (
    let end = firstOpenMonth(ask);
    endOfMonth(end) < ask.today;
    end = monthsOn(end, 1)
  ) {
    const lastDay = endOfMonth(end);
    const known = ask.monthAt(end);
    const month = known ?? end;
    const owed = known === null ? 0n : ask.owedAt(lastDay);
    const live = ask.takes.filter(
      (one) => one.end === end && !one.opposite?.posted,
    );
    const papers = [...ask.papers].sort(byDay);
    const inTime = papers.filter((one) =>
      one.posted ? standsAt(one, lastDay) : one.day <= lastDay,
    );
    const later = asOf(papers, lastDay).find(({ day }) => day > lastDay);
    const add = (
      state: NoBillYetState,
      amount: bigint | null,
      more: Partial<NoBillYetRow> = {},
    ) => {
      rows.push({ month, end, state, amount, why: NO_MONTHS, ...more });
    };
    const unwanted = ask.dismissed(end);
    const without = ask.without?.(lastDay) ?? null;
    for (const take of live) {
      const drafted = take.drafted ?? take.amount;
      // Posted, and nothing speaks against it but what nobody can know: it
      // stands, and the row asks, until a person says that it is the same.
      const asks =
        take.state === 'posted' &&
        owed === null &&
        without !== null &&
        without >= drafted &&
        !unwanted;
      const less =
        take.otherCurrency === true ||
        (!asks && (owed === null || owed < drafted));
      const paper =
        inTime.findLast(({ posted }) => posted) ??
        inTime[0] ??
        (less ? undefined : later);
      add(
        take.state === 'draft'
          ? less || unwanted || inTime.some(({ posted }) => !posted)
            ? 'overtaken'
            : 'drafted'
          : less
            ? 'both'
            : asks
              ? 'asks'
              : 'stands',
        take.amount,
        {
          take,
          owed,
          ...(paper && { paper }),
          ...(unwanted && { unwanted }),
        },
      );
    }
    if (live.length) continue;
    if (owed !== null && (owed <= 0n || owed < ask.from)) {
      // Taken off whole it still says so, once: it may be something else.
      if (!told && without !== null && without > 0n && without >= ask.from) {
        told = true;
        add('dismissed', owed, { takenOff: true });
      }
      continue;
    }
    if (unwanted) {
      add('dismissed', owed);
      continue;
    }
    const said = ask.said?.(month);
    const byHand = ask.hand?.(end);
    const was = standingWas(byHand, said, lastDay);
    if (was) {
      add('dismissed', owed, { hand: [was] });
      continue;
    }
    if (owed === null) {
      const paper = inTime.findLast(({ posted }) => posted);
      add('look', null, paper && { paper });
      continue;
    }
    const waiting = inTime.find(({ posted }) => !posted);
    if (waiting) {
      add('here', owed, { paper: waiting });
      continue;
    }
    const hand = mayBe(
      byHand,
      ask.handSince?.(end) ?? month,
      lastDay,
      new Map(said ? [[month, said]] : []),
    );
    const paper = later && { paper: later };
    if (hand.length) add('look', owed, { hand, ...paper });
    else add('missing', owed, paper);
  }
  return rows;
}

/** An exact decimal, as units and how many places they have. */
const decimal = (text: string) => {
  const [, sign = '', whole = '0', part = ''] =
    /^(-?)(\d+)(?:\.(\d+))?$/u.exec(text) ?? [];
  const units = BigInt(whole + part);
  return { units: sign ? -units : units, places: part.length };
};
/** A quantity at a price in minor units, rounded half up once. */
export function atPrice(
  quantity: string,
  price: string,
  minorUnit: number,
): bigint {
  const [a, b] = [decimal(quantity), decimal(price)];
  const places = a.places + b.places;
  const units = a.units * b.units;
  return places <= minorUnit
    ? units * 10n ** BigInt(minorUnit - places)
    : divided(units, 10n ** BigInt(places - minorUnit));
}
/** One quantity less others, exact. */
export function lessQuantities(from: string, less: readonly string[]): string {
  const all = [from, ...less].map(decimal);
  const places = Math.max(...all.map((one) => one.places));
  const [first = 0n, ...rest] = all.map(
    (one) => one.units * 10n ** BigInt(places - one.places),
  );
  const left = rest.reduce((sum, one) => sum - one, first);
  const digits = String(left < 0n ? -left : left).padStart(places + 1, '0');
  const at = digits.length - places;
  return `${left < 0n ? '-' : ''}${digits.slice(0, at)}${places ? `.${digits.slice(at)}` : ''}`;
}

/** A paper that names finished work: how much of it, and for how much. */
export interface WorkBill extends CamePaper {
  readonly amount: bigint;
  readonly quantity?: string;
  /** Its amount is of another currency than the work's. */
  readonly otherCurrency?: true;
}
/** What is left of finished work after these papers: the quantity that is left
 * at its price where every paper says one, else its amount less theirs. Null: a
 * paper in another currency says no quantity, so nobody can work it out. */
export function leftOfWork(
  work: {
    readonly amount: bigint;
    readonly priced?: { readonly quantity: string; readonly price: string };
  },
  bills: readonly WorkBill[],
  minorUnit: number,
): bigint | null {
  const { priced } = work;
  const quantities = bills.flatMap(({ quantity }) => quantity ?? []);
  if (priced && quantities.length === bills.length) {
    const left = lessQuantities(priced.quantity, quantities);
    return left.startsWith('-') ? 0n : atPrice(left, priced.price, minorUnit);
  }
  if (bills.some(({ otherCurrency }) => otherCurrency)) return null;
  const left = bills.reduce((sum, { amount }) => sum - amount, work.amount);
  return left > 0n ? left : 0n;
}

/** What of a paper's cost belongs to the days up to one, by all its days: the
 * floor of the running total, as costs are spread over months (0294). */
export function earnedThrough(
  { from, to, amount }: { from: string; to: string; amount: bigint },
  lastDay: string,
): bigint {
  if (lastDay < from) return 0n;
  if (lastDay >= to) return amount;
  return (amount * BigInt(days(from, lastDay))) / BigInt(days(from, to));
}

/** A paper that says its days, as the books hold it. */
export interface DaysPaper {
  readonly id: string;
  /** Its day in the books. */
  readonly day: string;
  readonly from: string;
  readonly to: string;
  /** What it comes to; of one that was taken back, what it came to. */
  readonly amount: bigint;
  /** It ends at 0.00 where the paper was taken back. */
  readonly stood?: Stood;
}
/** Papers that were in the books at the end of a day, for days that this one
 * says too, and were taken back since: this one may stand for them. */
export interface TakenBack<T extends DaysPaper> {
  readonly papers: readonly T[];
  /** What of it is owed beside them, never below zero; null: which one stands
   * for which is not known, so nobody can work it out. */
  readonly owed: bigint | null;
  /** Those that were taken back while our own entry for them still stands. */
  readonly entered?: readonly T[];
}
/**
 * What of a paper is owed at the last day of a month. A paper that was taken
 * back and entered again is one cost: what the first one left in the books at
 * that day is taken off. That is certain only where the two say the same days,
 * and each can be meant by the other alone.
 */
export function owedBeside<T extends DaysPaper>(
  one: T,
  /** All of the same party, account and currency, this one among them. */
  all: readonly T[],
  lastDay: string,
  /** Whether our own entry for one of them stands at that day. */
  hasEntry: (old: T) => boolean = () => false,
): TakenBack<T> {
  if (one.day <= lastDay) return { papers: [], owed: 0n };
  const earned = earnedThrough(one, lastDay);
  const overlap = (a: T, b: T) => a.from <= b.to && b.from <= a.to;
  const wasTaken = ({ stood }: T) => stood?.at(-1)?.amount === 0n;
  const papers = all.filter(
    (old) => wasTaken(old) && overlap(old, one) && standsAt(old, lastDay),
  );
  // Beside an entry that stands for the old one the cost would be there twice.
  const entered = all.filter(
    (other) =>
      other.id !== one.id &&
      wasTaken(other) &&
      overlap(other, one) &&
      hasEntry(other),
  );
  if (entered.length && earned > 0n) return { papers, entered, owed: null };
  const [old, ...more] = papers;
  if (!old || earned === 0n) return { papers: [], owed: earned };
  const others = all.some(
    (other) =>
      other.id !== one.id &&
      !wasTaken(other) &&
      other.day > lastDay &&
      other.from <= lastDay &&
      overlap(other, old),
  );
  if (more.length || others || old.from !== one.from || old.to !== one.to)
    return { papers, owed: null };
  const left = earned - stoodAt(old.stood!, lastDay)!;
  return { papers, owed: left > 0n ? left : 0n };
}

/** Finished work, by what tells one from another. */
export interface WorkFacts {
  readonly id: string;
  readonly day: string | null;
  /** Null where it has none. */
  readonly name: string | null;
  readonly amount: bigint;
}
/**
 * Whether a record of work may be an old one that was entered again. It surely
 * is where both say the same day and the same name (without names: the same
 * amount). It may be where only one of the three is the same. Of one that was
 * called off nobody knows when, so by its name or amount alone it is compared
 * only with work of its own month or of one beside it.
 */
export function likeWork(
  one: WorkFacts,
  old: WorkFacts & { readonly calledOff?: boolean },
): 'same' | 'maybe' | null {
  const named = one.name !== null && old.name !== null;
  const day = one.day !== null && one.day === old.day;
  const name = named && one.name === old.name;
  const amount = one.amount > 0n && one.amount === old.amount;
  if (day && (named ? name : amount)) return 'same';
  if (day) return 'maybe';
  if (old.calledOff && one.day !== null && old.day !== null) {
    const month = monthOf(old.day);
    const its = monthOf(one.day);
    if (its < monthsOn(month, -1) || its > monthsOn(month, 1)) return null;
  }
  return name || amount ? 'maybe' : null;
}
/** What stood in the books at a month-end and may be for this very work. */
export interface StoodBefore {
  /** What it left there; null: in another currency, or our own entry for it
   * stands, so nothing can be taken off. */
  readonly left: bigint | null;
  /** It surely is the same, and can be meant by no other work. */
  readonly sure: boolean;
}
/** What of finished work is owed beside those: less the one that surely is the
 * same, never below zero; null where it is not known. */
export function owedAfter(
  owed: bigint | null,
  before: readonly StoodBefore[],
): bigint | null {
  const [one, ...more] = before;
  if (!one || owed === null || owed <= 0n) return owed;
  if (more.length || !one.sure || one.left === null) return null;
  return owed > one.left ? owed - one.left : 0n;
}

/** A record that says up to which day it is paid, and since when that is in the
 * books. */
export interface PaidRecord {
  readonly through: string;
  readonly on: string;
  /** Archived on this day; null: called off, and nobody knows when. */
  readonly gone?: string | null;
}
/** One that said at a month-end that more was paid than those of today do. */
export interface PaidOnce<T extends PaidRecord> {
  readonly old: T;
  /** What says the very same day today, and came into the books later. */
  readonly again: readonly T[];
}
/**
 * The records that said at the last day of a month that more was paid than those
 * of today do, and were archived or called off later. Nobody can know by them
 * whether it was in the books: a pay that was taken back and booked again looks
 * the same as a wrong day that somebody set right. So nothing is taken off by
 * itself, and nothing is offered: a person is asked.
 */
export function paidBefore<T extends PaidRecord>(
  records: readonly T[],
  lastDay: string,
  /** Up to which day it is paid by what counts today. */
  through: string | undefined,
): readonly PaidOnce<T>[] {
  return records
    .filter(
      ({ gone, on, through: until }) =>
        gone !== undefined &&
        on <= lastDay &&
        (gone === null || gone > lastDay) &&
        (through === undefined || until > through),
    )
    .map((old) => ({
      old,
      again: records.filter(
        (one) =>
          one.gone === undefined &&
          one.through === old.through &&
          one.on > lastDay,
      ),
    }));
}
