/**
 * INTERCO-BILL-1: the design the tests of bills between own companies start
 * from: the shipped goods starter, credit notes, plain office bills with their
 * payments and credits, and the part itself. No database is needed here.
 */
import assert from 'node:assert/strict';

import {
  draftLinkedDocument,
  draftSettlement,
  draftSupplierSettlement,
  parseCustomizationPatch,
  withEngineButtons,
} from '../../packages/customization/src/index.js';
import { builderStarter } from '../../packages/customization/src/starter.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import {
  composeSteps,
  entity,
  field,
  normalized,
  set,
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

/** As Save stores it: with the buttons that are written into a change when it is
 * drafted. */
export const asDrafted =
  (input: ReturnType<typeof becomesBill>): Step['draft'] =>
  (authored) => {
    const parsed = parseCustomizationPatch(input);
    assert.ok(parsed.status === 'parsed', JSON.stringify(parsed));
    const others = (
      (authored.ownCompanyBills ?? []) as { invoiceEntityId: string }[]
    ).filter((one) => one.invoiceEntityId !== input.invoice);
    return withEngineButtons(
      parsed.patch,
      normalized(authored),
      normalized({
        ...authored,
        ownCompanyBills: [
          ...others,
          {
            invoiceEntityId: input.invoice,
            billEntityId: input.bill,
            copies: [],
          },
        ],
      }),
    );
  };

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
/** What the owner's own design works out on a bill, which no invoice says. */
const worksOut: Step = {
  name: 'A bill works out what is approved at once',
  draft: () =>
    set([
      {
        kind: 'addField',
        entity: entity(`${BILL}_lines`),
        field: {
          label: 'Approved at once',
          type: 'money',
          currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
      },
      {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(`${BILL}_lines`),
        value: {
          kind: 'derived',
          fieldId: field(`${BILL}_lines_approved_at_once`),
          expression: {
            kind: 'arithmetic',
            operator: 'multiply',
            left: { kind: 'field', fieldId: field(`${BILL}_lines_amount`) },
            right: { kind: 'decimalLiteral', value: '0.5' },
          },
        },
      },
    ]),
};
/**
 * RULE ZERO, point 11: a pair of types a company made up in Customize, in
 * another trade and with its own words. No code names either of them.
 */
export const BERTH = 'custom_berth_charge';
export const HARBOUR_COST = 'custom_harbour_cost';
const madeUp: readonly Step[] = [
  {
    name: 'Berths and what they charge',
    draft: (authored) =>
      draftLinkedDocument(
        authored,
        entity('location'),
        'Berth stay',
        'exactDecimal',
        {
          linesLabel: 'Nights',
          valueLabel: 'Metres',
          columns: [
            { label: 'A metre', format: 'money' },
            { label: 'Fee', format: 'money' },
          ],
          headerReference: { target: entity('party'), label: 'Skipper' },
          reference: { target: entity('item'), label: 'Berth' },
          stock: 'demandAndTakeWithCost',
          invoice: { label: 'Berth charge', amountLabel: 'Fee', prefix: 'BC' },
        } as never,
      ),
  },
  {
    name: 'Harbour costs',
    draft: (authored) =>
      draftSupplierSettlement(authored, 'Harbour cost', {
        target: entity('party'),
        prefix: 'HC',
        paymentLabel: 'Harbour payment',
        paymentPrefix: 'HP',
        applicationLabel: 'Harbour payment use',
      }),
  },
];
export const OWN_BILL_STEPS: readonly Step[] = [
  ...BEFORE_OWN_BILLS,
  ...madeUp,
  worksOut,
  { name: 'Bills between own companies', draft: asDrafted(becomesBill()) },
  {
    name: 'Berth charges become harbour costs',
    draft: asDrafted({
      kind: 'declareOwnCompanyBills',
      invoice: entity(BERTH),
      bill: entity(HARBOUR_COST),
      cells: [
        `${field(`${BERTH}_lines_item`)} ${field(`${HARBOUR_COST}_lines_item`)}`,
      ],
      show: true,
    }),
  },
];
const made = new Map<readonly Step[], ReturnType<typeof composeSteps>>();
export function ownBillsDesign(steps = OWN_BILL_STEPS) {
  const known = made.get(steps) ?? composeSteps(steps);
  made.set(steps, known);
  return known;
}
