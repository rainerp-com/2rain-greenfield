/**
 * BOOKING-EDGES-1, review round 1 (B1): the order in which an owner makes two
 * changes decides nothing. A rule on a move and a linked step on the same move
 * give one design; a step taken off leaves the rule; and a design in which two
 * records wait for each other is refused when drafted and when compiled.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { compiledMoveConditions } from '../../packages/canonical-model/src/move-condition.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
} from '../../packages/customization/src/apply.js';
import { moveConditionLines } from '../../packages/customization/src/guard-move.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { composeThreeInOne, TYPES } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app';
// Read inside each test: a design that cannot be made is that test's failure.
const composed = composeThreeInOne;
const chain = () => composed().changes.map((change) => change.patch);
const apply = (...more: unknown[]) =>
  applyCustomizationPatches(composed().base, [
    ...chain(),
    ...(more as CustomizationPatch[]),
  ]);
const authored = (outcome: ReturnType<typeof apply>) => {
  assert.equal(
    outcome.status,
    'applied',
    JSON.stringify(outcome).slice(0, 400),
  );
  return (outcome as { authored: Row }).authored;
};

const JOB = `${NS}:entity.${TYPES.job}`;
const UNIT_LINK = `${NS}:relation.${TYPES.job}_fleet_unit`;
/** Every job move, with what it still waits for once compiled. */
const waitsOf = (of: Row) => {
  const machine = (of.stateMachines as Row[]).find(
    (m) => (m.entity as Row).targetId === JOB,
  )!;
  return Object.fromEntries(
    (machine.transitions as Row[]).map((t) => [
      t.label,
      compiledMoveConditions(of, machine as never, t)?.length ?? 0,
    ]),
  );
};
const placed = (name: string) =>
  composed().changes.findIndex((change) => change.name === name);
const RULE_AT = () =>
  placed('A job does not close while its unit is in repair');
const STEP_AT = () => placed('Take unit in moves the unit too');
const GIVE = 'Return unit to service';
const closeRule = () => chain()[RULE_AT()]!;
/** The same changes, with this rule before the two linked steps. */
const ruleFirst = (rule: unknown) => {
  const rest = chain().filter((_, index) => index !== RULE_AT());
  return applyCustomizationPatches(composed().base, [
    ...rest.slice(0, STEP_AT()),
    rule as CustomizationPatch,
    ...rest.slice(STEP_AT()),
  ]);
};

test('a rule on a move and a linked step on it give the same design, whichever came first', () => {
  const first = authored(ruleFirst(closeRule()));
  assert.equal(
    waitsOf(first)[GIVE],
    0,
    'the job waits for the unit it alone can bring back',
  );
  assert.deepEqual(waitsOf(first), waitsOf(composed().authored));
  assert.deepEqual(waitsOf(first), {
    Open: 0,
    Close: 1,
    Cancel: 0,
    'Take unit in': 0,
    [GIVE]: 0,
  });
  assert.deepEqual(first.stateMachines, composed().authored.stateMachines);
});

test('taking the step off keeps the owner’s rule on that move, and says so', () => {
  const off = authored(
    apply({ kind: 'addLinkedStep', entity: JOB, action: GIVE, remove: true }),
  );
  assert.equal(
    waitsOf(off)[GIVE],
    1,
    'the rule was dropped with the step: the job closes while its unit is in repair',
  );
  assert.deepEqual(
    moveConditionLines(composed().authored as never, off as never),
    [
      `Close and ${GIVE} on Jobs is refused while the linked Fleet units is not Available. A Jobs that links to none is not affected.`,
    ],
  );
  const without = authored(
    applyCustomizationPatches(composed().base, chain().slice(0, RULE_AT())),
  );
  assert.deepEqual(
    moveConditionLines(without as never, composed().authored as never),
    [
      `Close on Jobs is refused while the linked Fleet units is not Available. A Jobs that links to none is not affected. ${GIVE} on Jobs does not wait: its own linked step makes the Fleet units Available. If that step is taken off, it waits too.`,
    ],
  );
});

test('a rule that stops the giving-back move itself is refused in either order, naming both changes', () => {
  const always = {
    kind: 'guardMove',
    entity: JOB,
    action: 'Close',
    requires: { kind: 'linkedIn', link: UNIT_LINK, states: ['Available'] },
  };
  const said = (outcome: ReturnType<typeof apply>) => {
    assert.equal(outcome.status, 'refused', 'a dead end was accepted');
    return (outcome as { message: string }).message;
  };
  const after = said(apply(always));
  assert.equal(said(ruleFirst(always)), after);
  assert.equal(
    after,
    `“${GIVE}” on Jobs waits until the linked Fleet units is Available, but the linked step of “${GIVE}” on Jobs is what lets the Fleet units go from In repair. Neither could ever be done. Make the rule leave out a record with no Fleet units linked: then it does not stop the action that brings the Fleet units there itself.`,
  );
});

test('the compiler refuses the dead end too, whatever wrote it', () => {
  // The rule as it would stand, had nobody looked when it was drafted.
  const always = authored(
    applyCustomizationPatches(composed().base, [
      ...chain().slice(0, STEP_AT()),
      {
        kind: 'guardMove',
        entity: JOB,
        action: 'Close',
        requires: { kind: 'linkedIn', link: UNIT_LINK, states: ['Available'] },
      },
    ]),
  );
  const tampered = structuredClone(composed().authored);
  tampered.formulaRules = always.formulaRules;
  assert.throws(
    () =>
      nextPlatformRelease(
        readCompiledRelease('apps/web/release/app.compiled'),
        tampered,
        customPermissionBindings(tampered),
      ),
    /“Return unit to service” on Jobs waits until the linked Fleet units is Available, but/u,
    'the compiler accepted a design in which two records wait for each other',
  );
});
