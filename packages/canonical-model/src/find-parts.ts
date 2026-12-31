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
 *
 * It is not exact either where the text or something open points elsewhere: the
 * text names the number of an open amount that is not in the answer; an equal
 * answer lies outside the days; or a name is only a piece of a longer known one.
 * What proves is read strictly, whole numbers and whole names; what raises a
 * doubt is read as widely as people write: "INVOICE 1001" for INV-1001.
 *
 * An amount may be an equal one on an own account that this one came from or
 * went to (`mirror`). It is an answer by itself, beside nothing, and the amount
 * alone proves nothing there: both texts have to name the other side.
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
  /** The other side of the same money: what its own text says, and what this
   * side is called. It is named only where each text names the other side. */
  readonly mirror?: {
    readonly text: string;
    readonly names: readonly string[];
    /** It is never booked without a person. */
    readonly asks?: true;
  };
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
  /** Names that are known beside those of what is open. A longer one of them that
   * the text begins to say takes a shorter one its proof. */
  readonly knownNames?: readonly string[];
  /** What the own accounts are called, also where nothing equal stands on them:
   * a longer one counts as above, and none of them is somebody. */
  readonly ownNames?: readonly string[];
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
  /** The text says the number of something open that is not in the answer. */
  | { readonly why: 'namesAnother'; readonly number: string }
  /** The text says a longer name than that of the answer. */
  | {
      readonly why: 'longerName';
      readonly name: string;
      readonly longer: string;
    }
  /** The other side of own money, and the text names somebody else. */
  | { readonly why: 'namesSomebody'; readonly name: string }
  /** The other side of own money that a person always says yes to. */
  | { readonly why: 'mirrorAsks' }
  /** Seen from its other side it is not the only answer, or not sure. */
  | { readonly why: 'otherSide' }
  /** What was paid online for a paper in it came already, and is not booked yet. */
  | { readonly why: 'cameOnline' }
  /** An equal answer is open, but not within the days. */
  | { readonly why: 'outsideDays'; readonly apart: number }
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

/** As the finder reads a text: capital letters, figures and single spaces. */
export const spokenWords = (text: string): string =>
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

/** Its words, with letters and digits apart: INV001001 is INV and 001001. */
const piecesOf = (text: string): readonly string[] =>
  spokenWords(text)
    .replace(/(?<=\p{L})(?=\p{N})|(?<=\p{N})(?=\p{L})/gu, ' ')
    .split(' ')
    .filter(Boolean);
const bare = (piece: string): string => piece.replace(/^0+(?=\p{N})/u, '');
/** How a number may be written, without the zeros in front: behind its own
 * letters, and as digits alone, which takes at least three of them. */
const formsOf = (
  number: string,
): {
  readonly lettered: readonly string[];
  readonly plain: readonly string[];
} => {
  const pieces = piecesOf(number);
  const groups = pieces.filter((piece) => /^\p{N}/u.test(piece));
  if (groups.length === 0) return { lettered: [], plain: [] };
  const letters = pieces.slice(0, pieces.indexOf(groups[0]!));
  const last = bare(groups.at(-1)!);
  // The year in front of a number says the year.
  const own = groups.filter(
    (group) => groups.length === 1 || !/^(?:19|20)\d\d$/.test(group),
  );
  return {
    lettered: letters.length
      ? [pieces.map(bare).join(' '), [...letters, last].join(' ')]
      : [],
    plain: [
      groups.map(bare).join(' '),
      bare(groups.join('')),
      ...own.map(bare),
    ].filter((one) => one.replace(/ /g, '').length >= 3),
  };
};

