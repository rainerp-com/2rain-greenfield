/**
 * PICK-2: taking back what a press made, as choices, without a database: what the
 * check finds in the contract, that each button is read as the way it was made for,
 * that the contract and the statement of the same button ask for the same, and, on
 * records that are made up, which press it is, what is left as it is, and in which
 * order it asks. The rows are held in `record-make-undo-equals.test.ts`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  BehaviorRefusal,
  checkAct,
  heldBehaviors,
} from '../../packages/canonical-model/src/act-behavior.js';
import { statedMake } from '../../packages/canonical-model/src/config-blocks-flow.js';
import {
  TAKE_BACK,
  takeBack,
  takingBackOf,
  type MadeByPress,
  type ReadPress,
  type TakingBack,
} from '../../packages/canonical-model/src/record-make-undo-behavior.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import {
  designOf,
  entity,
  link,
  operation,
  stages,
  type,
} from '../helpers/config-made-up.js';
import { copied, makes, state } from '../helpers/config-flow.js';
import {
  ends,
  STEP_WAY,
  UNDO_WAYS,
  undoDesign,
  undoes,
} from '../helpers/record-make-undo-designs.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const design = designOf(undoDesign());
const EVERY = [...UNDO_WAYS, STEP_WAY];
const buttonOf = (undo: string) =>
  (design.documentGenerations as Row[]).find(
    ({ operationId }) => operationId === operation(undo),
  )!;

test('the check finds what nobody is told before the press, and nothing else', () => {
  const { faults, combinations } = checkAct(TAKE_BACK);
  assert.deepEqual(
    faults.map(({ fault, value, smallest }) => [fault, value, smallest]),
    [
      ['hidden must', 'opened', {}],
      ['hidden must', 'standing', {}],
      ['hidden must', 'alone', { undoes: 'button' }],
      ['hidden must', 'stage', { undoes: 'action' }],
      ['hidden must', 'untouched', {}],
      ['hidden must', 'callOff', {}],
    ],
  );
  assert.equal(combinations, 3);
});

test('each button is read as the way that it was made for', () => {
  for (const way of EVERY) {
    const back = takingBackOf(design, buttonOf(way.undo));
    assert.deepEqual(back.chosen, { undoes: way.undoes }, way.name);
    assert.equal(back.press, operation(way.press));
    assert.deepEqual(back.types, [
      {
        entityId: entity(way.made),
        over: [state(`${way.made}_off`)],
        callOffs: [
          ['call_off', 'written'],
          ['tear_up', 'signed'],
        ].map(([does, from]) => ({
          operationId: operation(`${way.made}_action_${does!}`),
          from: state(`${way.made}_${from!}`),
          to: state(`${way.made}_off`),
        })),
      },
    ]);
    assert.deepEqual(
      back.back,
      way.undoes === 'action'
        ? {
            operationId: operation('market_action_not_yet'),
            from: state('market_running'),
            to: state('market_planned'),
          }
        : undefined,
    );
  }
  assert.throws(
    () => takingBackOf(design, { label: 'B', target: { kind: 'create' } }),
    /“B” takes nothing back: create/u,
  );
});

test('of two types that one action makes, the one that names the other goes first', () => {
  const makesOne = (made: string) => [
    makes(
      'shop',
      `Make ${made}`,
      made,
      'shop',
      copied('shop', made, [['name', 'name']]),
      {
        repeat: 'once',
      },
    ),
    {
      ...{ kind: 'addLinkedStep', entity: entity('shop'), action: 'Open' },
      operation: operation(`shop_${made}_generate`),
    },
  ];
  const shop = designOf([
    type('Shop'),
    stages('shop', ['Shut', 'Running', 'Open'], ['Running', 'Shut', 'Not yet']),
    ...['apron', 'tag'].flatMap((made) => [
      type(made.replace(/^./u, (one) => one.toUpperCase())),
      link(made, 'Shop', 'shop'),
      ends(made),
    ]),
    link('tag', 'Apron', 'apron'),
    ...makesOne('apron'),
    ...makesOne('tag'),
    undoes('shop', 'Undo', 'shop_action_open', 'shop_action_not_yet'),
  ]);
  const button = (shop.documentGenerations as Row[]).find(
    (one) => (one.target as Row).kind === 'takeBack',
  );
  assert.deepEqual(
    takingBackOf(shop, button).types.map(({ entityId }) => entityId),
    [entity('tag'), entity('apron')],
  );
});

test('the contract asks for what is stated of the button, and the other way round', () => {
  /** What is stated, by the value of the contract that it speaks of. */
  const words: readonly (readonly [string, RegExp])[] = [
    ['standing', /needs a .* that “.*” made, and that stands where it began$/u],
    ['stage', /^the record has to stand where “.*” led it$/u],
    ['untouched', /^nothing may have happened with what “.*” made/u],
    ['alone', /only what “.*” was pressed for by itself/u],
    ['reason', /asks why, and that has to be said$/u],
  ];
  for (const way of EVERY) {
    const button = buttonOf(way.undo);
    const stated = statedMake(design, button)!.needs.map(
      ({ says, refusal }) => {
        assert.equal(refusal, SAID);
        const [known] = words.filter(([, like]) => like.test(says));
        return known?.[0] ?? says;
      },
    );
    const held = heldBehaviors(
      TAKE_BACK,
      takingBackOf(design, button).chosen,
    ).needs.map(({ value }) => value);
    // The page gives the first two. That a page opens is asked of the person, by
    // the rights that stand with the act. What calls one off from where it began
    // is there by the design, and nothing else stands untouched.
    assert.deepEqual(
      held.filter((one) => !stated.includes(one)),
      [
        ...['record', 'read', 'opened'],
        // Of a button that makes one for each linked record it is not stated: the
        // new record links there, and not to the one that it is pressed on.
        ...(way.undoes === 'buttonForLinked' ? ['standing'] : []),
        'callOff',
      ],
      way.name,
    );
    assert.deepEqual(
      stated.filter((one) => !held.includes(one)),
      // An action is never pressed as a part of another one.
      way.undoes === 'action' ? ['alone'] : [],
      way.name,
    );
  }
});

