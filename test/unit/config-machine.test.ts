/**
 * CHECK-MACHINE-1: the making of worlds by chance, the taking away, and the
 * comparing. Without a database: the walk itself is run by hand
 * (`test/postgres/config-machine.proof.ts`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { ConfigReport } from '../../packages/canonical-model/src/config-check.js';
import { judged } from '../helpers/config-machine-judge.js';
import {
  changesOf,
  namesOf,
  sizeOf,
  smallerOnes,
  tagOf,
  worldOf,
  type World,
} from '../helpers/config-machine-make.js';
import type { Map_, Pressed } from '../helpers/config-machine-map.js';
import { taken } from '../helpers/config-machine-taken.js';

test('the same number is the same world, and another one is another', () => {
  const some = Array.from({ length: 300 }, (_, at) => at);
  const worlds = some.map((one) => JSON.stringify(worldOf(one)));
  assert.deepEqual(
    some.map((one) => JSON.stringify(worldOf(one))),
    worlds,
  );
  assert.ok(new Set(worlds).size > 290);
});

test('a world under two names is the same but for the names', () => {
  for (const number of [3, 12, 21, 40]) {
    const said = (tag: string) =>
      JSON.stringify(changesOf(worldOf(number), tag));
    assert.equal(said('xq').replaceAll('xq', 'zz'), said('zz'));
  }
  assert.deepEqual([0, 25, 26, 701, 702].map(tagOf), [
    'a',
    'z',
    'aa',
    'zz',
    'aaa',
  ]);
});

test('every kind of part comes, and Customize takes nearly all of them', () => {
  const kinds = new Set<string>();
  let refused = 0;
  let parts = 0;
  for (let number = 0; number < 15; number += 1) {
    const made = taken(worldOf(number), tagOf(number));
    refused += made.refused.length;
    parts += made.world.parts.length;
  }
  for (let number = 0; number < 600; number += 1)
    for (const { part } of worldOf(number).parts) kinds.add(part);
  assert.equal(kinds.size, 18);
  assert.ok(refused * 6 < parts, `${String(refused)} of ${String(parts)}`);
});

test('what is taken away makes a world less, and leaves nothing hanging', () => {
  for (let number = 0; number < 15; number += 1) {
    const { world } = taken(worldOf(number), 'q');
    for (const less of smallerOnes(world)) {
      assert.ok(sizeOf(less) < sizeOf(world));
      const letters = less.parts.flatMap((one) =>
        one.part === 'type' ? [one.type] : [],
      );
      for (const part of less.parts)
        if ('type' in part)
          assert.ok(letters.includes(part.type.replace(/_lines$/u, '')));
    }
  }
});

/** One record type with two stages, and somebody who came to the second. */
const small: World = {
  parts: [
    { part: 'type', type: 'a', boxes: [] },
    {
      part: 'stages',
      type: 'a',
      moves: [
        ['One', 'Two'],
        ['Two', 'Three'],
      ],
      locked: [],
    },
  ],
};
const one = (stage: string) => [
  { name: 'a0', type: 'a', stage, archived: false, boxes: {}, links: {} },
];
const pressed: readonly Pressed[] = [
  {
    from: '',
    does: { do: 'make', type: 'a', boxes: {}, links: {} },
    who: 'owner',
    said: 'succeeded',
    to: 'One',
  },
  ...['One', 'Two'].map((from): Pressed => ({
    from,
    does: { do: 'edit', on: 'a0', boxes: { Name: 'Other' } },
    who: 'owner',
    said: 'succeeded',
    to: from,
  })),
  {
    from: 'One',
    does: { do: 'move', on: 'a0', move: ['One', 'Two'] },
    who: 'owner',
    said: 'succeeded',
    to: 'Two',
  },
];
const last = (ok: boolean): Pressed => ({
  from: 'Two',
  does: { do: 'move', on: 'a0', move: ['Two', 'Three'] },
  who: 'owner',
  said: ok ? 'succeeded' : 'REFUSED: no',
  ...(ok ? { to: 'Three' } : {}),
});
const map = (ok: boolean, open: readonly string[] = []): Map_ => ({
  states: new Map([
    ['', []],
    ...['One', 'Two', 'Three'].map((stage) => [stage, one(stage)] as const),
  ]),
  pressed: [...pressed, last(ok)],
  open: new Set(open),
  presses: 5,
});
const report = (
  verdict: 'holds' | 'doesNotHold',
  more: Partial<ConfigReport> = {},
) =>
  ({
    types: new Map([[namesOf('q').entity('a'), verdict]]),
    findings: [],
    hints: [],
    can: [],
    ...more,
  }) as unknown as ConfigReport;
const kinds = (...from: Parameters<typeof judged>) =>
  judged(...from).map(
    ({ kind, of, sure }) => `${kind} ${of}${sure ? '' : ', to look at'}`,
  );

test('“nothing found”, and an act is never done: a find', () => {
  assert.deepEqual(kinds(small, 'q', map(true), report('holds')), []);
  assert.deepEqual(kinds(small, 'q', map(false), report('holds')), [
    'never a Two>Three',
    'stuck a at Two',
  ]);
  // Told as a fault, it is no find.
  assert.deepEqual(kinds(small, 'q', map(false), report('doesNotHold')), []);
  // Something was left untried there: nobody knows yet.
  assert.deepEqual(kinds(small, 'q', map(false, ['Two']), report('holds')), [
    'never a Two>Three, to look at',
    'stuck a at Two, to look at',
  ]);
});

test('a fault is told, and everybody gets through: a find', () => {
  const fault = report('doesNotHold', {
    findings: [
      {
        answer: 'doesNotHold',
        question: 'when',
        block: 'stage',
        subject: `northstar.app:operation.custom_${namesOf('q').move('a', ['Two', 'Three'])}`,
        story: 'It never goes.',
        cure: '',
      },
    ],
  });
  assert.deepEqual(kinds(small, 'q', map(true), fault), ['alarm a Two>Three']);
  assert.deepEqual(kinds(small, 'q', map(false), fault), []);
});
