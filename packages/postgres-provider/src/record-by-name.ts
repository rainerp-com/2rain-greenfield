/**
 * IMPORT-FILE-1, LINES-AT-ONCE-1: a record by the name or the code somebody
 * wrote, found as this person, in one company. Exactly one is that record;
 * none, or more than one, is said in words and never guessed.
 */
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { SHARED_LIST_QUERY_VERSION } from '../../runtime/src/list-behavior/index.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { recordLabel, recordLabelFields } from './record-labels.js';
import { cleanWords, foldedKey } from './row-matches.js';

/** Pages of names one search is read through before it says it cannot tell. */
const NAME_PAGES = 20;

/** The type's own lookup: a record by exactly its name or its code. */
export function nameQuery(view: RequestRuntimeView, entityId: string) {
  const { queries = [] } = view.projections.query.payload as {
    readonly queries?: readonly {
      readonly queryId: string;
      readonly queryType?: string;
      readonly lifecycle?: string;
      readonly sourceEntityId?: string;
    }[];
  };
  const own = queries.filter(
    (query) =>
      query.queryType === 'resolve' &&
      query.lifecycle === 'active' &&
      query.sourceEntityId === entityId,
  );
  return own.length === 1
    ? registeredQueryFromPinnedView(view, own[0]!.queryId)
    : undefined;
}

export async function recordNamed(
  queries: SemanticQueryGateway,
  view: RequestRuntimeView,
  company: string,
  /** The type that is linked, and what the column calls it. */
  field: {
    readonly entityId: string;
    readonly label: string;
    /** Its text fields that its owner made different on every record: each of
     * them is a code, also where the type's own lookup asks the name alone. */
    readonly codes?: readonly string[] | undefined;
  },
  name: string,
): Promise<
  | { readonly id: string; readonly none?: never }
  /** `none`: the list was read, and nobody is called so. */
  | { readonly reason: string; readonly none?: true }
> {
  const { entityId } = field;
  const shown = name.length > 40 ? name.slice(0, 40) + '…' : name;
  const none = {
    reason: `No ${field.label} called "${shown}" was found that you may open. Write its name or its code as it stands there, or add it first.`,
  };
  const query = nameQuery(view, entityId);
  if (!query || name.length > 200) return none;
  const scope = query.legalEntityScope;
  let records: readonly SemanticRecordDto[];
  try {
    const result = await queries.invoke(
      view,
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          text: name,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
        },
      },
      {},
    );
    if (result.outcome === 'unsupported') return none;
    records = result.records.filter((record) => !record.archived);
    // A code counts whatever its capitals, a name only as it is written. So
    // the list is asked for the name too: two that differ in capitals or
    // spaces only are two of one name.
    const alike = await sameName(queries, view, entityId, company, name);
    if (alike === 'unread')
      return {
        reason: `The list was not read to its end, so there may be more than one ${field.label} called "${shown}". Write its code.`,
      };
    records = [
      ...records,
      ...alike.filter(
        (one) => !records.some(({ recordId }) => recordId === one.recordId),
      ),
    ];
    for (const code of field.codes ?? [])
      records = [
        ...records,
        ...(await coded(queries, view, entityId, company, code, name)).filter(
          (one) => !records.some(({ recordId }) => recordId === one.recordId),
        ),
      ];
  } catch {
    // A read that is refused tells nothing about what is there.
    return none;
  }
  if (!records.length) return { ...none, none: true };
  if (records.length === 1) return { id: records[0]!.recordId };
  const fields = recordLabelFields(view, entityId);
  const names = records.slice(0, 3).map((one) => recordLabel(one, fields));
  return {
    reason: `More than one ${field.label} is called "${shown}": ${names.join(', ')}${records.length > 3 ? ' and more' : ''}. Write the code of the one you mean.`,
  };
}

/** The live records with exactly this code; a field this person may not see
 * finds none, whatever it holds. */
async function coded(
  queries: SemanticQueryGateway,
  view: RequestRuntimeView,
  entityId: string,
  company: string,
  fieldId: string,
  value: string,
): Promise<readonly SemanticRecordDto[]> {
  const queryId = `${entityId.replace(':entity.', ':query.')}_list`;
  const query = registeredQueryFromPinnedView(view, queryId);
  if (query?.sourceEntityId !== entityId) return [];
  const scope = query.legalEntityScope;
  try {
    const { outcome, records } = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId,
      arguments: {
        includeArchived: false,
        list: {
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          cursor: null,
          matchMode: 'substring',
          pageSize: 2,
          relationLabels: [],
          search: '',
          sort: [],
          fieldFilters: [{ fieldId, value }],
        },
        ...(scope && {
          [scope.operand.parameterId]:
            scope.cardinality === 'exactlyOne' ? company : [company],
        }),
      },
    });
    return outcome === 'exact' ? records : [];
  } catch (error) {
    if (uncertainFailure(error)) throw error;
    return [];
  }
}

/** The live records whose name is this one, capitals and spaces aside. */
async function sameName(
  queries: SemanticQueryGateway,
  view: RequestRuntimeView,
  entityId: string,
  company: string,
  name: string,
): Promise<readonly SemanticRecordDto[] | 'unread'> {
  const queryId = `${entityId.replace(':entity.', ':query.')}_list`;
  const query = registeredQueryFromPinnedView(view, queryId);
  const fields = recordLabelFields(view, entityId);
  const title = fields.name ?? fields.title;
  if (query?.sourceEntityId !== entityId || !title) return [];
  const scope = query.legalEntityScope;
  const wanted = foldedKey(name);
  const found: SemanticRecordDto[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < NAME_PAGES; page++) {
    const result: Awaited<ReturnType<typeof queries.invoke>> =
      await queries.invoke(
        view,
        {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              matchMode: 'substring',
              pageSize: query.maximumResultCount,
              relationLabels: [],
              search: cleanWords(name),
              sort: [],
            },
            ...(scope && {
              [scope.operand.parameterId]:
                scope.cardinality === 'exactlyOne' ? company : [company],
            }),
          },
        },
        { acceptNamesOnly: true },
      );
    if (result.outcome !== 'exact') return [];
    for (const record of result.records) {
      const value = record.displayValues?.[title] ?? record.values[title];
      if (typeof value === 'string' && foldedKey(value) === wanted)
        found.push(record);
    }
    cursor = result.listCoverage?.nextCursor ?? null;
    if (cursor === null) return found;
  }
  return 'unread';
}
