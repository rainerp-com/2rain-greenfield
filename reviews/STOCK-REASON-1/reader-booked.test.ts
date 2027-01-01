/**
 * READ-STOCK-REASON-1, the reader's own case (copy into test/postgres to run):
 * goods that are booked for an order. The button may take what is free and not
 * one piece more, the same as the page of a stock document.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { N } from '../helpers/engine-press.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import {
  correctedStock,
  correcting,
  correctingApplication,
} from '../helpers/stock-correct-world.js';

test('the reader: booked goods', { timeout: 600_000 }, async () =>
  withOrderEntryFixture(
    async (fixture) => {
      const { app, scope, location: room, customer } = fixture as typeof fixture & {
        customer: string;
      };
      const w = await correctedStock(fixture);
      const c = correcting(app.runtime, scope);
      await w.onlyPlace(room);
      await w.settings('codeOnly');
      const reels = await w.product('Kite reels');
      await c.done('addStock', reels, { quantity: '10' });
      const now = new Date().toISOString();
      const order = await fixture.create('sales_order', {
        customer_party_id: customer ?? '71000000-0000-4000-8000-000000000001',
        order_date: now,
        requested_date: now,
        currency: 'CAD',
        ship_to_name: 'Dock',
        ship_to_street: '1 Reed Way',
        ship_to_city: 'Calgary',
        ship_to_region: 'AB',
        ship_to_postal_code: 'T2P 0A1',
        ship_to_country: 'Canada',
      });
      const line = await fixture.create(
        'sales_order_line',
        {
          line_number: '1',
          item_id: reels,
          ordered_quantity: '8',
          unit_id: 'EA',
          unit_price: '5',
        },
        { order: order.recordId },
      );
      await fixture.invoke('sales_order_release', {
        recordId: order.recordId,
        expectedRevision: order.revision,
      });
      const hold = await fixture.create(
        'reservation',
        {
          item_id: reels,
          location_id: room,
          number: 'RSV-R',
          quantity: '8',
          reason: 'Arranged',
          state: `${N}option.reservation_state_draft`,
          unit_id: 'EA',
        },
        { order_line: line.recordId },
      );
      await fixture.invoke('reservation_reserve', {
        recordId: hold.recordId,
        expectedRevision: hold.revision,
      });
      const before = await w.everything();
      const three = await c.read('takeOffStock', reels, { quantity: '3' });
      console.log('OUT booked', JSON.stringify(three).slice(0, 300));
      assert.equal(three?.kind, 'refused');
      assert.deepEqual(await w.everything(), before);
      await assert.rejects(
        w.byThePage({
          item: reels,
          quantity: '-3',
          place: room,
          reason: 'LOST',
          words: null,
        }),
        /RESERVATION_SHORTAGE/u,
      );
      await c.done('takeOffStock', reels, { quantity: '2' });
      assert.equal(await w.onHand(reels), 8);
    },
    'demo',
    0,
    0,
    correctingApplication(),
  ),
);
