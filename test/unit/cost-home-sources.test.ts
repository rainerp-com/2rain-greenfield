/**
 * COST-HOME-1: what a release says brings goods in at a cost. The built-in
 * receipts, bills and orders where they are there, all of them, exactly as
 * before; otherwise every record type an owner built that does.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ownCostReads } from '../../packages/canonical-model/src/item-costs.js';
import {
  costReads,
  documentStockDependencies,
  ownCostSources,
} from '../../packages/compiler/src/document-stock-dependencies.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { hasStockCostInputs } from '../../packages/customization/src/line-stock.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  deliveriesChange,
  DELIVERY,
  withoutOrders,
  withPurchases,
} from '../helpers/cost-home-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import {
  ARRIVAL,
  changed,
  entity,
  type Json,
  ns,
  withoutOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { normalized } from '../helpers/three-in-one-setup.js';

type Row = Record<string, unknown>;
const shipped = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Json;
const model = (authored: Json) =>
  normalized(authored) as Parameters<typeof costReads>[0];
const BUILT_IN = [
  'inventory_movement',
  'goods_receipt',
  'goods_receipt_line',
  'vendor_bill',
  'vendor_bill_line',
  'purchase_order',
  'purchase_order_line',
].map(entity);
const OWN = [ARRIVAL, `${ARRIVAL}_lines`, DELIVERY, `${DELIVERY}_lines`].map(
  entity,
);

const without = withPurchases(withoutOrderingFor(false, withoutOrders()));
const both = changed(without, deliveriesChange(without));

/** The reads the released cost queries name, by query. */
function named(authored: Json) {
  const { application } = parseCompiledApplication(
    rentalApplication(authored as never, customPermissionBindings(authored)),
  );
  const { queries } = projectionPayload<{ queries: Row[] }>(
    application.compiled,
    PROJECTION_FAMILY_IDS.queryCatalog,
  );
  return ['get', 'list'].map((kind) => {
    const query = queries.find(
      (q) => q.queryId === `${ns}query.inventory_value_${kind}`,
    )!;
    return (query.readModel as { queries: Row }).queries;
  });
}

test('COST-HOME-1: with the built-in records in the release nothing else is asked', () => {
  const authored = withoutOrderingFor();
  assert.equal(ownCostSources(model(authored)), null);
  assert.deepEqual(
    costReads(model(authored)).map((r) => r.entityId),
    BUILT_IN,
  );
  assert.doesNotMatch(
    JSON.stringify(documentStockDependencies(model(authored))),
    /costSource/u,
  );
  const model7 = (shipped.queries as Row[]).find(
    (q) => q.queryId === `${ns}query.inventory_value_get`,
  )!.readModel as { queries: Row };
  for (const queries of named(authored)) {
    assert.deepEqual(queries, model7.queries);
    assert.deepEqual(ownCostReads(queries), {});
  }
});

test('COST-HOME-1: without them every costed action and the cost query ask for all that brings goods in', () => {
  assert.deepEqual(
    costReads(model(both)).map((r) => [r.entityId, r.costSource ?? false]),
    [[BUILT_IN[0], false], ...OWN.map((id) => [id, true])],
  );
  const { operations } = documentStockDependencies(model(both))!;
  const costed = operations.filter((o) => o.block.costing !== 'quantityOnly');
  assert.ok(costed.length >= 4);
  for (const operation of costed) {
    const asked = operation.reads.map((r) => r.entityId);
    assert.equal(new Set(asked).size, asked.length, 'a read is asked twice');
    for (const id of OWN)
      assert.ok(
        asked.includes(id),
        `${operation.operationId} does not ask for ${id}`,
      );
    assert.ok(operation.reads.every((r) => r.queryId && r.permissionId));
  }
  for (const queries of named(both))
    assert.deepEqual(
      Object.keys(ownCostReads(queries)).sort(),
      [...OWN].sort(),
    );
});

test('COST-HOME-1: a release with a part of the built-in records is refused, never read as one with none', () => {
  // Bills that are gone, receipts that stay.
  const half = structuredClone(shipped);
  for (const row of half.entities as Row[])
    if (String(row.entityId).endsWith(':entity.vendor_bill_line'))
      row.lifecycle = 'retired';
  for (const row of half.queries as Row[])
    if (String(row.queryId).endsWith(':query.vendor_bill_line_list'))
      row.lifecycle = 'retired';
  const reads = costReads({
    ...model(shipped),
    entities: model(shipped).entities.filter(
      (e) => !e.entityId.endsWith(':entity.vendor_bill_line'),
    ),
    queries: model(shipped).queries.filter(
      (q) => !q.queryId.endsWith(':query.vendor_bill_line_list'),
    ),
  } as Parameters<typeof costReads>[0]);
  assert.deepEqual(
    reads.map((r) => r.entityId),
    BUILT_IN,
    'the missing part is not asked for',
  );
  assert.equal(
    reads.find((r) => r.entityId === entity('vendor_bill_line'))!.queryId,
    null,
  );
  assert.equal(hasStockCostInputs(half), false);
});

test('COST-HOME-1: a company with no such record yet can still take stock at cost', () => {
  const empty = withoutOrders();
  assert.deepEqual(ownCostSources(model(empty)), []);
  assert.equal(hasStockCostInputs(empty), true);
});
