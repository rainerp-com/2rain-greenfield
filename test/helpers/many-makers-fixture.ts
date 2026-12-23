/**
 * MANY-MAKERS-1 test fixture: a work order with a second table of costs
 * beside its Lines, both billed onto one invoice type by two buttons. Test
 * cases only (rule 17).
 */
import { DOCGEN_BILL } from './docgen-fixture.js';

const NS = 'northstar.app:';
const b = DOCGEN_BILL;
const f = b.field;

export const COSTS = {
  table: `${NS}entity.custom_work_order_costs`,
  parent: `${NS}relation.custom_work_order_costs_parent`,
  operation: `${NS}operation.custom_work_order_invoice_from_work_order_costs_generate`,
  press: 'custom_work_order_invoice_from_work_order_costs_generate',
} as const;

/** The work order's second table: what was spent on it, each with an amount. */
export const costsTable = () => ({
  kind: 'addLineTable',
  entity: b.order,
  label: 'Costs',
  fields: [
    { label: 'What', type: 'text' },
    {
      label: 'Amount',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
  ],
});

/** "Bill costs": the second button, onto the same type of invoice. */
export const billCosts = (
  overrides: Record<string, unknown> = {},
  lines: Record<string, unknown> = {},
): Record<string, unknown> => ({
  kind: 'declareDocumentGeneration',
  schemaVersion: 'v6',
  label: 'Bill costs',
  source: b.order,
  target: {
    kind: 'bill',
    document: b.invoice,
    counterparty: b.orderClient,
    currency: { fieldId: f('work_order_currency') },
    lines: {
      kind: 'relation',
      relation: COSTS.parent,
      amount: f('work_order_costs_amount'),
      role: { roleId: 'northstar.ledger:role.revenue' },
      taxCode: { code: 'TEST-GST' },
      copy: [{ from: f('work_order_costs_what'), to: f('invoice_lines_item') }],
      lock: 'notIssued',
      ...lines,
    },
    earned: { kind: 'pressDay' },
  },
  ...overrides,
});
