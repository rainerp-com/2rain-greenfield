import {
  partnerCodesNamed,
  thingsOf,
  type LinkedRecord,
} from './partner-codes.js';
import { pinnedRecordReadQuery } from './record-read-state.js';
import type { RecordCodesGateway } from './record-codes.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import {
  registeredQueryFromPinnedView,
  MalformedLegalEntityScopeArgumentError,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type RegisteredQueryDefinition,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from './semantic-query-gateway.js';

/**
 * SCAN-1: the one answer to "which records does this text name", for a search,
 * a scan and everything that takes one. It gathers the codes put on records,
 * the numbers records have of their own, and the other names a list says its
 * records are found by (`searchChildren`: a barcode kept on an item). Every
 * record is read as the person; what they may not read is passed over without
 * a word. It knows no type by name: any type with a page takes part.
 *
 * One record: use it. Several: ask which, never the first. A read that failed
 * is no "nobody has it": it is thrown, and whoever asked says that it could not
 * be looked up. Only what policy keeps from the person is passed over.
 */
export interface NamedRecord {
  readonly entityId: string;
  readonly recordId: string;
  /** The batch or unit of the record a code named; null: the record. */
  readonly trackingNumber: string | null;
  /** What the record is called; null when it has no name to show. */
  readonly label: string | null;
  /** It was removed, or merged into another one: its page says which. */
  readonly archived: boolean;
  /** PARTNER-CODES-1: whose code it was found by, "4711 at Acme". */
  readonly said?: string;
}
export interface NamedRecords {
  readonly records: readonly NamedRecord[];
  /** Something is only CALLED this. A name is no number: it never opens. */
  readonly nameOnly: boolean;
}

export const NAMED_TEXT_MAXIMUM_LENGTH = 120;
/** Reads at a time, for one text. */
const AT_ONCE = 4;

type Row = Readonly<Record<string, unknown>>;
type Queries = Pick<SemanticQueryGateway, 'invoke' | 'previewEligibility'>;
export interface NamedAsk {
  readonly view: RequestRuntimeView;
  readonly company: string | null;
  readonly queries: Queries;
  readonly codes?: Pick<RecordCodesGateway, 'find'> | undefined;
  /** Of several companies, one after the other: `codes` alone, which is one read
   * for each, or the `numbers`. */
  readonly only?: 'codes' | 'numbers';
  /** False: types every company shares were asked already, in another one. */
  readonly shared?: boolean;
  /** PARTNER-CODES-1: what the form or record already names: the codes of a
   * partner among these are asked, and nobody else's. `none`: no partner's. */
  readonly named?: readonly LinkedRecord[] | 'none';
  /** One read after the other: they share the connection of a transaction. */
  readonly inOrder?: boolean;
}

/**
 * OTHER-NAMES-1: a part of the product that knows more texts a record is named
 * by registers here, from its own file. It says which records; each is read as
 * the person before anybody is told of it. `group`: whether it is asked with
 * the codes (one quick read for each company) or with the numbers.
 */
export interface NamedPlace {
  readonly placeId: string;
  readonly group: 'codes' | 'numbers';
  find(
    ask: NamedAsk,
    text: string,
  ): Promise<
    readonly (Pick<NamedRecord, 'entityId' | 'recordId' | 'said'> & {
      readonly trackingNumber?: string | null;
    })[]
  >;
}
const places = new Map<string, NamedPlace>();
/** Answers with how to take it off again, for a test. */
export function registerNamedPlace(place: NamedPlace): () => void {
  const prior = places.get(place.placeId);
  if (prior && prior !== place)
    throw new Error(`Search place ${place.placeId} is registered twice`);
  places.set(place.placeId, place);
  return () => void places.delete(place.placeId);
}

const rows = (value: unknown): readonly Row[] =>
  Array.isArray(value) ? (value as Row[]) : [];
const target = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId ?? value);

