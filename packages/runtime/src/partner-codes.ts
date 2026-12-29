import {
  PARTNER_CODE_MAXIMUM_LENGTH,
  partnerCodeKey,
  pinnedPartnerCodes,
  type BoundPartnerCodes,
} from '../../canonical-model/src/partner-codes.js';
import { SHARED_LIST_QUERY_VERSION } from './list-behavior/index.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import { pinnedRecordReadQuery } from './record-read-state.js';
import {
  MalformedLegalEntityScopeArgumentError,
  MAXIMUM_RELATION_TARGETS,
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from './semantic-query-gateway.js';

/**
 * PARTNER-CODES-1: the one answer to "what does this partner call it" and "what
 * is this code at that partner". The rows are read by their type's own list, as
 * the person, joined to the names at both links: who may not see one of the two
 * is told of neither. It knows no type by name.
 *
 * A read that failed is thrown, never "nobody has it"; only what policy keeps
 * from the person is passed over.
 */
export interface LinkedRecord {
  readonly entityId: string;
  readonly recordId: string;
}
export interface PartnerCode {
  /** The row itself, a record people can open. */
  readonly row: LinkedRecord;
  readonly partner: LinkedRecord & { readonly label: string };
  readonly thing: LinkedRecord & { readonly label: string | null };
  readonly code: string;
  readonly words: string | null;
}
export interface PartnerCodeAsk {
  readonly view: RequestRuntimeView;
  readonly company: string | null;
  readonly queries: Pick<SemanticQueryGateway, 'invoke'>;
  /** Only codes of things of this type. */
  readonly thingType?: string;
  /**
   * The records the page, the row or the paper names. Where one of them is of
   * the type at the partner link, only codes of those are asked for.
   */
  readonly named?: readonly LinkedRecord[];
}

/** So many rows of one code are told apart; more are cut, and said to be. */
const MOST = 50;

/** Whose codes, among the records something names. */
export const partnersNamed = (
  type: BoundPartnerCodes,
  named: readonly LinkedRecord[] | undefined,
): readonly string[] => [
  ...new Set(
    (named ?? [])
      .filter(({ entityId }) => entityId === type.partner.entityId)
      .map(({ recordId }) => recordId),
  ),
];

const passedOver = (error: unknown): null => {
  if (
    error instanceof SemanticQueryPolicyDeniedError ||
    error instanceof MalformedLegalEntityScopeArgumentError
  )
    return null;
  throw error;
};

const textOf = (row: SemanticRecordDto, fieldId: string | undefined) => {
  if (!fieldId || row.withheldFieldIds?.includes(fieldId)) return null;
  const value = row.displayValues?.[fieldId] ?? row.values[fieldId];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
};

/** Rows of one type of codes, in one read. */
async function rowsOf(
  { view, company, queries }: PartnerCodeAsk,
  type: BoundPartnerCodes,
  look: {
    readonly search?: string;
    readonly matchMode?: 'exactly' | 'begins';
    readonly at?: { readonly relationId: string; readonly recordId: string };
    readonly most?: number;
    readonly archived?: boolean;
    readonly cursor?: string | null;
  },
): Promise<{
  readonly codes: readonly PartnerCode[];
  /** Every row that was read, also one whose names are not told. */
  readonly rowIds: readonly string[];
  readonly more: boolean;
  readonly next: string | null;
}> {
  const none = { codes: [], rowIds: [], more: false, next: null };
  const list = registeredQueryFromPinnedView(view, type.listQueryId);
  const scope = list?.legalEntityScope;
  if (!list || (scope && !company)) return none;
  const result = await queries
    .invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: list.queryId,
      arguments: {
        includeArchived: look.archived === true,
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company!],
        }),
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor: look.cursor ?? null,
          pageSize: Math.min(look.most ?? MOST, list.maximumResultCount),
          search: look.search ?? '',
          matchMode: look.matchMode ?? 'exactly',
          sort: [{ fieldId: type.codeFieldId, direction: 'ascending' }],
          relationLabels: [
            { side: type.partner, relationId: type.partnerRelationId },
            { side: type.thing, relationId: type.thingRelationId },
          ].map(({ side, relationId }) => ({
            fieldId: side.fieldId,
            queryId: side.queryId,
            relationId,
          })),
          ...(look.at && { referenceScope: look.at }),
        },
      },
    })
    .catch(passedOver);
  if (!result) return none;
  if (result.outcome !== 'exact')
    throw new Error('The codes of partners could not be read.');
  return {
    codes: result.records.flatMap((row): PartnerCode[] => {
      const partner = row.relationLabels?.[type.partnerRelationId];
      const thing = row.relationLabels?.[type.thingRelationId];
      const code = textOf(row, type.codeFieldId);
      // Without a name it is not for this person, or not there.
      return partner?.recordId && partner.label && thing?.recordId && code
        ? [
            {
              row: { entityId: type.entityId, recordId: row.recordId },
              partner: {
                entityId: type.partner.entityId,
                recordId: partner.recordId,
                label: partner.label,
              },
              thing: {
                entityId: type.thing.entityId,
                recordId: thing.recordId,
                label: thing.label,
              },
              code,
              words: textOf(row, type.wordsFieldId),
            },
          ]
        : [];
    }),
    rowIds: result.records.map(({ recordId }) => recordId),
    more: result.listCoverage?.hasMore === true,
    next: result.listCoverage?.nextCursor ?? null,
  };
}

