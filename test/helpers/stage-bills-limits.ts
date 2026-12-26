/**
 * STAGE-BILLS-1: the repair shop of `stage-bills-steps.ts` with the rules that
 * read what a job is worth: a credit limit of its customer, and an action that
 * waits until everything taken is billed. And the same shop with sales tax.
 */
import assert from 'node:assert/strict';

import { documentTaxLineMakers } from '../../packages/customization/src/apply/document-tax.js';
import { BILL, CREDIT, JOB } from './proof-jobs.js';
import { entity, field, relation } from './proof-names.js';
import { COST } from './proof2-repair-stock-steps.js';
import { SHOP, SHOP_BEFORE } from './stage-bills-steps.js';
import { set, type Step } from './three-in-one-setup.js';

const waits = (action: string, requires: object): Step => ({
  name: `${action} waits`,
  draft: () => ({
    kind: 'guardMove',
    entity: entity(JOB),
    action,
    requires,
  }),
});
const LIMIT = waits('Open', {
  kind: 'creditLimit',
  customer: relation(`${JOB}_customer`),
  limit: field('party_credit_limit'),
  amount: {
    field: field(`${COST}_sold_at`),
    lines: relation(`${COST}_parent`),
  },
  agreed: ['Open', 'Completed'],
});
export const LIMIT_STEPS: readonly Step[] = [
  ...SHOP,
  {
    name: 'A completed job is filed',
    draft: () => ({
      kind: 'extendLifecycle',
      entity: entity(JOB),
      states: [{ label: 'Filed', role: 'success' }],
      transitions: [{ label: 'File', from: 'Completed', to: 'Filed' }],
    }),
  },
  waits('File', { kind: 'partsBilled' }),
  LIMIT,
];
/** The shop before this packet, with the same limit. */
export const LIMIT_BEFORE: readonly Step[] = [...SHOP_BEFORE, LIMIT];
export const TAX_STEPS: readonly Step[] = [
  ...SHOP,
  {
    name: 'Sales tax on job invoices and credit notes',
    draft: (authored) => {
      const makers = documentTaxLineMakers(authored, entity(BILL));
      const costs = makers.find(({ label }) => /Bill costs/u.test(label));
      assert.ok(costs, makers.map(({ label }) => label).join(' | '));
      return set([
        {
          kind: 'declareDocumentTax',
          schemaVersion: 'v6',
          entity: entity(BILL),
          lineCodes: [{ maker: costs.maker, code: 'ZERO' }],
        },
        {
          kind: 'declareDocumentTax',
          schemaVersion: 'v6',
          entity: entity(CREDIT),
        },
      ]);
    },
  },
];