/** The types that have a page, and the types that are another name of one. */
function pagesOf(view: RequestRuntimeView) {
  const surfaces = rows(
    (view.projections.surface.payload as { surfaces?: unknown }).surfaces,
  ).filter((surface) => surface.lifecycle !== 'retired');
  const typeOf = (queryId: unknown) =>
    registeredQueryFromPinnedView(view, String(queryId))?.sourceEntityId;
  const pages = new Set<string>();
  const nameOf = new Map<string, { parent: string; relation: string }>();
  for (const surface of surfaces) {
    const type = typeOf(surface.dataSourceQueryId);
    if (!type) continue;
    if (surface.surfaceRole === 'record') pages.add(type);
    const list = surface.list as { searchChildren?: unknown } | undefined;
    for (const child of rows(list?.searchChildren)) {
      const other = typeOf(target(child.query));
      if (other && other !== type)
        nameOf.set(other, { parent: type, relation: target(child.relation) });
    }
  }
  return { pages, nameOf };
}

function resolvesOf(view: RequestRuntimeView): RegisteredQueryDefinition[] {
  return rows(
    (view.projections.query.payload as { queries?: unknown }).queries,
  ).flatMap((query) => {
    const definition =
      query.queryType === 'resolve'
        ? registeredQueryFromPinnedView(view, String(query.queryId))
        : undefined;
    return definition?.lifecycle === 'active' &&
      definition.resolveMatchKeys?.length
      ? [definition]
      : [];
  });
}

/**
 * A type's own lookup, by exactly its name or its code: the one that a scan, a
 * search, a file and a line somebody writes all ask. Two are none: nobody knows
 * which one its owner means.
 */
export function ownLookup(
  view: RequestRuntimeView,
  entityId: string,
): RegisteredQueryDefinition | undefined {
  const own = resolvesOf(view).filter((one) => one.sourceEntityId === entityId);
  return own.length === 1 ? own[0] : undefined;
}

/** What this person is not to know, or what is of no company here. */
const passedOver = (error: unknown): undefined => {
  if (
    error instanceof SemanticQueryPolicyDeniedError ||
    error instanceof MalformedLegalEntityScopeArgumentError
  )
    return undefined;
  throw error;
};
const fold = (value: unknown) =>
  typeof value === 'string' ? value.trim().toLowerCase() : null;

