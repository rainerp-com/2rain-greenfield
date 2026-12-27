/**
 * STEPS-1 (a): the one catalogue of steps. What it says is what the compiler,
 * the review and the runner do; a stored step keeps its bytes.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  isReviewedLinkedMove,
  LINKED_STEP_REFUSALS,
  LinkedStepDefinition,
} from '../../packages/canonical-model/src/linked-step.js';
import {
  entryOfOutcome,
  outcomeActs,
  STEP_CATALOG,
  stepFamily,
} from '../../packages/canonical-model/src/step-catalog.js';

test('every entry says what it acts on, what is shown, whose right it takes and why it may refuse', () => {
  for (const [kind, entry] of Object.entries(STEP_CATALOG)) {
    assert.equal(entry.kind, kind);
    assert.ok(entry.shows.includes('record'), `${kind} names its record`);
    assert.equal(entry.right, 'operationInRecordCompany');
    assert.ok(entry.refusals.includes('permission'), `${kind} may be denied`);
    for (const reason of entry.refusals)
      assert.ok(LINKED_STEP_REFUSALS.includes(reason), `${kind}: ${reason}`);
    assert.equal(
      new Set(entry.refusals).size,
      entry.refusals.length,
      `${kind} names a refusal twice`,
    );
  }
});

test('an outcome belongs to one entry, and only its "does" writes', () => {
  const outcomes = Object.values(STEP_CATALOG)
    .filter(({ family }) => family === 'booking' || family === 'move')
    .flatMap(({ does, already }) => [does, already!]);
  // The engine actions share one outcome: they run, or the list does not.
  assert.equal(entryOfOutcome('run')?.family, 'action');
  assert.ok(!outcomes.includes('run'));
  assert.equal(new Set(outcomes).size, outcomes.length);
  assert.equal(entryOfOutcome('alreadyReturned')?.kind, 'return');
  assert.equal(entryOfOutcome('noBooking'), null);
  assert.deepEqual(outcomes.filter(outcomeActs), [
    'handOver',
    'return',
    'move',
  ]);
});

test('a step stored as before is read as before', () => {
  const stored = {
    kind: 'linkedStep',
    operationId: 'northstar.app:operation.custom_visit_rental_start',
    relationId: 'northstar.app:relation.custom_delivery_visit',
    schemaVersion: 'v6',
    stepId: 'northstar.app:linkedstep.custom_delivery_complete',
    time: 'confirmation',
    whenLinkEmpty: 'stop',
  } as const;
  assert.deepEqual(LinkedStepDefinition.parse(stored), stored);
  assert.equal(stepFamily(LinkedStepDefinition.parse(stored)), 'booking');
  assert.equal(
    stepFamily(
      LinkedStepDefinition.parse({ ...stored, operationKind: 'move' }),
    ),
    'move',
  );
  const reviewed = {
    stepId: stored.stepId,
    targetRecordId: 'a',
    targetRevision: 1,
  };
  assert.equal(isReviewedLinkedMove({ ...reviewed, expect: 'move' }), true);
  assert.equal(
    isReviewedLinkedMove({
      ...reviewed,
      bookingId: 'b',
      bookingRevision: 1,
      expect: 'handOver',
    }),
    false,
  );
});
