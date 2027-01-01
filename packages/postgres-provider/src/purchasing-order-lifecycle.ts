import { absentColumns, requireAllowedChange } from './absent-row.js';
import type { PoolClient } from 'pg';
import type { TrustedRequestContext } from '@north-star/runtime';
import {
  receiptColumn,
  receiptDecimal,
  receiptError,
  receiptQuantity,
  receiptRelation,
  receiptRow,
  receiptTable,
  receivedLedger,
  quoteReceiptIdentifier as q,
  type ReceiptBinding,
} from './goods-receipt.js';
import { keepApprovedAmount } from './approved-amount.js';
import {
  assertGatedWrite,
  assertRecordStateMove,
  type StateWriter,
} from './record-state-move.js';

/**
 * A purchase order with a live bill -- open, partially paid or paid; a draft or
 * a void bill does not count -- is not cancelled (PAYABLES, owner ruling
 * PY-H), as an invoiced sales order is not reopened: its bills are voided
 * first. Read under the order's row lock, which every bill post takes before
 * it bills the order, so no bill becomes live meanwhile. A release that
 * composes no payables has no bill to read.
 */
async function refuseCancelWhileBilled(
  client: PoolClient,
  binding: ReceiptBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  orderId: string,
): Promise<void> {
  const bill = binding.target.entities.find((entity) =>
    entity.entityId.endsWith(':entity.vendor_bill'),
  );
  if (!bill) return;
  const stateColumn = receiptColumn(bill, 'vendor_bill_state');
  const options = bill.columns.find(
    (column) => column.physicalName === stateColumn,
  )!.fieldContract.enumOptionIds;
  const live = ['open', 'partially_paid', 'paid'].map((state) => {
    const option = options.find((value) =>
      value.endsWith(`:option.vendor_bill_state_${state}`),
    );
    if (!option)
      throw receiptError(
        'INVENTORY_POSTING_STORAGE_INVALID',
        `Missing option vendor_bill_state/${state}`,
      );
    return option;
  });
  const billed = await client.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM ${receiptTable(bill)} WHERE tenant_id=$1 AND environment_id=$2 AND ${q(bill.legalEntity!.column)}=$3 AND ${q(receiptRelation(binding, bill, 'vendor_bill_order'))}=$4 AND archived_at IS NULL AND ${q(stateColumn)} = ANY($5::text[])`,
    [context.tenantId, context.environmentId, legalEntityId, orderId, live],
  );
  if (Number(billed.rows[0]?.count ?? 0) > 0)
    throw receiptError(
      'PAYABLES_ORDER_BILLED',
      'A purchase order with a live bill is not cancelled; void its bills first',
      { orderId },
    );
}

/** Hold the header while reading the line set. Every line writer also takes
 * this header, so close and cancel need no locks on existing lines.
 * Caller owns the gateway's trust/idempotency transaction; this never commits.
 *
 * A close needs nothing open on any line: a line's open remainder is closed
 * first by amending its ordered quantity down to what was received, with a
 * reason. A cancel of a released order is refused after any net receipt
 * (PURCHASING-PARITY), as a sales order's is after any net shipment.
 */
export async function changePurchaseOrderState(
  client: PoolClient,
  binding: ReceiptBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  orderId: string,
  expectedRevision: number,
  action: 'close' | 'reopen' | 'cancel',
  writer: StateWriter,
) {
  const order = await receiptRow(
    client,
    binding.order,
    context,
    legalEntityId,
    orderId,
    true,
  );
  const stateColumn = receiptColumn(
    binding.order,
    'derived_state_field.machine.purchase_order_lifecycle',
  );
  const namespace = binding.order.entityId.split(':')[0]!;
  const [fromState, toState] =
    action === 'close'
      ? ['released', 'closed']
      : action === 'reopen'
        ? ['closed', 'released']
        : ['released', 'cancelled'];
  const from = `${namespace}:state.purchase_order_${fromState}`;
  const to = `${namespace}:state.purchase_order_${toState}`;
  if (
    order.archived_at !== null ||
    Number(order.revision) !== expectedRevision ||
    order[stateColumn] !== from
  )
    throw receiptError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      'Order state or revision changed',
    );
  if (action === 'cancel')
    await refuseCancelWhileBilled(
      client,
      binding,
      context,
      legalEntityId,
      orderId,
    );
  const lines = await client.query(
    `SELECT * FROM ${receiptTable(binding.orderLine)} WHERE tenant_id=$1 AND environment_id=$2 AND ${q(binding.orderLine.legalEntity!.column)}=$3 AND ${q(receiptRelation(binding, binding.orderLine, 'purchase_order_line_order'))}=$4 AND archived_at IS NULL ORDER BY record_id`,
    [context.tenantId, context.environmentId, legalEntityId, orderId],
  );
  if (action !== 'reopen')
    for (const line of lines.rows) {
      const ledger = await receivedLedger(
        client,
        binding,
        context,
        legalEntityId,
        String(line.record_id),
      );
      if (action === 'cancel') {
        if (receiptQuantity(ledger.quantity) !== 0n)
          throw receiptError(
            'RECEIPT_QUANTITY_OUT_OF_BOUNDS',
            "Cancellation is refused after any net receipt; close each line's open remainder with a reason, then close the order",
            {
              orderLineId: String(line.record_id),
              receivedBefore: ledger.quantity,
            },
          );
        continue;
      }
      const ordered = receiptQuantity(
        String(
          line[
            receiptColumn(
              binding.orderLine,
              'purchase_order_line_ordered_quantity',
            )
          ],
        ),
      );
      const open = ordered - receiptQuantity(ledger.quantity);
      if (open !== 0n)
        throw receiptError(
          'RECEIPT_QUANTITY_OUT_OF_BOUNDS',
          "Receive or correct every active line to zero open-to-receive before closing, or close a line's open remainder with a reason",
          {
            orderLineId: String(line.record_id),
            orderedQuantity: receiptDecimal(ordered),
            receivedBefore: ledger.quantity,
            openToReceive: receiptDecimal(open),
          },
        );
    }
  // X30 (X15): the single state writer's check, under the order's lock.
  await assertRecordStateMove(client, writer.view, writer.definition, {
    entityId: binding.order.entityId,
    stateFieldId: binding.order.columns.find(
      (column) => column.physicalName === stateColumn,
    )!.canonicalFieldId,
    fromStateId: from,
    toStateId: to,
    recordId: orderId,
    legalEntityId,
  });
  requireAllowedChange(
    absentColumns(
      binding.target,
      writer.view.projections.operation.payload,
      binding.order.entityId,
    ),
    [[q(stateColumn), to]],
  );
  await client.query(
    `UPDATE ${receiptTable(binding.order)} SET ${q(stateColumn)}=$5, revision=revision+1 WHERE tenant_id=$1 AND environment_id=$2 AND ${q(binding.order.legalEntity!.column)}=$3 AND record_id=$4`,
    [context.tenantId, context.environmentId, legalEntityId, orderId, to],
  );
  const after = await receiptRow(
    client,
    binding.order,
    context,
    legalEntityId,
    orderId,
  );
  if (
    after[stateColumn] !== to ||
    Number(after.revision) !== expectedRevision + 1
  )
    throw receiptError(
      'RECEIPT_PROJECTION_DIVERGED',
      'Order state transition failed read-back',
    );
  return {
    before: from,
    after: to,
    revision: expectedRevision + 1,
    fieldId: binding.order.columns.find(
      (column) => column.physicalName === stateColumn,
    )!.canonicalFieldId,
  };
}

/**
 * Quantity is intent, never a rewrite of received facts. Same lock order as
 * posting. `'received'` closes the line's open remainder: the new ordered
 * quantity is what is received when this runs, read under the same locks.
 */
export async function amendOrderedQuantity(
  client: PoolClient,
  binding: ReceiptBinding,
  context: TrustedRequestContext,
  legalEntityId: string,
  orderLineId: string,
  expectedRevision: number,
  quantity: string | 'received',
  writer: StateWriter,
  staged?: { updateOperationId: string; write: () => Promise<void> },
) {
  const line = await receiptRow(
    client,
    binding.orderLine,
    context,
    legalEntityId,
    orderLineId,
    true,
  );
  const orderId = String(
    line[
      receiptRelation(binding, binding.orderLine, 'purchase_order_line_order')
    ],
  );
  const order = await receiptRow(
    client,
    binding.order,
    context,
    legalEntityId,
    orderId,
    true,
  );
  if (
    order.archived_at !== null ||
    !String(
      order[
        receiptColumn(
          binding.order,
          'derived_state_field.machine.purchase_order_lifecycle',
        )
      ],
    ).endsWith(':state.purchase_order_released')
  )
    throw receiptError(
      'RECEIPT_ORDER_NOT_RELEASED',
      'Reopen a closed order before amending ordered quantity',
    );
  if (
    line.archived_at !== null ||
    Number(line.revision) !== expectedRevision ||
    line[
      receiptRelation(binding, binding.orderLine, 'purchase_order_line_order')
    ] !== orderId
  )
    throw receiptError(
      'INVENTORY_TRANSACTION_STATE_CONFLICT',
      'Order line changed',
    );
  const ledger = await receivedLedger(
    client,
    binding,
    context,
    legalEntityId,
    orderLineId,
  );
  const ordered =
    quantity === 'received'
      ? receiptQuantity(ledger.quantity)
      : receiptQuantity(quantity);
  if (ordered < 0n || ordered < receiptQuantity(ledger.quantity))
    throw receiptError(
      'RECEIPT_QUANTITY_OUT_OF_BOUNDS',
      'Ordered quantity cannot be below received quantity',
      {
        orderLineId,
        orderedQuantity: receiptDecimal(ordered),
        receivedBefore: ledger.quantity,
      },
    );
  const column = receiptColumn(
    binding.orderLine,
    'purchase_order_line_ordered_quantity',
  );
  // X30 (X18): ordered quantity is a field a change approval may gate; while
  // it does, this writer sets it only within its declared bound.
  const orderStateColumn = receiptColumn(
    binding.order,
    'derived_state_field.machine.purchase_order_lifecycle',
  );
  await assertGatedWrite(writer.view, writer.definition, {
    entityId: binding.orderLine.entityId,
    fieldId: binding.orderLine.columns.find(
      (field) => field.physicalName === column,
    )!.canonicalFieldId,
    headerEntityId: binding.order.entityId,
    headerStateId: String(order[orderStateColumn]),
    ...(staged
      ? {
          staged: {
            client,
            operationId: staged.updateOperationId,
            headerId: orderId,
            recordId: orderLineId,
            company: legalEntityId,
            expectedRevision,
            value: quantity,
          },
        }
      : {}),
    prior: receiptQuantity(String(line[column])),
    next: ordered,
    fact: receiptQuantity(ledger.quantity),
  });
  // APPROVED-AMOUNT-1: an order's total stays as it was approved (a staged
  // change asks in the interpreter's own write). Closing a line at what was
  // received buys nothing that was not approved, so it stays free.
  const amountKept =
    staged || ordered === receiptQuantity(ledger.quantity)
      ? null
      : await keepApprovedAmount(
          client,
          { view: writer.view, storage: binding.target },
          binding.orderLine,
          { recordId: orderLineId, company: legalEntityId },
        );
  requireAllowedChange(
    absentColumns(
      binding.target,
      writer.view.projections.operation.payload,
      binding.orderLine.entityId,
    ),
    [[q(column), receiptDecimal(ordered)]],
  );
  if (staged) await staged.write();
  else
    await client.query(
      `UPDATE ${receiptTable(binding.orderLine)} SET ${q(column)}=$5,revision=revision+1 WHERE tenant_id=$1 AND environment_id=$2 AND ${q(binding.orderLine.legalEntity!.column)}=$3 AND record_id=$4`,
      [
        context.tenantId,
        context.environmentId,
        legalEntityId,
        orderLineId,
        receiptDecimal(ordered),
      ],
    );
  await amountKept?.();
  const after = await receiptRow(
    client,
    binding.orderLine,
    context,
    legalEntityId,
    orderLineId,
  );
  if (
    receiptQuantity(String(after[column])) !== ordered ||
    Number(after.revision) !== expectedRevision + 1
  )
    throw receiptError(
      'RECEIPT_PROJECTION_DIVERGED',
      'Amendment failed read-back',
    );
  return {
    before: String(line[column]),
    after: receiptDecimal(ordered),
    revision: expectedRevision + 1,
    fieldId: binding.orderLine.columns.find(
      (field) => field.physicalName === column,
    )!.canonicalFieldId,
  };
}
