import { registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
export async function builtInOrderOver(gateway, view, company, namespace, order, lines) {
    const scope = lines.listCoverage?.parentScope;
    const query = registeredSemanticQueryFromPinnedView(view, `${namespace}:query.${order}_get`);
    if (!lines.records.length ||
        scope?.relationId !== `${namespace}:relation.${order}_line_order` ||
        query?.queryType !== 'get' ||
        query.readModel)
        return false;
    try {
        const asked = async (includeArchived) => (await gateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: query.queryId,
            arguments: {
                recordId: scope.recordId,
                includeArchived,
                ...(query.legalEntityScope && {
                    [query.legalEntityScope.operand.parameterId]: company,
                }),
            },
        })).records[0];
        // First as the order's own page asks, which costs that page nothing.
        const header = (await asked(false)) ?? (await asked(true));
        return (header?.values[`${namespace}:derived_state_field.machine.${order}_lifecycle`] === `${namespace}:state.${order}_cancelled`);
    }
    catch (error) {
        // Whoever may not read the order is told nothing of it: the figure stays.
        if (error instanceof SemanticQueryPolicyDeniedError)
            return false;
        throw error;
    }
}
