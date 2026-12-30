/**
 * BANK-RULES-1: whether something that is open could be a row instead, so that a rule
 * of the company does not book it a second time. Fixed code: it knows amounts, names
 * and numbers, and nothing of what they belong to; it reads and writes nothing.
 *
 * It asks widely, because it only ever raises a doubt: the same amount on whatever day,
 * alone or as up to four of one party (as far as `find-parts.ts` proves), or all that is
 * open of one; the number of something open in the text; the name of whoever has
 * something open. What is open is put in order once, and then asked for many rows.
 */
import { PROOF_PARTS, spokenWords, textReader } from './find-parts.js';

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
interface Party<T> {
  /** Without their sign, the smallest first. */
  readonly own: readonly { readonly size: number; readonly thing: T }[];
  readonly sum: number;
  /** Of each place, what all before it come to. */
  readonly before: readonly number[];
  /** By their sum, each pair of places; made when it is first asked. */
  pairs: Map<number, (readonly [number, number])[]> | null;
}

/** What all before each place come to. */
function running(sizes: readonly number[]): readonly number[] {
  const sums = [0];
  for (const size of sizes) sums.push(sums.at(-1)! + size);
  return sums;
}

/** Two to four of one party that come to `total`, or all of them. */
function setOf<T>(party: Party<T>, total: number): readonly T[] | null {
  const { own, sum } = party;
  if (own.length < 2 || sum < total) return null;
  if (sum === total) return own.map(({ thing }) => thing);
  party.pairs ??= (() => {
    const pairs = new Map<number, (readonly [number, number])[]>();
    for (let a = 0; a < own.length; a += 1)
      for (let b = a + 1; b < own.length; b += 1) {
        const both = own[a]!.size + own[b]!.size;
        const same = pairs.get(both);
        // A few of one sum are enough to find two that share nothing.
        if (!same) pairs.set(both, [[a, b]]);
        else if (same.length < 2 * PROOF_PARTS) same.push([a, b]);
      }
    return pairs;
  })();
  const { pairs } = party;
  const named = (at: readonly number[]) => at.map((one) => own[one]!.thing);
  const two = pairs.get(total)?.[0];
  if (two) return named(two);
  for (const [at, { size }] of own.entries()) {
    const rest = pairs.get(total - size)?.find((pair) => !pair.includes(at));
    if (rest) return named([at, ...rest]);
  }
  for (const [both, some] of pairs) {
    if (both * 2 > total) continue;
    const others = pairs.get(total - both);
    if (!others) continue;
    for (const one of some) {
      const other = others.find((pair) => !pair.some((at) => one.includes(at)));
      if (other) return named([...one, ...other]);
    }
  }
  return null;
}

export function openBeside<T extends OpenThing>(
  open: readonly T[],
): (row: {
  readonly amount: number;
  readonly text: string;
}) => Beside<T> | null {
  const equal = new Map<number, T>();
  const parties = new Map<string, Party<T>>();
  const numbers = new Map<string, T[]>();
  const names = new Map<string, T>();
  const grouped = new Map<string, T[]>();
  for (const thing of open) {
    if (!equal.has(thing.amount)) equal.set(thing.amount, thing);
    const way = thing.amount < 0 ? 'out' : 'in';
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
  for (const [key, own] of grouped) {
    const sized = own
      .map((thing) => ({ size: Math.abs(thing.amount), thing }))
      .sort((a, b) => a.size - b.size);
    parties.set(key, {
      own: sized,
      sum: sized.reduce((all, { size }) => all + size, 0),
      before: running(sized.map(({ size }) => size)),
      pairs: null,
    });
  }
  return ({ amount, text }) => {
    const same = equal.get(amount);
    if (same) return { why: 'equal', of: [same] };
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
    const way = amount < 0 ? 'out' : 'in';
    const said = ` ${spokenWords(text)} `;
    for (const [name, thing] of names)
      if (name.startsWith(way) && said.includes(name.slice(way.length)))
        return { why: 'name', of: [thing] };
    const total = Math.abs(amount);
    let tooMany: T | null = null;
    for (const [key, party] of parties) {
      if (!key.startsWith(`${way} `) || party.sum < total) continue;
      // Only what is smaller makes it up together.
      const smaller = party.own.findIndex(({ size }) => size >= total);
      if (smaller >= 0 && party.before[smaller]! < total) continue;
      if (party.own.length > TRIED_MOST) {
        tooMany ??= party.own[0]!.thing;
        continue;
      }
      const of = setOf(party, total);
      if (of) return { why: 'several', of };
    }
    return tooMany && { why: 'tooMany', of: [tooMany] };
  };
}
