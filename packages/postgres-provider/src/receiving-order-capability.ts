import { randomUUID } from 'node:crypto';
import type {
  RegisteredCapabilityOperationExecutionRequest,
  SemanticOperationResultEnvelope,
} from '../../runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_OPERATION_RESULT_VERSION } from '../../runtime/src/semantic-operation-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import { POLICY_DECISION_EVIDENCE_VERSION } from '../../platform-runtime/src/trust/contracts.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import {
  receiptError,
  receiptTable,
  type ReceiptBinding,
} from './goods-receipt.js';
import {
  amendOrderedQuantity,
  changePurchaseOrderState,
} from './purchasing-order-lifecycle.js';
import { PostgresTrustService } from './trust/postgres-trust-service.js';
import {
  auditFieldId,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';

export async function executeReceivingOrderState(
  context: PostgresCapabilityOperationExecutorContext,
  binding: ReceiptBinding,
  request: RegisteredCapabilityOperationExecutionRequest,
  action: 'close' | 'reopen' | 'cancel' | 'amend' | 'quantity',
  authorizedLegalEntityId: string,
): Promise<SemanticOperationResultEnvelope> {
  const entity =
    action === 'amend' || action === 'quantity'
      ? binding.orderLine
      : binding.order;
  const input = request.input as Record<string, unknown>;
  const args = input.arguments as Record<string, unknown> | undefined;
  const quantityField = entity.columns.find(({ canonicalFieldId }) =>
    canonicalFieldId.endsWith(':field.purchase_order_line_ordered_quantity'),
  )?.canonicalFieldId;
  const quantity = quantityField && args?.[quantityField];
  const reason = action === 'amend' ? args?.reason : undefined;
  if (
    request.readBackDefinition.sourceEntityId !== entity.entityId ||
    typeof input.recordId !== 'string' ||
    typeof input.expectedRevision !== 'number' ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 1 ||
    Object.keys(input).some(
      (key) =>
        !['recordId', 'expectedRevision'].includes(key) &&
        !(key === 'arguments' && (action === 'quantity' || action === 'amend')),
    ) ||
    (action === 'quantity' &&
      (typeof quantity !== 'string' ||
        Object.keys(args ?? {}).length !== 1 ||
        !/^(?:0|[1-9]\d*)(?:\.\d{1,18})?$/u.test(quantity))) ||
    (action === 'amend' &&
      (Object.keys(args ?? {}).length !== 1 ||
        typeof reason !== 'string' ||
        !reason.trim() ||
        reason.length > 2000))
  )
    throw receiptError(
      'INVENTORY_POSTING_INPUT_INVALID',
      'Order transition requires its record and revision',
    );
  const recordId = input.recordId,
    expectedRevision = input.expectedRevision;
  const trust = await new PostgresTrustService(
    context.pool,
  ).executeIdempotentAcceptedMutation(
    request.context,
    await context.actorIssuer.issue(request.context),
    {
      actionId: request.definition.operationId,
      idempotencyKey: request.idempotencyKey,
      inputDigest: request.inputDigest,
      releaseContentHash: request.view.release.contentHash,
      releaseId: request.view.release.releaseId,
      pointerId: request.view.pointer.pointerId,
      fence: request.view.pointer.fence,
    },
    (client) =>
      withModuleRuntimeRole(client, async () => {
        const lookup = await client.query(
          `SELECT legal_entity_id FROM ${receiptTable(entity)} WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL`,
          [request.context.tenantId, request.context.environmentId, recordId],
        );
        if (lookup.rows.length !== 1)
          throw receiptError(
            'INVENTORY_POSTING_INPUT_INVALID',
            'Order is missing or outside the requested scope',
          );
        const legalEntityId = String(lookup.rows[0]!.legal_entity_id);
        if (legalEntityId !== authorizedLegalEntityId)
          throw receiptError(
            'INVENTORY_POSTING_INPUT_INVALID',
            'Order scope changed after authorization preparation',
          );
        const changed =
          action === 'quantity'
            ? await amendOrderedQuantity(
                client,
                binding,
                request.context,
                legalEntityId,
                recordId,
                expectedRevision,
                quantity as string,
                { view: request.view, definition: request.definition },
              )
            : action === 'amend'
              ? await amendOrderedQuantity(
                  client,
                  binding,
                  request.context,
                  legalEntityId,
                  recordId,
                  expectedRevision,
                  'received',
                  { view: request.view, definition: request.definition },
                )
              : await changePurchaseOrderState(
                  client,
                  binding,
                  request.context,
                  legalEntityId,
                  recordId,
                  expectedRevision,
                  action,
                  { view: request.view, definition: request.definition },
                );
        const metadata = {
          ...(typeof reason === 'string'
            ? {
                reason: {
                  classification: 'INTERNAL' as const,
                  value: reason.trim(),
                },
              }
            : {}),
          operationId: {
            classification: 'INTERNAL' as const,
            value: request.definition.operationId,
          },
        };
        return {
          mutationResult: { recordId, legalEntityId },
          command: {
            actionId: request.definition.operationId,
            causationId: null,
            channel: request.channel,
            correlationId: randomUUID(),
            invocationId: randomUUID(),
            metadata,
            releaseContentHash: request.view.release.contentHash,
            releaseId: request.view.release.releaseId,
            policy: {
              decision: 'ALLOW' as const,
              evaluatorVersion: request.policyEvaluatorVersion,
              policyVersion: request.policyVersion,
              relevantInputs: metadata,
              schemaVersion: POLICY_DECISION_EVIDENCE_VERSION,
            },
            change: {
              changeDocumentId: randomUUID(),
              recordId,
              recordType: entity.entityId,
              revision: changed.revision,
              changes: [
                {
                  classification: 'INTERNAL' as const,
                  fieldId: auditFieldId(changed.fieldId),
                  oldState: { state: 'VALUE' as const, value: changed.before },
                  newState: { state: 'VALUE' as const, value: changed.after },
                },
              ],
            },
            event: {
              eventId: randomUUID(),
              eventSchemaVersion: 'northstar.purchasing-order-event/v1',
              eventType: request.definition.operationId.replace(
                ':operation.',
                ':event.',
              ),
              payload: metadata,
            },
            outbox: {
              outboxId: randomUUID(),
              deduplicationKey: `${request.definition.operationId}:${request.context.principalId}:${request.idempotencyKey}`,
            },
          },
        };
      }),
  );
  const scope = request.readBackDefinition.legalEntityScope;
  if (!scope || scope.cardinality !== 'exactlyOne')
    throw receiptError(
      'INVENTORY_POSTING_INPUT_INVALID',
      'Order read-back requires exact scope',
    );
  let record: SemanticOperationResultEnvelope['readBack'] = null;
  try {
    const result = await context.queryGateway.invoke(request.view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: request.readBackDefinition.queryId,
      arguments: request.authorization.readBackArguments,
    });
    record = result.records.find((row) => row.recordId === recordId) ?? null;
    if (result.outcome !== 'exact' || !record)
      throw receiptError(
        'RECEIPT_PROJECTION_DIVERGED',
        'Order did not read back after its transition',
      );
  } catch (error) {
    if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
  }
  return {
    kind: 'semanticOperationResult',
    schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
    operationId: request.definition.operationId,
    outcome: 'succeeded',
    readBack: record,
    trust: {
      changeDocumentId: trust.changeDocumentId,
      domainEventId: trust.domainEventId,
      invocationId: trust.invocationId,
      outboxId: trust.outboxId,
    },
    unsupportedReason: null,
  };
}
