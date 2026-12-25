/**
 * CLOCK-CLOSED-1, pure: whether a record can be approved again, what the
 * review of a correction says where it cannot, and the words where no clock
 * starts because the work is over.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { clockOverSentence } from '../../apps/web/src/time-clock.js';
import { correctionNotes } from '../../apps/web/src/time-correction.js';
import { overStagesOf } from '../../packages/canonical-model/src/clock-stages.js';
import { approvableAgain } from '../../packages/canonical-model/src/record-fact.js';

const TYPE = 'app:entity.job';
const move = (from: string, to: string, cancels = false) => ({
  lifecycle: 'active',
  effect: {
    kind: 'transitionStateEffect',
    entity: { targetId: TYPE },
    stateFieldId: 'app:field.stage',
    fromStateId: from,
    toStateId: to,
    ...(cancels && { cancels }),
  },
});
const JOB = [
  move('draft', 'open'),
  move('open', 'approved'),
  move('approved', 'closed'),
  move('open', 'cancelled', true),
];
const again = (stage: string, approved: string[], more: unknown[] = []) =>
  approvableAgain([...JOB, ...more], TYPE, stage, approved);

test('a record is approved again only if actions lead out of the approved stages and back in', () => {
  const both = ['approved', 'closed'];
  assert.equal(again('open', both), true, 'not approved yet');
  assert.equal(again('closed', both), false, 'a last stage');
  assert.equal(again('approved', both), false, 'only another approved stage');
  assert.equal(again('cancelled', both), false);
  assert.equal(again('closed', both, [move('closed', 'open')]), true);
  // By way of another stage; a loop with no approval in it ends.
  assert.equal(
    again('closed', both, [move('closed', 'draft'), move('open', 'draft')]),
    true,
  );
  assert.equal(
    again('closed', both, [move('closed', 'kept'), move('kept', 'closed')]),
    true,
  );
  assert.equal(again('closed', ['approved'], [move('closed', 'kept')]), false);
});

test('the review says before the yes that nothing bills it, and the way out', () => {
  const about = { typeLabel: 'Job', stage: 'Closed, so it is finished now' };
  const said = (
    approval: 'again' | 'never' | null,
    act: 'correct' | 'add' | 'remove',
  ) => correctionNotes({ ...about, approval, day: false }, act).join(' ');
  assert.match(
    said('never', 'correct'),
    /This Job cannot be approved again, so no button bills the corrected time, and nothing will remind you of it\. Settle it by hand\. Bill what an issued invoice does not hold yet: type an invoice for the customer\. Credit what an issued invoice holds too much\./u,
  );
  assert.match(
    said('never', 'add'),
    /no button bills the added time, and nothing will remind you of it\. Bill it by hand/u,
  );
  for (const act of ['correct', 'add'] as const) {
    assert.doesNotMatch(said('never', act), /next bill|approved again\.$/u);
    assert.match(said('again', act), /only once it is approved again\./u);
    assert.doesNotMatch(said(null, act), /approved|by hand/u);
  }
  assert.doesNotMatch(said('never', 'remove'), /cannot be approved/u);
});

test('the work is over at a last stage and at a cancelled one, unless it is marked as going on', () => {
  const over = (operations: unknown[], surfaces: unknown = []) =>
    overStagesOf(operations, surfaces, TYPE)?.stateIds;
  // Without any mark a last stage may be "Doing": only a cancelled one tells.
  assert.deepEqual(over(JOB), ['cancelled']);
  // A cancelled one stays over though it can be brought back.
  assert.deepEqual(
    over([...JOB, move('closed', 'open'), move('cancelled', 'open')]),
    ['cancelled'],
  );
  const marked = (role: string) => [
    { list: { columns: [{ statusRoles: [{ value: 'closed', role }] }] } },
  ];
  assert.deepEqual(over(JOB, marked('inProgress')), ['cancelled']);
  assert.deepEqual(over(JOB, marked('success')), ['closed', 'cancelled']);
  assert.deepEqual(
    over([...JOB, move('closed', 'open')], marked('success')),
    ['cancelled'],
    'one that can be opened again',
  );
  assert.equal(over([]), undefined, 'a type without stages');
  assert.equal(
    clockOverSentence({
      typeLabel: 'Task',
      recordLabel: 'Job',
      stage: 'Closed',
      leadsOn: false,
    }),
    'The Job of this Task is Closed: the work on it is over, so no clock can start here. No action leads on from Closed, so record the work on another Job. Clocking out is always possible.',
  );
});
