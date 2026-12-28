/**
 * GOING-OUT-1: a job that books a tent, whose company lets it go only when it
 * is paid, and an extra that goes when half of it is. The rules are the changes
 * Customize's own form sends. Jobs, tents and extras are words of these tests
 * only (rule 17). It starts nothing, so a unit test can read it.
 */
import assert from 'node:assert/strict';

import { guardMoveTargets } from '../../packages/customization/src/guard-move.js';
import {
  draftSlotExchange,
  slotExchangeTargets,
} from '../../packages/customization/src/booking-slot-exchange.js';
import { billsPaidSubmission } from '../../apps/web/src/bills-paid-form.js';
import { EXTRA, HELD, HIRE_STEPS, JOB } from './money-asks-design.js';
import { entity, field, relation } from './proof-names.js';
import { set, type Step } from './three-in-one-setup.js';

type Row = Record<string, unknown>;
export const UNPAID = field(`${JOB}_why_unpaid`);

/** The rule as the form posts it for the action of that name. */
export const paidRule = (
  type: string,
  action: string,
  chosen: {
    readonly share?: string;
    readonly atOut?: boolean;
    readonly through?: string;
    /** The kinds of held money that are ticked; else none is. */
    readonly held?: readonly string[];
  } = {},
): Step => ({
  name: `${action} on ${type} waits for the money`,
  draft: (authored) => {
    const offer = guardMoveTargets(authored as never).find(
      (one) => one.entityId === entity(type),
    );
    const id = (label?: string) =>
      offer?.moves.find((move) => move.label === label)?.operationId ?? '';
    assert.ok(offer && id(action), `${action} on ${type} is not offered`);
    const requires = billsPaidSubmission(offer, {
      requires: 'billsPaid',
      share: chosen.share ?? '',
      ...(chosen.atOut === false ? {} : { atOut: 'yes' }),
      letThrough: id(chosen.through),
      reason: UNPAID,
      ...Object.fromEntries(
        (offer.billsPaid?.held ?? []).flatMap((one, index) =>
          chosen.held?.includes(one.entityId)
            ? [[`held${String(index)}`, 'yes']]
            : [],
        ),
      ),
    });
    assert.ok(requires, 'the form offers no such rule');
    return { kind: 'guardMove', entity: entity(type), action, requires };
  },
});

export const STAGES: Step = {
  name: 'The stages of a job and of an extra',
  draft: () =>
    set([
      {
        kind: 'addField',
        entity: entity(JOB),
        field: { label: 'Why unpaid', type: 'text' },
      },
      {
        kind: 'declareLifecycle',
        entity: entity(JOB),
        initial: 'Draft',
        states: [
          'Draft',
          'Ready',
          'Let go',
          'Closed',
          'On site',
          'Settled',
        ].map((label) => ({ label })),
        transitions: [
          { label: 'Make ready', from: 'Draft', to: 'Ready' },
          { label: 'Take back', from: 'Ready', to: 'Draft' },
          { label: 'Let go unpaid', from: 'Draft', to: 'Let go' },
          { label: 'Ask again', from: 'Let go', to: 'Draft' },
          { label: 'Close', from: 'Ready', to: 'Closed' },
          { label: 'Go on site', from: 'Ready', to: 'On site' },
          { label: 'Send unpaid', from: 'Draft', to: 'On site' },
          { label: 'Settle', from: 'Draft', to: 'Settled' },
        ],
      },
      {
        kind: 'declareLifecycle',
        entity: entity(EXTRA),
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Going' }, { label: 'Along' }],
        transitions: [
          { label: 'Go', from: 'Draft', to: 'Going' },
          { label: 'Back', from: 'Going', to: 'Draft' },
          { label: 'Take along', from: 'Draft', to: 'Along' },
        ],
      },
    ]),
};

/** An extra that leaves takes the tent of its job along. */
const TAKES_ALONG: Step = {
  name: 'An extra takes the tent of its job along',
  draft: (authored) => {
    const out = (authored.operations as Record<string, unknown>[]).find(
      (one) => {
        const booking = one.booking as Record<string, unknown> | undefined;
        return (
          booking?.operation === 'start' && booking.ownerEntity === entity(JOB)
        );
      },
    );
    assert.ok(out, 'no hand-over of a tent');
    return {
      kind: 'addLinkedStep',
      entity: entity(EXTRA),
      action: 'Take along',
      link: relation(`${EXTRA}_job`),
      operation: out.operationId,
    };
  },
};

export const GOING_STEPS: readonly Step[] = [
  ...HIRE_STEPS,
  STAGES,
  paidRule(JOB, 'Make ready', {
    through: 'Let go unpaid',
    held: [entity(HELD)],
  }),
  // The deposit held for a job is not ticked here.
  paidRule(JOB, 'Settle', { atOut: false }),
  {
    name: 'The tent of a job can be exchanged',
    draft: (authored) => {
      const offers = slotExchangeTargets(authored);
      return draftSlotExchange(offers, {
        action: 'allowExchange',
        slotId: offers.find((one) => one.slotId.includes(JOB))!.slotId,
      });
    },
  },
  paidRule(EXTRA, 'Go', { share: '50' }),
  TAKES_ALONG,
];

/**
 * An action that lets one go into a stage to which an everyday action leads
 * too. Customize refuses that in words, whichever comes last, so a design says
 * it here by hand: what is asked at the hand-over has to hold without the form.
 */
export const alsoLetsGo =
  (type: string, action: string) =>
  (authored: Row): void => {
    const move = (authored.stateMachines as Row[])
      .filter((one) => (one.entity as Row).targetId === entity(type))
      .flatMap((one) => one.transitions as Row[])
      .find((one) => one.label === action);
    assert.ok(move, `${action} on ${type}`);
    move.conditions = [
      ...((move.conditions ?? []) as Row[]),
      { kind: 'billsPaid', otherwise: 'warn' },
    ];
  };
