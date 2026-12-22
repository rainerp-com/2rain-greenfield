// postgres-suite: postgres-206 (estimate 170 s)
/**
 * BOOKED-STOCK-1, review round 1: what orders reserve and what bookings hold,
 * together. "Free to take" is exactly what a slip can take; an order cannot
 * reserve what a booking holds; a reservation made earlier stays, and the
 * unit's Hand over and Return name the order it is for.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';

import { bookedStockRead } from '../../packages/postgres-provider/src/booked-stock-read.js';
import {
  COMPANY,
  NS,
  seededId,
  withAgentWorlds,
  type AgentWorld,
} from '../agent/agent-world.js';
import {
  NAMES,
  salesOrder,
  shipReserved,
  type Arranged,
} from '../agent/arrange.js';
import { costedStockWork } from '../helpers/unit-stock-costs.js';
import { costedUnitStock, VISIT_LINES } from '../helpers/unit-stock-fixture.js';
import {
  unitStockWorld,
  type UnitStockWorld,
} from '../helpers/unit-stock-world.js';

const { release, take, back } = costedUnitStock();

let world!: AgentWorld;
let admin!: pg.Pool;
let u!: UnitStockWorld;
let work!: ReturnType<typeof costedStockWork>;
let finish!: () => void;
let running!: Promise<unknown>;
before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('booked-stock-orders', async (worlds) => {
      world = await worlds.fresh('booked-stock-orders', release);
      admin = new pg.Pool({ connectionString: world.databaseUrl });
      try {
        u = await unitStockWorld(world, admin);
        const party = await admin.query<{ id: string }>(
          `SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`,
        );
        const supplier = party.rows[0]!.id;
        work = costedStockWork({ world, admin, supplier, take, back });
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

/** On hand, booked, reserved and free of one item, place by place. */
const figures = async (item: string) => {
  const stock = await world.runtime.entry.run(
    { headers: { cookie: 'northstar-demo-actor=manager' } },
    (view) => bookedStockRead(world.runtime.queryGateway)(view, COMPANY, item),
  );
  assert.ok(stock?.status === 'ready', JSON.stringify(stock));
  return stock.rows.map((r) => [
    r.place,
    r.onHand,
    r.booked,
    r.reserved,
    r.free,
  ]);
};
const order = (item: string, quantity: string) =>
  salesOrder(world, seededId(NAMES.lethbridge), [
    { item, quantity, price: '25.00' },
  ]);
const press = async (name: string, recordId: string) =>
  world.invoke(name, {
    recordId,
    expectedRevision: (await world.read('reservation', recordId)).revision,
  });
/** Reserve for an order line, as its Task does. */
const reserve = async (
  sale: Arranged,
  item: string,
  at: string,
  quantity: string,
) => {
  const { recordId } = await world.create(
    'reservation',
    {
      item_id: item,
      location_id: at,
      number: `RSV-${randomUUID().slice(0, 8)}`,
      quantity,
      reason: 'Arranged',
      state: `${NS}:option.reservation_state_draft`,
      unit_id: 'EA',
    },
    { order_line: sale.lines[0]! },
  );
  await press('reservation_reserve', recordId);
  return recordId;
};
const letGo = (recordId: string) => press('reservation_release', recordId);
const refused = (message: RegExp, details: Record<string, string>) => {
  return (error: unknown) => {
    const e = error as {
      code?: string;
      message: string;
      details?: Record<string, string>;
    };
    assert.equal(e.code, 'INVENTORY_STOCK_BOOKED', String(error));
    assert.match(e.message, message);
    for (const [key, value] of Object.entries(details))
      assert.equal(e.details?.[key], value, key);
    return true;
  };
};
const BOOKED = /This stock is booked, or is out with somebody on a booking/u;
const PROMISED =
  /is booked or reserved for an order, so this much is not free/u;
/** Five on hand in a yard, one of them a booked unit. */
const fiveOneBooked = async () => {
  const [from, out] = [await u.location('Yard'), await u.location('Out')];
  const item = await work.newItem();
  await work.receive(item, from);
  await work.takeOut(item, from, '15');
  const unit = await u.unitOf(from, out, item);
  return { from, out, item, unit, visit: await u.confirmedVisit(unit) };
};

test('"Free to take" is what a slip can take: five on hand, one booked, four reserved', async () => {
  const { from, item } = await fiveOneBooked();
  assert.deepEqual(await figures(item), [['Yard', '5', '1', '0', '4']]);
  const sale = await order(item, '4');
  const held = await reserve(sale, item, from, '4');
  assert.deepEqual(await figures(item), [['Yard', '5', '1', '4', '0']]);
  await assert.rejects(
    work.takeOut(item, from, '1'),
    refused(PROMISED, { booked: '1', reserved: '4', freeAfter: '-1' }),
  );
  // Two of the four given back: two are free, so two go and a third does not.
  await letGo(held);
  await reserve(sale, item, from, '2');
  assert.deepEqual(await figures(item), [['Yard', '5', '1', '2', '2']]);
  await assert.rejects(
    work.takeOut(item, from, '3'),
    refused(PROMISED, { freeAfter: '-1' }),
  );
  await work.takeOut(item, from, '2');
  assert.deepEqual(await figures(item), [['Yard', '3', '1', '2', '0']]);
});

test('an order cannot reserve a unit a booking holds, or more than would be free', async () => {
  const { from, item, visit } = await fiveOneBooked();
  const sale = await order(item, '5');
  await assert.rejects(
    reserve(sale, item, from, '5'),
    refused(BOOKED, { booked: '1', reserved: '5', freeAfter: '-1' }),
  );
  assert.deepEqual(await figures(item), [['Yard', '5', '1', '0', '4']]);
  await reserve(sale, item, from, '4');
  await visit.press('cancel', {
    bookingId: visit.bookingId,
    bookingRevision: visit.revision,
    reason: 'released',
  });
  await reserve(sale, item, from, '1');
  assert.deepEqual(await figures(item), [], 'nothing is booked');
});

