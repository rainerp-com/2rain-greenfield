import type { BoundOtherNames } from '../../canonical-model/src/other-names.js';
import { normalizeSearchText } from '../../canonical-model/src/search-key.js';
import { SHARED_LIST_QUERY_VERSION } from './list-behavior/index.js';
import { pinnedRecordReadQuery } from './record-read-state.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import {
  MalformedLegalEntityScopeArgumentError,
  otherNamesOfView,
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from './semantic-query-gateway.js';

/**
 * OTHER-NAMES-1: which record a text is another name of, and by which name. The
 * names are read by their type's own list, as the person; the record itself is
 * read before anybody is told of it. It knows no type by name.
 *
 * A read that failed is thrown, never "nobody is called so"; only what policy
 * keeps from the person is passed over.
 */
export interface OtherNamesAsk {
  readonly view: RequestRuntimeView;
  readonly company: string | null;
  readonly queries: Pick<SemanticQueryGateway, 'invoke'>;
}
export interface OtherNameFound {
  readonly entityId: string;
  readonly recordId: string;
  /** The name as it stands there. */
  readonly name: string;
}

const passedOver = (error: unknown): undefined => {
  if (
    error instanceof SemanticQueryPolicyDeniedError ||
    error instanceof MalformedLegalEntityScopeArgumentError
  )
    return undefined;
  throw error;
};

/** The types whose records can have other names, for one type or for all. */
export const typesOfOtherNames = (
  view: RequestRuntimeView,
  thingType?: string,
): readonly (BoundOtherNames & {
  readonly thing: NonNullable<BoundOtherNames['thing']>;
})[] =>
  otherNamesOfView(view).flatMap((one) =>
    one.thing && (!thingType || one.thing.entityId === thingType)
      ? [{ ...one, thing: one.thing }]
      : [],
  );

/** Capitals and spaces make no other name; every other sign does. */
export const otherNameKey = (name: string): string =>
  name.normalize('NFKC').trim().replaceAll(/\s+/gu, ' ').toLowerCase();

/** Reads the list of one type of names as the person; null: not for them. */
const readerOf = (
  { view, company, queries }: OtherNamesAsk,
  type: ReturnType<typeof typesOfOtherNames>[number],
  most: number,
) => {
  const list = registeredQueryFromPinnedView(view, type.listQueryId);
  const scope = list?.legalEntityScope;
  if (!list || (scope && !company)) return null;
  return async (more: Record<string, unknown>) => {
    const result = await queries
      .invoke(view, {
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
            pageSize: Math.min(most, list.maximumResultCount),
            search: '',
            matchMode: 'substring',
            sort: [{ fieldId: type.nameFieldId, direction: 'ascending' }],
            relationLabels: [],
            ...more,
          } as never,
        },
      })
      .catch(passedOver);
    if (result && result.outcome !== 'exact')
      throw new Error('Other names could not be read.');
    return result;
  };
};

/** The rows of one type of names that a text finds; `more`: there are others. */
export async function otherNamesIn(
  ask: OtherNamesAsk,
  type: ReturnType<typeof typesOfOtherNames>[number],
  text: string,
  matchMode: 'exactly' | 'begins' | 'substring',
  most = 50,
): Promise<{
  readonly found: readonly OtherNameFound[];
  readonly more: boolean;
}> {
  const none = { found: [], more: false };
  const read = readerOf(ask, type, most);
  if (!read) return none;
  // A text is looked for in the names alone: a list that also shows whose they
  // are looks in those records too.
  const rows = await read({ search: text, matchMode });
  if (!rows?.records.length) return none;
  const { relationId, queryId, fieldId } = type.thing;
  const named = await read({
    recordIds: rows.records.map(({ recordId }) => recordId),
    relationLabels: [{ relationId, queryId, fieldId }],
  });
  return {
    more: rows.listCoverage?.hasMore === true,
    found: (named?.records ?? []).flatMap((row) => {
      const recordId = row.relationLabels?.[relationId]?.recordId;
      const name = row.withheldFieldIds?.includes(type.nameFieldId)
        ? null
        : row.values[type.nameFieldId];
      return recordId && typeof name === 'string'
        ? [{ entityId: type.thing.entityId, recordId, name }]
        : [];
    }),
  };
}

