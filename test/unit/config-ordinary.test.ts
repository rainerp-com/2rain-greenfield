/**
 * KIND-1: what the ordinary blocks say they need. Every type is made up; each
 * need stands beside a design where it is met and one where it is left out, and
 * `config-ordinary.proof.ts` presses both.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import {
  designOf,
  entity,
  link,
  operation,
  stages,
  type,
} from '../helpers/config-made-up.js';
import { ORDINARY } from '../helpers/config-ordinary.js';

test('a type that is “not known” for another one alone says so, and why', () => {
  const design = designOf([
    type('Lamp room'),
    type('Lamp'),
    stages('lamp', ['Dark', 'Lit', 'Light']),
    link('lamp', 'Room', 'lamp_room', true),
  ]) as Record<string, unknown>;
  const report = () => checkConfig(design);
  assert.equal(report().types.get(entity('lamp')), 'holds');
  // Something nobody has stated names the room, and nothing else.
  design.moonPhases = [{ entityId: entity('lamp_room') }];
  const { findings, types } = report();
  assert.equal(types.get(entity('lamp')), 'notKnown');
  const told = findings.filter(({ entityId }) => entityId === entity('lamp'));
  assert.deepEqual(
    told.map(({ answer, of }) => [answer, of]),
    [['notKnown', entity('lamp_room')]],
  );
  assert.match(told[0]!.story, /Lamp looks at Lamp room.*“moonPhases”/u);
  // Every type that is not known has a finding of its own, whichever it is.
  for (const [id, said] of types)
    if (said === 'notKnown')
      assert.ok(
        findings.some(
          ({ entityId, entityIds }) =>
            entityId === id || entityIds?.includes(id),
        ),
        id,
      );
});

test('each ordinary block: a design where all is there holds, and what is left out is told by its name', async (t) => {
  for (const { key, types, right, open, wrong, told } of ORDINARY)
    await t.test(key, () => {
      const good = checkConfig(...right());
      for (const one of types) {
        const known = !open?.[0].includes(one);
        assert.equal(
          good.types.get(entity(one)),
          known ? 'holds' : 'notKnown',
          one,
        );
        for (const { story } of good.findings.filter(
          ({ entityId }) => entityId === entity(one),
        ))
          assert.match(story, open![1]);
      }
      assert.equal(wrong === undefined, told === undefined);
      if (!wrong || !told) return;
      const [question, block, at, story] = told;
      const { findings, types: said } = checkConfig(...wrong());
      assert.ok(
        findings.some(
          (one) =>
            one.question === question &&
            one.block === block &&
            [operation(at), entity(at)].some((id) =>
              one.subject.startsWith(id),
            ) &&
            story.test(one.story),
        ),
        JSON.stringify(
          findings.filter(({ subject }) => subject.includes('custom_')),
        ),
      );
      assert.ok(types.some((one) => said.get(entity(one)) !== 'holds'));
    });
});
