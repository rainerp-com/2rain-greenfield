/**
 * SMALL-GAPS-271, REPAIR S3: "at least one of these fields" over any number
 * of fields that may be empty is a rule the compiler proves: it finds a record
 * that keeps it and one that breaks it, for adding and for changing. No
 * database; `small-gaps-one-of-several` runs the same rules on one.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { compileLiteralFormulaRules } from '../../packages/compiler/src/formula-validation-plan.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import * as customization from '../../packages/customization/src/index.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import {
  contactRule,
  entity,
  equipmentRule,
  field,
  MACHINE,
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

test('the form and the assistant propose the same rule, and the approver reads its fields', async () => {
  const without = oneOfShop([]);
  const targets = customization.customizationTargets(without as never);
  const target = targets.validationTargets!.find(
    ({ entityId }) => entityId === entity(MACHINE),
  )!;
  const [serial, plate] = ['serial', 'plate'].map((one) =>
    field(`${MACHINE}_${one}`),
  );
  const message = 'Say how it is recognised.';
  const form = (ticked: readonly string[]) =>
    patchFromForm(
      {
        kind: 'addValidation',
        entity: entity(MACHINE),
        check: 'atLeastOne',
        message,
        ...Object.fromEntries(ticked.map((id) => [`one_of:${id}`, 'on'])),
      } as never,
      target,
    );
  assert.throws(() => form([serial!]), /Choose at least two fields/u);
  const patch = form([serial!, plate!]);
  // Another rule may begin with the same field.
  const colour = field(`${MACHINE}_colour`);
  const ids = [patch, form([serial!, colour]), form([plate!, serial!])].map(
    (made) => (made as { rule: { ruleId: string } }).rule.ruleId,
  );
  assert.equal(new Set(ids).size, 3);
  let asked = 0;
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['addValidation'] },
    },
    {
      name: customization.DRAFT_CUSTOMIZATION_TOOL,
      input: {
        kind: 'addValidation',
        entity: entity(MACHINE),
        validation: {
          fieldId: serial,
          check: 'atLeastOne',
          fieldIds: [serial, plate],
          message,
        },
      },
    },
  ];
  const drafted = await customization.draftPatchFromRequest(
    {
      modelId: 'at-least-one',
      next: () => {
        const answer = answers[(asked += 1) - 1];
        return Promise.resolve({
          text: '',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'A machine needs a serial or a plate',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok('status' in drafted && drafted.status === 'parsed');
  assert.deepEqual(drafted.patch, patch);
  const { text } = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: without as never,
    to: oneOfShop([equipmentRule(2)]) as never,
    storage: [],
  });
  assert.match(
    text,
    /At least one of these must be filled in: “Serial”, “Second serial”\./u,
  );
});
