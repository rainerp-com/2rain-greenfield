/**
 * CALCULATIONS-JOINT-1: what is refused before anything is stored, where the
 * formula reach (UNIVERSAL-CALCULATIONS-2) and approved calculations
 * (SANDBOXED-LOGIC-2) meet. A line write refreshes a record's totals and
 * keeps its linked values, so no stored value may be calculated from both at
 * once. Controls: test/evidence/CALCULATIONS-JOINT-1.expected-red.json.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import type { LogicBlockDefinition } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { logicBlockUseIssues } from '../../packages/postgres-provider/src/logic-block-verification.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  applyJoint,
  cf,
  GRADE_RATE,
  jointAuthored,
  of,
  ORDER,
  ORDER_CLIENT,
  ORDER_PARENT,
  olf,
  VOLUME_BAND,
  VOLUME_SURCHARGE,
} from '../helpers/calculations-joint-fixture.js';
import {
  AMOUNT_LOOP,
  lanesAuthored,
} from '../helpers/calculations-joint-lanes-fixture.js';
import {
  CASE_PRICE,
  COST_LOOP,
  enteredPriceBlockApplication,
} from '../helpers/entered-price-block-fixture.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';

const PICKER: readonly customization.FormulaField[] = [
  { label: 'Lines total', fieldId: of('lines_total') },
  { label: 'Linked discount', fieldId: of('linked_discount') },
  { label: 'Discounted total', fieldId: of('discounted_total') },
  {
    label: 'Charge',
    fieldId: olf('charge'),
    relationId: ORDER_PARENT,
    collection: 'Lines',
  },
  {
    label: 'Discount percent',
    fieldId: cf('discount_percent'),
    relationId: ORDER_CLIENT,
    link: 'Client',
  },
];

/** A new stored number of the order with this formula, as the editor drafts it. */
function storedFormula(text: string) {
  const parsed = customization.parseFormula(text, PICKER);
  assert.equal(parsed.status, 'parsed', `${text}: ${JSON.stringify(parsed)}`);
  return applyJoint(jointAuthored([]).authored, [
    {
      kind: 'addField',
      entity: ORDER,
      field: { label: 'Due', type: 'decimal', scale: 2 },
    },
    {
      kind: 'addDerivedValue',
      schemaVersion: 'v6',
      entity: ORDER,
      value: {
        kind: 'derived',
        fieldId: of('due'),
        expression: (parsed as { term: unknown }).term,
      },
    },
  ]);
}

const REFUSED =
  /Due cannot be calculated from a total of this record's lines and a linked record's value together: adding or changing a line updates the total, but the linked value is only read again when the record is saved\. Read the linked value into its own field first, then use that field\./u;

test('ruling: a stored formula reading a total of its lines and a linked value is refused, in plain words, from the editor and the AI drafter', () => {
  // The order already holds the total "Sum of Charge (Lines)"; the editor
  // and the drafter both name it by label.
  const both = storedFormula(
    'sum([Lines].[Charge]) * [Client].[Discount percent]',
  );
  assert.equal(
    both.status === 'applied',
    false,
    'a stored formula over a total and a linked value was admitted',
  );
  assert.match(JSON.stringify(both), REFUSED);
});

test('ruling: the same through a field computed from a total, at any depth', () => {
  for (const text of [
    '[Lines total] * [Client].[Discount percent]',
    '[Discounted total] + [Client].[Discount percent]',
  ]) {
    const through = storedFormula(text);
    assert.equal(
      through.status === 'applied',
      false,
      `a stored formula over a value computed from a total and a linked value was admitted: ${text}`,
    );
    assert.match(JSON.stringify(through), REFUSED);
  }
});

test('ruling: the two-field form is admitted: the linked value in its own field, then the total and that field', () => {
  const admitted = storedFormula(
    'sum([Lines].[Charge]) * (100 - [Linked discount])',
  );
  assert.equal(admitted.status, 'applied', JSON.stringify(admitted));
});

test('ruling: the AI drafter is told the rule', () => {
  assert.match(
    customization.DERIVED_VALUE_DRAFTER_GUIDANCE,
    /never computed from both a total of its lines and a linked record's value/u,
  );
});

/** The refusals drafting and approval make for these calculations. */
function useIssues(blocks: readonly LogicBlockDefinition[]) {
  const { authored } = jointAuthored(blocks);
  return issuesOf(
    rentalApplication(
      authored,
      customization.customPermissionBindings(authored),
    ),
  );
}
function issuesOf(compiled: unknown) {
  const { application } = parseCompiledApplication(compiled as never);
  return logicBlockUseIssues(
    JSON.parse(
      new TextDecoder().decode(application.normalizedDefinitionBytes),
    ) as object,
    projectionPayload(
      application.compiled as never,
      PROJECTION_FAMILY_IDS.operationCatalog,
    ),
  );
}

test('a calculation that reads a value computed from a total never sets a value the lines read, nor one a linked read is calculated with', () => {
  assert.deepEqual(useIssues([GRADE_RATE]), []);
  const lines = useIssues([VOLUME_SURCHARGE]);
  assert.equal(
    lines.length,
    1,
    'a calculation that lets a line write change a value the lines read was approvable',
  );
  assert.match(
    lines[0]!,
    /^“Volume surcharge” reads “Lines total”, which is computed from the record’s lines, and sets “Surcharge”, which the lines read/u,
  );
  const linked = useIssues([VOLUME_BAND]);
  assert.equal(
    linked.length,
    1,
    'a calculation that lets a line write re-read a linked value was approvable',
  );
  assert.match(
    linked[0]!,
    /^“Volume band” reads “Lines total”, which is computed from the record’s lines, and sets “Band”, from which “Band discount” is calculated with a linked record’s value/u,
  );
});

const LOOP =
  /which the platform calculates from .* sets: a calculation cannot read a value calculated from a calculation’s own result\./u;

test('a calculation never reads the amount of a line it prices: pricing inputs are inputs', () => {
  const { authored } = lanesAuthored([AMOUNT_LOOP]);
  const issues = issuesOf(
    rentalApplication(
      authored,
      customization.customPermissionBindings(authored),
    ),
  );
  assert.match(
    issues.join(' '),
    LOOP,
    'a calculation that sets a percent off and reads the amount it prices was approvable',
  );
});

test('a calculation never reads the stock cost converted from the entered price it sets', () => {
  const priced = (block: typeof CASE_PRICE) => {
    const { authored, bindings } = enteredPriceBlockApplication(block);
    return issuesOf(rentalApplication(authored as never, bindings));
  };
  assert.deepEqual(priced(CASE_PRICE), []);
  assert.match(
    priced(COST_LOOP).join(' '),
    LOOP,
    'a calculation that sets an entered price and reads the stock cost converted from it was approvable',
  );
});
