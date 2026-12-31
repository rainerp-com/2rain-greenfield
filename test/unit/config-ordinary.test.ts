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
  stages,
  type,
} from '../helpers/config-made-up.js';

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
