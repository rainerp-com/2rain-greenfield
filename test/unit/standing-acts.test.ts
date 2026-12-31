/**
 * STANDING-YES-1: which acts an owner can sign beforehand, and which fields a
 * program may be let to fill in, read from the design of a type that no code names.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { standingActs } from '../../packages/canonical-model/src/standing-acts.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';

type Row = Record<string, unknown>;
const ZARF = 'northstar.app:entity.custom_zarf';
const field = (name: string) => `northstar.app:field.custom_zarf_${name}`;
const act = (name: string) => `northstar.app:operation.custom_zarf_${name}`;
const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const designOf = (...changes: readonly object[]) => {
  const made = applyCustomizationPatches(
    shipped,
    changes.map((change) => {
      const read = parseCustomizationPatch(change);
      assert.ok(read.status === 'parsed', JSON.stringify(read));
      return read.patch;
    }),
  );
  assert.ok(made.status === 'applied', JSON.stringify(made));
  return normalizeApplicationPackage(made.authored as never) as unknown as Row;
};
const TYPE = {
  kind: 'addRecordType',
  label: 'Zarf',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Name', type: 'text' },
    { label: 'Currency', type: 'currency' },
    {
      label: 'Fee',
      type: 'money',
      currency: { kind: 'stored', fieldLabel: 'Currency' },
    },
    { label: 'Leave alone', type: 'yesNo' },
  ],
};
const STAGES = {
  kind: 'declareLifecycle',
  entity: ZARF,
  initial: 'Open',
  states: [{ label: 'Open' }, { label: 'Agreed' }],
  transitions: [{ from: 'Open', to: 'Agreed', label: 'Agree' }],
};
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
  // A move fills nothing in.
  assert.deepEqual(agree.fields, []);
  assert.equal(all.get(act('update'))?.kind, 'set');
  for (const name of ['create', 'archive', 'restore'])
    assert.equal(all.get(act(name)), undefined, name);
});

test('a change names each field: the amount as an amount, never the currency or the stage', () => {
  const change = signable(designOf(TYPE, STAGES)).get(act('update'))!;
  const by = new Map(change.fields.map((one) => [one.fieldId, one]));
  assert.equal(by.get(field('fee'))?.amount, true);
  assert.equal(by.get(field('name'))?.amount, undefined);
  assert.equal(by.has(field('currency')), false);
  assert.deepEqual(
    [...by.keys()].filter((id) => /state|stage|status/u.test(id)),
    [],
  );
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

test('nor one at which a rule books, or any other part of the design does something', () => {
  const free = designOf(TYPE, STAGES);
  const [move] = (free.stateMachines as { transitions: Row[] }[])
    .flatMap(({ transitions }) => transitions)
    .filter(({ transitionId }) =>
      String(transitionId).startsWith('northstar.app:transition.custom_zarf'),
    );
  assert.ok(move, JSON.stringify(free.stateMachines).slice(0, 400));
  for (const part of ['postingRules', 'somethingNew'])
    assert.equal(
      signable({ ...free, [part]: [{ postStepId: move.transitionId }] }).has(
        act('action_agree'),
      ),
      false,
      part,
    );
});

test('what a stage opens is said in words', () => {
  const design = designOf(TYPE, STAGES);
  const before = signable(design).get(act('action_agree'))!;
  assert.deepEqual(before.opens, []);
  const [life] = (design.stateMachines as Row[]).filter((one) =>
    JSON.stringify(one).includes(act('action_agree').split('.').at(-1)!),
  );
  const machine =
    life ??
    (design.stateMachines as Row[]).find((one) =>
      JSON.stringify(one).includes(ZARF),
    )!;
  const agreed = (machine.states as Row[]).find(
    ({ label }) => label === 'Agreed',
  )!.stateId;
  const opens = signable({
    ...design,
    workflows: [{ workflowId: 'made', trigger: { stateId: agreed } }],
  }).get(act('action_agree'))!.opens;
  assert.deepEqual(opens, ['a workflow starts when a record comes there']);
});
