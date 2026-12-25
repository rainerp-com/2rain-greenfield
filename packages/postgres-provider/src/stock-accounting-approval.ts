import type { RegisteredCapabilityOperationExecutionRequest } from '../../runtime/src/semantic-operation-gateway.js';
import type { StockDifferenceInput } from '../../canonical-model/src/stock-difference.js';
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
  const args =
    request.input &&
    typeof request.input === 'object' &&
    'arguments' in request.input
      ? request.input.arguments
      : null;
  const lineSetDigest =
    args && typeof args === 'object' && 'lineSetDigest' in args
      ? args.lineSetDigest
      : undefined;
  if (lineSetDigest !== undefined && typeof lineSetDigest !== 'string')
    return approvalRequired();
  return {
    lineSetDigest,
    grantId,
    issuer: service.approvalPool,
    operationId: request.definition.operationId,
    fence: request.view.pointer.fence,
    binding,
  };
}
export type LegacyStockApproval =
  | (NonNullable<ReturnType<typeof legacyStockApproval>> & {
      /** COUNT-BOOKS-1: a count or adjustment, booked against Stock differences. */
      readonly difference?: StockDifferenceInput;
      /** Which confirmation the stored yes of a difference was. */
      readonly confirmationId?: string;
      /** MOVE-IN-1: opening stock, or its undo: the instant it is booked at. */
      readonly openingAt?: string;
    })
  | undefined;
