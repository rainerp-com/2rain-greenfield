/**
 * CLOCK-CLOSED-1, pure: whether a record can be approved again, what the
 * review of a correction says where it cannot, and the words where no clock
 * starts because the work is over.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { clockOverSentence } from '../../apps/web/src/time-clock.js';
import { correctionNotes } from '../../packages/runtime/src/time-words.js';
import {
  approvableAgain,
  overStagesOf,
} from '../../packages/canonical-model/src/clock-stages.js';
import {
  BEFORE_BUTTONS,
  JOB as JOBS,
  timeBillingAuthored,
} from '../helpers/time-billing-fixture.js';

const SLIP = `${JOBS}_lines_stock_slip`;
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
  assert.equal(
    approvableAgain(JOB, TYPE, null, both),
    true,
    'a stage nobody may read is said to be a last one',
  );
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

const marks = (roles: Record<string, string>) => [
  {
    list: {
      columns: [
        {
          statusRoles: Object.entries(roles).map(([value, role]) => ({
            value,
            role,
          })),
        },
      ],
    },
  },
];
const over = (
  operations: unknown[],
  roles: Record<string, string> = {},
  first?: string,
) =>
  overStagesOf(operations, marks(roles), TYPE, first ? () => first : undefined)
    ?.stateIds;

test('the work is over only where the owner said so: marked as Success, or cancelled', () => {
  assert.deepEqual(over(JOB, { closed: 'success' }), ['closed', 'cancelled']);
  assert.deepEqual(over(JOB), ['cancelled'], 'an end without a mark');
  assert.deepEqual(
    over([...JOB, move('closed', 'open')], { closed: 'success' }),
    ['cancelled'],
    'one that can be opened again',
  );
  assert.equal(over([]), undefined, 'a type without stages');
});

test('a type marked in part: a neutral last stage and one that needs attention take time', () => {
  // New, In repair, Ready for pick-up: 0:30 at Ready is clocked, 32.00 at 64.00.
  const repair = [
    move('new', 'inRepair'),
    move('inRepair', 'ready'),
    move('new', 'cancelled', true),
  ];
  const some = { inRepair: 'inProgress', cancelled: 'blocked' };
  assert.deepEqual(
    over(repair, some),
    ['cancelled'],
    'over is guessed from the shape of the design',
  );
  assert.deepEqual(over(repair, { ...some, ready: 'attention' }), [
    'cancelled',
  ]);
  assert.deepEqual(over(repair, { ...some, ready: 'success' }), [
    'ready',
    'cancelled',
  ]);
});

test('the first stage is never over, though an action cancels by going back to it', () => {
  const back = [
    move('new', 'scheduled'),
    move('scheduled', 'new', true),
    move('scheduled', 'gone', true),
    move('gone', 'scheduled'),
  ];
  assert.deepEqual(over(back, {}, 'new'), ['gone'], 'no new job takes time');
  // Where the first is not known, a stage that leads on needs its mark too.
  assert.equal(over(back), undefined);
  assert.deepEqual(over(back, { gone: 'blocked' }), ['gone']);
});

test('a move that only an engine makes leads on as an action does', () => {
  // A slip leaves Ready by Post alone, which is no action of its own.
  const { authored } = timeBillingAuthored(BEFORE_BUTTONS, []);
  const operations = (authored.operations as object[]).map((one) => ({
    lifecycle: 'active',
    ...one,
  }));
  const stage = (name: string) => `northstar.app:state.${SLIP}_${name}`;
  const found = overStagesOf(
    operations,
    marks({ [stage('ready')]: 'success', [stage('taken')]: 'success' }),
    `northstar.app:entity.${SLIP}`,
  );
  assert.deepEqual(found?.stateIds, [stage('taken')]);
});

test('where no clock starts, the way on is a new record, never another one', () => {
  assert.equal(
    clockOverSentence({
      typeLabel: 'Task',
      recordLabel: 'Job',
      stage: 'Closed',
      leadsOn: false,
    }),
    'The Job of this Task is Closed: the work on it is over, so no clock can start here. No action leads on from Closed, so make a new Job for more work. Clocking out is always possible.',
  );
});
