/**
 * TOGETHER-1: every live row of one list of one company, as this person reads
 * it, or nothing: for an engine that goes by a list of the company's own. Asked
 * without reading first, so nobody is recorded as refused.
 */
import { SHARED_LIST_QUERY_VERSION } from './list-behavior/index.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  registeredQueryFromPinnedView,
  type SemanticQueryGateway,
} from './semantic-query-gateway.js';

export const MOST_LIST_ROWS = 5000;

/** The values of these fields, a row each; `null`: this person may not read all
 * of it, `many`: more than is read. */
export async function wholeListRows(
  gateway: SemanticQueryGateway,
  view: RequestRuntimeView,
  list: { readonly queryId: string; readonly fieldIds: readonly string[] },
  company: string,
): Promise<readonly (readonly unknown[])[] | null | 'many'> {
  const { queryId, fieldIds } = list;
  const query = registeredQueryFromPinnedView(view as never, queryId);
  if (
    !query?.legalEntityScope ||
    (await gateway.previewEligibility(view as never, queryId, company)) !==
      'eligible' ||
    (await gateway.previewOwnRecordsOnly(view as never, queryId, [company]))
  )
    return null;
  const kept = await gateway.previewWithheldFields(view as never, queryId, [
    company,
  ]);
  if (fieldIds.some((fieldId) => kept.has(fieldId))) return null;
  const found: (readonly unknown[])[] = [];
  let cursor: string | null = null;
  do {
    const page: Awaited<ReturnType<SemanticQueryGateway['invoke']>> =
      await gateway.invoke(
        view as never,
        {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId,
          arguments: {
            [query.legalEntityScope.operand.parameterId]: company,
            includeArchived: false,
            list: {
              schemaVersion: SHARED_LIST_QUERY_VERSION,
              cursor,
              matchMode: 'substring',
              pageSize: query.maximumResultCount,
              search: '',
              sort: [{ fieldId: fieldIds[0]!, direction: 'ascending' }],
              relationLabels: [],
            },
          },
        } as never,
      );
    if (page.outcome !== 'exact' || !page.listCoverage) return null;
    for (const row of page.records) {
      // A value that is kept is not an empty one.
      if (
        fieldIds.some(
          (one) => row.withheldFieldIds?.includes(one) || !(one in row.values),
        )
      )
        return null;
      found.push(fieldIds.map((one) => row.values[one]));
    }
    if (found.length > MOST_LIST_ROWS) return 'many';
    const next: string | null = page.listCoverage.nextCursor;
    if (page.listCoverage.hasMore && (!page.records.length || next === cursor))
      return 'many';
    cursor = next;
  } while (cursor !== null);
  return found;
}
