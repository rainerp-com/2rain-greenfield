/**
 * POSTED-FREEZE-1 (rulings 1 to 3): the values an issued or posted document
 * was computed from are derived once, from the published declarations of a
 * release the compiler really emits; a total nothing posts adds no rule; and
 * no calculation may read a record's state (review F3).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { logicBlockStateInputProblems } from '../../packages/canonical-model/src/logic-block-use.js';
import {
  frozenValueIds,
  postedAmountRules,
} from '../../packages/canonical-model/src/posted-amounts.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  entity,
  field,
  pricedApplication,
  relation,
} from '../helpers/line-pricing-fixture.js';

const catalogOf = (compiledApplication: unknown) =>
  parsePinnedOperationCatalog(
    projectionPayload(
      parseCompiledApplication(compiledApplication).application
        .compiled as never,
      PROJECTION_FAMILY_IDS.operationCatalog,
    ),
  ) as readonly unknown[];

const INVOICE = entity('priced_invoice');
const line = (name: string) => field(`priced_invoice_lines_${name}`);

test('the frozen values of an issued document come from its declarations and what computes them', () => {
  const catalog = catalogOf(pricedApplication(['priced_invoice']));
  const frozen = frozenValueIds(catalog);
  // Declared: the line amount the item totals, and the item's own figures
  // and counterparty.
  for (const id of [
    line('amount'),
    field('priced_invoice_currency'),
    field('priced_invoice_number'),
    field('priced_invoice_total'),
    field('priced_invoice_balance'),
    relation('priced_invoice_account'),
  ])
    assert.ok(frozen.has(id), `${id} is not frozen`);
  // Closed over the formula that computes the amount: its operands and its
  // pricing inputs.
  for (const name of [
    'quantity',
    'unit_price',
    'percent_off',
    'amount_off',
    'no_charge',
  ])
    assert.ok(
      frozen.has(line(name)),
      `POSTED-FREEZE-1 closure: ${name} is not frozen`,
    );
  // A value nothing posts or bills stays editable.
  assert.equal(frozen.has(line('item')), false, 'an unbilled value is frozen');
  assert.equal(frozen.has(field('priced_invoice_name')), false);
  // A calculation that sets a frozen value freezes what it reads; one that
  // sets an unbilled value freezes nothing.
  const withCalculation = frozenValueIds(catalog, [
    {
      entityId: entity('priced_invoice_lines'),
      inputs: [{ fieldId: 'x.y:field.rate' }],
      sets: [{ fieldId: line('amount') }],
    },
    {
      entityId: entity('priced_invoice_lines'),
      inputs: [{ fieldId: 'x.y:field.note_source' }],
      sets: [{ fieldId: line('item') }],
    },
  ]);
  assert.ok(withCalculation.has('x.y:field.rate'));
  assert.equal(withCalculation.has('x.y:field.note_source'), false);
});

test("a posted document's lines and the records its frozen total reads follow it; a total nothing posts adds no rule", () => {
  const catalog = catalogOf(pricedApplication(['priced_invoice']));
  const totalOver = (fieldId: string) => ({
    effect: { kind: 'updateRecordEffect', entity: { targetId: INVOICE } },
    inputContract: {
      derivedFields: [
        {
          fieldId,
          totals: [
            {
              fieldId: 'x.y:field.sum_of_value',
              lineEntityId: 'x.y:entity.piece',
              relationId: 'x.y:relation.piece_parent',
              aggregandFieldId: 'x.y:field.piece_value',
            },
          ],
        },
      ],
    },
  });
  // The billed total reads the pieces: a piece follows the document, and
  // the piece value it sums is frozen.
  const billed = [...catalog, totalOver(field('priced_invoice_total'))];
  const pieceRules = (catalog: readonly unknown[]) =>
    postedAmountRules(catalog, 'x.y:entity.piece').filter(
      (rule) => rule.relationId === 'x.y:relation.piece_parent',
    );
  assert.equal(
    pieceRules(billed).length,
    1,
    'POSTED-FREEZE-1 totals refresh: a line under a frozen total is not frozen',
  );
  assert.ok(
    frozenValueIds(billed).has('x.y:field.piece_value'),
    'POSTED-FREEZE-1 closure: a value a frozen total sums is not frozen',
  );
  // A total nothing posts or bills.
  const unbilled = [...catalog, totalOver('x.y:field.lines_note')];
  assert.deepEqual(pieceRules(unbilled), []);
  assert.equal(frozenValueIds(unbilled).has('x.y:field.piece_value'), false);
});

test('a document posting freezes what its roles and options name', () => {
  const { application } = parseCompiledApplication(
    JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
  );
  const documents = parsePinnedOperationCatalog(
    projectionPayload(
      application.compiled as never,
      PROJECTION_FAMILY_IDS.operationCatalog,
    ),
  ) as readonly { documentPosting?: { roles: Record<string, string> } }[];
  const posting = documents.find((op) => op.documentPosting !== undefined);
  assert.ok(posting?.documentPosting);
  const frozen = frozenValueIds(documents);
  for (const id of Object.values(posting.documentPosting.roles))
    assert.ok(frozen.has(id), `${id} is not frozen`);
});

test('no calculation reads a record state (review F3)', () => {
  const operations = [
    {
      effect: {
        kind: 'transitionStateEffect',
        entity: { targetId: 'x.y:entity.job' },
        stateFieldId: 'x.y:field.job_state',
      },
    },
  ];
  const block = (fieldId: string) => ({
    label: 'Rate',
    uses: [
      {
        entityId: 'x.y:entity.job',
        inputs: [{ port: 'from', fieldId }],
        sets: [],
        guards: [],
      },
    ],
  });
  assert.deepEqual(
    logicBlockStateInputProblems(
      operations,
      block('x.y:field.job_state') as never,
      () => undefined,
    ).length,
    1,
    'POSTED-FREEZE-1 F3: a calculation reads the record state',
  );
  assert.deepEqual(
    logicBlockStateInputProblems(
      operations,
      block('x.y:field.job_hours') as never,
      () => undefined,
    ),
    [],
  );
});
