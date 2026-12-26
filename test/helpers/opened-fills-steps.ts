/**
 * OPENED-FILLS-1: the hires of `proof-hire-stock-steps.ts`, where Confirm also
 * opens a check, and a hire that starts with a yes/no of its customer. Test
 * words only: no runtime code knows them.
 */
import { CHECK, CHECK_STEPS, HIRE } from './proof-hire-stock-steps.js';
import { entity, field, relation } from './proof-names.js';
import { opening } from './returned-unit-setup.js';
import { set, type Step } from './three-in-one-setup.js';

const cash = (on: string) => ({
  kind: 'addField',
  entity: entity(on),
  field: { label: 'Pays cash', type: 'yesNo' },
});
export const CONFIRM_OPENS: Step = opening({
  from: HIRE,
  action: /^Confirm/u,
  opens: CHECK,
  copies: { Name: 'Name' },
});
export const OPENED_FILLS_STEPS: readonly Step[] = [
  ...CHECK_STEPS,
  { name: 'Pays cash', draft: () => set([cash('party'), cash(HIRE)]) },
  {
    name: 'A hire starts as its customer pays',
    draft: () => ({
      kind: 'declareStartingValue',
      entity: entity(HIRE),
      fieldId: field(`${HIRE}_pays_cash`),
      from: `${relation(`${HIRE}_customer`)} ${field('custom_party_pays_cash')}`,
    }),
  },
  CONFIRM_OPENS,
];
