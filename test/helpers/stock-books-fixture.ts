import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import type { withStockDocuments } from './document-stock-world.js';

type World = Parameters<Parameters<typeof withStockDocuments>[1]>[0];
export interface ReceiptLine {
  readonly quantity: string;
  readonly unitCost: string | null;
  readonly currency?: string;
}

/** Purchase orders and confirmed goods receipts in a stock-document world (INV-BOOKS-RECEIVE). */
export function stockReceipts(w: World, supplier: string) {
  const { world, ns, item, location } = w;
  const createIn = async (
    company: string,
    local: string,
    values: Record<string, ImmutableJsonValue>,
    relations: Record<string, string> = {},
  ) => {
    const result = await world.invoke(local + '_create', {
      recordId: randomUUID(),
      legalEntityId: company,
      values: Object.fromEntries(
        Object.entries(values).map(([k, v]) => [`${ns}field.${local}_${k}`, v]),
      ),
      relations: Object.fromEntries(
        Object.entries(relations).map(([k, v]) => [
          `${ns}relation.${local}_${k}`,
          v,
        ]),
      ),
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return result.readBack!;
  };
  const header = (
    company: string,
    order: string,
    kind: 'initial' | 'reversal' | 'correction',
    effectiveAt: string,
    supersedes?: string,
  ) =>
    createIn(
      company,
      'goods_receipt',
      {
        state: `${ns}option.goods_receipt_state_draft`,
        kind: `${ns}option.goods_receipt_kind_${kind}`,
        effective_at: effectiveAt,
        location_id: location,
        reason_code: kind === 'initial' ? 'RECEIVE' : 'REVERSE',
        reason_narrative: 'Stock into the books',
      },
      supersedes ? { order, supersedes } : { order },
    );
  const receiptLine = (
    company: string,
    receipt: string,
    orderLine: string,
    index: number,
    line: ReceiptLine,
    reversal: string | null,
  ) =>
    createIn(
      company,
      'goods_receipt_line',
      {
        line_number: String(index + 1),
        item_id: item,
        quantity: line.quantity,
        unit_id: 'EA',
        cost_status: `${ns}option.goods_receipt_line_cost_status_${line.unitCost === null ? 'absent' : 'known'}`,
        unit_cost: line.unitCost,
        currency: line.unitCost === null ? null : (line.currency ?? 'CAD'),
        reversal_of_movement_id: reversal,
      },
      { receipt, order_line: orderLine },
    );
  /** A released order and a draft receipt, one order line per receipt line. */
  const draft = async (
    lines: readonly ReceiptLine[],
    company: string,
    effectiveAt = new Date().toISOString(),
  ) => {
    const order = await createIn(company, 'purchase_order', {
      supplier_party_id: supplier,
      order_date: new Date().toISOString(),
      expected_date: null,
      currency: 'CAD',
      notes: null,
      freight_amount: '0',
      other_fee_amount: '0',
    });
    const orderLines = [];
    for (const [index, line] of lines.entries())
      orderLines.push(
        (
          await createIn(
            company,
            'purchase_order_line',
            {
              line_number: String(index + 1),
              item_id: item,
              ordered_quantity: line.quantity,
              unit_price: '1',
            },
            { order: order.recordId },
          )
        ).recordId,
      );
    const released = await world.invoke('purchase_order_release', {
      recordId: order.recordId,
      expectedRevision: order.revision,
    });
    assert.equal(released.outcome, 'succeeded', JSON.stringify(released));
    const receipt = await header(
      company,
      order.recordId,
      'initial',
      effectiveAt,
    );
    const receiptLines = [];
    for (const [index, line] of lines.entries())
      receiptLines.push(
        (
          await receiptLine(
            company,
            receipt.recordId,
            orderLines[index]!,
            index,
            line,
            null,
          )
        ).recordId,
      );
    return {
      receiptLines,
      order: order.recordId,
      receipt: receipt.recordId,
      orderLines,
      input: { recordId: receipt.recordId, expectedRevision: receipt.revision },
    };
  };
  type Draft = Awaited<ReturnType<typeof draft>>;
  /** A draft reversal of chosen original movements at chosen (negative) quantities. */
  const reversal = async (
    original: Draft,
    lines: readonly { orderLine: number; movement: string; quantity: string }[],
    company: string,
    kind: 'reversal' | 'correction' = 'reversal',
  ) => {
    const receipt = await header(
      company,
      original.order,
      kind,
      new Date().toISOString(),
      original.receipt,
    );
    for (const [index, line] of lines.entries())
      await receiptLine(
        company,
        receipt.recordId,
        original.orderLines[line.orderLine]!,
        index,
        { quantity: line.quantity, unitCost: null },
        line.movement,
      );
    return { recordId: receipt.recordId, expectedRevision: receipt.revision };
  };
  /** The person's confirmation input; each submit carries its own humanRequired grant. */
  type Confirmed = {
    readonly recordId: string;
    readonly expectedRevision: number;
  };
  const submit = (input: Confirmed, key = randomUUID()) =>
    world.invoke('goods_receipt_post', input, { idempotencyKey: key });
  /** Draft, confirm and post; the posting result. */
  const receive = async (
    lines: readonly ReceiptLine[],
    company: string,
    effectiveAt?: string,
  ) => {
    const drafted = await draft(lines, company, effectiveAt);
    const result = await submit(drafted.input);
    return { ...drafted, result };
  };
  return { draft, reversal, submit, receive };
}
