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
  amount: field(`${ORDER}_lines_amount`),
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
