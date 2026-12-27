import { draftLinkedDocument } from '../../packages/customization/src/index.js';
import { firstPartyAuthored } from './customization-fixture.js';
import {
  changed,
  entity,
  field,
  ORDER,
  orderDraft,
  relation,
  withOrders,
  type Json,
} from './part-for-record-designs.js';

/**
 * BUY-FROM-LIST-1: orders whose lines count as on order, made on the
 * Builder's own form, and the change that lets the Buying worklist order into
 * them. The names are test cases only. No database is needed here.
 */
export const BUYING = Object.freeze({
  kind: 'declareBuyingOrders' as const,
  entity: entity(ORDER),
  ordering: 'fromList' as const,
  supplier: relation(`${ORDER}_supplier`),
  price: field(`${ORDER}_lines_unit_rate`),
  lineAmount: field(`${ORDER}_lines_amount`),
});
/** A day the order is expected on, which its form does not start with. */
export const EXPECTED_FIELD = {
  kind: 'addField',
  entity: entity(ORDER),
  field: { label: 'Expected on', type: 'date' },
};
export const EXPECTED = field(`${ORDER}_expected_on`);

/** The change that makes the orders, as one saved change. */
export const orderTypeChange = () => orderDraft(firstPartyAuthored);
export const withoutBuying = (application: unknown = firstPartyAuthored) =>
  withOrders(application);
export const withBuying = (application?: unknown): Json =>
  changed(changed(withoutBuying(application), EXPECTED_FIELD), {
    ...BUYING,
    expected: EXPECTED,
  });

/**
 * The same orders, whose owner can also cancel and refuse a draft, take a
 * cancelled one up again and send an open one back; and arrivals that may be
 * entered in any unit, which bring the lists of units and conversions.
 */
export function ordersInAnyStage(): Json {
  const orders = changed(firstPartyAuthored, orderTypeChange());
  const staged = changed(orders, {
    kind: 'extendLifecycle',
    entity: entity(ORDER),
    states: [{ label: 'Refused', role: 'attention' }],
    transitions: [
      {
        label: 'Cancel draft',
        from: 'Draft',
        to: 'Cancelled',
        cancels: true,
      },
      { label: 'Reopen', from: 'Cancelled', to: 'Draft' },
      { label: 'Send back', from: 'Open', to: 'Draft' },
      { label: 'Refuse', from: 'Draft', to: 'Refused' },
    ],
  });
  return changed(
    staged,
    draftLinkedDocument(
      staged,
      entity('location'),
      'Arrivals',
      'exactDecimal',
      {
        linesLabel: 'Entries',
        valueLabel: 'Arrived',
        headerReference: { label: 'Source', target: entity(ORDER) },
        reference: { label: 'Product', target: entity('item') },
        stock: 'receiveAgainstSupplyWithCost',
        enteredUnits: true,
      },
    ),
  );
}

/** PRICE-LIST-ANY-1: the price of one starts from what the supplier asks, else
 * from the last price paid; the line works its amount out itself. */
export const SUPPLIER_PRICED = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: entity(ORDER),
      value: { kind: 'createOnly', fieldId: field(`${ORDER}_currency`) },
    },
    {
      kind: 'declareStartingValue',
      entity: entity(`${ORDER}_lines`),
      fieldId: field(`${ORDER}_lines_unit_rate`),
      from: `supplierPrices ${relation(`${ORDER}_lines_product`)}`,
      quantityField: field(`${ORDER}_lines_requested`),
      whose: relation(`${ORDER}_supplier`),
      day: 'today',
      lastPrice: 'yes',
    },
  ],
};
export const AMOUNT_WORKED_OUT = {
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(`${ORDER}_lines`),
  value: {
    kind: 'derived',
    fieldId: field(`${ORDER}_lines_amount`),
    expression: {
      kind: 'arithmetic',
      operator: 'multiply',
      left: { kind: 'field', fieldId: field(`${ORDER}_lines_requested`) },
      right: { kind: 'field', fieldId: field(`${ORDER}_lines_unit_rate`) },
    },
  },
};
