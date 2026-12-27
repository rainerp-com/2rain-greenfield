/**
 * TASKS-BOOKS: the company of the ten shared tasks, set up from blank by the
 * drafts of Customize's own forms: the six steps of the ready-made company, one
 * change each, and what the office needs beside them. No database here. Names
 * and amounts are test cases only (rule 17).
 */
import assert from 'node:assert/strict';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { draftCustomerCreditRefund } from '../../packages/customization/src/customer-credit-refund.js';
import {
  draftSettlement,
  draftSupplierSettlement,
} from '../../packages/customization/src/index.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { entity, field, type Json } from './proof-names.js';
import { company } from './starter-rounds.js';
import {
  recordType,
  role as roleStep,
  set,
  STEPS,
  type Step,
} from './three-in-one-setup.js';

export const ORDER = 'custom_purchase_orders';
export const ARRIVAL = 'custom_goods_receipts';
export const GOODS_BILL = 'custom_supplier_bills';
export const GOODS_PAID = 'custom_supplier_payments';
export const SALE = 'custom_sales_orders';
export const INVOICE = 'custom_customer_invoices';
export const RECEIPT = 'custom_customer_payments';
/** A bill for anything but goods, and its payment. */
export const BILL = 'custom_office_bill';
export const PAID = 'custom_office_payment';
export const REFUND = 'custom_money_back';
export const CREDIT = 'custom_credit_notes';
export const CREDIT_REFUND = 'custom_credit_paid_back';
export const BUDGET = 'custom_budget_row';
/** The repair shop's own record, as its form makes it: parts and a clock. */
export const JOB = 'custom_jobs';

export const SIX_KINDS = [
  ORDER,
  ARRIVAL,
  GOODS_BILL,
  GOODS_PAID,
  SALE,
  INVOICE,
  RECEIPT,
] as const;

/** The six steps the task names, as the page of the ready-made company offers
 * them: what is open together is ticked, and one change with one approval. */
const SIX: ReadonlySet<string> = new Set(
  DISTRIBUTION_STARTER.steps.slice(0, 6).map(({ id }) => id),
);
export const readyMade = (): readonly Step[] => {
  const shop = company(DISTRIBUTION_STARTER);
  const later = DISTRIBUTION_STARTER.steps
    .map(({ id }) => id)
    .filter((id) => !SIX.has(id));
  const rounds: Step[] = [];
  for (let open = shop.ticked(later); open.length; open = shop.ticked(later)) {
    const drafted = shop.draft(
      open.map((step) => ({ step: step.id, ...step.names })),
    );
    assert.ok(!('refusal' in drafted), JSON.stringify(drafted));
    shop.put(drafted.change);
    rounds.push({
      name: `The ready-made company: ${open.map(({ id }) => id).join(', ')}`,
      draft: () => drafted.change,
    });
  }
  return rounds;
};

const role = (name: string) => `northstar.ledger:role.${name}`;
const paidBack = (
  authored: Json,
  label: string,
  uses: string,
  prefix: string,
  credit: string,
) => {
  const drafted = draftCustomerCreditRefund(authored, label, {
    credit: entity(credit),
    applicationLabel: uses,
    prefix,
  });
  assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
  return drafted.change;
};

export const OFFICE_STEPS: readonly Step[] = [
  {
    name: 'Customers and suppliers from a file',
    draft: () => ({
      kind: 'declareFileImport',
      entity: entity('party'),
      take: true,
    }),
  },
  {
    name: 'A bill may say another price than the goods came in at',
    draft: () => ({
      kind: 'declareStockCosts',
      entity: entity(GOODS_BILL),
      billPrice: true,
    }),
  },
  {
    // Rent, insurance, machines: each line says its account, and a cost may be
    // paid for several months.
    name: 'Bills for anything but goods',
    draft: (authored) => {
      const made = draftSupplierSettlement(authored, 'Office bill', {
        target: entity('party'),
        prefix: 'OB',
        paymentLabel: 'Office payment',
        paymentPrefix: 'OP',
        applicationLabel: 'Office allocation',
      });
      assert.ok(made);
      return set(
        made.patches.map((one) => {
          const posting = one as Json;
          return posting.kind === 'declareOpenItemPosting' &&
            posting.entity === entity(BILL)
            ? {
                ...posting,
                allowedRoleIds: [role('expense'), role('fixed_asset')],
                lineChoosesAccount: true,
                spreadCosts: role('prepaid_expense'),
                // BILL-ACCOUNT-1: which account of its kind, by its number.
                lineAccounts: true,
              }
            : one;
        }),
      );
    },
  },
  {
    name: 'Money given back from a payment',
    draft: (authored) =>
      paidBack(authored, 'Money back', 'Money back uses', 'MB', RECEIPT),
  },
  {
    name: 'Credit notes',
    draft: (authored) =>
      draftSettlement(authored, 'Credit notes', {
        target: entity(INVOICE),
        applicationLabel: 'Credit uses',
        prefix: 'CN',
        creditRole: CREDIT_INVOICE_LINES,
      }),
  },
  {
    name: 'A credit note paid back',
    draft: (authored) =>
      paidBack(authored, 'Credit paid back', 'Paid back uses', 'CB', CREDIT),
  },
  {
    name: 'A budget by account and month',
    draft: () =>
      set([
        recordType('Budget row', [
          { label: 'Account', type: 'text', required: true },
          { label: 'Month', type: 'date', required: true },
          {
            label: 'Amount',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
            required: true,
          },
        ]),
        {
          kind: 'declareBudget',
          entity: entity(BUDGET),
          account: field(`${BUDGET}_account`),
          month: field(`${BUDGET}_month`),
          amountField: field(`${BUDGET}_amount`),
        },
      ]),
  },
  STEPS.find(({ name }) => name === 'Jobs')!,
];

