/**
 * SOURCES-MORE-1: which rows of an engine a company's own list tells this
 * person. A page that leaves something to the list asks here first, by the read
 * and the tabs the list itself has; nothing is worked out from its design.
 */
import type { SurfaceList } from '../../../packages/canonical-model/src/schemas.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SOURCE_LIST_EXPORT,
  type SemanticQueryGateway,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import {
  declaredListArguments,
  readDeclaredListState,
} from './list-declaration.js';

/** The IDs of the rows this list tells this person in these companies. A list
 * that cannot be read just now, or is not theirs, tells none. */
export async function rowsTold(
  view: RequestRuntimeView,
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
  page: {
    readonly dataSourceQueryId: string;
    readonly list?: SurfaceList | undefined;
  },
  companies: Iterable<string>,
): Promise<ReadonlySet<string>> {
  const told = new Set<string>();
  const { list, dataSourceQueryId: queryId } = page;
  if (!list) return told;
  const scope = registeredSemanticQueryFromPinnedView(view, queryId)
    ?.legalEntityScope?.operand.parameterId;
  if (!scope) return told;
  // One tab with every row says it all; else what its tabs have together.
  const whole = list.views.find(({ conditions }) => !conditions);
  const tabs = whole ? [whole.viewId] : list.views.map(({ viewId }) => viewId);
  for (const company of new Set(companies))
    for (const tab of tabs.length ? tabs : ['all']) {
      const url = new URL('http://list.local/');
      url.searchParams.set('view', tab);
      const { records } = await gateway
        .invoke(
          view as never,
          {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId,
            arguments: declaredListArguments(
              list,
              // In no order: a column that is kept from the person ends no read.
              { ...readDeclaredListState(list, url), sort: [] },
              {
                mode: 'export',
                exportMaximumResultCount: SOURCE_LIST_EXPORT,
                now: new Date(),
                queryId,
                scopeArguments: { [scope]: company },
              },
            ),
          },
          { rowsAlone: true },
        )
        // What a list does not tell stays where it was.
        .catch(() => ({ records: [] }));
      for (const { recordId } of records) told.add(recordId);
    }
  return told;
}
