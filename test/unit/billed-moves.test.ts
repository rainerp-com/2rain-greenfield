/** BILLED-STANDS-1: which moves of billed work take it back, from marks alone. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILLED_STANDS,
  billedMove,
  restsOn,
  type StageBook,
} from '../../packages/canonical-model/src/billed-moves.js';

type Marks = Readonly<Record<string, 'blocked' | 'success' | 'inProgress'>>;
const work = {
  relationId: 'link',
  entityId: 'work',
  stateFieldId: 'stage',
  stateIds: ['new', 'busy'],
};
const book = (
  moves: readonly (readonly [string, string, ('cancels' | 'waits')?])[],
  marks: Marks,
  buttons: StageBook['buttons'] = [],
): StageBook => ({
  initial: moves[0]![0],
  moves: moves.map(([from, to, how]) => ({
    from,
    to,
    cancels: how === 'cancels',
    waitsFor: how === 'waits' ? [work] : [],
  })),
  means: (state, meaning) => marks[state] === meaning,
  buttons,
});
const go = (of: StageBook, from: string, to: string) =>
  billedMove(of, {
    from,
    to,
    cancels: of.moves.some((m) => m.from === from && m.to === to && m.cancels),
  });

const JOB = [
  ['draft', 'open'],
  ['open', 'draft'],
  ['open', 'done'],
  ['done', 'open'],
  ['done', 'closed'],
  ['closed', 'done'],
  ['open', 'off', 'cancels'],
  ['off', 'draft'],
] as const;
const MARKS: Marks = { open: 'inProgress', done: 'success', closed: 'success' };

test('a job billed while open or done', () => {
  const job = book(JOB, MARKS, [['open', 'done']]);
  assert.equal(go(job, 'open', 'off'), 'cancels');
  assert.equal(go(job, 'open', 'draft'), 'turnsBack');
  assert.equal(go(job, 'done', 'closed'), 'closes');
  for (const [from, to] of [
    ['draft', 'open'],
    ['open', 'done'],
    ['done', 'open'],
    ['closed', 'done'],
    // Cancelled before this rule, and brought back.
    ['off', 'draft'],
    ['open', 'open'],
  ] as const)
    assert.equal(go(job, from, to), null, `${from} to ${to}`);
});

test('finished work is reopened, also where nobody marked the stage', () => {
  for (const marks of [{ done: 'success' }, MARKS] as const) {
    const job = book(JOB, marks, [['done']]);
    assert.equal(go(job, 'done', 'open'), null);
  }
  // Two stages only: the first one is where the work is done.
  const two = book(
    [
      ['open', 'done'],
      ['done', 'open'],
    ],
    { done: 'success' },
    [undefined],
  );
  assert.equal(go(two, 'done', 'open'), null);
  assert.equal(go(two, 'open', 'done'), null, 'its button bills it there too');
});

test('a contract without a bill button of its own', () => {
  const deal = book(
    [
      ['quote', 'agreed'],
      ['agreed', 'quote'],
      ['agreed', 'delivered'],
      ['delivered', 'closed'],
      ['closed', 'agreed'],
    ],
    { agreed: 'inProgress', delivered: 'success', closed: 'success' },
  );
  assert.equal(go(deal, 'agreed', 'quote'), 'turnsBack');
  assert.equal(go(deal, 'agreed', 'delivered'), null, 'more comes after it');
  assert.equal(go(deal, 'delivered', 'closed'), 'closes');
  assert.equal(go(deal, 'closed', 'agreed'), null);
});

test('an end that is marked as blocked is a cancelled one, a pause is not', () => {
  const job = book(
    [
      ['new', 'busy'],
      ['busy', 'off'],
      ['busy', 'paused'],
      ['paused', 'busy'],
    ],
    { off: 'blocked', paused: 'blocked', busy: 'inProgress' },
  );
  assert.equal(go(job, 'busy', 'off'), 'cancels');
  assert.notEqual(go(job, 'busy', 'paused'), 'cancels');
});

test('a stage rests on what every way there waits for', () => {
  const one = [
    ['part', 'work', 'waits'],
    ['work', 'done'],
    ['work', 'part'],
  ] as const;
  const section = book(one, {});
  assert.deepEqual(restsOn(section, 'work'), [work]);
  assert.deepEqual(restsOn(section, 'done'), [work]);
  assert.deepEqual(restsOn(section, 'part'), []);
  assert.deepEqual(restsOn(section, 'elsewhere'), []);
  const another = book([...one, ['part', 'work']], {});
  assert.deepEqual(restsOn(another, 'done'), [], 'one way waits for nothing');
});

test('the words name the bill and the way out', () => {
  assert.equal(
    BILLED_STANDS.refused('Cancel', 'stands', ['issued bill B-1']),
    '“Cancel” cannot go ahead: issued bill B-1 stands on this record or on what belongs to it. To go on, void it first, or credit it in full. Nothing was changed.',
  );
  assert.equal(
    BILLED_STANDS.refused('Close', { percent: '40' }, [
      'issued bill B-1',
      'issued bill B-2',
    ]),
    '“Close” cannot go ahead: only 40 % of an agreed price is billed, on issued bill B-1 and issued bill B-2. Bill the rest first. To drop it instead, void them first, or credit them in full. Nothing was changed.',
  );
  const hidden = BILLED_STANDS.refused('Cancel', { behind: 'sections' }, null);
  assert.doesNotMatch(hidden, /B-/u);
  assert.match(hidden, /Ask|ask someone who may open bills/u);
});
