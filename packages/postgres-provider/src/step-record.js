import { SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { uncertainFailure } from '../../runtime/src/uncertain-failure.js';
import { typeReadQuery } from './record-labels.js';
export async function stepRecord(queryGateway, view, thing, relationTargets = []) {
    const query = typeReadQuery(view, thing.entityId);
    const scope = query?.legalEntityScope;
    if (!query || (scope && !thing.company))
        return null;
    const read = await queryGateway
        .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
            recordId: thing.recordId,
            ...(relationTargets.length && { relationTargets }),
            ...(scope && {
                [scope.operand.parameterId]: scope.cardinality === 'exactlyOne'
                    ? thing.company
                    : [thing.company],
            }),
        },
    })
        .catch((error) => {
        if (uncertainFailure(error))
            throw error;
        return null;
    });
    const record = read?.records.find(({ recordId }) => recordId === thing.recordId);
    return record && !record.archived ? record : null;
}
