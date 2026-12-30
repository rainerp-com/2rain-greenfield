import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  fulfillmentBinding,
  holdOrderLineColumn,
  shippingOf,
  stockHoldBinding,
} from '../../packages/postgres-provider/src/fulfillment.js';
import { lineStockHoldIdentities } from '../../packages/postgres-provider/src/line-stock-hold.js';
import type { StorageTargetPayloadV1 } from '../../packages/compiler/src/index.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';

const invalid = { code: 'INVENTORY_POSTING_STORAGE_INVALID' };
const app = (kind: string, name: string) => `northstar.app:${kind}.${name}`;

/** The released storage without these record types and every link of theirs. */
function without(
  target: StorageTargetPayloadV1,
  names: readonly string[],
): StorageTargetPayloadV1 {
  const gone = new Set(names.map((name) => app('entity', name)));
  return {
    ...target,
    entities: target.entities.filter((e) => !gone.has(e.entityId)),
    relations: target.relations.filter(
      (r) => !gone.has(r.sourceEntityId) && !gone.has(r.targetEntityId),
    ),
  };
}
const ORDERS = [
  'shipment',
  'shipment_line',
  'sales_order',
  'sales_order_line',
  'sales_order_shipped',
  'party',
  'party_role',
];

test('HOLDS-HOME-1: a release with shipments binds its holds exactly as shipping does', async () => {
  const target = await governedStorageTarget();
  const shipping = fulfillmentBinding(target)!;
  const hold = stockHoldBinding(target)!;
  assert.deepEqual(hold, shipping);
  assert.ok(shippingOf(hold));
  assert.equal(
    holdOrderLineColumn(hold),
    target.relations.find(
      (r) => r.relationId === app('relation', 'reservation_order_line'),
    )!.relationColumn.physicalName,
  );
});

test('HOLDS-HOME-1: holds are found without a shipment, an order or a customer', async () => {
  const target = await governedStorageTarget();
  const shipping = fulfillmentBinding(target)!;
  const bare = without(target, ORDERS);
  assert.equal(fulfillmentBinding(bare), null);
  const hold = stockHoldBinding(bare)!;
  assert.ok(hold, 'the holds of a release without shipments were not found');
  for (const part of [
    'reservation',
    'reservationBalance',
    'movement',
    'balance',
    'item',
    'location',
  ] as const)
    assert.equal(hold[part].entityId, shipping[part].entityId);
  assert.equal(hold.shipmentLine, undefined);
  assert.equal(shippingOf(hold), null);
  assert.equal(holdOrderLineColumn(hold), null);
  // Orders without shipments: the hold still names its order line.
  const ordered = stockHoldBinding(
    without(target, ['shipment', 'shipment_line', 'sales_order_shipped']),
  )!;
  assert.equal(
    holdOrderLineColumn(ordered),
    holdOrderLineColumn(stockHoldBinding(target)!),
  );
});

test('HOLDS-HOME-1: half a hold, or two of one, is refused and never read as no holds', async () => {
  const target = await governedStorageTarget();
  const bare = without(target, ORDERS);
  for (const half of ['reservation', 'reservation_balance'])
    assert.throws(
      () => stockHoldBinding(without(bare, [half])),
      invalid,
      `a release without its ${half} was read as one without holds`,
    );
  assert.equal(
    stockHoldBinding(without(bare, ['reservation', 'reservation_balance'])),
    null,
  );
  for (const twice of ['reservation', 'reservation_balance']) {
    const one = bare.entities.find((e) => e.entityId === app('entity', twice))!;
    assert.throws(
      () =>
        stockHoldBinding({
          ...bare,
          entities: [
            ...bare.entities,
            {
              ...one,
              entityId: `northstar.sales:entity.${twice}`,
              physicalTableName: `${one.physicalTableName}_two`,
            },
          ],
        }),
      invalid,
    );
  }
  assert.throws(
    () =>
      stockHoldBinding({
        ...bare,
        relations: bare.relations.filter(
          (r) =>
            r.relationId !== app('relation', 'reservation_balance_reservation'),
        ),
      }),
    invalid,
  );
  // With shipments it stays what it was: the shipping binding refuses.
  assert.throws(
    () => stockHoldBinding(without(target, ['reservation'])),
    invalid,
  );
});

test('TAKEN-LINE-1: a save asks nothing of holds that name no record, where no line holds', async () => {
  const target = await governedStorageTarget();
  const bare: StorageTargetPayloadV1 = {
    ...target,
    entities: target.entities.map((e) =>
      e.entityId === app('entity', 'reservation')
        ? {
            ...e,
            columns: e.columns.filter(
              (c) => !c.canonicalFieldId.includes('reservation_held_for'),
            ),
          }
        : e,
    ),
  };
  assert.ok(stockHoldBinding(bare));
  const asked: unknown[] = [];
  const client = {
    query: (...input: unknown[]) => {
      asked.push(input);
      return Promise.resolve({ rows: [] });
    },
  } as unknown as Parameters<typeof lineStockHoldIdentities>[0];
  for (const effectKind of ['createRecordEffect', 'transitionStateEffect'])
    await lineStockHoldIdentities(
      client,
      bare,
      { operations: [] },
      [
        {
          operationId: app('operation', 'receipt_action_post'),
          effectKind,
          entityId: app('entity', 'receipt'),
          recordId: 'one',
        },
      ],
      { tenantId: 't', environmentId: 'e' },
    );
  assert.deepEqual(asked, []);
});
