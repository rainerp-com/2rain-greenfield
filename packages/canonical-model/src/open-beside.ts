/**
 * BANK-RULES-1: whether something that is open could be a row instead, so that a rule
 * of the company does not book it a second time. Fixed code: it knows amounts, names
 * and numbers, and nothing of what they belong to; it reads and writes nothing.
 *
 * It asks widely, because it only ever raises a doubt: the same amount on whatever day,
 * alone or as up to four of one party (as far as `find-parts.ts` proves), or all that is
 * open of one; what is open of one less its credits, or one less one credit; the
 * number of something open in the text; the name of whoever has something open. A
 * difference that the company allows in a match (`within`) is no other amount. What is
 * open is put in order once, and then asked for many rows.
 *
 * `find-parts.ts` guesses two things more, which are met by chance too often to stop a
 * rule: sets of several parties, and of five or more of one party that are not all.
 */
import { spokenWords, textReader } from './find-parts.js';

export interface OpenThing {
  /** Whole cents, with the sign a row of it would have. */
  readonly amount: number;
  readonly party: string | null;
  readonly name: string | null;
  readonly number: string | null;
}
export type Beside<T> =
  | { readonly why: 'equal' | 'number' | 'name'; readonly of: readonly [T] }
  | { readonly why: 'several'; readonly of: readonly T[] }
  /** One party has more open than can be tried. */
  | { readonly why: 'tooMany'; readonly of: readonly [T] };

/** Of one party more than this are not tried in sets, and that is said. */
const TRIED_MOST = 400;
/** The groups of figures of a text, without the zeros in front. */
const figures = (text: string): readonly string[] =>
  (spokenWords(text).match(/\p{N}+/gu) ?? []).map((one) =>
    one.replace(/^0+(?=\p{N})/u, ''),
  );
interface Sized<T> {
  /** Without its sign. */
  readonly size: number;
  readonly thing: T;
}
/** Two places of one party, and what they come to. */
interface Pair {
  readonly size: number;
  readonly at: readonly [number, number];
}
interface Party<T> {
  /** The smallest first. */
  readonly own: readonly Sized<T>[];
  readonly sum: number;
  /** Of each place, what all before it come to. */
  readonly before: readonly number[];
  /** What is open of the same party the other way round. */
  readonly credits: readonly Sized<T>[];
  readonly credit: number;
  /** The smallest first; made when they are first asked. */
  pairs: readonly Pair[] | null;
}

/** What all before each place come to. */
function running(sizes: readonly number[]): readonly number[] {
  const sums = [0];
  for (const size of sizes) sums.push(sums.at(-1)! + size);
  return sums;
}
/** The first place that is not below `least`. */
function firstFrom(
  sorted: readonly { readonly size: number }[],
  least: number,
): number {
  let low = 0;
  let high = sorted.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (sorted[middle]!.size < least) low = middle + 1;
    else high = middle;
  }
  return low;
}
/** The first from `least` to `most` that is `free`. */
function between<S extends { readonly size: number }>(
  sorted: readonly S[],
  least: number,
  most: number,
  free: (one: S) => boolean = () => true,
): S | undefined {
  for (let at = firstFrom(sorted, least); at < sorted.length; at += 1) {
    if (sorted[at]!.size > most) return undefined;
    if (free(sorted[at]!)) return sorted[at];
  }
  return undefined;
}

/** Two to four of one party that come to `total`, or as near as `within`. */
function setOf<T>(
  party: Party<T>,
  total: number,
  within: number,
): readonly T[] | null {
  const { own } = party;
  const [least, most] = [total - within, total + within];
  party.pairs ??= own
    .flatMap(({ size }, a) =>
      own.slice(a + 1).map((other, b): Pair => ({
        size: size + other.size,
        at: [a, a + 1 + b],
      })),
    )
    .sort((a, b) => a.size - b.size);
  const { pairs } = party;
  const named = (at: readonly number[]) => at.map((one) => own[one]!.thing);
  const two = between(pairs, least, most);
  if (two) return named(two.at);
  for (const [at, { size }] of own.entries()) {
    const rest = between(
      pairs,
      least - size,
      most - size,
      (pair) => !pair.at.includes(at),
    );
    if (rest) return named([at, ...rest.at]);
  }
  // As the one pair grows the other one gets smaller, so both are walked once.
  let from = pairs.length;
  for (const { size, at } of pairs) {
    if (size * 2 > most) break;
    while (from > 0 && pairs[from - 1]!.size >= least - size) from -= 1;
    for (let to = from; to < pairs.length; to += 1) {
      const other = pairs[to]!;
      if (other.size > most - size) break;
      if (!other.at.some((one) => at.includes(one)))
        return named([...at, ...other.at]);
    }
  }
  return null;
}

