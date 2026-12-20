/**
 * SIGN-SLOT-CUSTOMIZE S2 (design note section 4.3, K11): the server's next
 * consent revision. It never proposes a stored revision, and after a
 * re-baseline it steps up in amends C17 accepts, landing on the stored
 * maximum + 1.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  consentAmendMembers,
  consentRevisionPlan,
} from '../../packages/customization/src/index.js';

test('sign-slot-next-revision: max(slot, stored) + 1; an add is one step', () => {
  assert.deepEqual(consentRevisionPlan(0, 0), { next: 1, steps: [1] });
  assert.deepEqual(consentRevisionPlan(2, 0), { next: 3, steps: [3] });
  assert.deepEqual(consentRevisionPlan(2, 4), { next: 5, steps: [5] });
  assert.deepEqual(consentRevisionPlan(0, 2400), {
    next: 2401,
    steps: [2401],
  });
  // K10: an unknown stored maximum is never read as 0.
  assert.equal(consentRevisionPlan(2, null), null);
});

test('sign-slot-step-up: a re-baseline far above the slot steps up by at most 1,000 (K11)', () => {
  const plan = consentRevisionPlan(1, 2400);
  assert.deepEqual(plan, { next: 2401, steps: [1001, 2001, 2401] });
  const members = consentAmendMembers('x:field.f', 1, plan!, {
    locale: 'en-CA',
    title: 'T',
    text: 'New words for the agreement.',
  });
  assert.deepEqual(
    members.map((m) => [m.fromRevision, m.revision]),
    [
      [1, 1001],
      [1001, 2001],
      [2001, 2401],
    ],
  );
  for (const m of members)
    assert.ok(m.revision - m.fromRevision <= 1000, 'a step exceeds C17');
  // PUBLISH-SET-1: a set holds 100 members (the shared cap), so up to
  // 100,000; beyond that C10.
  assert.equal(consentRevisionPlan(1, 100_000)?.steps.length, 100);
  assert.equal(consentRevisionPlan(1, 100_001), null);
});
