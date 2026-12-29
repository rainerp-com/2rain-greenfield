// postgres-suite: postgres-518 (estimate 260 s)
/**
 * WAITING-STOCK-1 on PostgreSQL: where units of an item are kept for booking,
 * what comes in is given to nobody by itself. A unit is recorded and booked
 * before it is here; the truck that brings it must not serve a line that
 * waits. At another place the same line gets what comes.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';

import { NS, withAgentWorlds } from '../agent/agent-world.js';
import {
  ARRIVAL,
  changed,
  companyDay,
  entity,
  ORDER,
  orderingChange,
  waitsChange,
  withOrders,
  type Json,
} from '../helpers/part-for-record-designs.js';
import { costedStockWork } from '../helpers/unit-stock-costs.js';
import {
  costedUnitStock,
  unitStockRelease,
  VISIT_LINES,
} from '../helpers/unit-stock-fixture.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

test(
  'WAITING-STOCK-1: what comes where units are booked is held for no line',
  { timeout: 900_000 },
  async () => {
    const stocked = costedUnitStock();
    const orders = withOrders(stocked.app);
    // A visit stands in its first step here: its lines wait there only because
    // the owner says so.
    const ordering = changed(
      changed(orders, orderingChange(orders, 'custom_visit')),
      waitsChange('Planned', 'custom_visit'),
    );
    const release = unitStockRelease({
      ...ordering,
      package: { ...(ordering.package as Json), provenance: 'firstParty' },
    } as never);
    await withAgentWorlds('waiting-stock-booked', async (worlds) => {
      const world = await worlds.fresh('waiting-stock-booked', release);
      const admin = new pg.Pool({ connectionString: world.databaseUrl });
      try {
        const u = await unitStockWorld(world, admin);
        const supplier = (
          await admin.query<{ id: string }>(
            `SELECT record_id::text AS id FROM ${u.table('party')} WHERE archived_at IS NULL LIMIT 1`,
          )
        ).rows[0]!.id;
        const work = costedStockWork({
          world,
          admin,
          supplier,
          take: stocked.take,
          back: stocked.back,
        });
        const [yard, shop, out] = [
          await u.location('Yard'),
          await u.location('Shop'),
          await u.location('Out'),
        ];
        const item = await work.newItem();
        // The unit is recorded in the yard and booked; its goods come later.
        await u.confirmedVisit(await u.unitOf(yard, out, item));
        const waits = async (place: string) => {
          const visit = await world.create('custom_visit', { name: 'Waits' });
          return (
            await world.create(
              VISIT_LINES,
              { line_number: '1', qty: '1' },
              { parent: visit.recordId, item, take_from: place },
            )
          ).recordId;
        };
        const [inYard, inShop] = [await waits(yard), await waits(shop)];
        const entry = {
          line_number: '1',
          description: 'Entry',
          unit: 'EA',
        };
        const act = async (type: string, id: string, local: string) =>
          world.invoke(`${type}_action_${local}`, {
            recordId: id,
            expectedRevision: (await world.read(type, id)).revision,
          });
        /** One is ordered for nobody and received at `place`. */
        const arrives = async (place: string) => {
          const order = await world.create(
            ORDER,
            { name: 'Order', currency: 'CAD' },
            { supplier, location: place },
          );
          const { recordId: origin } = await world.create(
            `${ORDER}_lines`,
            { ...entry, requested: '1', unit_rate: '4', amount: '4' },
            { parent: order.recordId, product: item },
          );
          await act(ORDER, order.recordId, 'open');
          const truck = await world.create(
            ARRIVAL,
            {
              name: 'Truck',
              currency: 'CAD',
              received_at: {
                schemaVersion: 'northstar.date-time-value/v1',
                civil: `${companyDay(-1)}T12:00`,
              },
            },
            { source: order.recordId, location: place },
          );
          await world.create(
            `${ARRIVAL}_lines`,
            { ...entry, arrived: '1', unit_cost: '4' },
            {
              parent: truck.recordId,
              product: item,
              origin,
              stock_location: place,
            },
          );
          await act(ARRIVAL, truck.recordId, 'mark_ready');
          await (
            await work.reviewed(
              `${NS}:operation.${ARRIVAL}_action_receive_stock`,
              truck.recordId,
            )
          )();
        };
        const reservation = u.storage.entities.find(
          (e) => e.entityId === entity('reservation'),
        )!;
        const column = (name: string) =>
          pg.escapeIdentifier(
            reservation.columns.find(
              (c) => c.canonicalFieldId === `${NS}:field.reservation_${name}`,
            )!.physicalName,
          );
        const heldFor = async (line: string) =>
          (
            await admin.query<{ n: string }>(
              `SELECT trim_scale(coalesce(sum(${column('quantity')}),0))::text AS n
                 FROM ${u.table('reservation')}
                WHERE ${column('held_for_line')}=$1 AND ${column('state')}=$2`,
              [line, `${NS}:option.reservation_state_active`],
            )
          ).rows[0]!.n;
        await arrives(yard);
        assert.equal(await u.onHand(yard, item), 1);
        assert.equal(
          await heldFor(inYard),
          '0',
          'what came for a booked unit was held for a line that waits',
        );
        await arrives(shop);
        assert.equal(await heldFor(inShop), '1');
      } finally {
        await admin.end();
        await (world as typeof world & { close(): Promise<void> }).close();
      }
    });
  },
);
