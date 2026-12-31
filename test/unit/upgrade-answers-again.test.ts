import assert from 'node:assert/strict';
import test from 'node:test';

import {
  answerKept,
  answersNew,
  parseCustomizationPatch,
  withAnswers,
  type UpgradeAnswer,
} from '../../packages/customization/src/index.js';
import {
  answered,
  answeredMembers,
  answersKnownTo,
} from '../../packages/customization/src/upgrade-answers.js';

/** UPGRADE-REPAIR-1: one place answered in more than one version of ours. Each
 * later change of the company speaks of a stage by the name it had when that
 * change was made. */
const OVEN = 'northstar.app:entity.custom_oven';
const id = (n: number) => `00000000-0000-4000-8000-00000000000${String(n)}`;
const parsed = (change: unknown) => {
  const made = parseCustomizationPatch(change);
  assert.ok(made.status === 'parsed', JSON.stringify(made));
  return made.patch;
};
const stages = (label: string) => ({
  kind: 'extendLifecycle',
  entity: OVEN,
  states: [{ label }],
  transitions: [{ from: 'Hot', to: label, label: `To ${label}` }],
});
const step = (from: string, label: string) => ({
  kind: 'extendLifecycle',
  entity: OVEN,
  states: [],
  transitions: [{ from, to: 'Hot', label }],
});
const answer = (label: string): UpgradeAnswer => ({
  patchId: id(0),
  member: 0,
  findings: [{ code: 'ID_COLLISION', subject: 'x' }],
  from: 'a'.repeat(64),
  answer: { do: 'change', to: stages(label) },
});
const froms = (
  chain: readonly unknown[],
  answers: readonly UpgradeAnswer[],
): unknown[] =>
  answeredMembers(
    chain.map(parsed),
    chain.map((_, index) => id(index)),
    answered(answers),
  )
    .slice(1)
    .map(
      ([patch]) =>
        (patch as ReturnType<typeof step> & object).transitions[0]!.from,
    );

test('a place that is answered again in a later version is new, and every later change means what it said', () => {
  // "Ready" is made, and a step from it. A new version brings its own: it is
  // called "Packed" now, and the next step is drafted from "Packed".
  const first = answerKept(answer('Packed'), [], 2);
  const live = withAnswers([], [first]);
  const chain = [
    stages('Ready'),
    step('Ready', 'Back'),
    step('Packed', 'Undo'),
  ];
  assert.deepEqual(froms(chain, live), ['Packed', 'Packed']);
  // The company makes a stage "Ready" of its own later: that is another one.
  assert.deepEqual(
    froms([...chain, step('Ready', 'Again')], live),
    ['Packed', 'Packed', 'Ready'],
    'a later change was read as if it were older than the answer',
  );

  // The next version brings "Packed" as well, and the same place is answered.
  const second = answerKept(answer('Wrapped'), live, 3);
  const now = withAnswers(live, [second]);
  assert.equal(now.length, live.length);
  assert.deepEqual(
    answersNew(now, live),
    [second],
    'the second answer to one place is not seen',
  );
  assert.deepEqual(answersNew(live, live), []);
  assert.deepEqual(froms(chain, now), ['Wrapped', 'Wrapped']);
  assert.deepEqual(
    froms([...chain, step('Wrapped', 'Later'), step('Packed', 'Own')], now),
    ['Wrapped', 'Wrapped', 'Wrapped', 'Packed'],
  );
  // What a change with this number knew of it.
  const known = (index: number) =>
    answersKnownTo(index, now).map(({ answer: one }) =>
      one.do === 'change'
        ? (one.to as ReturnType<typeof stages>).states[0]!.label
        : null,
    );
  assert.deepEqual([1, 2, 3].map(known), [[], ['Packed'], ['Wrapped']]);
});