function labelOf(
  record: SemanticRecordDto | undefined,
  resolve: RegisteredQueryDefinition | undefined,
): string | null {
  const shown = (authority: string) => {
    for (const key of resolve?.resolveMatchKeys ?? []) {
      if (key.authority !== authority) continue;
      if (record?.withheldFieldIds?.includes(key.fieldId)) continue;
      const value =
        record?.displayValues?.[key.fieldId] ?? record?.values[key.fieldId];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
    return null;
  };
  const name = shown('advisory');
  const number = shown('identifier');
  return name && number && name !== number
    ? `${name} (${number})`
    : (name ?? number);
}

export async function recordsNamed(
  ask: NamedAsk,
  text: string,
): Promise<NamedRecords> {
  const { view, company, queries } = ask;
  const said = text.trim();
  if (!said || said.length > NAMED_TEXT_MAXIMUM_LENGTH)
    return { records: [], nameOnly: false };
  const { pages, nameOf } = pagesOf(view);
  const resolves = resolvesOf(view);
  const resolveOf = (entityId: string) =>
    resolves.find((one) => one.sourceEntityId === entityId);
  const found = new Map<string, NamedRecord>();
  const keep = (one: NamedRecord) => {
    const key = `${one.entityId} ${one.recordId} ${one.trackingNumber ?? ''}`;
    const known = found.get(key);
    // Found by its own code and by a partner's: the partner is still told.
    if (known && one.said && !known.said)
      found.set(key, { ...known, said: one.said });
    if (pages.has(one.entityId) && !known) found.set(key, one);
  };
  /** The record through its type's own read; undefined: not for this person. */
  const readOne = async (entityId: string, recordId: string) => {
    const read = pinnedRecordReadQuery(view, entityId);
    const scope = read?.legalEntityScope?.operand.parameterId;
    if (!read || (scope && !company)) return undefined;
    try {
      const { records } = await queries.invoke(view, {
        arguments: {
          recordId,
          includeArchived: true,
          ...(scope ? { [scope]: company } : {}),
        },
        queryId: read.queryId,
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      });
      return records.length === 1 && records[0]!.recordId === recordId
        ? records[0]
        : undefined;
    } catch (error) {
      return passedOver(error);
    }
  };

  const coded =
    ask.only === 'numbers' ? [] : await ask.codes?.find(view, company, text);
  for (const one of coded ?? []) {
    const read = await readOne(one.entityId, one.recordId);
    keep({
      ...one,
      label: labelOf(read, resolveOf(one.entityId)),
      archived: read?.archived === true,
    });
  }

  // PARTNER-CODES-1: what a partner calls a record, before what it is called.
  const things =
    ask.only === 'numbers' || ask.named === 'none'
      ? []
      : thingsOf(
          await partnerCodesNamed(
            { view, company, queries, ...(ask.named && { named: ask.named }) },
            text,
          ).then(({ codes }) => codes),
        );
  for (const { thing, said: by } of things) {
    const read = await readOne(thing.entityId, thing.recordId);
    if (read)
      keep({
        entityId: thing.entityId,
        recordId: thing.recordId,
        trackingNumber: null,
        label: labelOf(read, resolveOf(thing.entityId)) ?? thing.label,
        archived: read.archived === true,
        said: by,
      });
  }

  for (const place of places.values()) {
    if (ask.only && ask.only !== place.group) continue;
    for (const one of await place.find(ask, said)) {
      const read = await readOne(one.entityId, one.recordId);
      if (read)
        keep({
          ...one,
          trackingNumber: one.trackingNumber ?? null,
          label: labelOf(read, resolveOf(one.entityId)),
          archived: read.archived === true,
        });
    }
  }

  if (ask.only === 'codes')
    return { records: [...found.values()], nameOnly: false };
  let nameOnly = false;
  const one = async (query: RegisteredQueryDefinition) => {
    const scope = query.legalEntityScope?.operand.parameterId;
    if (scope && !company) return [];
    let result;
    try {
      // Asked first without reading: a type the person may not read leaves no
      // refusal behind for every scan.
      if (
        (await queries.previewEligibility(view, query.queryId, company)) !==
        'eligible'
      )
        return [];
      result = await queries.invoke(view, {
        arguments: {
          includeArchived: false,
          limit: query.maximumResultCount,
          text: said,
          ...(scope ? { [scope]: company } : {}),
        },
        queryId: query.queryId,
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      });
    } catch (error) {
      return passedOver(error) ?? [];
    }
    const numbers = query
      .resolveMatchKeys!.filter((key) => key.authority === 'identifier')
      .map((key) => key.fieldId);
    // `exact` also when a merged duplicate had the number: the kept record.
    const exact = result.outcome === 'exact' && result.records.length === 1;
    const matched = result.records.filter(
      (record) =>
        exact ||
        numbers.some((field) => fold(record.values[field]) === fold(said)),
    );
    if (matched.length < result.records.length) nameOnly = true;
    return matched;
  };
  const asked = resolves.filter(
    (query) =>
      (pages.has(query.sourceEntityId) || nameOf.has(query.sourceEntityId)) &&
      (ask.shared !== false || query.legalEntityScope !== undefined),
  );
  const atOnce = ask.inOrder ? 1 : AT_ONCE;
  for (let at = 0; at < asked.length; at += atOnce) {
    const batch = asked.slice(at, at + atOnce);
    const answers = await Promise.all(batch.map(one));
    for (const [index, records] of answers.entries()) {
      const query = batch[index]!;
      const named = nameOf.get(query.sourceEntityId);
      for (const record of records) {
        if (!named) {
          keep({
            entityId: query.sourceEntityId,
            recordId: record.recordId,
            trackingNumber: null,
            label: labelOf(record, query),
            archived: record.archived,
          });
          continue;
        }
        // Another name of a record: the record itself is meant.
        const recordId = record.values[named.relation];
        const read =
          typeof recordId === 'string'
            ? await readOne(named.parent, recordId)
            : undefined;
        if (read && !read.archived)
          keep({
            entityId: named.parent,
            recordId: read.recordId,
            trackingNumber: null,
            label: labelOf(read, resolveOf(named.parent)),
            archived: false,
          });
      }
    }
  }
  return { records: [...found.values()], nameOnly };
}
