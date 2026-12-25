import assert from 'node:assert/strict';
import { draftRecordAdditions } from '../../packages/customization/src/index.js';
import {
  changed,
  entity,
  field,
  JOB,
  orderingChange,
  withGoodsBack,
  withOrderingFor,
  withoutOrderingFor,
  type Json,
} from './part-for-record-designs.js';
import { firstPartyAuthored } from './customization-fixture.js';

/**
 * DROP-SHIP-1: the business of PART-FOR-JOB-1 whose supplier can also deliver
 * straight to the customer. The names are test cases only: "Jobs" stands for a
 * wholesaler's order as well as for a repair whose part goes to the site.
 */
export const SITE = field(`${JOB}_site`);
export const DIRECT = field(`${JOB}_lines_supplier_delivers_it`);

/** A text on the record that says where the customer wants it. */
export const withSite = (authored: Json): Json =>
  changed(authored, {
    kind: 'addField',
    entity: entity(JOB),
    field: { label: 'Site', type: 'longText' },
  });

/** Everything the box needs, and not the box. */
export const withoutDirect = (
  holding = false,
  application: unknown = firstPartyAuthored,
): Json => withSite(withGoodsBack(withOrderingFor(holding, application)));

export function directChange(base: Json) {
  const change = draftRecordAdditions(base, entity(JOB), {
    direct: { address: SITE },
  });
  assert.ok(change, 'delivery to the customer is not offered');
  return change;
}

export function withDirect(
  holding = false,
  application: unknown = firstPartyAuthored,
): Json {
  const base = withoutDirect(holding, application);
  return changed(base, directChange(base));
}

export const CUSTOMER_BILL = 'custom_customer_bill';
/**
 * The same with a price for each unit, billed for what was taken: what an
 * owner ticks for a wholesaler's orders. No choice of DROP-SHIP-1 is in it.
 */
export function withBilledLines(): Json {
  const base = withoutOrderingFor(false, firstPartyAuthored, {
    columns: [
      { label: 'Price', format: 'money' },
      { label: 'Charge', format: 'money' },
    ],
    invoice: {
      label: 'Customer bill',
      amountLabel: 'Charge',
      priceLabel: 'Price',
      prefix: 'CB',
    },
  });
  return withSite(withGoodsBack(changed(base, orderingChange(base))));
}
