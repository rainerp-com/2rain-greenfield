/**
 * BANK-MATCH-1: which open amounts make up one amount. Fixed code: it finds,
 * adds up in whole cents and ranks. It knows amounts, days, names and numbers,
 * and nothing of what they belong to; it reads and writes nothing.
 *
 * It can be asked either way round: one line over many entries, or one entry
 * over many lines.
 *
 * An answer is EXACT only when all four hold: it is the only possible one, it
 * agrees to the cent, every part is named (or a rule of the company says so),
 * and every day is within the company's days. Other answers are looked for
 * among sets of up to four parts (`PROOF_PARTS`); an answer of more parts is
 * proposed and never exact.
 */
export interface Wanted {
  /** Whole cents, with its sign. */
  readonly amount: number;
  /** YYYY-MM-DD. */
  readonly day: string;
  readonly text: string;
}

export interface OpenAmount {
  readonly id: string;
  /** What is left of it, in whole cents, with its sign. */
  readonly amount: number;
  readonly day: string;
  /** How far it may lie before the wanted day, and after it. */
  readonly days: { readonly before: number; readonly after: number };
  /** Who it belongs to; amounts of one party are tried together. */
  readonly party?: string | null;
  readonly names?: readonly string[];
  readonly numbers?: readonly string[];
  /** A rule of the company says that a text like this one is meant for it. */
  readonly ruled?: boolean;
  /** How often it, or its party, was chosen before for a text like this one. */
  readonly before?: number;
}

export interface FindOptions {
  /** The largest difference the company allows, in cents; 0 is none. */
  readonly allowedDifference?: number;
  /** The other open lines of the same place. One that could take a part of the
   * answer, or all of it, leaves two possible answers. */
  readonly otherLines?: readonly {
    readonly amount: number;
    readonly day: string;
  }[];
  /** Something open was not given (kept from the person, or too many). */
  readonly notAllGiven?: boolean;
  /** Steps the search may take, for all parties together. */
  readonly steps?: number;
}

export type NamedBy = 'rule' | 'number' | 'name' | null;

export interface Answer {
  readonly parts: readonly {
    readonly id: string;
    /** What of it is used, with its sign. */
    readonly amount: number;
    readonly namedBy: NamedBy;
    /** Days from the wanted day; below zero it lies before. */
    readonly apart: number;
  }[];
  /** `whole`: the parts are used whole. `piece`: more is open than is wanted. */
  readonly how: 'whole' | 'piece';
  readonly parties: 'one' | 'several';
  /** The wanted amount less the parts: 0, or what the company allows. */
  readonly difference: number;
}

export type Unsure =
  | { readonly why: 'nothing' }
  | { readonly why: 'several'; readonly answers: number }
  /** Another open line could be the one: the same payment came twice, say. */
  | { readonly why: 'otherLine' }
  | { readonly why: 'notNamed' }
  | { readonly why: 'days'; readonly apart: number; readonly allowed: number }
  | { readonly why: 'piece' }
  | { readonly why: 'manyParts' }
  | { readonly why: 'notAllGiven' }
  | { readonly why: 'notAllTried' };

export interface Found {
  /** The best first; at most `ANSWERS_SHOWN`. */
  readonly answers: readonly Answer[];
  /** What may be booked of the FIRST answer without a person. */
  readonly sure: 'exact' | 'exactWithDifference' | 'ask';
  /** Why a person is asked; null where it is sure. */
  readonly unsure: Unsure | null;
}

export const ANSWERS_SHOWN = 5;
const STEPS = 200_000;
/** Enough to know that there are several. */
const SETS_KEPT = 20;
/** An exact proof looks for other answers of up to so many parts. A set of more
 * is proposed, and a person says yes. */
export const PROOF_PARTS = 4;
/** Above this, sets of several parties are not tried: they are only a guess. */
const SEVERAL_PARTIES_FROM = 300;