/** The record itself, as this person may open it, or null. */
async function opened(
  { view, company, queries }: PartnerCodeAsk,
  readQueryId: string | null,
  recordId: string,
): Promise<SemanticRecordDto | null> {
  const query = readQueryId
    ? registeredQueryFromPinnedView(view, readQueryId)
    : undefined;
  const scope = query?.legalEntityScope;
  if (!query || (scope && !company)) return null;
  const result = await queries
    .invoke(
      view,
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId,
          includeArchived: false,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company!],
          }),
        },
      },
      { acceptNamesOnly: true },
    )
    .catch(passedOver);
  const record = result?.records[0];
  return record?.recordId === recordId && !record.archived ? record : null;
}

/**
 * The partners a record names, by any of its links or fields, as this person
 * may read them. Empty for a design without codes of partners, without a read.
 */
export async function partnersOf(
  ask: PartnerCodeAsk,
  record: LinkedRecord,
): Promise<readonly LinkedRecord[]> {
  const found: LinkedRecord[] = [];
  for (const type of pinnedPartnerCodes(ask.view.projections.surface.payload)) {
    const names = type.names.filter(
      ({ entityId }) => entityId === record.entityId,
    );
    const read =
      names.length && pinnedRecordReadQuery(ask.view, record.entityId);
    if (!read) continue;
    const links = names.flatMap(({ id, kind }) =>
      kind === 'link' ? [id] : [],
    );
    const scope = read.legalEntityScope;
    if (scope && !ask.company) continue;
    const result = await ask.queries
      .invoke(ask.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: read.queryId,
        arguments: {
          recordId: record.recordId,
          includeArchived: false,
          ...(links.length && {
            relationTargets: links.slice(0, MAXIMUM_RELATION_TARGETS),
          }),
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? ask.company : [ask.company!],
          }),
        },
      })
      .catch(passedOver);
    const row = result?.records[0];
    if (row?.recordId !== record.recordId) continue;
    for (const { id, kind } of names) {
      const value =
        kind === 'link' ? row.relationLabels?.[id]?.recordId : row.values[id];
      if (typeof value === 'string' && value)
        found.push({ entityId: type.partner.entityId, recordId: value });
    }
  }
  return found;
}

export interface PartnerCodesFound {
  /** Exactly the text, then those that begin with it where that was asked. */
  readonly codes: readonly PartnerCode[];
  /** How many of them, from the first, are exactly the text. */
  readonly exact: number;
  /** More rows have this text than are told. */
  readonly more: boolean;
}

/**
 * The codes this text is. With a partner among `named`, those of that partner
 * alone; else those of every partner the person may see. One row for one thing
 * of one partner.
 */
