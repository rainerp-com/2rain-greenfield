/**
 * CREDIT-LINE-ACCOUNT-1: the changes of `line-account-world.ts`, without a
 * database, so a unit test may use them: bills whose lines choose between
 * accounts, a supplier's credit line by line, and projects agreed in phases
 * and billed in shares.
 */
import assert from 'node:assert/strict';

import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import {
  draftLineBilling,
  draftSettlement,
  lineBillingKey,
  shareBillingTargets,
} from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import {
  entity,
  field,
  link,
  recordType,
  set,
  type Step,
} from './three-in-one-setup.js';

const BILL = 'custom_customer_bill';
export const PROJECT = 'custom_projects';
export const PHASE = `${PROJECT}_lines`;
const stored = { kind: 'stored', fieldLabel: 'Currency' };

export const projects: Step = {
  name: 'Projects agreed in phases',
  draft: () =>
    set([
      recordType('Projects', [
        { label: 'Name', type: 'text', required: true },
        { label: 'Currency', type: 'currency', required: true },
      ]),
      link(entity(PROJECT), 'Customer', entity('party')),
      {
        kind: 'addLineTable',
        entity: entity(PROJECT),
        label: 'Phases',
        fields: [
          { label: 'Phase', type: 'text' },
          { label: 'Agreed', type: 'money', currency: stored },
          { label: 'Deposit', type: 'money', currency: stored },
        ],
      },
    ]),
};
export const REVENUE = 'northstar.ledger:role.revenue';
export const OTHER_INCOME = 'northstar.ledger:role.other_income';

export const EXPENSE = 'northstar.ledger:role.expense';
export const OTHER_EXPENSE = 'northstar.ledger:role.other_expense';
export const FIXED_ASSET = 'northstar.ledger:role.fixed_asset';
export const SUPPLIER_BILL = 'custom_supplier_bill';
export const SUPPLIER_CREDIT = 'custom_supplier_credit';

const choosing = (
  type: string,
  label: string,
  prefix: string,
  direction: 'receivable' | 'payable',
  roles: readonly string[],
): Step => ({
  name: `${label}: its lines choose between two accounts`,
  draft: () => {
    const patches = openDocument(
      entity(type),
      label,
      entity('party'),
      prefix,
      'debit',
      direction,
    ) as unknown as Record<string, unknown>[];
    return set([
      ...patches.slice(0, -1),
      { ...patches.at(-1), allowedRoleIds: roles, lineChoosesAccount: true },
    ]);
  },
});
export const sold = choosing(BILL, 'Customer bill', 'CB', 'receivable', [
  OTHER_INCOME,
  REVENUE,
]);
export const bought = choosing(
  SUPPLIER_BILL,
  'Supplier bill',
  'SB',
  'payable',
  [EXPENSE, FIXED_ASSET, OTHER_EXPENSE],
);
export const withTax = (type: string): Step => ({
  name: `Sales tax on ${type}`,
  draft: () => ({
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity: entity(type),
  }),
});
export const supplierCredit: Step = {
  name: 'A credit of that supplier bill, line by line',
  draft: (authored) => {
    const made = draftSettlement(authored, 'Supplier credit', {
      target: entity(SUPPLIER_BILL),
      applicationLabel: 'Supplier credit use',
      prefix: 'SC',
      creditRole: CREDIT_INVOICE_LINES,
    });
    assert.ok(made, 'no credit line by line is offered for a supplier bill');
    return made;
  },
};
/** Row (11): the account is asked beside the choice, as for a whole line. */
export const inShares: Step = {
  name: 'Projects bill their phases in shares, onto 4500',
  draft: (authored) => {
    const offers = shareBillingTargets(authored).filter(
      (t) =>
        t.source === entity(PROJECT) &&
        t.document === entity(BILL) &&
        t.amount === field(`${PHASE}_agreed`) &&
        t.share?.deposit === undefined,
    );
    assert.equal(offers.length, 1, 'no offer to bill the phases in shares');
    const [offer] = offers as [(typeof offers)[number]];
    assert.throws(
      () => draftLineBilling(offers, lineBillingKey(offer), 'Bill phases'),
      /Choose the one these lines are posted to: /u,
      'the account of a share was not asked',
    );
    const drafted = draftLineBilling(
      offers,
      lineBillingKey(offer),
      'Bill phases',
      {},
      undefined,
      undefined,
      undefined,
      OTHER_INCOME,
    );
    assert.match(drafted.account ?? '', /^Each line is posted to /u);
    return drafted.member;
  },
};
