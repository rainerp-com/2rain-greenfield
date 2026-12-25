/**
 * BATCH-250A fix (review M2-c, M2-d; rulings): whether the person behind a
 * request view may read one record, asked of the query that reads a
 * record of its type (READ-RIGHT-1: never another query of that type) through the semantic query gateway, as the record page does. Record
 * approvals and workflow approvals ask the same question here.
 *
 * - `read`: the gateway returned exactly this record.
 * - `policy`: current policy refused the read. This, and only this, is "may
 *   not read": Approve is refused and the page says who can approve.
 * - `undeclared`: the release has no query that reads a record of this type.
 *   Nothing was asked, nobody can approve, and trying again does not help.
 * - `unavailable`: anything else (a company-scoped read with no company, the record not returned, a view of another person). Approve is
 *   refused with its own sentence ("could not be read, try again"); values
 *   stay hidden.
 */
import { recordReadQuery } from '../../canonical-model/src/record-read-query.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from './semantic-query-gateway.js';

export type RecordReadState = 'read' | 'policy' | 'undeclared' | 'unavailable';

export async function recordReadState(
  queries:
    | (Pick<SemanticQueryGateway, 'invoke'> &
        Partial<Pick<SemanticQueryGateway, 'previewEligibility'>>)
    | undefined,
  view: RequestRuntimeView,
  target: {
    readonly recordType: string;
    /** Null for a record not written yet (a create): the type's read. */
    readonly recordId: string | null;
    readonly companyId: string | null;
  },
): Promise<RecordReadState> {
  const query = pinnedRecordReadQuery(view, target.recordType);
  return query ? readStateOf(queries, view, query, target) : 'undeclared';
}

/** The read itself, once the record type's get query is known (or not). */
export async function readStateOf(
  queries: Parameters<typeof recordReadState>[0],
  view: RequestRuntimeView,
  query:
    | Pick<
        NonNullable<ReturnType<typeof registeredQueryFromPinnedView>>,
        'queryId' | 'legalEntityScope'
      >
    | undefined,
  target: Parameters<typeof recordReadState>[2],
): Promise<RecordReadState> {
  if (!queries || !query || (query.legalEntityScope && !target.companyId))
    return 'unavailable';
  if (target.recordId === null)
    return !queries.previewEligibility
      ? 'unavailable'
      : (await queries.previewEligibility(
            view as never,
            query.queryId,
            target.companyId,
          )) === 'eligible'
        ? 'read'
        : 'policy';
  try {
    const result = await queries.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId: target.recordId,
        includeArchived: true,
        ...(query.legalEntityScope && target.companyId
          ? { [query.legalEntityScope.operand.parameterId]: target.companyId }
          : {}),
      },
    });
    return result.outcome === 'exact' &&
      result.records[0]?.recordId === target.recordId
      ? 'read'
      : 'unavailable';
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return 'policy';
    throw error;
  }
}

/**
 * The query that reads a record of this type in the pinned release: the one
 * its create reads back (`record-read-query.ts`). A type may have others that
 * ask other rights, such as its bookings; none of them is ever taken instead.
 */
export function pinnedRecordReadQuery(
  view: RequestRuntimeView,
  recordType: string,
) {
  const { operation, query } = view.projections;
  const found = recordReadQuery(
    {
      operations: (operation.payload as { operations?: readonly object[] })
        .operations,
      queries: (query.payload as { queries?: readonly { queryId: string }[] })
        .queries,
    },
    recordType,
  );
  return found && registeredQueryFromPinnedView(view, found.queryId);
}
