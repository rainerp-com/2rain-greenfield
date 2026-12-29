import { exactDecimal, exactUnits } from './buying-orders.js';

/**
 * DEMAND-1: what is likely to come. A company says where its past is read (any
 * list with a thing, a number and a day) and which record type of its own holds
 * the expected numbers. This file is the arithmetic: the past of one thing in
 * whole weeks or months, three simple ways to go on from it, and which of them
 * was least wrong on months it had not seen. What is read is in
 * `postgres-provider/src/expected-read.ts`; how a kept number counts beside
 * real orders is in `made-plan.ts`.
 */
export type ExpectedEvery = 'week' | 'month';
/** How many of them a year has: how far back the same time last year is. */
export const TIMES_A_YEAR = { week: 52, month: 12 } as const;
/** The most of the past that is held back, and that is looked at. */
const MOST_HELD = { week: 13, month: 6 } as const;
export const TIMES_BACK = { week: 156, month: 36 } as const;
const LEAST_HELD = 3;
/** Fewer than this many whole weeks or months say nothing; nor do more of them
 * with something in fewer than four. */
export const LEAST_PAST = 6;
export const LEAST_FILLED = 4;

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
const said = (time: number) => new Date(time).toISOString().slice(0, 10);
/** The first day of the week (a Monday) or month a day lies in. */
export function timeOf(day: string, every: ExpectedEvery): string {
  if (every === 'month') return `${day.slice(0, 7)}-01`;
  const time = at(day);
  return said(time - ((new Date(time).getUTCDay() + 6) % 7) * DAY);
}
/** So many weeks or months after one that starts on this day. */
export function timeAfter(
  start: string,
  every: ExpectedEvery,
  more = 1,
): string {
  if (every === 'week') return said(at(start) + more * 7 * DAY);
  const date = new Date(at(start));
  return said(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + more, 1));
}

export type ExpectedMethod =
  | { readonly kind: 'average' }
  | { readonly kind: 'line' }
  | { readonly kind: 'lastYear'; readonly percent: number };
/** The simpler one first: it is taken where two were equally wrong. The steps
 * are fixed: one worked out from what is held back would have seen it. */
const METHODS: readonly ExpectedMethod[] = [
  { kind: 'average' },
  { kind: 'line' },
  ...[0, 5, -5, 10, -10, 15, -15, 20, -20].map((percent) => ({
    kind: 'lastYear' as const,
    percent,
  })),
];
export interface TriedMethod {
  readonly method: ExpectedMethod;
  /** Of all held-back weeks or months together, in exact units. */
  readonly missed: bigint;
}
export type ExpectedEstimate =
  | {
      readonly short: true;
      readonly times: number;
      readonly filled: number;
    }
  | {
      readonly method: ExpectedMethod;
      readonly held: number;
      /** Every method that had enough to go on, the least wrong first. */
      readonly tried: readonly TriedMethod[];
      /** From the running week or month on. */
      readonly ahead: readonly {
        readonly low: string;
        readonly likely: string;
        readonly high: string;
      }[];
    };

const positive = (units: bigint) => (units > 0n ? units : 0n);
const size = (units: bigint) => (units < 0n ? -units : units);
/** The nearest whole number of `n / d`. */
const near = (n: bigint, d: bigint) => {
  const half = 2n * n + d;
  const whole = half / (2n * d);
  return half < 0n && half % (2n * d) !== 0n ? whole - 1n : whole;
};
/** What comes after this past, `index` 0 being the next one; null where it is
 * too short for the method. */
function goingOn(
  past: readonly bigint[],
  method: ExpectedMethod,
  year: number,
): ((index: number) => bigint) | null {
  if (method.kind === 'average') {
    const last = past.slice(-year);
    const mean = near(
      last.reduce((sum, one) => sum + one, 0n),
      BigInt(last.length),
    );
    return () => positive(mean);
  }
  if (method.kind === 'lastYear') {
    if (past.length < year) return null;
    const last = past.slice(-year);
    return (index) =>
      positive(near(last[index % year]! * BigInt(100 + method.percent), 100n));
  }
  // Least squares, in whole numbers: y = (up * x + from) / under.
  const n = BigInt(past.length);
  let [x, xx, y, xy] = [0n, 0n, 0n, 0n];
  for (const [index, one] of past.entries()) {
    const i = BigInt(index);
    x += i;
    xx += i * i;
    y += one;
    xy += i * one;
  }
  const under = n * xx - x * x;
  const up = n * xy - x * y;
  const from = y * xx - x * xy;
  return (index) => positive(near(up * (n + BigInt(index)) + from, under));
}

