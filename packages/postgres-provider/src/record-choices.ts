import {
  requireSharedListResult,
  SHARED_LIST_QUERY_VERSION,
} from '../../runtime/src/list-behavior/index.js';
import { normalizeSearchText } from '../../canonical-model/src/search-key.js';
import {
  otherNamesIn,
  typesOfOtherNames,
} from '../../runtime/src/other-names.js';
import {
  partnerCodesNamed,
  thingsOf,
  type LinkedRecord,
} from '../../runtime/src/partner-codes.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  readRecordLabels,
  recordLabel,
  recordLabelFields,
  UNOPENABLE_RECORD,
} from './record-labels.js';

export interface ListQuery {
  readonly queryId: string;
  readonly queryType: string;
  readonly lifecycle: string;
  readonly sourceEntityId: string;
  readonly readModel?: unknown;
  readonly maximumResultCount: number;
  readonly selections?: readonly { readonly fieldId: string }[];
  readonly legalEntityScope?: {
    readonly cardinality: string;
    readonly operand: { readonly parameterId: string };
  };
}

/** Whether a label has one of the typed texts in it, so nothing is explained. */
const saysIt = (label: string, searches: readonly string[]): boolean =>
  searches.some((search) => {
    const typed = normalizeSearchText(search);
    return typed !== '' && normalizeSearchText(label).includes(typed);
  });
/** The list a type is read by, with this field among its columns: its own,
 * where it has several. */
export function listOfType(
  view: RequestRuntimeView,
  entityId: string,
  fieldId?: string,
): ListQuery | undefined {
  const [, local] = entityId.split(':entity.');
  const lists = (
    view.projections.query.payload as unknown as {
      readonly queries: readonly ListQuery[];
    }
  ).queries.filter(
    (one) =>
      one.queryType === 'list' &&
      one.lifecycle === 'active' &&
      one.sourceEntityId === entityId &&
      one.readModel === undefined &&
      (fieldId === undefined ||
        one.selections?.some((selection) => selection.fieldId === fieldId)),
  );
  return (
    lists.find(({ queryId }) => queryId.endsWith(`:query.${local!}_list`)) ??
    lists[0]
  );
}

/** BOOKS-START-1: whether a type has any record in a company; null where this
 * person may not know, so that nothing is told by an answer they lack. */
export async function anyRecord(
  queryGateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  entityId: string,
  company: string,
): Promise<boolean | null> {
  const { title, code } = recordLabelFields(view, entityId);
  const name = title ?? code;
  const list = name ? listOfType(view, entityId, name) : undefined;
  if (!list) return null;
  const scope = list.legalEntityScope;
  try {
    const { records } = requireSharedListResult(
      await queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: list.queryId,
        arguments: {
          includeArchived: false,
          ...(scope && {
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }),
          list: {
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            cursor: null,
            pageSize: 1,
            search: '',
            matchMode: 'substring',
            sort: [],
            relationLabels: [],
          },
        },
      }),
    );
    return records.length > 0;
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return null;
    throw error;
  }
}

/**
 * INTERCO-STOCK-1: the records of any type a person may choose from, by the
 * name every review gives them (`record-labels.ts`): what the typed words
 * find in the type's own list, read as this person, and beside them the ones
 * that were chosen already, which a search never loses. A person who may not
 * list the type is offered nothing.
 */
export async function recordChoices(
  queryGateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  entityId: string,
  searches: readonly string[],
  chosen: readonly string[],
  /** For a type whose records belong to companies: the one they are of. */
  company: string | null = null,
  /** 'all' follows the type's list through its last page before a caller
   * decides that only one answer is possible. */
  most: number | 'all' = 50,
  /** PARTNER-CODES-1: what the record it is chosen for names already. */
  named: readonly LinkedRecord[] = [],
): Promise<readonly { readonly id: string; readonly label: string }[]> {
  const fields = recordLabelFields(view, entityId);
  const pageSize = most === 'all' ? 50 : most;
  const name = fields.title ?? fields.code;
  const list = name ? listOfType(view, entityId, name) : undefined;
  const found = new Map<string, string>();
  /** Found by what a partner calls it: these stand first, each with whose. */
  const coded = new Map<string, string>();
  for (const search of new Set(searches))
    for (const { thing, said } of thingsOf(
      (
        await partnerCodesNamed(
          { view, company, queries: queryGateway, thingType: entityId, named },
          search,
        )
      ).codes,
    ))
      coded.set(thing.recordId, said);
  /** OTHER-NAMES-1: found by another name: it is said which one. */
  const called = new Map<string, string>();
  for (const search of new Set(searches))
    if (search.trim())
      for (const type of typesOfOtherNames(view, entityId))
        for (const { recordId, name: other } of (
          await otherNamesIn(
            { view, company, queries: queryGateway },
            type,
            search.trim().slice(0, 64),
            'substring',
            pageSize,
          )
        ).found)
          called.set(recordId, other);
  const scope = list?.legalEntityScope;
  // A list that needs a company offers nothing until there is one.
  const read = async (more: {
    readonly search: string;
    readonly recordIds?: readonly string[];
  }) => {
    if (!list || !name || (scope && !company)) return false;
    try {
      let cursor: string | null = null;
      let offset = 0;
      do {
        const page: ReturnType<
          typeof requireSharedListResult<SemanticRecordDto>
        > = requireSharedListResult(
          await queryGateway.invoke(view, {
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
                cursor,
                pageSize: Math.min(pageSize, list.maximumResultCount),
                matchMode: 'substring',
                sort: [{ fieldId: name, direction: 'ascending' }],
                relationLabels: [],
                ...more,
              },
            },
          }),
        );
        const { records, listCoverage } = page;
        for (const record of records)
          if (!record.archived)
            found.set(record.recordId, recordLabel(record, fields));
        if (most !== 'all') return true;
        if (
          listCoverage.pageOffset !== offset ||
          (listCoverage.hasMore &&
            (!records.length || listCoverage.nextCursor === cursor))
        )
          return false;
        offset += records.length;
        cursor = listCoverage.nextCursor;
      } while (cursor !== null);
      return true;
    } catch (error) {
      if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
      return false;
    }
  };
  for (const search of searches.length ? new Set(searches) : [''])
    if (!(await read({ search: search.trim().slice(0, 64) })) && most === 'all')
      return [];
  // A name may be of a record that was removed or merged away: only what the
  // list still gives is offered.
  const step = Math.min(pageSize, list?.maximumResultCount ?? pageSize, 100);
  const unread = [...called.keys()].filter((id) => !found.has(id));
  for (let at = 0; at < unread.length; at += step)
    if (
      !(await read({ search: '', recordIds: unread.slice(at, at + step) })) &&
      most === 'all'
    )
      return [];
  const lost = [...new Set([...chosen, ...coded.keys()])].filter(
    (id) => id && !found.has(id),
  );
  if (lost.length)
    for (const [id, label] of await readRecordLabels(
      queryGateway,
      view,
      entityId,
      lost,
      company ?? '',
      true,
    ))
      // One of another company, or one they may not open, is no choice.
      if (label !== UNOPENABLE_RECORD) found.set(id, label);
  return [...found]
    .map(([id, label]) => ({
      id,
      label: coded.has(id)
        ? `${label}, ${coded.get(id)!}`
        : called.has(id) && !saysIt(label, searches)
          ? `${label}, also called ${called.get(id)!}`
          : label,
    }))
    .sort(
      (a, b) =>
        Number(coded.has(b.id)) - Number(coded.has(a.id)) ||
        a.label.localeCompare(b.label, 'en'),
    );
}
