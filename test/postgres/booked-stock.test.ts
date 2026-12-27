// postgres-suite: postgres-535 (estimate 252 s)
/**
 * BOOKED-STOCK-1: a unit that is also stock and is booked, or out on a booking,
 * is not free to leave stock some other way. On hand and value never change
 * because of a booking; items nobody books keep today's figures.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';

import {
  COMPANY,
  NS,
  seededId,
  withAgentWorlds,
  type AgentWorld,
} from '../agent/agent-world.js';
import { bookedStockRead } from '../../packages/postgres-provider/src/booked-stock-read.js';
import { NAMES, salesOrder, ship } from '../agent/arrange.js';
import { costedStockWork } from '../helpers/unit-stock-costs.js';
import { costedUnitStock } from '../helpers/unit-stock-fixture.js';
import {
  unitStockWorld,
  type UnitStockWorld,
} from '../helpers/unit-stock-world.js';

const { release, take, back } = costedUnitStock();

let world!: AgentWorld;
let admin!: pg.Pool;
let u!: UnitStockWorld;
let supplier = '';
let finish!: () => void;
let running!: Promise<unknown>;
before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('booked-stock', async (worlds) => {
      world = await worlds.fresh('booked-stock', release);
      admin = new pg.Pool({ connectionString: world.databaseUrl });
      try {
        u = await unitStockWorld(world, admin);
        const party = await admin.query<{ id: string }>(
          `SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`,
        );
        supplier = party.rows[0]!.id;
        ready();
        await new Promise<void>((done) => (finish = done));
      } finally {
        await admin.end();
        await (world as AgentWorld & { close(): Promise<void> }).close();
      }
    }).catch(failed);
  });
});
after(async () => {
  finish?.();
  await running;
});

/** What the stock pages show, read as the signed-in person's page does. */
const shown = (item: string | null) =>
  world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) => bookedStockRead(world.runtime.queryGateway)(view, COMPANY, item),
  );
const work = () => costedStockWork({ world, admin, supplier, take, back });
const heldBack = (free: string, booked: string) => (error: unknown) => {
  const { code, details } = error as {
    code?: string;
    details?: Record<string, string>;
  };
  assert.equal(code, 'INVENTORY_STOCK_BOOKED', String(error));
  assert.deepEqual([details?.freeAfter, details?.booked], [free, booked]);
  return true;
};
/** A sales shipment of one, through the order, reservation and slip. */
const sell = async (item: string, at: string) => {
  const order = await salesOrder(world, seededId(NAMES.lethbridge), [
    { item, quantity: '1', price: '25.00' },
  ]);
  await ship(world, order, item, '1', at);
};
/** A stock transfer of one, from the unit's own place to another. */
const moveAway = async (s: { from: string; out: string }) => {
  const recordId = randomUUID();
  const now = new Date().toISOString();
  await world.create(
    'inventory_transaction',
    {
      actor_id: 'booked-stock',
      recorded_at: now,
      source_id: recordId,
      source_type: 'inventoryTransaction',
      state: `${NS}:option.inventory_transaction_state_draft`,
      effective_at: now,
      reason_code: 'MOVE',
      reason_narrative: 'Moved elsewhere',
      type: `${NS}:option.inventory_transaction_type_transfer`,
    },
    {},
    recordId,
  );
  await world.create(
    'inventory_transaction_line',
    {
      from_location_id: s.from,
      to_location_id: s.out,
      item_id: u.item,
      line_number: '1',
      quantity: '1',
      unit_id: 'EA',
    },
    { transaction: recordId },
  );
  await world.invoke('inventory_transaction_post', {
    recordId,
    expectedRevision: (await world.read('inventory_transaction', recordId))
      .revision,
  });
};

