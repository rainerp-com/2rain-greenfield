/** BILLED-STANDS-1: which moves of billed work take it back, from marks alone. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILLED_STANDS,
  billedMove,
  billedRestYes,
  restKept,
  restKeptWords,
  restsOn,
  toldMove,
  type StageBook,
} from '../../packages/canonical-model/src/billed-moves.js';

type Marks = Readonly<Record<string, 'blocked' | 'success' | 'inProgress'>>;
const work = {
  relationId: 'link',
  entityId: 'work',
  stateFieldId: 'stage',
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
  agreed: buttons,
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
    assert.equal(
      go(job, 'done', 'open'),
      null,
      'opening finished work again is called turning back',
    );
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

/** Review round 1: ordinary designs, each with the marks an owner may give and
 * with none. Nothing in them says that the move takes work back. */
test('ordinary designs move as freely as before, with and without marks', () => {
  type Moves = Parameters<typeof book>[0];
  const LINE: Moves = [
    ['new', 'work'],
    ['work', 'ready'],
    ['ready', 'closed'],
  ];
  const marked: Marks = {
    work: 'inProgress',
    ready: 'success',
    closed: 'success',
    done: 'success',
  };
  const cases: readonly (readonly [
    what: string,
    moves: Moves,
    buttons: StageBook['buttons'],
    from: string,
    to: string,
    withMarks: ReturnType<typeof go>,
    without: ReturnType<typeof go>,
  ])[] = [
    [
      'reopened, billed once done',
      [
        ['new', 'work'],
        ['work', 'done'],
        ['done', 'work'],
      ],
      [['done']],
      'done',
      'work',
      null,
      null,
    ],
    [
      'two stages, billed in every one',
      [
        ['work', 'done'],
        ['done', 'work'],
      ],
      [undefined],
      'done',
      'work',
      null,
      null,
    ],
    [
      'two stages, billed once done',
      [
        ['open', 'done'],
        ['done', 'open'],
      ],
      [['done']],
      'done',
      'open',
      null,
      null,
    ],
    [
      'a shortcut to the end is no way back',
      [...LINE, ['new', 'closed']],
      [['ready']],
      'ready',
      'closed',
      'closes',
      'closes',
    ],
    [
      'a pause some way goes round',
      [...LINE, ['new', 'hold'], ['ready', 'hold'], ['hold', 'work']],
      [['ready']],
      'ready',
      'hold',
      null,
      null,
    ],
    [
      'closed from work, with a shortcut: the rest is asked for',
      [
        ['new', 'work'],
        ['work', 'closed'],
        ['new', 'closed'],
      ],
      [['work']],
      'work',
      'closed',
      'closes',
      'closes',
    ],
    [
      'a pause every way back leads from',
      [
        ['new', 'work'],
        ['work', 'hold'],
        ['hold', 'work'],
        ['work', 'closed'],
      ],
      [['work']],
      'work',
      'hold',
      null,
      null,
    ],
    [
      'closed, and opened again: only a mark tells it from a pause',
      [...LINE, ['closed', 'ready']],
      [['ready']],
      'ready',
      'closed',
      'closes',
      null,
    ],
    [
      'unfinished work back to the start',
      [...LINE, ['work', 'new']],
      [['work', 'ready']],
      'work',
      'new',
      'turnsBack',
      'turnsBack',
    ],
  ];
  for (const [what, moves, buttons, from, to, withMarks, without] of cases) {
    assert.equal(go(book(moves, marked, buttons), from, to), withMarks, what);
    assert.equal(
      go(book(moves, {}, buttons), from, to),
      without,
      `${what}, without marks`,
    );
  }
});

