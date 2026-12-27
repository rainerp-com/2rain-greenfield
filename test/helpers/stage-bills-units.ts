/**
 * STAGE-BILLS-1: an order with a line for each unit, billed by its days, and a
 * list of extras beside them on which one line is the agreed total. No stages,
 * so that the total may be agreed after rent was drafted.
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/index.js';
import { entity, field, N } from './proof-names.js';
import { INVOICE, OPEN_STEPS, ORDER } from './several-units-steps.js';
import { rulesOf } from './stage-bills-steps.js';
import type { Step } from './three-in-one-setup.js';

export const EXTRA = `${ORDER}_extras`;
export const TOTAL = `${N}option.${EXTRA}_kind_agreed_total`;
export const BILL_EXTRAS = `${ORDER}_order_invoice_generate`;
export const UNITS_TOTAL_STEPS: readonly Step[] = [
  ...OPEN_STEPS,
  {
    name: 'What is agreed beside the units',
    draft: () => ({
      kind: 'addLineTable',
      entity: entity(ORDER),
      label: 'Extras',
      fields: [
        { label: 'What', type: 'text', required: true },
        {
          label: 'Kind',
          type: 'choice',
          options: ['Ordinary', 'Agreed total'],
        },
        {
          label: 'Charge',
          type: 'money',
          currency: { kind: 'stored', fieldLabel: 'Currency' },
          required: true,
        },
      ],
    }),
  },
  {
    name: 'Extras are billed onto the order invoice',
    draft: (authored) => {
      const offers = lineBillingTargets(authored).filter(
        (one) =>
          one.source === entity(ORDER) &&
          one.document === entity(INVOICE) &&
          one.amount === field(`${EXTRA}_charge`),
      );
      assert.ok(offers.length, 'no way to bill an extra');
      return draftLineBilling(offers, lineBillingKey(offers[0]!), 'Bill extras')
        .member;
    },
  },
  rulesOf('Bill extras', {
    marks: { fieldId: field(`${EXTRA}_kind`), agreed: [TOTAL] },
  }),
];
