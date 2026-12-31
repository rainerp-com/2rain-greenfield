/**
 * PARTS-2, reads: a part of the program that one own company has and another has
 * not. Which parts there are that are not of every company, what each consists of
 * and how it stands in each company is read once, when a request is let in, and
 * every reader asks here. It names no part, type, page or trade.
 *
 * A release without such a part has none beside its view: then nothing is asked
 * and nothing is left out. What cannot be told is refused: a read of the states
 * that fails lets no request in, and a company or a state that nobody knows is
 * "away", never "there".
 */

export type PartStands = 'there' | 'ending' | 'away';

/** What one part consists of, as the switch wrote it down. A thing of several
 * parts is there where one of them is. */
export interface PartThings {
  readonly partId: string;
  readonly label: string;
  /** What is read of it, by ID: queries, sources, figures, questions. */
  readonly reads: readonly string[];
  readonly pages: readonly string[];
  readonly boxes: readonly string[];
}
export interface PartsOfRequest {
  readonly things: readonly PartThings[];
  /** The number of the newest change, for what is remembered of an answer. */
  readonly seen: string;
  /** Where a part stands. A company that is not named has none of it. */
  readonly rows: readonly {
    readonly company: string;
    readonly part: string;
    readonly state: string;
  }[];
  /** The companies in which this person has a role; null is every one. */
  readonly mine: readonly string[] | null;
}

/** Whether something of a part that is ending is still open in a company. */
type StillOpen = 'yes' | 'no' | 'notKnown';
/**
 * The place where that is answered: for one company, never by the rights of the
 * person, and yes where it cannot be read. Nothing answers it yet, so a part that
 * is ending stays visible.
 */
const stillOpen = (): StillOpen => 'notKnown';

const KINDS = ['reads', 'pages', 'boxes'] as const;
export type PartThing = (typeof KINDS)[number];
interface Stands {
  readonly of: ReadonlyMap<string, readonly PartThings[]>;
  readonly there: ReadonlySet<string>;
  /** The person's companies; null is every one. */
  readonly mine: ReadonlySet<string> | null;
  readonly boxes: readonly string[];
  readonly seen: string;
}
const known = new WeakMap<object, Stands>();

/** By whoever issues a view. */
export function bindParts(view: object, parts: PartsOfRequest | undefined) {
  if (!parts?.things.length) return;
  const of = new Map<string, PartThings[]>();
  for (const part of parts.things)
    for (const kind of KINDS)
      for (const one of new Set(part[kind])) {
        const key = `${kind} ${one}`;
        const before = of.get(key);
        if (before) before.push(part);
        else of.set(key, [part]);
      }
  const there = parts.rows.filter(
    ({ state }) =>
      state === 'there' || (state === 'ending' && stillOpen() !== 'no'),
  );
  known.set(view, {
    of,
    there: new Set(
      there.map(({ company, part }) => `${company.toLowerCase()} ${part}`),
    ),
    mine: parts.mine && new Set(parts.mine.map((one) => one.toLowerCase())),
    boxes: [...new Set(parts.things.flatMap(({ boxes }) => boxes))],
    seen: parts.seen,
  });
}
/** Whether anything is of one company here; without it nobody need ask. */
export const hasParts = (view: object): boolean => known.has(view);
/** A view made from another one goes on with what that request saw. */
export function samePartsAs(from: object, to: object) {
  const stands = known.get(from);
  if (stands) known.set(to, stands);
}

/**
 * Of these companies, those in which this thing is there; null: it is of no such
 * part, and every company has it. None named, as for a type that all companies
 * share: null where one company of this person has it, and else `[]`.
 */
export function companiesWith(
  view: object,
  kind: PartThing,
  thing: string,
  companies: readonly string[],
): readonly string[] | null {
  const stands = known.get(view);
  const parts = stands?.of.get(`${kind} ${thing}`);
  if (!stands || !parts) return null;
  const { there, mine } = stands;
  if (companies.length)
    return companies.filter((company) =>
      parts.some(({ partId }) =>
        there.has(`${company.toLowerCase()} ${partId}`),
      ),
    );
  for (const one of there) {
    const [company, partId] = one.split(' ') as [string, string];
    if (
      (!mine || mine.has(company)) &&
      parts.some((part) => part.partId === partId)
    )
      return null;
  }
  return [];
}
/** Whether a thing is in none of these companies, or in none of the person's. */
export const isAway = (
  view: object,
  kind: PartThing,
  thing: string,
  companies: readonly string[] = [],
): boolean => companiesWith(view, kind, thing, companies)?.length === 0;

/** Every box of such a part, wherever it stands. */
export const boxesOfParts = (view: object): readonly string[] =>
  known.get(view)?.boxes ?? [];
const NONE: ReadonlySet<string> = new Set();
/** Those of them that are there in none of these companies, or in none of the
 * person's where none is named. */
export function boxesAway(
  view: object,
  companies: readonly string[],
): ReadonlySet<string> {
  const boxes = boxesOfParts(view);
  return boxes.length
    ? new Set(boxes.filter((one) => isAway(view, 'boxes', one, companies)))
    : NONE;
}

/**
 * What a page over several companies says of those that do not have the part of
 * a read: the part by its name, and which of this person's. Where one company is
 * asked, or none has it, nothing is said: there is no such page then.
 */
export function withoutThePart(
  view: object,
  kind: PartThing,
  thing: string,
  companies: readonly string[],
): { readonly part: string; readonly companies: readonly string[] } | null {
  const having = companiesWith(view, kind, thing, companies);
  if (!having?.length) return null;
  const { of, mine } = known.get(view)!;
  const without = companies.filter(
    (one) => !having.includes(one) && (!mine || mine.has(one.toLowerCase())),
  );
  return without.length
    ? { part: of.get(`${kind} ${thing}`)![0]!.label, companies: without }
    : null;
}
/** “Harbour Kites does not have Lending.” */
export const withoutWords = (names: readonly string[], part: string): string =>
  names.length === 1
    ? `${names[0]!} does not have ${part}.`
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!} do not have ${part}.`;

/** For whoever remembers an answer beyond one request: it counts for these states
 * alone. Empty where no part is of one company. */
export const partsSeen = (view: object): string => known.get(view)?.seen ?? '';

const COMPANY_KEY =
  /^(?:legalEntityId|legal_entity_id)$|_legal_entity_(?:id|scope)$/u;
/** The companies a question names, by the names the policy knows them by. */
function companiesNamed(value: unknown, found = new Set<string>()) {
  if (Array.isArray(value)) for (const one of value) companiesNamed(one, found);
  else if (value && typeof value === 'object')
    for (const [key, one] of Object.entries(value))
      if (COMPANY_KEY.test(key))
        for (const id of Array.isArray(one) ? (one as unknown[]) : [one])
          found.add(String(id));
      else companiesNamed(one, found);
  return found;
}
/**
 * The wall behind every reader: a question to the policy about one query is
 * answered no where that query is of a part that the company does not have. So
 * what a list joins, a total counts, a search looks through, a page offers or an
 * engine rests on is asked as the list itself is. A press names no query, and is
 * asked at its own door.
 */
export function readIsAway(view: object, question: unknown): boolean {
  if (!known.has(view)) return false;
  const { queryId } = (question ?? {}) as { readonly queryId?: unknown };
  return (
    typeof queryId === 'string' &&
    isAway(view, 'reads', queryId, [...companiesNamed(question)])
  );
}
