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

import type {
  EngineSourceIndex,
  ProvidedSource,
} from '../../canonical-model/src/engine-sources.js';
import { usedSourceColumns } from '../../canonical-model/src/source-report-body.js';
import type { SourceReportChoices } from '../../canonical-model/src/source-report.js';
import {
  recordColumnLinks,
  recordColumnPath,
} from '../../canonical-model/src/record-sources.js';

export type PartStands = 'there' | 'ending' | 'away';

/** What one part consists of, as the switch wrote it down. A thing of several
 * parts is there where one of them is, unless the box explicitly needs both. */
export interface PartThings {
  readonly partId: string;
  readonly label: string;
  /** What is read of it, by ID: queries, sources, figures, questions. */
  readonly reads: readonly string[];
  readonly pages: readonly string[];
  readonly boxes: readonly string[];
  readonly sharedBoxes?: Readonly<
    Record<string, { readonly and?: string; readonly or?: string }>
  >;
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
  readonly request: PartsOfRequest;
  readonly of: ReadonlyMap<string, readonly PartThings[]>;
  readonly both: ReadonlySet<string>;
  readonly there: ReadonlySet<string>;
  /** The person's companies; null is every one. */
  readonly mine: ReadonlySet<string> | null;
  readonly boxes: readonly string[];
  /** Totals that stand on a record of another type, and add up what is of such a
   * part: there where all of it is. */
  readonly totals: readonly Total[];
  readonly seen: string;
}
interface Total {
  readonly fieldId: string;
  readonly needs: readonly string[];
}
const known = new WeakMap<object, Stands>();

const totals = new WeakMap<object, readonly Total[]>();
/** The totals of a release, each with the queries, fields and links it names. */
function totalsIn(payload: unknown): readonly Total[] {
  if (typeof payload !== 'object' || payload === null) return [];
  const before = totals.get(payload);
  if (before) return before;
  const { queries = [] } = payload as {
    readonly queries?: readonly {
      readonly rollups?: readonly Total[];
      readonly derivedTotals?: readonly Total[];
    }[];
  };
  const found = queries.flatMap((query) =>
    [...(query.rollups ?? []), ...(query.derivedTotals ?? [])].map(
      (total): Total => ({
        fieldId: total.fieldId,
        needs: [
          ...new Set(
            [...JSON.stringify(total).matchAll(/"([^"\s]+:[^"\s]+)"/gu)].map(
              ([, id]) => id!,
            ),
          ),
        ].filter((id) => id !== total.fieldId),
      }),
    ),
  );
  totals.set(payload, found);
  return found;
}

/** By whoever issues a view; `queries`: what its release has to read. */
export function bindParts(
  view: object,
  parts: PartsOfRequest | undefined,
  queries?: unknown,
) {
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
  const both = new Set<string>();
  const byId = new Map(parts.things.map((part) => [part.partId, part]));
  for (const part of parts.things) {
    for (const [id, rule] of Object.entries(part.sharedBoxes ?? {})) {
      const partner = rule.and ?? rule.or;
      const other = partner && byId.get(partner);
      const back = other && other.sharedBoxes?.[id];
      if (
        !partner ||
        partner === part.partId ||
        (rule.and && rule.or) ||
        !part.boxes.includes(id) ||
        (other &&
          (!other.boxes.includes(id) ||
            !back ||
            (rule.and ? back.and : back.or) !== part.partId))
      )
        throw new Error('The two parts of this box do not agree');
      // A registered part without an entry is present in the whole design.
      // A or B then needs no company check. A and B still needs A.
      if (rule.or && !other) of.delete(`boxes ${id}`);
      if (rule.and) both.add(id);
    }
  }
  // A total may add up another one.
  const touched = new Set([...of.keys()].map((key) => key.split(' ')[1]!));
  const counted = new Set<Total>();
  for (let more = true; more;) {
    more = false;
    for (const total of totalsIn(queries))
      if (!counted.has(total) && total.needs.some((id) => touched.has(id))) {
        counted.add(total);
        touched.add(total.fieldId);
        more = true;
      }
  }
  const there = parts.rows.filter(
    ({ state }) =>
      state === 'there' || (state === 'ending' && stillOpen() !== 'no'),
  );
  known.set(view, {
    request: parts,
    of,
    both,
    there: new Set(
      there.map(({ company, part }) => `${company.toLowerCase()} ${part}`),
    ),
    mine: parts.mine && new Set(parts.mine.map((one) => one.toLowerCase())),
    boxes: [...new Set(parts.things.flatMap(({ boxes }) => boxes))],
    totals: [...counted],
    seen: parts.seen,
  });
}
/** The writer asks about the original rows, including an ending which an
 * empty list no longer shows. Only the trusted issuer can bind a view. */
