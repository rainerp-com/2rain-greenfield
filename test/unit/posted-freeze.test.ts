/**
 * POSTED-FREEZE-1 (rulings 1 to 3): the values an issued or posted document
 * was computed from are derived once, from the published declarations of a
 * release the compiler really emits; a total nothing posts adds no rule; and
 * no calculation may read a record's state (review F3).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { logicBlockStateInputProblems } from '../../packages/canonical-model/src/logic-block-use.js';
import { DocumentPostingBinding } from '../../packages/canonical-model/src/document-posting-schema.js';
import { OpenItemOperationBinding } from '../../packages/canonical-model/src/open-item.js';
import {
  frozenValueIds,
  POSTING_REFERENCE_CLASS,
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
    readCompiledRelease('apps/web/release/app.compiled'),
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

test('every value an issued line posts from is frozen: account role, recognition dates, stock flag and quantity (review R1)', () => {
  const catalog = catalogOf(pricedApplication(['priced_invoice'])).map(
    (op) => structuredClone(op) as Record<string, unknown>,
  );
  const issue = catalog.find(
    (op) =>
      (op.openItem as { bindingVersion?: string } | undefined)
        ?.bindingVersion === 'openItem.issue/v2',
  ) as { openItem: { item: { posting: Record<string, unknown> } } };
  assert.ok(issue, 'the invoice has a posted issue');
  const id = (name: string) => `x.y:field.line_${name}`;
  const posting = issue.openItem.item.posting;
  posting.counterRole = {
    ...(posting.counterRole as object),
    lineRoleFieldId: id('role'),
    stockLineFieldId: id('stock'),
    stockLines: {
      itemFieldId: id('product'),
      quantityFieldId: id('stock_quantity'),
      receiptLink: 'x.y:relation.line_receipt',
    },
    costObjectLink: 'x.y:relation.line_job',
    dimensionLinks: [
      {
        dimensionId: 'shop',
        lineRelationId: 'x.y:relation.line_shop',
        headerRelationId: 'x.y:relation.bill_shop',
      },
    ],
    recognition: {
      startFieldId: id('start'),
      endFieldId: id('end'),
    },
  };
  const frozen = frozenValueIds(catalog);
  for (const fieldId of [
    id('role'),
    id('stock'),
    id('product'),
    id('stock_quantity'),
    'x.y:relation.line_receipt',
    'x.y:relation.line_job',
    'x.y:relation.line_shop',
    'x.y:relation.bill_shop',
    id('start'),
    id('end'),
  ])
    assert.ok(
      frozen.has(fieldId),
      `POSTED-FREEZE-1 R1: ${fieldId} (read by the issue) is not frozen`,
    );
  // Periods instead of an end date, and a credit note's invoice link.
  posting.counterRole = {
    ...(posting.counterRole as object),
    recognition: { startFieldId: id('start'), periodsFieldId: id('periods') },
  };
  assert.ok(
    frozenValueIds(catalog).has(id('periods')),
    'POSTED-FREEZE-1 R1: the recognition periods are not frozen',
  );
  posting.counterRole = {
    ...(posting.counterRole as object),
    recognition: { creditsRelationId: 'x.y:relation.credits' },
  };
  assert.ok(frozenValueIds(catalog).has('x.y:relation.credits'));
  // The state the cores move stays out; a line value nothing posts too.
  assert.equal(frozen.has(line('item')), false);
});

/**
 * Review R1 (orchestrator ruling 1): every key of the posting and open-item
 * schemas that holds an ID is classified frozen, free or structural, so a
 * field reference a later schema adds cannot be forgotten.
 */
test('every field reference of the posting and open-item schemas is classified', () => {
  const SAMPLE = 'northstar.app:field.custom_sample';
  const keys = new Set<string>();
  const seen = new Set<unknown>();
  interface Schema {
    readonly _zod: { readonly def: Record<string, unknown> };
    safeParse(value: unknown): { success: boolean };
  }
  const visit = (schema: Schema, key: string): void => {
    const def = (
      schema as unknown as { _zod: { def: Record<string, unknown> } }
    )._zod.def;
    switch (def.type) {
      case 'string':
        if (schema.safeParse(SAMPLE).success) keys.add(key);
        return;
      case 'object':
        // A shared leaf (one ID schema) is visited under every key; an
        // object once.
        if (seen.has(schema)) return;
        seen.add(schema);
        for (const [name, child] of Object.entries(
          def.shape as Record<string, Schema>,
        ))
          visit(child, name);
        return;
      case 'union':
        for (const option of def.options as Schema[]) visit(option, key);
        return;
      case 'optional':
      case 'nullable':
      case 'default':
      case 'readonly':
        visit(def.innerType as Schema, key);
        return;
      case 'pipe':
        visit(def.in as Schema, key);
        visit(def.out as Schema, key);
        return;
      case 'array':
        visit(def.element as Schema, key);
        return;
      case 'record':
        // A map's values take the map's class (`roles`, `options`).
        visit(def.valueType as Schema, key);
        return;
      default:
        return;
    }
  };
  visit(OpenItemOperationBinding as unknown as Schema, '');
  visit(DocumentPostingBinding as unknown as Schema, '');
  for (const known of [
    'lineRoleFieldId',
    'startFieldId',
    'endFieldId',
    'periodsFieldId',
    'stockLineFieldId',
    'quantityFieldId',
    'roles',
    'taxTotalFieldId',
  ])
    assert.ok(keys.has(known), `the schema walk missed ${known}`);
  const unclassified = [...keys].filter(
    (key) => !Object.hasOwn(POSTING_REFERENCE_CLASS, key),
  );
  assert.deepEqual(
    unclassified,
    [],
    'POSTED-FREEZE-1 R1: a field reference of the posting or open-item schema is neither frozen nor explicitly free',
  );
});
