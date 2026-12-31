/**
 * OTHER-NAMES-1: where a part of the product adds what it knows to a search.
 * Each part registers its own place from its own file; the search asks all of
 * them and names none. There are three questions, and a place answers those it
 * can:
 *
 * - `findPlaces`: the search over everything (`find-read.ts`). The place says
 *   which records it found, and in what; the search reads each through the list
 *   of its type, as the person who typed, before it tells of it.
 * - `listPlaces`: the search of one list (`module-runtime-interpreter.ts`). The
 *   place adds a condition: a row that meets it is found as well.
 * - `namedPlaces` (`runtime/src/named-records.ts`): which records a scanned or
 *   written text names, exactly.
 *
 * Both halves here stay within what the list itself may show: no place can add
 * a record, a company or a type that the person's own list keeps back. A place
 * that knows more secret things than the record (the text of a file) asks for
 * the right to THAT itself, before it answers.
 */
import type { PoolClient } from 'pg';

import type { FITS } from '../../canonical-model/src/find-source.js';
import type { SharedListMatchMode } from '../../runtime/src/list-behavior/index.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { EnginePrepareAsk } from './engine-source-reads.js';

/** A record a place found, and what the person reads under "Found in". */
export interface FoundAt {
  readonly entityId: string;
  readonly recordId: string;
  /** "Other name: skidder", "manual.pdf, page 3: ...". */
  readonly where: string;
  readonly fit: (typeof FITS)[keyof typeof FITS];
}
export interface FoundByPlace {
  readonly found: readonly FoundAt[];
  /** Types of which there are more than these. Only what this person may know
   * of counts: a file they may not open is not "more". */
  readonly more?: readonly string[];
  /** FILE-SEARCH-3: what this place did not look into, as sentences: the page
   * says them with the answer, the assistant too. They too hold only what this
   * person may know of, numbers above all. */
  readonly said?: readonly string[];
}
/** Of these records of a type, those that the type's own list gives this person. */
export type RecordsSeen = (
  entityId: string,
  recordIds: readonly string[],
) => Promise<ReadonlySet<string>>;
export interface FindPlace {
  readonly placeId: string;
  /** `entityIds`: the types this person may search. Not asked again with a
   * slip in the word. What it throws is said as "could not be read". */
  find(
    at: EnginePrepareAsk,
    entityIds: readonly string[],
    text: string,
    seen: RecordsSeen,
  ): Promise<FoundByPlace>;
}

export interface ListSearchAsk {
  readonly view: RequestRuntimeView;
  readonly entityId: string;
  /** The companies whose records the list reads; null: shared records. */
  readonly companies: readonly string[] | null;
  readonly text: string;
  readonly matchMode: 'exact' | SharedListMatchMode;
}
/** `record`: the SQL of a row's record ID. `parameter` binds a value and gives
 * its place: no value is ever written into the text. */
export type ListSearchTerm = (
  record: string,
  parameter: (value: unknown) => string,
) => string;
export interface ListPlace {
  readonly placeId: string;
  /** Null: this place has nothing for the type, and the statement keeps its
   * bytes. It is on the connection of the list, under the list's own role. */
  term(client: PoolClient, ask: ListSearchAsk): Promise<ListSearchTerm | null>;
}

function registry<Place extends { readonly placeId: string }>() {
  const places = new Map<string, Place>();
  return {
    all: (): readonly Place[] => [...places.values()],
    /** Answers with how to take it off again, for a test. */
    add(place: Place): () => void {
      const prior = places.get(place.placeId);
      if (prior && prior !== place)
        throw new Error(`Search place ${place.placeId} is registered twice`);
      places.set(place.placeId, place);
      return () => void places.delete(place.placeId);
    },
  };
}
const finds = registry<FindPlace>();
const lists = registry<ListPlace>();
export const findPlaces = finds.all;
export const registerFindPlace = finds.add;
export const registerListPlace = lists.add;

/** What the places add to the search of one list, one after the other: they
 * share its connection. */
export async function listSearchTerms(
  client: PoolClient,
  ask: ListSearchAsk,
): Promise<readonly ListSearchTerm[]> {
  if (ask.text.trim() === '') return [];
  const terms: ListSearchTerm[] = [];
  for (const place of lists.all()) {
    const term = await place.term(client, ask);
    if (term) terms.push(term);
  }
  return terms;
}
