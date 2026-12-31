/**
 * OUTSIDE-1-A7: a job that is made ready only when 500.00 is paid, and settled
 * only when what it asks is paid; a plonk that nothing bills; visits that are
 * billed together, several on one bill. The rules are the changes Customize's
 * own form sends. All of these are words of the tests only.
 */
import assert from 'node:assert/strict';

import {
  billsPaidSubmission,
  HELD_TICK,
} from '../../apps/web/src/bills-paid-form.js';
import {
  collectTargets,
  draftCollect,
} from '../../packages/customization/src/collect-draft.js';
import { guardMoveTargets } from '../../packages/customization/src/guard-move.js';
import { STAGES, UNPAID } from './going-out-design.js';
import { BILL, HELD, HIRE_STEPS, held, JOB } from './money-asks-design.js';
import { entity, field, N, relation } from './proof-names.js';
import { link, recordType, set, type Step } from './three-in-one-setup.js';

export const PLONK = 'custom_plonks';
export const VISIT = 'custom_visits';
export const FEES = 'custom_fees_held';
export const ASKED = field(`${JOB}_asked`);

/** The rule as the form posts it for the action of that name. */
export const amountRule = (
  type: string,
  action: string,
  chosen: {
    readonly paidAmount?: string;
    readonly paidCurrency?: string;
    readonly paidField?: string;
    readonly atOut?: true;
    readonly through?: string;
    readonly held?: readonly string[];
  },
): Step => ({
  name: `${action} on ${type} waits for so much`,
  draft: (authored) => {
    const offer = guardMoveTargets(authored as never).find(
      (one) => one.entityId === entity(type),
    );
    const id = (label?: string) =>
      offer?.moves.find((move) => move.label === label)?.operationId ?? '';
    assert.ok(offer && id(action), `${action} on ${type} is not offered`);
    const requires = billsPaidSubmission(offer, {
      requires: 'billsPaid',
      share: '',
      paidAmount: chosen.paidAmount ?? '',
      paidCurrency: chosen.paidCurrency ?? '',
      paidField: chosen.paidField ?? '',
      ...(chosen.atOut ? { atOut: 'yes' } : {}),
      letThrough: id(chosen.through),
      reason: UNPAID,
      ...Object.fromEntries(
        (chosen.held ?? []).map((kind) => [HELD_TICK + entity(kind), 'yes']),
      ),
    });
    assert.ok(requires, 'the form offers no such rule');
    return { kind: 'guardMove', entity: entity(type), action, requires };
  },
});

const named = { label: 'Name', type: 'text', required: true };
const currency = { label: 'Currency', type: 'currency', required: true };
const TYPES_OF_THESE: Step = {
  name: 'What a job asks, plonks, and visits',
  draft: () =>
    set([
      {
        kind: 'addField',
        entity: entity(JOB),
        field: {
          label: 'Asked',
          type: 'money',
          currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
      },
      recordType('Plonks', [named, currency]),
      link(entity(PLONK), 'Customer', entity('party'), false),
      {
        kind: 'declareLifecycle',
        entity: entity(PLONK),
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Sure' }],
        transitions: [{ label: 'Make sure', from: 'Draft', to: 'Sure' }],
      },
      recordType('Visits', [
        named,
        currency,
        { label: 'Day', type: 'date' },
        { label: 'Hours', type: 'decimal', scale: 2 },
        {
          label: 'Rate',
          type: 'money',
          currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
      ]),
      link(entity(VISIT), 'Customer', entity('party')),
      {
        kind: 'declareLifecycle',
        entity: entity(VISIT),
        initial: 'Planned',
        states: [{ label: 'Planned' }, { label: 'Done' }, { label: 'Closed' }],
        transitions: [
          { label: 'Finish', from: 'Planned', to: 'Done' },
          { label: 'Close', from: 'Done', to: 'Closed' },
        ],
      },
      ...['From', 'To'].map((label) => ({
        kind: 'addField',
        entity: entity(BILL),
        field: { label: `Period ${label.toLowerCase()}`, type: 'date' },
      })),
    ]),
};
/** `taxCode`: the text of a visit that says the tax code of its line. */
export const together = (taxCode?: string): Step => ({
  name: 'One bill collects the visits of a customer',
  draft: (authored) =>
    draftCollect(collectTargets(authored as never), 'Collect visits', {
      invoice: entity(BILL),
      period: {
        from: field(`${BILL}_period_from`),
        to: field(`${BILL}_period_to`),
      },
      sources: [
        {
          entity: entity(VISIT),
          counterparty: relation(`${VISIT}_customer`),
          currency: { fieldId: field(`${VISIT}_currency`) },
          states: ['done', 'closed'].map((one) => `${N}state.${VISIT}_${one}`),
          earned: field(`${VISIT}_day`),
          quantity: { fieldId: field(`${VISIT}_hours`) },
          price: { fieldId: field(`${VISIT}_rate`) },
          ...(taxCode && { taxCode: { fieldId: taxCode } }),
        },
      ],
    } as never),
});

/** Without the rules, so a unit test can say its own. */
export const BEFORE_TOGETHER: readonly Step[] = [
  ...HIRE_STEPS,
  STAGES,
  TYPES_OF_THESE,
  held('Fees held', 'F', PLONK),
];
export const AMOUNT_BASE: readonly Step[] = [...BEFORE_TOGETHER, together()];
export const AMOUNT_STEPS: readonly Step[] = [
  ...AMOUNT_BASE,
  amountRule(JOB, 'Make ready', {
    paidAmount: '500',
    paidCurrency: 'cad',
    atOut: true,
    through: 'Let go unpaid',
    held: [HELD],
  }),
  amountRule(JOB, 'Settle', { paidField: ASKED, held: [HELD] }),
  amountRule(PLONK, 'Make sure', {
    paidAmount: '100.00',
    paidCurrency: 'CAD',
    held: [FEES],
  }),
  amountRule(VISIT, 'Close', { paidAmount: '100.00', paidCurrency: 'CAD' }),
];
