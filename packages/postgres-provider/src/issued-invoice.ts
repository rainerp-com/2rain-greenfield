/**
 * STEPS-2 (c): for whom an invoice is, dated when and due when, as the person
 * who reads the review may see it, just before a list issues it. It decides
 * nothing: Issue's own checks stay Issue's. What it says is bound with the
 * figures, and the approver reads the same.
 */
import type { IssuedFacts } from '../../canonical-model/src/linked-step.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type RegisteredQueryDefinition,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  DATE_NOT_SHOWN,
  type IssuedInvoice,
} from '../../runtime/src/step-actions.js';
import { readRecordLabels, UNOPENABLE_RECORD } from './record-labels.js';

export async function readIssuedInvoice(
  queries: SemanticQueryGateway,
  request: {
    readonly view: RequestRuntimeView;
    readonly readBackDefinition: RegisteredQueryDefinition;
    readonly recordId: string;
    readonly company: string;
    readonly tells: IssuedFacts;
  },
): Promise<IssuedInvoice> {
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
            [scope.operand.parameterId]:
              scope.cardinality === 'exactlyOne' ? company : [company],
          }
        : {}),
    },
  });
  const row = result.records.find((record) => record.recordId === recordId);
  if (!row) throw new Error('openItem.unavailable');
  const date = (fieldId: string | undefined) => {
    if (!fieldId) return undefined;
    if (row.withheldFieldIds?.includes(fieldId) || !(fieldId in row.values))
      return DATE_NOT_SHOWN;
    const value = row.values[fieldId];
    return typeof value === 'string' && value ? value : null;
  };
  const customerId =
    row.relationLabels?.[tells.customerRelationId]?.recordId ?? '';
  const documentDate = date(tells.documentDateFieldId);
  const dueDate = date(tells.dueDateFieldId);
  return {
    customer: customerId
      ? (
          await readRecordLabels(
            queries,
            view,
            tells.customerEntityId,
            [customerId],
            company,
          )
        ).get(customerId)!
      : UNOPENABLE_RECORD,
    customerRecord: {
      entityId: tells.customerEntityId,
      recordId: customerId,
    },
    ...(documentDate === undefined ? {} : { documentDate }),
    ...(dueDate === undefined ? {} : { dueDate }),
    ...(tells.supplier && { supplier: true as const }),
  };
}
