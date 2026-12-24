/**
 * CREDIT-LIMIT-2: projects agreed in phases and billed in shares, for a
 * customer type and a limit of the company's own, with a second action into
 * the agreed stage. Projects are a test case only (rule 17).
 */
import {
  CLIENT,
  NS,
  PARENT,
  PROJECT,
  shares,
  types,
} from './billed-shares-fixture.js';
import { DOCGEN_BILL } from './docgen-fixture.js';

const f = DOCGEN_BILL.field;
export const LINE = f('client_credit_line');
export const WHY = f('project_why');

/** Everything but the rule. */
export const creditProjects = [
  types(),
  shares(),
  {
    kind: 'addField',
    entity: `${NS}entity.custom_client`,
    field: {
      label: 'Credit line',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
    },
  },
  {
    kind: 'addField',
    entity: PROJECT,
    field: { label: 'Why', type: 'text' },
  },
  {
    kind: 'extendLifecycle',
    entity: PROJECT,
    states: [{ label: 'Agreed' }, { label: 'Cancelled' }],
    transitions: [
      { label: 'Agree', from: 'Open', to: 'Agreed' },
      { label: 'Agree over the limit', from: 'Open', to: 'Agreed' },
      { label: 'Back', from: 'Agreed', to: 'Open' },
      { label: 'Cancel', from: 'Agreed', to: 'Cancelled', cancels: true },
    ],
    editableIn: ['Agreed'],
  },
];
export const projectRule = (more: object = {}) => ({
  kind: 'guardMove',
  entity: PROJECT,
  action: 'Agree',
  requires: {
    kind: 'creditLimit',
    customer: CLIENT,
    limit: LINE,
    amount: { field: f('project_lines_agreed'), lines: PARENT },
    agreed: ['Agreed'],
    letThrough: { action: 'Agree over the limit', reason: WHY },
    ...more,
  },
});
