"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-558 (estimate 237 s)
/**
 * BOOKED-STOCK-1, review round 1: what orders reserve and what bookings hold,
 * together. "Free to take" is exactly what a slip can take; an order cannot
 * reserve what a booking holds; a reservation made earlier stays, and the
 * unit's Hand over and Return name the order it is for.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = require("node:test");
const pg_1 = __importDefault(require("pg"));
const booked_stock_read_js_1 = require("../../packages/postgres-provider/src/booked-stock-read.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const unit_stock_costs_js_1 = require("../helpers/unit-stock-costs.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const { release, take, back } = (0, unit_stock_fixture_js_1.costedUnitStock)();
let world;
let admin;
let u;
let work;
let finish;
let running;
(0, node_test_1.before)(async () => {
    await new Promise((ready, failed) => {
        running = (0, agent_world_js_1.withAgentWorlds)('booked-stock-orders', async (worlds) => {
            world = await worlds.fresh('booked-stock-orders', release);
            admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
            try {
                u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
                const party = await admin.query(`SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`);
                const supplier = party.rows[0].id;
                work = (0, unit_stock_costs_js_1.costedStockWork)({ world, admin, supplier, take, back });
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
/** On hand, booked, reserved and free of one item, place by place. */
const figures = async (item) => {
    const stock = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, booked_stock_read_js_1.bookedStockRead)(world.runtime.queryGateway)(view, agent_world_js_1.COMPANY, item));
    strict_1.default.ok(stock?.status === 'ready', JSON.stringify(stock));
    return stock.rows.map((r) => [
        r.place,
        r.onHand,
        r.booked,
        r.reserved,
        r.free,
    ]);
};
const order = (item, quantity) => (0, arrange_js_1.salesOrder)(world, (0, agent_world_js_1.seededId)(arrange_js_1.NAMES.lethbridge), [
    { item, quantity, price: '25.00' },
]);
const press = async (name, recordId) => world.invoke(name, {
    recordId,
    expectedRevision: (await world.read('reservation', recordId)).revision,
});
/** Reserve for an order line, as its Task does. */
const reserve = async (sale, item, at, quantity) => {
    const { recordId } = await world.create('reservation', {
        item_id: item,
        location_id: at,
        number: `RSV-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
        quantity,
        reason: 'Arranged',
        state: `${agent_world_js_1.NS}:option.reservation_state_draft`,
        unit_id: 'EA',
    }, { order_line: sale.lines[0] });
    await press('reservation_reserve', recordId);
    return recordId;
};
const letGo = (recordId) => press('reservation_release', recordId);
const refused = (message, details) => {
    return (error) => {
        const e = error;
        strict_1.default.equal(e.code, 'INVENTORY_STOCK_BOOKED', String(error));
        strict_1.default.match(e.message, message);
        for (const [key, value] of Object.entries(details))
            strict_1.default.equal(e.details?.[key], value, key);
        return true;
    };
};
const BOOKED = /This stock is booked, or is out with somebody on a booking/u;
const PROMISED = /is booked or reserved for an order, so this much is not free/u;
/** Five on hand in a yard, one of them a booked unit. */
const fiveOneBooked = async () => {
    const [from, out] = [await u.location('Yard'), await u.location('Out')];
    const item = await work.newItem();
    await work.receive(item, from);
    await work.takeOut(item, from, '15');
    const unit = await u.unitOf(from, out, item);
    return { from, out, item, unit, visit: await u.confirmedVisit(unit) };
};
(0, node_test_1.test)('"Free to take" is what a slip can take: five on hand, one booked, four reserved', async () => {
    const { from, item } = await fiveOneBooked();
    strict_1.default.deepEqual(await figures(item), [['Yard', '5', '1', '0', '4']]);
    const sale = await order(item, '4');
    const held = await reserve(sale, item, from, '4');
    strict_1.default.deepEqual(await figures(item), [['Yard', '5', '1', '4', '0']]);
    await strict_1.default.rejects(work.takeOut(item, from, '1'), refused(PROMISED, { booked: '1', reserved: '4', freeAfter: '-1' }));
    // Two of the four given back: two are free, so two go and a third does not.
    await letGo(held);
    await reserve(sale, item, from, '2');
    strict_1.default.deepEqual(await figures(item), [['Yard', '5', '1', '2', '2']]);
    await strict_1.default.rejects(work.takeOut(item, from, '3'), refused(PROMISED, { freeAfter: '-1' }));
    await work.takeOut(item, from, '2');
    strict_1.default.deepEqual(await figures(item), [['Yard', '3', '1', '2', '0']]);
});
(0, node_test_1.test)('an order cannot reserve a unit a booking holds, or more than would be free', async () => {
    const { from, item, visit } = await fiveOneBooked();
    const sale = await order(item, '5');
    await strict_1.default.rejects(reserve(sale, item, from, '5'), refused(BOOKED, { booked: '1', reserved: '5', freeAfter: '-1' }));
    strict_1.default.deepEqual(await figures(item), [['Yard', '5', '1', '0', '4']]);
    await reserve(sale, item, from, '4');
    await visit.press('cancel', {
        bookingId: visit.bookingId,
        bookingRevision: visit.revision,
        reason: 'released',
    });
    await reserve(sale, item, from, '1');
    strict_1.default.deepEqual(await figures(item), [], 'nothing is booked');
});
(0, node_test_1.test)('what an order reserved before the booking still ships, though more is promised than there is', async () => {
    const [from, out] = [await u.location('Yard'), await u.location('Out')];
    const item = await work.newItem();
    await work.receive(item, from);
    await work.takeOut(item, from, '15');
    const [first, second] = [await order(item, '2'), await order(item, '3')];
    const held = await reserve(first, item, from, '2');
    await reserve(second, item, from, '3');
    await u.confirmedVisit(await u.unitOf(from, out, item));
    strict_1.default.deepEqual(await figures(item), [['Yard', '5', '1', '5', '0']]);
    await (0, arrange_js_1.shipReserved)(world, first, held, item, '2', from);
    strict_1.default.deepEqual(await figures(item), [['Yard', '3', '1', '3', '0']]);
});
(0, node_test_1.test)('a reservation made before the booking stays; Hand over names its order until it is released', async () => {
    const s = await u.stockedUnit();
    const sale = await order(u.item, '1');
    const held = await reserve(sale, u.item, s.from, '1');
    const visit = await u.confirmedVisit(s.unit);
    // Reserved and booked at once: it is one unit, and nothing is free.
    const here = async () => (await figures(u.item)).find(([, , , reserved]) => reserved === '1');
    strict_1.default.deepEqual(await here(), ['Yard', '1', '1', '1', '0']);
    await strict_1.default.rejects(visit.handOver(), (error) => {
        const { code, message } = error;
        strict_1.default.equal(code, 'INVENTORY_UNIT_RESERVED', String(error));
        strict_1.default.ok(message.endsWith(`This unit cannot be handed over yet: its stock there is reserved for sales order ${sale.number}. Nothing was moved. Release that reservation first, then try again.`), message);
        return true;
    });
    strict_1.default.deepEqual(await u.sides(s), [1, 0]);
    await letGo(held);
    await visit.handOver();
    strict_1.default.deepEqual(await u.sides(s), [0, 1]);
});
(0, node_test_1.test)('Return names the order too, when a reservation from before this rule stands at the place where the unit is out', async () => {
    const s = await u.stockedUnit();
    const visit = await u.confirmedVisit(s.unit);
    const sent = await visit.handOver();
    const sale = await order(u.item, '1');
    await strict_1.default.rejects(reserve(sale, u.item, s.out, '1'), refused(BOOKED, {}));
    // As it could be made before 0242.
    const table = 'platform.trust_business_change_documents';
    await admin.query(`ALTER TABLE ${table} DISABLE TRIGGER reservation_stock_keep`);
    const held = await reserve(sale, u.item, s.out, '1').finally(() => admin.query(`ALTER TABLE ${table} ENABLE TRIGGER reservation_stock_keep`));
    await strict_1.default.rejects(visit.giveBack(sent.revision), {
        code: 'INVENTORY_UNIT_RESERVED',
        message: new RegExp(`cannot be returned yet: its stock there is reserved for sales order ${sale.number}\\.`, 'u'),
    });
    strict_1.default.deepEqual(await u.sides(s), [0, 1]);
    await letGo(held);
    await visit.giveBack(sent.revision);
    strict_1.default.deepEqual(await u.sides(s), [1, 0]);
});
(0, node_test_1.test)('an order never overtakes a booking being made: "try again", and nothing is reserved', async () => {
    const s = await u.stockedUnit();
    const sale = await order(u.item, '1');
    const holder = await admin.connect();
    try {
        await holder.query('BEGIN');
        // As the booking engine locks the unit a Hold books.
        await holder.query(`SELECT FROM ${u.table('custom_equipment')} WHERE record_id=$1 FOR UPDATE`, [s.unit]);
        await strict_1.default.rejects(reserve(sale, u.item, s.from, '1'), {
            code: 'INVENTORY_STOCK_BOOKED',
            message: /being changed right now\. Nothing was moved\. Try again\./u,
        });
    }
    finally {
        await holder.query('ROLLBACK');
        holder.release();
    }
    await reserve(sale, u.item, s.from, '1');
});
/** An owner-built record with one line of `item` for each quantity. */
const jobFor = async (item, from, quantities) => {
    const { recordId } = await world.create('custom_visit', { name: 'Parts' });
    const lines = [];
    for (const [index, quantity] of quantities.entries()) {
        lines.push((0, node_crypto_1.randomUUID)());
        await world.invoke(`${unit_stock_fixture_js_1.VISIT_LINES}_create`, {
            recordId: lines[index],
            legalEntityId: agent_world_js_1.COMPANY,
            values: {
                [`${agent_world_js_1.NS}:field.${unit_stock_fixture_js_1.VISIT_LINES}_line_number`]: String(index + 1),
                [`${agent_world_js_1.NS}:field.${unit_stock_fixture_js_1.VISIT_LINES}_qty`]: quantity,
            },
            relations: {
                [`${agent_world_js_1.NS}:relation.${unit_stock_fixture_js_1.VISIT_LINES}_parent`]: recordId,
                [`${agent_world_js_1.NS}:relation.${unit_stock_fixture_js_1.VISIT_LINES}_item`]: item,
                [`${agent_world_js_1.NS}:relation.${unit_stock_fixture_js_1.VISIT_LINES}_take_from`]: from,
            },
        });
    }
    return {
        recordId,
        /** The move that holds its lines. */
        begin: async () => world.invoke('custom_visit_action_begin', {
            recordId,
            expectedRevision: (await world.read('custom_visit', recordId)).revision,
        }),
        /** Take so much of its first line, on a slip of its own. */
        take: async (quantity) => {
            const slip = await world.invoke(`${unit_stock_fixture_js_1.VISIT_LINES}_stock_draft_take`, {
                recordId,
                quantities: [{ lineId: lines[0], quantity }],
            });
            const confirm = await work.reviewed(`${agent_world_js_1.NS}:operation.${unit_stock_fixture_js_1.VISIT_LINES}_stock_slip_take`, slip.readBack.recordId);
            await confirm();
        },
    };
};
/** Five on hand and nothing booked yet; `book` books one of them. */
const fiveOnHand = async () => {
    const [from, out] = [await u.location('Yard'), await u.location('Out')];
    const item = await work.newItem();
    await work.receive(item, from);
    await work.takeOut(item, from, '15');
    const book = async () => u.confirmedVisit(await u.unitOf(from, out, item));
    return { from, item, book };
};
(0, node_test_1.test)('an owner-built record cannot hold for its lines what a booking holds: its move is refused in the same words', async () => {
    const { from, item } = await fiveOneBooked();
    const job = await jobFor(item, from, ['4', '1']);
    await strict_1.default.rejects(job.begin(), refused(BOOKED, { reserved: '5' }));
    strict_1.default.deepEqual(await figures(item), [['Yard', '5', '1', '0', '4']]);
});
(0, node_test_1.test)('an owner-built record takes all it held before the booking, though more is promised than there is', async () => {
    const { from, item, book } = await fiveOnHand();
    const job = await jobFor(item, from, ['2']);
    await job.begin();
    await reserve(await order(item, '3'), item, from, '3');
    await book();
    strict_1.default.deepEqual(await figures(item), [['Yard', '5', '1', '5', '0']]);
    await job.take('2');
    strict_1.default.deepEqual(await figures(item), [['Yard', '3', '1', '3', '0']]);
    // Nobody else's take is excused by it: the three left are the order's.
    await strict_1.default.rejects(work.takeOut(item, from, '1'), {
        code: 'FULFILLMENT_RESERVATION_SHORTAGE',
    });
});
(0, node_test_1.test)('an owner-built record that holds everything takes a part and keeps the rest, never the booked unit itself', async () => {
    const { from, item, book } = await fiveOnHand();
    const job = await jobFor(item, from, ['5']);
    await job.begin();
    await book();
    await job.take('3');
    strict_1.default.deepEqual(await figures(item), [['Yard', '2', '1', '2', '0']]);
    await strict_1.default.rejects(job.take('2'), refused(BOOKED, { booked: '1', onHandAfter: '0' }));
    strict_1.default.deepEqual(await figures(item), [['Yard', '2', '1', '2', '0']]);
});
(0, node_test_1.test)('a hold turned into one of the same size or smaller is not judged again; one that grows is', async () => {
    const { from, item, book } = await fiveOnHand();
    const job = await jobFor(item, from, ['2']);
    await job.begin();
    await reserve(await order(item, '3'), item, from, '3');
    await book();
    const [held, kept] = [u.table('reservation'), u.table('reservation_balance')];
    const name = (entity, field) => pg_1.default.escapeIdentifier(u.storage.entities
        .find((e) => e.entityId === `${agent_world_js_1.NS}:entity.${entity}`)
        .columns.find((c) => c.canonicalFieldId === `${agent_world_js_1.NS}:field.${field}`)
        .physicalName);
    const of = pg_1.default.escapeIdentifier(u.storage.relations.find((r) => r.relationId === `${agent_world_js_1.NS}:relation.reservation_balance_reservation`).relationColumn.physicalName);
    const left = name('reservation_balance', 'reservation_balance_remaining_quantity');
    /** Release the job's hold and hold `quantity` anew, in one transaction. No
     * press makes a hold grow today, so the rows are written here. */
    const turnInto = async (quantity) => {
        const db = await admin.connect();
        try {
            await db.query('BEGIN');
            const before = await db.query(`UPDATE ${held} SET ${name('reservation', 'reservation_state')}=$2
          WHERE ${name('reservation', 'reservation_held_for_record')}=$1 RETURNING record_id::text AS id`, [job.recordId, `${agent_world_js_1.NS}:option.reservation_state_released`]);
            strict_1.default.equal(before.rowCount, 1);
            const [old, made] = [before.rows[0].id, (0, node_crypto_1.randomUUID)()];
            const copy = async (table, where, changes) => {
                const columns = await (0, unit_stock_world_js_1.writableColumns)(db, table);
                await db.query(`INSERT INTO ${table} (${columns}) SELECT ${columns} FROM
             (SELECT (jsonb_populate_record(r,$2::jsonb)).* FROM ${table} r WHERE ${where}=$1) made`, [old, JSON.stringify(changes)]);
            };
            const plain = (identifier) => identifier.slice(1, -1);
            await copy(held, 'record_id', {
                record_id: made,
                [plain(name('reservation', 'reservation_number'))]: made,
                [plain(name('reservation', 'reservation_state'))]: `${agent_world_js_1.NS}:option.reservation_state_active`,
                [plain(name('reservation', 'reservation_quantity'))]: quantity,
            });
            await copy(kept, of, {
                record_id: (0, node_crypto_1.randomUUID)(),
                [plain(of)]: made,
                [plain(left)]: quantity,
            });
            await db.query(`UPDATE ${kept} SET ${left}=0 WHERE ${of}=$1`, [old]);
            await db.query('SET CONSTRAINTS platform.reservation_stock_keep IMMEDIATE');
            await db.query(`INSERT INTO platform.record_creation_occurrences (tenant_id,environment_id,writer_xid,request_id,action_id,record_type,record_id,company_id)
         SELECT tenant_id,environment_id,pg_current_xact_id(),gen_random_uuid(),'test',$2,record_id,legal_entity_id FROM ${held} WHERE record_id=$1`, [made, `${agent_world_js_1.NS}:entity.reservation`]);
        }
        finally {
            await db.query('ROLLBACK');
            db.release();
        }
    };
    await turnInto('2');
    await turnInto('1');
    await strict_1.default.rejects(turnInto('3'), { message: 'stock.heldByBooking' });
});
(0, node_test_1.test)('a booked unit is not shipped, also when an order reserved it before the booking', async () => {
    const s = await u.stockedUnit();
    const sale = await order(u.item, '1');
    const held = await reserve(sale, u.item, s.from, '1');
    await u.confirmedVisit(s.unit);
    await strict_1.default.rejects((0, arrange_js_1.shipReserved)(world, sale, held, u.item, '1', s.from), refused(BOOKED, { booked: '1', onHandAfter: '0' }));
    strict_1.default.deepEqual(await u.sides(s), [1, 0], 'nothing moved');
});
(0, node_test_1.test)('more units than one page reads are still summed whole, and only the booked one is held', async () => {
    const { from, out, item } = await fiveOneBooked();
    for (let n = 0; n < 100; n += 10)
        await Promise.all(Array.from({ length: 10 }, () => u.unitOf(from, out, item)));
    strict_1.default.deepEqual(await figures(item), [['Yard', '5', '1', '0', '4']]);
});