test('a move let go without a mark is told of, with a mark it is asked or refused', () => {
  const moves = [
    ['quote', 'agreed'],
    ['agreed', 'quote'],
    ['agreed', 'closed'],
    ['closed', 'agreed'],
  ] as const;
  const told = (marks: Marks, from: string, to: string, more = moves) => {
    const of = book(more, marks, [['agreed']]);
    return [go(of, from, to), toldMove(of, { from, to, cancels: false })];
  };
  assert.deepEqual(told({}, 'agreed', 'closed'), [null, 'rest']);
  assert.deepEqual(
    told({ closed: 'success' }, 'agreed', 'closed'),
    // Asked, or told where nothing at all is billed.
    ['closes', 'closes'],
    'a marked end is not asked about',
  );
  const marked: Marks = { closed: 'success' };
  assert.deepEqual(
    told(marked, 'agreed', 'quote'),
    [null, 'stands'],
    'refused without the mark that says so',
  );
  assert.deepEqual(
    told({ ...marked, agreed: 'inProgress' }, 'agreed', 'quote'),
    ['turnsBack', null],
  );
  // Back into work, where the rest is billed: nothing to say.
  assert.deepEqual(told({}, 'closed', 'agreed'), [null, null]);
  // Billed by what belongs to it: only a stage that leads back is told of.
  const deal = {
    ...book([...moves, ['agreed', 'built'], ['built', 'closed']], {}),
  };
  const say = (from: string, to: string) =>
    toldMove(deal, { from, to, cancels: false });
  assert.equal(say('agreed', 'built'), null);
  assert.equal(say('built', 'closed'), 'rest');
});

test('closing asks only of the button that bills the agreed price', () => {
  const job = {
    ...book(JOB, MARKS, [['open', 'done'], undefined]),
    agreed: [['open', 'done']],
  };
  assert.equal(go(job, 'done', 'closed'), 'closes');
  assert.equal(
    go({ ...job, agreed: [undefined] }, 'done', 'closed'),
    null,
    'the rest can still be billed there',
  );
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
    BILLED_STANDS.refused('Cancel', 'stands', ['issued bill B-1'], true),
    '“Cancel” cannot go ahead: issued bill B-1 stands on this record or on what belongs to it. To go on, void it, or credit each of its lines in full first. Nothing was changed.',
  );
  const rest = [
    { name: 'North', percent: '40', left: 'CAD 1,200.00' },
    { name: 'South', percent: '10', left: 'CAD 90.00' },
  ];
  assert.equal(
    BILLED_STANDS.rest(rest),
    'Not billed yet: CAD 1,200.00 of North (40 % is billed) and CAD 90.00 of South (10 % is billed).',
  );
  assert.match(
    BILLED_STANDS.laterShares(['House', 'Barn'], ['issued bill B-2'], false),
    /agreed price of House and Barn is billed on issued bill B-2.*void that one/u,
  );
  const hidden = BILLED_STANDS.refused(
    'Cancel',
    { behind: 'sections', work: 'work orders' },
    null,
    false,
  );
  assert.doesNotMatch(hidden, /B-/u);
  assert.match(hidden, /ask someone who may open bills/u);
  assert.match(hidden, /Make the new work orders for it first/u);
  assert.doesNotMatch(hidden, /credit/u, 'a credit this app does not have');
});

test('a yes to the rest needs its figures and a reason', () => {
  assert.deepEqual(billedRestYes({ seen: 'a', reason: ' Stopped ' }), {
    seen: 'a',
    reason: 'Stopped',
  });
  for (const no of [
    null,
    'a',
    {},
    { seen: 'a', reason: ' ' },
    { reason: 'Stopped' },
    { seen: 'a', reason: 'x'.repeat(201) },
    { seen: 'a', reason: 'Stopped', more: 1 },
  ])
    assert.equal(billedRestYes(no), null, JSON.stringify(no));
  const kept = restKept(
    [{ name: 'North', percent: '40', left: 'CAD 1,200.00' }],
    'Stopped',
  );
  assert.equal(
    restKeptWords(kept),
    'A part of an agreed price will never be billed: Stopped',
  );
  assert.doesNotMatch(restKeptWords('broken'), /broken/u);
});
