/**
 * BILL-TAKEN-1: an owner's order whose lines take stock, with an invoice that
 * bills what was taken at the line's Quote; drafted by the staff Builder's own
 * constructor. An order is a test case only (rule 17).
 */
import assert from 'node:assert/strict';

import {
  CustomizationPatchSchema,
  draftLinkedDocument,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { firstPartyAuthored } from './customization-fixture.js';

export const NS = 'northstar.app:';
export const ORDER = 'custom_dispatch_orders';
export const BILL = 'custom_customer_bill';

export const takenInvoice = {
  label: 'Customer bill',
  amountLabel: 'Charge',
  priceLabel: 'Quote',
  prefix: 'CB',
};

/** The Builder's answer for these choices, or null when it refuses them. */
export const draftTakenOrder = (
  invoice: Record<string, unknown> = takenInvoice,
  authored: unknown = firstPartyAuthored,
) =>
  draftLinkedDocument(
    authored,
    `${NS}entity.location`,
    'Dispatch orders',
    'exactDecimal',
    {
      linesLabel: 'Entries',
      valueLabel: 'Requested',
      stock: 'demandAndTake',
      stockLimitLabel: 'Batch size',
      reference: { label: 'Product', target: `${NS}entity.item` },
      headerReference: { label: 'Customer', target: `${NS}entity.party` },
      columns: [
        { label: 'Quote', format: 'money' },
        { label: 'Charge', format: 'money' },
      ],
      invoice: invoice as never,
    },
  );

export function takenOrderChange(invoice?: Record<string, unknown>) {
  const change = preparePatchForRecording(
    CustomizationPatchSchema.parse(draftTakenOrder(invoice)),
  );
  assert.ok(change.kind === 'changeSet');
  return change;
}
