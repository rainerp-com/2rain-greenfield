import { composedApplicationDefinition } from '../../packages/domain/src/app/builder.js';

// Independent expectations for a test release. Rename every operation and
// its references. Keep the record, stock and grant contracts unchanged.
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

export function configuredOrderSource(withReceiptBooks = false) {
  let authored = JSON.stringify(composedApplicationDefinition());
  for (const [i, [name]] of members.entries())
    authored = authored.replaceAll(
      JSON.stringify(operation(name)),
      JSON.stringify(configured(i)),
    );
  const app = JSON.parse(authored) as {
    operations: {
      operationId: string;
      stockBinding?: Record<string, string>;
      orderAction?: { bindingVersion: string; action: string };
    }[];
  };
  for (const [i, [, action]] of members.entries())
    app.operations.find((op) => op.operationId === configured(i))!.orderAction =
      { bindingVersion: 'orderAction/v1', action };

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