export const partsForWrite = (view: object): PartsOfRequest | undefined =>
  known.get(view)?.request;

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
  const needsBoth = kind === 'boxes' && stands.both.has(thing);
  const has = (company: string) => {
    const held = ({ partId }: PartThings) =>
      there.has(`${company.toLowerCase()} ${partId}`);
    return needsBoth ? parts.every(held) : parts.some(held);
  };
  if (companies.length) return companies.filter(has);
  for (const one of there) {
    const company = one.split(' ')[0]!;
    if ((!mine || mine.has(company)) && has(company)) return null;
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

/** Whether the rows of an engine that a list asks for are away. */
export const engineRowsAway = (
  view: object,
  { source }: { readonly source?: string | undefined },
  companies: readonly string[],
): boolean => source !== undefined && isAway(view, 'reads', source, companies);

/** Every box of such a part, wherever it stands, and every total of one. */
export const boxesOfParts = (view: object): readonly string[] => {
  const stands = known.get(view);
  return stands
    ? [...stands.boxes, ...stands.totals.map(({ fieldId }) => fieldId)]
    : [];
};
const NONE: ReadonlySet<string> = new Set();
/** One projection describes every row. A word must belong to all companies
 * left in that projection. A genuinely shared row names no company and keeps
 * the answer for any one of this person's companies. */
export function missingFromSelection(
  view: object,
  kind: 'boxes' | 'reads',
  thing: string,
  companies: readonly string[],
): boolean {
  const present = companiesWith(view, kind, thing, companies);
  return present !== null && present.length < Math.max(1, companies.length);
}

/** A total disappears with anything that it adds up. */
export function boxesAway(
  view: object,
  companies: readonly string[],
): ReadonlySet<string> {
  const stands = known.get(view);
  if (!stands) return NONE;
  const away = new Set(
    stands.boxes.filter((one) =>
      missingFromSelection(view, 'boxes', one, companies),
    ),
  );
  // In the order they were found: one that adds up another stands behind it.
  for (const { fieldId, needs } of stands.totals)
    if (
      needs.some(
        (id) =>
          away.has(id) || missingFromSelection(view, 'reads', id, companies),
      )
    )
      away.add(fieldId);
  return away;
}

/**
 * A source as it is in this company: without the columns that are a box away, go by
 * a link away or rest on a read away; `undefined` where the source itself is away.
 * So no reader of it can name what is not there, and none is told it lacks a right.
 */
export function sourceHere(
  view: object,
  source: ProvidedSource,
  companies: readonly string[],
): ProvidedSource | undefined {
  if (!known.has(view)) return source;
  if (missingFromSelection(view, 'reads', source.sourceId, companies))
    return undefined;
  const boxes = boxesAway(view, companies);
  const columns = source.columns.filter(({ columnId, rests }) => {
    const { fieldId, via } = recordColumnPath(columnId);
    return !(
      [fieldId, ...via, ...(recordColumnLinks(columnId) ?? [])].some((id) =>
        boxes.has(id),
      ) ||
      rests?.queryIds?.some((id) =>
        missingFromSelection(view, 'reads', id, companies),
      )
    );
  });
  return columns.length === source.columns.length
    ? source
    : {
        ...source,
        columns,
        order: source.order.filter(({ columnId }) =>
          columns.some((one) => one.columnId === columnId),
        ),
      };
}

/** All sources as they are in this company. */
export const sourcesHere = (
  view: object,
  sources: EngineSourceIndex | null,
  company: string,
): EngineSourceIndex | null =>
  known.has(view)
    ? (sources?.asIn((source) => sourceHere(view, source, [company])) ?? null)
    : sources;

/** Whether a report over the rows of an engine uses a column that is not there in
 * this company: then there is no such report, as with a total. */
export function reportAway(
  view: object,
  sources: () => EngineSourceIndex | null,
  choices: SourceReportChoices | null,
  company: string,
): boolean {
  const source =
    known.has(view) && choices ? sources()?.of(choices.sourceId) : undefined;
  if (!choices || !source) return false;
  const here = new Set(
    sourceHere(view, source, [company])?.columns.map((one) => one.columnId),
  );
  const used = usedSourceColumns(source, choices);
  return source.columns.some(
    ({ columnId }) => used.has(columnId) && !here.has(columnId),
  );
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
  const { queryId, kind } = (question ?? {}) as {
    readonly queryId?: unknown;
    readonly kind?: unknown;
  };
  return (
    typeof queryId === 'string' &&
    // Whether somebody may ask at all: it tells nothing of the query it names.
    kind !== 'semanticQueryPolicyInput' &&
    isAway(view, 'reads', queryId, [...companiesNamed(question)])
  );
}
