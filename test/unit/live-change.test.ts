/**
 * CHANGE-1: what hurts when an earlier change ends, or is given another
 * form, with others live behind it. On a record type that no code names.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  customizationTargets,
  CustomizationPatchSchema,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { literalValidationDraft } from '../../packages/customization/src/validation-draft.js';
import { asSeen, company, type LiveCompany } from '../helpers/live-company.js';
import {
  entity,
  id,
  type Json,
  life,
  type,
} from '../helpers/record-follows-fixture.js';

const ZORBLE = entity('zorble');
const NOTE = id('field', 'zorble_note');
/** After every test: what a person says stands, and our next version. */
const holds = (one: LiveCompany) => {
  const simply = one.simply();
  assert.equal(asSeen(one.design(), simply), asSeen(simply, one.design()));
  assert.equal(text(one.upgraded()), text(one.stored()));
};
const text = (stored: Uint8Array) => new TextDecoder().decode(stored);

const field = (label: string): Json => ({
  kind: 'addField',
  entity: ZORBLE,
  field: { label, type: 'text' },
});
const finish = (label = 'Finish', asks?: readonly string[]): Json => ({
  kind: 'extendLifecycle',
  entity: ZORBLE,
  states: [],
  transitions: [{ label, from: 'Open', to: 'Done', ...(asks && { asks }) }],
});
const rule = (design: Json, limit: string, fieldId = NOTE) =>
  literalValidationDraft(
    customizationTargets(
      normalizeApplicationPackage(design) as never,
    ).validationTargets!.find(({ entityId }) => entityId === ZORBLE)!,
    { fieldId, check: 'maximumLength', limit, message: 'Too long.' },
  );
function zorbles() {
  const one = company();
  one.ship(type('Zorble', []));
  one.ship(
    life(
      'zorble',
      [{ label: 'Open' }, { label: 'Closed' }, { label: 'Done' }],
      [{ label: 'Close', from: 'Open', to: 'Closed' }],
    ),
  );
  return one;
}

test('an action does not end while a later check stands on it, and does once that ended', () => {
  const one = zorbles();
  one.ship(field('Note'));
  const action = one.ship(finish());
  const check = one.ship({
    kind: 'guardMove',
    entity: ZORBLE,
    action: 'Finish',
    requires: { kind: 'textGiven', field: NOTE },
  });
  const said = one.ends(action);
  assert.match(said, /^“Adds a rule on an action”.* came later and stands on/u);
  assert.equal(one.ends(check), 'live');
  assert.equal(one.ends(action), 'live');
  assert.ok(!JSON.stringify(one.design()).includes('action_finish'));
});

test('a field does not end while a later rule names it, and its ending ends', () => {
  const one = zorbles();
  const note = one.ship(field('Note'));
  const checks = one.ship(rule(one.design(), '3'));
  const said = one.ends(note);
  assert.match(said, /came later and stands on what this takes off/u);
  assert.equal(one.ends(checks), 'live');
  assert.equal(one.ends(note), 'live');
  const is = () =>
    one.rows('fields').find(({ fieldId }) => fieldId === NOTE)?.lifecycle;
  assert.equal(is(), 'retired');
  one.ship(field('Later'));
  assert.equal(one.ends(one.chain.at(-2)!.id), 'live');
  assert.equal(is() ?? 'active', 'active');
});

test('what was changed ends whole, and what a later change wrote stands', () => {
  const one = zorbles();
  one.ship(field('Note'));
  const before = one.stored();
  const action = one.ship(finish());
  assert.equal(one.ends(action, { instead: finish('Finish', [NOTE]) }), 'live');
  assert.match(JSON.stringify(one.rows('stateMachines')), /argumentFields/u);
  assert.equal(one.ends(action), 'live');
  assert.equal(text(one.stored()), text(before));
  holds(one);
});

test('on a newer version of ours an ended change is one that was left out', () => {
  const one = zorbles();
  one.ship(field('Note'));
  const checks = one.ship(rule(one.design(), '3'));
  const action = one.ship(finish());
  one.ship(field('Later'));
  assert.equal(one.ends(checks), 'live');
  assert.equal(one.ends(action, { instead: finish('Finish', [NOTE]) }), 'live');
  holds(one);
});

test('what holds money or stock is not ended until it says what stays of it', () => {
  const { change } = JSON.parse(
    readFileSync('test/fixtures/change-kinds.json', 'utf8'),
  ).declareLineStock as { change: unknown };
  assert.ok(CustomizationPatchSchema.safeParse(change).success);
  const one = zorbles();
  one.chain.push({
    ...one.chain.at(-1)!,
    id: '00000000-0000-4000-8000-000000000007',
    change: change as never,
  });
  assert.match(
    one.ends('00000000-0000-4000-8000-000000000007'),
    /holds money, stock or a signature\. What stays of it/u,
  );
});
