/**
 * EVERY-LINKED-1: a company with books, whose customer bills are paid and
 * credited, that also agrees projects in phases with a deposit for each. All
 * of it is design data, drafted as the Builder's forms draft it.
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  lineBillingKey,
  shareBillingTargets,
} from '../../packages/customization/src/index.js';
import { billInitialWith } from './staff-credit-lines.js';
import { BILL } from './staff-held-money.js';
import {
  entity,
  field,
  link,
  recordType,
  set,
  type Step,
} from './three-in-one-setup.js';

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
const billing: Step = {
  name: 'Projects bill their phases in shares',
  draft: (authored) => {
    const all = shareBillingTargets(authored);
    const offers = all.filter(
      (t) =>
        t.source === entity(PROJECT) &&
        t.document === entity(BILL) &&
        t.amount === field(`${PHASE}_agreed`) &&
        t.share?.deposit === field(`${PHASE}_deposit`),
    );
    assert.equal(offers.length, 1, 'no offer to bill the phases in shares');
    return draftLineBilling(offers, lineBillingKey(offers[0]!), 'Bill phases')
      .member;
  },
};
/** Its design: the customer bill, the payment and the credit of bill lines. */
export const sharesInitial = (more: readonly Step[] = []) =>
  billInitialWith(
    { after: [projects, billing, ...more] },
    'payment',
    'lineCredit',
  );
