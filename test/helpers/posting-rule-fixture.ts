/**
 * POSTING-RULES-1: two owner-built document shapes no posting engine covers,
 * built only with Customize patches over the composed application.
 *
 * - A deposit that can be forfeited: its "Forfeit" step posts Dr other
 *   current liability (deposits held) / Cr other income for the kept amount;
 *   its "Restore" step posts the exact mirror.
 * - An internal cost transfer with lines: its "Approve" step moves each line's
 *   amount to expense and credits their sum out of prepaid expense; its
 *   "Cancel" step posts the exact mirror.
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
export const step = (local: string) => `${NS}:transition.custom_${local}`;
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
      // A step back that is not the rule's reverse step: taking "Forfeit"
      // again replays (same content) or refuses (changed content).
      { label: 'Recheck', from: 'Forfeited', to: 'Held' },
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
  postStep: step('deposit_forfeit'),
  reverseStep: step('deposit_restore'),
  dateField: deposit('received_on'),
  currencyField: deposit('currency'),
  legs: [
    {
      legId: 'kept_from_deposit',
      side: 'debit',
      roleId: role('other_current_liability'),
      scope: 'header',
      amount: { kind: 'field', fieldId: deposit('kept') },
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

/**
 * Third review R1 (a): a ruled type whose lines carry a progress measure. An
 * Order's lines are counted by a Usage's lines (Issue / Void), so every edit
 * and archive of an Order line, and the archive of an Order, is a progress
 * source write the press defers until after the receipt. The Order's rule
 * posts each line to expense and their sum out of prepaid on Approve.
 */
export const ORDER = entity('order');
export const ORDER_LINES = entity('order_lines');
export const orderField = (local: string) => field(`order_${local}`);
export const orderLine = (local: string) => field(`order_lines_${local}`);
export const ORDER_LINES_PARENT = relation('order_lines_parent');
export const USAGE_LINES_PARENT = relation('usage_lines_parent');
export const USAGE_LINES_ORDER_LINE = relation('usage_lines_order_line');
export const usageLine = (local: string) => field(`usage_lines_${local}`);

export const progressPatches = [
  {
    kind: 'addRecordType',
    label: 'Order',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Order date', type: 'date', required: true },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: ORDER,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Approved' }, { label: 'Closed' }],
    transitions: [
      { label: 'Approve', from: 'Draft', to: 'Approved' },
      { label: 'Close', from: 'Approved', to: 'Closed' },
    ],
  },
  {
    kind: 'addLineTable',
    entity: ORDER,
    label: 'Lines',
    fields: [
      { label: 'Amount', ...money, required: true },
      {
        label: 'Ordered',
        type: 'exactDecimal',
        precision: 29,
        scale: 9,
        required: true,
      },
      { label: 'Unit', type: 'text', required: true },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Usage',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLineTable',
    entity: entity('usage'),
    label: 'Lines',
    fields: [
      {
        label: 'Used',
        type: 'exactDecimal',
        precision: 29,
        scale: 9,
        required: true,
      },
      { label: 'Unit', type: 'text', required: true },
    ],
  },
  {
    kind: 'addLink',
    entity: entity('usage_lines'),
    label: 'Order line',
    target: ORDER_LINES,
    required: true,
  },
  {
    kind: 'declareLifecycle',
    entity: entity('usage'),
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Issued' }],
    transitions: [
      { label: 'Issue', from: 'Draft', to: 'Issued' },
      { label: 'Void', from: 'Issued', to: 'Draft' },
    ],
    progress: {
      sourceLink: USAGE_LINES_ORDER_LINE,
      quantity: usageLine('used'),
      unit: usageLine('unit'),
      apply: 'Issue',
      undo: 'Void',
      cap: {
        kind: 'stored',
        quantity: orderLine('ordered'),
        unit: orderLine('unit'),
      },
    },
  },
];

export const orderMember = {
  kind: 'addPostingRule',
  schemaVersion: 'v6',
  entity: ORDER,
  lineRelation: ORDER_LINES_PARENT,
  postStep: step('order_approve'),
  reverseStep: step('order_close'),
  dateField: orderField('order_date'),
  currencyField: orderField('currency'),
  legs: [
    {
      legId: 'to_expense',
      side: 'debit',
      roleId: role('expense'),
      scope: 'line',
      amount: { kind: 'field', fieldId: orderLine('amount') },
    },
    {
      legId: 'out_of_prepaid',
      side: 'credit',
      roleId: role('prepaid_expense'),
      scope: 'header',
      amount: { kind: 'lineSum', fieldId: orderLine('amount') },
    },
  ],
} as const;

/** The cost transfer: each line to expense, their sum out of prepaid expense. */
export const transferMember = {
  kind: 'addPostingRule',
  schemaVersion: 'v6',
  entity: TRANSFER,
  lineRelation: TRANSFER_LINES_PARENT,
  postStep: step('cost_transfer_approve'),
  reverseStep: step('cost_transfer_cancel'),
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

/**
 * POSTING-RULES-2 (batch-246 review H1): a company-owned Handoff linked to
 * its Deposit; completing a Handoff also does one move on that Deposit (a
 * linked move step). The step on Forfeit, Restore or Recheck would move a
 * ruled Deposit without the posting kernel and is refused at compile; on
 * Return (Held to Returned) it never touches the posted state and is admitted.
 */
export const HANDOFF = entity('handoff');
export const HANDOFF_DEPOSIT = relation('handoff_deposit');
export const depositAction = (local: string) =>
  `${NS}:operation.custom_deposit_action_${local}`;

export const handoffPatches = [
  {
    kind: 'addRecordType',
    label: 'Handoff',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLink',
    entity: HANDOFF,
    label: 'Deposit',
    target: DEPOSIT,
    required: true,
  },
  {
    kind: 'declareLifecycle',
    entity: HANDOFF,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Done' }],
    transitions: [{ label: 'Complete', from: 'Open', to: 'Done' }],
  },
];

/** The linked step: completing a Handoff also does `move` on its Deposit. */
export const handoffStep = (move: string) => ({
  kind: 'addLinkedStep',
  entity: HANDOFF,
  action: 'Complete',
  link: HANDOFF_DEPOSIT,
  operation: depositAction(move),
});