/**
 * The past of one thing, the oldest whole week or month first, as exact units.
 * Each method goes on from the part before the held-back one and is judged by
 * that alone; the one least wrong then goes on from all of it. The first number
 * is that of the running week or month, so a year ahead never needs one of last
 * year that is not over: a week looks 52 weeks back, never by its number.
 */
export function expectedFrom(
  past: readonly bigint[],
  every: ExpectedEvery,
  ahead: number,
  places: number,
): ExpectedEstimate {
  const filled = past.filter((one) => one > 0n).length;
  if (past.length < LEAST_PAST || filled < LEAST_FILLED)
    return { short: true, times: past.length, filled };
  const year = TIMES_A_YEAR[every];
  const held = Math.min(
    MOST_HELD[every],
    Math.max(LEAST_HELD, Math.floor(past.length / 3)),
  );
  const seen = past.slice(0, -held);
  const unseen = past.slice(-held);
  const tried = METHODS.flatMap((method) => {
    const next = goingOn(seen, method, year);
    if (!next) return [];
    const misses = unseen.map((came, index) => size(came - next(index)));
    return [
      {
        method,
        missed: misses.reduce((sum, one) => sum + one, 0n),
        most: misses.reduce((most, one) => (one > most ? one : most), 0n),
      },
    ];
  }).sort((a, b) => (a.missed < b.missed ? -1 : a.missed > b.missed ? 1 : 0));
  const [best] = tried;
  const next = goingOn(past, best!.method, year)!;
  const step = 10n ** BigInt(30 - places);
  const whole = (units: bigint) => near(units, step) * step;
  return {
    method: best!.method,
    held,
    tried,
    ahead: Array.from({ length: ahead }, (_, index) => {
      const likely = whole(next(index));
      return {
        low: exactDecimal(whole(positive(likely - best!.most))),
        likely: exactDecimal(likely),
        high: exactDecimal(whole(likely + best!.most)),
      };
    }),
  };
}

export const methodWords = (
  method: ExpectedMethod,
  every: ExpectedEvery,
): string => {
  if (method.kind === 'average') return 'Average of the last year';
  if (method.kind === 'line') return 'Straight line through the past';
  const { percent } = method;
  return `Same ${every} last year${percent === 0 ? '' : ` and ${String(Math.abs(percent))} % ${percent > 0 ? 'more' : 'less'}`}`;
};
/** A miss as a person reads it: one place, or more where it is smaller. */
const roughly = (n: bigint, d: bigint) => {
  for (const places of [1, 2, 3]) {
    const step = 10n ** BigInt(30 - places);
    const found = near(n, d * step) * step;
    if (found >= step * 10n || n === 0n || places === 3)
      return exactDecimal(found);
  }
  return '0';
};
/** Why this number: the method, and how wrong each was on what it had not seen. */
export function whyExpected(
  estimate: ExpectedEstimate,
  every: ExpectedEvery,
): string {
  if ('short' in estimate)
    return `Too little history: ${String(estimate.times)} whole ${every}${estimate.times === 1 ? '' : 's'}, ${String(estimate.filled)} of them with anything in them. ${String(LEAST_PAST)} are needed, ${String(LEAST_FILLED)} of them filled.`;
  const wrong = ({ missed }: TriedMethod) =>
    `${roughly(missed, BigInt(estimate.held))} a ${every}`;
  // One of each kind: nobody reads nine lines about last year.
  const others = estimate.tried
    .slice(1)
    .filter(
      (one, index, all) =>
        one.method.kind !== estimate.method.kind &&
        all.findIndex((two) => two.method.kind === one.method.kind) === index,
    );
  return [
    `${methodWords(estimate.method, every)}.`,
    `The least wrong of ${String(estimate.tried.length)} ways on the last ${String(estimate.held)} ${every}s, which none of them had seen: by ${wrong(estimate.tried[0]!)}.`,
    ...others.map(
      (one) => `${methodWords(one.method, every)}: wrong by ${wrong(one)}.`,
    ),
  ].join(' ');
}

