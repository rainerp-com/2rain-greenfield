/**
 * SETUP-CHECK-1: the list for new work. A new kind of block says what it needs
 * and gives, or it stands here. For now the list is GREEN: it prints how many
 * kinds, sections and conditions say nothing yet, and which, and the new faults
 * in the application we ship and in its ready-made company. In the check itself
 * a kind nobody states is “not known” from its first day, whatever stands here.
 *
 * Turning it red is this one constant.
 */
const LIST_IS_RED: boolean = false;

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  unstated,
} from '../../packages/canonical-model/src/config-check.js';
import {
  configBlocks,
  dropConfigBlock,
  namedKeys,
  natureOf,
  notKnownYet,
  registerConfigBlock,
  UNSAID,
} from '../../packages/canonical-model/src/config-contract.js';
import { CUSTOMIZATION_PATCH_KINDS } from '../../packages/customization/src/index.js';
import { hireBase } from '../helpers/company-rule-fixture.js';
import { listed, newWork, refusal } from '../helpers/config-new-work.js';
import { silentIn, sweep } from '../helpers/config-sweep.js';

test('the list for new work', (t) => {
  const work = newWork();
  t.diagnostic(`\n${listed(work)}`);
  assert.ok(work.kinds.length > 100);
  assert.equal(refusal(work, LIST_IS_RED), null);
});

/** A design with one more section, as a schema says it. */
const text = { def: { type: 'string' } };
const withMoon = {
  def: { type: 'object' },
  shape: {
    moonPhases: {
      def: {
        type: 'array',
        element: {
          def: { type: 'object' },
          shape: {
            moonId: text,
            shows: { def: { type: 'enum', entries: { a: 'full', b: 'new' } } },
          },
        },
      },
    },
  },
};
test('red, a kind nobody stated is told exactly what to write, and that one line lets it pass; green, nothing stops', () => {
  const work = () => ({
    silent: silentIn(sweep(withMoon, namedKeys())),
    newFaults: [],
  });
  assert.deepEqual(work().silent, ['moonPhases']);
  const said = refusal(work(), true);
  assert.match(said!, /config-blocks\.ts/u);
  assert.match(said!, /^ {2}\['moonPhases', 'why it is not known yet'\],$/mu);
  assert.equal(refusal(work(), false), null);
  notKnownYet('moonPhases', 'nobody has pressed it yet');
  try {
    assert.deepEqual(work().silent, []);
  } finally {
    dropConfigBlock('moonPhases');
  }
  // A new key inside a known kind, and a new answer of a known list, as well.
  registerConfigBlock({
    ...{ block: 'moon', reads: { moonPhases: 'shows=full' } },
    states: () => ({}),
  });
  try {
    assert.deepEqual(work().silent, [
      'moonPhases.moonId',
      'moonPhases.shows=new',
    ]);
  } finally {
    dropConfigBlock('moon');
  }
  assert.match(
    refusal({ silent: [], newFaults: ['a | what | b'] }, true)!,
    /a \| what \| b/u,
  );
  assert.equal(refusal({ silent: [], newFaults: [] }, true), null);
});

test('a new section, a new key and a new condition are "not known" in the check until a block states them', () => {
  const design = structuredClone(hireBase()) as Record<string, never> &
    Record<string, unknown>;
  const before = new Set(unstated(design).map(({ subject }) => subject));
  const more = () =>
    unstated(design)
      .map(({ subject }) => subject)
      .filter((one) => !before.has(one));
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
    'stateMachines.transitions.conditions:moonIsFull',
  ]);
  const { findings, types } = checkConfig(design);
  assert.ok(
    findings.some(
      ({ answer, subject }) =>
        answer === 'notKnown' && subject === 'moonPhases',
    ),
  );
  // It names no record type, so nothing is good beside it.
  assert.ok([...types.values()].every((one) => one !== 'holds'));
  registerConfigBlock({
    block: 'moon',
    reads: { moonPhases: 'moonId' },
    states: () => ({}),
  });
  try {
    assert.ok(!more().includes('moonPhases'));
    // It does not say what it touches, so it counts as all of it.
    const moon = configBlocks().find(({ block }) => block === 'moon')!;
    assert.deepEqual(natureOf(moon), UNSAID);
    assert.ok(UNSAID.money && UNSAID.stock && UNSAID.givesRight);
  } finally {
    dropConfigBlock('moon');
  }
});

test('how a kind is changed and taken off names changes that Customize has, or says why there is none', () => {
  const real = new Set<string>(CUSTOMIZATION_PATCH_KINDS);
  for (const { block, nature, open } of configBlocks()) {
    assert.ok(nature ?? open, `${block} says neither`);
    for (const way of nature ? [nature.changed, nature.takenOff] : [])
      if ('by' in way)
        for (const kind of way.by)
          assert.ok(real.has(kind), `${block}: ${kind}`);
      else assert.match(way.none, /\S.*\.$/u, block);
  }
});
