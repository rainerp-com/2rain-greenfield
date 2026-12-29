/**
 * BILL-CONTROL-1, point 3: money paid to a supplier before the bill, and money
 * the supplier pays back, as the Builder's own form drafts them on a company's
 * own payments. Every record type here is made in Customize.
 */
import assert from 'node:assert/strict';

import {
  draftCustomerCreditRefund,
  type PaidAheadRole,
} from '../../packages/customization/src/customer-credit-refund.js';
import {
  booksAuthored,
  NS,
  PAYMENT_TYPE,
  supplierTypes,
  type Json,
} from './monthly-books-designs.js';

export const AHEAD = `${NS}:entity.custom_early_money`;
export const BACK = `${NS}:entity.custom_returned_money`;
export const PREPAID: PaidAheadRole = 'northstar.ledger:role.prepaid_expense';
export const OTHER: PaidAheadRole = 'northstar.ledger:role.other_current_asset';

function drafted(
  design: Json,
  label: string,
  applicationLabel: string,
  prefix: string,
  standsOn?: PaidAheadRole,
): Json {
  const made = draftCustomerCreditRefund(design, label, {
    credit: PAYMENT_TYPE,
    applicationLabel,
    prefix,
    ...(standsOn ? { standsOn } : { supplierPaysBack: true as const }),
  });
  assert.ok(made.status === 'drafted', JSON.stringify(made));
  return made.change as unknown as Json;
}
export const aheadOn = (design: Json, role: PaidAheadRole = PREPAID) =>
  drafted(design, 'Early money', 'Early use', 'EM', role);
export const backOn = (design: Json) =>
  drafted(design, 'Returned money', 'Returned use', 'RM');

/** Bills and payments, money paid ahead on the named account, money back. */
export function supplierMoney(role: PaidAheadRole = PREPAID): Json[] {
  const first = [supplierTypes()];
  const second = [...first, aheadOn(booksAuthored(first), role)];
  return [...second, backOn(booksAuthored(second))];
}
