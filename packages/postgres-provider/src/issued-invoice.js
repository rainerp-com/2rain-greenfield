import { SEMANTIC_QUERY_REQUEST_VERSION, } from '../../runtime/src/semantic-query-gateway.js';
import { DATE_NOT_SHOWN, } from '../../runtime/src/step-actions.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';
export async function readIssuedInvoice(queries, request) {
    const { view, readBackDefinition, recordId, company, tells } = request;
    const scope = readBackDefinition.legalEntityScope;
    const result = await queries.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: readBackDefinition.queryId,
        arguments: {
            recordId,
            relationTargets: [tells.customerRelationId],
            ...(scope
                ? {
                    [scope.operand.parameterId]: scope.cardinality === 'exactlyOne' ? company : [company],
                }
                : {}),
        },
    });
    const row = result.records.find((record) => record.recordId === recordId);
    if (!row)
        throw new Error('openItem.unavailable');
    const date = (fieldId) => {
        if (!fieldId)
            return undefined;
        if (row.withheldFieldIds?.includes(fieldId) || !(fieldId in row.values))
            return DATE_NOT_SHOWN;
        const value = row.values[fieldId];
        return typeof value === 'string' && value ? value : null;
    };
    const customerId = row.relationLabels?.[tells.customerRelationId]?.recordId ?? '';
    const documentDate = date(tells.documentDateFieldId);
    const dueDate = date(tells.dueDateFieldId);
    return {
        customer: customerId
            ? (await readRecordLabels(queries, view, tells.customerEntityId, [customerId], company)).get(customerId)
            : UNOPENABLE_RECORD,
        customerRecord: {
            entityId: tells.customerEntityId,
            recordId: customerId,
        },
        ...(documentDate === undefined ? {} : { documentDate }),
        ...(dueDate === undefined ? {} : { dueDate }),
        ...(tells.supplier && { supplier: true }),
    };
}
