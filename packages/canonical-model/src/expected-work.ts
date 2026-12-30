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
export interface ExpectedNumbers {
  /** How many months are looked at. */
  readonly months: number;
  /** In how many of them it came at least. */
  readonly least: number;
  /** After this many months in a row without it, no new one is expected. */
  readonly stopAfter: number;
  /** Nothing below this amount, in minor units. */
  readonly from: bigint;
}
export const EXPECTED_START = {
  months: 6,
  least: 5,
  stopAfter: 2,
  from: 0n,
} as const satisfies ExpectedNumbers;
export const MOST_MONTHS_LOOKED_AT = 24;

/** Why the numbers do not hold together, in words, or null. */
export function expectedNumbersProblem(one: ExpectedNumbers): string | null {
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
}
/** An entry this engine drafted for one month of the thing at one month-end. */
export interface ExpectedTake {
  readonly month: string;
  readonly end: string;
  readonly draftId: string;
  readonly state: 'draft' | 'posted';
  /** What it posted, or what was drafted. */
  readonly amount: bigint;
  /** What it was drafted for, whatever a person made of it. */
  readonly drafted?: bigint;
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
}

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
export function monthsOfPapers(
  papers: readonly CamePaper[],
  drafted: ReadonlySet<string>,
  /** Months that wait for no paper: a person said so. */
  settled: ReadonlySet<string> = new Set(),
): ReadonlyMap<string, string> {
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
  }
  return found;
}

