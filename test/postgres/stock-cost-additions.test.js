"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-337 (estimate 139 s)
/**
 * FREIGHT-COST-1: a cost that arrives after the goods, on the ledger's own
 * functions, in a company with stock in the books. The expected cents are this
 * file's own arithmetic, never the code under test.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const document_stock_world_js_1 = require("../helpers/document-stock-world.js");
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const part_return_world_js_1 = require("../helpers/part-return-world.js");
const stock_cost_world_js_1 = require("../helpers/stock-cost-world.js");
(0, node_test_1.default)('a late cost joins the goods still in stock and the cost of the goods gone', { timeout: 600_000 }, async (t) => (0, document_stock_world_js_1.withStockDocuments)('part', async (w) => {
    const p = await (0, part_return_world_js_1.partReturns)(w, true);
    const c = await (0, stock_cost_world_js_1.stockCosts)(w, p);
    await t.test('10 in at 8.00, 4 gone, 12.00 of freight', async () => {
        const item = await p.newItem();
        await p.receive(item, [['10', '8']]);
        await p.take(item, '4');
        const bill = await c.bill(1200);
        strict_1.default.deepEqual(await c.balances(), {
            stock: 4800,
            sales: 3200,
            clearing: -8000,
            freight: 1200,
            owed: -1200,
        });
        const [line] = await c.received(item);
        const added = await c.add(bill, {
            amount: '12.00',
            split: 'value',
            receipts: line,
        });
        // 6 of 10 are left: 7.20 stays, 4.80 is gone.
        strict_1.default.deepEqual(await c.balances(), {
            stock: 5520,
            sales: 3680,
            clearing: -8000,
            freight: 0,
            owed: -1200,
        });
        await p.agrees('after the freight');
        // The next take carries its part: 3 of 6 at 55.20.
        await p.take(item, '3');
        strict_1.default.equal((await c.balances()).stock, 2760);
        await p.agrees('after a take that carries freight');
        await strict_1.default.rejects(c.undo(bill, added.id), /stockCost\.stockLeftSince/u);
        await strict_1.default.rejects(c.voidBill(bill), /stockCost\.sourceInUse/u);
        await p.take(item, '3');
        strict_1.default.equal((await c.balances()).stock, 0);
        await p.agrees('when nothing is left');
    });
    await t.test('several arrivals, spread three ways to the cent', async () => {
        const [a, b, d] = [
            await p.newItem(),
            await p.newItem(),
            await p.newItem(),
        ];
        await p.receive(a, [['1', '10']]);
        await p.receive(b, [['1', '10']]);
        await p.receive(d, [['2', '10']]);
        const [la, lb, ld] = [
            (await c.received(a))[0],
            (await c.received(b))[0],
            (await c.received(d))[0],
        ];
        const lines = [la, lb, ld].join(',');
        const before = await c.balances();
        const bill = await c.bill(30_00);
        const split = async (args) => (await c.plan(bill, args)).lines.map((l) => [
            l.movement,
            l.share,
        ]);
        // 1.00 by value 10:10:20 is 25, 25, 50 cents.
        strict_1.default.deepEqual(await split({ amount: '1.00', split: 'value', receipts: lines }), [
            [la, '25'],
            [lb, '25'],
            [ld, '50'],
        ]);
        // 1.00 over two equal lines and one more: 33.33.. each; the spare cent to the first.
        const third = await p.newItem();
        await p.receive(third, [['1', '10']]);
        const lt = (await c.received(third))[0];
        strict_1.default.deepEqual(await split({
            amount: '1.00',
            split: 'quantity',
            receipts: [la, lb, lt].join(','),
        }), [
            [la, '34'],
            [lb, '33'],
            [lt, '33'],
        ]);
        strict_1.default.deepEqual(await split({
            amount: '1.00',
            split: 'typed',
            receipts: `${ld}=0.99,${la}=0.01,${lb}=0`,
        }), [
            [la, '1'],
            [lb, '0'],
            [ld, '99'],
        ]);
        const refusals = [
            [
                { amount: '1.00', split: 'typed', receipts: `${la}=0.99` },
                /typedTotal: 99/u,
            ],
            [
                { amount: '30.01', split: 'value', receipts: la },
                /moreThanLeft: 3000/u,
            ],
            [
                { amount: '1.001', split: 'value', receipts: la },
                /amountInvalid/u,
            ],
            [{ amount: '0', split: 'value', receipts: la }, /amountInvalid/u],
            [
                { amount: '1', split: 'value', receipts: '' },
                /receiptNeeded|receiptUnavailable/u,
            ],
            [
                { amount: '1', split: 'value', receipts: `${la},${la}` },
                /receiptRepeated/u,
            ],
            [
                { amount: '1', split: 'value', receipts: bill },
                /receiptUnavailable/u,
            ],
            [
                { amount: '1', split: 'typed', receipts: la },
                /receiptUnavailable/u,
            ],
        ];
        for (const [args, reason] of refusals)
            await strict_1.default.rejects(c.plan(bill, args), reason, JSON.stringify(args));
        strict_1.default.deepEqual(await c.balances(), {
            ...before,
            stock: before.stock + 1000,
            clearing: before.clearing - 1000,
            freight: before.freight + 3000,
            owed: before.owed - 3000,
        }, 'a review or a refusal wrote something');
    });
    await t.test('an undo is the exact mirror, once', async () => {
        const item = await p.newItem();
        await p.receive(item, [['3', '1']]);
        await p.take(item, '1');
        const bill = await c.bill(100);
        const before = await c.balances();
        const [line] = await c.received(item);
        const args = {
            amount: '1.00',
            split: 'value',
            receipts: line,
        };
        const added = await c.add(bill, args);
        // 2 of 3 are left: 0.67 stays, 0.33 is gone.
        strict_1.default.deepEqual(await c.balances(), {
            ...before,
            stock: before.stock + 67,
            sales: before.sales + 33,
            freight: before.freight - 100,
        });
        await strict_1.default.rejects(c.add(bill, args), /moreThanLeft: 0/u, 'one charge was added twice');
        await c.undo(bill, added.id);
        strict_1.default.deepEqual(await c.balances(), before);
        await p.agrees('after the undo');
        await strict_1.default.rejects(c.undo(bill, added.id), /alreadyUndone/u);
        // The bill is free again: the cost goes in once more, or the bill is voided.
        const again = await c.add(bill, args);
        await strict_1.default.rejects(c.voidBill(bill), /sourceInUse/u);
        await c.undo(bill, again.id);
        await c.voidBill(bill);
        await strict_1.default.rejects(c.add(bill, args), /nothingCharged/u, 'a void bill still gave a cost');
        const slips = await p.take(item, '2');
        await p.putBack(slips);
        await p.agrees('after goods moved again');
    });
    await t.test('an undo waits for goods that took a part of the cost', async () => {
        const item = await p.newItem();
        await p.receive(item, [['4', '1']]);
        const bill = await c.bill(200);
        const before = await c.balances();
        const [line] = await c.received(item);
        const added = await c.add(bill, {
            amount: '2',
            split: 'value',
            receipts: line,
        });
        const slip = await p.take(item, '3');
        await strict_1.default.rejects(c.undo(bill, added.id), /stockLeftSince/u);
        await p.putBack(slip, '2');
        await strict_1.default.rejects(c.undo(bill, added.id), /stockLeftSince/u, 'one is still out');
        await p.putBack(slip);
        await c.undo(bill, added.id);
        strict_1.default.deepEqual(await c.balances(), before);
        await p.agrees('after everything came back');
    });
    await t.test('one account charged for two jobs: each charge is its own', async () => {
        const entity = w.f.block.header.entity;
        const [jobA, jobB] = [
            await w.createHeader(),
            await w.createHeader(),
        ];
        const item = await p.newItem();
        await p.receive(item, [['10', '8']]);
        const [line] = await c.received(item);
        const bill = await c.bill([
            { cents: 6000, entity, record: jobA },
            { cents: 4000, entity, record: jobB },
        ]);
        const charges = await p.scoped(async (db) => (await db.query('SELECT line_number::text AS line,members::text FROM north_star_internal.stock_cost_sources($1,$2,$3)', [agent_world_js_1.COMPANY, stock_cost_world_js_1.BILL_TYPE, bill])).rows);
        const of = (job) => charges.find((one) => one.members.includes(job)).line;
        const args = (amount, charge) => ({
            amount,
            split: 'value',
            receipts: line,
            ...(charge !== undefined && { charge }),
        });
        const on = async () => [
            await c.freightOn(jobA),
            await c.freightOn(jobB),
        ];
        const before = await c.balances();
        strict_1.default.deepEqual(await on(), [6000, 4000]);
        await strict_1.default.rejects(c.plan(bill, args('40.00')), /stockCost\.chargeNeeded/u);
        await strict_1.default.rejects(c.plan(bill, args('1.00', '99')), /stockCost\.chargeNeeded/u);
        await strict_1.default.rejects(c.plan(bill, args('40.01', of(jobB))), /stockCost\.moreThanLeft: 4000/u, 'job B gave more than it was charged');
        const second = await c.add(bill, args('40.00', of(jobB)));
        strict_1.default.deepEqual(await on(), [6000, 0], 'the wrong job was credited');
        const first = await c.add(bill, args('60.00', of(jobA)));
        strict_1.default.deepEqual(await on(), [0, 0]);
        await c.undo(bill, second.id);
        strict_1.default.deepEqual(await on(), [0, 4000]);
        await c.undo(bill, first.id);
        strict_1.default.deepEqual(await on(), [6000, 4000]);
        strict_1.default.deepEqual(await c.balances(), before);
        await p.agrees('after two charges of one bill');
    });
    await t.test('no goods carry a cost out before the day of that cost', async () => {
        const item = await p.newItem();
        const [came, left, billed] = [
            await c.dayFrom(-6),
            await c.dayFrom(-5),
            await c.dayFrom(-2),
        ];
        await p.receive(item, [['10', '8']], await c.moment(came));
        const bill = await c.bill(1200, billed);
        const [line] = await c.received(item);
        const added = await c.add(bill, {
            amount: '12.00',
            split: 'value',
            receipts: line,
        });
        strict_1.default.equal(added.plan.date, billed);
        const before = await c.balances();
        await strict_1.default.rejects(p.take(item, '10', await c.moment(left)), (error) => {
            strict_1.default.match(error.message, new RegExp(`counts from ${billed}\\. Date this ${billed} or later, or undo that cost, post this, and add it again\\.`, 'u'));
            return true;
        }, 'a take carried a cost before its day');
        strict_1.default.deepEqual(await c.balances(), before);
        // An undone cost blocks nothing, and on its day the goods go with it.
        await c.undo(bill, added.id);
        await p.take(item, '4', await c.moment(left));
        const again = await c.add(bill, {
            amount: '12.00',
            split: 'value',
            receipts: line,
        });
        strict_1.default.equal(again.plan.stocked, '720');
        await p.take(item, '6', await c.moment(billed));
        strict_1.default.deepEqual(await c.balances(), {
            ...before,
            stock: before.stock - 9200,
            sales: before.sales + 9200,
        });
        strict_1.default.ok((await c.lowestDay()) >= 0, 'stock stood below zero');
        await p.agrees('after goods left on the day of the cost');
    });
    await t.test('a cost taken out again never leaves the stock below zero on a day between', async () => {
        const item = await p.newItem();
        const [came, left, back] = [
            await c.dayFrom(-6),
            await c.dayFrom(-4),
            await c.dayFrom(-2),
        ];
        await p.receive(item, [['1', '1']], await c.moment(came));
        const [line] = await c.received(item);
        // More freight than all the stock of this company is worth.
        const stands = await c.balances();
        const cents = stands.stock + 5000;
        const bill = await c.bill(cents, came);
        const added = await c.add(bill, {
            amount: (cents / 100).toFixed(2),
            split: 'value',
            receipts: line,
        });
        const slip = await p.take(item, '1', await c.moment(left));
        await p.putBack(slip, undefined, await c.moment(back));
        await c.undo(bill, added.id);
        strict_1.default.deepEqual(await c.balances(), {
            ...stands,
            freight: stands.freight + cents,
            owed: stands.owed - cents,
        });
        strict_1.default.ok((await c.lowestDay()) >= 0, 'stock stood below zero');
        await p.agrees('after an undo of goods that went and came back');
    });
    await t.test('an undo waits for goods that are back but not in the books, and counts from the day they are', async () => {
        const item = await p.newItem();
        const [came, left, back, today] = [
            await c.dayFrom(-6),
            await c.dayFrom(-4),
            await c.dayFrom(-2),
            await c.dayFrom(0),
        ];
        await p.receive(item, [['10', '8']], await c.moment(came));
        const [line] = await c.received(item);
        const bill = await c.bill(1200, came);
        const added = await c.add(bill, {
            amount: '12.00',
            split: 'value',
            receipts: line,
        });
        const stands = await c.balances();
        const slip = await p.take(item, '10', await c.moment(left));
        const cost = (active) => p.scoped((db) => p.account(db, p.accounts.cost, '5000', 'cost_of_sales', active));
        await cost(false);
        try {
            await p.putBack(slip, undefined, await c.moment(back));
        }
        finally {
            await cost(true);
        }
        strict_1.default.equal((await p.returns(slip))[0].outcome, 'held');
        const waits = await c.balances();
        strict_1.default.equal(waits.stock, stands.stock - 9200);
        await strict_1.default.rejects(c.undo(bill, added.id), /stockCost\.notBooked/u, 'a cost left an account it is not in');
        strict_1.default.deepEqual(await c.balances(), waits);
        const { tx } = (await p.returns(slip))[0];
        await p.scoped((db) => db.query('SELECT north_star_internal.stock_release_hold($1,$2,clock_timestamp())', [agent_world_js_1.COMPANY, tx]));
        strict_1.default.deepEqual(await c.balances(), stands);
        const { plan } = await c.undo(bill, added.id);
        strict_1.default.equal(plan.date, today, 'dated before the goods were booked');
        strict_1.default.deepEqual(await c.balances(), {
            ...stands,
            stock: stands.stock - 1200,
            freight: stands.freight + 1200,
        });
        strict_1.default.ok((await c.lowestOf(item)) >= 0, 'a day below zero');
        await p.agrees('after an undo that waited for a release');
    });
    await t.test('nothing goes into a closed month, and the bill’s own day is used', async () => {
        const item = await p.newItem();
        await p.receive(item, [['2', '3']]);
        const [line] = await c.received(item);
        const day = async (offset) => (await w.pool.query('SELECT (CURRENT_DATE+$1::int)::text AS day', [offset])).rows[0].day;
        const old = await c.bill(100, await day(-40));
        const args = {
            amount: '1',
            split: 'value',
            receipts: line,
        };
        const arrived = (await w.pool.query('SELECT business_day::text AS day FROM platform.inventory_movement_facts WHERE movement_id=$1', [line])).rows[0].day;
        strict_1.default.equal((await c.plan(old, args)).date, arrived, 'dated before the goods arrived');
        const early = await c.bill(100, await day(-40));
        const { id } = await c.add(early, args);
        await (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(w.pool, 'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1', [agent_world_js_1.COMPANY, arrived]);
        await strict_1.default.rejects(c.plan(old, args), /stockCost\.closed: /u);
        await strict_1.default.rejects(c.add(old, args), /stockCost\.closed: /u);
        const kept = await c.balances();
        await strict_1.default.rejects(c.undo(early, id), /stockCost\.closed: /u);
        strict_1.default.deepEqual(await c.balances(), kept);
    });
}, true, 'enrol'));
