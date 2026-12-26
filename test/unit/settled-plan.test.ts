/**
 * CHARGE-FAST-1: a rate plan that can never change again is compiled once. The
 * answer is the one a fresh compilation gives, it belongs to that very plan and
 * not to its ID, and a plan that may still change is compiled every time.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { billingPlansIn } from '../../packages/postgres-provider/src/billing-quote.js';
import { settledPlan } from '../../packages/canonical-model/src/settled-plan.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { weeklyPlan } from '../helpers/billing-drafts-fixture.js';

const copy = () => structuredClone(weeklyPlan) as Record<string, unknown>;
const deepFrozen = (value: unknown): boolean =>
  typeof value !== 'object' ||
  value === null ||
  (Object.isFrozen(value) && Object.values(value).every(deepFrozen));

test('a settled plan is compiled once, to what a fresh compilation gives', () => {
  const plan = settledPlan(copy());
  const first = compileRatePlan(plan);
  assert.deepEqual(first, compileRatePlan(copy()));
  assert.equal(compileRatePlan(plan), first);
  assert.ok(deepFrozen(plan) && deepFrozen(first.plan));
  // What came out is compiled again by the calculation: the same plan.
  assert.deepEqual(compileRatePlan(first.plan), first);
});

test('another plan under the same ID is another plan', () => {
  const [one, other] = [copy(), { ...copy(), serviceUnit: 'machine' }].map(
    settledPlan,
  );
  assert.equal(one!.id, other!.id);
  assert.notEqual(
    compileRatePlan(one).digest,
    compileRatePlan(other).digest,
    'the rule of another release was charged by',
  );
  assert.equal(compileRatePlan(other).plan.serviceUnit, 'machine');
});

test('a plan that may still change is never remembered', () => {
  const plan = copy();
  const before = compileRatePlan(plan);
  plan.serviceUnit = 'machine';
  assert.equal(compileRatePlan(plan).plan.serviceUnit, 'machine');
  assert.notEqual(compileRatePlan(plan).digest, before.digest);
  assert.ok(!Object.isFrozen(plan));
});

test('the plans of a view are read once; those of a payload that may change, each time', () => {
  const open = { billingPlans: [copy()] };
  assert.notEqual(billingPlansIn(open), billingPlansIn(open));
  const payload = Object.freeze({ billingPlans: Object.freeze([copy()]) });
  const plans = billingPlansIn(payload);
  assert.equal(billingPlansIn(payload), plans);
  assert.deepEqual(plans, billingPlansIn(open));
  const next = Object.freeze({
    billingPlans: Object.freeze([{ ...copy(), serviceUnit: 'machine' }]),
  });
  assert.equal(billingPlansIn(next)[0]!.serviceUnit, 'machine');
});
