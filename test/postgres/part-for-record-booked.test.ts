// postgres-suite: postgres-408 (estimate 305 s)
/**
 * PART-FOR-JOB-1, review round 1: a unit that is booked is not free on the
 * shelf. Five are on hand and a booking holds one, so a record that needs five
 * is short of one: the same one its own Take is refused.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import pg from 'pg';

import { orderedForRead } from '../../packages/postgres-provider/src/ordered-for-read.js';
import { withReadSnapshot } from '../../packages/postgres-provider/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, NS, withAgentWorlds } from '../agent/agent-world.js';
import {
  ARRIVAL,
  changed,
  companyDay,
  entity,
  ORDER,
  orderingChange,
  SENT,
  withGoodsBack,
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
  'PART-FOR-JOB-1: what a booking keeps back is not free for a record',
  { timeout: 900_000 },
  async () => {
    const stocked = costedUnitStock();
    const orders = withOrders(stocked.app);
    const ordering = changed(
      withGoodsBack(changed(orders, orderingChange(orders, 'custom_visit'))),
      {
        kind: 'extendLifecycle',
        entity: entity('custom_visit'),
        states: [],
        transitions: [],
        editableIn: ['Started'],
      },
    );
    const release = unitStockRelease({
      ...ordering,
      package: { ...(ordering.package as Json), provenance: 'firstParty' },
    } as never);
    await withAgentWorlds('part-for-record-booked', async (worlds) => {
      const world = await worlds.fresh('part-for-record-booked', release);
      const admin = new pg.Pool({ connectionString: world.databaseUrl });
      const login = new URL(world.databaseUrl);
      login.username = 'north_star_runtime';
      const reader = new pg.Pool({ connectionString: login.href, max: 4 });
      try {
        const u = await unitStockWorld(world, admin);
        const supplier = (
          await admin.query<{ id: string }>(
            `SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`,
          )
        ).rows[0]!.id;
        const work = costedStockWork({
          world,
          admin,
          supplier,
          take: stocked.take,
          back: stocked.back,
        });
        const [yard, out] = [await u.location('Yard'), await u.location('Out')];
        const item = await work.newItem();
        await work.receive(item, yard);
        await work.takeOut(item, yard, '15');
        await u.confirmedVisit(await u.unitOf(yard, out, item));

        const { recordId } = await world.create('custom_visit', {
          name: 'Parts',
        });
        await world.invoke(`${VISIT_LINES}_create`, {
          recordId: randomUUID(),
          legalEntityId: COMPANY,
          values: {
            [`${NS}:field.${VISIT_LINES}_line_number`]: '1',
            [`${NS}:field.${VISIT_LINES}_qty`]: '5',
          },
          relations: {
            [`${NS}:relation.${VISIT_LINES}_parent`]: recordId,
            [`${NS}:relation.${VISIT_LINES}_item`]: item,
            [`${NS}:relation.${VISIT_LINES}_take_from`]: yard,
          },
        });
        const gateway = world.runtime.queryGateway;
        const page = (hidden?: string) =>
          world.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view: RequestRuntimeView) =>
              withReadSnapshot(reader, () =>
                orderedForRead(
                  {
                    previewEligibility: (...asked) =>
                      gateway.previewEligibility(...asked),
                    invoke: (v, request) =>
                      (request as { queryId: string }).queryId === hidden
                        ? Promise.reject(new Error('denied'))
                        : gateway.invoke(v, request),
                  },
                  reader,
                ).forRecord(view, COMPANY, {
                  entityId: entity('custom_visit'),
                  recordId,
                }),
              ),
          );
        const supply = await page();
        assert.ok(supply?.status === 'ready', JSON.stringify(supply));
        assert.deepEqual(
          [supply.shelfRead, supply.lines.map((l) => [l.owed, l.toOrder])],
          [true, [['5', '1']]],
          'a booked unit is counted as free on the shelf',
        );
        // Who may not read the units is told no shelf at all.
        const blind = await page(`${NS}:query.custom_equipment_list`);
        assert.ok(blind?.status === 'ready', JSON.stringify(blind));
        assert.deepEqual(
          [blind.shelfRead, blind.lines.map((l) => l.toOrder)],
          [false, ['5']],
        );
        await assert.rejects(
          world.invoke('custom_visit_action_begin', {
            recordId,
            expectedRevision: (await world.read('custom_visit', recordId))
              .revision,
          }),
          { code: 'INVENTORY_STOCK_BOOKED' },
        );

        // BATCH-260, with BOOKED-NUMBER-1: 3 of the booked item arrive for a
        // record's line and 1 goes back. The rule that keeps the booked unit
        // back reads the hold in the transaction that writes and lowers it.
        const other = await work.newItem();
        const liveSupplier = (
          await admin.query<{ id: string }>(
            `SELECT record_id::text AS id FROM ${u.table('party')} WHERE archived_at IS NULL LIMIT 1`,
          )
        ).rows[0]!.id;
        const shelf = await u.location('Shelf');
        const act = async (type: string, id: string, local: string) =>
          world.invoke(`${type}_action_${local}`, {
            recordId: id,
            expectedRevision: (await world.read(type, id)).revision,
          });
        const post = async (operation: string, id: string) =>
          (await work.reviewed(`${NS}:operation.${operation}`, id))();
        // Everything is dated yesterday: a cost is fixed in the order of time.
        const at = (time: string) => ({
          schemaVersion: 'northstar.date-time-value/v1',
          civil: `${companyDay(-1)}T${time}`,
        });
        const link = u.storage.relations
          .find(
            (r) =>
              r.sourceEntityId === entity(`${ORDER}_lines`) &&
              r.targetEntityId === entity(VISIT_LINES),
          )!
          .relationId.slice(`${NS}:relation.${ORDER}_lines_`.length);
        const entry = { line_number: '1', description: 'Entry', unit: 'EA' };
        /** Ordered and received, for the line of a record or for nobody. */
        const arrives = async (time: string, quantity: string, of?: string) => {
          const order = await world.create(
            ORDER,
            { name: `Order ${time}`, currency: 'CAD' },
            { supplier: liveSupplier, location: shelf },
          );
          const { recordId: orderLine } = await world.create(
            `${ORDER}_lines`,
            { ...entry, requested: quantity, unit_rate: '4', amount: '4' },
            {
              parent: order.recordId,
              product: other,
              ...(of && { [link]: of }),
            },
          );
          await act(ORDER, order.recordId, 'open');
          const truck = await world.create(
            ARRIVAL,
            { name: `Truck ${time}`, currency: 'CAD', received_at: at(time) },
            { source: order.recordId, location: shelf },
          );
          const { recordId: came } = await world.create(
            `${ARRIVAL}_lines`,
            { ...entry, arrived: quantity, unit_cost: '4' },
            {
              parent: truck.recordId,
              product: other,
              origin: orderLine,
              stock_location: shelf,
            },
          );
          await act(ARRIVAL, truck.recordId, 'mark_ready');
          await post(`${ARRIVAL}_action_receive_stock`, truck.recordId);
          return { truck: truck.recordId, orderLine, came };
        };
        await arrives('10:00', '1');
        await u.confirmedVisit(await u.unitOf(shelf, out, other));
        const visit = await world.create('custom_visit', { name: 'Three' });
        const { recordId: line } = await world.create(
          VISIT_LINES,
          { line_number: '1', qty: '3' },
          { parent: visit.recordId, item: other, take_from: shelf },
        );
        const { truck, orderLine, came } = await arrives('12:00', '3', line);
        const reservation = u.storage.entities.find(
          (e) => e.entityId === entity('reservation'),
        )!;
        const column = (name: string) =>
          pg.escapeIdentifier(
            reservation.columns.find(
              (c) => c.canonicalFieldId === `${NS}:field.reservation_${name}`,
            )!.physicalName,
          );
        const heldNow = async (of = line) =>
          (
            await admin.query<{ quantity: string }>(
              `SELECT trim_scale(coalesce(sum(${column('quantity')}),0))::text AS quantity
                 FROM ${u.table('reservation')}
                WHERE ${column('held_for_line')}=$1 AND ${column('state')}=$2`,
              [of, `${NS}:option.reservation_state_active`],
            )
          ).rows[0]!.quantity;
        assert.deepEqual(
          [await heldNow(), await u.onHand(shelf, other)],
          ['3', 4],
        );
        const sent = await world.create(
          SENT,
          { name: 'Return', sent_back_at: at('13:00') },
          { arrival: truck },
        );
        await world.create(
          `${SENT}_lines`,
          { ...entry, quantity: '1' },
          { parent: sent.recordId, arrival_line: came, order_line: orderLine },
        );
        await act(SENT, sent.recordId, 'mark_ready');
        await post(`${SENT}_action_move_goods`, sent.recordId);
        assert.deepEqual(
          [await heldNow(), await u.onHand(shelf, other)],
          ['2', 3],
          'what went back is still held beside the booked unit',
        );

        // TAKEN-LINE-1: a part added to a record that is under way already. 5
        // are on hand and 1 is booked: 4 are held, and the save goes through.
        const underWay = await world.create('custom_visit', { name: 'Later' });
        await act('custom_visit', underWay.recordId, 'begin');
        const { recordId: added } = await world.create(
          VISIT_LINES,
          { line_number: '1', qty: '5' },
          { parent: underWay.recordId, item, take_from: yard },
        );
        assert.equal(
          await heldNow(added),
          '4',
          'a line saved beside a booked unit holds what the booking keeps',
        );
      } finally {
        await reader.end();
        await admin.end();
        await (world as typeof world & { close(): Promise<void> }).close();
      }
    });
  },
);
