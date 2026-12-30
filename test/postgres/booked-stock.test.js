"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-535 (estimate 252 s)
/**
 * BOOKED-STOCK-1: a unit that is also stock and is booked, or out on a booking,
 * is not free to leave stock some other way. On hand and value never change
 * because of a booking; items nobody books keep today's figures.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const agent_world_js_1 = require("../agent/agent-world.js");
const booked_stock_read_js_1 = require("../../packages/postgres-provider/src/booked-stock-read.js");
const arrange_js_1 = require("../agent/arrange.js");
const unit_stock_costs_js_1 = require("../helpers/unit-stock-costs.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const { release, take, back } = (0, unit_stock_fixture_js_1.costedUnitStock)();
let world;
let admin;
let u;
let supplier = '';
let finish;
let running;
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        running = (0, agent_world_js_1.withAgentWorlds)('booked-stock', async (worlds) => {
            world = await worlds.fresh('booked-stock', release);
            admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
            try {
                u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
                const party = await admin.query(`SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`);
                supplier = party.rows[0].id;
                ready();
                await new Promise((done) => (finish = done));
            }
            finally {
                await admin.end();
                await world.close();
            }
        }).catch(failed);
    });
});
(0, node_test_1.after)(async () => {
    finish?.();
    await running;
});
/** What the stock pages show, read as the signed-in person's page does. */
const shown = (item) => world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, booked_stock_read_js_1.bookedStockRead)(world.runtime.queryGateway)(view, agent_world_js_1.COMPANY, item));
const work = () => (0, unit_stock_costs_js_1.costedStockWork)({ world, admin, supplier, take, back });
const heldBack = (free, booked) => (error) => {
    const { code, details } = error;
    strict_1.default.equal(code, 'INVENTORY_STOCK_BOOKED', String(error));
    strict_1.default.deepEqual([details?.freeAfter, details?.booked], [free, booked]);
    return true;
};
/** A sales shipment of one, through the order, reservation and slip. */
const sell = async (item, at) => {
    const order = await (0, arrange_js_1.salesOrder)(world, (0, agent_world_js_1.seededId)(arrange_js_1.NAMES.lethbridge), [
        { item, quantity: '1', price: '25.00' },
    ]);
    await (0, arrange_js_1.ship)(world, order, item, '1', at);
};
/** A stock transfer of one, from the unit's own place to another. */
const moveAway = async (s) => {
    const recordId = (0, node_crypto_1.randomUUID)();
    const now = new Date().toISOString();
    await world.create('inventory_transaction', {
        actor_id: 'booked-stock',
        recorded_at: now,
        source_id: recordId,
        source_type: 'inventoryTransaction',
        state: `${agent_world_js_1.NS}:option.inventory_transaction_state_draft`,
        effective_at: now,
        reason_code: 'MOVE',
        reason_narrative: 'Moved elsewhere',
        type: `${agent_world_js_1.NS}:option.inventory_transaction_type_transfer`,
    }, {}, recordId);
    await world.create('inventory_transaction_line', {
        from_location_id: s.from,
        to_location_id: s.out,
        item_id: u.item,
        line_number: '1',
        quantity: '1',
        unit_id: 'EA',
    }, { transaction: recordId });
    await world.invoke('inventory_transaction_post', {
        recordId,
        expectedRevision: (await world.read('inventory_transaction', recordId))
            .revision,
    });
};
(0, node_test_1.test)('a booked unit cannot be shipped to somebody else, by a sale or by a slip; on hand does not change', async () => {
    const s = await u.stockedUnit();
    const v = await u.confirmedVisit(s.unit);
    await strict_1.default.rejects(sell(u.item, s.from), heldBack('-1', '1'));
    await strict_1.default.rejects(moveAway(s), heldBack('-1', '1'));
    strict_1.default.deepEqual(await u.sides(s), [1, 0], 'nothing moved');
    // Released, it is stock like any other.
    await v.press('cancel', {
        bookingId: v.bookingId,
        bookingRevision: v.revision,
        reason: 'released',
    });
    await sell(u.item, s.from);
    strict_1.default.deepEqual(await u.sides(s), [0, 0]);
});
(0, node_test_1.test)('a unit out with a customer cannot be shipped from the place where it is out', async () => {
    const s = await u.stockedUnit();
    const v = await u.confirmedVisit(s.unit);
    const sent = await v.handOver();
    await strict_1.default.rejects(sell(u.item, s.out), heldBack('-1', '1'));
    await strict_1.default.rejects(moveAway({ from: s.out, out: s.from }), heldBack('-1', '1'));
    strict_1.default.deepEqual(await u.sides(s), [0, 1]);
    await v.giveBack(sent.revision);
    strict_1.default.deepEqual(await u.sides(s), [1, 0]);
    await sell(u.item, s.from);
});
(0, node_test_1.test)('one unit with two bookings is held once, and the rest of the item stays free', async () => {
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
        strict_1.default.equal(stock?.status, 'ready');
        return stock.rows.map(({ place, onHand, booked, reserved, free, units }) => [
            place,
            onHand,
            booked,
            reserved,
            free,
            units.map(({ out: away }) => away),
        ]);
    };
    strict_1.default.deepEqual(await held(), [['Yard', '20', '1', '0', '19', [false]]]);
    // Twenty on hand, one held: nineteen may go, the twentieth may not.
    await strict_1.default.rejects(takeOut(item, from, '20'), heldBack('-1', '1'));
    const { cost } = await takeOut(item, from, '19');
    strict_1.default.equal(cost, 'issue -19 complete CAD -19000');
    strict_1.default.equal(await u.onHand(from, item), 1);
    strict_1.default.deepEqual(await held(), [['Yard', '1', '1', '0', '0', [false]]]);
    // Out, and booked again for later: held once, where it is.
    await v.handOver();
    strict_1.default.deepEqual(await held(), [['Out', '1', '1', '0', '0', [true]]]);
});
(0, node_test_1.test)("an item that is nobody's unit keeps today's figures while others are booked", async () => {
    const at = await u.location('Shelf');
    const { newItem, receive, takeOut } = work();
    const item = await newItem();
    await receive(item, at);
    strict_1.default.equal((await takeOut(item, at, '20')).cost, 'issue -20 complete CAD -20000');
    strict_1.default.deepEqual(await shown(item), {
        status: 'ready',
        rows: [],
        morePlaces: 0,
        uncounted: { count: 0, names: [] },
    });
});
(0, node_test_1.test)('a booking of the unit being made at this moment is never overtaken: "try again", and nothing moves', async () => {
    const s = await u.stockedUnit();
    const holder = await admin.connect();
    try {
        await holder.query('BEGIN');
        // As the booking engine locks the unit a Hold books.
        await holder.query(`SELECT FROM ${u.table('custom_equipment')} WHERE record_id=$1 FOR UPDATE`, [s.unit]);
        await strict_1.default.rejects(sell(u.item, s.from), {
            code: 'INVENTORY_STOCK_BOOKED',
            message: /being changed right now\. Nothing was moved\. Try again\./u,
        });
    }
    finally {
        await holder.query('ROLLBACK');
        holder.release();
    }
    strict_1.default.deepEqual(await u.sides(s), [1, 0]);
});
