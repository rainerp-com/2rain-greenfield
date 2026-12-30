"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-506 (estimate 262 s)
/**
 * STEPS-1, review round 1 (5), on PostgreSQL: a list and an engine's own
 * button, two lists, and a review beside a button never wait for each other
 * in a ring. Each round is pressed at the same moment on connections of its
 * own; the database's own count of deadlocks says whether there was one.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const step_edges_fixture_js_1 = require("../helpers/step-edges-fixture.js");
const step_edges_world_js_1 = require("../helpers/step-edges-world.js");
let opened;
async function open() {
    const w = await (0, step_edges_world_js_1.stepEdgesWorld)('step-edges-locks');
    const deadlocks = async () => {
        // A finished session hands its counts over; ask until they stand still.
        await w.admin.query('SELECT pg_stat_clear_snapshot()');
        return w.count('SELECT deadlocks AS n FROM pg_stat_database WHERE datname=current_database()');
    };
    const table = async (recordId) => {
        const { rows } = await w.admin.query("SELECT table_name AS name FROM information_schema.columns WHERE table_schema='north_star_module' AND column_name='record_id'");
        for (const { name } of rows)
            if (await w.count(`SELECT count(*) AS n FROM north_star_module."${name}" WHERE record_id::text=$1`, [recordId]))
                return `north_star_module."${name}"`;
        throw new Error('the record was not found');
    };
    /** The button “Bill work order”, as its own press. */
    const button = async (orderId) => {
        try {
            await w.press('work_order', 'invoice_generate', orderId);
            return 'done';
        }
        catch (error) {
            return error.message;
        }
    };
    return { ...w, deadlocks, table, button };
}
const world = () => (opened ??= open());
(0, node_test_1.default)('K1: a list takes the engine’s key first and the record second, as the engine’s own button does', async () => {
    const w = await world();
    const order = await w.order('K1', await w.job('J-K1'));
    const prepared = await w.review('work_order', 'finish', order.id);
    // Another person holds the order's row: the list waits for it. Whoever
    // presses the button now must already wait for the list, not hold the key.
    const other = await w.admin.connect();
    try {
        const orders = await w.table(order.id);
        await other.query('BEGIN');
        await other.query(`SELECT 1 FROM ${orders} WHERE record_id=$1 FOR UPDATE`, [
            order.id,
        ]);
        const listed = w.confirm('work_order', 'finish', prepared);
        await new Promise((resolve) => setTimeout(resolve, 900));
        const waiting = w.button(order.id);
        await new Promise((resolve) => setTimeout(resolve, 900));
        const { rows } = await w.admin.query(`SELECT l.locktype AS kind FROM pg_locks l JOIN pg_stat_activity a USING (pid)
        WHERE NOT l.granted AND a.datname=current_database() ORDER BY 1`);
        await other.query('ROLLBACK');
        const [{ outcome }] = [await listed];
        await waiting;
        strict_1.default.deepEqual(rows.map(({ kind }) => kind), ['advisory', 'transactionid'], 'the button took the key that the list still needs');
        strict_1.default.equal(outcome, 'done');
    }
    finally {
        await other.query('ROLLBACK').catch(() => undefined);
        other.release();
    }
    strict_1.default.equal(await w.billed(order.lines), 1);
});
(0, node_test_1.default)('K2: the button against the list, and against its review, round after round: no deadlock, one bill', async () => {
    const w = await world();
    const before = await w.deadlocks();
    for (let round = 0; round < 12; round += 1) {
        const order = await w.order(`K2-${String(round)}`, await w.job('J-K2'));
        const prepared = await w.review('work_order', 'finish', order.id);
        const [listed, , reviewed] = await Promise.all([
            w.confirm('work_order', 'finish', prepared),
            w.button(order.id),
            w
                .review('work_order', 'finish', order.id)
                .then(() => 'read')
                .catch((error) => error.message),
        ]);
        strict_1.default.doesNotMatch(`${listed.outcome} ${reviewed}`, /deadlock|40P01/iu, 'a database word reached the page');
        strict_1.default.equal(await w.billed(order.lines), 1, `round ${String(round)}`);
    }
    strict_1.default.equal((await w.deadlocks()) - before, 0, 'the list and the button waited for each other');
});
(0, node_test_1.default)('K3: two lists that make two numbered records in opposite order: no deadlock, both done', async () => {
    const w = await world();
    const party = async (label) => (await w.world.invoke('party_create', {
        recordId: (0, node_crypto_1.randomUUID)(),
        values: {
            'northstar.app:field.party_name': label,
            'northstar.app:field.party_number': `P-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
        },
        relations: {},
    })).readBack.recordId;
    const [supplier, customer] = [await party('Supply'), await party('Buyer')];
    const elsewhere = w.time.companyB;
    const request = (label, company) => w.create('request', { name: label, supplier, customer, currency: 'CAD' }, {}, company);
    /** The same record typed by hand, in one of the companies. */
    const byHand = (order, party, who, company) => w.world.invoke(`${order}_create`, {
        recordId: (0, node_crypto_1.randomUUID)(),
        legalEntityId: company,
        values: {
            [`northstar.app:field.${order}_currency`]: 'CAD',
            [`northstar.app:field.${order}_${party}_party_id`]: who,
            [`northstar.app:field.${order}_order_date`]: '2026-11-30T12:00:00.000Z',
        },
        relations: {},
    });
    const before = await w.deadlocks();
    for (let round = 0; round < 8; round += 1) {
        const [a, b] = [await request('K3a'), await request('K3b', elsewhere)];
        const [forward, reverse] = [
            await w.review('request', 'forward', a),
            await w.review('request', 'reverse', b, elsewhere),
        ];
        strict_1.default.ok(forward.grant, JSON.stringify(forward.review));
        strict_1.default.ok(reverse.grant, JSON.stringify(reverse.review));
        const [first, second] = await Promise.all([
            w.confirm('request', 'forward', forward),
            w.confirm('request', 'reverse', reverse),
            byHand('purchase_order', 'supplier', supplier, elsewhere),
            byHand('sales_order', 'customer', customer, agent_world_js_1.COMPANY),
        ]);
        const answers = [first, second];
        strict_1.default.deepEqual(answers.map(({ outcome }) => outcome), ['done', 'done'], `lists that number records waited for each other: ${JSON.stringify(answers)}`);
    }
    /** Pressed one after the other while somebody numbers a sale. */
    const whileSaleIsNumbered = async (presses) => {
        const other = await w.admin.connect();
        try {
            await other.query('BEGIN');
            await other.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
                `${w.tenant}:${w.time.environment}:northstar.app:document_sequence.sales_order`,
            ]);
            const pressed = [];
            for (const press of presses) {
                pressed.push(press());
                await new Promise((resolve) => setTimeout(resolve, 900));
            }
            await other.query('ROLLBACK');
            return await Promise.all(pressed);
        }
        finally {
            await other.query('ROLLBACK').catch(() => undefined);
            other.release();
        }
    };
    // And once with the wait that makes the ring: the list that raises the sale
    // first waits, then the one that raises it second.
    const [a, b] = [await request('K3c'), await request('K3d', elsewhere)];
    const forward = await w.review('request', 'forward', a);
    const reverse = await w.review('request', 'reverse', b, elsewhere);
    strict_1.default.deepEqual((await whileSaleIsNumbered([
        () => w.confirm('request', 'reverse', reverse),
        () => w.confirm('request', 'forward', forward),
    ])).map(({ outcome }) => outcome), ['done', 'done'], 'two lists took the number sequences in opposite order');
    // The list waits for the sale; a purchase typed by hand in its company
    // holds the company and needs the other number.
    const third = await request('K3e');
    const again = await w.review('request', 'forward', third);
    strict_1.default.deepEqual((await whileSaleIsNumbered([
        () => w.confirm('request', 'forward', again),
        () => byHand('purchase_order', 'supplier', supplier, agent_world_js_1.COMPANY).then(() => ({ outcome: 'done' }), (error) => ({ outcome: error.message })),
    ])).map(({ outcome }) => outcome), ['done', 'done'], 'a list took a number before its company, against a record made by hand');
    strict_1.default.equal((await w.deadlocks()) - before, 0, 'a list and a record made by hand waited for each other');
});
(0, node_test_1.default)('K5: Return pressed on the booking while a list returns the same unit: no deadlock, returned once', async () => {
    const w = await world();
    const before = await w.deadlocks();
    for (let round = 0; round < 8; round += 1) {
        const label = `K5-${String(round)}`;
        const { visit, bookingId } = await w.visitOut(label);
        const job = await w.job('J-K5');
        const trip = await w.create('trip', { name: label }, { visit, job });
        strict_1.default.equal((await w.doBoth('trip', 'leave', trip)).outcome, 'done');
        const prepared = await w.review('trip', 'end', trip);
        strict_1.default.ok(prepared.grant, JSON.stringify(prepared.review));
        const returned = w
            .press('visit', 'rental_return', visit, {
            arguments: { bookingId, bookingRevision: 3 },
        })
            .then(() => 'done')
            .catch((error) => error.message);
        // One press of the two, now one and now the other, is a moment ahead.
        await new Promise((resolve) => setTimeout(resolve, round * 6));
        const [listed, pressed] = await Promise.all([
            w.confirm('trip', 'end', prepared),
            returned,
        ]);
        strict_1.default.doesNotMatch(`${listed.outcome} ${pressed}`, /deadlock|40P01/iu, 'a database word reached the page');
        strict_1.default.equal(await w.booking(bookingId), 'returned');
        if (listed.outcome !== 'done')
            await w.time.settle();
    }
    strict_1.default.equal((await w.deadlocks()) - before, 0, 'the list and Return waited for each other');
});
(0, node_test_1.default)('K4: how long a review holds its locks', async (t) => {
    const w = await world();
    const order = await w.order('K4', await w.job('J-K4'), ['1', '2', '3']);
    const orders = await w.table(order.id);
    const times = [];
    for (let round = 0; round < 6; round += 1) {
        const began = performance.now();
        let held = 0;
        let over = false;
        const review = w.review('work_order', 'finish', order.id).then((told) => {
            over = true;
            return told;
        });
        while (!over) {
            const at = performance.now();
            const free = await w.admin
                .query(`SELECT 1 FROM ${orders} WHERE record_id=$1 FOR NO KEY UPDATE SKIP LOCKED`, [order.id])
                .then(({ rowCount }) => rowCount === 1);
            if (!free)
                held += performance.now() - at + 2;
            await new Promise((resolve) => setTimeout(resolve, 2));
        }
        strict_1.default.ok((await review).grant);
        times.push(Math.round(held));
        void began;
    }
    t.diagnostic(`a review held the record for ms: ${times.join(', ')}`);
    strict_1.default.ok(step_edges_fixture_js_1.edge.entity('job'));
    strict_1.default.ok(Math.max(...times) < 5_000, 'a review held its locks too long');
});
