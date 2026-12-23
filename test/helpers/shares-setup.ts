/**
 * EVERY-LINKED-1: the company of THREE-IN-ONE-1 whose owner also agrees
 * projects in phases. A phase is a line with an agreed amount, a deposit and
 * the percent it is billed up to; tasks link to the project, checks are lines
 * of it. All of it is design data, drafted as the Builder's forms draft it.
 */
import assert from 'node:assert/strict';

import {
  draftLineBilling,
  lineBillingKey,
  lineBillingTargets,
} from '../../packages/customization/src/index.js';
import {
  composeCompany,
  entity,
  field,
  link,
  recordType,
  relation,
  set,
  STEPS,
  TYPES,
  type Step,
} from './three-in-one-setup.js';

export const PROJECT = 'custom_projects';
export const PHASE = `${PROJECT}_lines`;
export const BUTTON = 'Bill phases';
const stored = { kind: 'stored', fieldLabel: 'Currency' };

export const projectsStep: Step = {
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
          { label: 'Bill up to percent', type: 'decimal', scale: 4 },
          { label: 'Deposit', type: 'money', currency: stored },
        ],
      },
    ]),
};
/** What Customize lists for billing the phases, in shares or whole. */
export const shareOffers = (authored: Record<string, unknown>) =>
  lineBillingTargets(authored).filter(
    (t) => t.source === entity(PROJECT) && t.document === entity(TYPES.invoice),
  );
export const billStep: Step = {
  name: 'Projects bill their phases in shares',
  draft: (authored) => {
    const offers = shareOffers(authored).filter(
      (t) =>
        t.amount === field(`${PHASE}_agreed`) &&
        t.share?.deposit === field(`${PHASE}_deposit`),
    );
    assert.equal(offers.length, 1, JSON.stringify(shareOffers(authored)));
    return draftLineBilling(offers, lineBillingKey(offers[0]!), BUTTON).member;
  },
};
export const SHARE_STEPS: readonly Step[] = [projectsStep, billStep];
export const composeShares = (steps: readonly Step[] = SHARE_STEPS) =>
  composeCompany([...STEPS, ...steps]);
export { entity, field, relation, TYPES };