// ------------------------------------------------------- made-up presses

const undoOf = (undoes: TakingBack['chosen'][string]): TakingBack => ({
  ...{ label: 'Undo', press: 'press', chosen: { undoes } },
  types: [
    {
      entityId: 'note',
      over: ['off', 'void'],
      callOffs: [{ operationId: 'note.off', from: 'new', to: 'off' }],
    },
    {
      entityId: 'box',
      over: ['off'],
      callOffs: [
        { operationId: 'box.off', from: 'new', to: 'off' },
        { operationId: 'box.break', from: 'shut', to: 'off' },
      ],
    },
  ],
  ...(undoes === 'action'
    ? { back: { operationId: 'back', from: 'run', to: 'plan' } }
    : {}),
});
const one = (
  entityId: string,
  recordId: string,
  more: Partial<MadeByPress> = {},
): MadeByPress => ({
  ...{ entityId, recordId, stage: 'new', opens: true, archived: false },
  ...{ since: [], ...more },
});
const press = (
  made: readonly MadeByPress[],
  more: Partial<ReadPress> = {},
): ReadPress => ({ made, partOfAnother: false, ...more });
const back = (
  undoes: string,
  presses: readonly ReadPress[],
  { stage = 'run', reason = 'A reason' as unknown } = {},
) =>
  takeBack(undoOf(undoes), {
    record: { recordId: 'record', stage },
    presses: async () => presses,
    reason,
  });
const no = async (work: Promise<unknown>, value: string) =>
  assert.rejects(work, (error) => {
    assert.ok(error instanceof BehaviorRefusal, String(error));
    assert.deepEqual([error.code, error.value], [SAID, value]);
    return true;
  });

test('the last press of which something stands, each by its own action, whoever names another first', async () => {
  assert.deepEqual(
    await back('button', [
      press([
        one('box', 'b0', { stage: 'off' }),
        one('note', 'n0', { stage: 'void' }),
      ]),
      press([
        one('box', 'b1'),
        one('box', 'b2', { stage: 'off', since: ['called off'] }),
        one('box', 'b3', { stage: 'shut' }),
        one('note', 'n1'),
      ]),
      press([one('box', 'b4')]),
    ]),
    {
      records: [
        ...[{ entityId: 'note', recordId: 'n1', by: 'note.off', stage: 'off' }],
        ...[{ entityId: 'box', recordId: 'b1', by: 'box.off', stage: 'off' }],
        ...[{ entityId: 'box', recordId: 'b3', by: 'box.break', stage: 'off' }],
      ],
      already: ['b2'],
    },
  );
});

test('an action is undone only from the stage that it led to, and leads back', async () => {
  const move = { from: 'plan', to: 'run' };
  const made = [press([one('box', 'b1')], { move })];
  assert.deepEqual((await back('action', made)).back, {
    ...{ by: 'back', stage: 'plan' },
  });
  await no(back('action', made, { stage: 'plan' }), 'stage');
  await no(back('action', made, { stage: 'over' }), 'stage');
  // The action came from elsewhere, or led elsewhere: this one leads not back.
  for (const other of [
    { from: 'other', to: 'run' },
    { from: 'plan', to: 'other' },
  ])
    await no(
      back('action', [press([one('box', 'b1')], { move: other })]),
      'stage',
    );
  await no(back('action', [press([one('box', 'b1')])]), 'stage');
});

test('it asks in the order of the button, and never for what it does not need', async () => {
  const worst = press(
    [
      one('box', 'b1', { opens: false, since: ['changed'], stage: 'lost' }),
      one('box', 'b2', { since: ['named'] }),
    ],
    { partOfAnother: true },
  );
  const bad = { reason: ' ', stage: 'over' };
  await no(back('button', [worst], bad), 'opened');
  const opened = worst.made.map((made) => ({ ...made, opens: true }));
  await no(back('button', [{ ...worst, made: opened }], bad), 'alone');
  await no(back('action', [{ ...worst, made: opened }], bad), 'stage');
  await no(back('button', [press(opened)], bad), 'untouched');
  const lost = opened.map((made) => ({ ...made, since: [] }));
  await no(back('button', [press(lost)], bad), 'callOff');
  await no(back('button', [press([one('box', 'b1')])], bad), 'reason');
  for (const none of [null, '', '  '])
    await no(
      back('button', [press([one('box', 'b1')])], { reason: none }),
      'reason',
    );
  // Nothing was pressed, or nothing of it stands.
  await no(back('button', []), 'standing');
  await no(back('button', [press([])]), 'standing');
  const gone = one('box', 'b1', { stage: 'off' });
  await no(back('button', [press([gone])]), 'standing');
  // An archived one is over, and has no page: that is asked first, also of a
  // later press than the one that would be undone.
  const filed = { ...gone, stage: null, archived: true, opens: false };
  await no(back('button', [press([filed])]), 'opened');
  await no(
    back('button', [press([filed]), press([one('box', 'b2')])]),
    'opened',
  );
  // Not of an earlier one.
  assert.deepEqual(
    (await back('button', [press([one('box', 'b2')]), press([filed])])).records
      .length,
    1,
  );
});