/** What is open of a party less its credits: all less all, or one less one. */
function lessCredits<T>(
  { own, sum, credits, credit }: Party<T>,
  total: number,
  within: number,
): readonly T[] | null {
  if (!credits.length) return null;
  if (Math.abs(sum - credit - total) <= within)
    return [...own, ...credits].map(({ thing }) => thing);
  for (const { size, thing } of credits) {
    const paper = between(own, total + size - within, total + size + within);
    if (paper) return [paper.thing, thing];
  }
  return null;
}

export function openBeside<T extends OpenThing>(
  open: readonly T[],
): (row: {
  readonly amount: number;
  readonly text: string;
  /** The largest difference the company allows in a match, in cents. */
  readonly within?: number;
}) => Beside<T> | null {
  /** Of each way, the smallest first. */
  const sizes: Record<'out' | 'in', Sized<T>[]> = { out: [], in: [] };
  const parties = new Map<string, Party<T>>();
  const numbers = new Map<string, T[]>();
  const names = new Map<string, T>();
  const grouped = new Map<string, T[]>();
  for (const thing of open) {
    const way = thing.amount < 0 ? 'out' : 'in';
    sizes[way].push({ size: Math.abs(thing.amount), thing });
    if (thing.party !== null) {
      const key = `${way} ${thing.party}`;
      const own = grouped.get(key);
      if (own) own.push(thing);
      else grouped.set(key, [thing]);
    }
    for (const one of new Set(figures(thing.number ?? ''))) {
      const same = numbers.get(one);
      if (same) same.push(thing);
      else numbers.set(one, [thing]);
    }
    const said = ` ${spokenWords(thing.name ?? '')} `;
    if (said.replaceAll(' ', '').length >= 4 && !names.has(`${way}${said}`))
      names.set(`${way}${said}`, thing);
  }
  const inOrder = (some: readonly Sized<T>[]) =>
    [...some].sort((a, b) => a.size - b.size);
  const sized = (some: readonly T[]) =>
    inOrder(some.map((thing) => ({ size: Math.abs(thing.amount), thing })));
  const sumOf = (some: readonly Sized<T>[]) =>
    some.reduce((all, { size }) => all + size, 0);
  const equal = { out: inOrder(sizes.out), in: inOrder(sizes.in) };
  for (const [key, some] of grouped) {
    const at = key.indexOf(' ');
    const own = sized(some);
    const credits = sized(
      grouped.get(`${key.startsWith('out') ? 'in' : 'out'}${key.slice(at)}`) ??
        [],
    );
    parties.set(key, {
      own,
      sum: sumOf(own),
      before: running(own.map(({ size }) => size)),
      credits,
      credit: sumOf(credits),
      pairs: null,
    });
  }
  return ({ amount, text, within = 0 }) => {
    const way = amount < 0 ? 'out' : 'in';
    const total = Math.abs(amount);
    // To the cent first, and then what the company lets pass as the same.
    const same =
      between(equal[way], total, total) ??
      between(equal[way], total - within, total + within);
    if (same) return { why: 'equal', of: [same.thing] };
    // Whatever its amount is: the row may pay a part of it.
    const near = new Set(
      figures(text).flatMap((one) => numbers.get(one) ?? []),
    );
    if (near.size) {
      const { numberIn, numberMeant } = textReader({ amount, text });
      for (const thing of near)
        if (numberIn([thing.number!]) ?? numberMeant([thing.number!], []))
          return { why: 'number', of: [thing] };
    }
    const said = ` ${spokenWords(text)} `;
    for (const [name, thing] of names)
      if (name.startsWith(way) && said.includes(name.slice(way.length)))
        return { why: 'name', of: [thing] };
    const [least, most] = [total - within, total + within];
    let tooMany: T | null = null;
    for (const [key, party] of parties) {
      if (!key.startsWith(`${way} `) || party.sum < least) continue;
      const { own, sum, before } = party;
      const less = lessCredits(party, total, within);
      if (less) return { why: 'several', of: less };
      if (own.length < 2) continue;
      if (sum <= most)
        return { why: 'several', of: own.map(({ thing }) => thing) };
      // Only what is smaller makes it up together.
      if (before[firstFrom(own, most)]! < least) continue;
      if (own.length > TRIED_MOST) {
        tooMany ??= own[0]!.thing;
        continue;
      }
      const of = setOf(party, total, within);
      if (of) return { why: 'several', of };
    }
    return tooMany && { why: 'tooMany', of: [tooMany] };
  };
}