test('a booked unit cannot be shipped to somebody else, by a sale or by a slip; on hand does not change', async () => {
  const s = await u.stockedUnit();
  const v = await u.confirmedVisit(s.unit);
  await assert.rejects(sell(u.item, s.from), heldBack('-1', '1'));
  await assert.rejects(moveAway(s), heldBack('-1', '1'));
  assert.deepEqual(await u.sides(s), [1, 0], 'nothing moved');
  // Released, it is stock like any other.
  await v.press('cancel', {
    bookingId: v.bookingId,
    bookingRevision: v.revision,
    reason: 'released',
  });
  await sell(u.item, s.from);
  assert.deepEqual(await u.sides(s), [0, 0]);
});

test('a unit out with a customer cannot be shipped from the place where it is out', async () => {
  const s = await u.stockedUnit();
  const v = await u.confirmedVisit(s.unit);
  const sent = await v.handOver();
  await assert.rejects(sell(u.item, s.out), heldBack('-1', '1'));
  await assert.rejects(
    moveAway({ from: s.out, out: s.from }),
    heldBack('-1', '1'),
  );
  assert.deepEqual(await u.sides(s), [0, 1]);
  await v.giveBack(sent.revision);
  assert.deepEqual(await u.sides(s), [1, 0]);
  await sell(u.item, s.from);
});

test('one unit with two bookings is held once, and the rest of the item stays free', async () => {
  const [from, out] = [await u.location('Yard'), await u.location('Out')];
  const { newItem, receive, takeOut } = work();
  const item = await newItem();
  await receive(item, from);
  const unit = await u.unitOf(from, out, item);
  const v = await u.confirmedVisit(unit);
  const later = (await world.create('custom_visit', { name: 'Later' }))
    .recordId;
  await world.invoke('custom_visit_rental_hold', {
    recordId: later,
    expectedRevision: (await world.read('custom_visit', later)).revision,
    arguments: {
      resourceId: unit,
      quantity: '1',
      interval: { kind: 'time', start: u.local(30), end: u.local(36) },
    },
  });
  const held = async () => {
    const stock = await shown(item);
    assert.equal(stock?.status, 'ready');
    return stock.rows.map(
      ({ place, onHand, booked, reserved, free, units }) => [
        place,
        onHand,
        booked,
        reserved,
        free,
        units.map(({ out: away }) => away),
      ],
    );
  };
  assert.deepEqual(await held(), [['Yard', '20', '1', '0', '19', [false]]]);
  // Twenty on hand, one held: nineteen may go, the twentieth may not.
  await assert.rejects(takeOut(item, from, '20'), heldBack('-1', '1'));
  const { cost } = await takeOut(item, from, '19');
  assert.equal(cost, 'issue -19 complete CAD -19000');
  assert.equal(await u.onHand(from, item), 1);
  assert.deepEqual(await held(), [['Yard', '1', '1', '0', '0', [false]]]);
  // Out, and booked again for later: held once, where it is.
  await v.handOver();
  assert.deepEqual(await held(), [['Out', '1', '1', '0', '0', [true]]]);
});

test("an item that is nobody's unit keeps today's figures while others are booked", async () => {
  const at = await u.location('Shelf');
  const { newItem, receive, takeOut } = work();
  const item = await newItem();
  await receive(item, at);
  assert.equal(
    (await takeOut(item, at, '20')).cost,
    'issue -20 complete CAD -20000',
  );
  assert.deepEqual(await shown(item), {
    status: 'ready',
    rows: [],
    morePlaces: 0,
    uncounted: { count: 0, names: [] },
  });
});

test('a booking of the unit being made at this moment is never overtaken: "try again", and nothing moves', async () => {
  const s = await u.stockedUnit();
  const holder = await admin.connect();
  try {
    await holder.query('BEGIN');
    // As the booking engine locks the unit a Hold books.
    await holder.query(
      `SELECT FROM ${u.table('custom_equipment')} WHERE record_id=$1 FOR UPDATE`,
      [s.unit],
    );
    await assert.rejects(sell(u.item, s.from), {
      code: 'INVENTORY_STOCK_BOOKED',
      message: /being changed right now\. Nothing was moved\. Try again\./u,
    });
  } finally {
    await holder.query('ROLLBACK');
    holder.release();
  }
  assert.deepEqual(await u.sides(s), [1, 0]);
});
