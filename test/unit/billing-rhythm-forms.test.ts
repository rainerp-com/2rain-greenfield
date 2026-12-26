/**
 * RHYTHM-CUSTOMER-1: the choice on the forms: which fields it makes, who is
 * asked, what the author and the approver read, what is refused, that a saved
 * change is rebuilt from its choices, and that it waits in the real sign-in.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILLING_RHYTHM_SURFACE_READER,
  billingReleaseTerms,
  type AuthoredBillingPlan,
} from '../../packages/canonical-model/src/billing.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { rhythmResolves } from '../../packages/canonical-model/src/billing-rhythm-resolves.js';
import {
  matchesPriceRule,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { partWaits } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { composeSteps, entity } from '../helpers/three-in-one-setup.js';
import {
  ORDER,
  OPEN_STEPS,
  UNIT,
  priceOf,
} from '../helpers/several-units-steps.js';
import {
  HIRE,
  RHYTHM_AHEAD_STEPS,
  RHYTHM_STEPS,
  ruleChoice,
} from '../helpers/rhythm-hires.js';
import { draftPriceRule } from '../../packages/customization/src/index.js';

type Row = Record<string, unknown>;
const planOf = (authored: Row, id = HIRE.rule) =>
  (authored.billingPlans as AuthoredBillingPlan[]).find((p) => p.id === id)!;
const labels = (authored: Row, id: string) =>
  (authored.fields as Row[])
    .filter(
      (f) =>
        (f.entity as Row).targetId === id && /^Billed /u.test(String(f.label)),
    )
    .map((f) => f.label);
const at = RHYTHM_STEPS.findIndex((s) => s.name.endsWith('price rule'));
const before = composeSteps(RHYTHM_STEPS.slice(0, at)).authored;

test('the hire is asked, then its customer; each says it in fields of its own', () => {
  const { authored } = composeSteps(RHYTHM_STEPS);
  const plan = planOf(authored);
  const { rhythm } = plan.bindings!;
  assert.deepEqual(
    [...rhythm!.records, rhythm!.customer].map((one) => [
      one.name,
      one.entityId,
    ]),
    [
      ['Hires', entity(HIRE.local)],
      ['Customer', entity('party')],
    ],
  );
  const three = [
    'Billed every so many days',
    'Billed monthly, through this day',
    'Billed when it is done',
  ];
  assert.deepEqual(labels(authored, entity('party')), three);
  assert.deepEqual(labels(authored, entity(HIRE.local)), three);
  const def = normalizeApplicationPackage(authored) as never;
  assert.ok(rhythmResolves(def, plan, entity(HIRE.local)));
  // Asked of another record type, or in a field of the wrong kind: refused.
  assert.ok(!rhythmResolves(def, plan, entity('party')));
  const swapped = structuredClone(plan);
  (swapped.bindings!.rhythm!.customer as { doneFieldId: string }).doneFieldId =
    swapped.bindings!.rhythm!.customer.daysFieldId;
  assert.ok(!rhythmResolves(def, swapped, entity(HIRE.local)));
  assert.equal(
    billingReleaseTerms([plan]).floor,
    BILLING_RHYTHM_SURFACE_READER,
  );
});

test('a rule without the choice is the same as before', () => {
  const step = RHYTHM_STEPS[at]!;
  const withIt = step.draft(before) as { patches: Row[] };
  const bind = withIt.patches.find((p) => p.kind === 'bindRatePlan')!;
  assert.deepEqual(bind.rhythm, {});
  const { authored } = composeSteps(OPEN_STEPS);
  assert.equal(planOf(authored, 'Unit rate').bindings!.rhythm, undefined);
  assert.deepEqual(labels(authored, entity('party')), []);
  assert.ok(
    billingReleaseTerms(authored.billingPlans).floor <
      BILLING_RHYTHM_SURFACE_READER,
  );
});

test('a unit of an order: the unit, its order, then the customer', () => {
  const { authored } = composeSteps([
    ...OPEN_STEPS.slice(0, -1),
    {
      name: 'A rule that follows',
      draft: (now) =>
        draftPriceRule(now, priceOf({ schedule: 'days28', rhythm: {} })),
    },
  ]);
  const { rhythm } = planOf(authored, 'Unit rate').bindings!;
  assert.deepEqual(
    [...rhythm!.records, rhythm!.customer].map((one) => one.entityId),
    [entity(UNIT), entity(ORDER), entity('party')],
  );
});

test('billed ahead brings the button that gives back what was not used', () => {
  const { authored } = composeSteps(RHYTHM_AHEAD_STEPS);
  assert.ok(planOf(authored).bindings!.rhythm!.customer.aheadFieldId);
  assert.ok(
    (authored.documentGenerations as Row[]).some(
      (g) => (g.target as Row).kind === 'unusedTime',
    ),
  );
  // Without a credit note for the invoice it is refused, in words.
  assert.throws(
    () =>
      composeSteps([
        ...RHYTHM_AHEAD_STEPS.filter((s) => !/credit note/u.test(s.name)),
      ]),
    /Add a credit note for Hire invoice first/u,
  );
});

test('a saved change is rebuilt from its choices, and waits in the real sign-in', () => {
  const now = composeSteps(
    RHYTHM_AHEAD_STEPS.slice(
      0,
      RHYTHM_AHEAD_STEPS.findIndex((s) => s.name.endsWith(': price rule')),
    ),
  ).authored;
  for (const rhythm of [{}, { ahead: true }] as const) {
    const patch = preparePatchForRecording(
      draftPriceRule(now, ruleChoice({ rhythm })) as never,
    );
    assert.ok(matchesPriceRule(now, patch));
    const everything = new Set([
      'pricedBy',
      'fillGaps',
      'bindRatePlan',
      'addRatePlanVersion',
    ]);
    assert.ok(partWaits(patch, everything), 'no name opens it');
  }
});
