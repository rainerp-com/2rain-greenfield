/**
 * PICK-2: moving lines to another record, as choices, without a database: what the
 * check finds in the contract, what each button asks of both records, that the
 * contract and the statement of the same button ask for the same, and, on records
 * that are made up, the numbers, what is alike, and in which order it asks. The
 * rows themselves are held in `record-line-move-equals.test.ts`.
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
  lineMovingOf,
  MOVE_LINES,
  moveLines,
  type LineMoving,
  type ReadBox,
  type ReadForMoving,
  type ReadLine,
} from '../../packages/canonical-model/src/record-line-move-behavior.js';
import type { Row } from '../helpers/company-rule-fixture.js';
import { state } from '../helpers/config-flow.js';
import {
  designOf,
  entity,
  field,
  operation,
  relation,
} from '../helpers/config-made-up.js';
import {
  buttonOf,
  lineMoveDesign,
  MOST,
} from '../helpers/record-line-move-designs.js';

const SAID = 'SEMANTIC_OPERATION_INPUT_INVALID';
const design = designOf(lineMoveDesign());
const button = (of: string) =>
  (design.documentGenerations as Row[]).find(
    ({ operationId }) => operationId === operation(buttonOf(of)),
  )!;

test('the check finds what no page says before the press, and nothing else', () => {
  const { faults, combinations } = checkAct(MOVE_LINES);
  assert.deepEqual(
    faults.map(({ fault, value, smallest }) => [fault, value, smallest]),
    [
      ['hidden must', 'here', {}],
      ['hidden must', 'few', {}],
      ['hidden must', 'open', { into: 'another' }],
      ['hidden must', 'still', {}],
      ['hidden must', 'free', {}],
      ['hidden must', 'room', { into: 'another' }],
    ],
  );
  assert.equal(combinations, 2);
});

test('what a button asks of both records, and what a new one takes over', () => {
  assert.deepEqual(lineMovingOf(design, button('crate')), {
    label: 'Move crate',
    entityId: entity('crate'),
    stages: [state('crate_open')],
    tables: [
      {
        relationId: relation('crate_lines_parent'),
        entityId: entity('crate_lines'),
        most: MOST,
      },
      {
        relationId: relation('crate_labels_parent'),
        entityId: entity('crate_labels'),
        by: relation('crate_labels_thing'),
      },
    ],
    alike: [
      { id: relation('crate_buyer'), filled: true },
      { id: field('crate_colour'), filled: false },
      // Its lines work their price out from it.
      { id: field('crate_rate'), filled: false },
    ],
    copies: [
      relation('crate_buyer'),
      ...['colour', 'rate', 'size', 'weight'].map((one) =>
        field(`crate_${one}`),
      ),
    ],
    name: field('crate_name'),
  });
  assert.deepEqual(lineMovingOf(design, button('sack')), {
    ...{ label: 'Move sack', entityId: entity('sack') },
    tables: [
      {
        relationId: relation('sack_lines_parent'),
        entityId: entity('sack_lines'),
      },
    ],
    ...{ alike: [], copies: [], name: field('sack_name') },
  });
  assert.throws(
    () => lineMovingOf(design, { label: 'B', target: { kind: 'create' } }),
    /“B” moves no lines: create/u,
  );
});

test('the contract asks for what is stated of the button, and the other way round', () => {
  /** What is stated, by the value of the contract that it speaks of. */
  const words: readonly (readonly [string, RegExp])[] = [
    ['ticked', /needs at least one line, and somebody who ticks it$/u],
    ['few', /moves at most 100 lines at once, with what goes along$/u],
    ['open', /^the other .* has to be of the same company, stand in a stage/u],
    [
      'room',
      /^the other .* has at most 6 Things afterwards, because “How many”/u,
    ],
    ['free', /^a line that something stands on stays/u],
    ['name', /^the new .* needs a name$/u],
  ];
  for (const of of ['crate', 'sack']) {
    const made = statedMake(design, button(of))!;
    const moving = lineMovingOf(design, button(of));
    const known = (needs: typeof made.needs) =>
      needs.map(({ says, refusal }) => {
        assert.equal(refusal, SAID);
        return words.find(([, like]) => like.test(says))?.[0] ?? says;
      });
    const held = (into: string) =>
      heldBehaviors(MOVE_LINES, { into }).needs.map(({ value }) => value);
    const stated = known([...made.needs, ...made.apart!.needs]);
    const all = new Set([...held('another'), ...held('new')]);
    assert.deepEqual(
      stated.filter((one) => !all.has(one)),
      [],
      of,
    );
    // The page gives the first two and offers the records there are; a line that
    // is not here any more was there when the page was read; and what stands on a
    // whole record is stated with its lines, where something can stand there.
    assert.deepEqual(
      [...all].filter((one) => !stated.includes(one)),
      [
        ...['record', 'read', 'here', 'other', 'still'],
        ...(of === 'sack' ? ['free', 'room'] : []),
      ],
      of,
    );
    // What goes into a new record, and into which box its name is typed.
    const [into] = made.apart!.alsoMakes;
    assert.deepEqual(
      into!.copies!.map(({ to }) => to).sort(),
      [...moving.copies].sort(),
    );
    assert.deepEqual(into!.gives, [{ to: moving.name }]);
  }
});

