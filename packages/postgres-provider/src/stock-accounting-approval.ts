import type { RegisteredCapabilityOperationExecutionRequest } from '../../runtime/src/semantic-operation-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import { approvalRequired } from './document-stock.js';

/** Only the mediated operation can supply an issuer connection and a verified grant. */
export function legacyStockApproval(
  service: PostgresCapabilityOperationExecutorContext,
  request: RegisteredCapabilityOperationExecutionRequest,
) {
  const binding = request.definition.stockBinding;
  if (!binding) return;
  const grantId = service.verifyConfirmation?.(
    request.view,
    request.definition,
    request.input,
    request.confirmationGrant ?? null,
  );
  if (!grantId || !service.approvalPool) return approvalRequired();
  return {
    grantId,
    issuer: service.approvalPool,
    operationId: request.definition.operationId,
    fence: request.view.pointer.fence,
    binding,
  };
}
export type LegacyStockApproval = ReturnType<typeof legacyStockApproval>;
