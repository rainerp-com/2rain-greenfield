/**
 * REAL-FAULTS-1: a check at the save is tried on examples before it goes live.
 * What is fixed once is written when a record is made and never by an edit, so
 * the example of an edit leaves it as it was, and a check about such boxes
 * alone owes no example of an edit. The parcels are made up (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/normalize.js';
import { compileLiteralFormulaRules } from '../../packages/compiler/src/formula-validation-plan.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { base } from '../helpers/combined-business.js';

const V = { schemaVersion: 'v6' } as const;
const id = (kind: string, local: string) => `northstar.app:${kind}.${local}`;
const PARCEL = id('entity', 'custom_parcel');
const KIND = id('field', 'custom_parcel_kind');
const PRICE = id('field', 'custom_parcel_price');
const UPDATE = id('operation', 'custom_parcel_update');
const compare = (fieldId: string, operator: string, scalar: object) => ({
  ...V,
  kind: 'comparison',
  operator,
  left: { ...V, kind: 'field', fieldId, select: 'value' },
  right: { ...V, kind: 'literal', scalar },
});
const isKind = (operator: string, local: string) =>
  compare(KIND, operator, {
    kind: 'text',
    value: id('option', `custom_parcel_kind_${local}`),
  });
const free = compare(PRICE, 'lessThan', {
  kind: 'decimal',
  value: '1',
  precision: 38,
  scale: 2,
  currency: null,
  unit: null,
});
const check = (name: string, predicate: object) => ({
  kind: 'addValidation',
  rule: {
    ...V,
    kind: 'validationRule',
    ruleId: id('rule', `custom_parcel_${name}`),
    targetId: PARCEL,
    boundOperationIds: [id('operation', 'custom_parcel_create'), UPDATE],
    trigger: { ...V, kind: 'afterDefaultsOrChangedFields' },
    absence: { ...V, kind: 'validationThreeValued' },
    effect: 'refuse',
    existingRecords: 'grandfather',
    message: `The check ${name} does not pass.`,
    fieldAnchors: [KIND],
    predicate,
  },
  whenThen: true,
});
const gift = check('gift', {
  ...V,
  kind: 'any',
  terms: [isKind('notEqual', 'gift'), free],
});
const returned = check('returned', isKind('notEqual', 'returned'));

/** The examples of the checks, the kind of a parcel being fixed once. */
function examples(...checks: readonly object[]) {
  const applied = applyCustomizationPatches(
    base,
    [
      {
        kind: 'addRecordType',
        label: 'Parcel',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Price', type: 'decimal', scale: 2, required: true },
          {
            label: 'Kind',
            type: 'choice',
            required: true,
            options: ['Sold', 'Gift', 'Returned'],
          },
        ],
      },
      {
        kind: 'addDerivedValue',
        ...V,
        entity: PARCEL,
        value: { kind: 'createOnly', fieldId: KIND },
      },
      ...checks,
    ].map((one) => CustomizationPatchSchema.parse(one)),
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  const plan = compileLiteralFormulaRules(
    normalizeApplicationPackage(applied.authored),
  );
  assert.ok(plan.status === 'compiled', JSON.stringify(plan));
  return plan.payload.witnesses;
}
const ofEdit = (made: ReturnType<typeof examples>) =>
  made.find(({ satisfying }) => satisfying.invocation.operationId === UPDATE);

test('an example of an edit changes no box that is fixed once', () => {
  const made = examples(gift, returned);
  assert.equal(made.length, 2, 'one for a new record and one for an edit');
  const edit = ofEdit(made)!;
  for (const example of [edit.satisfying, ...edit.violating]) {
    assert.deepEqual(
      example.values[KIND],
      example.previousValues?.[KIND],
      'an edit changes what is fixed once',
    );
    assert.notDeepEqual(example.values[PRICE], example.previousValues?.[PRICE]);
  }
  assert.deepEqual(
    edit.violating.map(({ ruleId }) => ruleId),
    [gift.rule.ruleId],
    'a gift that is given a price is tried too',
  );
  const create = made.find((one) => one !== edit)!;
  assert.equal(create.violating.length, 2, 'each check refuses a new record');
});

test('a check about boxes alone that are fixed once is tried on new records', () => {
  const made = examples(returned);
  assert.equal(made.length, 1);
  assert.equal(ofEdit(made), undefined);
});
