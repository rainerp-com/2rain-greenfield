/**
 * MOVE-IN-BOOKS-1: a transfer between two places, posted by hand, in a company
 * that keeps its stock in the books. It moves quantity and no value: the
 * company has one stock account and an item one average over all places. The
 * database (0327) writes the neutral entry a hand-over already writes; this
 * file hands over the person's yes and says before it what will move. In any
 * other company every function here answers nothing and the transfer posts
 * exactly as it always did.
 */
import { randomUUID } from 'node:crypto';

import type {
  RegisteredCapabilityOperationExecutionRequest,
  TaskStepPreview,
  TaskStepPreviewRequest,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { PostgresCapabilityOperationExecutorContext } from './capability-operation-executor-factory.js';
import { approvalRequired } from './document-stock.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { withTrustedRequestTransaction } from './request-context.js';
import {
  legacyStockApproval,
  type LegacyStockApproval,
} from './stock-accounting-approval.js';
import { companyKeepsStockInBooks } from './stock-difference.js';

export interface BookedTransfer {
  readonly company: string;
  readonly entityId: string;
  readonly effectiveAt: string;
  readonly lines: readonly {
    readonly sourceLine: string;
    readonly itemId: string;
    readonly unitId: string;
    readonly quantity: string;
    readonly fromLocationId: string;
    readonly toLocationId: string;
    readonly trackingNumber?: string;
  }[];
}

const NOTHING = 'Nothing was moved.';

/** The database's refusal in words, or null when it is not one of these. */
export function stockTransferSentence(message: string): string | null {
  const closed =
    /^stockTransfer\.closed: (\d{4}-\d{2}-\d{2}) (\d{4}-\d{2}-\d{2})$/u.exec(
      message,
    );
  if (closed)
    return `This transfer is dated ${closed[1]!}, and the books are closed through ${closed[2]!}. ${NOTHING} Set its date and time to an open day, or reopen the month.`;
  return message === 'stockTransfer.notOpen'
    ? `This company keeps its stock in the books. Moving stock between places by hand is not open here yet. ${NOTHING} The owner can ask whoever set this system up to open it.`
    : null;
}

/** The person's yes for one transfer. A release whose Post names a stock route
 * keeps the approval it always had. */
export async function transferApproval(
  context: PostgresCapabilityOperationExecutorContext,
  request: RegisteredCapabilityOperationExecutionRequest,
  document: BookedTransfer,
): Promise<LegacyStockApproval> {
  if (
    request.definition.stockBinding ||
    !(await companyKeepsStockInBooks(context, request, document.company))
  )
    return legacyStockApproval(context, request);
  const confirmationId = context.verifyConfirmation?.(
    request.view,
    request.definition,
    request.input,
    request.confirmationGrant ?? null,
  );
  if (!confirmationId || !context.approvalPool) return approvalRequired();
  return {
    lineSetDigest: undefined,
    grantId: randomUUID(),
    confirmationId,
    issuer: context.approvalPool,
    operationId: request.definition.operationId,
    fence: request.view.pointer.fence,
    binding: {
      bindingVersion: 'stockAccounting/v1',
      familyId: document.entityId,
      effect: 'transfer',
      assetRole: 'northstar.ledger:role.inventory_asset',
      // Never read: a transfer has no other side.
      counterRole: 'northstar.ledger:role.inventory_asset',
    },
  };
}

/** A closed stock period names only a code elsewhere; in the books it is said. */
export function transferRefusal(error: unknown): unknown {
  if (
    !(error instanceof InventoryPostingError) ||
    error.code !== 'INVENTORY_PERIOD_CLOSED'
  )
    return error;
  const through = error.details.closedThrough?.slice(0, 10);
  return new InventoryPostingError(
    'INVENTORY_STOCK_ACCOUNTING_REFUSED',
    `Stock is closed${through ? ` through ${through}` : ' for this day'}, and this transfer is dated before that. ${NOTHING} Set its date and time to an open day, or reopen the stock period.`,
    { ...error.details, reason: 'periodClosed' },
  );
}

/** What Post would move, for the page that asks for the yes; null outside the
 * books. */
export async function previewTransfer(
  context: PostgresCapabilityOperationExecutorContext,
  request: TaskStepPreviewRequest,
  document: BookedTransfer,
  itemName: (itemId: string) => Promise<string>,
  placeName: (locationId: string) => Promise<string>,
  translate: (error: unknown) => unknown,
): Promise<TaskStepPreview | null> {
  if (
    request.definition.stockBinding ||
    !(await companyKeepsStockInBooks(context, request, document.company))
  )
    return null;
  try {
    await withTrustedRequestTransaction(
      context.pool,
      request.context,
      (client) =>
        client.query(
          'SELECT platform.stock_transfer_preview($1,$2,$3,$4,$5,$6)',
          [
            request.view.release.releaseId,
            request.view.pointer.fence,
            request.definition.operationId,
            document.company,
            document.entityId,
            document.effectiveAt,
          ],
        ),
    );
  } catch (error) {
    const refused = translate(error);
    if (
      refused instanceof InventoryPostingError &&
      refused.code === 'INVENTORY_STOCK_ACCOUNTING_REFUSED'
    )
      return {
        kind: 'refused',
        message: refused.message.slice(refused.code.length + 2),
      };
    throw error;
  }
  const rows = [];
  for (const line of document.lines)
    rows.push([
      line.sourceLine,
      (await itemName(line.itemId)) +
        (line.trackingNumber === undefined ? '' : ` ${line.trackingNumber}`),
      `${line.quantity} ${line.unitId}`,
      await placeName(line.fromLocationId),
      await placeName(line.toLocationId),
    ]);
  return {
    kind: 'preview',
    summary:
      'This moves stock from one place to another. The value of stock in the books does not change.',
    columns: ['Line', 'Product', 'Quantity', 'From', 'To'],
    rows,
  };
}
