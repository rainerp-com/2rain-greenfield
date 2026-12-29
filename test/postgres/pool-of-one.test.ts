// postgres-suite: postgres-584 (estimate 120 s)
/**
 * GENERATE-POOL-1: the shared stock and money actions, each pressed while the
 * runtime login has one connection. An action that asked for a second one
 * while its own transaction is open would stand still here; with as many
 * people as the pool has connections it would stand still for all of them.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { withAgentWorlds } from '../agent/agent-world.js';
import {
  ids,
  invoice,
  onHand,
  openingStock,
  pay,
  purchaseOrder,
  salesOrder,
  ship,
} from '../agent/arrange.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';

test(
  'stock and money actions take one connection at a time',
  { timeout: 900_000 },
  async (t) => {
    await withAgentWorlds('pool-of-one', async (worlds) => {
      const world = await worlds.fresh('actions');
      const { notebook, calgary, cascade, lethbridge } = ids();
      const lines = [{ item: notebook, quantity: '4', price: '12.5' }];
      try {
        await t.test('posting stock', async () => {
          await onPoolOfOne('posting stock', () =>
            openingStock(world, notebook, calgary, '20'),
          );
          assert.equal(await onHand(world, notebook, calgary), 20);
        });
        await t.test('ordering, reserving and shipping', async () => {
          await onPoolOfOne('placing a purchase order', () =>
            purchaseOrder(world, cascade, lines),
          );
          const order = await onPoolOfOne('confirming a sales order', () =>
            salesOrder(world, lethbridge, lines),
          );
          await onPoolOfOne('reserving and shipping', () =>
            ship(world, order, notebook, '4', calgary),
          );
          assert.equal(await onHand(world, notebook, calgary), 16);
          const posted = await onPoolOfOne('posting an invoice', () =>
            invoice(world, order.recordId),
          );
          assert.equal(posted.total, '50');
          await onPoolOfOne('posting a payment', () =>
            pay(world, posted.recordId, posted.total),
          );
        });
      } finally {
        await world.close();
      }
    });
  },
);