// ------------------------------------------------------ made-up records

const MOVING: LineMoving = {
  ...{ label: 'Move', entityId: 'box', stages: ['open', 'half'] },
  tables: [
    { relationId: 'things', entityId: 'thing', most: 4 },
    { relationId: 'labels', entityId: 'label', by: 'of' },
  ],
  alike: [
    { id: 'buyer', filled: true },
    { id: 'colour', filled: false },
  ],
  ...{ copies: ['buyer', 'colour', 'size'], name: 'name' },
};
const line = (
  recordId: string,
  by?: string,
  more: Partial<ReadLine> = {},
): ReadLine => ({
  ...{ recordId, relationId: by === undefined ? 'things' : 'labels' },
  ...{ by: by ?? null, holds: false, stays: false, ...more },
});
const box = (recordId: string, more: Partial<ReadBox> = {}): ReadBox => ({
  ...{ recordId, company: 'here', stage: 'open', held: false },
  values: { buyer: 'b', colour: 'red', size: 'big', word: 'own' },
  ...{ lines: [], highest: {}, ...more },
});
const from = box('from', {
  lines: [
    line('t1'),
    line('t2'),
    line('l1', 't2'),
    line('l2', 't1'),
    line('l3', ''),
  ],
  highest: { things: '2', labels: '3' },
});
const to = (there: ReadBox | undefined, chosen = 'to') => ({
  other: { chosen, ...(there ? { read: there } : {}) },
});
const no = async (read: Partial<ReadForMoving>, value: string) =>
  assert.rejects(
    moveLines(MOVING, { record: from, ticked: ['t1'], ...read }),
    (error) => {
      assert.ok(error instanceof BehaviorRefusal, String(error));
      assert.deepEqual([error.code, error.value], [SAID, value]);
      return true;
    },
  );

test('lines keep their order and get the next numbers there, each table its own', async () => {
  const there = box('to', {
    lines: [line('t9')],
    // The highest there ever was, also of a line that is gone.
    highest: { things: '12', labels: undefined },
  });
  assert.deepEqual(
    await moveLines(MOVING, {
      record: from,
      ticked: ['t2', 't1'],
      ...to(there),
    }),
    {
      into: 'to',
      lines: [
        ...[{ recordId: 't1', relationId: 'things', number: '13' }],
        ...[{ recordId: 't2', relationId: 'things', number: '14' }],
        ...[{ recordId: 'l1', relationId: 'labels', number: '1' }],
        ...[{ recordId: 'l2', relationId: 'labels', number: '2' }],
      ],
      left: [],
    },
  );
  // Beyond what a number of the machine holds exactly, and with a place behind.
  const far = box('to', { highest: { things: '9007199254740993.50' } });
  assert.equal(
    (await moveLines(MOVING, { record: from, ticked: ['t1'], ...to(far) }))
      .lines[0]!.number,
    '9007199254740994',
  );
});

test('a new record: what both have alike, what is copied, its name, and numbers from one', async () => {
  const bare = { ...from, values: { ...from.values, colour: null, size: '' } };
  for (const [record, more] of [
    [from, { colour: 'red', size: 'big' }],
    [bare, {}],
  ] as const)
    assert.deepEqual(
      await moveLines(MOVING, { record, ticked: ['t2'], name: ' Next ' }),
      {
        made: { buyer: 'b', ...more, name: 'Next' },
        lines: [
          ...[{ recordId: 't2', relationId: 'things', number: '1' }],
          ...[{ recordId: 'l1', relationId: 'labels', number: '1' }],
        ],
        left: [],
      },
    );
  for (const name of [undefined, '', '  ']) await no({ name }, 'name');
});

