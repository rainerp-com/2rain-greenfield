/**
 * POSTING-RULES-1: two owner-built document shapes no posting engine covers,
 * built only with Customize patches over the composed application.
 *
 * - A customer deposit that can be forfeited: while Forfeited, the books hold
 *   Dr customer deposits (the customer's open item) / Cr other income.
 * - An internal cost transfer with lines: while Approved, each line moves its
 *   amount to expense, and the header credits the sum out of prepaid expense.
 *
 * Deposits and cost transfers are a test case only: nothing here is code
 * under packages/.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import * as customization from '../../packages/customization/src/index.js';

export const NS = 'northstar.app';
const entity = (local: string) => `${NS}:entity.custom_${local}`;
const field = (local: string) => `${NS}:field.custom_${local}`;
const relation = (local: string) => `${NS}:relation.custom_${local}`;
export const state = (local: string) => `${NS}:state.custom_${local}`;
export const role = (name: string) => `northstar.ledger:role.${name}`;

export const CUSTOMER = entity('client');
export const DEPOSIT = entity('deposit');
export const deposit = (local: string) => field(`deposit_${local}`);
export const DEPOSIT_CLIENT = relation('deposit_client');
export const TRANSFER = entity('cost_transfer');
export const TRANSFER_LINES = entity('cost_transfer_lines');
export const transfer = (local: string) => field(`cost_transfer_${local}`);
export const transferLine = (local: string) =>
  field(`cost_transfer_lines_${local}`);
export const TRANSFER_LINES_PARENT = relation('cost_transfer_lines_parent');

const money = {
  type: 'money',
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};

export const basePatches = [
  {
    kind: 'addRecordType',
    label: 'Client',
    companyOwnership: 'tenantShared',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addRecordType',
    label: 'Deposit',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Received on', type: 'date', required: true },
      { label: 'Amount', ...money, required: true },
      { label: 'Kept', ...money, required: true },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: DEPOSIT,
    initial: 'Held',
    states: [{ label: 'Held' }, { label: 'Forfeited' }, { label: 'Returned' }],
    transitions: [
      { label: 'Forfeit', from: 'Held', to: 'Forfeited' },
      { label: 'Return', from: 'Held', to: 'Returned' },
      { label: 'Restore', from: 'Forfeited', to: 'Held' },
    ],
  },
  {
    kind: 'addLink',
    entity: DEPOSIT,
    label: 'Client',
    target: CUSTOMER,
    required: true,
  },
  {
    kind: 'addRecordType',
    label: 'Cost transfer',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Transfer date', type: 'date', required: true },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: TRANSFER,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Approved' }, { label: 'Cancelled' }],
    transitions: [
      { label: 'Approve', from: 'Draft', to: 'Approved' },
      { label: 'Cancel', from: 'Approved', to: 'Cancelled' },
    ],
  },
  {
    kind: 'addLineTable',
    entity: TRANSFER,
    label: 'Lines',
    fields: [
      { label: 'Note', type: 'text' },
      { label: 'Amount', ...money, required: true },
    ],
  },
];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Authored = Record<string, any>;

export function postingRuleCustomized(extra: readonly unknown[] = []): {
  authored: Authored;
  bindings: readonly unknown[];
} {
  const base = JSON.parse(
    readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
  ) as Record<string, unknown>;
  const result = customization.applyCustomizationPatches(
    base,
    [...basePatches, ...extra].map((patch) =>
      customization.CustomizationPatchSchema.parse(patch),
    ),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return {
    authored: result.authored as Authored,
    bindings: result.permissionBindings,
  };
}

/** The forfeiture rule as the owner (or the drafter) states it in Customize. */
export const forfeitMember = {
  kind: 'addPostingRule',
  schemaVersion: 'v6',
  entity: DEPOSIT,
  postedStates: [state('deposit_forfeited')],
  dateField: deposit('received_on'),
  currencyField: deposit('currency'),
  partyRelation: DEPOSIT_CLIENT,
  legs: [
    {
      legId: 'kept_from_deposit',
      side: 'debit',
      roleId: role('customer_deposits'),
      scope: 'header',
      amount: { kind: 'field', fieldId: deposit('kept') },
      openItem: true,
    },
    {
      legId: 'forfeit_income',
      side: 'credit',
      roleId: role('other_income'),
      scope: 'header',
      amount: { kind: 'field', fieldId: deposit('kept') },
    },
  ],
} as const;

/** The cost transfer: each line to expense, their sum out of prepaid expense. */
export const transferMember = {
  kind: 'addPostingRule',
  schemaVersion: 'v6',
  entity: TRANSFER,
  lineRelation: TRANSFER_LINES_PARENT,
  postedStates: [state('cost_transfer_approved')],
  dateField: transfer('transfer_date'),
  currencyField: transfer('currency'),
  legs: [
    {
      legId: 'to_expense',
      side: 'debit',
      roleId: role('expense'),
      scope: 'line',
      amount: { kind: 'field', fieldId: transferLine('amount') },
    },
    {
      legId: 'out_of_prepaid',
      side: 'credit',
      roleId: role('prepaid_expense'),
      scope: 'header',
      amount: { kind: 'lineSum', fieldId: transferLine('amount') },
    },
  ],
} as const;
