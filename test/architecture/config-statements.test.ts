/**
 * CONFIG-1 section 3 (proof): a new kind of block says what it needs and gives,
 * or this fails. Decided from the designs that the parts of
 * `part-pairs-parts.ts` make, so nobody keeps a second list of kinds: a part of
 * a design that no block states and that is not left by somebody's decision
 * (`BY_HAND`) is red. A new condition of an action does not compile without its
 * entry in `CONDITION_ASKS`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  configBlocks,
  dropConfigBlock,
  registerConfigBlock,
} from '../../packages/canonical-model/src/config-contract.js';
import {
  checkConfig,
  unstated,
} from '../../packages/canonical-model/src/config-check.js';
import { hireBase } from '../helpers/company-rule-fixture.js';
import { BY_HAND, kindsStand } from '../helpers/config-kinds.js';

test('every place of a design is stated by a block, or left by a decision', () => {
  const { kinds, unknown } = kindsStand();
  assert.deepEqual(unknown, []);
  assert.ok(kinds.length > 100);
  // What is left by hand is only what is really there.
  const said = new Set(configBlocks().flatMap(({ reads }) => reads));
  assert.deepEqual(
    Object.keys(BY_HAND).filter((place) => said.has(place)),
    [],
  );
});

test('a new section, a new key and a new condition are "not known" until a block states them', () => {
  const design = structuredClone(hireBase()) as Record<string, never> &
    Record<string, unknown>;
  const more = () =>
    unstated(design)
      .map(({ subject }) => subject)
      .filter((one) => !(one in BY_HAND));
  assert.deepEqual(more(), []);
  design.moonPhases = [{ moonId: 'full' }] as never;
  const [operation] = design.operations as unknown as Record<string, unknown>[];
  operation!.byMoonlight = true;
  const machine = (
    design.stateMachines as unknown as { transitions: object[] }[]
  )[0]!;
  Object.assign(machine.transitions[0]!, {
    conditions: [{ kind: 'moonIsFull', otherwise: 'refuse' }],
  });
  assert.deepEqual(more().sort(), [
    'moonPhases',
    'operations.byMoonlight',
    'stateMachines.transitions.conditions.moonIsFull',
  ]);
  assert.ok(
    checkConfig(design).findings.some(
      ({ answer, subject }) =>
        answer === 'notKnown' && subject === 'moonPhases',
    ),
  );
  registerConfigBlock({
    block: 'moon',
    reads: ['moonPhases'],
    states: () => ({}),
  });
  try {
    assert.ok(!more().includes('moonPhases'));
  } finally {
    dropConfigBlock('moon');
  }
});
