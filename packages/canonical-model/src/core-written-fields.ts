/**
 * HARDEN-F1: the stored decimals a platform core writer sets by DIRECT SQL,
 * outside the generic writer that computes derived values (ADR-0094). A
 * stored derived value that read one of them would go stale the moment the
 * core wrote it, so `bindLineTotals` refuses that operand by name, beside the
 * open-item and document-tax roles it already refuses (X12 fix round).
 *
 * Each writer binds its storage by entity and field LOCAL id (the suffix after
 * `:entity.` / `:field.`), whatever the namespace, so this table matches the
 * same way. A provider-side unit test (test/unit/core-written-fields.test.ts)
 * reds when a writer's binding writes a decimal this table does not name.
 *
 * Writers that set only states, dates, links or archive markers are not
 * listed: a derived value reads decimals only.
 */
export interface CoreWrittenFieldGroup {
  /** The core writer, for review; never shown. */
  readonly writer: string;
  /** Entity local id. */
  readonly entity: string;
  /** Field local id, with the role named in the refusal. */
  readonly fields: readonly (readonly [local: string, role: string])[];
}

const settlementDocument = (entity: string): CoreWrittenFieldGroup => ({
  writer: 'settlement-capability-executor (post, void, pay, credit)',
  entity,
  fields: [
    [`${entity}_subtotal`, 'subtotal'],
    [`${entity}_charges`, 'charges'],
    [`${entity}_tax`, 'tax'],
    [`${entity}_total`, 'total'],
    [`${entity}_paid_amount`, 'paid amount'],
    [`${entity}_credited_amount`, 'credited amount'],
    [`${entity}_balance`, 'balance'],
  ],
});

const settlementLine = (entity: string): CoreWrittenFieldGroup => ({
  writer: 'settlement-capability-executor (post inserts the lines)',
  entity,
  fields: [
    [`${entity}_quantity`, 'line quantity'],
    [`${entity}_unit_price`, 'line unit price'],
    [`${entity}_discount_percent`, 'line discount'],
    [`${entity}_tax_rate_percent`, 'line tax rate'],
    [`${entity}_amount`, 'line amount'],
    [`${entity}_tax`, 'line tax'],
  ],
});

export const CORE_WRITTEN_FIELDS: readonly CoreWrittenFieldGroup[] =
  Object.freeze([
    {
      writer: 'stock-count-route (review, reopen, reversal)',
      entity: 'stock_count_line',
      fields: [
        ['stock_count_line_expected_quantity', 'expected quantity'],
        ['stock_count_line_counted_quantity', 'counted quantity'],
        ['stock_count_line_variance_quantity', 'variance'],
      ],
    },
    settlementDocument('customer_invoice'),
    settlementLine('customer_invoice_line'),
    settlementDocument('vendor_bill'),
    settlementLine('vendor_bill_line'),
    {
      writer: 'purchasing-order-lifecycle (ordered-quantity change)',
      entity: 'purchase_order_line',
      fields: [['purchase_order_line_ordered_quantity', 'ordered quantity']],
    },
    {
      writer: 'goods-receipt / received-quantity-projection',
      entity: 'purchase_order_received',
      fields: [
        ['purchase_order_received_received_quantity', 'received quantity'],
      ],
    },
    {
      writer: 'fulfillment-projections',
      entity: 'sales_order_shipped',
      fields: [['sales_order_shipped_shipped_quantity', 'shipped quantity']],
    },
    {
      writer: 'fulfillment-projections',
      entity: 'reservation_balance',
      fields: [
        ['reservation_balance_remaining_quantity', 'remaining quantity'],
      ],
    },
  ]);

/** The role a core writer writes `fieldId` under, or undefined. */
export function coreWrittenRole(
  fieldId: string,
  entityId: string,
): string | undefined {
  for (const group of CORE_WRITTEN_FIELDS) {
    if (!entityId.endsWith(`:entity.${group.entity}`)) continue;
    for (const [local, role] of group.fields)
      if (fieldId.endsWith(`:field.${local}`)) return role;
  }
  return undefined;
}
