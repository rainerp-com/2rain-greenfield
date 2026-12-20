import {
  matchClearingVariance,
  type MatchClearingSource,
  type MatchLineInput,
  type MatchResult,
  type MatchTolerance,
} from './match-variance.js';
import type { previewPostedCharge } from './posted-charge.js';
import { withoutTrailing } from './linear-text.js';

type BoundCharge = NonNullable<ReturnType<typeof previewPostedCharge>>;

// Only the read roles are shared. A price check on an editable document
// must not invent a posted issue, permission or progress transition.
export type PostedChargeTerms = Pick<
  BoundCharge,
  'currencyFieldId' | 'amountFieldId' | 'source'
> & {
  readonly rule: Pick<
    BoundCharge['rule'],
    | 'entityId'
    | 'matchId'
    | 'version'
    | 'priceBasis'
    | 'toleranceSettingId'
    | 'line'
    | 'order'
  >;
  readonly link: Pick<
    BoundCharge['link'],
    | 'sourceRelation'
    | 'lineParentRelation'
    | 'targetLineType'
    | 'quantityField'
    | 'unitField'
  >;
};

interface StoredRow {
  readonly entityId: string;
  readonly recordId: string;
  /** Stored fields and references keyed by their released IDs. */
  readonly values: Readonly<Record<string, unknown>>;
}

interface PostedSource extends MatchClearingSource {
  readonly linkId: string;
  readonly measureId: string;
  readonly orderId: string;
  readonly minorScale: number;
  readonly unitCost: string;
}

interface PostedChargeRead {
  readonly charge: StoredRow;
  readonly lines: readonly StoredRow[];
  readonly orders: readonly StoredRow[];
  readonly orderLines: readonly StoredRow[];
  readonly sources: readonly PostedSource[];
  readonly moneyScale: number;
  readonly toleranceSettingId: string;
  readonly tolerance: MatchTolerance;
}

function rowsOf(rows: readonly StoredRow[], entityId: string) {
  const byId = new Map<string, StoredRow>();
  for (const row of rows) {
    if (!row.recordId || row.entityId !== entityId || byId.has(row.recordId))
      return null;
    byId.set(row.recordId, row);
  }
  return byId;
}

function cell(row: StoredRow, id: string) {
  const value = Object.hasOwn(row.values, id) ? row.values[id] : undefined;
  return typeof value === 'string' && value.trim() ? value : null;
}

// Keep the stored line amount. A value between minor units cannot be
// rounded into agreement with the quantity and price.
function minor(value: string | null, scale: number) {
  if (!value) return null;
  const parts = /^(\d{1,38})(?:\.(\d{1,38}))?$/u.exec(value);
  if (!parts) return null;
  const digits = withoutTrailing(parts[2] ?? '', '0');
  if (digits.length > scale) return null;
  return BigInt(parts[1]! + digits.padEnd(scale, '0'));
}

function invalid(lineId: string | null = null): MatchResult {
  return {
    ok: false,
    code: 'MATCH_INPUT_INVALID',
    lineId,
    message:
      'The selected charge, order and posted delivery must have complete matching records.',
  };
}

/**
 * Evaluate a proposed issue from the records read for one company. The
 * caller owns the authorized snapshot, complete line set, currency scale,
 * tolerance revision and open settlement rows. Only the posted movement
 * supplies the delivery price and cap. Never infer them from editable cells.
 * This calculation neither reserves a quantity nor posts a charge.
 */
export function matchPostedCharge(
  preview: PostedChargeTerms,
  read: PostedChargeRead,
): MatchResult {
  const { rule, link, source } = preview;
  const { charge, moneyScale, sources } = read;
  const currency = cell(charge, preview.currencyFieldId);
  const orders = rowsOf(read.orders, source.orderEntityId);
  const entries = rowsOf(read.orderLines, source.orderLineEntityId);
  if (
    !orders ||
    !entries ||
    !currency ||
    !charge.recordId ||
    charge.entityId !== rule.entityId ||
    read.toleranceSettingId !== rule.toleranceSettingId ||
    !Number.isInteger(moneyScale) ||
    moneyScale < 0 ||
    moneyScale > 6
  )
    return invalid();
  const deliveries = new Map<string, PostedSource>();
  for (const receipt of sources) {
    if (
      receipt.linkId !== source.linkId ||
      receipt.measureId !== source.measureId ||
      receipt.minorScale !== moneyScale ||
      !receipt.unitCost ||
      deliveries.has(receipt.deliveryLineId)
    )
      return invalid();
    deliveries.set(receipt.deliveryLineId, receipt);
  }
  const lines: MatchLineInput[] = [];
  for (const row of read.lines) {
    const id = row.recordId;
    const orderLineId = cell(row, rule.order.relationId);
    const deliveryId = cell(row, link.sourceRelation);
    const entry = orderLineId && entries.get(orderLineId);
    const receipt = deliveryId && deliveries.get(deliveryId);
    if (
      !id ||
      row.entityId !== link.targetLineType ||
      cell(row, link.lineParentRelation) !== charge.recordId ||
      !entry ||
      !receipt ||
      entry.recordId !== receipt.orderLineId ||
      cell(entry, source.orderParentRelationId) !== receipt.orderId
    )
      return invalid(id);
    const order = orders.get(receipt.orderId);
    const orderCurrency = order && cell(order, rule.order.currencyFieldId);
    const orderUnit = cell(entry, source.orderUnitFieldId);
    const orderRate = cell(entry, rule.order.unitPriceFieldId);
    const ordered = cell(entry, source.orderQuantityFieldId);
    const quantity = cell(row, link.quantityField);
    const unit = cell(row, link.unitField);
    const unitPrice = cell(row, rule.line.unitPriceFieldId);
    const amountMinor = minor(cell(row, preview.amountFieldId), moneyScale);
    const discountPercent = rule.line.discountFieldId
      ? cell(row, rule.line.discountFieldId)
      : undefined;
    const orderDiscount = rule.order.discountFieldId
      ? cell(entry, rule.order.discountFieldId)
      : undefined;
    if (
      !orderCurrency ||
      !orderUnit ||
      !orderRate ||
      !ordered ||
      !quantity ||
      !unit ||
      !unitPrice ||
      amountMinor === null ||
      discountPercent === null ||
      orderDiscount === null
    )
      return invalid(id);
    lines.push({
      lineId: id,
      quantity,
      unit,
      unitPrice,
      amountMinor,
      discountPercent,
      order: {
        lineId: entry.recordId,
        currency: orderCurrency,
        unit: orderUnit,
        unitPrice: orderRate,
        discountPercent: orderDiscount,
      },
      delivery: {
        lineId: receipt.deliveryLineId,
        currency: receipt.currency,
        unitCost: receipt.unitCost,
      },
    });
  }
  return matchClearingVariance(
    {
      matchId: rule.matchId,
      version: rule.version,
      currency,
      moneyScale,
      priceBasis: rule.priceBasis,
      deliveryDeclared: true,
      twoWayClasses: [],
      tolerance: read.tolerance,
      lines,
    },
    sources,
  );
}