/** The roles of task 3, by the permissions the role screen offers. */
const may = (type: string, ...what: readonly string[]) =>
  what.map((one) => `northstar.app:permission.${type}_${one}`);
const NAMES = ['legal_entity', 'party', 'item', 'location'].flatMap((one) =>
  may(one, 'read'),
);
const written = ['read', 'create', 'update'];
const document = (type: string) => [
  ...may(type, ...written, 'action_issue', 'action_void'),
  ...may(`${type}_lines`, ...written),
];
const COST_READS = ['goods_receipt', 'purchase_order', 'vendor_bill'].flatMap(
  (one) => [one, `${one}_line`],
);
export const ILSE = {
  name: 'Technician',
  permissions: [
    ...NAMES,
    ...may(JOB, 'read', 'clock', 'time_entries'),
    ...may(`${JOB}_lines`, 'read', 'stock_draft', 'stock_slip_take'),
    ...may(`${JOB}_lines_stock_slip`, 'read'),
    ...may(`${JOB}_lines_stock_slip_lines`, 'read'),
  ],
} as const;
export const THEO = {
  name: 'Desk',
  ticks: ['customers', 'items'],
  permissions: [
    ...NAMES,
    ...may('party', 'create', 'update'),
    ...document(INVOICE),
    ...may(RECEIPT, ...written, 'action_issue'),
    ...may('custom_customer_payment_uses', ...written),
  ],
} as const;
export const OMAR = {
  name: 'Shop floor',
  ticks: ['items', 'locations'],
  permissions: [
    ...NAMES,
    ...may(ORDER, ...written, 'action_open'),
    ...may(`${ORDER}_lines`, ...written),
    ...may('stock_count', ...written, 'start', 'review'),
    ...may('stock_count_line', ...written),
    ...may('inventory_movement', 'read'),
  ],
} as const;
export const PRIYA = {
  name: 'Office',
  ticks: ['customers', 'items', 'locations'],
  permissions: [
    ...NAMES,
    ...may('party', 'create', 'update', 'archive'),
    ...may(ORDER, ...written, 'action_open'),
    ...may(`${ORDER}_lines`, ...written),
    ...may(ARRIVAL, ...written, 'action_mark_ready', 'action_receive_stock'),
    ...may(`${ARRIVAL}_lines`, ...written),
    ...document(GOODS_BILL),
    ...may(GOODS_BILL, 'stock_cost_add'),
    // Who books a cost reads what goods cost: the program asks for these.
    ...COST_READS.flatMap((one) => may(one, 'read')),
    ...document(BILL),
    ...may(PAID, ...written, 'action_issue', 'action_void'),
    ...may('custom_office_allocation', ...written, 'archive'),
    ...may('bookkeeping', 'recognition_run', 'report_read'),
    ...may('inventory_movement', 'read'),
  ],
} as const;

/** Each as the role form makes it. Who only reads has its box "Sees the names
 * of items, contacts and locations shared by every company"; who writes a
 * document has the ticks for those lists, because with the names alone its form
 * offers no place ("Access denied"). */
export const ROLE_STEPS: readonly Step[] = [
  {
    name: 'Staff role Technician',
    draft: (authored) => {
      const change = roleStep(ILSE).draft(authored) as { role: Json };
      return { ...change, role: { ...change.role, sharedNames: true } };
    },
  },
  ...[THEO, OMAR, PRIYA].map(roleStep),
];
