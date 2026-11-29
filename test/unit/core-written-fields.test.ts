/**
 * HARDEN-F1: a stored derived value cannot read a decimal a platform core
 * writer sets by direct SQL (stock count, settlement, order lifecycle,
 * progress projections): nothing recomputes the derived value when the core
 * writes, so it would stay stale until an operand edit. Expected-red control:
 * test/evidence/HARDEN-F1.expected-red.json (a CORE_WRITTEN_FIELDS entry
 * removed).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  CORE_WRITTEN_FIELDS,
  coreWrittenRole,
} from '../../packages/canonical-model/src/core-written-fields.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import { PAYABLES_SETTLEMENT_SPEC } from '../../packages/postgres-provider/src/payables-capability-executor.js';
import { RECEIVABLES_SETTLEMENT_SPEC } from '../../packages/postgres-provider/src/receivables-capability-executor.js';
import { chainAuthored } from '../helpers/derived-chains-fixture.js';
import { LINES, l, NS } from '../helpers/line-totals-fixture.js';

/**
 * The chain fixture, with the operand the discount derivation reads renamed
 * to `fieldLocal` and its field declared on a record type `entityLocal`: the
 * binder matches a core writer's storage by local id, as the writer does.
 * (Only the field's own entity reference moves; the refusal is by operand.)
 */
function readsCoreField(entityLocal: string, fieldLocal: string): unknown {
  const renamed = JSON.parse(
    JSON.stringify(normalizeApplicationPackage(chainAuthored())).replaceAll(
      `"${l('discount')}"`,
      `"${NS}:field.${fieldLocal}"`,
    ),
  ) as { fields: { fieldId: string; entity: { targetId: string } }[] };
  const field = renamed.fields.find(
    (candidate) => candidate.fieldId === `${NS}:field.${fieldLocal}`,
  );
  assert.ok(field && field.entity.targetId === LINES);
  field.entity.targetId = `${NS}:entity.${entityLocal}`;
  return renamed;
}

test('HARDEN-F1: a stored derived value cannot read a stock-count or settlement figure the core writes directly', () => {
  // Controls: the fixture binds, and the match is by record type AND field,
  // so a same-named field elsewhere and an uncomputed count field stay legal.
  assert.equal(
    bindLineTotals(normalizeApplicationPackage(chainAuthored())).status,
    'bound',
  );
  assert.equal(
    coreWrittenRole(
      `${NS}:field.stock_count_line_counted_quantity`,
      `${NS}:entity.custom_count`,
    ),
    undefined,
  );
  assert.equal(
    coreWrittenRole(
      `${NS}:field.stock_count_line_physical_quantity`,
      `${NS}:entity.stock_count_line`,
    ),
    undefined,
  );
  for (const [entity, field, role] of [
    [
      'stock_count_line',
      'stock_count_line_counted_quantity',
      'counted quantity',
    ],
    ['stock_count_line', 'stock_count_line_variance_quantity', 'variance'],
    [
      'stock_count_line',
      'stock_count_line_expected_quantity',
      'expected quantity',
    ],
    ['customer_invoice_line', 'customer_invoice_line_amount', 'line amount'],
    ['vendor_bill_line', 'vendor_bill_line_unit_price', 'line unit price'],
    [
      'purchase_order_line',
      'purchase_order_line_ordered_quantity',
      'ordered quantity',
    ],
  ] as const) {
    const result = bindLineTotals(readsCoreField(entity, field) as never);
    assert.equal(result.status, 'refused', `${field} was read`);
    assert.equal(
      result.status === 'refused' && result.message,
      `A stored derived value cannot read the document's ${role}, which the server writes; compute it as a derived total of the record instead.`,
      `${field} was read`,
    );
  }
});

test('HARDEN-F1: every decimal the settlement executor writes on a document or its lines is core-written', () => {
  // A drift guard: a new figure the executor writes must be named in
  // CORE_WRITTEN_FIELDS (a decimal) or here (not a decimal).
  const source = readFileSync(
    'packages/postgres-provider/src/settlement-capability-executor.ts',
    'utf8',
  );
  const notDecimal = new Set([
    'state',
    'currency',
    'due_date',
    'payment_terms',
    'item_id',
    'line_number',
    'unit_id',
  ]);
  for (const spec of [RECEIVABLES_SETTLEMENT_SPEC, PAYABLES_SETTLEMENT_SPEC]) {
    for (const [helper, entity] of [
      ['documentField', spec.entities.document],
      ['documentLineField', spec.entities.line],
    ] as const) {
      const names = new Set(
        [
          ...source.matchAll(new RegExp(`${helper}\\('([a-z_]+)'\\)`, 'gu')),
        ].map((match) => match[1]!),
      );
      if (helper === 'documentField') {
        names.add('paid_amount');
        names.add('credited_amount');
      }
      assert.ok(names.size > 3, `${helper} found no written fields`);
      for (const name of names) {
        if (notDecimal.has(name)) continue;
        assert.ok(
          coreWrittenRole(
            `${NS}:field.${entity}_${name}`,
            `${NS}:entity.${entity}`,
          ),
          `${entity}_${name} is written by the settlement executor`,
        );
      }
    }
  }
});

test('HARDEN-F1: the stock-count route writes exactly the line decimals named as core-written', () => {
  const source = readFileSync(
    'packages/postgres-provider/src/stock-count-route.ts',
    'utf8',
  );
  const group = CORE_WRITTEN_FIELDS.find(
    (g) => g.entity === 'stock_count_line',
  );
  assert.ok(group);
  for (const local of [
    'stock_count_line_expected_quantity',
    'stock_count_line_counted_quantity',
    'stock_count_line_variance_quantity',
  ]) {
    assert.ok(source.includes(`'${local}'`), `${local} is bound by the route`);
    assert.ok(
      group.fields.some(([field]) => field === local),
      local,
    );
  }
});
