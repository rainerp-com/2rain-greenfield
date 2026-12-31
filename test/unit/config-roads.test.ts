/**
 * SETUP-CHECK-1: whatever changed the design or the people, the
 * check is asked of the whole that comes out, and says what this change brings.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  checkConfig,
  configChange,
} from '../../packages/canonical-model/src/config-check.js';
import type { Person } from '../../packages/canonical-model/src/config-contract.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { replayCustomizationPatches } from '../../packages/customization/src/upgrade-replay.js';
import { hireBase, type Row } from '../helpers/company-rule-fixture.js';
import {
  designOf,
  entity,
  field,
  link,
  MADE_UP,
  operation,
  relation,
  stages,
  type,
  waits,
} from '../helpers/config-made-up.js';

const brings = (before: Row, after: Row) =>
  configChange(checkConfig(before), checkConfig(after)).brings.map(
    ({ question, block, subject }) => `${question} ${block} ${subject}`,
  );
const boats = [
  type('Boat'),
  stages(
    'boat',
    ['Moored', 'At sea', 'Cast off'],
    ['At sea', 'Moored', 'Moor'],
  ),
  type('Trip', [{ label: 'Reason', type: 'text' }]),
  link('trip', 'Boat', 'boat'),
  stages('trip', ['Planned', 'Out', 'Leave']),
];
const reason = waits('trip', 'Leave', {
  kind: 'textGiven',
  field: field('trip_reason'),
});
const step = {
  kind: 'addLinkedStep',
  entity: entity('trip'),
  action: 'Leave',
  link: relation('trip_boat'),
  operation: operation('boat_action_cast_off'),
};
const told = [`marked step over a link ${operation('trip_action_leave')}`];

test('Customize, one change: only what it brings is told', () => {
  const before = designOf(boats);
  assert.deepEqual(brings(before, designOf([step], before)), told);
  // What was there before is not told again for a change of something else.
  const live = designOf([step], before);
  assert.deepEqual(brings(live, designOf([type('Oar')], live)), []);
});

test('the assistant, a ready-made set and an import of a set: one change with many members', () => {
  const before = designOf(boats);
  const after = designOf(
    [{ kind: 'changeSet', patches: [step, reason] }],
    before,
  );
  assert.deepEqual(brings(before, after), told);
  // The other member asks for what can be filled in there: a hint.
  assert.ok(
    checkConfig(after).hints.some(({ story }) =>
      /“Reason” may stay empty; whoever/u.test(story),
    ),
  );
});

test('an upgrade: the same changes on a newer base of ours', () => {
  const changes = [...boats, step] as unknown as CustomizationPatch[];
  const replayed = replayCustomizationPatches(hireBase(), changes);
  assert.equal(replayed.status, 'applied');
  const { authored } = replayed as { authored: Row };
  assert.deepEqual(brings(designOf([...boats, step]), authored), []);
  // A base that dropped the right to cast off, as ours may drop one some day.
  const dropped = structuredClone(authored);
  (dropped.permissions as Row[]).find((one) =>
    String(one.permissionId).endsWith('custom_boat_action_cast_off'),
  )!.lifecycle = 'retired';
  assert.ok(
    brings(authored, dropped).includes(
      `who stage ${operation('trip_action_leave')}`,
    ),
  );
});

test('something put away: what still names it is told', () => {
  const before = designOf([...boats, step]);
  const after = structuredClone(before);
  for (const op of after.operations as Row[])
    if (String(op.operationId).includes('custom_boat_action'))
      op.lifecycle = 'retired';
  assert.ok(
    brings(before, after).includes(
      `what stage ${operation('trip_action_leave')}`,
    ),
  );
});

test('a role taken from the last person who has it, and a person who leaves: the design is the same, the answer is not', () => {
  const design = designOf(
    MADE_UP.find(({ about }) => about.includes('approval'))!.patches(),
  );
  const olive: Person = { name: 'Olive', seat: 'owner', roles: [] };
  const kim: Person = {
    name: 'Kim',
    roles: [{ roleKey: 'keeper', companies: 'all' }],
  };
  const asked = (people: readonly Person[]) => checkConfig(design, { people });
  const both = asked([olive, kim]);
  const send = `who approval ${operation('oil_order_action_send')}`;
  for (const people of [
    [olive, { ...kim, roles: [] }], // the role was taken away
    [olive], // Kim left
  ]) {
    const { brings: found } = configChange(both, asked(people));
    assert.deepEqual(
      found.map(
        ({ question, block, subject }) => `${question} ${block} ${subject}`,
      ),
      [send],
    );
  }
  const { cures } = configChange(asked([olive]), both);
  assert.equal(cures.length, 1);
});

test('a design that is too large to follow is not known, and never good', () => {
  const report = checkConfig(designOf(boats), { most: 50 });
  assert.equal(report.verdict, 'notKnown');
  assert.match(report.findings[0]!.story, /too large/u);
  assert.equal(report.can.length, 0);
});