const words = (text: string): string =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const dayNumber = (day: string): number => {
  const at = Date.parse(`${day}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(at))
    throw new RangeError('A day is not written as YYYY-MM-DD.');
  return at / 86_400_000;
};
const cents = (amount: number): number => {
  if (!Number.isSafeInteger(amount) || amount === 0)
    throw new RangeError('An amount is not a whole number of cents.');
  return amount;
};

/** Whether the text names it: a whole number of a paper, or a whole name. */
function namer(wanted: Wanted): (open: OpenAmount) => NamedBy {
  const text = ` ${words(wanted.text)} `;
  const digits = String(Math.abs(wanted.amount));
  // "TRANSFER 500" says the amount, not paper 500.
  const said = new Set([digits, digits.replace(/00$/, '')]);
  return (open) => {
    if (open.ruled) return 'rule';
    for (const number of open.numbers ?? []) {
      const one = words(number);
      const digitsOf = one.replace(/\D/g, '');
      if (digitsOf.length < 3 || said.has(one)) continue;
      if (
        text.includes(` ${one} `) ||
        text.includes(` ${one.replace(/ /g, '')} `)
      )
        return 'number';
    }
    for (const name of open.names ?? []) {
      const one = words(name);
      if (one.replace(/ /g, '').length >= 4 && text.includes(` ${one} `))
        return 'name';
    }
    return null;
  };
}

interface Row {
  readonly open: OpenAmount;
  /** Without its sign. */
  readonly size: number;
  readonly apart: number;
  readonly inDays: boolean;
  readonly namedBy: NamedBy;
}

/** Sets of any size that come to `total`, as many as `steps` allows. */
function setsOf(
  rows: readonly Row[],
  total: number,
  steps: number,
): {
  readonly sets: readonly (readonly Row[])[];
  readonly left: number;
} {
  const sorted = rows
    .filter(({ size }) => size < total)
    .sort((a, b) => b.size - a.size);
  const rest = new Array<number>(sorted.length + 1).fill(0);
  for (let i = sorted.length - 1; i >= 0; i -= 1)
    rest[i] = rest[i + 1]! + sorted[i]!.size;
  const sets: Row[][] = [];
  const dead = new Set<string>();
  const taken: Row[] = [];
  let left = steps;
  // True where a set was found below this point, or the search was cut short.
  const walk = (from: number, open: number): boolean => {
    if (open === 0) {
      sets.push([...taken]);
      return true;
    }
    if (from === sorted.length || rest[from]! < open) return false;
    const key = `${String(from)}:${String(open)}`;
    if (dead.has(key)) return false;
    if (left <= 0 || sets.length >= SETS_KEPT) {
      return true;
    }
    left -= 1;
    const row = sorted[from]!;
    let found = false;
    if (row.size <= open) {
      taken.push(row);
      found = walk(from + 1, open - row.size);
      taken.pop();
    }
    found = walk(from + 1, open) || found;
    if (!found) dead.add(key);
    return found;
  };
  walk(0, total);
  return { sets, left };
}

interface Sum {
  readonly sum: number;
  /** The places of its rows, ascending. */
  readonly at: readonly number[];
}

/**
 * Sets of two to four rows that come to `total`, or as near as `within`. The
 * likeliest come first. `all` is false where there were more than are kept.
 */
function smallSets(
  rows: readonly Row[],
  total: number,
  within: number,
): { readonly sets: readonly (readonly Row[])[]; readonly all: boolean } {
  const sorted = rows
    .filter(({ size }) => size < total + within)
    .sort(
      (a, b) =>
        Number(b.namedBy !== null) - Number(a.namedBy !== null) ||
        Math.abs(a.apart) - Math.abs(b.apart),
    );
  const bySum = (a: Sum, b: Sum) => a.sum - b.sum;
  const singles: Sum[] = sorted.map(({ size }, i) => ({ sum: size, at: [i] }));
  const pairs: Sum[] = [];
  for (let i = 0; i < sorted.length; i += 1)
    for (let j = i + 1; j < sorted.length; j += 1) {
      const sum = sorted[i]!.size + sorted[j]!.size;
      if (sum <= total + within) pairs.push({ sum, at: [i, j] });
    }
  const sets: Row[][] = [];
  // What is missing beside `first`, from `rest`, and only of later rows: so
  // every set is met once.
  const complete = (first: readonly Sum[], rest: readonly Sum[]): boolean => {
    for (const { sum, at } of first) {
      const least = total - within - sum;
      let low = 0;
      let high = rest.length;
      while (low < high) {
        const middle = (low + high) >> 1;
        if (rest[middle]!.sum < least) low = middle + 1;
        else high = middle;
      }
      for (; low < rest.length; low += 1) {
        const other = rest[low]!;
        if (other.sum > total + within - sum) break;
        if (other.at[0]! <= at[at.length - 1]!) continue;
        if (sets.length >= SETS_KEPT) return false;
        sets.push([...at, ...other.at].map((i) => sorted[i]!));
      }
    }
    return true;
  };
  const sortedSingles = [...singles].sort(bySum);
  const sortedPairs = [...pairs].sort(bySum);
  const all =
    complete(singles, sortedSingles) &&
    complete(pairs, sortedSingles) &&
    complete(pairs, sortedPairs);
  return { sets, all };
}

const keyOf = (answer: Answer): string =>
  JSON.stringify(answer.parts.map(({ id }) => id).sort());

export function findParts(
  wanted: Wanted,
  open: readonly OpenAmount[],
  options: FindOptions = {},
): Found {
  const total = Math.abs(cents(wanted.amount));
  const sign = Math.sign(wanted.amount);
  const at = dayNumber(wanted.day);
  const allowed = options.allowedDifference ?? 0;
  if (!Number.isSafeInteger(allowed) || allowed < 0)
    throw new RangeError(
      'The allowed difference is not a whole number of cents.',
    );
  if (new Set(open.map(({ id }) => id)).size !== open.length)
    throw new RangeError('One open amount was given twice.');
  const named = namer(wanted);
  const before = new Map(open.map((one) => [one.id, one.before ?? 0]));
  // By their key, so that the order they come in changes nothing.
  const inOrder = [...open].sort((a, b) => (a.id < b.id ? -1 : 1));
  const rows = inOrder.flatMap((one): Row[] => {
    if (Math.sign(cents(one.amount)) !== sign) return [];
    const apart = dayNumber(one.day) - at;
    return [
      {
        open: one,
        size: Math.abs(one.amount),
        apart,
        inDays: apart >= -one.days.before && apart <= one.days.after,
        namedBy: named(one),
      },
    ];
  });
  const near = rows.filter(({ inDays }) => inDays);
  const answer = (
    set: readonly Row[],
    how: Answer['how'] = 'whole',
  ): Answer => ({
    parts: [...set]
      .sort((a, b) => (a.open.id < b.open.id ? -1 : 1))
      .map((row) => ({
        id: row.open.id,
        amount: sign * (how === 'piece' ? total : row.size),
        namedBy: row.namedBy,
        apart: row.apart,
      })),
    how,
    parties:
      set.length === 1 ||
      (set[0]!.open.party != null &&
        set.every(({ open: { party } }) => party === set[0]!.open.party))
        ? 'one'
        : 'several',
    difference:
      how === 'piece'
        ? 0
        : sign * (total - set.reduce((sum, { size }) => sum + size, 0)),
  });

  const found = new Map<string, Answer>();
  const keep = (one: Answer) => {
    const key = keyOf(one);
    if (!found.has(key)) found.set(key, one);
  };
  const sum = (set: readonly Row[]) =>
    set.reduce((all, { size }) => all + size, 0);
  const fits = (set: readonly Row[]) =>
    set.length > 0 && Math.abs(total - sum(set)) <= allowed;

  for (const row of rows) if (fits([row])) keep(answer([row]));
  const parties = new Map<string, Row[]>();
  for (const row of near)
    if (row.open.party != null)
      parties.set(row.open.party, [
        ...(parties.get(row.open.party) ?? []),
        row,
      ]);
  let steps = options.steps ?? STEPS;
  for (const [, own] of parties) {
    if (own.length < 2) continue;
    for (const within of new Set([0, allowed]))
      smallSets(own, total, within).sets.forEach((set) => keep(answer(set)));
    const large = setsOf(own, total, steps);
    steps = large.left;
    large.sets.forEach((set) => keep(answer(set)));
    if (fits(own)) keep(answer(own));
  }
  // What the text itself names, however many and whoever they belong to.
  const byNumber = near.filter(({ namedBy }) => namedBy === 'number');
  if (byNumber.length > 1 && fits(byNumber)) keep(answer(byNumber));
  const several =
    near.length > SEVERAL_PARTIES_FROM
      ? { sets: [], all: false }
      : smallSets(near, total, 0);
  several.sets.forEach((set) => keep(answer(set)));
  for (const row of near)
    if (row.size > total + allowed && row.namedBy !== null)
      keep(answer([row], 'piece'));

  const daysOf = new Map(rows.map((row) => [row.open.id, row]));
  const isNear = (one: Answer) =>
    one.parts.every(({ id }) => daysOf.get(id)!.inDays);
  const isNamed = (one: Answer) =>
    one.parts.every(({ namedBy }) => namedBy !== null);
  const score = (one: Answer): number => {
    const toTheCent = one.difference === 0;
    const likely = isNamed(one)
      ? one.how === 'piece'
        ? 45
        : toTheCent
          ? 100
          : 80
      : one.parties === 'several'
        ? 20
        : !toTheCent
          ? 40
          : one.parts.length === 1
            ? 60
            : 50;
    return (
      likely +
      (one.parts.every(({ namedBy }) => namedBy === 'number') ? 5 : 0) +
      Math.min(4, Math.max(...one.parts.map(({ id }) => before.get(id)!))) -
      (isNear(one) ? 0 : 50)
    );
  };
  const farthest = (one: Answer) =>
    Math.max(...one.parts.map(({ apart }) => Math.abs(apart)));
  const ranked = [...found.values()]
    .map((one) => ({ one, points: score(one), key: keyOf(one) }))
    .sort(
      (a, b) =>
        b.points - a.points ||
        a.one.parts.length - b.one.parts.length ||
        farthest(a.one) - farthest(b.one) ||
        (a.key < b.key ? -1 : 1),
    )
    .map(({ one }) => one);
  const best = ranked[0];
  const answers = ranked.slice(0, ANSWERS_SHOWN);
  const ask = (unsure: Unsure): Found => ({ answers, sure: 'ask', unsure });

  if (!best) return ask({ why: 'nothing' });
  if (best.how === 'piece') return ask({ why: 'piece' });
  if (!isNear(best)) {
    const far = best.parts
      .map(({ id, apart }) => {
        const { days } = daysOf.get(id)!.open;
        return { apart, allowed: apart < 0 ? days.before : days.after };
      })
      .sort(
        (a, b) =>
          Math.abs(b.apart) - b.allowed - (Math.abs(a.apart) - a.allowed),
      )[0]!;
    return ask({
      why: 'days',
      apart: Math.abs(far.apart),
      allowed: far.allowed,
    });
  }
  if (best.parts.length > PROOF_PARTS) return ask({ why: 'manyParts' });
  // Another possible answer, whatever its name, to the cent or within the
  // allowed difference. Sets of several parties come
  // together by chance, so they count only beside one of their own.
  const others = ranked.filter(
    (one) =>
      one !== best &&
      one.how === 'whole' &&
      isNear(one) &&
      one.parts.length <= PROOF_PARTS &&
      (one.parties === 'one' || best.parties === 'several' || isNamed(one)),
  );
  if (others.length > 0)
    return ask({ why: 'several', answers: others.length + 1 });
  if (
    (options.otherLines ?? []).some((line) =>
      best.parts.some(({ id, amount }) => {
        if (
          Math.abs(line.amount - wanted.amount) > allowed &&
          Math.abs(line.amount - amount) > allowed
        )
          return false;
        const { day, days } = daysOf.get(id)!.open;
        const apart = dayNumber(day) - dayNumber(line.day);
        return apart >= -days.before && apart <= days.after;
      }),
    )
  )
    return ask({ why: 'otherLine' });
  if (!isNamed(best)) return ask({ why: 'notNamed' });
  if (options.notAllGiven) return ask({ why: 'notAllGiven' });
  if (best.parties === 'several' && !several.all)
    return ask({ why: 'notAllTried' });
  return {
    answers,
    sure: best.difference === 0 ? 'exact' : 'exactWithDifference',
    unsure: null,
  };
}