test('a label that was booked where it is, is left; a thing that was, stops the press', async () => {
  const of = (...lines: readonly ReadLine[]) => ({ ...from, lines });
  const { lines, left } = await moveLines(MOVING, {
    record: of(line('t1'), line('l1', 't1', { stays: true }), line('l2', 't1')),
    ...{ ticked: ['t1'], name: 'Next' },
  });
  assert.deepEqual(
    [lines.map(({ recordId }) => recordId), left],
    [['t1', 'l2'], ['l1']],
  );
  const name = 'Next';
  await no(
    { name, record: of(line('t1', undefined, { stays: true })) },
    'free',
  );
  await no(
    { name, record: of(line('t1', undefined, { holds: true })) },
    'free',
  );
  // One that goes along holds what it belongs to; another one holds nothing.
  const held = line('l1', 't2', { holds: true });
  await no({ name, ticked: ['t2'], record: of(line('t2'), held) }, 'free');
  await moveLines(MOVING, {
    record: of(line('t1'), line('t2'), held),
    ...{ ticked: ['t1'], name },
  });
});

test('another record is open only where all of it is alike', async () => {
  const open = (more: Partial<ReadBox>, record: Partial<ReadBox> = {}) =>
    moveLines(MOVING, {
      ...{ record: { ...from, ...record }, ticked: ['t1'] },
      ...to(box('to', more)),
    });
  const values = (more: object) => ({ values: { ...from.values, ...more } });
  await open({ stage: 'half' });
  await open(values({ size: 'small', word: 'another' }));
  // Empty on both is alike, written either way; but for who it is for.
  await open(values({ colour: '' }), values({ colour: null }));
  for (const [there, here] of [
    [{ stage: 'shut' }],
    [{ stage: null }],
    [{ company: 'there' }],
    [{ recordId: 'from' }],
    [values({ colour: 'Red' })],
    [values({ colour: null })],
    [values({}), values({ colour: null })],
    [values({ buyer: 'c' })],
    [values({ buyer: null }), values({ buyer: null })],
  ] as const)
    await no(
      { ...to(box('to', there)), record: { ...from, ...(here ?? {}) } },
      'open',
    );
  await no(to(undefined), 'open');
});

test('it asks in the order of the button', async () => {
  const shut = box('to', { stage: 'shut', held: true, highest: {} });
  const bad = { record: { ...from, held: true }, ...to(shut) };
  await no({ ...bad, ticked: [] }, 'ticked');
  await no({ ...bad, ticked: ['t1', 'gone'] }, 'here');
  // A label is not ticked, it goes along.
  await no({ ...bad, ticked: ['t1', 'l3'] }, 'here');
  const many = Array.from({ length: 50 }, (_one, k) => line(`m${String(k)}`));
  const labelled = {
    ...from,
    lines: [
      ...many,
      ...many.map(({ recordId }) => line(`of ${recordId}`, recordId)),
      line('more', 'm0'),
    ],
  };
  const ticked = many.map(({ recordId }) => recordId);
  await no({ record: labelled, ticked, name: 'Next' }, 'few');
  const less = { ...labelled, lines: labelled.lines.slice(0, -1) };
  assert.equal(
    (await moveLines(MOVING, { record: less, ticked, name: 'Next' })).lines
      .length,
    100,
  );
  await no({ ...bad, ...to(undefined, '') }, 'other');
  await no(bad, 'open');
  await no({ ...bad, ...to(box('to')) }, 'still');
  await no(to(box('to', { held: true })), 'still');
  const full = { lines: ['a', 'b', 'c', 'd'].map((one) => line(one)) };
  const stuck = { ...from, lines: [line('t1', undefined, { stays: true })] };
  await no({ record: stuck, ...to(box('to', full)) }, 'free');
  await no(to(box('to', full)), 'room');
  // Labels are not counted by that total, and one less has room.
  await moveLines(MOVING, {
    ...{ record: from, ticked: ['t1'] },
    ...to(box('to', { lines: [...full.lines.slice(1), line('x', 'a')] })),
  });
});