/** What came in the months before one, and what it comes to on average. */
export interface ExpectedWhy {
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
  numbers: ExpectedNumbers,
  byMonth: ReadonlyMap<string, readonly CamePaper[]>,
): { readonly why: ExpectedWhy; readonly regular: boolean } {
  const found: ExpectedWhy['came'][number][] = [];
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
export type ExpectedState =
  /** Nothing is here and nothing is drafted: it can be drafted. */
  | 'missing'
  /** Both the paper and our entry are in this month. */
  | 'both'
  /** An entry by hand may be it: a person looks first. */
  | 'look'
  /** The paper is here and in no books yet. */
  | 'here'
  /** Its usual day has passed and the month has not ended. */
  | 'soon'
  /** Drafted, not posted; `overtaken`: what it was drafted for has come. */
  | 'drafted'
  | 'overtaken'
  /** Posted; it turns back the day after, or waits to be turned back. */
  | 'stands'
  /** A person said that it is not expected. */
  | 'dismissed';

export interface ExpectedRow {
  /** The month it is for, and the month-end it is owed at. */
  readonly month: string;
  readonly end: string;
  readonly state: ExpectedState;
  /** What a draft comes to, or what was drafted or posted. */
  readonly amount: bigint | null;
  readonly why: ExpectedWhy;
  readonly take?: ExpectedTake;
  /** The paper that has come: in time (`both`, `here`, `overtaken`), or dated
   * later than this month-end, which changes nothing here. */
  readonly paper?: CamePaper;
  readonly hand?: readonly HandEntry[];
}

interface OpenMonths {
  readonly today: string;
  readonly closedThrough: string | null;
  readonly booksStart: string | null;
}
export interface ExpectedAsk extends OpenMonths {
  readonly numbers: ExpectedNumbers;
  readonly papers: readonly CamePaper[];
  /** The newest take of each month and month-end whose draft is not archived. */
  readonly takes?: readonly ExpectedTake[];
  /** Months a person said nothing comes for, or an entry by hand was for. */
  readonly dismissed?: ReadonlySet<string>;
  /** From this month on nothing is expected: "for good". */
  readonly never?: string;
  readonly hand?: readonly HandEntry[];
}

export function expectedRows(ask: ExpectedAsk): readonly ExpectedRow[] {
  const { numbers, today, papers } = ask;
  const takes = ask.takes ?? [];
  const dismissed = ask.dismissed ?? new Set<string>();
  const standing = takes.filter(({ opposite }) => !opposite?.posted);
  const assigned = monthsOfPapers(
    papers,
    new Set(standing.map(({ month }) => month)),
    dismissed,
  );
  const byMonth = new Map<string, CamePaper[]>();
  for (const paper of [...papers].sort(byDay)) {
    const month = assigned.get(paper.id)!;
    byMonth.set(month, [...(byMonth.get(month) ?? []), paper]);
  }
  const now = monthOf(today);
  const begin = firstOpenMonth(ask);
  const rows: ExpectedRow[] = [];
  // Owed at every month-end that is still open, and in the month that runs.
  for (let end = begin; end <= now; end = monthsOn(end, 1)) {
    const lastDay = endOfMonth(end);
    const ended = lastDay < today;
    const own = new Set(takes.map(({ month }) => month));
    for (let back = numbers.months; back >= 0; back -= 1)
      own.add(monthsOn(end, -back));
    for (const month of [...own].sort()) {
      if (month > end) continue;
      const { why, regular } = whyOf(month, numbers, byMonth);
      const take = takes.find((one) => one.month === month && one.end === end);
      const carried = takes.some((one) => one.month === month && one.end < end);
      const never = ask.never !== undefined && month >= ask.never;
      const row = (
        state: ExpectedState,
        more: Partial<ExpectedRow> = {},
      ): void => {
        rows.push({ month, end, state, amount: why.average, why, ...more });
      };
      const all = (byMonth.get(month) ?? []).filter(came);
      const inTime = all.filter(({ day }) => day <= lastDay);
      const booked = inTime.find(({ posted }) => posted);
      const later = all.find(({ day }) => day > lastDay);
      if (take && !take.opposite?.posted) {
        // One that is here as a draft would stand in this month as well.
        const paper = booked ?? inTime[0] ?? later;
        row(
          take.state === 'draft'
            ? inTime[0]
              ? 'overtaken'
              : 'drafted'
            : booked
              ? 'both'
              : 'stands',
          { amount: take.amount, take, ...(paper && { paper }) },
        );
        continue;
      }
      if (booked) continue;
      // Before the first paper there was nothing to miss; what was drafted once
      // stays owed until its paper comes or a person says otherwise.
      if (!carried && !take && !regular) continue;
      if (dismissed.has(month) || never) {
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
      const hand = (ask.hand ?? []).filter(
        ({ day, amount }) => amount > 0n && day >= month && day <= lastDay,
      );
      if (hand.length) row('look', { hand, ...(later && { paper: later }) });
      else row('missing', later && { paper: later });
    }
  }
  return rows;
}
/** The first month whose books are open, as far back as anything is looked at. */
function firstOpenMonth({ today, closedThrough, booksStart }: OpenMonths) {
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
  why: ExpectedWhy,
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
 * books by then; null: nothing any more. */
export interface OwedThing extends OpenMonths {
  readonly from: bigint;
  /** The month it is owed for, at a month-end; null: not yet at that one. */
  readonly monthAt: (end: string) => string | null;
  readonly owedAt: (lastDay: string) => bigint;
  /** Its papers, for what a row says of one. */
  readonly papers: readonly CamePaper[];
  readonly takes: readonly ExpectedTake[];
  readonly dismissed: ReadonlySet<string>;
  readonly never?: string;
}
const NO_MONTHS: ExpectedWhy = {
  came: [],
  looked: 0,
  average: null,
  lowest: null,
  highest: null,
};
/** The same principle for a thing whose amount is known and not guessed. */
export function owedRows(ask: OwedThing): readonly ExpectedRow[] {
  const rows: ExpectedRow[] = [];
  for (
    let end = firstOpenMonth(ask);
    endOfMonth(end) < ask.today;
    end = monthsOn(end, 1)
  ) {
    const month = ask.monthAt(end);
    if (month === null) continue;
    const lastDay = endOfMonth(end);
    const owed = ask.owedAt(lastDay);
    const take = ask.takes.find(
      (one) => one.month === month && one.end === end,
    );
    const inTime = ask.papers.filter(({ day }) => day <= lastDay).sort(byDay);
    const later = ask.papers.filter(({ day }) => day > lastDay).sort(byDay)[0];
    const add = (
      state: ExpectedState,
      amount: bigint,
      more: Partial<ExpectedRow> = {},
    ) => {
      rows.push({ month, end, state, amount, why: NO_MONTHS, ...more });
    };
    if (take && !take.opposite?.posted) {
      const paper =
        inTime.findLast(({ posted }) => posted) ?? inTime[0] ?? later;
      const less = owed < (take.drafted ?? take.amount);
      add(
        take.state === 'draft'
          ? less || inTime.some(({ posted }) => !posted)
            ? 'overtaken'
            : 'drafted'
          : less
            ? 'both'
            : 'stands',
        take.amount,
        { take, ...(paper && { paper }) },
      );
      continue;
    }
    if (owed <= 0n || owed < ask.from) continue;
    if (
      ask.dismissed.has(month) ||
      (ask.never !== undefined && month >= ask.never)
    ) {
      add('dismissed', owed);
      continue;
    }
    const waiting = inTime.find(({ posted }) => !posted);
    if (waiting) add('here', owed, { paper: waiting });
    else add('missing', owed, later && { paper: later });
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
}
/** What is left of finished work after these papers: the quantity that is left
 * at its price where every paper says one, else its amount less theirs. */
export function leftOfWork(
  work: {
    readonly amount: bigint;
    readonly priced?: { readonly quantity: string; readonly price: string };
  },
  bills: readonly WorkBill[],
  minorUnit: number,
): bigint {
  const { priced } = work;
  const quantities = bills.flatMap(({ quantity }) => quantity ?? []);
  if (priced && quantities.length === bills.length) {
    const left = lessQuantities(priced.quantity, quantities);
    return left.startsWith('-') ? 0n : atPrice(left, priced.price, minorUnit);
  }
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
