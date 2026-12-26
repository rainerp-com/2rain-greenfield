/** LOST-SAYS-1: what ended a passing fault, and that a change is never one. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  carryFault,
  passingCauseOf,
} from '../../packages/runtime/src/operation-fault.js';
import {
  notesFor,
  passingWords,
  refusedPassing,
  StepActionRefusal,
  withTakenBack,
} from '../../packages/runtime/src/step-actions.js';

const failed = (code: string, more: object = {}) =>
  Object.assign(new Error('x'), { code, ...more });
const step = { stepId: 's', operationId: 'o' };

test('a time limit, a lock and any other fault of the machinery are told apart', () => {
  assert.equal(passingCauseOf(failed('57014')), 'time');
  for (const code of [
    '55P03',
    '40P01',
    'INVENTORY_POSTING_LOCK_TIMEOUT',
    'MODULE_HEADER_LINES_BUSY',
  ])
    assert.equal(passingCauseOf(failed(code)), 'busy', code);
  assert.equal(passingCauseOf(failed('08006')), 'other');
  // Beside a failed clean-up, and through a wrapper that says nothing.
  assert.equal(
    passingCauseOf(new AggregateError([failed('57014'), new Error('y')])),
    'time',
  );
  assert.equal(
    passingCauseOf(
      carryFault(failed('55P03'), failed('MODULE_PROVIDER_FAILURE')),
    ),
    'busy',
  );
});

test('a refusal, a change by somebody else and an unknown end are no such fault', () => {
  for (const error of [
    failed('MODULE_REVISION_CONFLICT'),
    // Raised where a booking moved meanwhile, and by a new release.
    failed('INVENTORY_POSTING_STORAGE_REJECTED', {
      details: { sqlstate: '40001' },
    }),
    failed('40001'),
    failed('MODULE_WRITE_RELEASE_MOVED'),
    new Error('who knows'),
  ])
    assert.equal(passingCauseOf(error), null, String(error));
});

test('a list says the true reason, and keeps the words of a change', () => {
  const said = (error?: unknown) =>
    passingWords(
      refusedPassing(new StepActionRefusal('tryAgain', step, error)),
    );
  assert.match(said(failed('57014'))!, /^This took too long, so nothing was/u);
  assert.match(said(failed('55P03'))!, /^Somebody else is working on/u);
  assert.match(said(failed('08006'))!, /^This could not be finished just now/u);
  assert.equal(said(failed('40001')), null);
  assert.equal(said(), null);
  assert.equal(
    refusedPassing(new StepActionRefusal('stale', step, failed('57014'))),
    null,
  );
});

test('a note that was stored is read again only by who may read what it tells about; the others read its plain words', () => {
  const stored = {
    notes: ['The first bill is INV-7.', 'Done.'],
    noteReads: [
      { plain: 'There is a first bill.', about: ['x:entity.bill'] },
      { plain: 'Done.', about: [] },
    ],
  };
  const read = (types: readonly string[]) =>
    (notesFor(stored, new Set(types)) as { notes: readonly string[] }).notes;
  assert.deepEqual(read(['x:entity.bill']), stored.notes);
  assert.deepEqual(read([]), ['There is a first bill.', 'Done.']);
  // That it was taken back since is said before all of it.
  const back = withTakenBack(stored, 'It was taken back since.');
  assert.deepEqual((back as { notes: readonly string[] }).notes, [
    'It was taken back since.',
    ...stored.notes,
  ]);
  assert.equal(withTakenBack(stored, undefined), stored);
});