/** What one record is also called; null: this person may not read the names. */
export async function namesOfRecord(
  ask: OtherNamesAsk,
  type: ReturnType<typeof typesOfOtherNames>[number],
  recordId: string,
): Promise<{
  readonly names: readonly {
    readonly recordId: string;
    readonly name: string;
  }[];
  readonly more: boolean;
} | null> {
  const read = readerOf(ask, type, 50);
  const result = await read?.({
    [type.thing.lines ? 'parentScope' : 'referenceScope']: {
      relationId: type.thing.relationId,
      recordId,
    },
  });
  return result
    ? {
        names: result.records.flatMap((row) => {
          const name = row.values[type.nameFieldId];
          return typeof name === 'string'
            ? [{ recordId: row.recordId, name }]
            : [];
        }),
        more: result.listCoverage?.hasMore === true,
      }
    : null;
}

/** The live records that are called exactly this, each read as the person.
 * `unsure`: not all rows that hold the text were read, so there may be more. */
export async function recordsCalled(
  ask: OtherNamesAsk & {
    readonly inOrder?: boolean;
    readonly shared?: boolean;
  },
  text: string,
  thingType?: string,
): Promise<{
  readonly called: readonly {
    readonly by: OtherNameFound;
    readonly record: SemanticRecordDto;
  }[];
  readonly unsure: boolean;
}> {
  const { view, company, queries } = ask;
  const key = otherNameKey(text);
  if (!key) return { called: [], unsure: false };
  let unsure = false;
  const all = new Map<string, OtherNameFound>();
  for (const type of typesOfOtherNames(view, thingType)) {
    const list = registeredQueryFromPinnedView(view, type.listQueryId);
    if (ask.shared === false && !list?.legalEntityScope) continue;
    const { found, more } = await otherNamesIn(ask, type, text, 'exactly', 100);
    unsure ||= more;
    for (const one of found)
      if (otherNameKey(one.name) === key)
        all.set(`${one.entityId} ${one.recordId}`, one);
  }
  const records = [];
  for (const by of all.values()) {
    const read = pinnedRecordReadQuery(view, by.entityId);
    const scope = read?.legalEntityScope?.operand.parameterId;
    if (!read || (scope && !company)) continue;
    const result = await queries
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: read.queryId,
        arguments: {
          recordId: by.recordId,
          includeArchived: false,
          ...(scope && { [scope]: company }),
        },
      })
      .catch(passedOver);
    const record = result?.records[0];
    if (record?.recordId === by.recordId && !record.archived)
      records.push({ by, record });
  }
  return { called: records, unsure };
}

/**
 * By which other name each of these records was found, where what is shown of it
 * does not hold the text itself. For somebody who may not read the names there
 * is nothing to tell: the search did not go by them either.
 */
export async function foundByName(
  ask: OtherNamesAsk,
  thingType: string,
  text: string,
  shown: readonly {
    readonly recordId: string;
    readonly texts: readonly unknown[];
  }[],
): Promise<ReadonlyMap<string, string>> {
  const typed = normalizeSearchText(text);
  const by = new Map<string, string>();
  const types = typesOfOtherNames(ask.view, thingType);
  if (!typed || !types.length || !shown.length) return by;
  const unsaid = new Set(
    shown.flatMap(({ recordId, texts }) =>
      texts.some(
        (one) =>
          typeof one === 'string' && normalizeSearchText(one).includes(typed),
      )
        ? []
        : [recordId],
    ),
  );
  if (!unsaid.size) return by;
  for (const type of types)
    for (const { recordId, name } of (
      await otherNamesIn(ask, type, text, 'substring', 100)
    ).found)
      if (unsaid.has(recordId) && !by.has(recordId)) by.set(recordId, name);
  return by;
}
