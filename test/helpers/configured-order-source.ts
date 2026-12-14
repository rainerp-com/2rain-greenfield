import { composedApplicationDefinition } from '../../packages/domain/src/app/builder.js';

// Independent expectations for a test release. Rename every operation and
// its references. Keep the record graph and grants unchanged.
export const members = [
  ['goods_receipt_post', 'post', 'goods_receipt'],
  ['purchase_order_close', 'close', 'purchase_order'],
  ['purchase_order_reopen', 'reopen', 'purchase_order'],
  ['purchase_order_cancel', 'cancel', 'purchase_order'],
  ['purchase_order_line_amend', 'amend', 'purchase_order_line'],
  ['purchase_order_line_apply_amendment', 'quantity', 'purchase_order_line'],
  ['shipment_post', 'post', 'shipment'],
  ['reservation_reserve', 'reserve', 'reservation'],
  ['reservation_release', 'release', 'reservation'],
  ['sales_order_close', 'close', 'sales_order'],
  ['sales_order_cancel', 'cancel', 'sales_order'],
] as const;
export const operation = (name: string) => 'northstar.app:operation.' + name;
export const configured = (index: number) => operation('custom_step_' + index);

const customStockFields = {
  goods_receipt_line: {
    item_id: 'northstar.app:field.custom_inbound_resource',
    unit_id: 'northstar.app:field.custom_inbound_measure',
    quantity: 'northstar.app:field.custom_inbound_amount',
  },
  shipment_line: {
    item_id: 'northstar.app:field.custom_outbound_resource',
    unit_id: 'northstar.app:field.custom_outbound_measure',
    quantity: 'northstar.app:field.custom_outbound_amount',
  },
};

export const customReceiptCost = 'northstar.app:field.custom_received_rate';
export const customReceiptOrigin =
  'northstar.app:relation.custom_receipt_origin';
export function configuredOrderSource(
  withReceiptBooks = false,
  lineFields: 'supplied' | 'renamed' | 'priced' | 'linked' = 'supplied',
) {
  let authored = JSON.stringify(composedApplicationDefinition());
  for (const [i, [name]] of members.entries())
    authored = authored.replaceAll(
      JSON.stringify(operation(name)),
      JSON.stringify(configured(i)),
    );
  const priced = lineFields === 'priced' || lineFields === 'linked';
  if (lineFields === 'linked')
    authored = authored.replaceAll(
      'northstar.app:relation.goods_receipt_line_order_line',
      customReceiptOrigin,
    );
  const pricedFields = {
    ...customStockFields.goods_receipt_line,
    unit_cost: customReceiptCost,
  };
  if (lineFields !== 'supplied') {
    const selected = priced
      ? { goods_receipt_line: pricedFields }
      : customStockFields;
    // Rewrite authored references together, before the compiler generates storage.
    for (const [line, fields] of Object.entries(selected))
      for (const [slot, id] of Object.entries(fields))
        authored = authored.replaceAll(
          JSON.stringify(`northstar.app:field.${line}_${slot}`),
          JSON.stringify(id),
        );
  }
  const app = JSON.parse(authored) as {
    operations: {
      operationId: string;
      stockBinding?: Record<string, string>;
      orderAction?: {
        bindingVersion: string;
        action: string;
        orderLineRelation?: string;
        stockLineFields?: Record<string, string>;
      };
    }[];
  };
  for (const [i, [, action]] of members.entries())
    app.operations.find((op) => op.operationId === configured(i))!.orderAction =
      { bindingVersion: 'orderAction/v1', action };

  if (lineFields === 'renamed') {
    for (const [i, stockLineFields] of [
      [0, customStockFields.goods_receipt_line],
      [6, customStockFields.shipment_line],
    ] as const)
      app.operations.find(
        (op) => op.operationId === configured(i),
      )!.orderAction = {
        bindingVersion: 'orderAction/v2',
        action: 'post',
        stockLineFields: { ...stockLineFields },
      };
  }

  if (priced) {
    app.operations.find((op) => op.operationId === configured(0))!.orderAction =
      {
        bindingVersion:
          lineFields === 'linked' ? 'orderAction/v4' : 'orderAction/v3',
        ...(lineFields === 'linked' && {
          orderLineRelation: customReceiptOrigin,
        }),
        action: 'post',
        stockLineFields: pricedFields,
      };
  }

  if (withReceiptBooks) {
    app.operations.find(
      (op) => op.operationId === configured(0),
    )!.stockBinding = {
      bindingVersion: 'stockAccounting/v1',
      familyId: 'northstar.app:entity.goods_receipt',
      effect: 'receipt',
      assetRole: 'northstar.ledger:role.inventory_asset',
      counterRole: 'northstar.ledger:role.accrued_liability',
    };
  }
  return app;
}