/** What the text says: whole numbers of papers, and whole names. */
export function textReader(wanted: Pick<Wanted, 'amount' | 'text'>): {
  /** The first of these numbers that stands in the text. */
  readonly numberIn: (numbers: readonly string[]) => string | undefined;
  /** Those of these names that stand in the text, the longest first. */
  readonly namesIn: (names: readonly string[]) => readonly string[];
  /** The first of `numbers` that the text may mean, however it is written, and
   * that is not as well one of `answer`. It proves nothing. */
  readonly numberMeant: (
    numbers: readonly string[],
    answer: readonly string[],
  ) => string | undefined;
  /** Whether the text says `name` together with the word that stands next to it
   * in `longer`, before or after it. */
  readonly saysMore: (name: string, longer: string) => boolean;
} {
  const text = ` ${spokenWords(wanted.text)} `;
  const digits = String(Math.abs(wanted.amount));
  // "TRANSFER 500" says the amount, not paper 500.
  const said = new Set([digits, digits.replace(/00$/, '')]);
  const spoken = piecesOf(wanted.text);
  const spelled = ` ${spoken.map(bare).join(' ')} `;
  // Without the amount itself, also as "1,200.00".
  const counted: string[] = [];
  for (let at = 0; at < spoken.length;) {
    let run = 0;
    for (
      let to = at, all = '';
      to < spoken.length && /^\p{N}/u.test(spoken[to]!);
      to += 1
    ) {
      all += spoken[to]!;
      if (said.has(all)) run = to + 1 - at;
    }
    counted.push(run ? '-' : bare(spoken[at]!));
    at += run || 1;
  }
  const figures = ` ${counted.join(' ')} `;
  return {
    numberMeant: (numbers, answer) => {
      const own = answer.map(formsOf);
      const beside = (kind: 'lettered' | 'plain', form: string) =>
        own.some((one) => one[kind].includes(form));
      return numbers.find((number) => {
        const { lettered, plain } = formsOf(number);
        return (
          lettered.some(
            (one) => spelled.includes(` ${one} `) && !beside('lettered', one),
          ) ||
          plain.some(
            (one) => figures.includes(` ${one} `) && !beside('plain', one),
          )
        );
      });
    },
    saysMore: (name, longer) => {
      const own = ` ${spokenWords(name)} `;
      const whole = ` ${spokenWords(longer)} `;
      for (
        let at = whole.indexOf(own);
        at >= 0;
        at = whole.indexOf(own, at + 1)
      ) {
        const before = whole.slice(0, at).split(' ').at(-1);
        const after = whole.slice(at + own.length).split(' ')[0];
        if (
          (before && text.includes(` ${before}${own}`)) ||
          (after && text.includes(`${own}${after} `))
        )
          return true;
      }
      return false;
    },
    numberIn: (numbers) =>
      numbers.find((number) => {
        const one = spokenWords(number);
        return (
          one.replace(/\D/g, '').length >= 3 &&
          !said.has(one) &&
          (text.includes(` ${one} `) ||
            text.includes(` ${one.replace(/ /g, '')} `))
        );
      }),
    namesIn: (names) =>
      names
        .filter((name) => {
          const one = spokenWords(name);
          return one.replace(/ /g, '').length >= 4 && text.includes(` ${one} `);
        })
        .sort((a, b) => spokenWords(b).length - spokenWords(a).length),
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
  const { numberIn, namesIn, numberMeant, saysMore } = textReader(wanted);
  const before = new Map(open.map((one) => [one.id, one.before ?? 0]));
  // By their key, so that the order they come in changes nothing.
  const inOrder = [...open].sort((a, b) => (a.id < b.id ? -1 : 1));
  const rows = inOrder.flatMap((one): Row[] => {
    if (Math.sign(cents(one.amount)) !== sign) return [];
    const apart = dayNumber(one.day) - at;
    const { mirror } = one;
    const named =
      namesIn(one.names ?? []).length > 0 &&
      (!mirror ||
        textReader({ ...wanted, text: mirror.text }).namesIn(mirror.names)
          .length > 0);
    return [
      {
        open: one,
        size: Math.abs(one.amount),
        apart,
        inDays: apart >= -one.days.before && apart <= one.days.after,
        namedBy: one.ruled
          ? 'rule'
          : numberIn(one.numbers ?? [])
            ? 'number'
            : named
              ? 'name'
              : null,
      },
    ];
  });
  const near = rows.filter(({ inDays }) => inDays);
  // The other side of own money is an answer alone and no part of a set.
  const addable = near.filter(({ open: { mirror } }) => !mirror);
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

  const whole = (row: Row) =>
    row.open.mirror ? row.size === total : fits([row]);
  for (const row of rows) if (whole(row)) keep(answer([row]));
  const parties = new Map<string, Row[]>();
  for (const row of addable)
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
  const byNumber = addable.filter(({ namedBy }) => namedBy === 'number');
  if (byNumber.length > 1 && fits(byNumber)) keep(answer(byNumber));
  const several =
    addable.length > SEVERAL_PARTIES_FROM
      ? { sets: [], all: false }
      : smallSets(addable, total, 0);
  several.sets.forEach((set) => keep(answer(set)));
  for (const row of addable)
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
  const inBest = new Set(best.parts.map(({ id }) => id));
  // What the text itself says against it comes first: then nothing of it is a
  // good guess either. A rule of the company does not get past it.
  const ownNumbers = best.parts.flatMap(
    ({ id }) => daysOf.get(id)!.open.numbers ?? [],
  );
  for (const one of inOrder) {
    const numbers = inBest.has(one.id) ? [] : (one.numbers ?? []);
    const number = numberIn(numbers) ?? numberMeant(numbers, ownNumbers);
    if (number !== undefined) return ask({ why: 'namesAnother', number });
  }
  const known = [
    ...new Set([
      ...(options.knownNames ?? []),
      ...(options.ownNames ?? []),
      ...inOrder.flatMap(({ names }) => names ?? []),
    ]),
  ];
  for (const { id, namedBy } of best.parts) {
    if (namedBy !== 'name') continue;
    const names = daysOf.get(id)!.open.names!;
    const name = namesIn(names)[0]!;
    const own = new Set(names.map(spokenWords));
    const longer = known.find(
      (one) => saysMore(name, one) && !own.has(spokenWords(one)),
    );
    if (longer !== undefined) return ask({ why: 'longerName', name, longer });
  }
  const mirror = daysOf.get(best.parts[0]!.id)!.open.mirror;
  if (mirror) {
    const [somebody] = namesIn(options.knownNames ?? []);
    if (somebody !== undefined)
      return ask({ why: 'namesSomebody', name: somebody });
  }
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
  if (mirror?.asks) return ask({ why: 'mirrorAsks' });
  if (options.notAllGiven) return ask({ why: 'notAllGiven' });
  if (best.parties === 'several' && !several.all)
    return ask({ why: 'notAllTried' });
  // An equal answer outside the days, of the same party or named: a month's bill
  // that is still open beside the new one. Nothing within the days is left here.
  const partyOf = (id: string) => daysOf.get(id)!.open.party ?? null;
  const own = new Set(best.parts.map(({ id }) => partyOf(id)));
  const ours = ({ open: { party } }: Row) => party != null && own.has(party);
  const could = rows.filter((row) => row.namedBy !== null || ours(row));
  const maybe = could.filter(({ open: one }) => !one.mirror);
  const sets = maybe.every(({ inDays }) => inDays)
    ? { sets: [], all: true }
    : // Of many old ones some always come near by chance: a set only to the cent.
      smallSets(maybe, total, 0);
  const outside = [
    ...could.filter((row) => whole(row)).map((row) => [row]),
    ...sets.sets,
  ]
    .filter(
      (set) =>
        set.some(({ inDays }) => !inDays) &&
        (set.every(({ namedBy }) => namedBy !== null) ||
          (ours(set[0]!) &&
            set.every(({ open }) => open.party === set[0]!.open.party))),
    )
    .map((set) =>
      Math.max(
        ...set
          .filter(({ inDays }) => !inDays)
          .map(({ apart }) => Math.abs(apart)),
      ),
    );
  if (outside.length > 0)
    return ask({ why: 'outsideDays', apart: Math.min(...outside) });
  if (!sets.all) return ask({ why: 'notAllTried' });
  return {
    answers,
    sure: best.difference === 0 ? 'exact' : 'exactWithDifference',
    unsure: null,
  };
}
