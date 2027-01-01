/**
 * STANDING-YES-1: the shape of an act on the form of an owner, read from the design of a
 * type that no code names. The one judge is the database
 * (`standing-yes-judge.test.ts`), which is asked for each of them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { standingActs } from '../../packages/canonical-model/src/standing-acts.js';
import {
  CLOSES,
  designOf,
  STAGES,
  TYPE,
  zarfAct as act,
  zarfField as field,
  type Row,
} from '../helpers/standing-design.js';

const signable = (design: Row) =>
  new Map(standingActs(design).map((one) => [one.actId, one] as const));

test('of a made-up type a move and a change have a shape, and nothing that makes or takes away', () => {
  const all = signable(designOf(TYPE, STAGES));
  const agree = all.get(act('action_agree'))!;
  assert.deepEqual(
    [agree.kind, agree.label, agree.typeLabel, agree.writes],
    ['move', 'Agree', 'Zarf', act('action_agree')],
  );
  assert.deepEqual(
    agree.amounts.map(({ currencyFieldId, fieldId }) => [
      fieldId,
      currencyFieldId,
    ]),
    [[field('fee'), field('currency')]],
  );
  assert.deepEqual(
    agree.keepsAway.map(({ fieldId }) => fieldId),
    [field('leave_alone')],
  );
  assert.equal(all.get(act('update'))?.kind, 'set');
  for (const name of ['create', 'archive', 'restore'])
    assert.equal(all.get(act(name)), undefined, name);
});

test('a shape is no judgement: whatever closes an act, the form still knows how to ask, and the database says no', () => {
  const free = designOf(TYPE, STAGES);
  const shape = signable(free).get(act('action_agree'))!;
  for (const [why, , changed] of CLOSES)
    assert.deepEqual(
      signable(changed(free)).get(act('action_agree')),
      shape,
      why,
    );
});
