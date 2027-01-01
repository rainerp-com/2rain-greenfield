/**
 * The design of `staff-credit-lines.ts` and `staff-held-money.ts`, apart from
 * the signed-in company it runs in: a priced order, its customer bill, and the
 * payment and credit types a case needs.
 */
import assert from 'node:assert/strict';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  draftLinkedDocument,
  draftSettlement,
} from '../../packages/customization/src/index.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import { supplyFirst } from './part-for-record-designs.js';
import { composeSteps, initialOf } from './three-in-one-setup.js';

const ns = 'northstar.app:';

export const HOLD = 'custom_held_money';
export const HOLD_LINE = 'custom_hold_allocation';
export const RECEIPT = 'custom_customer_receipt';
export const BILL = 'custom_customer_bill';
export const PAYMENT_LINE = 'custom_payment_allocation';
export const REFUND = 'custom_customer_refund';
export const REFUND_LINE = 'custom_refund_application';
export const ORDER = 'custom_dispatch_orders';
/** CREDIT-PART-1: a credit that takes back lines of a customer bill. */
export const CREDIT = 'custom_bill_credit';
export const CREDIT_LINE = 'custom_use_bill_credit';
/** Its review B1: a credit note with typed lines on the same bill type. */
export const TYPED = 'custom_goodwill_credit';
export const TYPED_LINE = 'custom_use_goodwill';

const drafted = (
  label: string,
  prefix: string,
  use: string,
  role?: string,
) => ({
  name: label,
  draft: (authored: unknown) =>
    draftSettlement(authored, label, {
      target: ns + 'entity.' + BILL,
      applicationLabel: use,
      prefix,
      ...(role ? { creditRole: role as never } : {}),
    }),
});
/**
 * The company's design, installed as its own application: the priced order
 * and its customer bill, and the payment and credit types a case needs. Each
 * is drafted by the function the Builder's form calls, so a case spends its
 * minutes on credits and not on publishing one design after another.
 */
type BillStep = Parameters<typeof composeSteps>[0][number];
type BillType = 'payment' | 'lineCredit' | 'typedCredit' | 'typedRefund';
export function billInitial(...types: readonly BillType[]) {
  return billInitialWith({}, ...types);
}
/** The same with other choices on the order, and changes made after it. */
export function billInitialWith(
  choice: {
    readonly order?: Partial<Parameters<typeof draftLinkedDocument>[4]>;
    /** Made after the order, before the payment and credit types. */
    readonly bill?: readonly BillStep[];
    readonly after?: readonly BillStep[];
  },
  ...types: readonly BillType[]
) {
  const offered = {
    payment: drafted('Customer receipt', 'RC', 'Payment allocation'),
    typedCredit: drafted(
      'Goodwill credit',
      'GC',
      'Use goodwill',
      'northstar.ledger:role.revenue',
    ),
    lineCredit: drafted(
      'Bill credit',
      'CN',
      'Use bill credit',
      CREDIT_INVOICE_LINES,
    ),
    // Pays a credit note with typed lines back in cash; drafted after it.
    typedRefund: {
      name: 'Customer refund',
      draft: (authored: unknown) => {
        const refund = draftCustomerCreditRefund(authored, 'Customer refund', {
          credit: ns + 'entity.' + TYPED,
          applicationLabel: 'Refund application',
          prefix: 'RF',
        });
        assert.equal(refund.status, 'drafted', JSON.stringify(refund));
        return (refund as { change: unknown }).change;
      },
    },
  };
  return initialOf(
    composeSteps([
      ...supplyFirst(),
      {
        name: 'Dispatch orders',
        draft: (authored) =>
          draftLinkedDocument(
            authored,
            ns + 'entity.location',
            'Dispatch orders',
            'exactDecimal',
            {
              linesLabel: 'Entries',
              valueLabel: 'Requested',
              stock: 'demandAndTakeWithCost',
              reference: { label: 'Product', target: ns + 'entity.item' },
              headerReference: {
                label: 'Customer',
                target: ns + 'entity.party',
              },
              columns: [{ label: 'Charge', format: 'money' }],
              ...(!choice.bill && {
                invoice: {
                  label: 'Customer bill',
                  prefix: 'CB',
                  amountLabel: 'Charge',
                },
              }),
              ...choice.order,
            },
          ),
      },
      ...(choice.bill ?? []),
      ...types.map((type) => offered[type]),
      ...(choice.after ?? []),
    ]),
  );
}