test('what an order reserved before the booking still ships, though more is promised than there is', async () => {
  const [from, out] = [await u.location('Yard'), await u.location('Out')];
  const item = await work.newItem();
  await work.receive(item, from);
  await work.takeOut(item, from, '15');
  const [first, second] = [await order(item, '2'), await order(item, '3')];
  const held = await reserve(first, item, from, '2');
  await reserve(second, item, from, '3');
  await u.confirmedVisit(await u.unitOf(from, out, item));
  assert.deepEqual(await figures(item), [['Yard', '5', '1', '5', '0']]);
  await shipReserved(world, first, held, item, '2', from);
  assert.deepEqual(await figures(item), [['Yard', '3', '1', '3', '0']]);
});

test('a reservation made before the booking stays; Hand over names its order until it is released', async () => {
  const s = await u.stockedUnit();
  const sale = await order(u.item, '1');
  const held = await reserve(sale, u.item, s.from, '1');
  const visit = await u.confirmedVisit(s.unit);
  // Reserved and booked at once: it is one unit, and nothing is free.
  const here = async () =>
    (await figures(u.item)).find(([, , , reserved]) => reserved === '1');
  assert.deepEqual(await here(), ['Yard', '1', '1', '1', '0']);
  await assert.rejects(visit.handOver(), (error: unknown) => {
    const { code, message } = error as { code?: string; message: string };
    assert.equal(code, 'INVENTORY_UNIT_RESERVED', String(error));
    assert.ok(
      message.endsWith(
        `This unit cannot be handed over yet: its stock there is reserved for sales order ${sale.number}. Nothing was moved. Release that reservation first, then try again.`,
      ),
      message,
    );
    return true;
  });
  assert.deepEqual(await u.sides(s), [1, 0]);
  await letGo(held);
  await visit.handOver();
  assert.deepEqual(await u.sides(s), [0, 1]);
});

test('Return names the order too, when a reservation from before this rule stands at the place where the unit is out', async () => {
  const s = await u.stockedUnit();
  const visit = await u.confirmedVisit(s.unit);
  const sent = await visit.handOver();
  const sale = await order(u.item, '1');
  await assert.rejects(reserve(sale, u.item, s.out, '1'), refused(BOOKED, {}));
  // As it could be made before 0231.
  const table = 'platform.trust_business_change_documents';
  await admin.query(
    `ALTER TABLE ${table} DISABLE TRIGGER reservation_stock_keep`,
  );
  const held = await reserve(sale, u.item, s.out, '1').finally(() =>
    admin.query(`ALTER TABLE ${table} ENABLE TRIGGER reservation_stock_keep`),
  );
  await assert.rejects(visit.giveBack(sent.revision), {
    code: 'INVENTORY_UNIT_RESERVED',
    message: new RegExp(
      `cannot be returned yet: its stock there is reserved for sales order ${sale.number}\\.`,
      'u',
    ),
  });
  assert.deepEqual(await u.sides(s), [0, 1]);
  await letGo(held);
  await visit.giveBack(sent.revision);
  assert.deepEqual(await u.sides(s), [1, 0]);
});

test('an order never overtakes a booking being made: "try again", and nothing is reserved', async () => {
  const s = await u.stockedUnit();
  const sale = await order(u.item, '1');
  const holder = await admin.connect();
  try {
    await holder.query('BEGIN');
    // As the booking engine locks the unit a Hold books.
    await holder.query(
      `SELECT FROM ${u.table('custom_equipment')} WHERE record_id=$1 FOR UPDATE`,
      [s.unit],
    );
    await assert.rejects(reserve(sale, u.item, s.from, '1'), {
      code: 'INVENTORY_STOCK_BOOKED',
      message: /being changed right now\. Nothing was moved\. Try again\./u,
    });
  } finally {
    await holder.query('ROLLBACK');
    holder.release();
  }
  await reserve(sale, u.item, s.from, '1');
});

test('an owner-built record cannot hold for its lines what a booking holds: its move is refused in the same words', async () => {
  const { from, item } = await fiveOneBooked();
  const { recordId } = await world.create('custom_visit', { name: 'Parts' });
  const line = async (quantity: string, number: string) =>
    world.invoke(`${VISIT_LINES}_create`, {
      recordId: randomUUID(),
      legalEntityId: COMPANY,
      values: {
        [`${NS}:field.${VISIT_LINES}_line_number`]: number,
        [`${NS}:field.${VISIT_LINES}_qty`]: quantity,
      },
      relations: {
        [`${NS}:relation.${VISIT_LINES}_parent`]: recordId,
        [`${NS}:relation.${VISIT_LINES}_item`]: item,
        [`${NS}:relation.${VISIT_LINES}_take_from`]: from,
      },
    });
  const begin = async () =>
    world.invoke('custom_visit_action_begin', {
      recordId,
      expectedRevision: (await world.read('custom_visit', recordId)).revision,
    });
  await line('4', '1');
  await line('1', '2');
  await assert.rejects(begin(), refused(BOOKED, { reserved: '5' }));
  assert.deepEqual(await figures(item), [['Yard', '5', '1', '0', '4']]);
});

test('more units than one page reads are still summed whole, and only the booked one is held', async () => {
  const { from, out, item } = await fiveOneBooked();
  for (let n = 0; n < 100; n += 10)
    await Promise.all(
      Array.from({ length: 10 }, () => u.unitOf(from, out, item)),
    );
  assert.deepEqual(await figures(item), [['Yard', '5', '1', '0', '4']]);
});