/** The whole weeks or months of a thing's past, from its first row on: one
 * without a row counts as none. `sums` by the first day of each. A thing that
 * began in the middle of one (`began`) has no whole one there: it is left out. */
export function pastOf(
  sums: ReadonlyMap<string, string>,
  every: ExpectedEvery,
  running: string,
  began: string | null = null,
): bigint[] {
  let first = [...sums.keys()]
    .filter((start) => start < running && exactUnits(sums.get(start)!) !== 0n)
    .sort()[0];
  if (first === undefined) return [];
  if (began !== null && began > first && began < timeAfter(first, every))
    first = timeAfter(first, every);
  const past: bigint[] = [];
  for (let start = first; start < running; start = timeAfter(start, every))
    past.push(positive(exactUnits(sums.get(start) ?? '0')));
  return past.slice(-TIMES_BACK[every]);
}

/** One expected number as the company's own record holds it. */
export interface KeptNumber {
  readonly recordId: string;
  readonly day: string;
  readonly likely: string;
  readonly low?: string | null;
  readonly high?: string | null;
  readonly reason?: string | null;
  /** It counts in every week or month up to this day. */
  readonly until?: string | null;
  /** The method, where the button made it and nobody changed it since; null: it
   * is a person's. */
  readonly method: string | null;
  /** When its thing, day, number or last day was last written; the newest of its
   * kind counts. */
  readonly made: string;
}
export interface StandingNumber {
  readonly number: KeptNumber;
  /** Other numbers of persons for the same time that say something else, the
   * newest first: they are named, never added. */
  readonly others: readonly KeptNumber[];
}
/** Which number counts in each of these weeks or months: a person's above a
 * calculated one, then the newest. None is changed by another. */
export function standingNumbers(
  numbers: readonly KeptNumber[],
  every: ExpectedEvery,
  starts: readonly string[],
): ReadonlyMap<string, StandingNumber> {
  const newest = (a: KeptNumber, b: KeptNumber) =>
    a.made === b.made
      ? a.recordId < b.recordId
        ? 1
        : -1
      : a.made < b.made
        ? 1
        : -1;
  const sorted = numbers
    .map((number) => ({ number, from: timeOf(number.day, every) }))
    .sort((a, b) => newest(a.number, b.number));
  const found = new Map<string, StandingNumber>();
  for (const start of starts) {
    const here = sorted
      .filter(
        ({ number, from }) =>
          from === start ||
          (from < start &&
            typeof number.until === 'string' &&
            start <= number.until),
      )
      .map(({ number }) => number);
    const persons = here.filter(({ method }) => method === null);
    const [number] = persons.length ? persons : here;
    if (number)
      found.set(start, {
        number,
        others: persons.filter(
          (one) => exactUnits(one.likely) !== exactUnits(number.likely),
        ),
      });
  }
  return found;
}

/** A week or month of one item with a number that counts. */
export interface ExpectedTime {
  /** Its first day, and the first day after it. */
  readonly from: string;
  readonly to: string;
  readonly likely: string;
  /** Whose number it is, and who said something else, for the sum. */
  readonly whose?: string | undefined;
}
export interface ExpectedOfItem {
  readonly every: ExpectedEvery;
  /** The numbers stand for everything that goes out: what goes into made parts
   * is real too, and not wanted beside them. */
  readonly everything: boolean;
  /** From the running one on, in order. */
  readonly times: readonly ExpectedTime[];
}

/** So much of a week or month, wanted on a day. */
export interface ExpectedPiece {
  readonly day: string;
  readonly quantity: bigint;
}
const daysFrom = (from: string, to: string) =>
  Math.round((at(to) - at(from)) / DAY);
