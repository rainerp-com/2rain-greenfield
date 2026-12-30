/**
 * COST-HOME-1: what a release says brings goods in at a cost. The built-in
 * receipts, bills and orders where they are there, all of them, exactly as
 * before; otherwise every record type an owner built that does.
 */
import { ordersDesign } from '../helpers/use-orders-design.js';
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
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  draftLinkedDocument,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { LINE_STOCK_SENTENCES } from '../../packages/customization/src/apply/line-stock.js';
import { costSourceSentences } from '../../packages/customization/src/cost-source-words.js';
import {
  hasStockCostInputs,
  takesAtCost,
} from '../../packages/customization/src/line-stock.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  deliveriesChange,
  DELIVERY,
  withoutOrders,
  withPurchases,
} from '../helpers/cost-home-designs.js';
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

/** What the application that ships declares and the frozen design does not know
 * (this file reads its release folder): bound as every right of an action is. */
const before = new Set(
  (ordersDesign().permissions as Row[]).map(({ permissionId }) => permissionId),
);
const newer = (authored: Json) =>
  (authored.permissions as Row[])
    .filter(
      ({ permissionId, action }) =>
        action === 'transition' &&
        !before.has(permissionId) &&
        !String(permissionId).includes('custom_'),
    )
    .map(({ permissionId, action, resource }) => ({
      action,
      permissionId,
      resource: (resource as Row).targetId,
    }));

/** The reads the released cost queries name, by query. */
function named(authored: Json) {
  const { application } = parseCompiledApplication(
    rentalApplication(authored as never, [
      ...customPermissionBindings(authored),
      ...newer(authored),
    ]),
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

const costedJobs = (application: Json) =>
  draftLinkedDocument(
    application,
    entity('location'),
    'Visits',
    'exactDecimal',
    {
      linesLabel: 'Parts',
      valueLabel: 'Needed',
      headerReference: { label: 'Customer', target: entity('party') },
      reference: { label: 'Product', target: entity('item') },
      stock: 'demandAndTakeWithCost',
      recordCost: true,
    },
  );

test('COST-HOME-1: with nothing that brings goods in at a cost, nothing takes them at one', () => {
  const empty = withPurchases(withoutOrders());
  assert.deepEqual(ownCostSources(model(empty)), []);
  // The first arrival at cost is offered; a take is not, and says why.
  assert.equal(hasStockCostInputs(empty), true);
  assert.equal(takesAtCost(empty), false);
  assert.ok(deliveriesChange(empty));
  const taken = costedJobs(changed(empty, deliveriesChange(empty)));
  assert.ok(taken);
  const refused = applyCustomizationPatches(empty, [
    preparePatchForRecording(CustomizationPatchSchema.parse(taken)),
  ]);
  assert.ok(
    refused.status === 'refused',
    'goods are taken at a cost that nothing brought in',
  );
  assert.equal(refused.message, LINE_STOCK_SENTENCES.costSource);
  // And the cost query names a read nobody can hold.
  for (const queries of named(empty))
    assert.deepEqual(Object.keys(queries).sort(), [
      'inventory_movement',
      'noCostSource',
    ]);
});

test('COST-HOME-1: the approver reads which roles a new arrival at cost takes something from', () => {
  const { operations } = documentStockDependencies(model(without))!;
  const receive = operations.find((o) => o.block.effect === 'receive')!;
  const issue = operations.find((o) => o.block.effect === 'issue')!;
  const right = (operationId: string) =>
    model(without).operations.find((o) => o.operationId === operationId)!
      .permission.targetId;
  const reads = (o: typeof receive) => o.reads.map((r) => r.permissionId!);
  const role = (label: string, may: 'all' | string[], choices?: string[]) => ({
    label,
    applicationPermissions: may,
    ...(choices && { choices }),
  });
  const own = new Set(
    ownCostSources(model(without))!.map((r) => r.permissionId),
  );
  const staffRoles = [
    role('Everything', 'all'),
    role('Receiver', [right(receive.operationId), ...reads(receive)]),
    role(
      'Fitter',
      [right(issue.operationId), ...reads(issue).filter((id) => !own.has(id))],
      ['takeStock'],
    ),
    role('Greeter', [reads(issue)[0]!]),
  ];
  const [from, to] = [without, both].map((authored) => ({
    ...model(authored),
    staffRoles,
  })) as unknown as Parameters<typeof costSourceSentences>;
  const said = costSourceSentences(from, to);
  assert.equal(said.length, 2, said.join('\n'));
  assert.match(
    said[0]!,
    /^Access change: “Deliveries” and “.*” will also bring goods in at a cost\./u,
  );
  assert.match(
    said[1]!,
    /^The role “Receiver” can then no longer press “.*” and see what goods cost, until it may read “Deliveries” and “.*”\.$/u,
    'the approver does not read which role loses the press',
  );
  // Nothing is said of a design that keeps the built-in records.
  const kept = withoutOrderingFor();
  assert.deepEqual(
    costSourceSentences(
      model(shipped) as unknown as Parameters<typeof costSourceSentences>[0],
      model(kept) as unknown as Parameters<typeof costSourceSentences>[1],
    ),
    [],
  );
});
