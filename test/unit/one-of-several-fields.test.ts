/**
 * SMALL-GAPS-271, REPAIR S3: "at least one of these fields" over any number
 * of fields that may be empty is a rule the compiler proves: it finds a record
 * that keeps it and one that breaks it, for adding and for changing. No
 * database; `small-gaps-one-of-several` runs the same rules on one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { compileLiteralFormulaRules } from '../../packages/compiler/src/formula-validation-plan.js';
import {
  contactRule,
  equipmentRule,
  oneOfShop,
  type Several,
} from '../helpers/one-of-several.js';

type Plan = ReturnType<typeof compileLiteralFormulaRules>;
const planOf = (...rules: readonly Several[]): Plan =>
  compileLiteralFormulaRules(oneOfShop(rules));
const proof = (plan: Plan) => {
  assert.equal(
    plan.status,
    'compiled',
    plan.status === 'refused' ? plan.message : '',
  );
  return plan.status === 'compiled' ? plan.payload.witnesses : [];
};
const empty = (values: Readonly<Record<string, unknown>>) =>
  Object.values(values).every((value) => value === null);

for (const count of [2, 3, 4, 5])
  test(`a machine is known by one of ${String(count)} texts`, () => {
    const witnesses = proof(planOf(equipmentRule(count)));
    assert.equal(witnesses.length, 2, 'adding and changing are both proved');
    for (const { satisfying, violating } of witnesses) {
      assert.equal(violating.length, 1);
      assert.ok(empty(violating[0]!.values), 'the refused one has none');
      assert.equal(Object.keys(satisfying.values).length, count);
      assert.ok(!empty(satisfying.values));
    }
  });

test('two such rules on one record are proved each by its own example', () => {
  const witnesses = proof(planOf(equipmentRule(5), contactRule()));
  for (const { violating } of witnesses)
    assert.deepEqual(
      new Set(violating.map(({ message }) => message)),
      new Set(['Say how it is recognised.', 'Say how to reach them.']),
    );
});

test('a field that is always filled is named, for the rule could refuse nothing', () => {
  const plan = planOf(equipmentRule(3, ['name']));
  assert.equal(plan.status, 'refused');
  assert.match(
    plan.status === 'refused' ? plan.message : '',
    /^“Name” must always be filled in, so this rule would never refuse anything\. Leave it out of the rule\.$/u,
  );
});
