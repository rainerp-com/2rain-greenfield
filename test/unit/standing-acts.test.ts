/**
 * STANDING-YES-1: which acts a form offers an owner to sign beforehand, read from the
 * design of a type that no code names. The one judge is the database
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
  ZARF,
  zarfAct as act,
  zarfField as field,
  type Row,
} from '../helpers/standing-design.js';

const signable = (design: Row) =>
  new Map(standingActs(design).map((one) => [one.actId, one] as const));

test('of a made-up type a move and a change can be signed for, and nothing that makes or takes away', () => {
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

test('a move that begins to need an approval can be signed for no longer', () => {
  const free = designOf(TYPE, STAGES);
  assert.ok(signable(free).has(act('action_agree')));
  const kept = designOf(TYPE, STAGES, {
    kind: 'requireApproval',
    entity: ZARF,
    action: 'Agree',
  });
  assert.equal(signable(kept).has(act('action_agree')), false);
});

test('nor one before which somebody agrees to words', () => {
  const asked = designOf(TYPE, STAGES, {
    kind: 'guardMove',
    entity: ZARF,
    action: 'Agree',
    requires: {
      kind: 'wordsAgreed',
      title: 'Terms',
      text: 'You bring it back clean, dry and in time.',
    },
  });
  assert.equal(signable(asked).has(act('action_agree')), false);
});

test('nor one that something else goes by, or that says more of itself than a move', () => {
  const free = designOf(TYPE, STAGES);
  assert.ok(signable(free).has(act('action_agree')));
  for (const [why, , changed] of CLOSES)
    assert.equal(signable(changed(free)).has(act('action_agree')), false, why);
});
