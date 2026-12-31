/**
 * BOOKS-EXAM-1: the company of the exam, as it built itself in Customize. It
 * sews and mends canvas and hires out tents. No line of the program knows one
 * of these types; every name, rate and number is invented.
 */
import assert from 'node:assert/strict';

import {
  draftSalesTax,
  draftSettlement,
  salesTaxTargets,
} from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import {
  booksAuthored,
  DRAFT,
  NS,
  type Json,
} from '../helpers/monthly-books-designs.js';

export { DRAFT, NS };
export const JOB = 'custom_loft_job';
export const HIRE = 'custom_tent_hire';
export const ORDER = 'custom_canvas_order';
export const BILL = 'custom_yard_bill';
export const BILL_PAID = 'custom_yard_payment';
export const BILL_USE = 'custom_yard_payment_use';
export const INVOICE = 'custom_loft_invoice';
export const MONEY_IN = 'custom_loft_receipt';
export const MONEY_USE = 'custom_loft_receipt_use';

export const entity = (local: string) => `${NS}:entity.${local}`;
export const role = (name: string) => `northstar.ledger:role.${name}`;
const PARTY = entity('party');
const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const type = (label: string, fields: readonly Json[]): Json => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text', required: true },
    { label: 'Currency', type: 'currency', required: true },
    ...fields,
  ],
});
const link = (from: string, label: string, target: string): Json => ({
  kind: 'addLink',
  entity: entity(from),
  label,
  target,
});

/** A paper with lines: each says its account and, when there is one, its job. */
function paper(
  local: string,
  label: string,
  prefix: string,
  direction: 'receivable' | 'payable',
  roles: readonly string[],
): Json {
  const patches = openDocument(
    entity(local),
    label,
    PARTY,
    prefix,
    'debit',
    direction,
  ) as unknown as Json[];
  return {
    kind: 'changeSet',
    patches: [
      ...patches.slice(0, -1),
      link(`${local}_lines`, 'Job', entity(JOB)),
      {
        ...patches.at(-1),
        allowedRoleIds: roles.map(role),
        lineChoosesAccount: true,
        lineAccounts: true,
        costObjectLink: `${NS}:relation.${local}_lines_job`,
      },
    ],
  };
}

let made: readonly Json[] | undefined;
/** Every change the company made, in the order it made them. */
export function companyChanges(): readonly Json[] {
  if (made) return made;
  const chain: Json[] = [
    type('Loft job', [
      { label: 'What', type: 'text' },
      { label: 'Agreed price', ...money },
    ]),
    link(JOB, 'Customer', PARTY),
    { kind: 'declareJournalCostObject', entityId: entity(JOB) },
    type('Tent hire', [
      { label: 'From', type: 'date' },
      { label: 'Until', type: 'date' },
      { label: 'Deposit', ...money },
    ]),
    link(HIRE, 'Customer', PARTY),
    type('Canvas order', [
      { label: 'What', type: 'text' },
      { label: 'Ordered on', type: 'date' },
      { label: 'Agreed before tax', ...money },
    ]),
    link(ORDER, 'Supplier', PARTY),
    paper(BILL, 'Yard bill', 'YB', 'payable', ['expense', 'prepaid_expense']),
    link(BILL, 'Order', entity(ORDER)),
    paper(INVOICE, 'Loft invoice', 'LI', 'receivable', [
      'revenue',
      'other_income',
    ]),
    link(INVOICE, 'Hire', entity(HIRE)),
  ];
  const settles = (
    label: string,
    target: string,
    uses: string,
    prefix: string,
  ) => {
    const change = draftSettlement(booksAuthored(chain), label, {
      target: entity(target),
      applicationLabel: uses,
      prefix,
      ...(target === INVOICE && { goesTo: 'bank' as const }),
    });
    assert.ok(change, label);
    chain.push(change as unknown as Json);
  };
  settles('Yard payment', BILL, 'Yard payment use', 'YP');
  settles('Loft receipt', INVOICE, 'Loft receipt use', 'LR');
  for (const invoice of [BILL, INVOICE]) {
    const change = draftSalesTax(salesTaxTargets(booksAuthored(chain)), {
      invoice: entity(invoice),
      otherCredits: [],
    });
    assert.ok(change, invoice);
    chain.push(change as unknown as Json);
  }
  chain.push({ kind: 'declareJournalTax', entity: DRAFT });
  return (made = chain);
}
