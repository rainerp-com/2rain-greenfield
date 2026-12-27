/**
 * CANCELLED-ASKS-1: whether the built-in order whose lines are read is
 * cancelled, so nothing of them is still to arrive or to ship. The built-in
 * stages carry no mark; they are named here as `SALES_SHORTAGE_STATES` names
 * them, and an order type of the owner never comes here.
 */
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticQueryResultEnvelope,
} from '../../runtime/src/semantic-query-gateway.js';

export async function builtInOrderOver(
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string,
  namespace: string,
  order: 'sales_order' | 'purchase_order',
  lines: SemanticQueryResultEnvelope,
): Promise<boolean> {
  const scope = lines.listCoverage?.parentScope;
  const query = registeredSemanticQueryFromPinnedView(
    view,
    `${namespace}:query.${order}_get`,
  );
  if (
    !lines.records.length ||
    scope?.relationId !== `${namespace}:relation.${order}_line_order` ||
    query?.queryType !== 'get' ||
    query.readModel
  )
    return false;
  try {
    const asked = async (includeArchived: boolean) =>
      (
        await gateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: query.queryId,
          arguments: {
            recordId: scope.recordId,
            includeArchived,
            ...(query.legalEntityScope && {
              [query.legalEntityScope.operand.parameterId]: company,
            }),
          },
        })
      ).records[0];
    // First as the order's own page asks, which costs that page nothing.
    const header = (await asked(false)) ?? (await asked(true));
    return (
      header?.values[
        `${namespace}:derived_state_field.machine.${order}_lifecycle`
      ] === `${namespace}:state.${order}_cancelled`
    );
  } catch (error) {
    // Whoever may not read the order is told nothing of it: the figure stays.
    if (error instanceof SemanticQueryPolicyDeniedError) return false;
    throw error;
  }
}
