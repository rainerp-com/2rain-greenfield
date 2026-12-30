/**
 * RETURN-PART-1: the declaration of a return with its own lines
 * (documentStock/v7), what the compiler refuses, and which lines a return
 * chooses. The posting itself is on PostgreSQL
 * (test/postgres/document-stock-part-return*.test.ts).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { STOCK_PART_RETURN_OPERATION_READER } from '../../packages/canonical-model/src/inventory-document-posting.js';
import {
  compileApplication,
  PROJECTION_FAMILY_IDS,
} from '../../packages/compiler/src/index.js';
import { chooseReturnLines } from '../../packages/postgres-provider/src/document-stock-part-return.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { compilerInput, normalizedBytes } from '../compiler/helpers.js';
import {
  addFullReturn,
  stockIssueApplication,
  stockIssueFixture,
} from '../helpers/document-stock-fixture.js';
import type { Authored } from '../helpers/open-item-fixture.js';

const reasons = (change: (f: { app: Authored; block: Authored }) => void) => {
  const f = stockIssueFixture();
  f.block.bindingVersion = 'documentStock/v2';
  const { block } = addFullReturn(f, 'custom_material_slip', true);
  change({ app: f.app, block });
  const result = compileApplication(compilerInput(normalizedBytes(f.app)));
  return result.status === 'failed'
    ? result.diagnostics.map((d) => d.rule)
    : [];
};
const row = (app: Authored, collection: string, key: string, id: string) =>
  (app[collection] as Authored[]).find((r) => r[key] === id)!;

test('a return with its own lines compiles, and asks for its own reader', () => {
  assert.deepEqual(
    reasons(() => {}),
    [],
  );
  const f = stockIssueApplication('part', true, true);
  const release = parseCompiledApplication(f.application).application;
  assert.equal(
    release.compiled.bundle.releaseManifest.projections.find(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
    )?.requiredRuntimeCapability.minimumVersion,
    STOCK_PART_RETURN_OPERATION_READER,
  );
  assert.equal(f.storage.documentStock?.version, 11);
  const reads = f.storage.documentStock.operations.find(
    (o) => o.block.effect === 'return',
  )!.reads;
  assert.ok(
    reads.some(
      (r) => r.entityId === f.fullReturn!.block.lines.entity && r.permissionId,
    ),
    'putting back needs no read of the return lines',
  );
});

test('a return line must be the return’s own child, of a line of its issue, with an exact quantity', () => {
  const expect = (
    reason: string,
    change: Parameters<typeof reasons>[0],
    why: string,
  ) => assert.ok(reasons(change).includes(reason), why);
  expect(
    'lines',
    ({ block }) => {
      block.lines.relation = block.lines.originalLine;
    },
    'a line that is not the child of the return',
  );
  expect(
    'lines',
    ({ block }) => {
      block.lines.entity = block.header.entity;
    },
    'the return is no line of itself',
  );
  expect(
    'lines.originalLine',
    ({ app, block }) => {
      row(
        app,
        'relations',
        'relationId',
        block.lines.originalLine,
      ).targetEntity.targetId = block.header.entity;
    },
    'a line of another document',
  );
  expect(
    'lines.quantity',
    ({ app, block }) => {
      row(app, 'fields', 'fieldId', block.lines.quantity).presence = 'optional';
    },
    'a line without a quantity',
  );
  expect(
    'lines.quantity',
    ({ app, block }) => {
      row(app, 'fields', 'fieldId', block.lines.quantity).fieldType.scale += 1;
    },
    'more decimals than the issue keeps',
  );
});

test('a return chooses its lines: typed, everything still out, or what it already posted', () => {
  const out = [
    { id: 'a', quantity: '7', returned: '2', own: null },
    { id: 'b', quantity: '1.25', returned: '1.25', own: null },
    { id: 'c', quantity: '0.5', returned: '0.125', own: null },
  ];
  const typed = (line: string | null, quantity: string | null, id = 'r1') => ({
    id,
    revision: '1',
    line,
    quantity,
  });
  const chosen = (...lines: Parameters<typeof chooseReturnLines>) =>
    chooseReturnLines(...lines).rows.map((r) => [r.id, r.quantity]);
  assert.deepEqual(chosen(out, []), [
    ['a', '5'],
    ['c', '0.375'],
  ]);
  assert.deepEqual(chosen(out, [typed('a', '5')]), [['a', '5']]);
  for (const [lines, sentence] of [
    [[typed('a', '6')], 'Only 5 is still out, not 6.'],
    [[typed('a', '0')], 'Enter a quantity above zero'],
    [[typed('a', '-1')], 'Enter a quantity above zero'],
    [[typed('a', null)], 'Enter a quantity above zero'],
    [[typed('b', '1')], 'Everything taken on this line is already back.'],
    [[typed('z', '1')], 'not a line of this slip'],
    [[typed(null, '1')], 'not a line of this slip'],
    [[typed('a', '1'), typed('a', '1', 'r2')], 'once on one slip'],
  ] as const)
    assert.throws(
      () => chooseReturnLines(out, lines),
      (error: Error) =>
        'code' in error &&
        error.code === 'INVENTORY_DOCUMENT_RETURN_QUANTITY' &&
        error.message.includes(sentence),
      sentence,
    );
  // Posted: what it posted, whatever a later return left.
  const later = [{ ...out[0]!, returned: '7', own: '2' }, out[1]!];
  assert.deepEqual(chosen(later, [typed('a', '2')]), [['a', '2']]);
  assert.deepEqual(chosen(later, []), [['a', '2']]);
  // A return cannot be chosen from a basis that states no returned quantity.
  assert.throws(() =>
    chooseReturnLines([{ ...out[0]!, returned: null }], [typed('a', '1')]),
  );
});
