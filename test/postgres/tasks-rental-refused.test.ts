// postgres-suite: postgres-730 (estimate 170 s)
/**
 * TASKS-RENTAL: what the set-up of the rental company meets on its way, each
 * with today's own words. “TODAY WRONG” and “TODAY MISSING” turn over when it
 * is cured. The record is `docs/execution/packets/TASKS-RENTAL.md`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  draftPriceRule,
  parseCustomizationPatch,
  pricePlan,
  staffRoleChoices,
} from '../../packages/customization/src/index.js';
import {
  ZONE,
  entity,
  field,
  relation,
  type Json,
} from '../helpers/proof-names.js';
import { withProofWorld } from '../helpers/proof-world.js';
import {
  DESK_ROLE,
  HIRE,
  INVOICE,
  JOB,
  RENTAL_STEPS,
  SLOT,
} from '../helpers/tasks-rental-design.js';
import {
  composeSteps,
  normalized,
  type Step,
} from '../helpers/three-in-one-setup.js';

const named = (...names: string[]) =>
  RENTAL_STEPS.filter((step) => names.includes(step.name));

test('task 28, TODAY MISSING: a fee charged once cannot be billed when the 28-day price is reached', () => {
  const { authored } = composeSteps(named('Machines and hires', 'Hire price'));
  // The price form: a rule of its own for the fee, and not at that moment.
  assert.throws(
    () =>
      draftPriceRule(authored, {
        record: entity(HIRE),
        name: 'Hire fee',
        unit: 'atStart',
        schedule: 'days28Reached',
        currency: 'CAD',
        customer: relation(`${HIRE}_customer`),
        currencyField: field(`${HIRE}_currency`),
        start: field(`${HIRE}_starts_at`),
        end: field(`${HIRE}_ends_at`),
        zone: ZONE,
        slot: SLOT,
        early: 'actualEnd',
        invoice: { target: entity(INVOICE) },
      }),
    /Billing as soon as the 28-day price is reached needs a price per 4 weeks/u,
  );
  // The rate plan form: not in the rule of the rent either.
  const plan = pricePlan({
    name: 'Rent and fee',
    unit: 'day',
    also: ['week', 'fourWeek'],
    schedule: 'days28Reached',
    currency: 'CAD',
  }) as unknown as { slots: Json[]; components: Json[] };
  const parsed = parseCustomizationPatch({
    kind: 'addRatePlanVersion',
    schemaVersion: 'v6',
    ratePlan: {
      ...plan,
      slots: [
        ...plan.slots,
        { kind: 'money', id: 'fee', currency: 'CAD', scale: 2 },
      ],
      components: [
        ...plan.components,
        {
          id: 'hire_fee',
          kind: 'fixed',
          base: 'enrollment',
          stage: 'afterCapBeforeTax',
          taxClassification: 'standard',
          amount: 'fee',
          occurrence: { kind: 'oneOff', at: 'serviceStart' },
        },
      ],
    },
  });
  assert.match(
    JSON.stringify(parsed),
    /a fee of a fixed amount is a rule of its own/u,
  );
  // The form of a role takes the hire desk as Nora fills it in, and offers
  // nothing with which its people make a PDF or
  // send a customer a link (tasks 9 and 31).
  const design = normalized(
    composeSteps([...RENTAL_STEPS, DESK_ROLE]).authored,
  );
  const offered = staffRoleChoices(
    design as never,
    new Set(design.permissions.map((one) => String(one.permissionId))),
  );
  assert.ok(offered.length > 100);
  assert.deepEqual(
    offered.filter(({ permissionId }) =>
      /documents:|contacts:|customer_disclose/u.test(permissionId),
    ),
    [],
  );
});

/** The delivery job, with the link to its hire required, as a form can ask. */
const required = (step: Step): Step => ({
  name: step.name,
  draft: (authored) => {
    const change = step.draft(authored) as { patches: Json[] };
    return {
      ...change,
      patches: change.patches.map((one) =>
        one.kind === 'addLink' && one.entity === entity(JOB)
          ? { ...one, required: true }
          : one,
      ),
    };
  },
});
test(
  'task 18, TODAY WRONG: a job whose link to its hire is required cannot go live with the hand-over step',
  { timeout: 900_000 },
  () =>
    assert.rejects(
      withProofWorld(
        'tasks-rental-refused',
        named(
          'Machines and hires',
          'Delivery jobs',
          'Delivered hands the machine over',
        ).map((step) =>
          step.name === 'Delivery jobs' ? required(step) : step,
        ),
        () => Promise.resolve(),
      ),
      { code: 'VERIFICATION_LINKED_STEP_INVALID' },
      'it goes live now: ask for the link again in tasks-rental-design',
    ),
);
