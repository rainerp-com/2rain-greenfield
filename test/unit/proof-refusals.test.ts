/**
 * PROOF-1: scenarios that no change of Customize sets up, each with the words
 * it is refused in. The cure turns the test over.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  bookingClassTargets,
  draftBookingClass,
} from '../../packages/customization/src/booking-class.js';
import {
  hireSteps,
  hireType,
  PLANS,
  planned,
  standardPlan,
} from '../helpers/proof-hire-price-plans.js';
import { entity } from '../helpers/proof-names.js';
import {
  recordType,
  tryStepsOn,
  type Step,
} from '../helpers/three-in-one-setup.js';

const base = () =>
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Row;
type Row = Record<string, unknown>;
/** Why the last step is refused, after the others went through. */
function refusal(steps: readonly Step[], last: Step) {
  const { failed } = tryStepsOn(base(), [...steps, last]);
  assert.deepEqual(
    failed.map(({ name }) => name),
    [last.name],
    JSON.stringify(failed),
  );
  return failed[0]!.why;
}
const HIRES = hireSteps([hireType('Hires')]);

test('S5, S7: a hire takes one time price, so no second rhythm and no price for each kind', () => {
  const [plan, bound] = hireSteps([
    hireType('Hires', {
      rule: 'Second rate',
      plan: standardPlan('Second rate', PLANS.parts),
    }),
  ]).slice(-2);
  assert.match(
    refusal([...HIRES, plan!], bound!),
    /a second time charge would bill the same days twice\. Put both rates in one plan\./u,
  );
});

test('S37: rent billed ahead may be given back since CREDIT-AHEAD-1, whose own tests hold the amounts; the plan alone only asks for its source', () => {
  const [rent] = PLANS.shares.components;
  const steps = hireSteps([
    planned('Ahead hires', {
      schedule: { kind: 'fixedDays', days: 28 },
      components: [
        { ...rent, timing: { when: 'advance', earlyEnd: 'prorateAndRefund' } },
      ],
    }),
  ]);
  const at = steps.findIndex(({ name }) => name === 'Ahead hires: plan');
  assert.match(
    refusal(steps.slice(0, at), steps[at]!),
    /\{"issues":\["ratePlan: Advance billing requires an interval or service-use source"\],"status":"invalid"\}/u,
  );
});

test('S17: a kind of pump is not booked while pumps are booked by name', () => {
  const kinds: Step = {
    name: 'Kinds',
    draft: () =>
      recordType('Kinds', [{ label: 'Name', type: 'text', required: true }]),
  };
  const kindIsPump: Step = {
    name: 'pumps booked by kind',
    draft: (authored) =>
      draftBookingClass(bookingClassTargets(authored as never), {
        kind: 'declareBookingClass',
        bookingClass: {
          action: 'declare',
          resource: { entityId: entity('custom_pumps') },
          member: { entityId: entity('custom_kinds') },
        },
      }),
  };
  assert.match(
    refusal([...HIRES, kinds], kindIsPump),
    /Pumps is booked by named record; a type is booked either by class or by named record, not both\./u,
  );
});