/**
 * What is left of a week or month after what is real, laid out over the days
 * still to come in pieces of at most seven, each wanted on its first day. So a
 * week is one piece. A month never asks for more a day than its number divided
 * by its days: what did not come by now is not made up for at its end.
 */
export function laidOut(
  time: ExpectedTime,
  every: ExpectedEvery,
  left: bigint,
  today: string,
): readonly ExpectedPiece[] {
  const first = time.from < today ? today : time.from;
  if (left <= 0n || first >= time.to) return [];
  if (every === 'week') return [{ day: first, quantity: left }];
  const days = daysFrom(first, time.to);
  const most =
    (exactUnits(time.likely) * BigInt(days)) /
    BigInt(daysFrom(time.from, time.to));
  const all = left < most ? left : most;
  const until = (day: number) => (all * BigInt(day)) / BigInt(days);
  const pieces: ExpectedPiece[] = [];
  for (let day = 0; day < days; day += 7)
    pieces.push({
      day: said(at(first) + day * DAY),
      quantity: until(Math.min(day + 7, days)) - until(day),
    });
  return pieces;
}

/** One write of an expected number, as its stored record says it. */
export interface NumberWrite {
  readonly at: string;
  /** Its counted fields as they were after it. */
  readonly day: string | null;
  readonly likely: string | null;
  readonly until: string | null;
  /** The thing it was about. */
  readonly thing: string | null;
  /** Somebody else's program wrote it for a person: the assistant. */
  readonly byAssistant: boolean;
}
export interface NumberHistory {
  readonly recordId: string;
  readonly writes: readonly NumberWrite[];
  /** The press “Keep as expected” made it. */
  readonly byPress: boolean;
  readonly method: string | null;
  readonly archived: string | null;
}
export type NumberMaker = 'method' | 'person' | 'assistant';
/** The number that counted for a thing when a week or month began, and who made
 * it; none that was kept, changed or archived afterwards. */
export function countedAt(
  histories: readonly NumberHistory[],
  every: ExpectedEvery,
  thing: string,
  from: string,
  began: string,
): {
  readonly recordId: string;
  readonly likely: string;
  readonly maker: NumberMaker;
  readonly method: string | null;
} | null {
  const makers = new Map<string, NumberMaker>();
  const then = histories.flatMap((one): KeptNumber[] => {
    if (one.archived !== null && one.archived <= began) return [];
    const writes = one.writes.filter(({ at: when }) => when <= began);
    const last = writes.at(-1);
    if (!last || last.thing !== thing || !last.day || last.likely === null)
      return [];
    const [first] = one.writes;
    const same =
      one.byPress &&
      first!.thing === last.thing &&
      first!.day === last.day &&
      first!.until === last.until &&
      first!.likely !== null &&
      exactUnits(first!.likely) === exactUnits(last.likely);
    makers.set(
      one.recordId,
      same ? 'method' : last.byAssistant ? 'assistant' : 'person',
    );
    return [
      {
        recordId: one.recordId,
        day: last.day,
        likely: last.likely,
        until: last.until,
        method: same ? (one.method ?? '') : null,
        made: last.at,
      },
    ];
  });
  const found = standingNumbers(then, every, [from]).get(from)?.number;
  return found
    ? {
        recordId: found.recordId,
        likely: found.likely,
        maker: makers.get(found.recordId)!,
        method: found.method || null,
      }
    : null;
}
/** The most that came beyond what was expected in so many weeks or months in a
 * row: what a spare amount would have had to cover while goods were on the way.
 * `misses`: what came less what was expected, the earliest first, null where no
 * number stood. */
export function mostShort(
  misses: readonly (bigint | null)[],
  inARow: number,
): bigint {
  let most = 0n;
  for (let first = 0; first < misses.length; first += 1) {
    let sum = 0n;
    for (const one of misses.slice(first, first + Math.max(1, inARow))) {
      if (one === null) break;
      sum += one;
      if (sum > most) most = sum;
    }
  }
  return most;
}
