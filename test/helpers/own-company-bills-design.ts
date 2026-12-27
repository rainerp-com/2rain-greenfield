/**
 * INTERCO-BILL-1: the design the tests of bills between own companies start
 * from: the shipped goods starter, credit notes, plain office bills with their
 * payments and credits, and the part itself. No database is needed here.
 */
import assert from 'node:assert/strict';

import {
  draftSettlement,
  draftSupplierSettlement,
} from '../../packages/customization/src/index.js';
import { builderStarter } from '../../packages/customization/src/starter.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import {
  composeSteps,
  entity,
  field,
  STEPS,
  type Step,
} from './three-in-one-setup.js';

export const INVOICE = 'custom_customer_invoices';
export const CREDIT = 'custom_credit_notes';
export const BILL = 'custom_office_bill';
export const PAYMENT = 'custom_office_payment';
export const BILL_CREDIT = 'custom_office_credit';
export const EXPENSE = 'northstar.ledger:role.expense';

export const becomesBill = (
  show = true,
  cells: readonly string[] = [
    `${field(`${INVOICE}_lines_item`)} ${field(`${BILL}_lines_item`)}`,
  ],
) => ({
  kind: 'declareOwnCompanyBills',
  invoice: entity(INVOICE),
  bill: entity(BILL),
  cells: show ? cells : [],
  show,
});

const starter = builderStarter(DISTRIBUTION_STARTER).steps.length;
const named = (name: string): Step => {
  const step = STEPS.find((one) => one.name === name);
  assert.ok(step, name);
  return step;
};
/** What a company has before it adds the part. */
export const BEFORE_OWN_BILLS: readonly Step[] = [
  ...STEPS.slice(0, starter),
  named('Credit notes'),
  {
    name: 'Office bills',
    draft: (authored) =>
      draftSupplierSettlement(authored, 'Office bill', {
        target: entity('party'),
        prefix: 'OB',
        paymentLabel: 'Office payment',
        paymentPrefix: 'OP',
        applicationLabel: 'Office payment use',
      }),
  },
  {
    name: 'Office credits',
    draft: (authored) => {
      return draftSettlement(authored, 'Office credit', {
        target: entity(BILL),
        applicationLabel: 'Office credit use',
        prefix: 'OC',
        creditRole: EXPENSE,
      });
    },
  },
];
export const OWN_BILL_STEPS: readonly Step[] = [
  ...BEFORE_OWN_BILLS,
  { name: 'Bills between own companies', draft: () => becomesBill() },
];
const made = new Map<readonly Step[], ReturnType<typeof composeSteps>>();
export function ownBillsDesign(steps = OWN_BILL_STEPS) {
  const known = made.get(steps) ?? composeSteps(steps);
  made.set(steps, known);
  return known;
}
