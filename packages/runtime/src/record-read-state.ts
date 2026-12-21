/**
 * BATCH-250A fix (review M2-c, M2-d; rulings): whether the person behind a
 * request view may read one record, asked of the record type's own get query
 * through the semantic query gateway, as the record page does. Record
 * approvals and workflow approvals ask the same question here.
 *
 * - `read`: the gateway returned exactly this record.
 * - `policy`: current policy refused the read. This, and only this, is "may
 *   not read": Approve is refused and the page says who can approve.
 * - `unavailable`: anything else (no get query, a company-scoped read with no
 *   company, the record not returned, a view of another person). Approve is
 *   refused with its own sentence ("could not be read, try again"); values
 *   stay hidden.
 */
import type { RequestRuntimeView } from './request-runtime-view.js';
import {
  registeredQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from './semantic-query-gateway.js';

export type RecordReadState = 'read' | 'policy' | 'unavailable';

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
    /** The operation's read-back; used when it is the type's get query. */
    readonly readBackQueryId?: string | undefined;
  },
): Promise<RecordReadState> {
  const own = target.readBackQueryId
    ? registeredQueryFromPinnedView(view, target.readBackQueryId)
    : undefined;
  return readStateOf(
    queries,
    view,
    own?.lifecycle === 'active' &&
      own.queryType === 'get' &&
      own.sourceEntityId === target.recordType
      ? own
      : headerGet(view, target.recordType),
    target,
  );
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

/** The record type's own active get query in the pinned release. */
function headerGet(view: RequestRuntimeView, recordType: string) {
  const ids = (
    (view.projections.query.payload as { queries?: unknown }).queries as
      readonly { readonly queryId?: unknown }[] | undefined
  )?.map((candidate) => String(candidate.queryId));
  return (ids ?? [])
    .map((id) => registeredQueryFromPinnedView(view, id))
    .find(
      (candidate) =>
        candidate?.lifecycle === 'active' &&
        candidate.queryType === 'get' &&
        candidate.sourceEntityId === recordType,
    );
}