export async function partnerCodesNamed(
  ask: PartnerCodeAsk,
  text: string,
  /** What begins with the text too, for a box somebody still types in; only
   * where a partner is known. */
  begins = false,
): Promise<PartnerCodesFound> {
  const said = text.trim();
  const key = partnerCodeKey(said);
  const found: { code: PartnerCode; exact: boolean }[] = [];
  let more = false;
  if (key && said.length <= PARTNER_CODE_MAXIMUM_LENGTH)
    for (const type of pinnedPartnerCodes(
      ask.view.projections.surface.payload,
    )) {
      if (ask.thingType && type.thing.entityId !== ask.thingType) continue;
      const partners = partnersNamed(type, ask.named);
      const looks = partners.length
        ? partners.map((recordId) => ({
            at: { relationId: type.partnerRelationId, recordId },
          }))
        : [{}];
      for (const look of looks)
        for (const matchMode of begins && partners.length
          ? (['exactly', 'begins'] as const)
          : (['exactly'] as const)) {
          const read = await rowsOf(ask, type, {
            ...look,
            search: said,
            matchMode,
          });
          if (matchMode === 'exactly') more ||= read.more;
          for (const code of read.codes) {
            // The list compares letters and digits only, and any of its texts.
            const own = partnerCodeKey(code.code);
            const exact = own === key;
            if (!exact && (matchMode === 'exactly' || !own.startsWith(key)))
              continue;
            if (
              !found.some(
                ({ code: one }) =>
                  one.row.entityId === code.row.entityId &&
                  one.thing.recordId === code.thing.recordId &&
                  one.partner.recordId === code.partner.recordId &&
                  one.code === code.code,
              )
            )
              found.push({ code, exact });
          }
        }
    }
  // Both ends once more as records: a name alone may be of one that was removed.
  const known = new Map<string, Promise<SemanticRecordDto | null>>();
  const open = (readQueryId: string | null, recordId: string) => {
    const at = `${readQueryId ?? ''} ${recordId}`;
    const asked = known.get(at) ?? opened(ask, readQueryId, recordId);
    known.set(at, asked);
    return asked;
  };
  const codes: PartnerCode[] = [];
  let exact = 0;
  for (const one of [...found].sort(
    (a, b) => Number(b.exact) - Number(a.exact),
  )) {
    const type = pinnedPartnerCodes(ask.view.projections.surface.payload).find(
      ({ entityId }) => entityId === one.code.row.entityId,
    )!;
    if (
      !(await open(type.partner.readQueryId, one.code.partner.recordId)) ||
      !(await open(type.thing.readQueryId, one.code.thing.recordId))
    )
      continue;
    codes.push(one.code);
    if (one.exact) exact += 1;
  }
  return { codes, exact, more };
}

/** What a partner is called, for who may see it. */
export async function partnerName(
  { view, company, queries }: PartnerCodeAsk,
  side: BoundPartnerCodes['partner'],
  recordId: string,
): Promise<string | null> {
  const list = registeredQueryFromPinnedView(view, side.queryId);
  const scope = list?.legalEntityScope;
  if (!list || (scope && !company)) return null;
  const result = await queries
    .invoke(
      view,
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: list.queryId,
        arguments: {
          includeArchived: false,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company!],
          }),
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor: null,
            pageSize: 1,
            search: '',
            matchMode: 'substring',
            sort: [],
            relationLabels: [],
            recordIds: [recordId],
          },
        },
      },
      { acceptNamesOnly: true },
    )
    .catch(passedOver);
  const row = result?.records[0];
  return row?.recordId === recordId ? textOf(row, side.fieldId) : null;
}

/** Each thing once, with the code and the partner it was found by. */
export function thingsOf(
  codes: readonly PartnerCode[],
): readonly { readonly thing: PartnerCode['thing']; readonly said: string }[] {
  const things = new Map<
    string,
    { thing: PartnerCode['thing']; said: string[] }
  >();
  for (const { thing, code, partner } of codes) {
    const key = `${thing.entityId} ${thing.recordId}`;
    const one = things.get(key) ?? { thing, said: [] };
    one.said.push(`${code} at ${partner.label}`);
    things.set(key, one);
  }
  return [...things.values()].map(({ thing, said }) => ({
    thing,
    // A few of many codes say it well enough.
    said: [...new Set(said)]
      .flatMap((one, at) => (at < 3 ? [one] : at === 3 ? ['and more'] : []))
      .join(', '),
  }));
}

/** Every row at one thing, page after page: what many partners call it. */
async function rowsOfThing(
  ask: PartnerCodeAsk,
  type: BoundPartnerCodes,
  thingId: string,
  archived: boolean,
) {
  const codes: PartnerCode[] = [];
  const rowIds: string[] = [];
  let cursor: string | null = null;
  do {
    const read = await rowsOf(ask, type, {
      at: { relationId: type.thingRelationId, recordId: thingId },
      most: 100,
      archived,
      cursor,
    });
    codes.push(...read.codes);
    rowIds.push(...read.rowIds);
    cursor = read.next;
  } while (cursor);
  return { codes, rowIds };
}

/** What one partner calls one thing: every code it has there. */
export const codesOfThing = async (
  ask: PartnerCodeAsk,
  type: BoundPartnerCodes,
  thingId: string,
  partnerId: string,
): Promise<readonly PartnerCode[]> =>
  (await rowsOfThing(ask, type, thingId, false)).codes.filter(
    ({ partner }) => partner.recordId === partnerId,
  );

/** The rows that stand at one thing today, of any partner, archived ones too:
 * what they stood for on another day is told by their history. */
export const codeRowsOfThing = async (
  ask: PartnerCodeAsk,
  type: BoundPartnerCodes,
  thingId: string,
): Promise<readonly string[]> =>
  (await rowsOfThing(ask, type, thingId, true)).rowIds;
