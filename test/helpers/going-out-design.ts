/**
 * GOING-OUT-1: a job that books a tent, whose company lets it go only when it
 * is paid, and an extra that goes when half of it is. The rules are the changes
 * Customize's own form sends. Jobs, tents and extras are words of these tests
 * only (rule 17). It starts nothing, so a unit test can read it.
 */
import assert from 'node:assert/strict';

import { guardMoveTargets } from '../../packages/customization/src/guard-move.js';
import { billsPaidSubmission } from '../../apps/web/src/bills-paid-form.js';
import { EXTRA, HIRE_STEPS, JOB } from './money-asks-design.js';
import { entity, field, relation } from './proof-names.js';
import { set, type Step } from './three-in-one-setup.js';

export const UNPAID = field(`${JOB}_why_unpaid`);

/** The rule as the form posts it for the action of that name. */
export const paidRule = (
  type: string,
  action: string,
  chosen: {
    readonly share?: string;
    readonly atOut?: boolean;
    readonly through?: string;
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
        states: ['Draft', 'Ready', 'Let go', 'Closed'].map((label) => ({
          label,
        })),
        transitions: [
          { label: 'Make ready', from: 'Draft', to: 'Ready' },
          { label: 'Take back', from: 'Ready', to: 'Draft' },
          { label: 'Let go unpaid', from: 'Draft', to: 'Let go' },
          { label: 'Ask again', from: 'Let go', to: 'Draft' },
          { label: 'Close', from: 'Ready', to: 'Closed' },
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
  paidRule(JOB, 'Make ready', { through: 'Let go unpaid' }),
  paidRule(EXTRA, 'Go', { share: '50' }),
  TAKES_ALONG,
];
